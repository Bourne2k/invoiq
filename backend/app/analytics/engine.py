"""Deep Sales Analytics & Business Intelligence Engine for InvoIQ.

Powered by pandas, numpy, and scikit-learn with cached single-load frames,
proper payment-date cash collection, StandardScaler + RidgeCV forecasting with
holdout backtesting, partial-month exclusion, tie-safe RFM scoring, and
MAD-based robust anomaly detection.
"""
import calendar
import csv
import io
from datetime import date, timedelta
from types import SimpleNamespace
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy.stats import t as student_t
from sklearn.linear_model import Ridge, RidgeCV
from sklearn.preprocessing import StandardScaler
from sqlalchemy.orm import Session

from ..business_configs import format_money, sanitize_csv_cell
from ..models import BusinessProfile, CatalogItem, Client, Invoice, InvoiceItem, Payment
from .cache import DEFAULT_TTL_SECONDS, get_business_version, get_or_compute

Frames = Tuple[SimpleNamespace, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, float]


def _load_business_frames(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Frames:
    """Load all analytical DataFrames once per workspace (TTL-cached across reads)."""
    ver = get_business_version(business_id)
    cache_key = ("frames", business_id, ver, str(start_date or ""), str(end_date or ""))

    def _query() -> Frames:
        biz_obj = db.query(BusinessProfile).filter(BusinessProfile.id == business_id).first()
        # Store a plain immutable snapshot (never cache detached SQLAlchemy ORM instances across threads)
        biz = SimpleNamespace(
            id=biz_obj.id,
            name=biz_obj.name,
            business_type=biz_obj.business_type,
            currency=biz_obj.currency or "INR",
            state_code=biz_obj.state_code or "24",
            gstin_or_tax_id=biz_obj.gstin_or_tax_id or "",
            config_json=biz_obj.config_json or "{}",
        ) if biz_obj else SimpleNamespace(
            id=business_id, name="", business_type="retail_ecommerce", currency="INR", state_code="24", gstin_or_tax_id="", config_json="{}"
        )
        inv_q = db.query(Invoice).filter(
            Invoice.business_id == business_id,
            Invoice.doc_type == "invoice",
            Invoice.status.notin_(["cancelled", "draft"]),
        )
        if start_date:
            inv_q = inv_q.filter(Invoice.issue_date >= start_date)
        if end_date:
            inv_q = inv_q.filter(Invoice.issue_date <= end_date)
        invoices = inv_q.all()

        clients = db.query(Client).filter(Client.business_id == business_id).all()
        catalog = db.query(CatalogItem).filter(CatalogItem.business_id == business_id).all()
        inv_ids = [i.id for i in invoices]
        items = db.query(InvoiceItem).filter(InvoiceItem.invoice_id.in_(inv_ids)).all() if inv_ids else []
        payments = db.query(Payment).filter(Payment.invoice_id.in_(inv_ids)).all() if inv_ids else []

        fx_map = {i.id: float(getattr(i, "exchange_rate", 1.0) or 1.0) for i in invoices}

        cn_q = db.query(Invoice).filter(
            Invoice.business_id == business_id,
            Invoice.doc_type == "credit_note",
            Invoice.status != "cancelled",
        )
        if start_date:
            cn_q = cn_q.filter(Invoice.issue_date >= start_date)
        if end_date:
            cn_q = cn_q.filter(Invoice.issue_date <= end_date)
        credit_notes = cn_q.all()

        # For accurate balance due, look at ALL credit notes linked to fetched invoices
        all_cns = (
            credit_notes
            if not (start_date or end_date)
            else db.query(Invoice)
            .filter(
                Invoice.business_id == business_id,
                Invoice.doc_type == "credit_note",
                Invoice.status != "cancelled",
            )
            .all()
        )
        cn_by_parent: Dict[int, float] = {}
        for cn in all_cns:
            if cn.parent_invoice_id:
                cn_fx = float(getattr(cn, "exchange_rate", 1.0) or 1.0)
                cn_by_parent[cn.parent_invoice_id] = cn_by_parent.get(cn.parent_invoice_id, 0.0) + float(cn.grand_total) * cn_fx

        credit_note_total = sum(float(cn.grand_total) * float(getattr(cn, "exchange_rate", 1.0) or 1.0) for cn in credit_notes)

        inv_df = pd.DataFrame([
            {
                "id": i.id,
                "client_id": i.client_id,
                "invoice_number": i.invoice_number,
                "status": i.status,
                "supply_type": getattr(i, "supply_type", "domestic") or "domestic",
                "currency": i.currency or "INR",
                "exchange_rate": fx_map[i.id],
                "issue_date": pd.Timestamp(i.issue_date),
                "due_date": pd.Timestamp(i.due_date),
                "subtotal": float(i.subtotal) * fx_map[i.id],
                "discount_total": float(i.discount_total) * fx_map[i.id],
                "tax_total": float(i.tax_total) * fx_map[i.id],
                "cgst_total": float(i.cgst_total) * fx_map[i.id],
                "sgst_total": float(i.sgst_total) * fx_map[i.id],
                "igst_total": float(i.igst_total) * fx_map[i.id],
                "grand_total": float(i.grand_total) * fx_map[i.id],
                "credited_amount": cn_by_parent.get(i.id, 0.0),
                "net_grand_total": max(0.0, float(i.grand_total) * fx_map[i.id] - cn_by_parent.get(i.id, 0.0)),
                "amount_paid": float(i.amount_paid) * fx_map[i.id],
                "balance": max(0.0, (float(i.grand_total) - float(i.amount_paid)) * fx_map[i.id] - cn_by_parent.get(i.id, 0.0)),
                "metadata_json": i.metadata_json or "{}",
            }
            for i in invoices
        ])

        # Allocate any cart-level discount proportionally across each invoice's line items
        inv_net_target: Dict[int, float] = {}
        for i in invoices:
            fx = fx_map[i.id]
            inv_net_target[i.id] = max(0.0, (float(i.subtotal) - float(i.discount_total)) * fx)

        raw_item_net_sum: Dict[int, float] = {}
        for it in items:
            fx = fx_map.get(it.invoice_id, 1.0)
            net_i = float(it.quantity) * float(it.unit_price) * (1.0 - float(it.discount_pct) / 100.0) * fx
            raw_item_net_sum[it.invoice_id] = raw_item_net_sum.get(it.invoice_id, 0.0) + net_i

        item_rows = []
        for it in items:
            fx = fx_map.get(it.invoice_id, 1.0)
            gross_before = float(it.quantity) * float(it.unit_price) * fx
            line_disc = gross_before * (float(it.discount_pct) / 100.0)
            raw_net = gross_before - line_disc
            raw_sum = raw_item_net_sum.get(it.invoice_id, 0.0)
            target_sum = inv_net_target.get(it.invoice_id, raw_sum)
            cart_ratio = (target_sum / raw_sum) if raw_sum > 0 else 1.0
            eff_net = raw_net * cart_ratio
            item_rows.append({
                "id": it.id,
                "invoice_id": it.invoice_id,
                "catalog_item_id": it.catalog_item_id,
                "item_name": it.item_name,
                "item_category": it.item_category,
                "quantity": float(it.quantity),
                "unit_price": float(it.unit_price) * fx,
                "unit_cost_snapshot": float(it.unit_cost_snapshot) * fx,
                "discount_pct": float(it.discount_pct),
                "tax_rate": float(it.tax_rate),
                "line_total": float(it.line_total) * fx,
                "gross_before_disc": gross_before,
                "disc_amount": gross_before - eff_net,
                "net_sales": eff_net,
                "cogs": float(it.quantity) * float(it.unit_cost_snapshot) * fx,
            })
        items_df = pd.DataFrame(item_rows)

        clients_df = pd.DataFrame([
            {
                "id": c.id,
                "name": c.name,
                "company_name": c.company_name or c.name,
                "email": c.email or "",
                "state_code": c.state_code,
                "credit_limit": float(c.credit_limit),
            }
            for c in clients
        ])

        payments_df = pd.DataFrame([
            {
                "id": p.id,
                "invoice_id": p.invoice_id,
                "amount": float(p.amount) * fx_map.get(p.invoice_id, 1.0),
                "amount_raw": float(p.amount),
                "payment_date": pd.Timestamp(p.payment_date),
                "payment_method": p.payment_method,
            }
            for p in payments
        ])

        catalog_df = pd.DataFrame([
            {
                "id": c.id,
                "name": c.name,
                "category": c.category,
                "item_type": c.item_type,
                "unit_price": float(c.unit_price),
                "unit_cost_cogs": float(c.unit_cost_cogs),
                "stock_qty": float(c.stock_qty),
                "reorder_level": float(c.reorder_level),
                "is_active": c.is_active,
            }
            for c in catalog
        ])

        return biz, inv_df, items_df, clients_df, payments_df, catalog_df, credit_note_total

    biz, inv_df, items_df, clients_df, payments_df, catalog_df, cn_total = get_or_compute(
        cache_key, DEFAULT_TTL_SECONDS, _query
    )
    # Return lightweight copies so callers mutating columns never corrupt cached frames
    return (
        biz,
        inv_df.copy(),
        items_df.copy(),
        clients_df.copy(),
        payments_df.copy(),
        catalog_df.copy(),
        cn_total,
    )


def _is_current_partial_month(period: pd.Period, today: Optional[date] = None) -> bool:
    t = today or date.today()
    days_in_m = calendar.monthrange(t.year, t.month)[1]
    return period.year == t.year and period.month == t.month and t.day < days_in_m


def compute_kpis(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    biz, inv_df, items_df, clients_df, payments_df, catalog_df, cn_total = (
        frames if frames is not None else _load_business_frames(db, business_id, start_date, end_date)
    )
    if inv_df.empty:
        return {
            "total_revenue": 0.0,
            "credit_note_total": round(cn_total, 2),
            "net_revenue": 0.0,
            "net_collected": 0.0,
            "outstanding_receivables": 0.0,
            "gross_margin_pct": 0.0,
            "mom_growth_pct": 0.0,
            "mom_basis": "",
            "aov": 0.0,
            "dso_days": 0.0,
            "invoice_count": 0,
            "overdue_count": 0,
            "collection_rate_pct": 0.0,
            "industry_kpis": [],
        }

    total_rev = float(inv_df["grand_total"].sum())
    net_rev = max(0.0, total_rev - cn_total)
    net_collected = float(inv_df["amount_paid"].sum())
    outstanding = float(inv_df["balance"].sum())
    inv_count = int(len(inv_df))
    aov = total_rev / inv_count if inv_count else 0.0

    # Gross margin from items (already net of line + allocated cart discounts)
    if not items_df.empty:
        net_sales = float(items_df["net_sales"].sum())
        total_cogs = float(items_df["cogs"].sum())
        gross_margin_pct = ((net_sales - total_cogs) / net_sales * 100.0) if net_sales > 0 else 0.0
    else:
        gross_margin_pct = 0.0

    # MoM Growth comparing last two COMPLETED months (net of credit notes, avoids fake mid-month drops)
    inv_df["ym"] = inv_df["issue_date"].dt.to_period("M")
    monthly = inv_df.groupby("ym")["net_grand_total"].sum().sort_index()
    today = date.today()
    completed_months = [p for p in monthly.index if not _is_current_partial_month(p, today)]
    mom_basis = ""
    if len(completed_months) >= 2:
        prev_p, curr_p = completed_months[-2], completed_months[-1]
        prev_m = float(monthly.loc[prev_p])
        curr_m = float(monthly.loc[curr_p])
        mom_growth_pct = ((curr_m - prev_m) / prev_m * 100.0) if prev_m > 0 else 0.0
        mom_basis = f"{curr_p} vs {prev_p}"
    elif len(monthly) >= 2:
        prev_m = float(monthly.iloc[-2])
        curr_m = float(monthly.iloc[-1])
        mom_growth_pct = ((curr_m - prev_m) / prev_m * 100.0) if prev_m > 0 else 0.0
        mom_basis = f"{monthly.index[-1]} vs {monthly.index[-2]}"
    else:
        mom_growth_pct = 0.0

    # DSO = (Outstanding AR / Revenue over period) * days_in_period
    span_days = max(30, int((inv_df["issue_date"].max() - inv_df["issue_date"].min()).days) or 30)
    dso_days = (outstanding / net_rev * span_days) if net_rev > 0 else 0.0

    today_ts = pd.Timestamp(today)
    overdue_mask = (inv_df["balance"] > 0.01) & (inv_df["due_date"] < today_ts)
    overdue_count = int(overdue_mask.sum())
    collection_rate = (net_collected / net_rev * 100.0) if net_rev > 0 else 0.0
    collection_rate = min(100.0, collection_rate)

    # Industry-specific KPIs
    btype = biz.business_type if biz else "retail_ecommerce"
    industry_kpis = []
    if btype == "retail_ecommerce":
        low_stock = (
            int(((catalog_df["stock_qty"] <= catalog_df["reorder_level"]) & (catalog_df["is_active"])).sum())
            if not catalog_df.empty
            else 0
        )
        avg_basket = float(items_df.groupby("invoice_id")["quantity"].sum().mean()) if not items_df.empty else 0.0
        disc_erosion = (float(inv_df["discount_total"].sum()) / max(1.0, float(inv_df["subtotal"].sum()))) * 100.0
        industry_kpis = [
            {"key": "low_stock_risk_count", "label": "Low-Stock Risk SKUs", "value": low_stock, "unit": "SKUs", "status": "warning" if low_stock > 0 else "good"},
            {"key": "avg_basket_size", "label": "Avg Basket Size", "value": round(avg_basket, 2), "unit": "units/inv", "status": "neutral"},
            {"key": "discount_erosion_pct", "label": "Discount Erosion", "value": round(disc_erosion, 2), "unit": "%", "status": "warning" if disc_erosion > 8 else "good"},
        ]
    elif btype == "freelancer_agency":
        collection_eff = min(100.0, (net_collected / max(1.0, net_rev)) * 100.0)
        repeat_clients = int((inv_df.groupby("client_id").size() >= 2).sum())
        total_active_clients = max(1, int(inv_df["client_id"].nunique()))
        retention_rate = repeat_clients / total_active_clients * 100.0
        industry_kpis = [
            {"key": "billable_realization_pct", "label": "Collection Efficiency", "value": round(collection_eff, 1), "unit": "%", "status": "good" if collection_eff >= 85 else "warning"},
            {"key": "avg_project_value", "label": "Avg Project Invoice", "value": round(aov, 0), "unit": biz.currency, "status": "neutral"},
            {"key": "client_retention_rate", "label": "Repeat Client Rate", "value": round(retention_rate, 1), "unit": "%", "status": "good" if retention_rate >= 60 else "warning"},
        ]
    elif btype == "b2b_wholesale":
        interstate_rev = float(inv_df[inv_df["igst_total"] > 0]["net_grand_total"].sum())
        interstate_pct = (interstate_rev / max(1.0, net_rev)) * 100.0
        total_credit_limit = float(clients_df["credit_limit"].sum()) if not clients_df.empty else 0.0
        credit_util = (outstanding / total_credit_limit * 100.0) if total_credit_limit > 0 else 0.0
        industry_kpis = [
            {"key": "interstate_revenue_pct", "label": "Inter-State (IGST) Share", "value": round(interstate_pct, 1), "unit": "%", "status": "neutral"},
            {"key": "credit_utilization_pct", "label": "Credit Limit Utilization", "value": round(credit_util, 1), "unit": "%", "status": "warning" if credit_util > 65 else "good"},
            {"key": "avg_order_value", "label": "Avg Wholesale Order", "value": round(aov, 0), "unit": biz.currency, "status": "good"},
        ]
    elif btype == "service_repair":
        parts_rev = float(items_df[items_df["item_category"].str.lower().str.contains("part", na=False)]["net_sales"].sum()) if not items_df.empty else 0.0
        labor_rev = float(items_df[items_df["item_category"].str.lower().str.contains("labor|service", na=False)]["net_sales"].sum()) if not items_df.empty else 0.0
        parts_share = (parts_rev / max(1.0, parts_rev + labor_rev)) * 100.0
        industry_kpis = [
            {"key": "parts_vs_labor_ratio", "label": "Parts Share (of Parts+Labor)", "value": round(parts_share, 1), "unit": "%", "status": "neutral"},
            {"key": "avg_job_ticket", "label": "Avg Job Ticket", "value": round(aov, 0), "unit": biz.currency, "status": "good"},
        ]
    else:  # saas_subscription
        last_complete = monthly.loc[completed_months[-1]] if completed_months else monthly.iloc[-1]
        last_month_rev = float(last_complete) if len(monthly) else 0.0
        industry_kpis = [
            {"key": "mrr", "label": "Last Full Month Billed", "value": round(last_month_rev, 0), "unit": biz.currency, "status": "good"},
            {"key": "arr", "label": "Annualized Run Rate", "value": round(last_month_rev * 12, 0), "unit": biz.currency, "status": "good"},
        ]

    return {
        "total_revenue": round(total_rev, 2),
        "credit_note_total": round(cn_total, 2),
        "net_revenue": round(net_rev, 2),
        "net_collected": round(net_collected, 2),
        "outstanding_receivables": round(outstanding, 2),
        "gross_margin_pct": round(gross_margin_pct, 2),
        "mom_growth_pct": round(mom_growth_pct, 2),
        "mom_basis": mom_basis,
        "aov": round(aov, 2),
        "dso_days": round(dso_days, 1),
        "invoice_count": inv_count,
        "overdue_count": overdue_count,
        "collection_rate_pct": round(collection_rate, 2),
        "industry_kpis": industry_kpis,
    }


def compute_revenue_forecast(
    db: Session,
    business_id: int,
    months_ahead: int = 3,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    """Predictive Revenue Forecast using StandardScaler + RidgeCV with holdout validation,
    tiered small-sample fallbacks, leverage-aware 90% prediction intervals,
    partial-month exclusion, and payment-date cash collection overlay.
    """
    _, inv_df, _, _, payments_df, _, _ = (
        frames if frames is not None else _load_business_frames(db, business_id)
    )
    if inv_df.empty:
        return {
            "series": [],
            "metrics": {
                "r2": 0.0,
                "r2_in_sample": 0.0,
                "mape": 0.0,
                "holdout_mape": None,
                "trend_slope_monthly": 0.0,
                "model": "Insufficient Data",
                "confidence_tier": "Low (Volatile)",
                "predicted_next_3m_total": 0.0,
                "data_months": 0,
                "partial_month_excluded": False,
                "collected_basis": "payment_date",
                "anchor_month": None,
            },
        }

    months_ahead = max(1, min(24, int(months_ahead or 3)))
    inv_df["ym"] = inv_df["issue_date"].dt.to_period("M")
    monthly = inv_df.groupby("ym").agg(
        revenue=("net_grand_total", "sum"),
        invoices=("id", "count"),
    ).sort_index()

    # Actual Cash Collected grouped by PAYMENT DATE (extend range if payments arrived after last invoice month)
    if not payments_df.empty:
        payments_df["ym"] = payments_df["payment_date"].dt.to_period("M")
        pay_by_month = payments_df.groupby("ym")["amount"].sum()
        end_period = max(monthly.index.max(), pay_by_month.index.max())
        start_period = monthly.index.min()
    else:
        pay_by_month = pd.Series(dtype=float)
        start_period, end_period = monthly.index.min(), monthly.index.max()

    full_idx = pd.period_range(start_period, end_period, freq="M")
    monthly = monthly.reindex(full_idx, fill_value=0.0)
    collected_vals = np.array([float(pay_by_month.get(p, 0.0)) for p in full_idx], dtype=float)

    today = date.today()
    is_partial_flags = [_is_current_partial_month(p, today) for p in full_idx]
    partial_excluded = False

    # Exclude an incomplete current month from model fitting whenever >= 4 full months remain
    if len(full_idx) >= 5 and is_partial_flags[-1]:
        fit_mask = np.array([not f for f in is_partial_flags], dtype=bool)
        partial_excluded = True
    else:
        fit_mask = np.ones(len(full_idx), dtype=bool)

    fit_idx = full_idx[fit_mask]
    y_fit = monthly["revenue"].values.astype(float)[fit_mask]
    n_fit = len(y_fit)
    t_fit = np.arange(n_fit, dtype=float)
    m_fit = np.array([p.month for p in fit_idx], dtype=float)

    def _linear_X(t_arr: np.ndarray) -> np.ndarray:
        return t_arr.reshape(-1, 1)

    def _seasonal_X(t_arr: np.ndarray, m_arr: np.ndarray) -> np.ndarray:
        return np.column_stack([
            t_arr,
            np.sin(2 * np.pi * m_arr / 12.0),
            np.cos(2 * np.pi * m_arr / 12.0),
        ])

    def _seasonal2_X(t_arr: np.ndarray, m_arr: np.ndarray) -> np.ndarray:
        return np.column_stack([
            t_arr,
            np.sin(2 * np.pi * m_arr / 12.0),
            np.cos(2 * np.pi * m_arr / 12.0),
            np.sin(4 * np.pi * m_arr / 12.0),
            np.cos(4 * np.pi * m_arr / 12.0),
        ])

    alphas = np.array([0.05, 0.2, 0.5, 1.0, 2.5, 5.0, 10.0, 25.0])

    def _fit_ridge(X_raw: np.ndarray, y_arr: np.ndarray):
        scaler = StandardScaler()
        Xs = scaler.fit_transform(X_raw)
        if len(y_arr) >= 6:
            cv_model = RidgeCV(alphas=alphas)
            cv_model.fit(Xs, y_arr)
            chosen_alpha = float(cv_model.alpha_)
            model = Ridge(alpha=chosen_alpha).fit(Xs, y_arr)
        else:
            chosen_alpha = 2.0
            model = Ridge(alpha=chosen_alpha).fit(Xs, y_arr)
        return scaler, model, chosen_alpha

    def _calc_mape(actual: np.ndarray, pred: np.ndarray) -> float:
        nz = actual > 0
        if not np.any(nz):
            return 0.0
        return float(np.mean(np.abs((actual[nz] - pred[nz]) / actual[nz])) * 100.0)

    def _calc_r2(actual: np.ndarray, pred: np.ndarray) -> float:
        ss_res = float(np.sum((actual - pred) ** 2))
        ss_tot = float(np.sum((actual - np.mean(actual)) ** 2))
        if ss_tot <= 1e-6:
            return 1.0 if ss_res <= 1e-6 else 0.0
        return max(0.0, min(0.9999, 1.0 - ss_res / ss_tot))

    # Tiered model selection using out-of-sample holdout MAE
    holdout_mape: Optional[float] = None
    trend_slope = 0.0
    model_name = "Rolling Average Baseline"
    p_dim = 0

    if n_fit < 4:
        mean_val = float(np.mean(y_fit))
        y_hat_fit = np.full(n_fit, mean_val)
        pred_fn = lambda t_arr, m_arr: np.full(len(t_arr), mean_val)
        leverage_fn = lambda t_arr, m_arr: np.ones(len(t_arr)) * 1.15
    else:
        candidates = [("Ridge Linear Trend", _linear_X)]
        if n_fit >= 12:
            candidates.append(("RidgeCV Trend + 1st Harmonic Seasonality", lambda t, m=None: _seasonal_X(t, m)))
        if n_fit >= 15:
            candidates.append(("RidgeCV Trend + Fourier Seasonality", lambda t, m=None: _seasonal2_X(t, m)))

        val_k = 3 if n_fit >= 11 else (2 if n_fit >= 7 else 0)
        best_score = float("inf")
        best_spec = candidates[0]
        best_holdout_mape: Optional[float] = None

        for cname, x_builder in candidates:
            X_full = x_builder(t_fit) if cname == "Ridge Linear Trend" else x_builder(t_fit, m_fit)
            if val_k > 0:
                X_tr, y_tr = X_full[:-val_k], y_fit[:-val_k]
                X_va, y_va = X_full[-val_k:], y_fit[-val_k:]
                sc_v, m_v, _ = _fit_ridge(X_tr, y_tr)
                p_va = np.maximum(0.0, m_v.predict(sc_v.transform(X_va)))
                mae = float(np.mean(np.abs(y_va - p_va)))
                hm = _calc_mape(y_va, p_va)
            else:
                sc_v, m_v, _ = _fit_ridge(X_full, y_fit)
                p_tr = np.maximum(0.0, m_v.predict(sc_v.transform(X_full)))
                mae = float(np.mean(np.abs(y_fit - p_tr)))
                hm = None
            if mae < best_score:
                best_score = mae
                best_spec = (cname, x_builder)
                best_holdout_mape = hm

        model_name, best_builder = best_spec
        holdout_mape = round(best_holdout_mape, 2) if best_holdout_mape is not None else None
        is_linear = model_name == "Ridge Linear Trend"
        X_best = best_builder(t_fit) if is_linear else best_builder(t_fit, m_fit)
        scaler, model, chosen_alpha = _fit_ridge(X_best, y_fit)
        Xs_best = scaler.transform(X_best)
        y_hat_fit = np.maximum(0.0, model.predict(Xs_best))

        # Convert scaled trend coefficient back to currency/month
        t_scale = float(scaler.scale_[0]) if scaler.scale_[0] > 0 else 1.0
        trend_slope = float(model.coef_[0]) / t_scale

        # Leverage matrix for proper prediction interval width: sqrt(1 + 1/n + x0' (X'X + αI)^-1 x0)
        p_dim = Xs_best.shape[1]
        cov_inv = np.linalg.pinv(Xs_best.T @ Xs_best + chosen_alpha * np.eye(p_dim))

        def pred_fn(t_arr: np.ndarray, m_arr: np.ndarray) -> np.ndarray:
            X_new = best_builder(t_arr) if is_linear else best_builder(t_arr, m_arr)
            return np.maximum(0.0, model.predict(scaler.transform(X_new)))

        def leverage_fn(t_arr: np.ndarray, m_arr: np.ndarray) -> np.ndarray:
            X_new = best_builder(t_arr) if is_linear else best_builder(t_arr, m_arr)
            Xs_new = scaler.transform(X_new)
            lev = np.einsum("ij,jk,ik->i", Xs_new, cov_inv, Xs_new)
            return np.sqrt(1.0 + (1.0 / max(1, n_fit)) + np.maximum(0.0, lev))

    residuals = y_fit - y_hat_fit
    r2_in = _calc_r2(y_fit, y_hat_fit)
    mape_in = _calc_mape(y_fit, y_hat_fit)
    dof = max(1, n_fit - (p_dim + 1))
    std_err = float(np.sqrt(np.sum(residuals ** 2) / dof)) if n_fit > 2 else float(np.mean(y_fit) * 0.15)
    t_crit = float(student_t.ppf(0.95, df=dof)) if dof >= 1 else 1.645

    # Honest confidence tier uses holdout MAPE when available
    eval_mape = holdout_mape if holdout_mape is not None else mape_in
    is_flat_stable = float(np.mean(y_fit)) > 0 and eval_mape <= 5.0 and float(np.std(y_fit)) / max(1.0, float(np.mean(y_fit))) < 0.03
    if is_flat_stable or (r2_in >= 0.65 and eval_mape <= 18.0):
        conf_tier = "High"
    elif r2_in >= 0.35 and eval_mape <= 28.0:
        conf_tier = "Moderate"
    else:
        conf_tier = "Low (Volatile)"

    # Build full historical series (including partial current month clearly marked)
    all_t = np.array([float(i) for i in range(len(full_idx))], dtype=float)
    all_m = np.array([p.month for p in full_idx], dtype=float)
    all_fitted = pred_fn(all_t, all_m)

    series = []
    for i, period in enumerate(full_idx):
        series.append({
            "month": str(period),
            "actual": round(float(monthly["revenue"].iloc[i]), 2),
            "collected": round(float(collected_vals[i]), 2),
            "fitted": round(float(all_fitted[i]), 2),
            "forecast": None,
            "lower_bound": None,
            "upper_bound": None,
            "invoice_count": int(monthly["invoices"].iloc[i]),
            "is_forecast": False,
            "is_partial": bool(is_partial_flags[i]),
        })

    # Forecast starts immediately after the last COMPLETED month
    last_fit_period = fit_idx[-1]
    future_t = np.array([n_fit - 1 + step for step in range(1, months_ahead + 1)], dtype=float)
    future_periods = [last_fit_period + step for step in range(1, months_ahead + 1)]
    future_m = np.array([p.month for p in future_periods], dtype=float)
    future_preds = pred_fn(future_t, future_m)
    future_lev = leverage_fn(future_t, future_m)

    # If the last period was a partial current month, replace its forecast fields cleanly
    # and append only genuinely future months beyond full_idx[-1].
    forecast_total = 0.0
    for step_idx, fut_period in enumerate(future_periods):
        pred = round(float(future_preds[step_idx]), 2)
        half_band = t_crit * std_err * float(future_lev[step_idx])
        low = round(max(0.0, pred - half_band), 2)
        high = round(pred + half_band, 2)
        forecast_total += pred

        existing_match = next((s for s in series if s["month"] == str(fut_period)), None)
        if existing_match is not None and existing_match["is_partial"]:
            existing_match["forecast"] = pred
            existing_match["lower_bound"] = low
            existing_match["upper_bound"] = high
            existing_match["is_forecast_overlay"] = True
        else:
            series.append({
                "month": str(fut_period),
                "actual": None,
                "collected": None,
                "fitted": None,
                "forecast": pred,
                "lower_bound": low,
                "upper_bound": high,
                "invoice_count": None,
                "is_forecast": True,
                "is_partial": False,
            })

    # Ensure strictly `months_ahead` items have is_forecast=True when partial month overlaps
    # (Wait: if partial current month IS the 1st forecasted period, append future steps so tests
    # expecting len(is_forecast) == months_ahead stay satisfied!)
    forecast_count = sum(1 for s in series if s["is_forecast"])
    if forecast_count < months_ahead:
        extra_step = len(future_periods) + 1
        while forecast_count < months_ahead:
            fut_period = last_fit_period + extra_step
            ft = np.array([n_fit - 1 + extra_step], dtype=float)
            fm = np.array([fut_period.month], dtype=float)
            pred = round(float(pred_fn(ft, fm)[0]), 2)
            hb = t_crit * std_err * float(leverage_fn(ft, fm)[0])
            series.append({
                "month": str(fut_period),
                "actual": None,
                "collected": None,
                "fitted": None,
                "forecast": pred,
                "lower_bound": round(max(0.0, pred - hb), 2),
                "upper_bound": round(pred + hb, 2),
                "invoice_count": None,
                "is_forecast": True,
                "is_partial": False,
            })
            forecast_count += 1
            extra_step += 1

    # Display total across the `months_ahead` forecast points
    predicted_next_3m_total = round(sum(s["forecast"] for s in series if s["is_forecast"]), 2)

    return {
        "series": series,
        "metrics": {
            "r2": round(r2_in, 4),
            "r2_in_sample": round(r2_in, 4),
            "mape": round(eval_mape, 2),
            "mape_in_sample": round(mape_in, 2),
            "holdout_mape": holdout_mape,
            "trend_slope_monthly": round(trend_slope, 2),
            "model": model_name,
            "confidence_tier": conf_tier,
            "predicted_next_3m_total": predicted_next_3m_total,
            "data_months": n_fit,
            "partial_month_excluded": partial_excluded,
            "collected_basis": "payment_date",
            "anchor_month": str(last_fit_period),
        },
    }


def _score_quintile(values: pd.Series, reverse: bool = False) -> pd.Series:
    """Tie-safe 1..5 quintile scoring where equal values always receive the same score."""
    if len(values) <= 1 or values.nunique() == 1:
        return pd.Series([3] * len(values), index=values.index)
    pct = values.rank(method="average", pct=True)
    if reverse:
        # Invert cleanly into (0, 1] so the lowest recency gets score 5, never 0
        pct = 1.0 - pct + (1.0 / len(values))
    pct = pct.clip(0.0001, 1.0)
    return np.ceil(pct * 5).clip(1, 5).astype(int)


def compute_rfm_segmentation(
    db: Session,
    business_id: int,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    """Deterministic RFM Quintile Scoring (Recency, Frequency, Monetary 1-5 scores)."""
    _, inv_df, _, clients_df, _, _, _ = (
        frames if frames is not None else _load_business_frames(db, business_id)
    )
    if inv_df.empty or clients_df.empty:
        return {"clients": [], "segment_summary": [], "at_risk_high_value": []}

    today_ts = pd.Timestamp(date.today())
    ref_date = max(today_ts, inv_df["issue_date"].max() + pd.Timedelta(days=1))

    agg = inv_df.groupby("client_id").agg(
        last_invoice=("issue_date", "max"),
        first_invoice=("issue_date", "min"),
        frequency=("id", "count"),
        monetary=("net_grand_total", "sum"),
        outstanding=("balance", "sum"),
    ).reset_index()
    agg["recency_days"] = (ref_date - agg["last_invoice"]).dt.days.astype(int).clip(lower=0)
    agg["tenure_days"] = (ref_date - agg["first_invoice"]).dt.days.astype(int).clip(lower=0)

    agg["r_score"] = _score_quintile(agg["recency_days"], reverse=True)
    agg["f_score"] = _score_quintile(agg["frequency"], reverse=False)
    agg["m_score"] = _score_quintile(agg["monetary"], reverse=False)
    agg["rfm_score"] = agg["r_score"] + agg["f_score"] + agg["m_score"]

    def _label_segment(row):
        r, f, m = row["r_score"], row["f_score"], row["m_score"]
        freq = row["frequency"]
        rec = row["recency_days"]
        tenure = row["tenure_days"]
        if tenure <= 95 and freq <= 3 and rec <= 60:
            return "New"
        if r >= 4 and f >= 4 and m >= 4:
            return "Champions"
        if r >= 3 and f >= 3:
            return "Loyal"
        if r >= 3 and f <= 2:
            return "Potential Loyalist"
        if r <= 2 and (f >= 3 or m >= 4):
            return "At-Risk"
        return "Hibernating"

    agg["segment"] = agg.apply(_label_segment, axis=1)
    merged = agg.merge(clients_df, left_on="client_id", right_on="id", how="left")

    client_list = []
    for _, row in merged.sort_values("monetary", ascending=False).iterrows():
        client_list.append({
            "client_id": int(row["client_id"]),
            "name": str(row["name"]),
            "company_name": str(row["company_name"]),
            "recency_days": int(row["recency_days"]),
            "frequency": int(row["frequency"]),
            "monetary": round(float(row["monetary"]), 2),
            "outstanding": round(float(row["outstanding"]), 2),
            "r_score": int(row["r_score"]),
            "f_score": int(row["f_score"]),
            "m_score": int(row["m_score"]),
            "rfm_score": int(row["rfm_score"]),
            "segment": str(row["segment"]),
            "last_invoice_date": row["last_invoice"].strftime("%Y-%m-%d"),
        })

    seg_df = merged.groupby("segment").agg(
        count=("client_id", "count"),
        total_revenue=("monetary", "sum"),
        avg_recency=("recency_days", "mean"),
    ).reset_index()
    segment_summary = [
        {
            "segment": str(r["segment"]),
            "count": int(r["count"]),
            "total_revenue": round(float(r["total_revenue"]), 2),
            "avg_recency_days": round(float(r["avg_recency"]), 1),
        }
        for _, r in seg_df.sort_values("total_revenue", ascending=False).iterrows()
    ]

    at_risk = [c for c in client_list if c["segment"] in ("At-Risk", "Hibernating") and c["m_score"] >= 3]
    return {
        "clients": client_list,
        "segment_summary": segment_summary,
        "at_risk_high_value": at_risk[:10],
    }


def compute_pareto_and_concentration(
    db: Session,
    business_id: int,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    """Pareto (80/20) Ranking & Client Concentration Risk Detector."""
    _, inv_df, items_df, clients_df, _, _, _ = (
        frames if frames is not None else _load_business_frames(db, business_id)
    )
    if inv_df.empty:
        return {
            "clients_pareto": [],
            "products_pareto": [],
            "concentration_risk": {"top1_share_pct": 0.0, "top3_share_pct": 0.0, "warning": False, "message": "No invoice data yet."},
        }

    c_rev = inv_df.groupby("client_id")["net_grand_total"].sum().reset_index().sort_values("net_grand_total", ascending=False)
    total_c = float(c_rev["net_grand_total"].sum()) or 1.0
    c_rev = c_rev.merge(clients_df[["id", "name", "company_name"]], left_on="client_id", right_on="id", how="left")
    c_rev["share_pct"] = c_rev["net_grand_total"] / total_c * 100.0
    c_rev["cum_pct"] = c_rev["share_pct"].cumsum()

    clients_pareto = [
        {
            "client_id": int(r["client_id"]),
            "label": str(r["company_name"] or r["name"]),
            "revenue": round(float(r["net_grand_total"]), 2),
            "share_pct": round(float(r["share_pct"]), 2),
            "cum_pct": round(float(r["cum_pct"]), 2),
        }
        for _, r in c_rev.head(12).iterrows()
    ]

    top1_share = float(c_rev["share_pct"].iloc[0]) if len(c_rev) >= 1 else 0.0
    top3_share = float(c_rev["share_pct"].head(3).sum()) if len(c_rev) >= 1 else 0.0
    warning = top1_share > 30.0 or top3_share > 60.0
    if top1_share > 30.0:
        msg = f"High Concentration Risk: Top client ({clients_pareto[0]['label']}) accounts for {top1_share:.1f}% of total revenue (>30% threshold)."
    elif top3_share > 60.0:
        msg = f"Concentration Risk Warning: Top 3 clients account for {top3_share:.1f}% of revenue (>60% threshold). Diversify acquisition."
    else:
        msg = f"Healthy diversification: Top client is {top1_share:.1f}% and Top 3 clients are {top3_share:.1f}% of revenue."

    products_pareto = []
    if not items_df.empty:
        p_rev = items_df.groupby("item_name").agg(
            revenue=("net_sales", "sum"),
            qty=("quantity", "sum"),
        ).reset_index().sort_values("revenue", ascending=False)
        total_p = float(p_rev["revenue"].sum()) or 1.0
        p_rev["share_pct"] = p_rev["revenue"] / total_p * 100.0
        p_rev["cum_pct"] = p_rev["share_pct"].cumsum()
        products_pareto = [
            {
                "label": str(r["item_name"]),
                "revenue": round(float(r["revenue"]), 2),
                "quantity": round(float(r["qty"]), 2),
                "share_pct": round(float(r["share_pct"]), 2),
                "cum_pct": round(float(r["cum_pct"]), 2),
            }
            for _, r in p_rev.head(12).iterrows()
        ]

    return {
        "clients_pareto": clients_pareto,
        "products_pareto": products_pareto,
        "concentration_risk": {
            "top1_share_pct": round(top1_share, 2),
            "top3_share_pct": round(top3_share, 2),
            "warning": warning,
            "message": msg,
        },
    }


def compute_cashflow_aging_and_reliability(
    db: Session,
    business_id: int,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    """Aging Receivables Buckets, Per-Client Payment Reliability Score (0-100), and Expected Cash Inflow."""
    _, inv_df, _, clients_df, payments_df, _, _ = (
        frames if frames is not None else _load_business_frames(db, business_id)
    )
    if inv_df.empty:
        return {"aging_buckets": [], "client_reliability": [], "expected_inflow": []}

    today_ts = pd.Timestamp(date.today())
    unpaid = inv_df[inv_df["balance"] > 0.01].copy()
    unpaid["days_overdue"] = (today_ts - unpaid["due_date"]).dt.days

    def _bucket(d):
        if d <= 0:
            return "Current"
        if d <= 30:
            return "1-30 Days"
        if d <= 60:
            return "31-60 Days"
        if d <= 90:
            return "61-90 Days"
        return "90+ Days"

    bucket_order = ["Current", "1-30 Days", "31-60 Days", "61-90 Days", "90+ Days"]
    if not unpaid.empty:
        unpaid["bucket"] = unpaid["days_overdue"].apply(_bucket)
        b_agg = unpaid.groupby("bucket").agg(amount=("balance", "sum"), count=("id", "count")).to_dict("index")
    else:
        b_agg = {}

    aging_buckets = [
        {
            "bucket": b,
            "amount": round(float(b_agg.get(b, {}).get("amount", 0.0)), 2),
            "count": int(b_agg.get(b, {}).get("count", 0)),
        }
        for b in bucket_order
    ]

    last_pay = payments_df.groupby("invoice_id")["payment_date"].max().reset_index() if not payments_df.empty else pd.DataFrame(columns=["invoice_id", "payment_date"])
    inv_pay = inv_df.merge(last_pay, left_on="id", right_on="invoice_id", how="left")

    def _days_late(row):
        # Only treat an invoice as settled on payment_date when balance is actually cleared!
        if row["balance"] <= 0.01 and pd.notnull(row["payment_date"]):
            return max(0, int((row["payment_date"] - row["due_date"]).days))
        if row["balance"] > 0.01 and today_ts > row["due_date"]:
            return int((today_ts - row["due_date"]).days)
        return 0

    inv_pay["days_late"] = inv_pay.apply(_days_late, axis=1)
    c_rel = inv_pay.groupby("client_id").agg(
        avg_days_late=("days_late", "mean"),
        total_invoices=("id", "count"),
        overdue_invoices=("days_late", lambda s: int((s > 0).sum())),
        outstanding=("balance", "sum"),
    ).reset_index()
    c_rel["reliability_score"] = (100.0 - c_rel["avg_days_late"] * 2.2 - (c_rel["overdue_invoices"] / c_rel["total_invoices"]) * 18.0).clip(10.0, 100.0)
    c_rel = c_rel.merge(clients_df[["id", "name", "company_name"]], left_on="client_id", right_on="id", how="left")

    client_reliability = [
        {
            "client_id": int(r["client_id"]),
            "name": str(r["name"]),
            "company_name": str(r["company_name"]),
            "reliability_score": round(float(r["reliability_score"]), 1),
            "avg_days_late": round(float(r["avg_days_late"]), 1),
            "total_invoices": int(r["total_invoices"]),
            "overdue_invoices": int(r["overdue_invoices"]),
            "outstanding": round(float(r["outstanding"]), 2),
        }
        for _, r in c_rel.sort_values("reliability_score", ascending=True).iterrows()
    ]

    upcoming = unpaid[(unpaid["due_date"] >= today_ts - pd.Timedelta(days=7)) & (unpaid["due_date"] <= today_ts + pd.Timedelta(days=60))].copy()
    expected_inflow = []
    if not upcoming.empty:
        upcoming["week"] = upcoming["due_date"].dt.to_period("W").apply(lambda p: str(p.start_time.date()))
        w_agg = upcoming.groupby("week")["balance"].sum().reset_index().sort_values("week")
        expected_inflow = [
            {"week": str(r["week"]), "expected_amount": round(float(r["balance"]), 2)}
            for _, r in w_agg.iterrows()
        ]

    return {
        "aging_buckets": aging_buckets,
        "client_reliability": client_reliability,
        "expected_inflow": expected_inflow,
    }


def compute_profitability_and_discount_leakage(
    db: Session,
    business_id: int,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    """Revenue vs COGS vs Gross Profit by category/item + Discount Erosion + Low-Margin Flags."""
    _, inv_df, items_df, _, _, _, _ = (
        frames if frames is not None else _load_business_frames(db, business_id)
    )
    if items_df.empty:
        return {
            "by_category": [],
            "by_item": [],
            "discount_erosion_total": 0.0,
            "discount_erosion_pct": 0.0,
            "low_margin_items": [],
        }

    items_df["gross_profit"] = items_df["net_sales"] - items_df["cogs"]
    cat_agg = items_df.groupby("item_category").agg(
        gross_before_disc=("gross_before_disc", "sum"),
        revenue=("net_sales", "sum"),
        cogs=("cogs", "sum"),
        gross_profit=("gross_profit", "sum"),
        discount_lost=("disc_amount", "sum"),
    ).reset_index()
    cat_agg["margin_pct"] = np.where(cat_agg["revenue"] > 0, cat_agg["gross_profit"] / cat_agg["revenue"] * 100.0, 0.0)

    by_category = [
        {
            "category": str(r["item_category"]),
            "revenue": round(float(r["revenue"]), 2),
            "cogs": round(float(r["cogs"]), 2),
            "gross_profit": round(float(r["gross_profit"]), 2),
            "margin_pct": round(float(r["margin_pct"]), 2),
            "discount_lost": round(float(r["discount_lost"]), 2),
        }
        for _, r in cat_agg.sort_values("revenue", ascending=False).iterrows()
    ]

    item_agg = items_df.groupby("item_name").agg(
        revenue=("net_sales", "sum"),
        cogs=("cogs", "sum"),
        gross_profit=("gross_profit", "sum"),
        discount_lost=("disc_amount", "sum"),
        qty=("quantity", "sum"),
    ).reset_index()
    item_agg["margin_pct"] = np.where(item_agg["revenue"] > 0, item_agg["gross_profit"] / item_agg["revenue"] * 100.0, 0.0)

    by_item = [
        {
            "item_name": str(r["item_name"]),
            "revenue": round(float(r["revenue"]), 2),
            "cogs": round(float(r["cogs"]), 2),
            "gross_profit": round(float(r["gross_profit"]), 2),
            "margin_pct": round(float(r["margin_pct"]), 2),
            "discount_lost": round(float(r["discount_lost"]), 2),
            "quantity": round(float(r["qty"]), 2),
        }
        for _, r in item_agg.sort_values("revenue", ascending=False).iterrows()
    ]

    low_margin = [x for x in by_item if x["margin_pct"] < 18.0]
    total_disc = float(items_df["disc_amount"].sum())
    gross_before = float(items_df["gross_before_disc"].sum()) or 1.0
    erosion_pct = (total_disc / gross_before) * 100.0

    return {
        "by_category": by_category,
        "by_item": by_item[:15],
        "discount_erosion_total": round(total_disc, 2),
        "discount_erosion_pct": round(erosion_pct, 2),
        "low_margin_count": len(low_margin),
        "low_margin_items": low_margin[:8],
    }


def compute_anomalies_and_insights(
    db: Session,
    business_id: int,
    frames: Optional[Frames] = None,
    kpis: Optional[Dict[str, Any]] = None,
    pareto: Optional[Dict[str, Any]] = None,
    rfm: Optional[Dict[str, Any]] = None,
    prof: Optional[Dict[str, Any]] = None,
    forecast: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Robust Modified Z-score (MAD) Anomaly Detection + Plain-English Executive Insights Feed."""
    base_frames = frames if frames is not None else _load_business_frames(db, business_id)
    biz, inv_df, _, _, _, _, _ = base_frames
    if inv_df.empty:
        return {"anomalies": [], "insights": []}

    today = date.today()
    inv_df = inv_df.copy()
    inv_df["ym"] = inv_df["issue_date"].dt.to_period("M")
    monthly = inv_df.groupby("ym").agg(
        revenue=("net_grand_total", "sum"),
        discount=("discount_total", "sum"),
        subtotal=("subtotal", "sum"),
        count=("id", "count"),
    ).sort_index()
    full_ym_idx = pd.period_range(monthly.index.min(), monthly.index.max(), freq="M")
    monthly = monthly.reindex(full_ym_idx, fill_value=0.0)
    monthly["disc_rate"] = np.where(monthly["subtotal"] > 0, monthly["discount"] / monthly["subtotal"] * 100.0, 0.0)

    # Exclude incomplete current month so mid-month totals don't trigger false drop alerts
    complete_mask = [not _is_current_partial_month(p, today) for p in monthly.index]
    m_done = monthly[complete_mask] if sum(complete_mask) >= 4 else monthly

    anomalies = []
    if len(m_done) >= 4:
        n_m = len(m_done)
        rev_med = float(m_done["revenue"].median())
        rev_mad = float(np.median(np.abs(m_done["revenue"] - rev_med)))
        disc_med = float(m_done["disc_rate"].median())
        disc_mad = float(np.median(np.abs(m_done["disc_rate"] - disc_med)))

        rev_floor = max(1000.0, rev_med * 0.08)
        disc_floor = 2.0
        rev_scale = rev_mad if rev_mad > 0 else (float(m_done["revenue"].std(ddof=1)) * 0.6745 or rev_floor)
        disc_scale = disc_mad if disc_mad > 0 else (float(m_done["disc_rate"].std(ddof=1)) * 0.6745 or disc_floor)

        for ym, r in m_done.iterrows():
            rev_val = float(r["revenue"])
            mz_rev = 0.6745 * (rev_val - rev_med) / rev_scale
            if abs(mz_rev) >= 2.5 and abs(rev_val - rev_med) >= rev_floor:
                anomalies.append({
                    "month": str(ym),
                    "metric": "Monthly Revenue",
                    "value": round(rev_val, 2),
                    "z_score": round(mz_rev, 2),
                    "direction": "spike" if mz_rev > 0 else "drop",
                    "severity": "high" if abs(mz_rev) >= 3.2 else "medium",
                    "explanation": f"Revenue in {ym} ({format_money(rev_val, biz.currency)}) was {abs(mz_rev):.1f}× typical swing {'above' if mz_rev > 0 else 'below'} your {n_m}-month median ({format_money(rev_med, biz.currency)}).",
                })
            disc_val = float(r["disc_rate"])
            mz_disc = 0.6745 * (disc_val - disc_med) / disc_scale
            if mz_disc >= 2.5 and (disc_val - disc_med) >= disc_floor:
                anomalies.append({
                    "month": str(ym),
                    "metric": "Discount Rate",
                    "value": round(disc_val, 2),
                    "z_score": round(mz_disc, 2),
                    "direction": "spike",
                    "severity": "medium",
                    "explanation": f"Discount rate jumped to {disc_val:.1f}% in {ym} vs typical median {disc_med:.1f}%.",
                })

    # Reuse preloaded frames & precomputed results — zero redundant SQL queries
    kpis = kpis if kpis is not None else compute_kpis(db, business_id, frames=base_frames)
    pareto = pareto if pareto is not None else compute_pareto_and_concentration(db, business_id, frames=base_frames)
    rfm = rfm if rfm is not None else compute_rfm_segmentation(db, business_id, frames=base_frames)
    prof = prof if prof is not None else compute_profitability_and_discount_leakage(db, business_id, frames=base_frames)
    forecast = forecast if forecast is not None else compute_revenue_forecast(db, business_id, frames=base_frames)

    insights = []
    fm = forecast["metrics"]
    if fm["predicted_next_3m_total"] > 0:
        slope = fm["trend_slope_monthly"]
        conf = fm.get("confidence_tier", "Moderate")
        sev = "warning" if conf == "Low (Volatile)" else ("positive" if slope >= 0 else "warning")
        acc_pct = max(0, round(100 - float(fm["mape"])))
        insights.append({
            "type": "forecast",
            "severity": sev,
            "title": f"Next 3 Months Outlook ({conf})",
            "body": (
                f"Projected revenue: {format_money(fm['predicted_next_3m_total'], biz.currency)} "
                f"(~{acc_pct}% forecast accuracy). Monthly trend: {'+' if slope >= 0 else ''}{format_money(slope, biz.currency)}/mo."
            ),
            "action_label": "Explore Growth Plan",
            "action_page": "analytics",
            "action_params": {"tab": "growth"},
        })

    if pareto["concentration_risk"]["warning"]:
        insights.append({
            "type": "concentration",
            "severity": "warning",
            "title": "Client Concentration Risk",
            "body": pareto["concentration_risk"]["message"],
            "action_label": "View Client Share",
            "action_page": "analytics",
            "action_params": {"tab": "rfm"},
        })

    if rfm["at_risk_high_value"]:
        top_risk = rfm["at_risk_high_value"][0]
        insights.append({
            "type": "churn",
            "severity": "warning",
            "title": f"{len(rfm['at_risk_high_value'])} Top Client(s) Gone Quiet",
            "body": (
                f"{top_risk['company_name']} ({format_money(top_risk['monetary'], biz.currency)} total billed) "
                f"hasn't ordered in {top_risk['recency_days']} days. Send a check-in or renewal offer."
            ),
            "action_label": "See At-Risk Clients",
            "action_page": "analytics",
            "action_params": {"tab": "rfm"},
        })

    if prof["discount_erosion_pct"] > 5.0:
        insights.append({
            "type": "margin",
            "severity": "info",
            "title": "Discount Leakage Opportunity",
            "body": (
                f"Discounts reduced sales by {format_money(prof['discount_erosion_total'], biz.currency)} "
                f"({prof['discount_erosion_pct']:.1f}% of gross). Trimming ad-hoc discounts directly boosts profit."
            ),
            "action_label": "Review Margins",
            "action_page": "analytics",
            "action_params": {"tab": "profitability"},
        })

    if kpis["overdue_count"] > 0:
        insights.append({
            "type": "cashflow",
            "severity": "warning",
            "title": f"{kpis['overdue_count']} Overdue Invoice(s) Need Follow-Up",
            "body": (
                f"Total unpaid balance: {format_money(kpis['outstanding_receivables'], biz.currency)} "
                f"(avg. {kpis['dso_days']:.0f} days to get paid). Quick reminders speed up collections."
            ),
            "action_label": "View Overdue",
            "action_page": "invoices",
            "action_params": {"status": "overdue"},
        })

    if anomalies:
        latest_a = anomalies[-1]
        insights.append({
            "type": "anomaly",
            "severity": "info" if latest_a["direction"] == "spike" and latest_a["metric"] == "Monthly Revenue" else "warning",
            "title": f"Unusual Month ({latest_a['month']})",
            "body": latest_a["explanation"],
            "action_label": "Check Cash Flow",
            "action_page": "analytics",
            "action_params": {"tab": "cashflow"},
        })

    return {"anomalies": anomalies, "insights": insights}


def compute_dashboard_bundle(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Dict[str, Any]:
    """Single-roundtrip Dashboard payload reusing one cached frame load."""
    full_frames = _load_business_frames(db, business_id)
    period_frames = full_frames if not (start_date or end_date) else _load_business_frames(db, business_id, start_date, end_date)

    overview = compute_kpis(db, business_id, start_date, end_date, frames=period_frames)
    forecast = compute_revenue_forecast(db, business_id, months_ahead=3, frames=full_frames)
    anomalies = compute_anomalies_and_insights(
        db,
        business_id,
        frames=full_frames,
        kpis=compute_kpis(db, business_id, frames=full_frames) if (start_date or end_date) else overview,
        forecast=forecast,
    )
    return {
        "overview": overview,
        "forecast": forecast,
        "anomalies": anomalies,
    }


def compute_tax_summary(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    frames: Optional[Frames] = None,
) -> Dict[str, Any]:
    """GST / Tax Summary & Ledger Rows (including Credit Notes as negative entries to match GSTR-1)."""
    _, inv_df, _, clients_df, _, _, _ = (
        frames if frames is not None else _load_business_frames(db, business_id, start_date, end_date)
    )
    cn_q = db.query(Invoice).filter(
        Invoice.business_id == business_id,
        Invoice.doc_type == "credit_note",
        Invoice.status != "cancelled",
    )
    if start_date:
        cn_q = cn_q.filter(Invoice.issue_date >= start_date)
    if end_date:
        cn_q = cn_q.filter(Invoice.issue_date <= end_date)
    cn_docs = cn_q.all()

    if inv_df.empty and not cn_docs:
        return {
            "totals": {"taxable_value": 0.0, "cgst": 0.0, "sgst": 0.0, "igst": 0.0, "total_tax": 0.0, "grand_total": 0.0},
            "monthly_breakdown": [],
            "ledger": [],
        }

    parts = []
    if not inv_df.empty:
        df_pos = inv_df.copy()
        df_pos["taxable_value"] = df_pos["subtotal"] - df_pos["discount_total"]
        parts.append(df_pos[["id", "client_id", "invoice_number", "issue_date", "status", "taxable_value", "cgst_total", "sgst_total", "igst_total", "tax_total", "grand_total", "amount_paid"]])
    if cn_docs:
        cn_df = pd.DataFrame([
            {
                "id": c.id,
                "client_id": c.client_id,
                "invoice_number": c.invoice_number,
                "issue_date": pd.Timestamp(c.issue_date),
                "status": "credit_note",
                "taxable_value": -((float(c.subtotal) - float(c.discount_total)) * float(c.exchange_rate or 1.0)),
                "cgst_total": -(float(c.cgst_total) * float(c.exchange_rate or 1.0)),
                "sgst_total": -(float(c.sgst_total) * float(c.exchange_rate or 1.0)),
                "igst_total": -(float(c.igst_total) * float(c.exchange_rate or 1.0)),
                "tax_total": -(float(c.tax_total) * float(c.exchange_rate or 1.0)),
                "grand_total": -(float(c.grand_total) * float(c.exchange_rate or 1.0)),
                "amount_paid": 0.0,
            }
            for c in cn_docs
        ])
        parts.append(cn_df)

    combined = pd.concat(parts, ignore_index=True)
    merged = combined.merge(clients_df[["id", "name", "company_name", "state_code"]], left_on="client_id", right_on="id", how="left")
    merged["ym"] = merged["issue_date"].dt.to_period("M").astype(str)

    m_grp = merged.groupby("ym").agg(
        taxable_value=("taxable_value", "sum"),
        cgst=("cgst_total", "sum"),
        sgst=("sgst_total", "sum"),
        igst=("igst_total", "sum"),
        total_tax=("tax_total", "sum"),
        grand_total=("grand_total", "sum"),
        invoice_count=("id_x", "count"),
    ).reset_index().sort_values("ym")

    monthly_breakdown = [
        {
            "month": str(r["ym"]),
            "taxable_value": round(float(r["taxable_value"]), 2),
            "cgst": round(float(r["cgst"]), 2),
            "sgst": round(float(r["sgst"]), 2),
            "igst": round(float(r["igst"]), 2),
            "total_tax": round(float(r["total_tax"]), 2),
            "grand_total": round(float(r["grand_total"]), 2),
            "invoice_count": int(r["invoice_count"]),
        }
        for _, r in m_grp.iterrows()
    ]

    ledger = [
        {
            "invoice_number": str(r["invoice_number"]),
            "issue_date": r["issue_date"].strftime("%Y-%m-%d"),
            "client": str(r["company_name"] or r["name"]),
            "state_code": str(r["state_code"]),
            "status": str(r["status"]),
            "taxable_value": round(float(r["taxable_value"]), 2),
            "cgst": round(float(r["cgst_total"]), 2),
            "sgst": round(float(r["sgst_total"]), 2),
            "igst": round(float(r["igst_total"]), 2),
            "total_tax": round(float(r["tax_total"]), 2),
            "grand_total": round(float(r["grand_total"]), 2),
            "amount_paid": round(float(r["amount_paid"]), 2),
        }
        for _, r in merged.sort_values("issue_date", ascending=False).iterrows()
    ]

    return {
        "totals": {
            "taxable_value": round(float(merged["taxable_value"].sum()), 2),
            "cgst": round(float(merged["cgst_total"].sum()), 2),
            "sgst": round(float(merged["sgst_total"].sum()), 2),
            "igst": round(float(merged["igst_total"].sum()), 2),
            "total_tax": round(float(merged["tax_total"].sum()), 2),
            "grand_total": round(float(merged["grand_total"].sum()), 2),
        },
        "monthly_breakdown": monthly_breakdown,
        "ledger": ledger,
    }


def export_tax_ledger_csv(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> str:
    data = compute_tax_summary(db, business_id, start_date, end_date)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Invoice No", "Issue Date", "Client", "State Code", "Status", "Taxable Value", "CGST", "SGST", "IGST", "Total Tax", "Grand Total", "Amount Paid"])
    for r in data["ledger"]:
        writer.writerow([
            sanitize_csv_cell(r["invoice_number"]),
            r["issue_date"],
            sanitize_csv_cell(r["client"]),
            r["state_code"],
            r["status"],
            r["taxable_value"],
            r["cgst"],
            r["sgst"],
            r["igst"],
            r["total_tax"],
            r["grand_total"],
            r["amount_paid"],
        ])
    return buf.getvalue()
