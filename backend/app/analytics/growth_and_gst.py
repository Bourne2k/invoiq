"""Phase B: Holistic Entrepreneur Growth Hub, 13-Week Cash Flow, Profit-vs-Cash Gap & CA-Ready GSTR-1 Engine."""
import csv
import io
import json
import re
from datetime import date, timedelta
from typing import Any, Dict, Optional

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from ..business_configs import INDIAN_STATES, format_money, sanitize_csv_cell
from ..models import BusinessProfile, Client, Invoice, InvoiceItem
from .engine import (
    Frames,
    _is_current_partial_month,
    _load_business_frames,
    compute_cashflow_aging_and_reliability,
    compute_kpis,
    compute_pareto_and_concentration,
    compute_profitability_and_discount_leakage,
    compute_revenue_forecast,
    compute_rfm_segmentation,
)

GSTIN_REGEX = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$")
_GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def compute_gstin_check_digit(first14: str) -> str:
    """Official GSTN mod-36 check digit over the first 14 characters of a GSTIN."""
    total = 0
    for idx, ch in enumerate(first14.upper()):
        val = _GSTIN_CHARS.index(ch)
        factor = 1 if idx % 2 == 0 else 2
        prod = val * factor
        total += (prod // 36) + (prod % 36)
    rem = total % 36
    check_val = (36 - rem) % 36
    return _GSTIN_CHARS[check_val]


def validate_gstin(gstin: str) -> bool:
    """Validate 15-character GSTIN format, valid state code, AND official mod-36 check digit."""
    if not gstin or not gstin.strip():
        return False
    g = gstin.strip().upper()
    if not GSTIN_REGEX.match(g):
        return False
    if g[:2] not in INDIAN_STATES or g[:2] == "96":
        return False
    try:
        return compute_gstin_check_digit(g[:14]) == g[14]
    except ValueError:
        return False


def _get_or_default_goals(biz: BusinessProfile, trailing_monthly_avg: float) -> Dict[str, Any]:
    try:
        cfg = json.loads(biz.config_json or "{}")
    except Exception:
        cfg = {}
    saved = cfg.get("goals") or {}
    base_m = max(100000.0, round(trailing_monthly_avg * 1.15, -3)) if trailing_monthly_avg > 0 else 500000.0
    return {
        "monthly_revenue_target": float(saved.get("monthly_revenue_target") or base_m),
        "quarterly_revenue_target": float(saved.get("quarterly_revenue_target") or round(base_m * 3, -3)),
        "annual_revenue_target": float(saved.get("annual_revenue_target") or round(base_m * 12, -4)),
        "target_gross_margin_pct": float(saved.get("target_gross_margin_pct") or 30.0),
        "target_dso_days": float(saved.get("target_dso_days") or 20.0),
        "milestone_label": str(saved.get("milestone_label") or "Scale to Next Revenue Milestone"),
    }


def save_business_goals(db: Session, biz: BusinessProfile, goals_patch: Dict[str, Any]) -> Dict[str, Any]:
    try:
        cfg = json.loads(biz.config_json or "{}")
    except Exception:
        cfg = {}
    existing = cfg.get("goals") or {}
    for k in (
        "monthly_revenue_target",
        "quarterly_revenue_target",
        "annual_revenue_target",
        "target_gross_margin_pct",
        "target_dso_days",
        "milestone_label",
    ):
        if k in goals_patch and goals_patch[k] is not None:
            existing[k] = goals_patch[k]
    cfg["goals"] = existing
    biz.config_json = json.dumps(cfg)
    db.commit()
    db.refresh(biz)
    return existing


def _build_milestones(currency: str, trailing_12m_rev: float):
    curr = (currency or "INR").upper()
    if curr == "INR":
        steps = [1000000, 2500000, 5000000, 10000000, 25000000, 50000000]
        fmt = lambda amt: f"₹{amt / 100000:.0f}L/yr" if amt < 10000000 else f"₹{amt / 10000000:.1f}Cr/yr"
    else:
        sym = {"USD": "$", "EUR": "€", "GBP": "£", "AED": "AED ", "SGD": "S$", "AUD": "A$", "CAD": "C$"}.get(curr, f"{curr} ")
        steps = [25000, 50000, 100000, 250000, 500000, 1000000]
        fmt = lambda amt: f"{sym}{amt / 1000:.0f}K/yr" if amt < 1000000 else f"{sym}{amt / 1000000:.1f}M/yr"

    milestones = []
    next_milestone = None
    for amt in steps:
        reached = trailing_12m_rev >= amt
        if not reached and next_milestone is None:
            next_milestone = amt
        milestones.append({
            "label": fmt(amt),
            "amount": amt,
            "reached": reached,
            "progress_pct": round(min(100.0, (trailing_12m_rev / amt * 100.0)) if amt > 0 else 0.0, 1),
        })
    return milestones, next_milestone


def compute_growth_and_aspirations(
    db: Session,
    business_id: int,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    """Holistic Entrepreneur Command Center reusing a single frame load."""
    base = frames if frames is not None else _load_business_frames(db, business_id)
    biz, inv_df, items_df, clients_df, payments_df, _, _ = base

    kpis = compute_kpis(db, business_id, frames=base)
    pareto = compute_pareto_and_concentration(db, business_id, frames=base)
    rfm = compute_rfm_segmentation(db, business_id, frames=base)
    prof = compute_profitability_and_discount_leakage(db, business_id, frames=base)
    forecast = compute_revenue_forecast(db, business_id, months_ahead=3, frames=base)

    today = date.today()
    month_start = today.replace(day=1)
    q_month = ((today.month - 1) // 3) * 3 + 1
    quarter_start = date(today.year, q_month, 1)
    trailing_12m_start = today - timedelta(days=365)

    # Empty workspace guard: never fabricate fake scores/grades on 0 invoices!
    if inv_df.empty:
        from ..models import CatalogItem
        clients_count = int(len(clients_df))
        catalog_count = int(db.query(CatalogItem).filter(CatalogItem.business_id == business_id).count())
        goals = _get_or_default_goals(biz, 0.0)
        milestones, next_milestone = _build_milestones(biz.currency, 0.0)
        open_quotes = (
            db.query(Invoice.grand_total, Invoice.exchange_rate)
            .filter(
                Invoice.business_id == business_id,
                Invoice.doc_type.in_(["quote", "proforma"]),
                Invoice.status != "cancelled",
            )
            .all()
        )
        next_month = (month_start + timedelta(days=32)).replace(day=1)
        days_left = max(0, (next_month - month_start).days - ((today - month_start).days + 1))
        return {
            "currency": biz.currency,
            "has_data": False,
            "setup_status": {
                "clients_count": clients_count,
                "catalog_count": catalog_count,
                "invoices_count": 0,
            },
            "health_scorecard": {
                "total_score": None,
                "grade": "Awaiting Data",
                "pillars": [],
            },
            "goals": goals,
            "attainment": {
                "current_month_revenue": 0.0,
                "monthly_pct": 0.0,
                "days_left_in_month": days_left,
                "required_daily_run_rate": round(goals["monthly_revenue_target"] / max(1, days_left), 2),
                "current_quarter_revenue": 0.0,
                "quarterly_pct": 0.0,
                "trailing_12m_revenue": 0.0,
                "annual_pct": 0.0,
                "annualized_run_rate": 0.0,
                "export_revenue": 0.0,
                "export_share_pct": 0.0,
            },
            "milestones": milestones,
            "next_milestone": next_milestone,
            "top_levers": [],
            "simulator_baseline": {
                "annual_revenue": 0.0,
                "gross_margin_pct": 0.0,
                "aov": 0.0,
                "active_clients": 0,
                "avg_orders_per_client": 0.0,
                "discount_erosion_pct": 0.0,
            },
            "quote_funnel": {
                "open_quotes_count": len(open_quotes),
                "open_pipeline_value": round(sum(float(gt) * float(fx or 1.0) for gt, fx in open_quotes), 2),
                "converted_count": 0,
                "win_rate_pct": 0.0,
                "avg_days_to_close": None,
            },
            "forecast_confidence": {
                "tier": "No Data",
                "r2_score": 0.0,
                "mape_pct": 0.0,
                "note": "Create invoices across a few months to unlock holdout-validated revenue forecasting.",
            },
        }

    if not inv_df.empty:
        inv_df["ym"] = inv_df["issue_date"].dt.to_period("M")
        monthly = inv_df.groupby("ym")["net_grand_total"].sum().sort_index()
        # Exclude incomplete current month from momentum & annualized run rate
        completed = monthly[[not _is_current_partial_month(p, today) for p in monthly.index]]
        m_basis = completed if len(completed) >= 3 else monthly
        trailing_3m_avg = float(m_basis.tail(3).mean()) if len(m_basis) > 0 else 0.0
        prior_3m_avg = float(m_basis.iloc[-6:-3].mean()) if len(m_basis) >= 6 else trailing_3m_avg
        momentum_pct = round(((trailing_3m_avg - prior_3m_avg) / prior_3m_avg * 100.0), 1) if prior_3m_avg > 0 else 0.0

        cur_month_rev = float(inv_df[inv_df["issue_date"] >= pd.Timestamp(month_start)]["net_grand_total"].sum())
        cur_quarter_rev = float(inv_df[inv_df["issue_date"] >= pd.Timestamp(quarter_start)]["net_grand_total"].sum())
        trailing_12m_rev = float(inv_df[inv_df["issue_date"] >= pd.Timestamp(trailing_12m_start)]["net_grand_total"].sum())
        trailing_12m_pretax = float(
            (inv_df[inv_df["issue_date"] >= pd.Timestamp(trailing_12m_start)]["subtotal"]
             - inv_df[inv_df["issue_date"] >= pd.Timestamp(trailing_12m_start)]["discount_total"]).sum()
        )

        export_rev = float(inv_df[inv_df["supply_type"].isin(["export_lut", "export_igst"])]["net_grand_total"].sum())
        total_rev = float(inv_df["net_grand_total"].sum())
        export_share_pct = round((export_rev / total_rev * 100.0), 1) if total_rev > 0 else 0.0

        active_clients_12m = int(inv_df[inv_df["issue_date"] >= pd.Timestamp(trailing_12m_start)]["client_id"].nunique())
        orders_12m = int(len(inv_df[inv_df["issue_date"] >= pd.Timestamp(trailing_12m_start)]))
        avg_orders_per_client = round(orders_12m / active_clients_12m, 2) if active_clients_12m > 0 else 1.0
    else:
        trailing_3m_avg = 0.0
        momentum_pct = 0.0
        cur_month_rev = 0.0
        cur_quarter_rev = 0.0
        trailing_12m_rev = 0.0
        trailing_12m_pretax = 0.0
        export_rev = 0.0
        export_share_pct = 0.0
        active_clients_12m = 0
        avg_orders_per_client = 1.0

    goals = _get_or_default_goals(biz, trailing_3m_avg)

    next_month = (month_start + timedelta(days=32)).replace(day=1)
    days_in_month = (next_month - month_start).days
    days_elapsed = max(1, (today - month_start).days + 1)
    days_left = max(0, days_in_month - days_elapsed)

    m_target = goals["monthly_revenue_target"]
    q_target = goals["quarterly_revenue_target"]
    a_target = goals["annual_revenue_target"]

    m_pct = round(min(200.0, (cur_month_rev / m_target * 100.0)) if m_target > 0 else 0.0, 1)
    q_pct = round(min(200.0, (cur_quarter_rev / q_target * 100.0)) if q_target > 0 else 0.0, 1)
    a_pct = round(min(200.0, (trailing_12m_rev / a_target * 100.0)) if a_target > 0 else 0.0, 1)

    remaining_m = max(0.0, m_target - cur_month_rev)
    req_daily_run_rate = round(remaining_m / max(1, days_left), 2) if remaining_m > 0 else 0.0

    annual_run_rate = round(trailing_3m_avg * 12.0, 2)
    milestones, next_milestone = _build_milestones(biz.currency, trailing_12m_rev)

    # 5-Pillar Business Health Scorecard (each pillar 0..20 -> total 0..100)
    s_growth = min(20, max(4, int(round(12 + momentum_pct * 0.4))))
    gm = kpis["gross_margin_pct"]
    target_gm = goals["target_gross_margin_pct"]
    # Hitting 100% of target margin earns a full 20/20 (small discount erosion penalty capped gently)
    s_profit = min(20, max(2, int(round((gm / max(1.0, target_gm)) * 20 - min(4.0, prof["discount_erosion_pct"] * 0.25)))))
    dso = kpis["dso_days"]
    target_dso = goals["target_dso_days"]
    s_cash = min(20, max(3, int(round(20 - max(0.0, dso - target_dso) * 0.45))))

    top1 = pareto["concentration_risk"]["top1_share_pct"]
    top3 = pareto["concentration_risk"]["top3_share_pct"]
    s_div = 20
    if top1 > 30:
        s_div -= min(10, int((top1 - 30) * 0.5))
    if top3 > 60:
        s_div -= min(8, int((top3 - 60) * 0.4))
    s_div = max(4, s_div)

    seg_summary = rfm.get("segment_summary", [])
    total_seg_rev = sum(s["total_revenue"] for s in seg_summary) or 1.0
    healthy_rev = sum(s["total_revenue"] for s in seg_summary if s["segment"] in ("Champions", "Loyal", "Potential Loyalist", "New"))
    healthy_pct = round(healthy_rev / total_seg_rev * 100.0, 1)
    s_ret = min(20, max(4, int(round((healthy_pct / 80.0) * 20))))

    health_score = int(s_growth + s_profit + s_cash + s_div + s_ret)
    if health_score >= 82:
        grade = "A — Thriving"
    elif health_score >= 68:
        grade = "B — Healthy"
    elif health_score >= 52:
        grade = "C — Needs Focus"
    else:
        grade = "D — At Risk"

    pillars = [
        {"name": "Growth Momentum", "score": s_growth, "max": 20, "metric": f"{momentum_pct:+.1f}% 3M trend"},
        {"name": "Profitability", "score": s_profit, "max": 20, "metric": f"{gm:.1f}% vs {target_gm:.0f}% target"},
        {"name": "Cash Velocity", "score": s_cash, "max": 20, "metric": f"{dso:.1f}d vs {target_dso:.0f}d goal"},
        {"name": "Diversification", "score": s_div, "max": 20, "metric": f"Top-3: {top3:.1f}%"},
        {"name": "Retention", "score": s_ret, "max": 20, "metric": f"{healthy_pct:.0f}% healthy rev"},
    ]

    levers = []
    disc_gain = round(trailing_12m_pretax * 0.02, 0)
    if prof["discount_erosion_pct"] >= 3.0 and disc_gain > 0:
        levers.append({
            "title": "Tighten Ad-Hoc Discounts by 2%",
            "impact_amount": disc_gain,
            "impact_label": f"+{format_money(disc_gain, biz.currency)}/yr profit",
            "action": f"Discounts average {prof['discount_erosion_pct']:.1f}%. Adding an approval cap above 5% keeps more of every sale (estimated pre-tax).",
            "category": "margin",
            "action_label": "Inspect Margins",
            "action_page": "analytics",
            "action_params": {"tab": "profitability"},
        })
    today_ts = pd.Timestamp(today)
    overdue_amt = float(inv_df[(inv_df["balance"] > 0.01) & (inv_df["due_date"] < today_ts)]["balance"].sum()) if not inv_df.empty else 0.0
    if overdue_amt > 0:
        levers.append({
            "title": "Collect Overdue Invoices",
            "impact_amount": round(overdue_amt, 0),
            "impact_label": f"{format_money(overdue_amt, biz.currency)} past due",
            "action": f"{kpis['overdue_count']} overdue invoice(s) are waiting for payment. Send ready-made WhatsApp or email reminders.",
            "category": "cash",
            "action_label": "Follow Up Now",
            "action_page": "invoices",
            "action_params": {"status": "overdue"},
        })
    at_risk = rfm.get("at_risk_high_value", [])
    if at_risk:
        risk_val = sum(c["monetary"] for c in at_risk)
        levers.append({
            "title": f"Win Back {len(at_risk)} Quiet Top Client(s)",
            "impact_amount": round(risk_val, 0),
            "impact_label": f"{format_money(risk_val, biz.currency)} past spend",
            "action": f"Top slipping account: {at_risk[0]['company_name']}. Check in before they switch to another vendor.",
            "category": "retention",
            "action_label": "Open At-Risk List",
            "action_page": "analytics",
            "action_params": {"tab": "rfm"},
        })
    if len(levers) < 3:
        price_gain = round(trailing_12m_pretax * 0.05, 0)
        levers.append({
            "title": "Test a 5% Price Increase",
            "impact_amount": price_gain,
            "impact_label": f"+{format_money(price_gain, biz.currency)}/yr est.",
            "action": "A 5% rate adjustment on top-performing items boosts profit directly with zero extra cost.",
            "category": "growth",
            "action_label": "Review Catalog",
            "action_page": "catalog",
            "action_params": {},
        })

    # Quote-to-Cash Conversion Funnel (exclude cancelled quotes/proformas!)
    open_quotes = (
        db.query(Invoice.grand_total, Invoice.exchange_rate)
        .filter(
            Invoice.business_id == business_id,
            Invoice.doc_type.in_(["quote", "proforma"]),
            Invoice.status != "cancelled",
        )
        .all()
    )
    converted_count = 0
    close_days = []
    if not inv_df.empty:
        for _, row in inv_df.iterrows():
            raw_meta = row["metadata_json"]
            if "converted_from_quote_date" not in raw_meta:
                continue
            try:
                m = json.loads(raw_meta or "{}")
            except Exception:
                m = {}
            q_str = m.get("converted_from_quote_date")
            if q_str:
                converted_count += 1
                try:
                    q_dt = date.fromisoformat(q_str)
                    c_dt = date.fromisoformat(m.get("converted_on", row["issue_date"].date().isoformat()))
                    close_days.append(max(0, (c_dt - q_dt).days))
                except Exception:
                    pass
    total_quotes_seen = len(open_quotes) + converted_count
    open_pipeline_val = round(sum(float(gt) * float(fx or 1.0) for gt, fx in open_quotes), 2)
    win_rate_pct = round((converted_count / total_quotes_seen * 100.0), 1) if total_quotes_seen > 0 else 0.0
    avg_days_to_close = round(float(np.mean(close_days)), 1) if close_days else None

    fm = forecast.get("metrics", {})
    r2 = float(fm.get("r2", 0.0))
    mape = float(fm.get("mape", 0.0))
    conf_tier = fm.get("confidence_tier", "Low (Volatile)")
    if conf_tier == "High":
        conf_note = f"Strong historical fit (R²={r2:.2f}, eval MAPE={mape:.1f}%). Trend projection is reliable."
    elif conf_tier == "Moderate":
        conf_note = f"Moderate predictability (R²={r2:.2f}, eval MAPE={mape:.1f}%). Pair with the 13-week cash schedule."
    else:
        conf_note = f"Spiky monthly billing lowers trend R² ({r2:.2f}, MAPE={mape:.1f}%). Rely on the 13-week cash schedule for short-term planning."

    return {
        "currency": biz.currency,
        "has_data": True,
        "health_scorecard": {
            "total_score": health_score,
            "grade": grade,
            "pillars": pillars,
        },
        "goals": goals,
        "attainment": {
            "current_month_revenue": round(cur_month_rev, 2),
            "monthly_pct": m_pct,
            "days_left_in_month": days_left,
            "required_daily_run_rate": req_daily_run_rate,
            "current_quarter_revenue": round(cur_quarter_rev, 2),
            "quarterly_pct": q_pct,
            "trailing_12m_revenue": round(trailing_12m_rev, 2),
            "annual_pct": a_pct,
            "annualized_run_rate": annual_run_rate,
            "export_revenue": round(export_rev, 2),
            "export_share_pct": export_share_pct,
        },
        "milestones": milestones,
        "next_milestone": next_milestone,
        "top_levers": levers[:3],
        "simulator_baseline": {
            "annual_revenue": round(trailing_12m_rev, 2),
            "gross_margin_pct": round(kpis["gross_margin_pct"], 2),
            "aov": round(kpis["aov"], 2),
            "active_clients": active_clients_12m,
            "avg_orders_per_client": avg_orders_per_client,
            "discount_erosion_pct": round(prof["discount_erosion_pct"], 2),
        },
        "quote_funnel": {
            "open_quotes_count": len(open_quotes),
            "open_pipeline_value": open_pipeline_val,
            "converted_count": converted_count,
            "win_rate_pct": win_rate_pct,
            "avg_days_to_close": avg_days_to_close,
        },
        "forecast_confidence": {
            "tier": conf_tier,
            "r2_score": r2,
            "mape_pct": mape,
            "note": conf_note,
        },
    }


def compute_cashflow_deep(
    db: Session,
    business_id: int,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    """Rolling 13-Week Cash Inflow Schedule (Reliability-Adjusted), Profit-vs-Cash Gap & Operational Alerts."""
    base = frames if frames is not None else _load_business_frames(db, business_id)
    biz, inv_df, items_df, clients_df, payments_df, _, _ = base
    cf_base = compute_cashflow_aging_and_reliability(db, business_id, frames=base)
    today = date.today()

    late_map = {c["client_id"]: float(c.get("avg_days_late", 0.0)) for c in cf_base.get("client_reliability", [])}

    weeks = []
    for w in range(13):
        w_start = today + timedelta(days=w * 7)
        w_end = w_start + timedelta(days=6)
        weeks.append({
            "week_label": f"W{w + 1} ({w_start.strftime('%d %b')})",
            "start_date": w_start.isoformat(),
            "end_date": w_end.isoformat(),
            "contractual_inflow": 0.0,
            "reliability_adjusted_inflow": 0.0,
        })
    overdue_immediate = 0.0

    if not inv_df.empty:
        for _, r in inv_df.iterrows():
            bal = float(r["balance"])
            if bal <= 0.5:
                continue
            due_d = r["due_date"].date()
            avg_late = max(0, int(round(late_map.get(int(r["client_id"]), 0.0))))
            expected_d = due_d + timedelta(days=avg_late)

            c_diff = (due_d - today).days
            if c_diff < 0:
                overdue_immediate += bal
            elif c_diff < 91:
                weeks[c_diff // 7]["contractual_inflow"] += bal

            e_diff = (expected_d - today).days
            if e_diff < 0:
                weeks[0]["reliability_adjusted_inflow"] += bal
            elif e_diff < 91:
                weeks[e_diff // 7]["reliability_adjusted_inflow"] += bal

    for w in weeks:
        w["contractual_inflow"] = round(w["contractual_inflow"], 2)
        w["reliability_adjusted_inflow"] = round(w["reliability_adjusted_inflow"], 2)

    profit_vs_cash = []
    if not inv_df.empty:
        inv_df["ym"] = inv_df["issue_date"].dt.to_period("M").astype(str)
        cogs_by_inv = items_df.groupby("invoice_id")["cogs"].sum().to_dict() if not items_df.empty else {}
        inv_df["cogs"] = inv_df["id"].map(lambda i: float(cogs_by_inv.get(i, 0.0)))
        inv_df["gross_profit"] = inv_df["subtotal"] - inv_df["discount_total"] - inv_df["cogs"]

        m_inv = inv_df.groupby("ym").agg(
            billed_revenue=("net_grand_total", "sum"),
            gross_profit=("gross_profit", "sum"),
        )

        if not payments_df.empty:
            # payments_df["amount"] is already FX-normalized to workspace base currency
            payments_df["ym"] = payments_df["payment_date"].dt.to_period("M").astype(str)
            m_pay = payments_df.groupby("ym")["amount"].sum()
        else:
            m_pay = pd.Series(dtype=float)

        all_months = sorted(set(m_inv.index).union(set(m_pay.index)))[-12:]
        for ym in all_months:
            billed = round(float(m_inv.loc[ym, "billed_revenue"]) if ym in m_inv.index else 0.0, 2)
            gp = round(float(m_inv.loc[ym, "gross_profit"]) if ym in m_inv.index else 0.0, 2)
            collected = round(float(m_pay.loc[ym]) if ym in m_pay.index else 0.0, 2)
            profit_vs_cash.append({
                "month": ym,
                "billed_revenue": billed,
                "gross_profit": gp,
                "cash_collected": collected,
                "cash_gap": round(billed - collected, 2),
            })

    operational_alerts = []
    if not inv_df.empty and not clients_df.empty:
        cname_map = dict(zip(clients_df["id"], clients_df["company_name"]))
        for cid, grp in inv_df.groupby("client_id"):
            dates_sorted = sorted(grp["issue_date"].dt.date.unique())
            if len(dates_sorted) >= 3:
                gaps = [(dates_sorted[i] - dates_sorted[i - 1]).days for i in range(1, len(dates_sorted))]
                avg_gap = float(np.mean(gaps))
                days_since = (today - dates_sorted[-1]).days
                if avg_gap >= 7 and days_since > max(30, avg_gap * 1.6):
                    operational_alerts.append({
                        "severity": "warning",
                        "category": "Dormant Client",
                        "title": f"{cname_map.get(cid, f'Client #{cid}')} is overdue for a reorder",
                        "detail": f"Usually orders every ~{avg_gap:.0f} days, but last invoice was {days_since} days ago.",
                        "action_label": "New Invoice",
                        "action_page": "builder",
                        "action_params": {"clientId": int(cid)},
                    })

    if not items_df.empty:
        item_grp = items_df.groupby("item_name").agg(net_sales=("net_sales", "sum"), cogs=("cogs", "sum")).reset_index()
        for _, r in item_grp.iterrows():
            ns = float(r["net_sales"])
            if ns <= 0:
                continue
            margin_pct = (ns - float(r["cogs"])) / ns * 100.0
            if margin_pct < 18.0:
                operational_alerts.append({
                    "severity": "critical" if margin_pct < 8.0 else "warning",
                    "category": "Margin Leakage",
                    "title": f"Thin margin on {r['item_name']} ({margin_pct:.1f}%)",
                    "detail": f"Net sales {format_money(ns, biz.currency)} vs cost {format_money(float(r['cogs']), biz.currency)}. Review pricing or vendor cost.",
                    "action_label": "Open Catalog",
                    "action_page": "catalog",
                    "action_params": {"q": str(r["item_name"])},
                })

    if not inv_df.empty and not clients_df.empty:
        bal_by_client = inv_df.groupby("client_id")["balance"].sum().to_dict()
        for _, c in clients_df.iterrows():
            climit = float(c["credit_limit"] or 0.0)
            ob = float(bal_by_client.get(int(c["id"]), 0.0))
            if climit > 0 and ob > climit:
                operational_alerts.append({
                    "severity": "critical",
                    "category": "Credit Exposure",
                    "title": f"{c['company_name']} exceeded credit limit",
                    "detail": f"Outstanding {format_money(ob, biz.currency)} exceeds limit of {format_money(climit, biz.currency)}.",
                    "action_label": "View Client",
                    "action_page": "clients",
                    "action_params": {"q": str(c["company_name"])},
                })

    operational_alerts.sort(key=lambda a: 0 if a["severity"] == "critical" else 1)

    # 4-bucket Cash Runway & Top Overdue Clients (instant "who to chase first" utility)
    runway = {"past_due": 0.0, "days_0_30": 0.0, "days_31_60": 0.0, "days_61_90": 0.0}
    overdue_by_client: Dict[int, Dict[str, Any]] = {}
    if not inv_df.empty:
        cname_map = dict(zip(clients_df["id"], clients_df["company_name"])) if not clients_df.empty else {}
        for _, r in inv_df.iterrows():
            bal = float(r["balance"])
            if bal <= 0.5:
                continue
            due_d = r["due_date"].date()
            c_diff = (due_d - today).days
            if c_diff < 0:
                runway["past_due"] += bal
                cid = int(r["client_id"])
                entry = overdue_by_client.setdefault(
                    cid,
                    {
                        "client_id": cid,
                        "company_name": str(cname_map.get(cid, f"Client #{cid}")),
                        "overdue_amount": 0.0,
                        "invoice_count": 0,
                        "max_days_overdue": 0,
                    },
                )
                entry["overdue_amount"] += bal
                entry["invoice_count"] += 1
                entry["max_days_overdue"] = max(entry["max_days_overdue"], abs(c_diff))
            elif c_diff <= 30:
                runway["days_0_30"] += bal
            elif c_diff <= 60:
                runway["days_31_60"] += bal
            elif c_diff <= 90:
                runway["days_61_90"] += bal

    top_overdue_clients = sorted(
        [
            {**e, "overdue_amount": round(e["overdue_amount"], 2)}
            for e in overdue_by_client.values()
        ],
        key=lambda x: x["overdue_amount"],
        reverse=True,
    )[:3]

    return {
        "currency": biz.currency,
        "overdue_immediate_pool": round(overdue_immediate, 2),
        "cash_runway": {k: round(v, 2) for k, v in runway.items()},
        "top_overdue_clients": top_overdue_clients,
        "rolling_13_weeks": weeks,
        "total_13w_expected": round(sum(w["reliability_adjusted_inflow"] for w in weeks), 2),
        "profit_vs_cash": profit_vs_cash,
        "operational_alerts": operational_alerts[:8],
    }


def compute_gstr1_pack(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Dict[str, Any]:
    """CA-Ready GSTR-1 Export Pack: B2B, B2C, Exports (LUT/IGST), Credit Notes, Table 12 HSN & mod-36 GSTIN Audit."""
    biz = db.query(BusinessProfile).filter(BusinessProfile.id == business_id).first()
    q = db.query(Invoice).filter(
        Invoice.business_id == business_id,
        Invoice.doc_type.in_(["invoice", "credit_note"]),
        Invoice.status.notin_(["cancelled", "draft"]),
    )
    if start_date:
        q = q.filter(Invoice.issue_date >= start_date)
    if end_date:
        q = q.filter(Invoice.issue_date <= end_date)
    docs = q.order_by(Invoice.issue_date.desc()).all()

    clients = {c.id: c for c in db.query(Client).filter(Client.business_id == business_id).all()}
    doc_ids = [d.id for d in docs]
    items = db.query(InvoiceItem).filter(InvoiceItem.invoice_id.in_(doc_ids)).all() if doc_ids else []

    # Resolve original invoice numbers across ALL dates so cross-period credit notes display cleanly
    parent_ids = {d.parent_invoice_id for d in docs if d.parent_invoice_id}
    inv_num_map = {d.id: d.invoice_number for d in docs}
    missing_parent_ids = parent_ids - set(inv_num_map.keys())
    if missing_parent_ids:
        extra_parents = db.query(Invoice.id, Invoice.invoice_number).filter(Invoice.id.in_(missing_parent_ids)).all()
        for pid, pnum in extra_parents:
            inv_num_map[pid] = pnum

    b2b_rows = []
    b2c_groups: Dict[tuple, Dict[str, Any]] = {}
    export_rows = []
    credit_note_rows = []
    gstin_issues = []
    seen_invalid_clients = set()

    outward_tax = {"taxable": 0.0, "cgst": 0.0, "sgst": 0.0, "igst": 0.0}
    cn_tax = {"taxable": 0.0, "cgst": 0.0, "sgst": 0.0, "igst": 0.0}

    doc_sign_map: Dict[int, float] = {}
    doc_fx_map: Dict[int, float] = {}
    doc_intra_map: Dict[int, bool] = {}

    for d in docs:
        cl = clients.get(d.client_id)
        fx = float(getattr(d, "exchange_rate", 1.0) or 1.0)
        doc_fx_map[d.id] = fx
        taxable = round((float(d.subtotal) - float(d.discount_total)) * fx, 2)
        cgst = round(float(d.cgst_total) * fx, 2)
        sgst = round(float(d.sgst_total) * fx, 2)
        igst = round(float(d.igst_total) * fx, 2)
        grand = round(float(d.grand_total) * fx, 2)
        st_code = cl.state_code if cl else "24"
        st_name = INDIAN_STATES.get(st_code, st_code)
        gstin = (cl.tax_id or "").strip().upper() if cl else ""
        supply_type = getattr(d, "supply_type", "domestic") or "domestic"
        doc_intra_map[d.id] = (biz.state_code == st_code) and (st_code != "96") and supply_type == "domestic"

        if d.doc_type == "credit_note":
            doc_sign_map[d.id] = -1.0
            cn_tax["taxable"] += taxable
            cn_tax["cgst"] += cgst
            cn_tax["sgst"] += sgst
            cn_tax["igst"] += igst
            credit_note_rows.append({
                "note_number": d.invoice_number,
                "note_date": d.issue_date.isoformat(),
                "note_type": "CDNR" if gstin else "CDNUR",
                "original_invoice": inv_num_map.get(d.parent_invoice_id, "-"),
                "client": (cl.company_name or cl.name) if cl else "-",
                "gstin": gstin,
                "reason": getattr(d, "credit_reason", "") or "Adjustment",
                "taxable_value": taxable,
                "cgst": cgst,
                "sgst": sgst,
                "igst": igst,
                "note_value": grand,
            })
            continue

        doc_sign_map[d.id] = 1.0
        outward_tax["taxable"] += taxable
        outward_tax["cgst"] += cgst
        outward_tax["sgst"] += sgst
        outward_tax["igst"] += igst

        if supply_type in ("export_lut", "export_igst") or st_code == "96":
            export_rows.append({
                "invoice_number": d.invoice_number,
                "issue_date": d.issue_date.isoformat(),
                "client": (cl.company_name or cl.name) if cl else "-",
                "country": getattr(cl, "country", "Export") if cl else "Export",
                "export_type": "WOPAY (LUT 0%)" if supply_type == "export_lut" else "WPAY (IGST)",
                "currency": d.currency,
                "foreign_value": round(float(d.grand_total), 2),
                "exchange_rate": fx,
                "taxable_value_inr": taxable,
                "igst_inr": igst,
            })
            continue

        if gstin:
            valid = validate_gstin(gstin)
            if not valid and cl and cl.id not in seen_invalid_clients:
                seen_invalid_clients.add(cl.id)
                issue_msg = (
                    "Invalid 15-character GSTIN format (verify before GSTR-1 upload)"
                    if not GSTIN_REGEX.match(gstin)
                    else "GSTIN format matches, but mod-36 check digit failed (typo suspected)"
                )
                gstin_issues.append({
                    "client_id": cl.id,
                    "client_name": cl.company_name or cl.name,
                    "gstin": gstin,
                    "issue": issue_msg,
                })
            b2b_rows.append({
                "gstin": gstin,
                "gstin_valid": valid,
                "receiver_name": (cl.company_name or cl.name) if cl else "-",
                "invoice_number": d.invoice_number,
                "invoice_date": d.issue_date.isoformat(),
                "place_of_supply": f"{st_code}-{st_name}",
                "taxable_value": taxable,
                "cgst": cgst,
                "sgst": sgst,
                "igst": igst,
                "invoice_value": grand,
            })
        else:
            key = (f"{st_code}-{st_name}", "Intra-State" if biz.state_code == st_code else "Inter-State")
            if key not in b2c_groups:
                b2c_groups[key] = {
                    "place_of_supply": key[0],
                    "supply_type": key[1],
                    "invoice_count": 0,
                    "taxable_value": 0.0,
                    "cgst": 0.0,
                    "sgst": 0.0,
                    "igst": 0.0,
                    "total_value": 0.0,
                }
            g = b2c_groups[key]
            g["invoice_count"] += 1
            g["taxable_value"] += taxable
            g["cgst"] += cgst
            g["sgst"] += sgst
            g["igst"] += igst
            g["total_value"] += grand

    b2c_summary = [
        {k: (round(v, 2) if isinstance(v, float) else v) for k, v in g.items()}
        for g in b2c_groups.values()
    ]

    # Allocate cart-level discounts proportionally per document so Table 12 HSN reconciles with Net Liability
    doc_raw_net_sum: Dict[int, float] = {}
    for it in items:
        fx = doc_fx_map.get(it.invoice_id, 1.0)
        net_i = float(it.quantity) * float(it.unit_price) * (1.0 - float(it.discount_pct or 0.0) / 100.0) * fx
        doc_raw_net_sum[it.invoice_id] = doc_raw_net_sum.get(it.invoice_id, 0.0) + net_i
    doc_target_net: Dict[int, float] = {
        d.id: max(0.0, (float(d.subtotal) - float(d.discount_total)) * doc_fx_map.get(d.id, 1.0))
        for d in docs
    }

    hsn_agg: Dict[tuple, Dict[str, Any]] = {}
    for it in items:
        sign = doc_sign_map.get(it.invoice_id, 1.0)
        fx = doc_fx_map.get(it.invoice_id, 1.0)
        code = (it.hsn_sac_code or "UNSPECIFIED").strip() or "UNSPECIFIED"
        uqc = (it.unit_label or "NOS").strip().upper() or "NOS"
        rate = round(float(it.tax_rate or 0.0), 2)
        key = (code, uqc, rate)
        gross = float(it.quantity) * float(it.unit_price) * fx
        raw_net = gross * (1.0 - float(it.discount_pct or 0.0) / 100.0)
        raw_sum = doc_raw_net_sum.get(it.invoice_id, raw_net)
        cart_ratio = (doc_target_net.get(it.invoice_id, raw_sum) / raw_sum) if raw_sum > 0 else 1.0
        taxable = raw_net * cart_ratio * sign
        tax_amt = taxable * (rate / 100.0)
        is_intra = doc_intra_map.get(it.invoice_id, True)

        if key not in hsn_agg:
            hsn_agg[key] = {
                "hsn_sac": code,
                "description": it.item_category or it.item_name[:35],
                "uqc": uqc,
                "tax_rate": rate,
                "total_qty": 0.0,
                "taxable_value": 0.0,
                "cgst": 0.0,
                "sgst": 0.0,
                "igst": 0.0,
                "total_value": 0.0,
            }
        h = hsn_agg[key]
        h["total_qty"] += float(it.quantity) * sign
        h["taxable_value"] += taxable
        if is_intra:
            h["cgst"] += tax_amt / 2.0
            h["sgst"] += tax_amt / 2.0
        else:
            h["igst"] += tax_amt
        h["total_value"] += taxable + tax_amt

    hsn_summary = sorted(
        [
            {k: (round(v, 2) if isinstance(v, float) else v) for k, v in h.items()}
            for h in hsn_agg.values()
        ],
        key=lambda x: x["taxable_value"],
        reverse=True,
    )

    net_liability = {
        "outward_taxable": round(outward_tax["taxable"], 2),
        "credit_note_taxable": round(cn_tax["taxable"], 2),
        "net_taxable": round(outward_tax["taxable"] - cn_tax["taxable"], 2),
        "net_cgst": round(outward_tax["cgst"] - cn_tax["cgst"], 2),
        "net_sgst": round(outward_tax["sgst"] - cn_tax["sgst"], 2),
        "net_igst": round(outward_tax["igst"] - cn_tax["igst"], 2),
        "net_total_tax": round(
            (outward_tax["cgst"] + outward_tax["sgst"] + outward_tax["igst"])
            - (cn_tax["cgst"] + cn_tax["sgst"] + cn_tax["igst"]),
            2,
        ),
    }

    return {
        "currency": biz.currency,
        "business_gstin": biz.gstin_or_tax_id or "",
        "business_gstin_valid": validate_gstin(biz.gstin_or_tax_id or ""),
        "lut_arn": getattr(biz, "lut_arn", "") or "",
        "net_liability": net_liability,
        "counts": {
            "b2b": len(b2b_rows),
            "b2c_groups": len(b2c_summary),
            "exports": len(export_rows),
            "credit_notes": len(credit_note_rows),
            "hsn_rows": len(hsn_summary),
            "gstin_warnings": len(gstin_issues),
        },
        "gstin_issues": gstin_issues,
        "b2b_register": b2b_rows,
        "b2c_summary": b2c_summary,
        "exports_register": export_rows,
        "credit_notes_register": credit_note_rows,
        "hsn_table_12": hsn_summary,
    }


def export_gstr1_csv(
    db: Session,
    business_id: int,
    section: str = "hsn",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> str:
    pack = compute_gstr1_pack(db, business_id, start_date, end_date)
    buf = io.StringIO()
    w = csv.writer(buf)

    curr = (pack.get("currency") or "INR").upper()
    if section == "b2b":
        w.writerow(["GSTIN", "GSTIN Valid", "Receiver Name", "Invoice No", "Invoice Date", "Place of Supply", "Taxable Value", "CGST", "SGST", "IGST", "Invoice Value"])
        for r in pack["b2b_register"]:
            w.writerow([sanitize_csv_cell(x) for x in [r["gstin"], r["gstin_valid"], r["receiver_name"], r["invoice_number"], r["invoice_date"], r["place_of_supply"], r["taxable_value"], r["cgst"], r["sgst"], r["igst"], r["invoice_value"]]])
    elif section == "b2c":
        w.writerow(["Place of Supply", "Supply Type", "Invoice Count", "Taxable Value", "CGST", "SGST", "IGST", "Total Value"])
        for r in pack["b2c_summary"]:
            w.writerow([sanitize_csv_cell(x) for x in [r["place_of_supply"], r["supply_type"], r["invoice_count"], r["taxable_value"], r["cgst"], r["sgst"], r["igst"], r["total_value"]]])
    elif section == "exports":
        w.writerow(["Invoice No", "Date", "Client", "Country", "Export Type", "Currency", "Foreign Value", "FX Rate", f"Taxable Value ({curr})", f"IGST ({curr})"])
        for r in pack["exports_register"]:
            w.writerow([sanitize_csv_cell(x) for x in [r["invoice_number"], r["issue_date"], r["client"], r["country"], r["export_type"], r["currency"], r["foreign_value"], r["exchange_rate"], r["taxable_value_inr"], r["igst_inr"]]])
    elif section == "credit_notes":
        w.writerow(["Note Type", "Credit Note No", "Date", "Original Invoice", "Client", "GSTIN", "Reason", "Taxable Value", "CGST", "SGST", "IGST", "Note Value"])
        for r in pack["credit_notes_register"]:
            w.writerow([sanitize_csv_cell(x) for x in [r.get("note_type", "CDN"), r["note_number"], r["note_date"], r["original_invoice"], r["client"], r["gstin"], r["reason"], r["taxable_value"], r["cgst"], r["sgst"], r["igst"], r["note_value"]]])
    else:
        w.writerow(["HSN/SAC", "Description", "UQC", "Tax Rate %", "Total Qty", "Taxable Value", "CGST", "SGST", "IGST", "Total Value"])
        for r in pack["hsn_table_12"]:
            w.writerow([sanitize_csv_cell(x) for x in [r["hsn_sac"], r["description"], r["uqc"], r["tax_rate"], r["total_qty"], r["taxable_value"], r["cgst"], r["sgst"], r["igst"], r["total_value"]]])

    return buf.getvalue()
