from datetime import datetime, date, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from .database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(180), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(40), default="owner", nullable=False)
    created_at = Column(DateTime, default=_utcnow, nullable=False)

    businesses = relationship("BusinessProfile", back_populates="user", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLog", back_populates="user")


class BusinessProfile(Base):
    __tablename__ = "business_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(180), nullable=False)
    business_type = Column(String(60), nullable=False, index=True)
    currency = Column(String(10), default="INR", nullable=False)
    tax_regime = Column(String(40), default="GST", nullable=False)
    state_code = Column(String(10), default="24", nullable=False)
    gstin_or_tax_id = Column(String(60), default="", nullable=True)
    address = Column(Text, default="", nullable=True)
    logo_url = Column(String(500), default="", nullable=True)
    theme_color = Column(String(20), default="#1E3A8A", nullable=False)
    default_payment_terms = Column(Integer, default=15, nullable=False)
    upi_id = Column(String(120), default="", nullable=True)
    upi_qr_lock_amount = Column(Boolean, default=True, nullable=False)
    lut_arn = Column(String(80), default="", nullable=True)
    bank_details = Column(Text, default="", nullable=True)
    config_json = Column(Text, default="{}", nullable=False)
    created_at = Column(DateTime, default=_utcnow, nullable=False)

    user = relationship("User", back_populates="businesses")
    clients = relationship("Client", back_populates="business", cascade="all, delete-orphan")
    catalog_items = relationship("CatalogItem", back_populates="business", cascade="all, delete-orphan")
    invoices = relationship("Invoice", back_populates="business", cascade="all, delete-orphan")
    payments = relationship("Payment", back_populates="business", cascade="all, delete-orphan")
    recurring_schedules = relationship("RecurringSchedule", back_populates="business", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLog", back_populates="business", cascade="all, delete-orphan")


class Client(Base):
    __tablename__ = "clients"

    id = Column(Integer, primary_key=True, index=True)
    business_id = Column(Integer, ForeignKey("business_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(140), nullable=False)
    company_name = Column(String(180), default="", nullable=True)
    email = Column(String(180), default="", nullable=True)
    phone = Column(String(40), default="", nullable=True)
    country = Column(String(80), default="India", nullable=False)
    state_code = Column(String(10), default="24", nullable=False)
    default_currency = Column(String(10), default="", nullable=True)
    tax_id = Column(String(60), default="", nullable=True)
    billing_address = Column(Text, default="", nullable=True)
    credit_limit = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime, default=_utcnow, nullable=False)

    business = relationship("BusinessProfile", back_populates="clients")
    invoices = relationship("Invoice", back_populates="client")
    recurring_schedules = relationship("RecurringSchedule", back_populates="client")

    __table_args__ = (Index("ix_clients_business_name", "business_id", "name"),)


class CatalogItem(Base):
    __tablename__ = "catalog_items"

    id = Column(Integer, primary_key=True, index=True)
    business_id = Column(Integer, ForeignKey("business_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    sku_or_code = Column(String(60), default="", nullable=True)
    hsn_sac_code = Column(String(30), default="", nullable=True)
    name = Column(String(180), nullable=False)
    description = Column(Text, default="", nullable=True)
    category = Column(String(100), default="General", nullable=False)
    item_type = Column(String(30), default="product", nullable=False)  # product/service/part/labor/plan
    unit_price = Column(Float, default=0.0, nullable=False)
    unit_cost_cogs = Column(Float, default=0.0, nullable=False)
    default_tax_rate = Column(Float, default=18.0, nullable=False)
    stock_qty = Column(Float, default=0.0, nullable=False)
    reorder_level = Column(Float, default=5.0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

    business = relationship("BusinessProfile", back_populates="catalog_items")
    invoice_items = relationship("InvoiceItem", back_populates="catalog_item")

    __table_args__ = (Index("ix_catalog_business_sku", "business_id", "sku_or_code"),)


class Invoice(Base):
    __tablename__ = "invoices"

    id = Column(Integer, primary_key=True, index=True)
    business_id = Column(Integer, ForeignKey("business_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="RESTRICT"), nullable=False, index=True)
    invoice_number = Column(String(60), nullable=False, index=True)
    doc_type = Column(String(20), default="invoice", nullable=False)  # invoice/quote/proforma/credit_note
    status = Column(String(20), default="draft", nullable=False, index=True)  # draft/sent/partial/paid/overdue/cancelled/credited
    supply_type = Column(String(30), default="domestic", nullable=False)  # domestic/export_lut/export_igst/exempt
    issue_date = Column(Date, default=date.today, nullable=False, index=True)
    due_date = Column(Date, default=date.today, nullable=False, index=True)
    subtotal = Column(Float, default=0.0, nullable=False)
    discount_total = Column(Float, default=0.0, nullable=False)
    cart_discount_pct = Column(Float, default=0.0, nullable=False)
    tax_total = Column(Float, default=0.0, nullable=False)
    cgst_total = Column(Float, default=0.0, nullable=False)
    sgst_total = Column(Float, default=0.0, nullable=False)
    igst_total = Column(Float, default=0.0, nullable=False)
    extra_charges_json = Column(Text, default="{}", nullable=False)
    grand_total = Column(Float, default=0.0, nullable=False)
    amount_paid = Column(Float, default=0.0, nullable=False)
    currency = Column(String(10), default="INR", nullable=False)
    exchange_rate = Column(Float, default=1.0, nullable=False)
    parent_invoice_id = Column(Integer, ForeignKey("invoices.id", ondelete="SET NULL"), nullable=True, index=True)
    credit_reason = Column(String(200), default="", nullable=True)
    notes = Column(Text, default="", nullable=True)
    terms = Column(Text, default="", nullable=True)
    metadata_json = Column(Text, default="{}", nullable=False)
    created_at = Column(DateTime, default=_utcnow, nullable=False)

    business = relationship("BusinessProfile", back_populates="invoices")
    client = relationship("Client", back_populates="invoices")
    items = relationship("InvoiceItem", back_populates="invoice", cascade="all, delete-orphan")
    payments = relationship("Payment", back_populates="invoice", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_invoices_business_issue_date", "business_id", "issue_date"),
        Index("ix_invoices_business_number", "business_id", "invoice_number", unique=True),
    )


class InvoiceItem(Base):
    __tablename__ = "invoice_items"

    id = Column(Integer, primary_key=True, index=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    catalog_item_id = Column(Integer, ForeignKey("catalog_items.id", ondelete="SET NULL"), nullable=True, index=True)
    item_name = Column(String(200), nullable=False)
    description = Column(Text, default="", nullable=True)
    hsn_sac_code = Column(String(30), default="", nullable=True)
    item_category = Column(String(80), default="General", nullable=False)
    quantity = Column(Float, default=1.0, nullable=False)
    unit_label = Column(String(30), default="pcs", nullable=False)
    unit_price = Column(Float, default=0.0, nullable=False)
    unit_cost_snapshot = Column(Float, default=0.0, nullable=False)
    discount_pct = Column(Float, default=0.0, nullable=False)
    tax_rate = Column(Float, default=18.0, nullable=False)
    line_total = Column(Float, default=0.0, nullable=False)
    custom_fields_json = Column(Text, default="{}", nullable=False)

    invoice = relationship("Invoice", back_populates="items")
    catalog_item = relationship("CatalogItem", back_populates="invoice_items")


class Payment(Base):
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    business_id = Column(Integer, ForeignKey("business_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    payment_date = Column(Date, default=date.today, nullable=False, index=True)
    payment_method = Column(String(50), default="UPI", nullable=False)
    reference_number = Column(String(120), default="", nullable=True)
    notes = Column(Text, default="", nullable=True)

    invoice = relationship("Invoice", back_populates="payments")
    business = relationship("BusinessProfile", back_populates="payments")


class RecurringSchedule(Base):
    __tablename__ = "recurring_schedules"

    id = Column(Integer, primary_key=True, index=True)
    business_id = Column(Integer, ForeignKey("business_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="CASCADE"), nullable=False, index=True)
    frequency = Column(String(20), default="monthly", nullable=False)  # weekly/monthly/quarterly/yearly
    next_run_date = Column(Date, nullable=False, index=True)
    template_json = Column(Text, default="{}", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

    business = relationship("BusinessProfile", back_populates="recurring_schedules")
    client = relationship("Client", back_populates="recurring_schedules")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    business_id = Column(Integer, ForeignKey("business_profiles.id", ondelete="CASCADE"), nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action = Column(String(80), nullable=False)
    entity_type = Column(String(60), nullable=False)
    entity_id = Column(Integer, nullable=True)
    timestamp = Column(DateTime, default=_utcnow, nullable=False, index=True)
    details_json = Column(Text, default="{}", nullable=False)

    business = relationship("BusinessProfile", back_populates="audit_logs")
    user = relationship("User", back_populates="audit_logs")
