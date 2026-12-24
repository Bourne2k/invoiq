import calendar
import json
from datetime import date, timedelta
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload
from ..analytics.cache import bump_business_cache
from ..auth import get_current_user
from ..business_configs import SUPPORTED_CURRENCIES, get_business_config
from ..database import get_db
from ..models import AuditLog, BusinessProfile, CatalogItem, Client, Invoice, InvoiceItem, RecurringSchedule, User
from ..schemas import FrequencyInput, RecurringScheduleCreate, RecurringScheduleOut
from .invoices_router import _generate_invoice_number

router = APIRouter(prefix="/api/businesses/{business_id}/recurring", tags=["Recurring Schedules"])


def _verify_biz(db: Session, business_id: int, user_id: int) -> BusinessProfile:
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == user_id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    return biz


def _add_months(d: date, months: int) -> date:
    total_m = (d.month - 1) + months
    year = d.year + (total_m // 12)
    month = (total_m % 12) + 1
    day = min(d.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def _advance_date(d: date, freq: str) -> date:
    if freq == "weekly":
        return d + timedelta(days=7)
    if freq == "quarterly":
        return _add_months(d, 3)
    if freq == "yearly":
        return _add_months(d, 12)
    return _add_months(d, 1)


@router.get("", response_model=List[RecurringScheduleOut])
def list_recurring(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    rows = (
        db.query(RecurringSchedule)
        .options(joinedload(RecurringSchedule.client))
        .filter(RecurringSchedule.business_id == business_id)
        .order_by(RecurringSchedule.next_run_date.asc())
        .all()
    )
    out = []
    for r in rows:
        item = RecurringScheduleOut.model_validate(r)
        item.client_name = r.client.company_name or r.client.name if r.client else ""
        out.append(item)
    return out


@router.post("", response_model=RecurringScheduleOut)
def create_recurring(
    business_id: int,
    payload: RecurringScheduleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    client = db.query(Client).filter(Client.id == payload.client_id, Client.business_id == business_id).first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    tpl = payload.template_json or {}
    try:
        amt = float(tpl.get("amount", 0))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Schedule amount must be a valid number.")
    if amt <= 0:
        raise HTTPException(status_code=400, detail="Schedule amount must be greater than zero.")
    rec = RecurringSchedule(
        business_id=business_id,
        client_id=payload.client_id,
        frequency=payload.frequency,
        next_run_date=payload.next_run_date,
        template_json=json.dumps(tpl),
        is_active=payload.is_active,
    )
    db.add(rec)
    db.flush()
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="CREATE_RECURRING",
        entity_type="recurring_schedule",
        entity_id=rec.id,
        details_json=json.dumps({"client": client.company_name or client.name, "frequency": rec.frequency, "amount": amt}),
    ))
    db.commit()
    db.refresh(rec)
    out = RecurringScheduleOut.model_validate(rec)
    out.client_name = client.company_name or client.name
    return out


class RecurringScheduleUpdate(BaseModel):
    client_id: Optional[int] = None
    frequency: Optional[FrequencyInput] = None
    next_run_date: Optional[date] = None
    template_json: Optional[Dict[str, Any]] = None
    is_active: Optional[bool] = None


@router.put("/{schedule_id}", response_model=RecurringScheduleOut)
def update_recurring(
    business_id: int,
    schedule_id: int,
    payload: RecurringScheduleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    rec = (
        db.query(RecurringSchedule)
        .options(joinedload(RecurringSchedule.client))
        .filter(RecurringSchedule.id == schedule_id, RecurringSchedule.business_id == business_id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Schedule not found")
    data = payload.model_dump(exclude_unset=True)
    if "template_json" in data and data["template_json"] is not None:
        data["template_json"] = json.dumps(data["template_json"])
    if "client_id" in data and data["client_id"] is not None:
        client = db.query(Client).filter(Client.id == data["client_id"], Client.business_id == business_id).first()
        if not client:
            raise HTTPException(status_code=404, detail="Client not found")
    for k, v in data.items():
        setattr(rec, k, v)
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="UPDATE_RECURRING",
        entity_type="recurring_schedule",
        entity_id=rec.id,
        details_json=json.dumps({"is_active": rec.is_active, "frequency": rec.frequency}),
    ))
    db.commit()
    db.refresh(rec)
    out = RecurringScheduleOut.model_validate(rec)
    out.client_name = (rec.client.company_name or rec.client.name) if rec.client else ""
    return out


@router.post("/run-due")
def run_due_schedules(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = _verify_biz(db, business_id, current_user.id)
    cfg = get_business_config(biz.business_type)
    due_rows = (
        db.query(RecurringSchedule)
        .options(joinedload(RecurringSchedule.client))
        .filter(
            RecurringSchedule.business_id == business_id,
            RecurringSchedule.is_active == True,
            RecurringSchedule.next_run_date <= date.today(),
        )
        .all()
    )
    generated = []
    skipped = []
    base_curr = (biz.currency or "INR").upper()
    base_rate = float(SUPPORTED_CURRENCIES.get(base_curr, {}).get("default_rate", 1.0))

    for rec in due_rows:
        try:
            tpl = json.loads(rec.template_json or "{}")
            amount = float(tpl.get("amount", 0))
            tax_rate = max(0.0, min(100.0, float(tpl.get("tax_rate", cfg.get("default_tax_rate", 18.0)))))
        except (TypeError, ValueError):
            skipped.append({"schedule_id": rec.id, "reason": "Invalid template amount or tax rate"})
            continue
        if amount <= 0:
            skipped.append({"schedule_id": rec.id, "reason": "Missing positive amount in schedule"})
            continue

        client = rec.client
        is_foreign = bool(client and (client.state_code == "96" or (client.country or "India").lower() != "india"))
        supply_type = tpl.get("supply_type") or ("export_lut" if is_foreign else "domestic")
        currency = (tpl.get("currency") or (client.default_currency if client else "") or base_curr).upper()
        if currency == base_curr:
            ex_rate = 1.0
        else:
            tpl_fx = tpl.get("exchange_rate")
            if tpl_fx and float(tpl_fx) > 0:
                ex_rate = float(tpl_fx)
            else:
                ex_rate = round(float(SUPPORTED_CURRENCIES.get(currency, {}).get("default_rate", 1.0)) / base_rate, 4)

        zero_rated = supply_type in ("export_lut", "exempt")
        eff_tax_rate = 0.0 if zero_rated else tax_rate
        tax_amt = round(amount * eff_tax_rate / 100.0, 2)
        if zero_rated:
            cgst = sgst = igst = 0.0
        elif supply_type == "export_igst" or is_foreign or (client and biz.state_code != client.state_code):
            cgst = sgst = 0.0
            igst = tax_amt
        else:
            cgst = round(tax_amt / 2.0, 2)
            sgst = round(tax_amt - cgst, 2)
            igst = 0.0

        cost_snap = 0.0
        cat_id = tpl.get("catalog_item_id")
        if cat_id:
            cat = db.query(CatalogItem).filter(CatalogItem.id == int(cat_id), CatalogItem.business_id == business_id).first()
            if cat:
                cost_snap = float(cat.unit_cost_cogs or 0.0)
                if cfg.get("auto_deduct_stock", False) and cat.item_type in ("product", "part"):
                    cat.stock_qty = max(0.0, cat.stock_qty - 1.0)
        elif tpl.get("unit_cost_cogs") is not None:
            try:
                cost_snap = max(0.0, float(tpl["unit_cost_cogs"]))
            except (TypeError, ValueError):
                cost_snap = 0.0

        issue_dt = date.today()
        inv = Invoice(
            business_id=business_id,
            client_id=rec.client_id,
            invoice_number=_generate_invoice_number(db, biz, "invoice"),
            doc_type="invoice",
            status="sent",
            supply_type=supply_type,
            issue_date=issue_dt,
            due_date=issue_dt + timedelta(days=biz.default_payment_terms),
            subtotal=round(amount, 2),
            discount_total=0.0,
            cart_discount_pct=0.0,
            tax_total=tax_amt,
            cgst_total=cgst,
            sgst_total=sgst,
            igst_total=igst,
            extra_charges_json="{}",
            grand_total=round(amount + tax_amt, 2),
            amount_paid=0.0,
            currency=currency,
            exchange_rate=ex_rate,
            notes=f"Auto-generated from {rec.frequency} recurring schedule (scheduled {rec.next_run_date.isoformat()})",
            terms=cfg.get("default_terms", "Auto-billed recurring invoice."),
            metadata_json=json.dumps({"plan_tier": tpl.get("plan_tier", "Retainer")}),
        )
        db.add(inv)
        db.flush()
        db.add(InvoiceItem(
            invoice_id=inv.id,
            catalog_item_id=int(cat_id) if cat_id else None,
            item_name=tpl.get("item_name", "Monthly Subscription / Retainer"),
            hsn_sac_code=tpl.get("hsn_sac_code", "998314"),
            item_category=tpl.get("category", "Subscription"),
            quantity=1.0,
            unit_label=tpl.get("unit_label", "cycle"),
            unit_price=round(amount, 2),
            unit_cost_snapshot=cost_snap,
            discount_pct=0.0,
            tax_rate=eff_tax_rate,
            line_total=round(amount + tax_amt, 2),
            custom_fields_json="{}",
        ))
        rec.next_run_date = _advance_date(rec.next_run_date, rec.frequency)
        generated.append(inv.invoice_number)
        db.add(AuditLog(
            business_id=business_id,
            user_id=current_user.id,
            action="RUN_RECURRING_INVOICE",
            entity_type="invoice",
            entity_id=inv.id,
            details_json=json.dumps({"invoice_number": inv.invoice_number, "schedule_id": rec.id, "amount": inv.grand_total, "currency": currency}),
        ))
    db.commit()
    if generated:
        bump_business_cache(business_id)
    return {"generated_count": len(generated), "invoices": generated, "skipped": skipped}


@router.delete("/{schedule_id}")
def delete_recurring(
    business_id: int,
    schedule_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    rec = db.query(RecurringSchedule).filter(
        RecurringSchedule.id == schedule_id, RecurringSchedule.business_id == business_id
    ).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Schedule not found")
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="DELETE_RECURRING",
        entity_type="recurring_schedule",
        entity_id=rec.id,
        details_json=json.dumps({"frequency": rec.frequency}),
    ))
    db.delete(rec)
    db.commit()
    return {"status": "deleted"}
