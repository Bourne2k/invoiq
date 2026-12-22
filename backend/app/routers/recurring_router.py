import json
from datetime import date, timedelta
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload
from ..analytics.cache import bump_business_cache
from ..auth import get_current_user
from ..database import get_db
from ..models import BusinessProfile, Client, Invoice, InvoiceItem, RecurringSchedule, User
from ..schemas import RecurringScheduleCreate, RecurringScheduleOut
from .invoices_router import _generate_invoice_number

router = APIRouter(prefix="/api/businesses/{business_id}/recurring", tags=["Recurring Schedules"])


def _verify_biz(db: Session, business_id: int, user_id: int) -> BusinessProfile:
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == user_id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    return biz


def _advance_date(d: date, freq: str) -> date:
    if freq == "weekly":
        return d + timedelta(days=7)
    if freq == "quarterly":
        return d + timedelta(days=90)
    if freq == "yearly":
        return d + timedelta(days=365)
    return d + timedelta(days=30)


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
    rec = RecurringSchedule(
        business_id=business_id,
        client_id=payload.client_id,
        frequency=payload.frequency,
        next_run_date=payload.next_run_date,
        template_json=json.dumps(payload.template_json or {}),
        is_active=payload.is_active,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    out = RecurringScheduleOut.model_validate(rec)
    out.client_name = client.company_name or client.name
    return out


class RecurringScheduleUpdate(BaseModel):
    client_id: Optional[int] = None
    frequency: Optional[str] = None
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
    for rec in due_rows:
        tpl = json.loads(rec.template_json or "{}")
        amount = float(tpl.get("amount", 15000.0))
        tax_rate = float(tpl.get("tax_rate", 18.0))
        tax_amt = round(amount * tax_rate / 100.0, 2)
        is_intra = biz.state_code == (rec.client.state_code if rec.client else biz.state_code)
        inv = Invoice(
            business_id=business_id,
            client_id=rec.client_id,
            invoice_number=_generate_invoice_number(db, biz, "invoice"),
            doc_type="invoice",
            status="sent",
            issue_date=date.today(),
            due_date=date.today() + timedelta(days=biz.default_payment_terms),
            subtotal=amount,
            discount_total=0.0,
            tax_total=tax_amt,
            cgst_total=round(tax_amt / 2, 2) if is_intra else 0.0,
            sgst_total=round(tax_amt / 2, 2) if is_intra else 0.0,
            igst_total=0.0 if is_intra else tax_amt,
            extra_charges_json="{}",
            grand_total=round(amount + tax_amt, 2),
            amount_paid=0.0,
            currency=biz.currency,
            notes=f"Auto-generated from {rec.frequency} recurring schedule",
            terms="Auto-billed recurring invoice.",
            metadata_json=json.dumps({"plan_tier": tpl.get("plan_tier", "Retainer")}),
        )
        db.add(inv)
        db.flush()
        db.add(InvoiceItem(
            invoice_id=inv.id,
            item_name=tpl.get("item_name", "Monthly Subscription / Retainer"),
            hsn_sac_code=tpl.get("hsn_sac_code", "998314"),
            item_category="Subscription",
            quantity=1.0,
            unit_label="cycle",
            unit_price=amount,
            unit_cost_snapshot=round(amount * 0.25, 2),
            discount_pct=0.0,
            tax_rate=tax_rate,
            line_total=round(amount + tax_amt, 2),
            custom_fields_json="{}",
        ))
        rec.next_run_date = _advance_date(rec.next_run_date, rec.frequency)
        generated.append(inv.invoice_number)
    db.commit()
    if generated:
        bump_business_cache(business_id)
    return {"generated_count": len(generated), "invoices": generated}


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
    db.delete(rec)
    db.commit()
    return {"status": "deleted"}
