from datetime import date
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from ..analytics.cache import bump_business_cache
from ..analytics.engine import (
    compute_anomalies_and_insights,
    compute_cashflow_aging_and_reliability,
    compute_dashboard_bundle,
    compute_kpis,
    compute_pareto_and_concentration,
    compute_profitability_and_discount_leakage,
    compute_revenue_forecast,
    compute_rfm_segmentation,
    compute_tax_summary,
    export_tax_ledger_csv,
)
from ..analytics.growth_and_gst import (
    compute_cashflow_deep,
    compute_growth_and_aspirations,
    compute_gstr1_pack,
    export_gstr1_csv,
    save_business_goals,
)
from ..auth import get_current_user
from ..database import get_db
from ..models import BusinessProfile, User

router = APIRouter(prefix="/api/analytics/{business_id}", tags=["Deep Sales Analytics & Intelligence"])


class GoalsUpdateRequest(BaseModel):
    monthly_revenue_target: Optional[float] = Field(default=None, gt=0, le=1e12, allow_inf_nan=False)
    quarterly_revenue_target: Optional[float] = Field(default=None, gt=0, le=1e12, allow_inf_nan=False)
    annual_revenue_target: Optional[float] = Field(default=None, gt=0, le=1e13, allow_inf_nan=False)
    target_gross_margin_pct: Optional[float] = Field(default=None, gt=0, le=100, allow_inf_nan=False)
    target_dso_days: Optional[float] = Field(default=None, ge=0, le=365, allow_inf_nan=False)
    milestone_label: Optional[str] = Field(default=None, max_length=120)


def _verify_biz(db: Session, business_id: int, user_id: int):
    biz = db.query(BusinessProfile).filter(
        BusinessProfile.id == business_id, BusinessProfile.user_id == user_id
    ).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business workspace not found")
    return biz


@router.get("/dashboard-bundle")
def analytics_dashboard_bundle(
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_dashboard_bundle(db, business_id, start_date, end_date)


@router.get("/overview")
def analytics_overview(
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_kpis(db, business_id, start_date, end_date)


@router.get("/growth-hub")
def analytics_growth_hub(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_growth_and_aspirations(db, business_id)


@router.put("/goals")
def analytics_update_goals(
    business_id: int,
    payload: GoalsUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    biz = _verify_biz(db, business_id, current_user.id)
    saved = save_business_goals(db, biz, payload.model_dump(exclude_unset=True))
    bump_business_cache(business_id)
    return {"status": "updated", "goals": saved}


@router.get("/cashflow-deep")
def analytics_cashflow_deep(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_cashflow_deep(db, business_id)


@router.get("/gstr1")
def analytics_gstr1(
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_gstr1_pack(db, business_id, start_date, end_date)


@router.get("/gstr1-export.csv")
def analytics_gstr1_export_csv(
    business_id: int,
    section: Literal["hsn", "b2b", "b2c", "exports", "credit_notes"] = "hsn",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    csv_text = export_gstr1_csv(db, business_id, section=section, start_date=start_date, end_date=end_date)
    return StreamingResponse(
        iter([csv_text]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=invoiq_gstr1_{section}_biz_{business_id}.csv"},
    )


@router.get("/forecast")
def analytics_forecast(
    business_id: int,
    months_ahead: int = Query(default=3, ge=1, le=24),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_revenue_forecast(db, business_id, months_ahead=months_ahead)


@router.get("/rfm")
def analytics_rfm(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_rfm_segmentation(db, business_id)


@router.get("/pareto")
def analytics_pareto(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_pareto_and_concentration(db, business_id)


@router.get("/cashflow")
def analytics_cashflow(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_cashflow_aging_and_reliability(db, business_id)


@router.get("/profitability")
def analytics_profitability(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_profitability_and_discount_leakage(db, business_id)


@router.get("/anomalies")
def analytics_anomalies(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_anomalies_and_insights(db, business_id)


@router.get("/tax-summary")
def analytics_tax_summary(
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    return compute_tax_summary(db, business_id, start_date, end_date)


@router.get("/tax-export.csv")
def analytics_tax_export_csv(
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _verify_biz(db, business_id, current_user.id)
    csv_text = export_tax_ledger_csv(db, business_id, start_date, end_date)
    return StreamingResponse(
        iter([csv_text]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=invoiq_tax_ledger_biz_{business_id}.csv"},
    )
