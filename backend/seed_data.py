"""Deterministic 18-Month Seed Data Generator for InvoIQ.

Populates 3 distinct pre-configured business workspaces under demo@invoiq.in:
  1. NovaTech Retail Electronics (retail_ecommerce)
  2. PixelCraft Digital Studio (freelancer_agency)
  3. Apex Industrial Supplies (b2b_wholesale)

Uses exact calendar-month stepping (including current MTD month), realistic seasonal
patterns with controlled invoice variance so ML forecasting is genuinely learnable,
valid mod-36 GSTIN check digits, New RFM clients, and converted quote metadata.
"""
import calendar
import json
import math
import os
import random
import sys
from datetime import date, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.analytics.growth_and_gst import compute_gstin_check_digit
from app.auth import hash_password
from app.business_configs import get_business_config
from app.database import Base, SessionLocal, engine
from app.models import (
    AuditLog,
    BusinessProfile,
    CatalogItem,
    Client,
    Invoice,
    InvoiceItem,
    Payment,
    RecurringSchedule,
    User,
)


def _add_months(d: date, months: int) -> date:
    total_m = (d.year * 12 + (d.month - 1)) + months
    yr = total_m // 12
    mo = total_m % 12 + 1
    return date(yr, mo, 1)


def _make_valid_gstin(first14: str) -> str:
    clean = "".join(ch if ch.isalnum() else "A" for ch in first14.upper())[:14]
    return clean + compute_gstin_check_digit(clean)


def seed_database(force_reset: bool = False):
    if force_reset:
        Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        existing_demo = db.query(User).filter(User.email == "demo@invoiq.in").first()
        if existing_demo and not force_reset:
            if db.query(Invoice).count() >= 300:
                print("Database already seeded. Skipping.")
                return
            else:
                db.delete(existing_demo)
                db.commit()

        rng = random.Random(20260420)
        today = date.today()
        current_month_start = today.replace(day=1)
        # 17 full completed months + current MTD month = 18 exact calendar months ending today
        start_anchor = _add_months(current_month_start, -17)

        demo_user = User(
            name="Bhalodia Dev & Bachani Nisarg",
            email="demo@invoiq.in",
            password_hash=hash_password("invoiq2026"),
            role="owner",
        )
        db.add(demo_user)
        db.flush()

        workspaces_spec = [
            {
                "name": "NovaTech Retail Electronics",
                "upi_id": "novatech.retail@okhdfcbank",
                "lut_arn": "",
                "bank_details": "HDFC Bank • A/C: 50200041928310 • IFSC: HDFC0001245 • Branch: Infocity Gandhinagar",
                "business_type": "retail_ecommerce",
                "currency": "INR",
                "state_code": "24",
                "gstin": _make_valid_gstin("24AABCN8821K1Z"),
                "address": "Plot 14, Infocity Commercial Complex, Gandhinagar, Gujarat 382007",
                "theme_color": "#1E3A8A",
                "terms_days": 7,
                "base_per_month": 10,
                "clients": [
                    ("Aarav Mehta", "Mehta Tech Mart", "aarav@mehtatech.in", "24", 150000, "champion"),
                    ("Priya Shah", "Sargasan Digital Hub", "priya@sargasandigital.in", "24", 120000, "champion"),
                    ("Rohan Desai", "Desai Gadget Zone", "rohan@desaigadgets.in", "24", 100000, "loyal"),
                    ("Sneha Patel", "Patel Electronics Studio", "sneha@patelelec.in", "24", 90000, "loyal"),
                    ("Karan Joshi", "Joshi Smart Living", "karan@joshismart.in", "27", 110000, "at_risk"),
                    ("Neha Kulkarni", "Kulkarni Retail Works", "neha@kulkarniretail.in", "27", 80000, "at_risk"),
                    ("Vikram Solanki", "Solanki Mobile & More", "vikram@solankimobile.in", "24", 75000, "loyal"),
                    ("Ananya Trivedi", "Trivedi Home Systems", "ananya@trivedihome.in", "08", 85000, "hibernating"),
                    ("Siddharth Nair", "Nair Audio Visuals", "siddharth@nairav.in", "29", 95000, "potential"),
                    ("Meera Bhatt", "Bhatt Computing Point", "meera@bhattcomp.in", "24", 60000, "new"),
                    ("Devansh Parmar", "Parmar Cyber Plaza", "devansh@parmarcyber.in", "24", 70000, "loyal"),
                    ("Ishita Vyas", "Vyas Smart Appliances", "ishita@vyasappliances.in", "24", 65000, "new"),
                ],
                "catalog": [
                    ("NT-LAP-01", "8471", "NovaBook Pro 14 Laptop", "Laptops", "product", 44990, 34500, 18.0, 14, 5),
                    ("NT-MON-02", "8528", "UltraView 27\" 4K IPS Monitor", "Displays", "product", 28500, 20800, 18.0, 4, 6),
                    ("NT-AUD-03", "8518", "SonicWave ANC Headphones", "Audio", "product", 12990, 8200, 18.0, 26, 8),
                    ("NT-KEY-04", "8471", "MechPro RGB Wireless Keyboard", "Peripherals", "product", 8490, 5100, 18.0, 3, 10),
                    ("NT-SSD-05", "8471", "HyperNVMe 1TB Gen4 SSD", "Storage", "product", 9200, 6800, 18.0, 22, 8),
                    ("NT-ROU-06", "8517", "MeshLink Wi-Fi 6E Router", "Networking", "product", 14500, 10100, 18.0, 11, 5),
                    ("NT-PWR-07", "8504", "VoltCore 100W GaN Charger", "Accessories", "product", 6290, 5400, 18.0, 2, 12),
                    ("NT-CAM-08", "8525", "StreamPro 4K Webcam", "Peripherals", "product", 8800, 5600, 18.0, 18, 6),
                    ("NT-TAB-09", "8471", "NovaPad 11 Stylus Tablet", "Tablets", "product", 32990, 25900, 18.0, 9, 5),
                    ("NT-SPK-10", "8518", "BassCube Bluetooth Speaker", "Audio", "product", 7490, 6650, 18.0, 15, 6),
                ],
            },
            {
                "name": "PixelCraft Digital Studio",
                "upi_id": "pixelcraft.studio@okicici",
                "lut_arn": "AD240426008192X",
                "bank_details": "ICICI Bank • A/C: 002405019283 • IFSC: ICIC0000024 • SWIFT: ICICINBBCTS",
                "business_type": "freelancer_agency",
                "currency": "INR",
                "state_code": "24",
                "gstin": _make_valid_gstin("24AAFCP4910M1Z"),
                "address": "Suite 502, GIFT City Tower B, Gandhinagar, Gujarat 382355",
                "theme_color": "#0F766E",
                "terms_days": 15,
                "base_per_month": 8,
                "clients": [
                    ("Arjun Kapoor", "FinEdge Technologies Pvt Ltd", "arjun@finedge.in", "27", 500000, "whale"),
                    ("Riya Sengupta", "CloudScale Systems", "riya@cloudscale.io", "29", 350000, "champion"),
                    ("Nikhil Bansal", "UrbanCart Commerce", "nikhil@urbancart.in", "07", 300000, "loyal"),
                    ("Tanvi Deshmukh", "MediBridge HealthTech", "tanvi@medibridge.in", "27", 250000, "at_risk"),
                    ("Harshvardhan Rao", "GreenGrid Energy", "harsh@greengrid.in", "36", 220000, "loyal"),
                    ("Pooja Malhotra", "EduSpark Learning", "pooja@eduspark.in", "24", 180000, "champion"),
                    ("Yashwant Verma", "Verma Logistics Corp", "yash@vermalogistics.in", "08", 200000, "at_risk"),
                    ("Divya Menon", "Kochi Artisan Roasters", "divya@kochiartisan.in", "33", 120000, "hibernating"),
                    ("Pranav Chawla", "Velox SaaS Labs", "pranav@veloxlabs.in", "24", 240000, "potential"),
                    ("Kavya Iyer", "Iyer Wealth Advisors", "kavya@iyerwealth.in", "29", 160000, "new"),
                ],
                "catalog": [
                    ("PC-UIX-01", "998314", "UI/UX Product Design Sprint", "Design", "service", 45000, 14000, 18.0, 0, 0),
                    ("PC-WEB-02", "998314", "Full-Stack React + FastAPI Dev", "Engineering", "service", 3200, 1050, 18.0, 0, 0),
                    ("PC-BRD-03", "998361", "Brand Identity & Design System", "Branding", "service", 58000, 18500, 18.0, 0, 0),
                    ("PC-SEO-04", "998365", "Technical SEO & Growth Retainer", "Growth", "service", 28000, 9200, 18.0, 0, 0),
                    ("PC-MOB-05", "998314", "Mobile App Prototype & Audit", "Engineering", "service", 38000, 13000, 18.0, 0, 0),
                    ("PC-CLD-06", "998315", "Cloud DevOps & CI/CD Setup", "Infrastructure", "service", 32000, 11500, 18.0, 0, 0),
                    ("PC-COP-07", "998361", "Conversion Copywriting Pack", "Content", "service", 18000, 15200, 18.0, 0, 0),
                ],
            },
            {
                "name": "Apex Industrial Supplies",
                "upi_id": "apex.industrial@oksbi",
                "lut_arn": "AD240426009410P",
                "bank_details": "SBI Commercial • A/C: 39182044192 • IFSC: SBIN0004122 • SWIFT: SBININBB388",
                "business_type": "b2b_wholesale",
                "currency": "INR",
                "state_code": "24",
                "gstin": _make_valid_gstin("24AABCA7732R1Z"),
                "address": "GIDC Electronics Estate, Sector 25, Gandhinagar, Gujarat 382024",
                "theme_color": "#334155",
                "terms_days": 30,
                "base_per_month": 10,
                "clients": [
                    ("Rajesh Agrawal", "Bharat Heavy Fabricators", "rajesh@bharatfab.in", "24", 1200000, "champion"),
                    ("Suresh Nambiar", "Western Auto Components", "suresh@westernauto.in", "27", 950000, "champion"),
                    ("Manoj Tiwari", "Jaipur Precision Works", "manoj@jaipurprecision.in", "08", 750000, "loyal"),
                    ("Deepak Choudhary", "Deccan Steel & Alloys", "deepak@deccansteel.in", "29", 800000, "at_risk"),
                    ("Alok Banerjee", "Eastern Packaging Corp", "alok@easternpack.in", "19", 600000, "loyal"),
                    ("Vikas Sharma", "Gujarat Polymer Industries", "vikas@gujpolymer.in", "24", 850000, "champion"),
                    ("Sanjay Rathore", "Rathore Engineering Ltd", "sanjay@rathoreeng.in", "24", 550000, "at_risk"),
                    ("Nitin Gokhale", "Pune Automation Systems", "nitin@puneauto.in", "27", 700000, "loyal"),
                    ("Harishankar Pillai", "Chennai Marine Spares", "hari@chennaimarine.in", "33", 500000, "hibernating"),
                    ("Gaurav Modi", "Modi Electrical Panels", "gaurav@modipanels.in", "24", 450000, "potential"),
                    ("Rameshwar Reddy", "Hyderabad CNC Tooling", "ramesh@hydcnc.in", "36", 620000, "new"),
                ],
                "catalog": [
                    ("AX-MTR-01", "8501", "3-Phase Induction Motor 5HP", "Motors", "product", 18500, 13400, 18.0, 42, 10),
                    ("AX-VLV-02", "8481", "SS316 Pneumatic Control Valve", "Hydraulics", "product", 12400, 8800, 18.0, 65, 15),
                    ("AX-BRG-03", "8482", "SKF Heavy-Duty Taper Bearing", "Bearings", "product", 7850, 5600, 18.0, 8, 25),
                    ("AX-PLC-04", "8537", "Industrial PLC Relay Module", "Automation", "product", 14200, 10200, 18.0, 29, 8),
                    ("AX-CBL-05", "8544", "Armored 4-Core Copper Cable (100m)", "Electrical", "product", 12600, 11100, 18.0, 19, 10),
                    ("AX-PMP-06", "8413", "High-Pressure Coolant Pump", "Hydraulics", "product", 22400, 16100, 18.0, 16, 6),
                    ("AX-SEN-07", "9031", "Inductive Proximity Sensor Pack", "Automation", "product", 9600, 6550, 18.0, 54, 15),
                    ("AX-FST-08", "7318", "High-Tensile M12 Fastener Box", "Hardware", "product", 6950, 6100, 18.0, 110, 30),
                ],
            },
        ]

        for ws in workspaces_spec:
            cfg = get_business_config(ws["business_type"])
            biz = BusinessProfile(
                user_id=demo_user.id,
                name=ws["name"],
                business_type=ws["business_type"],
                currency=ws["currency"],
                tax_regime="GST",
                state_code=ws["state_code"],
                gstin_or_tax_id=ws["gstin"],
                address=ws["address"],
                theme_color=ws["theme_color"],
                default_payment_terms=ws["terms_days"],
                upi_id=ws.get("upi_id", ""),
                upi_qr_lock_amount=True,
                lut_arn=ws.get("lut_arn", ""),
                bank_details=ws.get("bank_details", ""),
                config_json=json.dumps(cfg),
            )
            db.add(biz)
            db.flush()

            client_objs = []
            client_profiles = {}
            for c_idx, (cname, comp, email, st_code, climit, archetype) in enumerate(ws["clients"]):
                raw_prefix = f"{st_code}AAB{comp[:2].upper()}{1000 + c_idx * 137 + biz.id * 11:04d}K1Z"
                raw_prefix = "".join(ch for ch in raw_prefix if ch.isalnum())[:13] + "Z"
                c = Client(
                    business_id=biz.id,
                    name=cname,
                    company_name=comp,
                    email=email,
                    phone=f"+91 98{rng.randint(10000000, 99999999)}",
                    state_code=st_code,
                    tax_id=_make_valid_gstin(raw_prefix),
                    billing_address=f"Commercial Park, State Code {st_code}, India",
                    credit_limit=climit,
                )
                db.add(c)
                db.flush()
                client_objs.append(c)
                client_profiles[c.id] = archetype

            cat_objs = []
            for sku, hsn, name, cat, itype, price, cost, tax, stock, reorder in ws["catalog"]:
                ci = CatalogItem(
                    business_id=biz.id,
                    sku_or_code=sku,
                    hsn_sac_code=hsn,
                    name=name,
                    description=f"Standard {name} ({cat})",
                    category=cat,
                    item_type=itype,
                    unit_price=price,
                    unit_cost_cogs=cost,
                    default_tax_rate=tax,
                    stock_qty=stock,
                    reorder_level=reorder,
                    is_active=True,
                )
                db.add(ci)
                db.flush()
                cat_objs.append(ci)

            initials = "".join(w[0].upper() for w in biz.name.split()[:2])
            inv_counter = 1
            total_months = 18
            base_per_month = ws["base_per_month"]
            new_client_orders = {c.id: 0 for c in client_objs if client_profiles[c.id] == "new"}
            converted_quote_slots = 0

            for m_idx in range(total_months):
                m_start = _add_months(start_anchor, m_idx)
                days_in_m = calendar.monthrange(m_start.year, m_start.month)[1]
                is_current_month = m_start == current_month_start
                max_day = max(1, today.day - 1) if is_current_month else days_in_m

                # Realistic growth + festive Oct/Nov seasonality + gentle single spike in month 13
                season = 1.0 + 0.16 * math.sin(2 * math.pi * (m_start.month - 2) / 12.0)
                if m_start.month in (10, 11):
                    season += 0.20
                growth = 1.0 + 0.025 * m_idx
                anomaly_factor = 1.28 if m_idx == 13 else 1.0

                full_m_count = max(6, int(round(base_per_month * season * (0.94 + 0.018 * m_idx))))
                m_count = max(3, int(round(full_m_count * (today.day / days_in_m)))) if is_current_month else full_m_count

                for inv_pos in range(m_count):
                    day_offset = rng.randint(0, max(0, max_day - 1))
                    issue_dt = m_start + timedelta(days=day_offset)
                    due_dt = issue_dt + timedelta(days=ws["terms_days"])

                    eligible = []
                    weights = []
                    for c in client_objs:
                        arch = client_profiles[c.id]
                        if arch == "hibernating" and m_idx >= 10:
                            continue
                        if arch == "at_risk" and m_idx >= 14:
                            continue
                        if arch == "new":
                            if m_idx < 16 or new_client_orders[c.id] >= 2:
                                continue
                            w = 2.0
                        else:
                            w = 3.8 if arch == "whale" else (2.5 if arch == "champion" else (1.5 if arch == "loyal" else 1.0))
                        eligible.append(c)
                        weights.append(w)

                    client = rng.choices(eligible, weights=weights, k=1)[0]
                    if client_profiles[client.id] == "new":
                        new_client_orders[client.id] += 1

                    # Deterministic balanced item count reduces pure coin-flip variance
                    chosen_items = [cat_objs[(inv_pos * 2 + m_idx) % len(cat_objs)], cat_objs[(inv_pos * 2 + m_idx + 3) % len(cat_objs)]]

                    subtotal = 0.0
                    disc_total = 0.0
                    tax_total = 0.0
                    item_rows_data = []

                    # Genuine discount spike anomaly in month 10
                    disc_spike = 11.0 if m_idx == 10 else 0.0

                    for ci in chosen_items:
                        if ws["business_type"] == "freelancer_agency":
                            qty = rng.choice([8, 10, 12]) if ci.unit_price < 5000 else 1
                            unit_lbl = "hrs" if ci.unit_price < 5000 else "milestone"
                        elif ws["business_type"] == "b2b_wholesale":
                            qty = max(3, int(round(6 * growth * (0.9 + 0.2 * rng.random()))))
                            unit_lbl = "units"
                        else:
                            qty = max(1, int(round(2 * (0.85 + 0.3 * rng.random()))))
                            unit_lbl = "pcs"

                        price_eff = round(ci.unit_price * (0.98 + 0.04 * rng.random()) * anomaly_factor, 2)
                        disc_pct = round(min(22.0, rng.choice([0, 2.5, 5.0, 5.0, 7.5]) + disc_spike), 1)
                        gross = qty * price_eff
                        disc_amt = gross * (disc_pct / 100.0)
                        taxable = gross - disc_amt
                        tax_amt = taxable * (ci.default_tax_rate / 100.0)
                        line_total = round(taxable + tax_amt, 2)

                        subtotal += gross
                        disc_total += disc_amt
                        tax_total += tax_amt
                        item_rows_data.append((ci, qty, unit_lbl, price_eff, disc_pct, line_total))

                    is_intra = biz.state_code == client.state_code
                    cgst = round(tax_total / 2.0, 2) if is_intra else 0.0
                    sgst = round(tax_total / 2.0, 2) if is_intra else 0.0
                    igst = 0.0 if is_intra else round(tax_total, 2)

                    extra_charges = {}
                    extra_sum = 0.0
                    if ws["business_type"] == "retail_ecommerce":
                        ship = rng.choice([0, 150, 250])
                        if ship:
                            extra_charges["shipping"] = ship
                            extra_sum += ship
                    elif ws["business_type"] == "b2b_wholesale":
                        freight = rng.choice([950, 1500, 2100])
                        extra_charges["freight"] = freight
                        extra_sum += freight

                    grand_total = round(subtotal - disc_total + tax_total + extra_sum, 2)

                    age_days = (today - issue_dt).days
                    arch = client_profiles[client.id]
                    pay_prob = 0.96 if age_days > 60 else (0.78 if age_days > 25 else 0.45)
                    if arch in ("at_risk", "hibernating"):
                        pay_prob -= 0.12

                    roll = rng.random()
                    if roll < pay_prob:
                        status_val = "paid"
                        amount_paid = grand_total
                        delay = rng.randint(-3, 4) if arch in ("champion", "whale") else rng.randint(1, 20)
                        pay_dt = min(today, max(issue_dt, due_dt + timedelta(days=delay)))
                    elif roll < pay_prob + 0.14:
                        status_val = "overdue" if due_dt < today else "partial"
                        amount_paid = round(grand_total * rng.uniform(0.35, 0.7), 2)
                        pay_dt = min(today, issue_dt + timedelta(days=rng.randint(2, 14)))
                    else:
                        status_val = "overdue" if due_dt < today else "sent"
                        amount_paid = 0.0
                        pay_dt = None

                    meta = {}
                    if ws["business_type"] == "retail_ecommerce":
                        meta = {"order_channel": rng.choice(["In-Store POS", "Online Store", "Marketplace"]), "warehouse_loc": "Gandhinagar Main"}
                    elif ws["business_type"] == "freelancer_agency":
                        meta = {"project_name": f"{client.company_name.split()[0]} Digital Initiative", "milestone_name": f"Sprint {rng.randint(1, 6)}"}
                    elif ws["business_type"] == "b2b_wholesale":
                        meta = {"po_number": f"PO-{issue_dt.year}-{rng.randint(1000, 9999)}", "delivery_challan": f"DC-GJ-{rng.randint(1000, 9999)}"}

                    # Seed realistic quote-to-cash conversion history
                    if m_idx >= 14 and converted_quote_slots < 3 and inv_pos == 0:
                        q_dt = issue_dt - timedelta(days=rng.randint(3, 12))
                        meta["converted_from_quote_date"] = q_dt.isoformat()
                        meta["converted_on"] = issue_dt.isoformat()
                        converted_quote_slots += 1

                    inv = Invoice(
                        business_id=biz.id,
                        client_id=client.id,
                        invoice_number=f"INV-{initials}-{issue_dt.year}-{inv_counter:04d}",
                        doc_type="invoice",
                        status=status_val,
                        issue_date=issue_dt,
                        due_date=due_dt,
                        subtotal=round(subtotal, 2),
                        discount_total=round(disc_total, 2),
                        tax_total=round(tax_total, 2),
                        cgst_total=cgst,
                        sgst_total=sgst,
                        igst_total=igst,
                        extra_charges_json=json.dumps(extra_charges),
                        grand_total=grand_total,
                        amount_paid=amount_paid,
                        currency=biz.currency,
                        notes="Thank you for partnering with us.",
                        terms=cfg.get("default_terms", ""),
                        metadata_json=json.dumps(meta),
                    )
                    db.add(inv)
                    db.flush()
                    inv_counter += 1

                    for ci, qty, unit_lbl, price_eff, disc_pct, line_total in item_rows_data:
                        db.add(InvoiceItem(
                            invoice_id=inv.id,
                            catalog_item_id=ci.id,
                            item_name=ci.name,
                            description=ci.description,
                            hsn_sac_code=ci.hsn_sac_code,
                            item_category=ci.category,
                            quantity=qty,
                            unit_label=unit_lbl,
                            unit_price=price_eff,
                            unit_cost_snapshot=ci.unit_cost_cogs,
                            discount_pct=disc_pct,
                            tax_rate=ci.default_tax_rate,
                            line_total=line_total,
                            custom_fields_json="{}",
                        ))

                    if amount_paid > 0 and pay_dt:
                        db.add(Payment(
                            invoice_id=inv.id,
                            business_id=biz.id,
                            amount=amount_paid,
                            payment_date=pay_dt,
                            payment_method=rng.choice(["UPI", "NEFT/RTGS", "Bank Transfer", "Corporate Card"]),
                            reference_number=f"UTR{rng.randint(100000000, 999999999)}",
                            notes="Settled via banking channel",
                        ))

            # Open Quotations & Recurring Schedules
            for q_idx in range(2):
                c = client_objs[q_idx]
                ci = cat_objs[q_idx]
                q_sub = ci.unit_price * 2
                q_tax = round(q_sub * ci.default_tax_rate / 100.0, 2)
                is_intra = biz.state_code == c.state_code
                q_inv = Invoice(
                    business_id=biz.id,
                    client_id=c.id,
                    invoice_number=f"QT-{initials}-{today.year}-{q_idx+1:04d}",
                    doc_type="quote",
                    status="draft",
                    issue_date=today - timedelta(days=q_idx + 1),
                    due_date=today + timedelta(days=14),
                    subtotal=q_sub,
                    discount_total=0.0,
                    tax_total=q_tax,
                    cgst_total=round(q_tax / 2, 2) if is_intra else 0.0,
                    sgst_total=round(q_tax / 2, 2) if is_intra else 0.0,
                    igst_total=0.0 if is_intra else q_tax,
                    extra_charges_json="{}",
                    grand_total=round(q_sub + q_tax, 2),
                    amount_paid=0.0,
                    currency=biz.currency,
                    notes="Valid for 14 days. Convert to Tax Invoice in 1 click.",
                    terms=cfg.get("default_terms", ""),
                    metadata_json="{}",
                )
                db.add(q_inv)
                db.flush()
                db.add(InvoiceItem(
                    invoice_id=q_inv.id,
                    catalog_item_id=ci.id,
                    item_name=ci.name,
                    hsn_sac_code=ci.hsn_sac_code,
                    item_category=ci.category,
                    quantity=2,
                    unit_label=cfg.get("default_unit_label", "pcs"),
                    unit_price=ci.unit_price,
                    unit_cost_snapshot=ci.unit_cost_cogs,
                    discount_pct=0.0,
                    tax_rate=ci.default_tax_rate,
                    line_total=round(q_sub + q_tax, 2),
                    custom_fields_json="{}",
                ))

            for r_idx in range(2):
                db.add(RecurringSchedule(
                    business_id=biz.id,
                    client_id=client_objs[r_idx].id,
                    frequency="monthly" if r_idx == 0 else "quarterly",
                    next_run_date=today if r_idx == 0 else today + timedelta(days=25),
                    template_json=json.dumps({
                        "item_name": f"{cat_objs[0].name} — Recurring Plan",
                        "hsn_sac_code": cat_objs[0].hsn_sac_code,
                        "amount": round(cat_objs[0].unit_price, 2),
                        "tax_rate": 18.0,
                        "plan_tier": "Business",
                    }),
                    is_active=True,
                ))

            # Seed 2 Foreign Export Clients & 0% GST LUT Export Invoices for PixelCraft
            if ws["business_type"] == "freelancer_agency":
                foreign_specs = [
                    ("Elena Vance", "Northstar Labs Inc.", "elena@northstarlabs.io", "+1-415-555-0192", "United States", "96", "USD", "US-EIN-88-4120931", "548 Market St, San Francisco, CA 94104, USA", 84.50, 2400.0),
                    ("Oliver Brooks", "Brightline SaaS Ltd.", "oliver@brightlinesaas.co.uk", "+44-20-7946-0821", "United Kingdom", "96", "GBP", "GB-VAT-394812041", "22 Bishopsgate, London EC2N 4BQ, UK", 107.0, 1850.0),
                ]
                for f_idx, (fn, fc, fe, fp, fcountry, fsc, fcurr, ftax, faddr, fx, base_amt) in enumerate(foreign_specs):
                    f_client = Client(
                        business_id=biz.id,
                        name=fn,
                        company_name=fc,
                        email=fe,
                        phone=fp,
                        country=fcountry,
                        state_code=fsc,
                        default_currency=fcurr,
                        tax_id=ftax,
                        billing_address=faddr,
                        credit_limit=15000.0,
                    )
                    db.add(f_client)
                    db.flush()
                    for m_back in (1, 3, 5):
                        ex_issue = today - timedelta(days=m_back * 28 + f_idx * 4)
                        ex_due = ex_issue + timedelta(days=15)
                        ex_inv_num = f"INV-{initials}-{ex_issue.year}-{inv_counter:04d}"
                        inv_counter += 1
                        ex_status = "paid" if m_back > 1 else ("overdue" if ex_due < today else "sent")
                        ex_paid = base_amt if ex_status == "paid" else 0.0
                        ex_inv = Invoice(
                            business_id=biz.id,
                            client_id=f_client.id,
                            invoice_number=ex_inv_num,
                            doc_type="invoice",
                            status=ex_status,
                            supply_type="export_lut",
                            issue_date=ex_issue,
                            due_date=ex_due,
                            subtotal=base_amt,
                            discount_total=0.0,
                            tax_total=0.0,
                            cgst_total=0.0,
                            sgst_total=0.0,
                            igst_total=0.0,
                            extra_charges_json="{}",
                            grand_total=base_amt,
                            amount_paid=ex_paid,
                            currency=fcurr,
                            exchange_rate=fx,
                            notes="Export of Software & Design Services under LUT (0% GST). Wire via SWIFT.",
                            terms="Payment due within 15 days via International Wire / SWIFT.",
                            metadata_json=json.dumps({"project_name": "Global Product Engineering Sprint", "milestone_name": f"Sprint {6 - m_back}"}),
                        )
                        db.add(ex_inv)
                        db.flush()
                        db.add(InvoiceItem(
                            invoice_id=ex_inv.id,
                            catalog_item_id=cat_objs[1].id,
                            item_name="Full-Stack Product Engineering & UI/UX Retainer",
                            hsn_sac_code="998314",
                            item_category="Engineering",
                            quantity=1,
                            unit_label="sprint",
                            unit_price=base_amt,
                            unit_cost_snapshot=round(base_amt * 0.34, 2),
                            discount_pct=0.0,
                            tax_rate=0.0,
                            line_total=base_amt,
                            custom_fields_json="{}",
                        ))
                        if ex_status == "paid":
                            db.add(Payment(
                                invoice_id=ex_inv.id,
                                business_id=biz.id,
                                amount=base_amt,
                                payment_date=ex_issue + timedelta(days=9),
                                payment_method="SWIFT Wire",
                                reference_number=f"SWFT{rng.randint(100000,999999)}",
                                notes="International export remittance received",
                            ))

            # Seed 2 realistic Credit Notes linked to recent paid Tax Invoices
            recent_invs = (
                db.query(Invoice)
                .filter(Invoice.business_id == biz.id, Invoice.doc_type == "invoice", Invoice.status == "paid")
                .order_by(Invoice.issue_date.desc())
                .limit(2)
                .all()
            )
            for cn_idx, p_inv in enumerate(recent_invs):
                p_items = db.query(InvoiceItem).filter(InvoiceItem.invoice_id == p_inv.id).all()
                if not p_items:
                    continue
                first_it = p_items[0]
                cn_qty = max(1.0, round(first_it.quantity * 0.25, 0))
                cn_sub = round(cn_qty * first_it.unit_price, 2)
                cn_tax = round(cn_sub * (first_it.tax_rate / 100.0), 2)
                is_intra_cn = (p_inv.cgst_total > 0 or p_inv.sgst_total > 0)
                cn_total = round(cn_sub + cn_tax, 2)
                if cn_total >= p_inv.grand_total:
                    continue
                cn_inv = Invoice(
                    business_id=biz.id,
                    client_id=p_inv.client_id,
                    invoice_number=f"CN-{initials}-{today.year}-{cn_idx+1:04d}",
                    doc_type="credit_note",
                    status="credited",
                    supply_type=p_inv.supply_type or "domestic",
                    issue_date=min(today, p_inv.issue_date + timedelta(days=4)),
                    due_date=min(today, p_inv.issue_date + timedelta(days=4)),
                    subtotal=cn_sub,
                    discount_total=0.0,
                    tax_total=cn_tax,
                    cgst_total=round(cn_tax / 2.0, 2) if is_intra_cn else 0.0,
                    sgst_total=round(cn_tax / 2.0, 2) if is_intra_cn else 0.0,
                    igst_total=0.0 if is_intra_cn else cn_tax,
                    extra_charges_json="{}",
                    grand_total=cn_total,
                    amount_paid=0.0,
                    currency=p_inv.currency,
                    exchange_rate=p_inv.exchange_rate or 1.0,
                    parent_invoice_id=p_inv.id,
                    credit_reason="Partial Goods Return" if cn_idx == 0 else "Post-Sale Price Adjustment",
                    notes=f"Credit Note issued against {p_inv.invoice_number}.",
                    terms="",
                    metadata_json=json.dumps({"parent_invoice_number": p_inv.invoice_number}),
                )
                db.add(cn_inv)
                db.flush()
                db.add(InvoiceItem(
                    invoice_id=cn_inv.id,
                    catalog_item_id=first_it.catalog_item_id,
                    item_name=first_it.item_name,
                    hsn_sac_code=first_it.hsn_sac_code,
                    item_category=first_it.item_category,
                    quantity=cn_qty,
                    unit_label=first_it.unit_label,
                    unit_price=first_it.unit_price,
                    unit_cost_snapshot=first_it.unit_cost_snapshot,
                    discount_pct=0.0,
                    tax_rate=first_it.tax_rate,
                    line_total=cn_total,
                    custom_fields_json="{}",
                ))

            db.add(AuditLog(
                business_id=biz.id,
                user_id=demo_user.id,
                action="SEED_WORKSPACE",
                entity_type="business_profile",
                entity_id=biz.id,
                details_json=json.dumps({"invoices_seeded": inv_counter - 1}),
            ))

        db.commit()
        print("Successfully seeded 3 InvoIQ workspaces with 18 exact calendar months of rich data!")
    finally:
        db.close()


if __name__ == "__main__":
    seed_database(force_reset="--reset" in sys.argv)
