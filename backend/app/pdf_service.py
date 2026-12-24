"""PDF & Real UPI Payment QR Code Generator for InvoIQ (3 Switchable Themes + Credit Notes + Export LUT)."""
import io
import json
import math
from typing import Optional
from urllib.parse import quote
from xml.sax.saxutils import escape as xml_escape
import qrcode
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    Image as RLImage,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from .business_configs import INDIAN_STATES, SUPPORTED_CURRENCIES, get_business_config, is_deduction_charge, validate_upi_id
from .models import BusinessProfile, Client, Invoice


def _esc(value: object) -> str:
    """Safely escape user-supplied strings for ReportLab XML Paragraph markup."""
    if value is None:
        return ""
    return xml_escape(str(value))


def _esc_br(value: object) -> str:
    return _esc(value).replace("\n", "<br/>")


def _hex_to_color(hex_str: str, fallback: str = "#1E3A8A"):
    try:
        h = (hex_str or fallback).lstrip("#")
        if len(h) != 6:
            h = fallback.lstrip("#")
        return colors.Color(int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)
    except Exception:
        return colors.HexColor(fallback)


def can_render_upi_qr(business: BusinessProfile, invoice: Invoice) -> bool:
    """Only render a UPI QR when a real validated VPA is configured, currency is INR, and doc is not a Credit Note."""
    if invoice.doc_type == "credit_note":
        return False
    if (invoice.currency or business.currency or "INR").upper() != "INR":
        return False
    return validate_upi_id(business.upi_id or "")


def generate_payment_qr_bytes(business: BusinessProfile, invoice: Invoice, credited_amount: float = 0.0) -> Optional[bytes]:
    """Generate a scannable NPCI UPI QR code PNG as bytes, or None if not applicable/configured."""
    if not can_render_upi_qr(business, invoice):
        return None
    balance = max(0.0, round(invoice.grand_total - invoice.amount_paid - credited_amount, 2))
    upi_handle = (business.upi_id or "").strip()
    payee_name = quote(business.name[:40])
    txn_note = quote(f"Inv-{invoice.invoice_number}")
    upi_uri = f"upi://pay?pa={upi_handle}&pn={payee_name}&cu=INR&tn={txn_note}"
    if getattr(business, "upi_qr_lock_amount", True) and math.isfinite(balance) and balance > 0:
        upi_uri += f"&am={balance:.2f}"

    qr = qrcode.QRCode(version=1, box_size=6, border=2)
    qr.add_data(upi_uri)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0F172A", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _fmt_currency(amount: float, currency: str = "INR") -> str:
    curr = (currency or "INR").upper()
    sym = SUPPORTED_CURRENCIES.get(curr, {}).get("pdf_symbol", f"{curr} ")
    return f"{sym}{amount:,.2f}"


def generate_invoice_pdf(
    invoice: Invoice,
    business: BusinessProfile,
    client: Client,
    theme: Optional[str] = None,
    credited_amount: float = 0.0,
    parent_invoice_number: Optional[str] = None,
) -> bytes:
    """Render an invoice or credit note PDF in one of 3 themes: classic_corporate, modern_minimal, compact_pos."""
    cfg = get_business_config(business.business_type)
    chosen_theme = theme or cfg.get("default_theme", "classic_corporate")
    currency = (invoice.currency or business.currency or "INR").upper()
    is_credit_note = invoice.doc_type == "credit_note"
    supply_type = getattr(invoice, "supply_type", "domestic") or "domestic"
    is_export_lut = supply_type == "export_lut"
    is_exempt = supply_type == "exempt"

    primary = colors.HexColor("#BE123C") if is_credit_note else _hex_to_color(business.theme_color, "#1E3A8A")
    slate_dark = colors.HexColor("#0F172A")
    slate_muted = colors.HexColor("#475569")
    border_light = colors.HexColor("#CBD5E1")
    tint_bg = colors.HexColor("#F8FAFC")

    buf = io.BytesIO()

    if chosen_theme == "compact_pos":
        page_size = (80 * mm, 240 * mm)
        margins = dict(leftMargin=5 * mm, rightMargin=5 * mm, topMargin=6 * mm, bottomMargin=6 * mm)
    else:
        page_size = A4
        margins = dict(leftMargin=16 * mm, rightMargin=16 * mm, topMargin=15 * mm, bottomMargin=15 * mm)

    doc = SimpleDocTemplate(buf, pagesize=page_size, **margins, title=f"{invoice.invoice_number}")
    styles = getSampleStyleSheet()
    story = []

    qr_bytes = generate_payment_qr_bytes(business, invoice, credited_amount=credited_amount)
    qr_img_size = 24 * mm if chosen_theme == "compact_pos" else 28 * mm
    qr_flowable = RLImage(io.BytesIO(qr_bytes), width=qr_img_size, height=qr_img_size) if qr_bytes else None

    try:
        meta = json.loads(invoice.metadata_json or "{}")
    except Exception:
        meta = {}
    try:
        extra_charges = json.loads(invoice.extra_charges_json or "{}")
    except Exception:
        extra_charges = {}

    if is_credit_note:
        doc_title = "CREDIT NOTE"
    elif is_export_lut:
        doc_title = "EXPORT INVOICE (LUT)"
    else:
        doc_title = {
            "invoice": "TAX INVOICE",
            "quote": "QUOTATION / ESTIMATE",
            "proforma": "PROFORMA INVOICE",
        }.get(invoice.doc_type, "TAX INVOICE")

    tds_pct_raw = meta.get("tds_pct", 0)
    try:
        tds_pct = max(0.0, min(100.0, float(tds_pct_raw or 0.0)))
    except (TypeError, ValueError):
        tds_pct = 0.0
    taxable_after_disc = max(0.0, float(invoice.subtotal or 0.0) - float(invoice.discount_total or 0.0))
    tds_amt = round(taxable_after_disc * (tds_pct / 100.0), 2) if (tds_pct > 0 and not is_credit_note) else 0.0

    if chosen_theme == "compact_pos":
        s_center_b = ParagraphStyle("pos_cb", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=10, alignment=1, leading=13)
        s_center = ParagraphStyle("pos_c", parent=styles["Normal"], fontName="Helvetica", fontSize=7.5, alignment=1, leading=10, textColor=slate_muted)
        s_small = ParagraphStyle("pos_s", parent=styles["Normal"], fontName="Helvetica", fontSize=7.5, leading=10)
        s_small_b = ParagraphStyle("pos_sb", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=10)

        story.append(Paragraph(_esc(business.name.upper()), s_center_b))
        if business.address:
            story.append(Paragraph(_esc_br(business.address), s_center))
        if business.gstin_or_tax_id:
            story.append(Paragraph(f"GSTIN: {_esc(business.gstin_or_tax_id)}", s_center))
        story.append(Spacer(1, 3 * mm))
        story.append(Paragraph(f"<b>{_esc(doc_title)}</b>  #{_esc(invoice.invoice_number)}", s_center))
        story.append(Paragraph(f"Date: {_esc(invoice.issue_date)} | Due: {_esc(invoice.due_date)}", s_center))
        story.append(Paragraph(f"Customer: {_esc(client.company_name or client.name)}", s_center))
        if is_credit_note and parent_invoice_number:
            story.append(Paragraph(f"Against: {_esc(parent_invoice_number)}", s_center))
        if is_export_lut:
            lut_line = "Export under LUT (0% GST)"
            if getattr(business, "lut_arn", ""):
                lut_line += f" | ARN: {_esc(business.lut_arn)}"
            story.append(Paragraph(lut_line, s_center))
        story.append(Spacer(1, 3 * mm))

        rows = [[Paragraph("<b>Item</b>", s_small_b), Paragraph("<b>Qty</b>", s_small_b), Paragraph("<b>Amt</b>", s_small_b)]]
        for it in invoice.items:
            rows.append([
                Paragraph(_esc((it.item_name or "")[:26]), s_small),
                Paragraph(f"{it.quantity:g}", s_small),
                Paragraph(f"{it.line_total:,.2f}", s_small),
            ])
        t = Table(rows, colWidths=[38 * mm, 12 * mm, 20 * mm])
        t.setStyle(TableStyle([
            ("LINEABOVE", (0, 0), (-1, 0), 0.7, slate_dark),
            ("LINEBELOW", (0, 0), (-1, 0), 0.7, slate_dark),
            ("LINEBELOW", (0, -1), (-1, -1), 0.7, slate_dark),
            ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
            ("TOPPADDING", (0, 0), (-1, -1), 2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]))
        story.append(t)
        story.append(Spacer(1, 2.5 * mm))
        story.append(Paragraph(f"Subtotal: {_fmt_currency(invoice.subtotal, currency)}", s_small))
        if invoice.discount_total > 0:
            story.append(Paragraph(f"Discount: -{_fmt_currency(invoice.discount_total, currency)}", s_small))
        if is_export_lut:
            story.append(Paragraph(f"GST (LUT 0%): {_fmt_currency(0.0, currency)}", s_small))
        elif is_exempt:
            story.append(Paragraph(f"Tax (Exempt): {_fmt_currency(0.0, currency)}", s_small))
        elif invoice.cgst_total > 0 or invoice.sgst_total > 0:
            story.append(Paragraph(f"CGST: {_fmt_currency(invoice.cgst_total, currency)}", s_small))
            story.append(Paragraph(f"SGST: {_fmt_currency(invoice.sgst_total, currency)}", s_small))
        elif invoice.igst_total > 0:
            story.append(Paragraph(f"IGST: {_fmt_currency(invoice.igst_total, currency)}", s_small))
        else:
            story.append(Paragraph(f"Tax: {_fmt_currency(invoice.tax_total, currency)}", s_small))
        for k, v in extra_charges.items():
            if v:
                lbl = _esc(k.replace("_", " ").title())
                val_f = abs(float(v)) if is_deduction_charge(k, cfg) else float(v)
                prefix = "-" if is_deduction_charge(k, cfg) else ""
                story.append(Paragraph(f"{lbl}: {prefix}{_fmt_currency(val_f, currency)}", s_small))
        if tds_amt > 0:
            story.append(Paragraph(f"TDS ({tds_pct:g}%): -{_fmt_currency(tds_amt, currency)}", s_small))
        story.append(Paragraph(f"<b>TOTAL: {_fmt_currency(invoice.grand_total, currency)}</b>", s_small_b))
        if not is_credit_note:
            bal = max(0.0, invoice.grand_total - invoice.amount_paid - credited_amount)
            cr_note = f" | Cr: -{_fmt_currency(credited_amount, currency)}" if credited_amount > 0 else ""
            story.append(Paragraph(f"Paid: {_fmt_currency(invoice.amount_paid, currency)}{cr_note} | Bal: {_fmt_currency(bal, currency)}", s_small))
        story.append(Spacer(1, 3 * mm))
        if qr_flowable:
            qr_tbl = Table([[qr_flowable]], colWidths=[70 * mm])
            qr_tbl.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER")]))
            story.append(qr_tbl)
            story.append(Paragraph(f"Scan UPI QR ({_esc(business.upi_id)})", s_center))
        if invoice.notes:
            story.append(Paragraph(f"Notes: {_esc_br(invoice.notes)}", s_center))
        if invoice.terms:
            story.append(Paragraph(_esc_br(invoice.terms), s_center))
        story.append(Paragraph("Thank you for your business!", s_center))
        doc.build(story)
        return buf.getvalue()

    # Classic Corporate or Modern Minimal (A4)
    is_minimal = chosen_theme == "modern_minimal"
    h_sub = ParagraphStyle("h_sub", parent=styles["Normal"], fontName="Helvetica", fontSize=9, textColor=slate_muted if is_minimal else colors.HexColor("#E2E8F0"), leading=13)
    s_label = ParagraphStyle("s_label", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8.5, textColor=slate_muted, leading=11)
    s_body = ParagraphStyle("s_body", parent=styles["Normal"], fontName="Helvetica", fontSize=9, textColor=slate_dark, leading=13)
    s_body_b = ParagraphStyle("s_body_b", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=9, textColor=slate_dark, leading=13)
    s_right = ParagraphStyle("s_right", parent=styles["Normal"], fontName="Helvetica", fontSize=9, alignment=2, textColor=slate_dark, leading=13)
    s_right_b = ParagraphStyle("s_right_b", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=10, alignment=2, textColor=primary, leading=14)
    s_th = ParagraphStyle("s_th", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8.5, textColor=colors.white if not is_minimal else slate_dark, leading=11)

    biz_info = f"<b>{_esc(business.name)}</b><br/>{_esc_br(business.address or '')}<br/>State: {_esc(INDIAN_STATES.get(business.state_code, business.state_code))} ({_esc(business.state_code)})"
    if business.gstin_or_tax_id:
        biz_info += f"<br/>GSTIN/Tax ID: {_esc(business.gstin_or_tax_id)}"
    if is_export_lut and getattr(business, "lut_arn", ""):
        biz_info += f"<br/>LUT ARN: {_esc(business.lut_arn)}"

    inv_meta_right = (
        f"<b>{_esc(doc_title)}</b><br/>"
        f"No: <b>{_esc(invoice.invoice_number)}</b><br/>"
        f"Issue Date: {_esc(invoice.issue_date)}<br/>"
    )
    if not is_credit_note:
        inv_meta_right += f"Due Date: {_esc(invoice.due_date)}<br/>"
    inv_meta_right += f"Status: {_esc(invoice.status.upper())}"

    header_tbl = Table(
        [[Paragraph(biz_info, h_sub if not is_minimal else s_body), Paragraph(inv_meta_right, ParagraphStyle("hr", parent=h_sub if not is_minimal else s_body, alignment=2))]],
        colWidths=[112 * mm, 66 * mm],
    )
    if is_minimal:
        header_tbl.setStyle(TableStyle([
            ("LINEBELOW", (0, 0), (-1, 0), 1.5, primary),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 8),
            ("VALIGN", (0, 0), (-1, 0), "TOP"),
        ]))
    else:
        header_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), primary),
            ("LEFTPADDING", (0, 0), (-1, 0), 10),
            ("RIGHTPADDING", (0, 0), (-1, 0), 10),
            ("TOPPADDING", (0, 0), (-1, 0), 10),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 10),
            ("VALIGN", (0, 0), (-1, 0), "TOP"),
        ]))
    story.append(header_tbl)
    story.append(Spacer(1, 5 * mm))

    # LUT Export Declaration Banner if Export under LUT
    if is_export_lut:
        lut_text = "<b>SUPPLY MEANT FOR EXPORT OF SERVICES / GOODS UNDER BOND OR LETTER OF UNDERTAKING (LUT) WITHOUT PAYMENT OF INTEGRATED TAX (0% GST).</b>"
        if getattr(business, "lut_arn", ""):
            lut_text += f" &nbsp; | &nbsp; <b>LUT ARN:</b> {_esc(business.lut_arn)}"
        lut_tbl = Table([[Paragraph(lut_text, ParagraphStyle("lut", parent=s_body, fontSize=8, textColor=colors.HexColor("#1E3A8A")))]], colWidths=[178 * mm])
        lut_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#EFF6FF")),
            ("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor("#93C5FD")),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(lut_tbl)
        story.append(Spacer(1, 4 * mm))

    # Bill To + Document / Supply Metadata
    bill_to = f"<b>{_esc(client.company_name or client.name)}</b>"
    if client.company_name and client.name:
        bill_to += f"<br/>Attn: {_esc(client.name)}"
    if client.billing_address:
        bill_to += f"<br/>{_esc_br(client.billing_address)}"
    client_country = getattr(client, "country", "India") or "India"
    if client.state_code == "96" or client_country.lower() != "india":
        bill_to += f"<br/>Country: {_esc(client_country)} (Export / State Code 96)"
    else:
        bill_to += f"<br/>State: {_esc(INDIAN_STATES.get(client.state_code, client.state_code))} ({_esc(client.state_code)})"
    if client.tax_id:
        bill_to += f"<br/>Tax ID/GSTIN: {_esc(client.tax_id)}"

    meta_lines = []
    if is_credit_note:
        if parent_invoice_number:
            meta_lines.append(f"<b>Against Invoice:</b> {_esc(parent_invoice_number)}")
        if getattr(invoice, "credit_reason", ""):
            meta_lines.append(f"<b>Credit Reason:</b> {_esc(invoice.credit_reason)}")

    for hf in cfg.get("header_fields", []):
        val = meta.get(hf["key"])
        if val not in (None, "", 0):
            meta_lines.append(f"<b>{_esc(hf['label'])}:</b> {_esc(val)}")

    if is_export_lut:
        supply_label = "Export under LUT (0% Zero-Rated)"
    elif supply_type == "export_igst":
        supply_label = "Export with IGST"
    elif is_exempt:
        supply_label = "Non-GST / Tax Exempt (0%)"
    else:
        supply_label = "Intra-State (CGST + SGST)" if business.state_code == client.state_code else "Inter-State (IGST)"
    meta_lines.append(f"<b>Tax Supply:</b> {supply_label}")

    if currency != (business.currency or "INR").upper():
        ex_rate = float(getattr(invoice, "exchange_rate", 1.0) or 1.0)
        meta_lines.append(f"<b>Currency:</b> {currency} (1 {currency} = {_fmt_currency(ex_rate, business.currency)})")

    info_tbl = Table(
        [[Paragraph("BILL TO", s_label), Paragraph("DOCUMENT DETAILS", s_label)],
         [Paragraph(bill_to, s_body), Paragraph("<br/>".join(meta_lines), s_body)]],
        colWidths=[96 * mm, 82 * mm],
    )
    info_tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(info_tbl)
    story.append(Spacer(1, 5 * mm))

    # Line Items Table
    tax_col_lbl = cfg.get("tax_code_label", "HSN/SAC")
    item_rows = [[
        Paragraph("#", s_th),
        Paragraph("Description", s_th),
        Paragraph(tax_col_lbl, s_th),
        Paragraph("Qty", s_th),
        Paragraph("Rate", s_th),
        Paragraph("Disc%", s_th),
        Paragraph("Tax%", s_th),
        Paragraph("Amount", s_th),
    ]]
    for idx, it in enumerate(invoice.items, start=1):
        desc_text = f"<b>{_esc(it.item_name)}</b>"
        if it.description:
            desc_text += f"<br/><font size='7.5' color='#475569'>{_esc(it.description[:120])}</font>"
        eff_tax = 0 if (is_export_lut or is_exempt) else it.tax_rate
        item_rows.append([
            Paragraph(str(idx), s_body),
            Paragraph(desc_text, s_body),
            Paragraph(_esc(it.hsn_sac_code or "-"), s_body),
            Paragraph(f"{it.quantity:g} {_esc(it.unit_label)}", s_right),
            Paragraph(f"{it.unit_price:,.2f}", s_right),
            Paragraph(f"{it.discount_pct:g}%", s_right),
            Paragraph(f"{eff_tax:g}%", s_right),
            Paragraph(f"{it.line_total:,.2f}", s_right),
        ])

    items_tbl = Table(item_rows, colWidths=[8 * mm, 64 * mm, 18 * mm, 18 * mm, 22 * mm, 13 * mm, 13 * mm, 22 * mm], repeatRows=1)
    tbl_style = [
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, border_light),
    ]
    if is_minimal:
        tbl_style.extend([
            ("BACKGROUND", (0, 0), (-1, 0), tint_bg),
            ("LINEBELOW", (0, 0), (-1, 0), 1.2, primary),
        ])
    else:
        tbl_style.extend([
            ("BACKGROUND", (0, 0), (-1, 0), primary),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, tint_bg]),
        ])
    items_tbl.setStyle(TableStyle(tbl_style))
    story.append(items_tbl)
    story.append(Spacer(1, 6 * mm))

    # Totals + Payment Block (UPI QR or Bank/SWIFT Instructions)
    tot_rows = [
        [Paragraph("Subtotal", s_body), Paragraph(_fmt_currency(invoice.subtotal, currency), s_right)],
    ]
    if invoice.discount_total > 0:
        tot_rows.append([Paragraph("Total Discount", s_body), Paragraph(f"-{_fmt_currency(invoice.discount_total, currency)}", s_right)])
    if is_export_lut:
        tot_rows.append([Paragraph("GST (Export LUT 0%)", s_body), Paragraph(_fmt_currency(0.0, currency), s_right)])
    elif is_exempt:
        tot_rows.append([Paragraph("Tax (Exempt 0%)", s_body), Paragraph(_fmt_currency(0.0, currency), s_right)])
    elif invoice.cgst_total > 0 or invoice.sgst_total > 0:
        tot_rows.append([Paragraph("CGST", s_body), Paragraph(_fmt_currency(invoice.cgst_total, currency), s_right)])
        tot_rows.append([Paragraph("SGST", s_body), Paragraph(_fmt_currency(invoice.sgst_total, currency), s_right)])
    elif invoice.igst_total > 0:
        tot_rows.append([Paragraph("IGST", s_body), Paragraph(_fmt_currency(invoice.igst_total, currency), s_right)])
    else:
        tot_rows.append([Paragraph("Tax", s_body), Paragraph(_fmt_currency(invoice.tax_total, currency), s_right)])

    for k, v in extra_charges.items():
        if v:
            lbl = _esc(k.replace("_", " ").title())
            if is_deduction_charge(k, cfg):
                tot_rows.append([Paragraph(lbl, s_body), Paragraph(f"-{_fmt_currency(abs(float(v)), currency)}", s_right)])
            else:
                tot_rows.append([Paragraph(lbl, s_body), Paragraph(_fmt_currency(float(v), currency), s_right)])

    if tds_amt > 0:
        tot_rows.append([Paragraph(f"TDS Withholding ({tds_pct:g}%)", s_body), Paragraph(f"-{_fmt_currency(tds_amt, currency)}", s_right)])

    grand_label = "<b>Total Credit Amount</b>" if is_credit_note else "<b>Grand Total</b>"
    tot_rows.append([Paragraph(grand_label, s_body_b), Paragraph(_fmt_currency(invoice.grand_total, currency), s_right_b)])

    highlight_row_idx = -1
    if not is_credit_note:
        tot_rows.append([Paragraph("Amount Paid", s_body), Paragraph(_fmt_currency(invoice.amount_paid, currency), s_right)])
        if credited_amount > 0:
            tot_rows.append([Paragraph("Credit Notes Applied", s_body), Paragraph(f"-{_fmt_currency(credited_amount, currency)}", s_right)])
            highlight_row_idx = -4
        else:
            highlight_row_idx = -3
        balance = max(0.0, invoice.grand_total - invoice.amount_paid - credited_amount)
        tot_rows.append([Paragraph("<b>Balance Due</b>", s_body_b), Paragraph(f"<b>{_fmt_currency(balance, currency)}</b>", s_right)])
    else:
        balance = 0.0

    tot_tbl = Table(tot_rows, colWidths=[42 * mm, 36 * mm])
    tot_tbl.setStyle(TableStyle([
        ("LINEABOVE", (0, highlight_row_idx), (-1, highlight_row_idx), 1.0, primary),
        ("BACKGROUND", (0, highlight_row_idx), (-1, highlight_row_idx), tint_bg),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
    ]))

    # Left side: Real UPI QR (only if configured & INR) OR Bank/SWIFT wire block
    bank_text = (getattr(business, "bank_details", "") or "").strip()
    if qr_flowable:
        amt_note = f"Prefilled: {_fmt_currency(balance, currency)}" if getattr(business, "upi_qr_lock_amount", True) else "Enter amount in UPI app"
        qr_desc = (
            f"<b>Scan to Pay via UPI</b><br/>"
            f"<font size='8' color='#475569'>UPI ID: <b>{_esc(business.upi_id)}</b><br/>"
            f"{amt_note}</font>"
        )
        if bank_text:
            qr_desc += f"<br/><font size='7.5' color='#64748B'>Bank: {_esc(bank_text[:95])}</font>"
        left_block = Table([[qr_flowable, Paragraph(qr_desc, s_body)]], colWidths=[32 * mm, 64 * mm])
        left_block.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("BOX", (0, 0), (-1, -1), 0.5, border_light),
            ("BACKGROUND", (0, 0), (-1, -1), tint_bg),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]))
    elif is_credit_note:
        cn_msg = (
            f"<b>Credit Note Adjustment</b><br/>"
            f"<font size='8' color='#475569'>This credit note reduces the receivable balance of "
            f"{_esc(parent_invoice_number or 'the referenced invoice')} and adjusts GST liability accordingly.</font>"
        )
        left_block = Table([[Paragraph(cn_msg, s_body)]], colWidths=[96 * mm])
        left_block.setStyle(TableStyle([
            ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#FDA4AF")),
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FFF1F2")),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ]))
    elif bank_text:
        wire_title = "International Wire / SWIFT & Bank Details" if currency != "INR" else "Bank Transfer (NEFT / IMPS) Details"
        wire_msg = f"<b>{wire_title}</b><br/><font size='8' color='#475569'>{_esc_br(bank_text)}</font>"
        left_block = Table([[Paragraph(wire_msg, s_body)]], colWidths=[96 * mm])
        left_block.setStyle(TableStyle([
            ("BOX", (0, 0), (-1, -1), 0.5, border_light),
            ("BACKGROUND", (0, 0), (-1, -1), tint_bg),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ]))
    else:
        left_block = Paragraph("", s_body)

    bottom_tbl = Table([[left_block, tot_tbl]], colWidths=[100 * mm, 78 * mm])
    bottom_tbl.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story.append(bottom_tbl)
    story.append(Spacer(1, 6 * mm))

    if invoice.notes:
        story.append(Paragraph("<b>Notes</b>", s_label))
        story.append(Paragraph(_esc_br(invoice.notes), s_body))
        story.append(Spacer(1, 3 * mm))
    if invoice.terms:
        story.append(Paragraph("<b>Terms &amp; Conditions</b>", s_label))
        story.append(Paragraph(_esc_br(invoice.terms), s_body))

    doc.build(story)
    return buf.getvalue()
