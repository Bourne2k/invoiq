import io
import json
import math
from typing import Any, Dict, List
from urllib.parse import quote

import httpx
import qrcode
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from ..analytics.cache import bump_business_cache, get_or_compute
from ..auth import get_current_user
from ..business_configs import (
    BUSINESS_CONFIGS,
    INDIAN_STATES,
    SUPPLY_TYPES,
    SUPPORTED_CURRENCIES,
    get_business_config,
    validate_upi_id,
)
from ..database import get_db
from ..models import AuditLog, BusinessProfile, CatalogItem, Client, Invoice, InvoiceItem, Payment, RecurringSchedule, User
from ..schemas import AuditLogOut, BusinessProfileCreate, BusinessProfileOut, BusinessProfileUpdate

router = APIRouter(prefix="/api/businesses", tags=["Business Workspaces"])

FX_CACHE_TTL_SECONDS = 6 * 3600.0


def _fetch_live_fx_rates(base: str = "INR") -> Dict[str, Any]:
    """Fetch live ECB reference rates from Frankfurter API (free, zero API key),
    returning {currency: units_of_base_per_1_currency}. Falls back cleanly to defaults.
    """
    base_u = (base or "INR").upper()
    fallback_base_inr = float(SUPPORTED_CURRENCIES.get(base_u, {}).get("default_rate", 1.0))
    fallback_rates = {
        code: round(float(spec["default_rate"]) / fallback_base_inr, 4)
        for code, spec in SUPPORTED_CURRENCIES.items()
    }
    fallback_rates[base_u] = 1.0

    symbols = [c for c in SUPPORTED_CURRENCIES if c != base_u and c != "AED"]
    url = f"https://api.frankfurter.dev/v1/latest?base={base_u}&symbols={','.join(symbols)}"
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.get(url)
            resp.raise_for_status()
            payload = resp.json()
        raw_rates = payload.get("rates") or {}
        if not raw_rates:
            raise ValueError("Empty rates payload")

        # API gives: 1 BASE = r TARGET  ==>  1 TARGET = (1 / r) BASE
        rates: Dict[str, float] = {base_u: 1.0}
        for code in SUPPORTED_CURRENCIES:
            if code == base_u:
                continue
            r_val = raw_rates.get(code)
            if r_val and float(r_val) > 0:
                rates[code] = round(1.0 / float(r_val), 4)
            elif code == "AED" and "USD" in rates:
                # Official UAE Dirham peg: 1 USD = 3.6725 AED
                rates["AED"] = round(rates["USD"] / 3.6725, 4)
            else:
                rates[code] = fallback_rates[code]

        return {
            "base": base_u,
            "date": payload.get("date") or "",
            "source": "frankfurter_ecb",
            "rates": rates,
        }
    except Exception:
        return {
            "base": base_u,
            "date": "",
            "source": "fallback",
            "rates": fallback_rates,
        }


@router.get("/configs")
def list_business_configs():
    return {
        "archetypes": BUSINESS_CONFIGS,
        "states": INDIAN_STATES,
        "currencies": SUPPORTED_CURRENCIES,
        "supply_types": SUPPLY_TYPES,
    }


@router.get("/fx-rates")
def get_fx_rates(base: str = "INR", refresh: bool = False):
    base_u = (base or "INR").upper()
    if base_u not in SUPPORTED_CURRENCIES:
        raise HTTPException(status_code=400, detail=f"Unsupported base currency: {base_u}")
    if refresh:
        return _fetch_live_fx_rates(base_u)
    return get_or_compute(("fx_rates", base_u), FX_CACHE_TTL_SECONDS, lambda: _fetch_live_fx_rates(base_u))


@router.get("", response_model=List[BusinessProfileOut])
def list_businesses(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return (
        db.query(BusinessProfile)
        .filter(BusinessProfile.user_id == current_user.id)
        .order_by(BusinessProfile.id.asc())
        .all()
    )


@router.post("", response_model=BusinessProfileOut)
def create_business(
    payload: BusinessProfileCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    upi_clean = (payload.upi_id or "").strip()
    if upi_clean and not validate_upi_id(upi_clean):
        raise HTTPException(
            status_code=400,
            detail="Invalid UPI ID format. Use a valid NPCI VPA like merchant@okhdfcbank or leave blank.",
        )

    cfg = payload.config_json if payload.config_json is not None else get_business_config(payload.business_type)
    biz = BusinessProfile(
        user_id=current_user.id,
        name=payload.name.strip(),
        business_type=payload.business_type,
        currency=payload.currency,
        tax_regime=payload.tax_regime,
        state_code=payload.state_code,
        gstin_or_tax_id=payload.gstin_or_tax_id,
        address=payload.address,
        logo_url=payload.logo_url,
        theme_color=payload.theme_color,
        default_payment_terms=payload.default_payment_terms or cfg.get("default_payment_terms", 15),
        upi_id=upi_clean,
        upi_qr_lock_amount=payload.upi_qr_lock_amount,
        lut_arn=(payload.lut_arn or "").strip(),
        bank_details=(payload.bank_details or "").strip(),
        config_json=json.dumps(cfg),
    )
    db.add(biz)
    db.flush()
    db.add(AuditLog(
        business_id=biz.id,
        user_id=current_user.id,
        action="CREATE_BUSINESS",
        entity_type="business_profile",
        entity_id=biz.id,
        details_json=json.dumps({"name": biz.name, "business_type": biz.business_type}),
    ))
    db.commit()
    db.refresh(biz)
    bump_business_cache(biz.id)
    return biz


@router.put("/{business_id}", response_model=BusinessProfileOut)
def update_business(
    business_id: int,
    payload: BusinessProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == current_user.id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    data = payload.model_dump(exclude_unset=True)
    if "upi_id" in data:
        upi_clean = (data["upi_id"] or "").strip()
        if upi_clean and not validate_upi_id(upi_clean):
            raise HTTPException(
                status_code=400,
                detail="Invalid UPI ID format. Use a valid NPCI VPA like merchant@okhdfcbank or leave blank.",
            )
        data["upi_id"] = upi_clean
    if "lut_arn" in data and data["lut_arn"] is not None:
        data["lut_arn"] = data["lut_arn"].strip()
    if "bank_details" in data and data["bank_details"] is not None:
        data["bank_details"] = data["bank_details"].strip()

    existing_goals = None
    try:
        old_cfg = json.loads(biz.config_json or "{}")
        if isinstance(old_cfg, dict) and old_cfg.get("goals"):
            existing_goals = old_cfg["goals"]
    except Exception:
        existing_goals = None

    if "config_json" in data and data["config_json"] is not None:
        new_cfg = dict(data["config_json"])
        if existing_goals and "goals" not in new_cfg:
            new_cfg["goals"] = existing_goals
        data["config_json"] = json.dumps(new_cfg)
    elif "business_type" in data and data["business_type"] != biz.business_type:
        new_cfg = dict(get_business_config(data["business_type"]))
        if existing_goals:
            new_cfg["goals"] = existing_goals
        data["config_json"] = json.dumps(new_cfg)
    for k, v in data.items():
        setattr(biz, k, v)
    db.add(AuditLog(
        business_id=biz.id,
        user_id=current_user.id,
        action="UPDATE_BUSINESS",
        entity_type="business_profile",
        entity_id=biz.id,
        details_json=json.dumps({"fields": sorted(data.keys())}),
    ))
    db.commit()
    db.refresh(biz)
    bump_business_cache(biz.id)
    return biz


@router.delete("/{business_id}")
def delete_business(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == current_user.id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    name = biz.name
    # Delete child records in explicit FK-safe order (works with RESTRICT on SQLite & PostgreSQL)
    inv_ids = [r[0] for r in db.query(Invoice.id).filter(Invoice.business_id == business_id).all()]
    if inv_ids:
        db.query(Payment).filter(Payment.business_id == business_id).delete(synchronize_session=False)
        db.query(InvoiceItem).filter(InvoiceItem.invoice_id.in_(inv_ids)).delete(synchronize_session=False)
        # Clear self-referencing parent_invoice_id before deleting invoices/credit notes
        db.query(Invoice).filter(Invoice.business_id == business_id).update(
            {Invoice.parent_invoice_id: None}, synchronize_session=False
        )
        db.query(Invoice).filter(Invoice.business_id == business_id).delete(synchronize_session=False)
    db.query(RecurringSchedule).filter(RecurringSchedule.business_id == business_id).delete(synchronize_session=False)
    db.query(CatalogItem).filter(CatalogItem.business_id == business_id).delete(synchronize_session=False)
    db.query(Client).filter(Client.business_id == business_id).delete(synchronize_session=False)
    db.query(AuditLog).filter(AuditLog.business_id == business_id).delete(synchronize_session=False)
    db.delete(biz)
    db.commit()
    bump_business_cache(business_id)
    return {"status": "deleted", "id": business_id, "name": name}


@router.get("/{business_id}/upi-qr-preview")
def get_upi_qr_preview(
    business_id: int,
    amount: float = 0.0,
    invoice_number: str = "PREVIEW",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate a real scannable NPCI UPI QR PNG for the live Invoice Builder preview."""
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == current_user.id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    upi_handle = (biz.upi_id or "").strip()
    if not validate_upi_id(upi_handle):
        raise HTTPException(status_code=400, detail="No valid UPI ID configured for this workspace.")
    payee_name = quote(biz.name[:40])
    txn_note = quote(f"Inv-{invoice_number[:24]}")
    upi_uri = f"upi://pay?pa={upi_handle}&pn={payee_name}&cu=INR&tn={txn_note}"
    if getattr(biz, "upi_qr_lock_amount", True) and math.isfinite(amount) and 0 < amount <= 1_000_000_000:
        upi_uri += f"&am={round(amount, 2):.2f}"

    qr = qrcode.QRCode(version=1, box_size=5, border=2)
    qr.add_data(upi_uri)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0F172A", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(
        content=buf.getvalue(),
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=120"},
    )


@router.get("/{business_id}/audit-logs", response_model=List[AuditLogOut])
def get_audit_logs(
    business_id: int,
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == current_user.id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    safe_limit = max(1, min(200, int(limit or 50)))
    return (
        db.query(AuditLog)
        .filter(AuditLog.business_id == business_id)
        .order_by(AuditLog.timestamp.desc())
        .limit(safe_limit)
        .all()
    )
