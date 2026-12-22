"""Deep Sales Analytics & Business Intelligence Engine for InvoIQ.

Powered by pandas, numpy, and scikit-learn.
"""
import csv
import io
import json
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sqlalchemy.orm import Session
from ..models import BusinessProfile, CatalogItem, Client, Invoice, InvoiceItem, Payment


def _load_business_frames(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Tuple[BusinessProfile, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    biz = db.query(BusinessProfile).filter(BusinessProfile.id == business_id).first()
    inv_q = db.query(Invoice).filter(
        Invoice.business_id == business_id,
        Invoice.doc_type == "invoice",
        Invoice.status != "cancelled",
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
    credit_notes = db.query(Invoice).filter(
        Invoice.business_id == business_id,
        Invoice.doc_type == "credit_note",
        Invoice.status != "cancelled",
    ).all()
    cn_by_parent = {}
    for cn in credit_notes:
        if cn.parent_invoice_id:
            cn_fx = float(getattr(cn, "exchange_rate", 1.0) or 1.0)
            cn_by_parent[cn.parent_invoice_id] = cn_by_parent.get(cn.parent_invoice_id, 0.0) + float(cn.grand_total) * cn_fx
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
            "amount_paid": float(i.amount_paid) * fx_map[i.id],
            "balance": max(0.0, (float(i.grand_total) - float(i.amount_paid)) * fx_map[i.id] - cn_by_parent.get(i.id, 0.0)),
            "metadata_json": i.metadata_json or "{}",
        }
        for i in invoices
    ])

    items_df = pd.DataFrame([
        {
            "id": it.id,
            "invoice_id": it.invoice_id,
            "catalog_item_id": it.catalog_item_id,
            "item_name": it.item_name,
            "item_category": it.item_category,
            "quantity": float(it.quantity),
            "unit_price": float(it.unit_price) * fx_map.get(it.invoice_id, 1.0),
            "unit_cost_snapshot": float(it.unit_cost_snapshot) * fx_map.get(it.invoice_id, 1.0),
            "discount_pct": float(it.discount_pct),
            "tax_rate": float(it.tax_rate),
            "line_total": float(it.line_total) * fx_map.get(it.invoice_id, 1.0),
            "gross_before_disc": float(it.quantity) * float(it.unit_price) * fx_map.get(it.invoice_id, 1.0),
            "disc_amount": float(it.quantity) * float(it.unit_price) * (float(it.discount_pct) / 100.0) * fx_map.get(it.invoice_id, 1.0),
            "net_sales": float(it.quantity) * float(it.unit_price) * (1.0 - float(it.discount_pct) / 100.0) * fx_map.get(it.invoice_id, 1.0),
            "cogs": float(it.quantity) * float(it.unit_cost_snapshot) * fx_map.get(it.invoice_id, 1.0),
        }
        for it in items
    ])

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
            "amount": float(p.amount),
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

    return biz, inv_df, items_df, clients_df, payments_df, catalog_df


def compute_kpis(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Dict[str, Any]:
    biz, inv_df, items_df, clients_df, payments_df, catalog_df = _load_business_frames(db, business_id, start_date, end_date)
    if inv_df.empty:
        return {
            "total_revenue": 0.0,
            "net_collected": 0.0,
            "outstanding_receivables": 0.0,
            "gross_margin_pct": 0.0,
            "mom_growth_pct": 0.0,
            "aov": 0.0,
            "dso_days": 0.0,
            "invoice_count": 0,
            "overdue_count": 0,
            "collection_rate_pct": 0.0,
            "industry_kpis": [],
        }

    total_rev = float(inv_df["grand_total"].sum())
    net_collected = float(inv_df["amount_paid"].sum())
    outstanding = float(inv_df["balance"].sum())
    inv_count = int(len(inv_df))
    aov = total_rev / inv_count if inv_count else 0.0

    # Gross margin from items
    if not items_df.empty:
        net_sales = float(items_df["net_sales"].sum())
        total_cogs = float(items_df["cogs"].sum())
        gross_margin_pct = ((net_sales - total_cogs) / net_sales * 100.0) if net_sales > 0 else 0.0
    else:
        gross_margin_pct = 0.0

    # MoM Growth
    inv_df["ym"] = inv_df["issue_date"].dt.to_period("M")
    monthly = inv_df.groupby("ym")["grand_total"].sum().sort_index()
    if len(monthly) >= 2:
        prev_m = float(monthly.iloc[-2])
        curr_m = float(monthly.iloc[-1])
        mom_growth_pct = ((curr_m - prev_m) / prev_m * 100.0) if prev_m > 0 else 0.0
    else:
        mom_growth_pct = 0.0

    # DSO = (Outstanding / Revenue over period) * days_in_period
    span_days = max(30, int((inv_df["issue_date"].max() - inv_df["issue_date"].min()).days) or 30)
    dso_days = (outstanding / total_rev * span_days) if total_rev > 0 else 0.0

    today_ts = pd.Timestamp(date.today())
    overdue_mask = (inv_df["balance"] > 0.01) & (inv_df["due_date"] < today_ts)
    overdue_count = int(overdue_mask.sum())
    collection_rate = (net_collected / total_rev * 100.0) if total_rev > 0 else 0.0

    # Industry-specific KPIs
    btype = biz.business_type if biz else "retail_ecommerce"
    industry_kpis = []
    if btype == "retail_ecommerce":
        low_stock = int(((catalog_df["stock_qty"] <= catalog_df["reorder_level"]) & (catalog_df["is_active"])).sum()) if not catalog_df.empty else 0
        avg_basket = float(items_df.groupby("invoice_id")["quantity"].sum().mean()) if not items_df.empty else 0.0
        disc_erosion = (float(inv_df["discount_total"].sum()) / max(1.0, float(inv_df["subtotal"].sum()))) * 100.0
        industry_kpis = [
            {"key": "low_stock_risk_count", "label": "Low-Stock Risk SKUs", "value": low_stock, "unit": "SKUs", "status": "warning" if low_stock > 0 else "good"},
            {"key": "avg_basket_size", "label": "Avg Basket Size", "value": round(avg_basket, 2), "unit": "units/inv", "status": "neutral"},
            {"key": "discount_erosion_pct", "label": "Discount Erosion", "value": round(disc_erosion, 2), "unit": "%", "status": "warning" if disc_erosion > 8 else "good"},
        ]
    elif btype == "freelancer_agency":
        billable_realization = (net_collected / max(1.0, total_rev)) * 100.0
        repeat_clients = int((inv_df.groupby("client_id").size() >= 2).sum())
        total_active_clients = max(1, int(inv_df["client_id"].nunique()))
        retention_rate = repeat_clients / total_active_clients * 100.0
        industry_kpis = [
            {"key": "billable_realization_pct", "label": "Billable Realization", "value": round(billable_realization, 1), "unit": "%", "status": "good" if billable_realization >= 85 else "warning"},
            {"key": "avg_project_value", "label": "Avg Project Invoice", "value": round(aov, 0), "unit": biz.currency, "status": "neutral"},
            {"key": "client_retention_rate", "label": "Repeat Client Rate", "value": round(retention_rate, 1), "unit": "%", "status": "good" if retention_rate >= 60 else "warning"},
        ]
    elif btype == "b2b_wholesale":
        interstate_rev = float(inv_df[inv_df["igst_total"] > 0]["grand_total"].sum())
        interstate_pct = (interstate_rev / max(1.0, total_rev)) * 100.0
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
            {"key": "parts_vs_labor_ratio", "label": "Parts Share of Jobs", "value": round(parts_share, 1), "unit": "%", "status": "neutral"},
            {"key": "avg_job_ticket", "label": "Avg Job Ticket", "value": round(aov, 0), "unit": biz.currency, "status": "good"},
        ]
    else:  # saas_subscription
        last_month_rev = float(monthly.iloc[-1]) if len(monthly) else 0.0
        industry_kpis = [
            {"key": "mrr", "label": "Monthly Recurring Revenue (MRR)", "value": round(last_month_rev, 0), "unit": biz.currency, "status": "good"},
            {"key": "arr", "label": "Annual Run Rate (ARR)", "value": round(last_month_rev * 12, 0), "unit": biz.currency, "status": "good"},
        ]

    return {
        "total_revenue": round(total_rev, 2),
        "net_collected": round(net_collected, 2),
        "outstanding_receivables": round(outstanding, 2),
        "gross_margin_pct": round(gross_margin_pct, 2),
        "mom_growth_pct": round(mom_growth_pct, 2),
        "aov": round(aov, 2),
        "dso_days": round(dso_days, 1),
        "invoice_count": inv_count,
        "overdue_count": overdue_count,
        "collection_rate_pct": round(collection_rate, 2),
        "industry_kpis": industry_kpis,
    }


def compute_revenue_forecast(db: Session, business_id: int, months_ahead: int = 3) -> Dict[str, Any]:
    """3-Month Predictive Revenue Forecast using Ridge trend + Fourier seasonal terms."""
    _, inv_df, _, _, _, _ = _load_business_frames(db, business_id)
    if inv_df.empty:
        return {"series": [], "metrics": {"r2": 0.0, "mape": 0.0, "trend_slope": 0.0, "model": "Ridge Seasonal Trend"}}

    inv_df["ym"] = inv_df["issue_date"].dt.to_period("M")
    monthly = inv_df.groupby("ym").agg(
        revenue=("grand_total", "sum"),
        collected=("amount_paid", "sum"),
        invoices=("id", "count"),
    ).sort_index()

    # Fill missing months continuously
    full_idx = pd.period_range(monthly.index.min(), monthly.index.max(), freq="M")
    monthly = monthly.reindex(full_idx, fill_value=0.0)

    n = len(monthly)
    t = np.arange(n, dtype=float)
    y = monthly["revenue"].values.astype(float)

    def _design_matrix(t_arr: np.ndarray, month_nums: np.ndarray) -> np.ndarray:
        return np.column_stack([
            t_arr,
            np.sin(2 * np.pi * month_nums / 12.0),
            np.cos(2 * np.pi * month_nums / 12.0),
            np.sin(4 * np.pi * month_nums / 12.0),
            np.cos(4 * np.pi * month_nums / 12.0),
        ])

    month_nums = np.array([p.month for p in full_idx], dtype=float)
    X = _design_matrix(t, month_nums)

    model = Ridge(alpha=1.2)
    model.fit(X, y)
    y_hat = np.maximum(0.0, model.predict(X))

    residuals = y - y_hat
    ss_res = float(np.sum(residuals ** 2))
    ss_tot = float(np.sum((y - np.mean(y)) ** 2))
    r2 = max(0.0, min(0.99, 1.0 - ss_res / ss_tot)) if ss_tot > 0 else 0.0
    non_zero = y > 0
    mape = float(np.mean(np.abs((y[non_zero] - y_hat[non_zero]) / y[non_zero])) * 100.0) if np.any(non_zero) else 0.0
    std_err = float(np.std(residuals, ddof=1)) if n > 2 else float(np.mean(y) * 0.1)

    series = []
    for i, period in enumerate(full_idx):
        series.append({
            "month": str(period),
            "actual": round(float(y[i]), 2),
            "collected": round(float(monthly["collected"].iloc[i]), 2),
            "fitted": round(float(y_hat[i]), 2),
            "forecast": None,
            "lower_bound": None,
            "upper_bound": None,
            "invoice_count": int(monthly["invoices"].iloc[i]),
            "is_forecast": False,
        })

    last_period = full_idx[-1]
    for step in range(1, months_ahead + 1):
        fut_period = last_period + step
        t_fut = np.array([n - 1 + step], dtype=float)
        m_fut = np.array([fut_period.month], dtype=float)
        pred = max(0.0, float(model.predict(_design_matrix(t_fut, m_fut))[0]))
        band = 1.645 * std_err * (1.0 + 0.15 * step)
        series.append({
            "month": str(fut_period),
            "actual": None,
            "collected": None,
            "fitted": None,
            "forecast": round(pred, 2),
            "lower_bound": round(max(0.0, pred - band), 2),
            "upper_bound": round(pred + band, 2),
            "invoice_count": None,
            "is_forecast": True,
        })

    return {
        "series": series,
        "metrics": {
            "r2": round(r2, 4),
            "mape": round(mape, 2),
            "trend_slope_monthly": round(float(model.coef_[0]), 2),
            "model": "Ridge Trend + Fourier Seasonality",
            "predicted_next_3m_total": round(sum(s["forecast"] for s in series if s["is_forecast"]), 2),
        },
    }


def _score_quintile(values: pd.Series, reverse: bool = False) -> pd.Series:
    if len(values) <= 1 or values.nunique() == 1:
        return pd.Series([3] * len(values), index=values.index)
    ranks = values.rank(method="first", pct=True)
    if reverse:
        ranks = 1.0 - ranks
    scores = np.ceil(ranks * 5).clip(1, 5).astype(int)
    return scores


def compute_rfm_segmentation(db: Session, business_id: int) -> Dict[str, Any]:
    """RFM Customer Segmentation (Recency, Frequency, Monetary 1-5 scores)."""
    _, inv_df, _, clients_df, _, _ = _load_business_frames(db, business_id)
    if inv_df.empty or clients_df.empty:
        return {"clients": [], "segment_summary": [], "at_risk_high_value": []}

    ref_date = inv_df["issue_date"].max() + pd.Timedelta(days=1)
    agg = inv_df.groupby("client_id").agg(
        last_invoice=("issue_date", "max"),
        first_invoice=("issue_date", "min"),
        frequency=("id", "count"),
        monetary=("grand_total", "sum"),
        outstanding=("balance", "sum"),
    ).reset_index()
    agg["recency_days"] = (ref_date - agg["last_invoice"]).dt.days.astype(int)

    agg["r_score"] = _score_quintile(agg["recency_days"], reverse=True)
    agg["f_score"] = _score_quintile(agg["frequency"], reverse=False)
    agg["m_score"] = _score_quintile(agg["monetary"], reverse=False)
    agg["rfm_score"] = agg["r_score"] + agg["f_score"] + agg["m_score"]

    def _label_segment(row):
        r, f, m = row["r_score"], row["f_score"], row["m_score"]
        if r >= 4 and f >= 4 and m >= 4:
            return "Champions"
        if r >= 3 and f >= 3:
            return "Loyal"
        if r >= 4 and f <= 2:
            return "New" if row["frequency"] <= 2 else "Potential Loyalist"
        if r == 3 and f <= 2:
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


def compute_pareto_and_concentration(db: Session, business_id: int) -> Dict[str, Any]:
    """Pareto (80/20) Ranking & Client Concentration Risk Detector."""
    _, inv_df, items_df, clients_df, _, _ = _load_business_frames(db, business_id)
    if inv_df.empty:
        return {
            "clients_pareto": [],
            "products_pareto": [],
            "concentration_risk": {"top1_share_pct": 0.0, "top3_share_pct": 0.0, "warning": False, "message": "No invoice data yet."},
        }

    # Clients Pareto
    c_rev = inv_df.groupby("client_id")["grand_total"].sum().reset_index().sort_values("grand_total", ascending=False)
    total_c = float(c_rev["grand_total"].sum()) or 1.0
    c_rev = c_rev.merge(clients_df[["id", "name", "company_name"]], left_on="client_id", right_on="id", how="left")
    c_rev["share_pct"] = c_rev["grand_total"] / total_c * 100.0
    c_rev["cum_pct"] = c_rev["share_pct"].cumsum()

    clients_pareto = [
        {
            "client_id": int(r["client_id"]),
            "label": str(r["company_name"] or r["name"]),
            "revenue": round(float(r["grand_total"]), 2),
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

    # Products/Services Pareto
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


def compute_cashflow_aging_and_reliability(db: Session, business_id: int) -> Dict[str, Any]:
    """Aging Receivables Buckets, Per-Client Payment Reliability Score (0-100), and Expected Cash Inflow."""
    _, inv_df, _, clients_df, payments_df, _ = _load_business_frames(db, business_id)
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

    # Per-client Payment Reliability Score (0-100)
    last_pay = payments_df.groupby("invoice_id")["payment_date"].max().reset_index() if not payments_df.empty else pd.DataFrame(columns=["invoice_id", "payment_date"])
    inv_pay = inv_df.merge(last_pay, left_on="id", right_on="invoice_id", how="left")

    def _days_late(row):
        if pd.notnull(row["payment_date"]):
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

    # Expected cash inflow timeline (next 60 days by week)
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


def compute_profitability_and_discount_leakage(db: Session, business_id: int) -> Dict[str, Any]:
    """Revenue vs COGS vs Gross Profit by category/item + Discount Erosion + Low-Margin Flags."""
    _, inv_df, items_df, _, _, _ = _load_business_frames(db, business_id)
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
    total_disc = float(inv_df["discount_total"].sum()) if not inv_df.empty else float(items_df["disc_amount"].sum())
    gross_before = float(items_df["gross_before_disc"].sum()) or 1.0
    erosion_pct = (total_disc / gross_before) * 100.0

    return {
        "by_category": by_category,
        "by_item": by_item[:15],
        "discount_erosion_total": round(total_disc, 2),
        "discount_erosion_pct": round(erosion_pct, 2),
        "low_margin_items": low_margin[:8],
    }


def compute_anomalies_and_insights(db: Session, business_id: int) -> Dict[str, Any]:
    """Z-score Statistical Anomaly Detection + Plain-English Executive Insights Feed."""
    biz, inv_df, items_df, clients_df, _, catalog_df = _load_business_frames(db, business_id)
    if inv_df.empty:
        return {"anomalies": [], "insights": []}

    inv_df["ym"] = inv_df["issue_date"].dt.to_period("M")
    monthly = inv_df.groupby("ym").agg(
        revenue=("grand_total", "sum"),
        discount=("discount_total", "sum"),
        subtotal=("subtotal", "sum"),
        count=("id", "count"),
    ).sort_index()
    monthly["disc_rate"] = np.where(monthly["subtotal"] > 0, monthly["discount"] / monthly["subtotal"] * 100.0, 0.0)

    anomalies = []
    if len(monthly) >= 4:
        rev_mean = float(monthly["revenue"].mean())
        rev_std = float(monthly["revenue"].std(ddof=1)) or 1.0
        disc_mean = float(monthly["disc_rate"].mean())
        disc_std = float(monthly["disc_rate"].std(ddof=1)) or 1.0

        for ym, r in monthly.iterrows():
            z_rev = (float(r["revenue"]) - rev_mean) / rev_std
            if abs(z_rev) >= 1.55:
                anomalies.append({
                    "month": str(ym),
                    "metric": "Monthly Revenue",
                    "value": round(float(r["revenue"]), 2),
                    "z_score": round(z_rev, 2),
                    "direction": "spike" if z_rev > 0 else "drop",
                    "severity": "high" if abs(z_rev) >= 2.0 else "medium",
                    "explanation": f"Revenue in {ym} was {abs(z_rev):.1f} sigma {'above' if z_rev > 0 else 'below'} the 18-month mean.",
                })
            z_disc = (float(r["disc_rate"]) - disc_mean) / disc_std
            if z_disc >= 1.65:
                anomalies.append({
                    "month": str(ym),
                    "metric": "Discount Rate",
                    "value": round(float(r["disc_rate"]), 2),
                    "z_score": round(z_disc, 2),
                    "direction": "spike",
                    "severity": "medium",
                    "explanation": f"Discount rate surged to {r['disc_rate']:.1f}% in {ym} (normal avg {disc_mean:.1f}%).",
                })

    # Synthesize Executive Insights
    kpis = compute_kpis(db, business_id)
    pareto = compute_pareto_and_concentration(db, business_id)
    rfm = compute_rfm_segmentation(db, business_id)
    prof = compute_profitability_and_discount_leakage(db, business_id)
    forecast = compute_revenue_forecast(db, business_id)

    insights = []
    if forecast["metrics"]["predicted_next_3m_total"] > 0:
        slope = forecast["metrics"]["trend_slope_monthly"]
        insights.append({
            "type": "forecast",
            "severity": "positive" if slope >= 0 else "warning",
            "title": "3-Month Revenue Trajectory",
            "body": (
                f"Projected revenue for the next 3 months is {biz.currency} {forecast['metrics']['predicted_next_3m_total']:,.0f} "
                f"(model R2={forecast['metrics']['r2']:.2f}, MAPE={forecast['metrics']['mape']:.1f}%). "
                f"Underlying monthly trend is {'+' if slope >= 0 else ''}{biz.currency} {slope:,.0f}/month."
            ),
        })

    if pareto["concentration_risk"]["warning"]:
        insights.append({
            "type": "concentration",
            "severity": "warning",
            "title": "Client Concentration Risk Alert",
            "body": pareto["concentration_risk"]["message"],
        })

    if rfm["at_risk_high_value"]:
        top_risk = rfm["at_risk_high_value"][0]
        insights.append({
            "type": "churn",
            "severity": "warning",
            "title": f"{len(rfm['at_risk_high_value'])} High-Value Clients At Risk of Churn",
            "body": (
                f"{top_risk['company_name']} ({biz.currency} {top_risk['monetary']:,.0f} lifetime value) "
                f"has not placed an order in {top_risk['recency_days']} days. Schedule a retention follow-up."
            ),
        })

    if prof["discount_erosion_pct"] > 5.0:
        insights.append({
            "type": "margin",
            "severity": "info",
            "title": "Discount Leakage Opportunity",
            "body": (
                f"Discounts eroded {biz.currency} {prof['discount_erosion_total']:,.0f} "
                f"({prof['discount_erosion_pct']:.1f}% of gross sales). Tightening ad-hoc discounting by 2% would directly lift net profit."
            ),
        })

    if kpis["overdue_count"] > 0:
        insights.append({
            "type": "cashflow",
            "severity": "warning",
            "title": f"{kpis['overdue_count']} Overdue Invoices Impacting DSO",
            "body": (
                f"Outstanding receivables stand at {biz.currency} {kpis['outstanding_receivables']:,.0f} "
                f"with a DSO of {kpis['dso_days']:.1f} days. Automated reminders on 31+ day buckets will accelerate cash inflow."
            ),
        })

    if anomalies:
        latest_a = anomalies[-1]
        insights.append({
            "type": "anomaly",
            "severity": "info" if latest_a["direction"] == "spike" and latest_a["metric"] == "Monthly Revenue" else "warning",
            "title": f"Statistical Anomaly Detected ({latest_a['month']})",
            "body": latest_a["explanation"],
        })

    return {"anomalies": anomalies, "insights": insights}


def compute_tax_summary(
    db: Session,
    business_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Dict[str, Any]:
    """GST / Tax Summary & Ledger Rows for Accounting Export."""
    _, inv_df, _, clients_df, _, _ = _load_business_frames(db, business_id, start_date, end_date)
    if inv_df.empty:
        return {
            "totals": {"taxable_value": 0.0, "cgst": 0.0, "sgst": 0.0, "igst": 0.0, "total_tax": 0.0, "grand_total": 0.0},
            "monthly_breakdown": [],
            "ledger": [],
        }

    inv_df["taxable_value"] = inv_df["subtotal"] - inv_df["discount_total"]
    merged = inv_df.merge(clients_df[["id", "name", "company_name", "state_code"]], left_on="client_id", right_on="id", how="left")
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
            r["invoice_number"], r["issue_date"], r["client"], r["state_code"], r["status"],
            r["taxable_value"], r["cgst"], r["sgst"], r["igst"], r["total_tax"], r["grand_total"], r["amount_paid"],
        ])
    return buf.getvalue()
