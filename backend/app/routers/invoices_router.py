import json
import math
import re
from datetime import date, timedelta
from typing import Dict, List, Optional
from urllib.parse import quote
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload
from ..analytics.cache import bump_business_cache
from ..auth import get_current_user
from ..business_configs import SUPPORTED_CURRENCIES, get_business_config, is_deduction_charge, validate_upi_id
from ..database import get_db
from ..models import AuditLog, BusinessProfile, CatalogItem, Client, Invoice, InvoiceItem, Payment, User
from ..pdf_service import generate_invoice_pdf, generate_payment_qr_bytes
from ..schemas import CreditNoteCreate, InvoiceCreate, InvoiceOut, InvoiceUpdate, PaymentCreate, PaymentOut

router = APIRouter(prefix="/api/businesses/{business_id}/invoices", tags=["Invoices & Payments"])


def _get_scoped_catalog_item(db: Session, business_id: int, catalog_item_id: Optional[int]) -> Optional[CatalogItem]:
    if not catalog_item_id:
        return None
    cat = db.query(CatalogItem).filter(
        CatalogItem.id == catalog_item_id, CatalogItem.business_id == business_id
    ).first()
    if not cat:
        raise HTTPException(status_code=400, detail="Referenced catalog item does not belong to this workspace.")
    return cat


def _should_deduct_stock(cfg: dict, doc_type: str, status: str) -> bool:
    return bool(cfg.get("auto_deduct_stock", False) and doc_type == "invoice" and status not in ("draft", "cancelled"))


def _sync_parent_status(inv: Invoice, credited: float) -> None:
    if inv.doc_type != "invoice" or inv.status in ("draft", "cancelled"):
        return
    if inv.amount_paid + credited >= inv.grand_total - 0.01:
        inv.status = "credited" if inv.amount_paid <= 0.01 and credited > 0 else "paid"
    elif inv.amount_paid > 0.01:
        inv.status = "overdue" if inv.due_date < date.today() else "partial"
    else:
        inv.status = "overdue" if inv.due_date < date.today() else "sent"


def _verify_biz(db: Session, business_id: int, user_id: int) -> BusinessProfile:
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == user_id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    return biz


def _generate_invoice_number(db: Session, biz: BusinessProfile, doc_type: str) -> str:
    prefix = {"invoice": "INV", "quote": "QT", "proforma": "PI", "credit_note": "CN"}.get(doc_type, "INV")
    initials = "".join(w[0].upper() for w in biz.name.split()[:2]) or "IQ"
    count = db.query(Invoice).filter(Invoice.business_id == biz.id, Invoice.doc_type == doc_type).count() + 1
    candidate = f"{prefix}-{initials}-{date.today().year}-{count:04d}"
    while db.query(Invoice).filter(Invoice.business_id == biz.id, Invoice.invoice_number == candidate).first():
        count += 1
        candidate = f"{prefix}-{initials}-{date.today().year}-{count:04d}"
    return candidate


def _compute_totals(
    biz: BusinessProfile,
    client: Client,
    items_in,
    cart_discount_pct: float,
    extra_charges: Dict[str, float],
    metadata: Dict,
    supply_type: str = "domestic",
):
    subtotal = 0.0
    item_discount_total = 0.0
    tax_total = 0.0
    computed_items = []
    zero_rated = supply_type in ("export_lut", "exempt")

    for it in items_in:
        gross = float(it.quantity) * float(it.unit_price)
        disc = gross * (float(it.discount_pct) / 100.0)
        taxable = gross - disc
        cart_disc_share = taxable * (float(cart_discount_pct) / 100.0)
        net_taxable = taxable - cart_disc_share
        eff_rate = 0.0 if zero_rated else float(it.tax_rate)
        tax_amt = net_taxable * (eff_rate / 100.0)
        line_total = round(net_taxable + tax_amt, 2)

        subtotal += gross
        item_discount_total += disc + cart_disc_share
        tax_total += tax_amt
        computed_items.append((it, eff_rate, line_total))

    cfg = get_business_config(biz.business_type)
    extra_sum = 0.0
    for k, v in (extra_charges or {}).items():
        try:
            val = float(v or 0.0)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail=f"Invalid numeric value for charge '{k}'.")
        if not math.isfinite(val):
            raise HTTPException(status_code=400, detail=f"Charge '{k}' must be a finite number.")
        if is_deduction_charge(k, cfg):
            extra_sum -= abs(val)
        else:
            extra_sum += val

    try:
        tds_pct = float((metadata or {}).get("tds_pct") or 0.0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="TDS percentage must be a valid number.")
    if not math.isfinite(tds_pct) or tds_pct < 0 or tds_pct > 100:
        raise HTTPException(status_code=400, detail="TDS percentage must be between 0 and 100.")
    tds_deduction = (subtotal - item_discount_total) * (tds_pct / 100.0) if tds_pct > 0 else 0.0

    if zero_rated:
        cgst_total = 0.0
        sgst_total = 0.0
        igst_total = 0.0
        tax_total = 0.0
    elif supply_type == "export_igst":
        cgst_total = 0.0
        sgst_total = 0.0
        igst_total = round(tax_total, 2)
        tax_total = igst_total
    else:
        is_intrastate = (biz.state_code or "24") == (client.state_code or "24") and (client.state_code != "96")
        if is_intrastate:
            rounded_tax = round(tax_total, 2)
            cgst_total = round(rounded_tax / 2.0, 2)
            sgst_total = round(rounded_tax - cgst_total, 2)
            igst_total = 0.0
            tax_total = rounded_tax
        else:
            cgst_total = 0.0
            sgst_total = 0.0
            igst_total = round(tax_total, 2)
            tax_total = igst_total

    grand_total = max(0.0, round(subtotal - item_discount_total + tax_total + extra_sum - tds_deduction, 2))
    return {
        "subtotal": round(subtotal, 2),
        "discount_total": round(item_discount_total, 2),
        "tax_total": round(tax_total, 2),
        "cgst_total": cgst_total,
        "sgst_total": sgst_total,
        "igst_total": igst_total,
        "grand_total": grand_total,
        "computed_items": computed_items,
    }


def _get_credit_maps(db: Session, business_id: int):
    """Return (credited_by_parent_id, inv_num_by_id), excluding cancelled Credit Notes."""
    rows = (
        db.query(Invoice.id, Invoice.invoice_number, Invoice.doc_type, Invoice.status, Invoice.parent_invoice_id, Invoice.grand_total)
        .filter(Invoice.business_id == business_id)
        .all()
    )
    num_map = {r.id: r.invoice_number for r in rows}
    credited_map: Dict[int, float] = {}
    for r in rows:
        if r.doc_type == "credit_note" and r.status != "cancelled" and r.parent_invoice_id:
            credited_map[r.parent_invoice_id] = round(credited_map.get(r.parent_invoice_id, 0.0) + float(r.grand_total or 0.0), 2)
    return credited_map, num_map


def _effective_status(inv: Invoice, credited: float) -> str:
    if (
        inv.doc_type == "invoice"
        and inv.status in ("sent", "partial")
        and inv.due_date < date.today()
        and (inv.amount_paid + credited) < (inv.grand_total - 0.01)
    ):
        return "overdue"
    return inv.status


def _to_out(inv: Invoice, credited_map: Optional[Dict[int, float]] = None, num_map: Optional[Dict[int, str]] = None) -> InvoiceOut:
    out = InvoiceOut.model_validate(inv)
    if inv.client:
        out.client_name = inv.client.name
        out.client_company = inv.client.company_name
        out.client_email = inv.client.email
        out.client_phone = inv.client.phone
    credited = credited_map.get(inv.id, 0.0) if credited_map is not None else 0.0
    if credited_map is not None:
        out.credited_amount = credited
    if num_map is not None and inv.parent_invoice_id:
        out.parent_invoice_number = num_map.get(inv.parent_invoice_id)
    out.status = _effective_status(inv, credited)
    return out


@router.get("", response_model=List[InvoiceOut])
def list_invoices(
    business_id: int,
    response: Response,
    status_filter: Optional[str] = None,
    doc_type: Optional[str] = None,
    q: Optional[str] = None,
    page: Optional[int] = None,
    page_size: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    credited_map, num_map = _get_credit_maps(db, business_id)
    query = (
        db.query(Invoice)
        .options(joinedload(Invoice.client), joinedload(Invoice.items), joinedload(Invoice.payments))
        .filter(Invoice.business_id == business_id)
    )
    if doc_type and doc_type != "all":
        query = query.filter(Invoice.doc_type == doc_type)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.join(Client, Invoice.client_id == Client.id).filter(
            (Invoice.invoice_number.ilike(like))
            | (Client.name.ilike(like))
            | (Client.company_name.ilike(like))
        )

    today = date.today()
    if status_filter and status_filter != "all":
        if status_filter == "overdue":
            query = query.filter(
                Invoice.doc_type == "invoice",
                Invoice.due_date < today,
                Invoice.status.in_(["sent", "partial", "overdue"]),
            )
        elif status_filter in ("sent", "partial"):
            query = query.filter(Invoice.status == status_filter, Invoice.due_date >= today)
        else:
            query = query.filter(Invoice.status == status_filter)

    if status_filter == "overdue":
        all_rows = query.order_by(Invoice.issue_date.desc(), Invoice.id.desc()).all()
        filtered = [i for i in all_rows if _effective_status(i, credited_map.get(i.id, 0.0)) == "overdue"]
        total = len(filtered)
        response.headers["X-Total-Count"] = str(total)
        if page is not None and page_size is not None:
            p = max(1, page)
            ps = max(1, min(200, page_size))
            filtered = filtered[(p - 1) * ps : p * ps]
        return [_to_out(i, credited_map, num_map) for i in filtered]

    total = query.count()
    response.headers["X-Total-Count"] = str(total)
    query = query.order_by(Invoice.issue_date.desc(), Invoice.id.desc())
    if page is not None and page_size is not None:
        p = max(1, page)
        ps = max(1, min(200, page_size))
        query = query.offset((p - 1) * ps).limit(ps)
    invs = query.all()
    return [_to_out(i, credited_map, num_map) for i in invs]


@router.get("/{invoice_id}", response_model=InvoiceOut)
def get_invoice(
    business_id: int,
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    credited_map, num_map = _get_credit_maps(db, business_id)
    inv = (
        db.query(Invoice)
        .options(joinedload(Invoice.client), joinedload(Invoice.items), joinedload(Invoice.payments))
        .filter(Invoice.id == invoice_id, Invoice.business_id == business_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return _to_out(inv, credited_map, num_map)


@router.post("", response_model=InvoiceOut)
def create_invoice(
    business_id: int,
    payload: InvoiceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = _verify_biz(db, business_id, current_user.id)
    client = db.query(Client).filter(Client.id == payload.client_id, Client.business_id == business_id).first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    if not payload.items:
        raise HTTPException(status_code=400, detail="Invoice must contain at least one line item")
    if payload.status == "paid":
        raise HTTPException(
            status_code=400,
            detail="Save the invoice as 'sent' and record a payment so cash flow and receipts stay accurate.",
        )

    inv_num = (payload.invoice_number or "").strip() or _generate_invoice_number(db, biz, payload.doc_type)
    due = payload.due_date or (payload.issue_date + timedelta(days=biz.default_payment_terms))
    if due < payload.issue_date:
        raise HTTPException(status_code=400, detail="Due date cannot be earlier than the issue date.")
    supply_type = payload.supply_type or "domestic"
    currency = (payload.currency or client.default_currency or biz.currency or "INR").upper()
    exchange_rate = float(payload.exchange_rate or 1.0)
    if currency == (biz.currency or "INR").upper():
        exchange_rate = 1.0
    elif exchange_rate <= 0:
        exchange_rate = float(SUPPORTED_CURRENCIES.get(currency, {}).get("default_rate", 1.0))

    calc = _compute_totals(
        biz, client, payload.items, payload.cart_discount_pct, payload.extra_charges, payload.metadata, supply_type=supply_type
    )

    status_val = payload.status
    if payload.doc_type == "invoice" and status_val == "sent" and due < date.today():
        status_val = "overdue"

    inv = Invoice(
        business_id=business_id,
        client_id=client.id,
        invoice_number=inv_num,
        doc_type=payload.doc_type,
        status=status_val,
        supply_type=supply_type,
        issue_date=payload.issue_date,
        due_date=due,
        subtotal=calc["subtotal"],
        discount_total=calc["discount_total"],
        cart_discount_pct=round(float(payload.cart_discount_pct or 0.0), 4),
        tax_total=calc["tax_total"],
        cgst_total=calc["cgst_total"],
        sgst_total=calc["sgst_total"],
        igst_total=calc["igst_total"],
        extra_charges_json=json.dumps(payload.extra_charges or {}),
        grand_total=calc["grand_total"],
        amount_paid=0.0,
        currency=currency,
        exchange_rate=exchange_rate,
        notes=payload.notes,
        terms=payload.terms or get_business_config(biz.business_type).get("default_terms", ""),
        metadata_json=json.dumps(payload.metadata or {}),
    )
    db.add(inv)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Invoice number '{inv_num}' already exists in this workspace.")

    cfg = get_business_config(biz.business_type)
    deduct_stock = _should_deduct_stock(cfg, payload.doc_type, status_val)

    for it_in, eff_rate, line_total in calc["computed_items"]:
        cost_snap = it_in.unit_cost_snapshot
        cat_item = _get_scoped_catalog_item(db, business_id, it_in.catalog_item_id)
        if cat_item:
            if cost_snap is None:
                cost_snap = float(cat_item.unit_cost_cogs or 0.0)
            if deduct_stock and cat_item.item_type in ("product", "part"):
                cat_item.stock_qty = max(0.0, round(cat_item.stock_qty - float(it_in.quantity), 2))
        if cost_snap is None:
            cost_snap = 0.0

        db.add(InvoiceItem(
            invoice_id=inv.id,
            catalog_item_id=it_in.catalog_item_id,
            item_name=it_in.item_name,
            description=it_in.description,
            hsn_sac_code=it_in.hsn_sac_code,
            item_category=it_in.item_category,
            quantity=it_in.quantity,
            unit_label=it_in.unit_label,
            unit_price=it_in.unit_price,
            unit_cost_snapshot=cost_snap,
            discount_pct=it_in.discount_pct,
            tax_rate=eff_rate,
            line_total=line_total,
            custom_fields_json=json.dumps(it_in.custom_fields_json or {}),
        ))

    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="CREATE_INVOICE",
        entity_type=payload.doc_type,
        entity_id=inv.id,
        details_json=json.dumps({
            "invoice_number": inv.invoice_number,
            "grand_total": inv.grand_total,
            "currency": inv.currency,
            "supply_type": inv.supply_type,
        }),
    ))
    db.commit()
    db.refresh(inv)
    bump_business_cache(business_id)
    return _to_out(inv)


@router.post("/{invoice_id}/credit-note", response_model=InvoiceOut)
def issue_credit_note(
    business_id: int,
    invoice_id: int,
    payload: CreditNoteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Issue a GST-compliant Credit Note linked to an existing Tax Invoice."""
    biz = _verify_biz(db, business_id, current_user.id)
    parent = (
        db.query(Invoice)
        .options(joinedload(Invoice.client), joinedload(Invoice.items))
        .filter(Invoice.id == invoice_id, Invoice.business_id == business_id)
        .first()
    )
    if not parent:
        raise HTTPException(status_code=404, detail="Original invoice not found")
    if parent.doc_type != "invoice":
        raise HTTPException(status_code=400, detail="Credit notes can only be issued against Tax Invoices")
    if parent.status in ("draft", "cancelled"):
        raise HTTPException(status_code=400, detail="Cannot issue a Credit Note against a draft or cancelled invoice.")
    if not payload.items:
        raise HTTPException(status_code=400, detail="Credit note must include at least one line item")

    credited_map, num_map = _get_credit_maps(db, business_id)
    already_credited = credited_map.get(parent.id, 0.0)

    calc = _compute_totals(
        biz, parent.client, payload.items, 0.0, {}, {}, supply_type=parent.supply_type or "domestic"
    )
    remaining_creditable = round(parent.grand_total - already_credited, 2)
    if calc["grand_total"] > remaining_creditable + 0.01:
        raise HTTPException(
            status_code=400,
            detail=f"Credit note amount exceeds remaining creditable invoice value ({remaining_creditable:,.2f}).",
        )

    cn_num = _generate_invoice_number(db, biz, "credit_note")
    cn = Invoice(
        business_id=business_id,
        client_id=parent.client_id,
        invoice_number=cn_num,
        doc_type="credit_note",
        status="credited",
        supply_type=parent.supply_type or "domestic",
        issue_date=payload.issue_date,
        due_date=payload.issue_date,
        subtotal=calc["subtotal"],
        discount_total=calc["discount_total"],
        tax_total=calc["tax_total"],
        cgst_total=calc["cgst_total"],
        sgst_total=calc["sgst_total"],
        igst_total=calc["igst_total"],
        extra_charges_json="{}",
        grand_total=calc["grand_total"],
        amount_paid=0.0,
        currency=parent.currency,
        exchange_rate=parent.exchange_rate or 1.0,
        parent_invoice_id=parent.id,
        credit_reason=payload.credit_reason,
        notes=payload.notes or f"Credit Note issued against {parent.invoice_number} ({payload.credit_reason}).",
        terms="",
        metadata_json=json.dumps({"parent_invoice_number": parent.invoice_number}),
    )
    db.add(cn)
    db.flush()

    cfg = get_business_config(biz.business_type)
    should_restore = payload.restore_stock and cfg.get("auto_deduct_stock", False)
    for it_in, eff_rate, line_total in calc["computed_items"]:
        cost_snap = it_in.unit_cost_snapshot
        cat_item = _get_scoped_catalog_item(db, business_id, it_in.catalog_item_id)
        if cat_item:
            if cost_snap is None:
                cost_snap = float(cat_item.unit_cost_cogs or 0.0)
            if should_restore and cat_item.item_type in ("product", "part"):
                cat_item.stock_qty = round(cat_item.stock_qty + float(it_in.quantity), 2)
        if cost_snap is None:
            cost_snap = 0.0
        db.add(InvoiceItem(
            invoice_id=cn.id,
            catalog_item_id=it_in.catalog_item_id,
            item_name=it_in.item_name,
            description=it_in.description,
            hsn_sac_code=it_in.hsn_sac_code,
            item_category=it_in.item_category,
            quantity=it_in.quantity,
            unit_label=it_in.unit_label,
            unit_price=it_in.unit_price,
            unit_cost_snapshot=cost_snap,
            discount_pct=it_in.discount_pct,
            tax_rate=eff_rate,
            line_total=line_total,
            custom_fields_json="{}",
        ))

    # Update parent invoice status if fully settled by payment + credits
    new_credited = already_credited + calc["grand_total"]
    if parent.amount_paid + new_credited >= parent.grand_total - 0.01:
        parent.status = "credited" if parent.amount_paid <= 0.01 else "paid"

    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="CREATE_CREDIT_NOTE",
        entity_type="credit_note",
        entity_id=cn.id,
        details_json=json.dumps({
            "credit_note_number": cn.invoice_number,
            "parent_invoice_number": parent.invoice_number,
            "amount": cn.grand_total,
            "reason": payload.credit_reason,
        }),
    ))
    db.commit()
    db.refresh(cn)
    bump_business_cache(business_id)
    credited_map, num_map = _get_credit_maps(db, business_id)
    return _to_out(cn, credited_map, num_map)


@router.get("/{invoice_id}/followup")
def get_invoice_followup_playbook(
    business_id: int,
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate escalating zero-API WhatsApp & Email payment reminder templates."""
    biz = _verify_biz(db, business_id, current_user.id)
    inv = (
        db.query(Invoice)
        .options(joinedload(Invoice.client))
        .filter(Invoice.id == invoice_id, Invoice.business_id == business_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")

    credited_map, _ = _get_credit_maps(db, business_id)
    credited = credited_map.get(inv.id, 0.0)
    balance = max(0.0, round(inv.grand_total - inv.amount_paid - credited, 2))
    days_overdue = (date.today() - inv.due_date).days
    curr = (inv.currency or biz.currency or "INR").upper()
    sym = SUPPORTED_CURRENCIES.get(curr, {}).get("symbol", f"{curr} ")
    bal_str = f"{sym}{balance:,.2f}"
    client_name = inv.client.name if inv.client else "Valued Client"
    client_phone = re.sub(r"[^0-9]", "", (inv.client.phone or "") if inv.client else "")
    if len(client_phone) == 10:
        client_phone = "91" + client_phone
    client_email = (inv.client.email or "") if inv.client else ""

    pay_hint = ""
    if curr == "INR" and validate_upi_id(biz.upi_id or ""):
        pay_hint = f"\nQuick UPI ID: {biz.upi_id} (Ref: {inv.invoice_number})"
    elif (biz.bank_details or "").strip():
        pay_hint = f"\nPayment Details: {biz.bank_details.strip()}"

    if days_overdue <= 0:
        recommended = "due_today"
    elif days_overdue <= 5:
        recommended = "gentle_3d"
    elif days_overdue <= 12:
        recommended = "firm_7d"
    elif days_overdue <= 25:
        recommended = "urgent_14d"
    else:
        recommended = "final_30d"

    stages = [
        {
            "key": "due_today",
            "label": "Due / Upcoming",
            "tone": "Friendly",
            "subject": f"Reminder: Invoice {inv.invoice_number} ({bal_str}) due on {inv.due_date}",
            "message": (
                f"Hi {client_name},\n\n"
                f"Hope you're doing well! This is a quick reminder that Invoice {inv.invoice_number} "
                f"for {bal_str} from {biz.name} is due on {inv.due_date}.{pay_hint}\n\n"
                f"Please let us know if you need another copy of the invoice. Thank you!\n— {biz.name}"
            ),
        },
        {
            "key": "gentle_3d",
            "label": "+3 Days Gentle",
            "tone": "Polite",
            "subject": f"Gentle Follow-up: Invoice {inv.invoice_number} ({bal_str})",
            "message": (
                f"Hi {client_name},\n\n"
                f"Following up on Invoice {inv.invoice_number} ({bal_str}), which was due on {inv.due_date} "
                f"({max(1, days_overdue)} day(s) ago). In case it slipped past your inbox, we'd appreciate it if you could process it soon.{pay_hint}\n\n"
                f"If you've already sent payment, kindly share the UTR/reference number. Thanks!\n— {biz.name}"
            ),
        },
        {
            "key": "firm_7d",
            "label": "+7 Days Firm",
            "tone": "Professional",
            "subject": f"Overdue Payment Notice: Invoice {inv.invoice_number} ({bal_str})",
            "message": (
                f"Dear {client_name},\n\n"
                f"Our records show that Invoice {inv.invoice_number} for {bal_str} is now {max(7, days_overdue)} days past due "
                f"(Due Date: {inv.due_date}). Could you please confirm the expected payment date today?{pay_hint}\n\n"
                f"Regards,\n{biz.name}"
            ),
        },
        {
            "key": "urgent_14d",
            "label": "+14 Days Urgent",
            "tone": "Urgent",
            "subject": f"Urgent: Overdue Balance {bal_str} on Invoice {inv.invoice_number}",
            "message": (
                f"Dear {client_name},\n\n"
                f"Invoice {inv.invoice_number} ({bal_str}) is now {max(14, days_overdue)} days overdue. "
                f"We request immediate settlement to avoid any pause in ongoing orders/services.{pay_hint}\n\n"
                f"Please reply with the payment confirmation at the earliest.\n— {biz.name}"
            ),
        },
        {
            "key": "final_30d",
            "label": "+30 Days Final",
            "tone": "Final Notice",
            "subject": f"Final Payment Notice: Invoice {inv.invoice_number} ({bal_str})",
            "message": (
                f"Dear {client_name},\n\n"
                f"This is a final reminder regarding Invoice {inv.invoice_number} for {bal_str}, "
                f"which remains unpaid {max(30, days_overdue)} days after its due date ({inv.due_date}). "
                f"Kindly clear the balance within 48 hours or contact us to arrange a settlement plan.{pay_hint}\n\n"
                f"Sincerely,\n{biz.name}"
            ),
        },
    ]

    for s in stages:
        s["whatsapp_url"] = (
            f"https://wa.me/{client_phone}?text={quote(s['message'])}"
            if client_phone
            else f"https://wa.me/?text={quote(s['message'])}"
        )
        s["mailto_url"] = f"mailto:{quote(client_email)}?subject={quote(s['subject'])}&body={quote(s['message'])}"

    return {
        "invoice_id": inv.id,
        "invoice_number": inv.invoice_number,
        "client_name": client_name,
        "client_phone": inv.client.phone if inv.client else "",
        "client_email": client_email,
        "balance_due": balance,
        "currency": curr,
        "days_overdue": days_overdue,
        "recommended_stage": recommended,
        "stages": stages,
    }


@router.put("/{invoice_id}", response_model=InvoiceOut)
def update_invoice(
    business_id: int,
    invoice_id: int,
    payload: InvoiceUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = _verify_biz(db, business_id, current_user.id)
    inv = (
        db.query(Invoice)
        .options(joinedload(Invoice.client), joinedload(Invoice.items), joinedload(Invoice.payments))
        .filter(Invoice.id == invoice_id, Invoice.business_id == business_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv.doc_type == "credit_note":
        raise HTTPException(status_code=400, detail="Credit notes are immutable. Delete and reissue if needed.")

    credited_map, num_map = _get_credit_maps(db, business_id)
    credited = credited_map.get(inv.id, 0.0)
    pricing_touched = any(
        getattr(payload, field) is not None
        for field in ("client_id", "supply_type", "cart_discount_pct", "extra_charges", "metadata", "items")
    )
    if pricing_touched and credited > 0.01:
        raise HTTPException(
            status_code=400,
            detail="Cannot edit amounts on an invoice that already has active Credit Notes. Delete the Credit Note first.",
        )

    cfg = get_business_config(biz.business_type)
    was_deducted = _should_deduct_stock(cfg, inv.doc_type, inv.status)
    old_items_snapshot = [(it.catalog_item_id, float(it.quantity)) for it in inv.items]

    base_curr = (biz.currency or "INR").upper()
    if payload.client_id is not None and payload.client_id != inv.client_id:
        new_client = db.query(Client).filter(Client.id == payload.client_id, Client.business_id == business_id).first()
        if not new_client:
            raise HTTPException(status_code=404, detail="Client not found")
        inv.client_id = new_client.id
        inv.client = new_client

    if payload.doc_type is not None:
        inv.doc_type = payload.doc_type
    if payload.supply_type is not None:
        inv.supply_type = payload.supply_type
    if payload.currency is not None:
        new_curr = payload.currency.upper()
        old_curr = (inv.currency or base_curr).upper()
        inv.currency = new_curr
        if new_curr == base_curr:
            inv.exchange_rate = 1.0
        elif new_curr != old_curr and payload.exchange_rate is None:
            base_def = float(SUPPORTED_CURRENCIES.get(base_curr, {}).get("default_rate", 1.0))
            inv.exchange_rate = round(float(SUPPORTED_CURRENCIES.get(new_curr, {}).get("default_rate", 1.0)) / base_def, 4)
    if payload.exchange_rate is not None and payload.exchange_rate > 0:
        inv.exchange_rate = 1.0 if (inv.currency or base_curr).upper() == base_curr else payload.exchange_rate

    if payload.issue_date is not None:
        inv.issue_date = payload.issue_date
    if payload.due_date is not None:
        inv.due_date = payload.due_date
    if inv.due_date < inv.issue_date:
        raise HTTPException(status_code=400, detail="Due date cannot be earlier than the issue date.")
    if payload.notes is not None:
        inv.notes = payload.notes
    if payload.terms is not None:
        inv.terms = payload.terms
    if payload.metadata is not None:
        inv.metadata_json = json.dumps(payload.metadata)
    if payload.extra_charges is not None:
        inv.extra_charges_json = json.dumps(payload.extra_charges)
    if payload.cart_discount_pct is not None:
        inv.cart_discount_pct = round(float(payload.cart_discount_pct), 4)
    if payload.status is not None:
        if payload.status == "paid" and inv.amount_paid + credited < inv.grand_total - 0.01:
            raise HTTPException(
                status_code=400,
                detail="Record a payment to mark this invoice paid so cash-flow reports stay accurate.",
            )
        inv.status = payload.status

    if pricing_touched:
        items_source = payload.items if payload.items is not None else inv.items
        eff_cart_disc = float(inv.cart_discount_pct or 0.0)
        calc = _compute_totals(
            biz,
            inv.client,
            items_source,
            eff_cart_disc,
            json.loads(inv.extra_charges_json or "{}"),
            json.loads(inv.metadata_json or "{}"),
            supply_type=inv.supply_type or "domestic",
        )
        if calc["grand_total"] < inv.amount_paid - 0.01:
            raise HTTPException(
                status_code=400,
                detail=f"Updated total ({calc['grand_total']:,.2f}) cannot be less than amount already paid ({inv.amount_paid:,.2f}).",
            )
        inv.subtotal = calc["subtotal"]
        inv.discount_total = calc["discount_total"]
        inv.tax_total = calc["tax_total"]
        inv.cgst_total = calc["cgst_total"]
        inv.sgst_total = calc["sgst_total"]
        inv.igst_total = calc["igst_total"]
        inv.grand_total = calc["grand_total"]

        if payload.items is not None:
            # Revert previously deducted stock before replacing items
            if was_deducted:
                for old_cid, old_qty in old_items_snapshot:
                    if old_cid:
                        old_cat = db.query(CatalogItem).filter(
                            CatalogItem.id == old_cid, CatalogItem.business_id == business_id
                        ).first()
                        if old_cat and old_cat.item_type in ("product", "part"):
                            old_cat.stock_qty = round(old_cat.stock_qty + old_qty, 2)

            db.query(InvoiceItem).filter(InvoiceItem.invoice_id == inv.id).delete()
            new_deduct = _should_deduct_stock(cfg, inv.doc_type, inv.status)
            for it_in, eff_rate, line_total in calc["computed_items"]:
                cat_item = _get_scoped_catalog_item(db, business_id, it_in.catalog_item_id)
                cost_snap = it_in.unit_cost_snapshot
                if cat_item:
                    if cost_snap is None:
                        cost_snap = float(cat_item.unit_cost_cogs or 0.0)
                    if new_deduct and cat_item.item_type in ("product", "part"):
                        cat_item.stock_qty = max(0.0, round(cat_item.stock_qty - float(it_in.quantity), 2))
                if cost_snap is None:
                    cost_snap = 0.0
                db.add(InvoiceItem(
                    invoice_id=inv.id,
                    catalog_item_id=it_in.catalog_item_id,
                    item_name=it_in.item_name,
                    description=it_in.description,
                    hsn_sac_code=it_in.hsn_sac_code,
                    item_category=it_in.item_category,
                    quantity=it_in.quantity,
                    unit_label=it_in.unit_label,
                    unit_price=it_in.unit_price,
                    unit_cost_snapshot=cost_snap,
                    discount_pct=it_in.discount_pct,
                    tax_rate=eff_rate,
                    line_total=line_total,
                    custom_fields_json=json.dumps(it_in.custom_fields_json or {}),
                ))
    else:
        # Handle status-only stock transitions (e.g., draft -> sent or sent -> cancelled)
        now_deduct = _should_deduct_stock(cfg, inv.doc_type, inv.status)
        if was_deducted and not now_deduct:
            for old_cid, old_qty in old_items_snapshot:
                if old_cid:
                    old_cat = db.query(CatalogItem).filter(
                        CatalogItem.id == old_cid, CatalogItem.business_id == business_id
                    ).first()
                    if old_cat and old_cat.item_type in ("product", "part"):
                        old_cat.stock_qty = round(old_cat.stock_qty + old_qty, 2)
        elif not was_deducted and now_deduct:
            for old_cid, old_qty in old_items_snapshot:
                if old_cid:
                    old_cat = db.query(CatalogItem).filter(
                        CatalogItem.id == old_cid, CatalogItem.business_id == business_id
                    ).first()
                    if old_cat and old_cat.item_type in ("product", "part"):
                        old_cat.stock_qty = max(0.0, round(old_cat.stock_qty - old_qty, 2))

    _sync_parent_status(inv, credited)
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="UPDATE_INVOICE",
        entity_type=inv.doc_type,
        entity_id=inv.id,
        details_json=json.dumps({
            "invoice_number": inv.invoice_number,
            "status": inv.status,
            "grand_total": inv.grand_total,
            "currency": inv.currency,
        }),
    ))
    db.commit()
    db.refresh(inv)
    bump_business_cache(business_id)
    credited_map, num_map = _get_credit_maps(db, business_id)
    return _to_out(inv, credited_map, num_map)


@router.post("/{invoice_id}/convert", response_model=InvoiceOut)
def convert_quote_to_invoice(
    business_id: int,
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """1-Click Convert Quote/Proforma -> Tax Invoice with automatic stock deduction."""
    biz = _verify_biz(db, business_id, current_user.id)
    inv = (
        db.query(Invoice)
        .options(joinedload(Invoice.client), joinedload(Invoice.items), joinedload(Invoice.payments))
        .filter(Invoice.id == invoice_id, Invoice.business_id == business_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Document not found")
    if inv.doc_type in ("invoice", "credit_note"):
        return _to_out(inv)
    if inv.status == "cancelled":
        raise HTTPException(status_code=400, detail="Cannot convert a cancelled quote or proforma.")

    orig_quote_date = inv.issue_date.isoformat()
    meta = {}
    try:
        meta = json.loads(inv.metadata_json or "{}")
    except Exception:
        meta = {}
    meta["converted_from_quote_date"] = orig_quote_date
    meta["converted_on"] = date.today().isoformat()

    inv.doc_type = "invoice"
    inv.invoice_number = _generate_invoice_number(db, biz, "invoice")
    inv.status = "sent"
    inv.issue_date = date.today()
    inv.due_date = date.today() + timedelta(days=biz.default_payment_terms)
    inv.metadata_json = json.dumps(meta)

    cfg = get_business_config(biz.business_type)
    if cfg.get("auto_deduct_stock", False):
        for it in inv.items:
            if it.catalog_item_id:
                cat = db.query(CatalogItem).filter(
                    CatalogItem.id == it.catalog_item_id, CatalogItem.business_id == business_id
                ).first()
                if cat and cat.item_type in ("product", "part"):
                    cat.stock_qty = max(0.0, round(cat.stock_qty - it.quantity, 2))

    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="CONVERT_TO_INVOICE",
        entity_type="invoice",
        entity_id=inv.id,
        details_json=json.dumps({"new_invoice_number": inv.invoice_number}),
    ))
    db.commit()
    db.refresh(inv)
    bump_business_cache(business_id)
    return _to_out(inv)


@router.post("/{invoice_id}/payments", response_model=PaymentOut)
def record_payment(
    business_id: int,
    invoice_id: int,
    payload: PaymentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    inv = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.business_id == business_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv.doc_type != "invoice":
        raise HTTPException(status_code=400, detail="Payments can only be recorded against finalized Tax Invoices.")
    if inv.status in ("draft", "cancelled"):
        raise HTTPException(status_code=400, detail=f"Cannot record payment on a {inv.status} invoice.")
    if not math.isfinite(payload.amount) or payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Payment amount must be a positive finite number.")

    credited_map, _ = _get_credit_maps(db, business_id)
    credited = credited_map.get(inv.id, 0.0)
    net_due = max(0.0, round(inv.grand_total - credited, 2))
    remaining = max(0.0, round(net_due - inv.amount_paid, 2))
    if remaining <= 0.01:
        raise HTTPException(status_code=400, detail="This invoice is already fully settled.")
    if payload.amount > remaining + 0.01:
        raise HTTPException(
            status_code=400,
            detail=f"Payment ({payload.amount:,.2f}) exceeds remaining balance ({remaining:,.2f}).",
        )

    pay = Payment(
        invoice_id=inv.id,
        business_id=business_id,
        amount=round(min(payload.amount, remaining), 2),
        payment_date=payload.payment_date,
        payment_method=payload.payment_method,
        reference_number=payload.reference_number,
        notes=payload.notes,
    )
    db.add(pay)
    inv.amount_paid = round(inv.amount_paid + pay.amount, 2)
    _sync_parent_status(inv, credited)

    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="RECORD_PAYMENT",
        entity_type="payment",
        entity_id=inv.id,
        details_json=json.dumps({"invoice_number": inv.invoice_number, "amount": pay.amount, "method": pay.payment_method}),
    ))
    db.commit()
    db.refresh(pay)
    bump_business_cache(business_id)
    return pay


@router.delete("/{invoice_id}/payments/{payment_id}")
def delete_payment(
    business_id: int,
    invoice_id: int,
    payment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    inv = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.business_id == business_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    pay = db.query(Payment).filter(
        Payment.id == payment_id, Payment.invoice_id == invoice_id, Payment.business_id == business_id
    ).first()
    if not pay:
        raise HTTPException(status_code=404, detail="Payment record not found")

    amt = float(pay.amount or 0.0)
    db.delete(pay)
    db.flush()
    remaining_sum = sum(float(p.amount or 0.0) for p in db.query(Payment).filter(Payment.invoice_id == inv.id).all())
    inv.amount_paid = round(max(0.0, remaining_sum), 2)
    credited_map, _ = _get_credit_maps(db, business_id)
    _sync_parent_status(inv, credited_map.get(inv.id, 0.0))
    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="VOID_PAYMENT",
        entity_type="payment",
        entity_id=inv.id,
        details_json=json.dumps({"invoice_number": inv.invoice_number, "voided_amount": amt}),
    ))
    db.commit()
    bump_business_cache(business_id)
    return {"status": "deleted", "amount_paid": inv.amount_paid, "invoice_status": inv.status}


@router.get("/{invoice_id}/pdf")
def download_invoice_pdf(
    business_id: int,
    invoice_id: int,
    theme: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = _verify_biz(db, business_id, current_user.id)
    inv = (
        db.query(Invoice)
        .options(joinedload(Invoice.client), joinedload(Invoice.items))
        .filter(Invoice.id == invoice_id, Invoice.business_id == business_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    credited_map, num_map = _get_credit_maps(db, business_id)
    pdf_bytes = generate_invoice_pdf(
        inv,
        biz,
        inv.client,
        theme=theme,
        credited_amount=credited_map.get(inv.id, 0.0),
        parent_invoice_number=num_map.get(inv.parent_invoice_id) if inv.parent_invoice_id else None,
    )
    safe_fname = re.sub(r'[^A-Za-z0-9._-]', '_', inv.invoice_number or "invoice")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{safe_fname}.pdf"'},
    )


@router.get("/{invoice_id}/qr")
def get_invoice_qr(
    business_id: int,
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = _verify_biz(db, business_id, current_user.id)
    inv = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.business_id == business_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    credited_map, _ = _get_credit_maps(db, business_id)
    qr_bytes = generate_payment_qr_bytes(biz, inv, credited_amount=credited_map.get(inv.id, 0.0))
    if not qr_bytes:
        raise HTTPException(
            status_code=400,
            detail="UPI QR is only available for INR invoices when a valid UPI ID is configured in Workspace Settings.",
        )
    return Response(content=qr_bytes, media_type="image/png")


@router.delete("/{invoice_id}")
def delete_invoice(
    business_id: int,
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = _verify_biz(db, business_id, current_user.id)
    inv = (
        db.query(Invoice)
        .options(joinedload(Invoice.items))
        .filter(Invoice.id == invoice_id, Invoice.business_id == business_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    linked_cn = db.query(Invoice).filter(Invoice.parent_invoice_id == inv.id, Invoice.status != "cancelled").first()
    if linked_cn:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete invoice {inv.invoice_number} because Credit Note {linked_cn.invoice_number} references it. Delete the Credit Note first.",
        )

    cfg = get_business_config(biz.business_type)
    if _should_deduct_stock(cfg, inv.doc_type, inv.status):
        for it in inv.items:
            if it.catalog_item_id:
                cat = db.query(CatalogItem).filter(
                    CatalogItem.id == it.catalog_item_id, CatalogItem.business_id == business_id
                ).first()
                if cat and cat.item_type in ("product", "part"):
                    cat.stock_qty = round(cat.stock_qty + float(it.quantity), 2)

    parent_id = inv.parent_invoice_id if inv.doc_type == "credit_note" else None
    inv_num = inv.invoice_number
    doc_type = inv.doc_type
    db.delete(inv)
    db.flush()

    if parent_id:
        parent = db.query(Invoice).filter(Invoice.id == parent_id, Invoice.business_id == business_id).first()
        if parent:
            credited_map, _ = _get_credit_maps(db, business_id)
            _sync_parent_status(parent, credited_map.get(parent.id, 0.0))

    db.add(AuditLog(
        business_id=business_id,
        user_id=current_user.id,
        action="DELETE_INVOICE" if doc_type != "credit_note" else "DELETE_CREDIT_NOTE",
        entity_type=doc_type,
        entity_id=invoice_id,
        details_json=json.dumps({"invoice_number": inv_num}),
    ))
    db.commit()
    bump_business_cache(business_id)
    return {"status": "deleted"}
