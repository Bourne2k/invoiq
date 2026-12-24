import os
import sys
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.main import app
from seed_data import seed_database


@pytest.fixture(scope="module")
def client():
    seed_database(force_reset=False)
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def auth_headers(client):
    res = client.post("/api/auth/demo-login")
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_check(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"


def test_business_configs_and_workspaces(client, auth_headers):
    cfg_res = client.get("/api/businesses/configs")
    assert cfg_res.status_code == 200
    archetypes = cfg_res.json()["archetypes"]
    assert set(archetypes.keys()) == {
        "retail_ecommerce",
        "freelancer_agency",
        "b2b_wholesale",
        "service_repair",
        "saas_subscription",
    }

    ws_res = client.get("/api/businesses", headers=auth_headers)
    assert ws_res.status_code == 200
    businesses = ws_res.json()
    assert len(businesses) >= 3
    names = [b["name"] for b in businesses]
    assert "NovaTech Retail Electronics" in names
    assert "PixelCraft Digital Studio" in names
    assert "Apex Industrial Supplies" in names


def test_gst_split_intrastate_vs_interstate_and_stock_deduction(client, auth_headers):
    businesses = client.get("/api/businesses", headers=auth_headers).json()
    retail_biz = next(b for b in businesses if b["business_type"] == "retail_ecommerce")
    bid = retail_biz["id"]

    clients = client.get(f"/api/businesses/{bid}/clients", headers=auth_headers).json()
    intra_client = next(c for c in clients if c["state_code"] == retail_biz["state_code"])
    inter_client = next(c for c in clients if c["state_code"] != retail_biz["state_code"])

    catalog = client.get(f"/api/businesses/{bid}/catalog", headers=auth_headers).json()
    item = next(it for it in catalog if it["stock_qty"] >= 5)
    initial_stock = item["stock_qty"]

    # 1. Intra-State Invoice -> CGST + SGST & Stock Deducted
    inv1_res = client.post(
        f"/api/businesses/{bid}/invoices",
        headers=auth_headers,
        json={
            "client_id": intra_client["id"],
            "doc_type": "invoice",
            "status": "sent",
            "items": [{
                "catalog_item_id": item["id"],
                "item_name": item["name"],
                "hsn_sac_code": item["hsn_sac_code"],
                "item_category": item["category"],
                "quantity": 2,
                "unit_label": "pcs",
                "unit_price": 1000.0,
                "discount_pct": 0.0,
                "tax_rate": 18.0,
            }],
        },
    )
    assert inv1_res.status_code == 200
    inv1 = inv1_res.json()
    assert inv1["cgst_total"] == 180.0
    assert inv1["sgst_total"] == 180.0
    assert inv1["igst_total"] == 0.0
    assert inv1["grand_total"] == 2360.0

    # Verify stock deducted
    updated_cat = client.get(f"/api/businesses/{bid}/catalog", headers=auth_headers).json()
    updated_item = next(it for it in updated_cat if it["id"] == item["id"])
    assert updated_item["stock_qty"] == initial_stock - 2

    # 2. Inter-State Invoice -> IGST
    inv2_res = client.post(
        f"/api/businesses/{bid}/invoices",
        headers=auth_headers,
        json={
            "client_id": inter_client["id"],
            "doc_type": "invoice",
            "status": "sent",
            "items": [{
                "item_name": "Interstate Test Item",
                "hsn_sac_code": "8471",
                "item_category": "Peripherals",
                "quantity": 1,
                "unit_label": "pcs",
                "unit_price": 5000.0,
                "discount_pct": 10.0,
                "tax_rate": 18.0,
            }],
        },
    )
    assert inv2_res.status_code == 200
    inv2 = inv2_res.json()
    assert inv2["cgst_total"] == 0.0
    assert inv2["sgst_total"] == 0.0
    assert inv2["igst_total"] == 810.0
    assert inv2["grand_total"] == 5310.0

    # 3. Payment Logging (partial -> paid)
    p1 = client.post(
        f"/api/businesses/{bid}/invoices/{inv1['id']}/payments",
        headers=auth_headers,
        json={"amount": 1000.0, "payment_method": "UPI", "reference_number": "TEST-UPI-1"},
    )
    assert p1.status_code == 200
    inv1_mid = client.get(f"/api/businesses/{bid}/invoices/{inv1['id']}", headers=auth_headers).json()
    assert inv1_mid["status"] == "partial"

    p2 = client.post(
        f"/api/businesses/{bid}/invoices/{inv1['id']}/payments",
        headers=auth_headers,
        json={"amount": 1360.0, "payment_method": "NEFT", "reference_number": "TEST-NEFT-2"},
    )
    assert p2.status_code == 200
    inv1_done = client.get(f"/api/businesses/{bid}/invoices/{inv1['id']}", headers=auth_headers).json()
    assert inv1_done["status"] == "paid"

    # Cleanup test invoices
    client.delete(f"/api/businesses/{bid}/invoices/{inv1['id']}", headers=auth_headers)
    client.delete(f"/api/businesses/{bid}/invoices/{inv2['id']}", headers=auth_headers)


def test_pdf_themes_and_qr_generation(client, auth_headers):
    businesses = client.get("/api/businesses", headers=auth_headers).json()
    bid = businesses[0]["id"]
    invs = client.get(f"/api/businesses/{bid}/invoices", headers=auth_headers).json()
    inv_id = invs[0]["id"]

    for theme in ("classic_corporate", "modern_minimal", "compact_pos"):
        pdf_res = client.get(f"/api/businesses/{bid}/invoices/{inv_id}/pdf?theme={theme}", headers=auth_headers)
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"] == "application/pdf"
        assert pdf_res.content[:4] == b"%PDF"
        assert len(pdf_res.content) > 1500

    qr_res = client.get(f"/api/businesses/{bid}/invoices/{inv_id}/qr", headers=auth_headers)
    assert qr_res.status_code == 200
    assert qr_res.headers["content-type"] == "image/png"
    assert qr_res.content[:4] == b"\x89PNG"


def test_all_deep_analytics_endpoints_across_workspaces(client, auth_headers):
    businesses = client.get("/api/businesses", headers=auth_headers).json()
    for biz in businesses[:3]:
        bid = biz["id"]

        ov = client.get(f"/api/analytics/{bid}/overview", headers=auth_headers)
        assert ov.status_code == 200
        ov_data = ov.json()
        assert ov_data["total_revenue"] > 0
        assert ov_data["invoice_count"] >= 100
        assert len(ov_data["industry_kpis"]) >= 2

        fc = client.get(f"/api/analytics/{bid}/forecast", headers=auth_headers)
        assert fc.status_code == 200
        fc_data = fc.json()
        assert len([s for s in fc_data["series"] if s["is_forecast"]]) == 3
        assert 0.0 <= fc_data["metrics"]["r2"] <= 1.0

        rfm = client.get(f"/api/analytics/{bid}/rfm", headers=auth_headers)
        assert rfm.status_code == 200
        assert len(rfm.json()["clients"]) >= 8
        assert len(rfm.json()["segment_summary"]) >= 2

        par = client.get(f"/api/analytics/{bid}/pareto", headers=auth_headers)
        assert par.status_code == 200
        assert len(par.json()["clients_pareto"]) >= 5
        assert len(par.json()["products_pareto"]) >= 5

        cf = client.get(f"/api/analytics/{bid}/cashflow", headers=auth_headers)
        assert cf.status_code == 200
        assert len(cf.json()["aging_buckets"]) == 5
        assert len(cf.json()["client_reliability"]) >= 8

        prof = client.get(f"/api/analytics/{bid}/profitability", headers=auth_headers)
        assert prof.status_code == 200
        assert len(prof.json()["by_category"]) >= 3
        assert prof.json()["discount_erosion_total"] >= 0

        anom = client.get(f"/api/analytics/{bid}/anomalies", headers=auth_headers)
        assert anom.status_code == 200
        assert len(anom.json()["insights"]) >= 3

        tax_csv = client.get(f"/api/analytics/{bid}/tax-export.csv", headers=auth_headers)
        assert tax_csv.status_code == 200
        assert "Invoice No,Issue Date" in tax_csv.text


def test_phase_a_upi_validation_export_lut_credit_notes_and_followup(client, auth_headers):
    headers = auth_headers
    bizs = client.get("/api/businesses", headers=headers).json()
    agency = next(b for b in bizs if b["business_type"] == "freelancer_agency")
    bid = agency["id"]

    # 1. Invalid UPI ID rejected cleanly with HTTP 400
    bad_upi = client.put(f"/api/businesses/{bid}", headers=headers, json={"upi_id": "invalid-upi-format"})
    assert bad_upi.status_code == 400

    # 2. Valid UPI ID + LUT ARN accepted
    good_upi = client.put(
        f"/api/businesses/{bid}",
        headers=headers,
        json={"upi_id": "pixelcraft.studio@okicici", "upi_qr_lock_amount": True, "lut_arn": "AD240426008192X"},
    )
    assert good_upi.status_code == 200
    assert good_upi.json()["upi_id"] == "pixelcraft.studio@okicici"

    # 3. Foreign Export Invoice under LUT (0% GST, USD, FX rate 84.5)
    clients = client.get(f"/api/businesses/{bid}/clients", headers=headers).json()
    foreign_cl = next((c for c in clients if c["state_code"] == "96"), clients[0])
    ex_res = client.post(
        f"/api/businesses/{bid}/invoices",
        headers=headers,
        json={
            "client_id": foreign_cl["id"],
            "doc_type": "invoice",
            "status": "sent",
            "supply_type": "export_lut",
            "currency": "USD",
            "exchange_rate": 84.5,
            "items": [
                {
                    "item_name": "SaaS Architecture Advisory",
                    "hsn_sac_code": "998314",
                    "item_category": "Engineering",
                    "quantity": 1,
                    "unit_label": "sprint",
                    "unit_price": 2000.0,
                    "discount_pct": 0.0,
                    "tax_rate": 18.0,  # should be forced to 0% under export_lut
                }
            ],
        },
    )
    assert ex_res.status_code == 200
    ex_inv = ex_res.json()
    assert ex_inv["tax_total"] == 0.0
    assert ex_inv["igst_total"] == 0.0
    assert ex_inv["grand_total"] == 2000.0
    assert ex_inv["currency"] == "USD"
    assert ex_inv["supply_type"] == "export_lut"

    # Foreign USD invoice must NOT return a domestic INR UPI QR
    qr_foreign = client.get(f"/api/businesses/{bid}/invoices/{ex_inv['id']}/qr", headers=headers)
    assert qr_foreign.status_code == 400

    # Export LUT PDF renders cleanly
    pdf_ex = client.get(f"/api/businesses/{bid}/invoices/{ex_inv['id']}/pdf", headers=headers)
    assert pdf_ex.status_code == 200
    assert pdf_ex.content[:4] == b"%PDF"

    # 4. Issue Credit Note against the export invoice
    cn_res = client.post(
        f"/api/businesses/{bid}/invoices/{ex_inv['id']}/credit-note",
        headers=headers,
        json={
            "credit_reason": "Service Scope Reduction",
            "restore_stock": False,
            "items": [
                {
                    "item_name": "SaaS Architecture Advisory",
                    "hsn_sac_code": "998314",
                    "item_category": "Engineering",
                    "quantity": 0.25,
                    "unit_label": "sprint",
                    "unit_price": 2000.0,
                    "discount_pct": 0.0,
                    "tax_rate": 0.0,
                }
            ],
        },
    )
    assert cn_res.status_code == 200
    cn = cn_res.json()
    assert cn["doc_type"] == "credit_note"
    assert cn["grand_total"] == 500.0
    assert cn["parent_invoice_id"] == ex_inv["id"]

    # Credit Note PDF renders cleanly
    pdf_cn = client.get(f"/api/businesses/{bid}/invoices/{cn['id']}/pdf", headers=headers)
    assert pdf_cn.status_code == 200
    assert pdf_cn.content[:4] == b"%PDF"

    # 5. Escalating Follow-Up Playbook returns 5 stages with wa.me and mailto links
    fu = client.get(f"/api/businesses/{bid}/invoices/{ex_inv['id']}/followup", headers=headers)
    assert fu.status_code == 200
    fu_data = fu.json()
    assert fu_data["balance_due"] == 1500.0  # 2000 - 500 credit note!
    assert len(fu_data["stages"]) == 5
    assert fu_data["stages"][0]["whatsapp_url"].startswith("https://wa.me/")
    assert fu_data["stages"][0]["mailto_url"].startswith("mailto:")

    # 6. Deleting parent invoice while Credit Note exists returns clean HTTP 400 (not 500)
    blocked_del = client.delete(f"/api/businesses/{bid}/invoices/{ex_inv['id']}", headers=headers)
    assert blocked_del.status_code == 400

    # Cleanup test Credit Note then parent Export Invoice
    assert client.delete(f"/api/businesses/{bid}/invoices/{cn['id']}", headers=headers).status_code == 200
    assert client.delete(f"/api/businesses/{bid}/invoices/{ex_inv['id']}", headers=headers).status_code == 200


def test_phase_b_growth_hub_goals_cashflow_deep_and_gstr1(client, auth_headers):
    headers = auth_headers
    bizs = client.get("/api/businesses", headers=headers).json()
    agency = next(b for b in bizs if b["business_type"] == "freelancer_agency")
    bid = agency["id"]

    # 1. Growth & Aspirations Hub
    gh_res = client.get(f"/api/analytics/{bid}/growth-hub", headers=headers)
    assert gh_res.status_code == 200
    gh = gh_res.json()
    assert 0 <= gh["health_scorecard"]["total_score"] <= 100
    assert len(gh["health_scorecard"]["pillars"]) == 5
    assert len(gh["milestones"]) == 6
    assert len(gh["top_levers"]) >= 1
    assert gh["forecast_confidence"]["tier"] in ("High", "Moderate", "Low (Volatile)")
    assert gh["attainment"]["export_revenue"] > 0
    assert "annual_revenue" in gh["simulator_baseline"]
    assert "open_quotes_count" in gh["quote_funnel"]

    # 2. Save Custom Revenue/Margin Goals & Verify Persistence
    put_res = client.put(
        f"/api/analytics/{bid}/goals",
        headers=headers,
        json={
            "monthly_revenue_target": 650000.0,
            "quarterly_revenue_target": 1950000.0,
            "annual_revenue_target": 7800000.0,
            "target_gross_margin_pct": 55.0,
            "target_dso_days": 15.0,
            "milestone_label": "Hit ₹78L Annual Run-Rate",
        },
    )
    assert put_res.status_code == 200
    assert put_res.json()["goals"]["monthly_revenue_target"] == 650000.0

    gh2 = client.get(f"/api/analytics/{bid}/growth-hub", headers=headers).json()
    assert gh2["goals"]["monthly_revenue_target"] == 650000.0
    assert gh2["goals"]["milestone_label"] == "Hit ₹78L Annual Run-Rate"

    # 3. Deep Cash Flow: 13-Week Rolling Inflow + Profit-vs-Cash Gap + Operational Alerts
    cf_res = client.get(f"/api/analytics/{bid}/cashflow-deep", headers=headers)
    assert cf_res.status_code == 200
    cf = cf_res.json()
    assert len(cf["rolling_13_weeks"]) == 13
    assert len(cf["profit_vs_cash"]) >= 6
    assert isinstance(cf["operational_alerts"], list)
    assert cf["total_13w_expected"] >= 0

    # 4. CA-Ready GSTR-1 Pack (Table 12 HSN, B2B, Exports 6A, Credit Notes 9B, Net Liability)
    gstr_res = client.get(f"/api/analytics/{bid}/gstr1", headers=headers)
    assert gstr_res.status_code == 200
    gstr = gstr_res.json()
    assert gstr["counts"]["exports"] >= 6
    assert gstr["counts"]["credit_notes"] >= 2
    assert gstr["counts"]["hsn_rows"] >= 1
    assert gstr["net_liability"]["outward_taxable"] > 0
    assert gstr["net_liability"]["credit_note_taxable"] > 0
    assert gstr["net_liability"]["net_taxable"] == round(
        gstr["net_liability"]["outward_taxable"] - gstr["net_liability"]["credit_note_taxable"], 2
    )

    # 5. GSTR-1 CSV Exports across all 4 sections
    for section, expected_header in [
        ("hsn", "HSN/SAC,Description,UQC"),
        ("b2b", "GSTIN,GSTIN Valid,Receiver Name"),
        ("exports", "Invoice No,Date,Client,Country,Export Type"),
        ("credit_notes", "Credit Note No,Date,Original Invoice"),
    ]:
        csv_res = client.get(f"/api/analytics/{bid}/gstr1-export.csv?section={section}", headers=headers)
        assert csv_res.status_code == 200
        assert expected_header in csv_res.text


def test_phase_c_unified_spa_and_pwa_assets(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["unified_spa"] is True

    root = client.get("/")
    assert root.status_code == 200
    assert "InvoIQ" in root.text

    manifest = client.get("/manifest.json")
    assert manifest.status_code == 200
    m = manifest.json()
    assert m["display"] == "standalone"
    sizes = {ic["sizes"] for ic in m["icons"]}
    assert {"192x192", "512x512"}.issubset(sizes)

    sw = client.get("/sw.js")
    assert sw.status_code == 200
    assert "invoiq-shell" in sw.text
    assert sw.headers.get("service-worker-allowed") == "/"

    for icon_path in ("/icons/icon-192.png", "/icons/icon-512.png", "/apple-touch-icon.png"):
        ic = client.get(icon_path)
        assert ic.status_code == 200
        assert ic.content[:4] == b"\x89PNG"


def test_dashboard_bundle_pagination_gstin_checksum_and_recurring_toggle(client, auth_headers):
    from app.analytics.growth_and_gst import compute_gstin_check_digit, validate_gstin
    from app.business_configs import sanitize_csv_cell

    # 1. Real GSTIN mod-36 check-digit verification
    valid_prefix = "24AABCN8821K1Z"
    real_gstin = valid_prefix + compute_gstin_check_digit(valid_prefix)
    assert validate_gstin(real_gstin) is True
    bad_char = "0" if real_gstin[-1] != "0" else "1"
    assert validate_gstin(valid_prefix + bad_char) is False

    # 2. CSV formula injection sanitizer
    assert sanitize_csv_cell("=CMD|' /C calc'!A0").startswith("'")
    assert sanitize_csv_cell(-123.45) == -123.45

    # 3. Single-roundtrip dashboard bundle with honest ML metrics & payment-date collected basis
    bizs = client.get("/api/businesses", headers=auth_headers).json()
    bid = bizs[0]["id"]
    bundle = client.get(f"/api/analytics/{bid}/dashboard-bundle", headers=auth_headers)
    assert bundle.status_code == 200
    data = bundle.json()
    assert {"overview", "forecast", "anomalies"}.issubset(data.keys())
    fm = data["forecast"]["metrics"]
    assert fm["collected_basis"] == "payment_date"
    assert fm["confidence_tier"] in ("High", "Moderate", "Low (Volatile)")
    assert fm["anchor_month"] is not None

    # 4. Server-side pagination + X-Total-Count header
    paged = client.get(f"/api/businesses/{bid}/invoices?page=1&page_size=10", headers=auth_headers)
    assert paged.status_code == 200
    assert len(paged.json()) == 10
    assert int(paged.headers["x-total-count"]) >= 100

    # 5. Recurring schedule pause/resume toggle
    recs = client.get(f"/api/businesses/{bid}/recurring", headers=auth_headers).json()
    assert len(recs) >= 1
    rid = recs[0]["id"]
    orig_active = recs[0]["is_active"]
    toggled = client.put(f"/api/businesses/{bid}/recurring/{rid}", headers=auth_headers, json={"is_active": not orig_active})
    assert toggled.status_code == 200
    assert toggled.json()["is_active"] is (not orig_active)
    # Restore
    client.put(f"/api/businesses/{bid}/recurring/{rid}", headers=auth_headers, json={"is_active": orig_active})

    # 6. GSTR-1 reports 0 GSTIN warnings across valid seeded workspaces
    for b in bizs[:3]:
        g1 = client.get(f"/api/analytics/{b['id']}/gstr1", headers=auth_headers).json()
        assert g1["business_gstin_valid"] is True
        assert g1["counts"]["gstin_warnings"] == 0


def test_workspace_delete_empty_growth_fx_qr_and_security_headers(client, auth_headers):
    # 1. Security headers present on /api/health
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.headers.get("x-content-type-options") == "nosniff"
    assert health.headers.get("x-frame-options") == "SAMEORIGIN"
    assert "default-src 'self'" in health.headers.get("content-security-policy", "")

    # 2. Password length validation on /api/auth/register
    weak = client.post(
        "/api/auth/register",
        json={"name": "Short Pass User", "email": "shortpass@example.com", "password": "abc"},
    )
    assert weak.status_code == 400
    assert "8 characters" in weak.json()["detail"]

    # 3. Live FX rates endpoint returns INR base with USD > 0
    fx = client.get("/api/businesses/fx-rates?base=INR")
    assert fx.status_code == 200
    fx_data = fx.json()
    assert fx_data["base"] == "INR"
    assert fx_data["rates"]["INR"] == 1.0
    assert fx_data["rates"]["USD"] > 50.0
    assert fx_data["source"] in ("frankfurter_ecb", "fallback")

    # 4. Create brand-new empty workspace & verify Growth Hub shows no fake 58/100 score
    create_res = client.post(
        "/api/businesses",
        headers=auth_headers,
        json={
            "name": "Temp QA Empty Studio",
            "business_type": "freelancer_agency",
            "currency": "INR",
            "state_code": "24",
            "upi_id": "tempqa@okicici",
        },
    )
    assert create_res.status_code == 200
    temp_bid = create_res.json()["id"]

    gh_empty = client.get(f"/api/analytics/{temp_bid}/growth-hub", headers=auth_headers)
    assert gh_empty.status_code == 200
    gh_data = gh_empty.json()
    assert gh_data["has_data"] is False
    assert gh_data["health_scorecard"]["total_score"] is None
    assert gh_data["health_scorecard"]["grade"] == "Awaiting Data"
    assert gh_data["setup_status"]["invoices_count"] == 0

    # 5. Live UPI QR preview PNG renders cleanly for empty workspace
    qr = client.get(
        f"/api/businesses/{temp_bid}/upi-qr-preview?amount=1499.50&invoice_number=INV-PREVIEW",
        headers=auth_headers,
    )
    assert qr.status_code == 200
    assert qr.headers["content-type"] == "image/png"
    assert qr.content[:4] == b"\x89PNG"

    # 6. Populate workspace with client + catalog + invoice + credit note + payment, then cascade delete
    cl = client.post(
        f"/api/businesses/{temp_bid}/clients",
        headers=auth_headers,
        json={"name": "QA Buyer", "company_name": "QA Corp", "state_code": "24"},
    ).json()
    cat = client.post(
        f"/api/businesses/{temp_bid}/catalog",
        headers=auth_headers,
        json={"name": "QA Retainer", "hsn_sac_code": "998314", "unit_price": 1000.0, "unit_cost_cogs": 200.0, "default_tax_rate": 18.0},
    ).json()
    inv = client.post(
        f"/api/businesses/{temp_bid}/invoices",
        headers=auth_headers,
        json={
            "client_id": cl["id"],
            "doc_type": "invoice",
            "status": "sent",
            "items": [{
                "catalog_item_id": cat["id"],
                "item_name": cat["name"],
                "hsn_sac_code": cat["hsn_sac_code"],
                "quantity": 1,
                "unit_price": 1000.0,
                "tax_rate": 18.0,
            }],
        },
    ).json()
    cn = client.post(
        f"/api/businesses/{temp_bid}/invoices/{inv['id']}/credit-note",
        headers=auth_headers,
        json={
            "credit_reason": "QA adjustment",
            "restore_stock": False,
            "items": [{"item_name": cat["name"], "quantity": 1, "unit_price": 100.0, "tax_rate": 18.0}],
        },
    )
    assert cn.status_code == 200
    pay = client.post(
        f"/api/businesses/{temp_bid}/invoices/{inv['id']}/payments",
        headers=auth_headers,
        json={"amount": 500.0, "payment_method": "UPI", "reference_number": "QA-REF"},
    )
    assert pay.status_code == 200

    del_res = client.delete(f"/api/businesses/{temp_bid}", headers=auth_headers)
    assert del_res.status_code == 200
    assert del_res.json()["status"] == "deleted"

    # Confirm deleted workspace is gone from list
    remaining_ids = [b["id"] for b in client.get("/api/businesses", headers=auth_headers).json()]
    assert temp_bid not in remaining_ids


def test_security_idor_xml_pdf_integrity_and_reconciliation(client, auth_headers):
    from datetime import date, timedelta

    # 1. All Indian states/UTs populated
    states = client.get("/api/businesses/configs").json()["states"]
    assert len(states) >= 35
    for code in ("03", "06", "23", "24", "27", "32", "37"):
        assert code in states

    bizs = client.get("/api/businesses", headers=auth_headers).json()
    b1, b2 = bizs[0], bizs[1]
    b1_cat = client.get(f"/api/businesses/{b1['id']}/catalog", headers=auth_headers).json()[0]
    b2_cl = client.get(f"/api/businesses/{b2['id']}/clients", headers=auth_headers).json()[0]

    # 2. Cross-tenant / cross-workspace CatalogItem IDOR rejected cleanly with HTTP 400
    idor = client.post(
        f"/api/businesses/{b2['id']}/invoices",
        headers=auth_headers,
        json={
            "client_id": b2_cl["id"],
            "doc_type": "invoice",
            "status": "sent",
            "items": [{
                "catalog_item_id": b1_cat["id"],
                "item_name": "Stolen Ref",
                "quantity": 1,
                "unit_price": 100.0,
                "tax_rate": 18.0,
            }],
        },
    )
    assert idor.status_code == 400

    # 3. Strict validation: block credit_note via POST /invoices, block status='paid' without payment, block discount>100
    assert client.post(
        f"/api/businesses/{b2['id']}/invoices",
        headers=auth_headers,
        json={"client_id": b2_cl["id"], "doc_type": "credit_note", "items": [{"item_name": "x", "quantity": 1, "unit_price": 10}]},
    ).status_code == 422

    assert client.post(
        f"/api/businesses/{b2['id']}/invoices",
        headers=auth_headers,
        json={"client_id": b2_cl["id"], "doc_type": "invoice", "status": "paid", "items": [{"item_name": "x", "quantity": 1, "unit_price": 10}]},
    ).status_code == 400

    assert client.post(
        f"/api/businesses/{b2['id']}/invoices",
        headers=auth_headers,
        json={"client_id": b2_cl["id"], "doc_type": "invoice", "status": "sent", "items": [{"item_name": "x", "quantity": 1, "unit_price": 10, "discount_pct": 150}]},
    ).status_code == 422

    # 4. XML special chars in client/item name render cleanly in PDF + cart_discount_pct persists across edits
    temp_ws = client.post(
        "/api/businesses",
        headers=auth_headers,
        json={"name": "AT&T <QA> & Co", "business_type": "freelancer_agency", "state_code": "24"},
    ).json()
    tid = temp_ws["id"]
    try:
        cl = client.post(
            f"/api/businesses/{tid}/clients",
            headers=auth_headers,
            json={"name": "R&D <Dept>", "company_name": "AT&T & Sons", "state_code": "24"},
        ).json()
        inv = client.post(
            f"/api/businesses/{tid}/invoices",
            headers=auth_headers,
            json={
                "client_id": cl["id"],
                "doc_type": "invoice",
                "status": "sent",
                "issue_date": (date.today() - timedelta(days=40)).isoformat(),
                "due_date": (date.today() - timedelta(days=20)).isoformat(),
                "cart_discount_pct": 10.0,
                "metadata": {"tds_pct": 10},
                "items": [{"item_name": "Pack <v2> & Pro", "hsn_sac_code": "998314", "quantity": 1, "unit_price": 1000.0, "tax_rate": 18.0}],
            },
        ).json()
        assert inv["cart_discount_pct"] == 10.0
        # 1000 - 10% = 900 taxable; + 18% GST = 162 -> 1062; - 10% TDS on 900 = 90 -> 972.00
        assert inv["grand_total"] == 972.0

        # PDF with XML chars & TDS renders without 500 across all 3 themes
        for th in ("classic_corporate", "modern_minimal", "compact_pos"):
            pdf_r = client.get(f"/api/businesses/{tid}/invoices/{inv['id']}/pdf?theme={th}", headers=auth_headers)
            assert pdf_r.status_code == 200
            assert pdf_r.content[:4] == b"%PDF"

        # Editing items preserves cart_discount_pct=10 when omitted
        edited = client.put(
            f"/api/businesses/{tid}/invoices/{inv['id']}",
            headers=auth_headers,
            json={"items": [{"item_name": "Pack <v2> & Pro", "hsn_sac_code": "998314", "quantity": 2, "unit_price": 1000.0, "tax_rate": 18.0}]},
        ).json()
        assert edited["cart_discount_pct"] == 10.0
        assert edited["grand_total"] == 1944.0

        # Overpayment rejected cleanly
        over_p = client.post(
            f"/api/businesses/{tid}/invoices/{inv['id']}/payments",
            headers=auth_headers,
            json={"amount": 5000.0, "payment_method": "UPI"},
        )
        assert over_p.status_code == 400

        # Small partial payment on overdue invoice MUST keep avg_days_late > 0 (regression for partial-pay bug!)
        p = client.post(
            f"/api/businesses/{tid}/invoices/{inv['id']}/payments",
            headers=auth_headers,
            json={"amount": 100.0, "payment_method": "UPI", "payment_date": (date.today() - timedelta(days=25)).isoformat()},
        )
        assert p.status_code == 200
        cf = client.get(f"/api/analytics/{tid}/cashflow", headers=auth_headers).json()
        assert cf["client_reliability"][0]["avg_days_late"] >= 18.0

        # Void payment restores balance & status
        vp = client.delete(f"/api/businesses/{tid}/invoices/{inv['id']}/payments/{p.json()['id']}", headers=auth_headers)
        assert vp.status_code == 200
        assert vp.json()["amount_paid"] == 0.0

        # Workspace update preserves saved goals when switching business_type
        client.put(f"/api/analytics/{tid}/goals", headers=auth_headers, json={"monthly_revenue_target": 777000})
        client.put(f"/api/businesses/{tid}", headers=auth_headers, json={"business_type": "retail_ecommerce"})
        gh = client.get(f"/api/analytics/{tid}/growth-hub", headers=auth_headers).json()
        assert gh["goals"]["monthly_revenue_target"] == 777000.0

        # Audit log timestamps serialized as UTC ISO ending in Z
        logs = client.get(f"/api/businesses/{tid}/audit-logs?limit=5", headers=auth_headers).json()
        assert len(logs) >= 1 and logs[0]["timestamp"].endswith("Z")

        # GSTR-1 B2C CSV export works + Table 12 HSN reconciles cart discount with net_liability
        g1 = client.get(f"/api/analytics/{tid}/gstr1", headers=auth_headers).json()
        hsn_taxable = round(sum(r["taxable_value"] for r in g1["hsn_table_12"]), 2)
        assert hsn_taxable == g1["net_liability"]["net_taxable"]
        b2c_csv = client.get(f"/api/analytics/{tid}/gstr1-export.csv?section=b2c", headers=auth_headers)
        assert b2c_csv.status_code == 200
        assert "Place of Supply,Supply Type" in b2c_csv.text
    finally:
        client.delete(f"/api/businesses/{tid}", headers=auth_headers)



