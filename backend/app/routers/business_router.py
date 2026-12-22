import json
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..analytics.cache import bump_business_cache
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
from ..models import AuditLog, BusinessProfile, User
from ..schemas import AuditLogOut, BusinessProfileCreate, BusinessProfileOut, BusinessProfileUpdate

router = APIRouter(prefix="/api/businesses", tags=["Business Workspaces"])


@router.get("/configs")
def list_business_configs():
    return {
        "archetypes": BUSINESS_CONFIGS,
        "states": INDIAN_STATES,
        "currencies": SUPPORTED_CURRENCIES,
        "supply_types": SUPPLY_TYPES,
    }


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

    if "config_json" in data and data["config_json"] is not None:
        data["config_json"] = json.dumps(data["config_json"])
    elif "business_type" in data and data["business_type"] != biz.business_type:
        data["config_json"] = json.dumps(get_business_config(data["business_type"]))
    for k, v in data.items():
        setattr(biz, k, v)
    db.commit()
    db.refresh(biz)
    bump_business_cache(biz.id)
    return biz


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
    return (
        db.query(AuditLog)
        .filter(AuditLog.business_id == business_id)
        .order_by(AuditLog.timestamp.desc())
        .limit(limit)
        .all()
    )
