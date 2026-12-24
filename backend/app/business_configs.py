"""Config-Driven Multi-Business Archetype Engine for InvoIQ."""
import re
from typing import Any, Dict

INDIAN_STATES: Dict[str, str] = {
    "01": "Jammu & Kashmir",
    "02": "Himachal Pradesh",
    "03": "Punjab",
    "04": "Chandigarh",
    "05": "Uttarakhand",
    "06": "Haryana",
    "07": "Delhi",
    "08": "Rajasthan",
    "09": "Uttar Pradesh",
    "10": "Bihar",
    "11": "Sikkim",
    "12": "Arunachal Pradesh",
    "13": "Nagaland",
    "14": "Manipur",
    "15": "Mizoram",
    "16": "Tripura",
    "17": "Meghalaya",
    "18": "Assam",
    "19": "West Bengal",
    "20": "Jharkhand",
    "21": "Odisha",
    "22": "Chhattisgarh",
    "23": "Madhya Pradesh",
    "24": "Gujarat",
    "26": "Dadra & Nagar Haveli and Daman & Diu",
    "27": "Maharashtra",
    "29": "Karnataka",
    "30": "Goa",
    "31": "Lakshadweep",
    "32": "Kerala",
    "33": "Tamil Nadu",
    "34": "Puducherry",
    "35": "Andaman & Nicobar Islands",
    "36": "Telangana",
    "37": "Andhra Pradesh",
    "38": "Ladakh",
    "96": "Foreign Country / Export",
}

SUPPORTED_CURRENCIES: Dict[str, Dict[str, Any]] = {
    "INR": {"symbol": "₹", "pdf_symbol": "Rs. ", "name": "Indian Rupee", "default_rate": 1.0},
    "USD": {"symbol": "$", "pdf_symbol": "USD ", "name": "US Dollar", "default_rate": 84.5},
    "EUR": {"symbol": "€", "pdf_symbol": "EUR ", "name": "Euro", "default_rate": 91.0},
    "GBP": {"symbol": "£", "pdf_symbol": "GBP ", "name": "British Pound", "default_rate": 107.0},
    "AED": {"symbol": "AED ", "pdf_symbol": "AED ", "name": "UAE Dirham", "default_rate": 23.0},
    "SGD": {"symbol": "S$", "pdf_symbol": "SGD ", "name": "Singapore Dollar", "default_rate": 63.0},
    "AUD": {"symbol": "A$", "pdf_symbol": "AUD ", "name": "Australian Dollar", "default_rate": 55.0},
    "CAD": {"symbol": "C$", "pdf_symbol": "CAD ", "name": "Canadian Dollar", "default_rate": 60.0},
}

SUPPLY_TYPES: Dict[str, str] = {
    "domestic": "Domestic GST (Auto CGST+SGST / IGST)",
    "export_lut": "Export of Services/Goods under LUT (0% GST)",
    "export_igst": "Export with Payment of IGST",
    "exempt": "Non-GST / Tax-Exempt (0% Tax)",
}

UPI_VPA_REGEX = re.compile(r"^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$")


def validate_upi_id(upi_id: str) -> bool:
    """Validate NPCI UPI Virtual Payment Address format (e.g. merchant@okhdfcbank)."""
    if not upi_id or not upi_id.strip():
        return False
    return bool(UPI_VPA_REGEX.match(upi_id.strip()))


def sanitize_csv_cell(value: Any) -> Any:
    """Prevent CSV formula injection in spreadsheet apps without altering numeric values."""
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r", "\n"):
        return "'" + value
    return value


def format_money(amount: float, currency: str = "INR") -> str:
    """Format currency cleanly using Indian lakh/crore grouping for INR."""
    curr = (currency or "INR").upper()
    neg = amount < 0
    val = abs(round(float(amount or 0.0)))
    if curr == "INR":
        s = str(int(val))
        if len(s) > 3:
            last3 = s[-3:]
            rest = s[:-3]
            groups = []
            while len(rest) > 2:
                groups.append(rest[-2:])
                rest = rest[:-2]
            if rest:
                groups.append(rest)
            formatted = ",".join(reversed(groups)) + "," + last3
        else:
            formatted = s
        return f"{'-' if neg else ''}₹{formatted}"
    sym = SUPPORTED_CURRENCIES.get(curr, {}).get("symbol", f"{curr} ")
    return f"{'-' if neg else ''}{sym}{int(val):,}"


def is_deduction_charge(key: str, cfg: Dict[str, Any] | None = None) -> bool:
    """Determine if an extra charge key represents a deduction using explicit config first."""
    if cfg:
        for spec in cfg.get("extra_charge_fields", []):
            if spec.get("key") == key:
                return bool(spec.get("is_deduction", False))
    k = (key or "").lower()
    return "deduction" in k or k in ("retainer_deduction", "advance_deduction", "less_advance")


BUSINESS_CONFIGS: Dict[str, Dict[str, Any]] = {
    "retail_ecommerce": {
        "key": "retail_ecommerce",
        "label": "Retail & E-Commerce",
        "tagline": "SKU inventory tracking, HSN billing, cart discounts & thermal/A4 receipts",
        "icon": "ShoppingBag",
        "default_theme": "classic_corporate",
        "supported_themes": ["classic_corporate", "compact_pos", "modern_minimal"],
        "default_unit_label": "pcs",
        "default_tax_rate": 18.0,
        "default_payment_terms": 7,
        "auto_deduct_stock": True,
        "enable_gst_split": True,
        "enable_tds": False,
        "tax_code_label": "HSN Code",
        "header_fields": [
            {"key": "order_channel", "label": "Sales Channel", "type": "select", "options": ["In-Store POS", "Online Store", "Marketplace", "WhatsApp Order"]},
            {"key": "warehouse_loc", "label": "Warehouse / Counter", "type": "text", "placeholder": "Main Counter - Gandhinagar"},
        ],
        "extra_charge_fields": [
            {"key": "shipping", "label": "Shipping Charges", "default": 0.0},
            {"key": "packaging", "label": "Packaging & Handling", "default": 0.0},
        ],
        "line_item_columns": ["sku", "item_name", "hsn_sac_code", "quantity", "unit_price", "discount_pct", "tax_rate", "line_total"],
        "item_types": ["product"],
        "industry_kpis": ["low_stock_risk_count", "avg_basket_size", "discount_erosion_pct"],
        "default_terms": "Goods once sold can be exchanged within 7 days with original invoice and undamaged packaging.",
    },
    "freelancer_agency": {
        "key": "freelancer_agency",
        "label": "Freelancer / Consultant / Agency",
        "tagline": "Project milestones, hourly/fixed billing, SAC codes, 0% LUT exports & TDS support",
        "icon": "Briefcase",
        "default_theme": "modern_minimal",
        "supported_themes": ["modern_minimal", "classic_corporate"],
        "default_unit_label": "hrs",
        "default_tax_rate": 18.0,
        "default_payment_terms": 15,
        "auto_deduct_stock": False,
        "enable_gst_split": True,
        "enable_tds": True,
        "tax_code_label": "SAC Code",
        "header_fields": [
            {"key": "project_name", "label": "Project Name", "type": "text", "placeholder": "Brand Redesign & Web Portal"},
            {"key": "milestone_name", "label": "Milestone / Sprint", "type": "text", "placeholder": "Phase 2 Delivery"},
            {"key": "tds_pct", "label": "TDS / Withholding (%)", "type": "number", "placeholder": "10"},
        ],
        "extra_charge_fields": [
            {"key": "retainer_deduction", "label": "Advance / Retainer Deduction (-)", "default": 0.0, "is_deduction": True},
        ],
        "line_item_columns": ["item_name", "hsn_sac_code", "quantity", "unit_label", "unit_price", "discount_pct", "tax_rate", "line_total"],
        "item_types": ["service"],
        "industry_kpis": ["billable_realization_pct", "avg_project_value", "client_retention_rate"],
        "default_terms": "Payment due within 15 days of invoice date. Please include invoice number in NEFT/SWIFT/UPI transfer remarks.",
    },
    "b2b_wholesale": {
        "key": "b2b_wholesale",
        "label": "B2B Wholesale / Manufacturing",
        "tagline": "PO & dispatch challan refs, Net-30/60 terms, CGST/SGST vs IGST split & freight",
        "icon": "Factory",
        "default_theme": "classic_corporate",
        "supported_themes": ["classic_corporate", "modern_minimal"],
        "default_unit_label": "units",
        "default_tax_rate": 18.0,
        "default_payment_terms": 30,
        "auto_deduct_stock": True,
        "enable_gst_split": True,
        "enable_tds": False,
        "tax_code_label": "HSN Code",
        "header_fields": [
            {"key": "po_number", "label": "Purchase Order (PO) No.", "type": "text", "placeholder": "PO-2026-4418"},
            {"key": "delivery_challan", "label": "Delivery Challan / Dispatch Ref", "type": "text", "placeholder": "DC-GJ-8821"},
            {"key": "transporter", "label": "Transporter / LR No.", "type": "text", "placeholder": "VRL Logistics / LR-9932"},
        ],
        "extra_charge_fields": [
            {"key": "freight", "label": "Freight & Forwarding", "default": 0.0},
            {"key": "insurance", "label": "Transit Insurance", "default": 0.0},
        ],
        "line_item_columns": ["sku", "item_name", "hsn_sac_code", "quantity", "unit_label", "unit_price", "discount_pct", "tax_rate", "line_total"],
        "item_types": ["product"],
        "industry_kpis": ["dso_days", "interstate_revenue_pct", "credit_utilization_pct"],
        "default_terms": "Net 30 days credit. Interest @ 18% p.a. will be charged on overdue invoices. Subject to Gandhinagar jurisdiction.",
    },
    "service_repair": {
        "key": "service_repair",
        "label": "Service & Repair / Trades",
        "tagline": "Parts vs. Labor breakdown, job card ID, technician tracking & warranty block",
        "icon": "Wrench",
        "default_theme": "classic_corporate",
        "supported_themes": ["classic_corporate", "compact_pos", "modern_minimal"],
        "default_unit_label": "hrs",
        "default_tax_rate": 18.0,
        "default_payment_terms": 7,
        "auto_deduct_stock": True,
        "enable_gst_split": True,
        "enable_tds": False,
        "tax_code_label": "HSN / SAC",
        "header_fields": [
            {"key": "job_card_id", "label": "Job Card ID", "type": "text", "placeholder": "JC-2026-0712"},
            {"key": "technician_name", "label": "Assigned Technician", "type": "text", "placeholder": "Rakesh Patel"},
            {"key": "site_address", "label": "Service Site Address", "type": "text", "placeholder": "Sector 21, Gandhinagar"},
            {"key": "warranty_clause", "label": "Warranty Coverage", "type": "text", "placeholder": "90-day service warranty on replaced parts"},
        ],
        "extra_charge_fields": [
            {"key": "callout_fee", "label": "Site Visit / Callout Fee", "default": 0.0},
        ],
        "line_item_columns": ["item_name", "item_category", "hsn_sac_code", "quantity", "unit_label", "unit_price", "tax_rate", "line_total"],
        "item_types": ["part", "labor"],
        "industry_kpis": ["parts_vs_labor_ratio", "avg_job_ticket", "repeat_service_rate"],
        "default_terms": "90-day warranty covers workmanship and OEM parts supplied. Excludes physical or voltage damage.",
    },
    "saas_subscription": {
        "key": "saas_subscription",
        "label": "SaaS / Recurring Subscription",
        "tagline": "Billing period dates, plan tiers, seat counts, global USD/EUR exports & MRR/ARR",
        "icon": "Cloud",
        "default_theme": "modern_minimal",
        "supported_themes": ["modern_minimal", "classic_corporate"],
        "default_unit_label": "seats",
        "default_tax_rate": 18.0,
        "default_payment_terms": 14,
        "auto_deduct_stock": False,
        "enable_gst_split": True,
        "enable_tds": False,
        "tax_code_label": "SAC Code",
        "header_fields": [
            {"key": "billing_period_start", "label": "Billing Period Start", "type": "date"},
            {"key": "billing_period_end", "label": "Billing Period End", "type": "date"},
            {"key": "plan_tier", "label": "Subscription Tier", "type": "select", "options": ["Starter", "Growth", "Business", "Enterprise"]},
            {"key": "seat_count", "label": "Active Seats", "type": "number", "placeholder": "25"},
        ],
        "extra_charge_fields": [
            {"key": "onboarding_fee", "label": "Onboarding / Setup Fee", "default": 0.0},
        ],
        "line_item_columns": ["item_name", "hsn_sac_code", "quantity", "unit_label", "unit_price", "discount_pct", "tax_rate", "line_total"],
        "item_types": ["plan", "service"],
        "industry_kpis": ["mrr", "arr", "net_revenue_retention"],
        "default_terms": "Subscription renews automatically unless cancelled 7 days prior to the next billing cycle.",
    },
}


def get_business_config(business_type: str) -> Dict[str, Any]:
    return BUSINESS_CONFIGS.get(business_type, BUSINESS_CONFIGS["retail_ecommerce"])
