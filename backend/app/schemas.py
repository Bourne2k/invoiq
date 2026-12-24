from datetime import date, datetime, timezone
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_serializer


def _iso_utc(dt: datetime) -> str:
    if dt is None:
        return ""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


DocTypeCreate = Literal["invoice", "quote", "proforma"]
DocStatusInput = Literal["draft", "sent", "partial", "paid", "overdue", "cancelled"]
SupplyTypeInput = Literal["domestic", "export_lut", "export_igst", "exempt"]
FrequencyInput = Literal["weekly", "monthly", "quarterly", "yearly"]


class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str
    created_at: datetime

    @field_serializer("created_at")
    def _ser_created(self, v: datetime) -> str:
        return _iso_utc(v)

    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class BusinessProfileCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    business_type: str = "retail_ecommerce"
    currency: str = "INR"
    tax_regime: str = "GST"
    state_code: str = "24"
    gstin_or_tax_id: str = ""
    address: str = ""
    logo_url: str = ""
    theme_color: str = "#1E3A8A"
    default_payment_terms: int = Field(default=15, ge=0, le=365)
    upi_id: str = ""
    upi_qr_lock_amount: bool = True
    lut_arn: str = ""
    bank_details: str = ""
    config_json: Optional[Dict[str, Any]] = None


class BusinessProfileUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=180)
    business_type: Optional[str] = None
    currency: Optional[str] = None
    tax_regime: Optional[str] = None
    state_code: Optional[str] = None
    gstin_or_tax_id: Optional[str] = None
    address: Optional[str] = None
    logo_url: Optional[str] = None
    theme_color: Optional[str] = None
    default_payment_terms: Optional[int] = Field(default=None, ge=0, le=365)
    upi_id: Optional[str] = None
    upi_qr_lock_amount: Optional[bool] = None
    lut_arn: Optional[str] = None
    bank_details: Optional[str] = None
    config_json: Optional[Dict[str, Any]] = None


class BusinessProfileOut(BaseModel):
    id: int
    user_id: int
    name: str
    business_type: str
    currency: str
    tax_regime: str
    state_code: str
    gstin_or_tax_id: Optional[str] = ""
    address: Optional[str] = ""
    logo_url: Optional[str] = ""
    theme_color: str
    default_payment_terms: int
    upi_id: Optional[str] = ""
    upi_qr_lock_amount: bool = True
    lut_arn: Optional[str] = ""
    bank_details: Optional[str] = ""
    config_json: str
    created_at: datetime

    @field_serializer("created_at")
    def _ser_created(self, v: datetime) -> str:
        return _iso_utc(v)

    model_config = {"from_attributes": True}


class ClientCreate(BaseModel):
    name: str = Field(min_length=1, max_length=140)
    company_name: str = ""
    email: str = ""
    phone: str = ""
    country: str = "India"
    state_code: str = "24"
    default_currency: str = ""
    tax_id: str = ""
    billing_address: str = ""
    credit_limit: float = Field(default=0.0, ge=0.0, allow_inf_nan=False)


class ClientUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=140)
    company_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    country: Optional[str] = None
    state_code: Optional[str] = None
    default_currency: Optional[str] = None
    tax_id: Optional[str] = None
    billing_address: Optional[str] = None
    credit_limit: Optional[float] = Field(default=None, ge=0.0, allow_inf_nan=False)


class ClientOut(BaseModel):
    id: int
    business_id: int
    name: str
    company_name: Optional[str] = ""
    email: Optional[str] = ""
    phone: Optional[str] = ""
    country: str = "India"
    state_code: str
    default_currency: Optional[str] = ""
    tax_id: Optional[str] = ""
    billing_address: Optional[str] = ""
    credit_limit: float
    created_at: datetime

    @field_serializer("created_at")
    def _ser_created(self, v: datetime) -> str:
        return _iso_utc(v)

    model_config = {"from_attributes": True}


class CatalogItemCreate(BaseModel):
    sku_or_code: str = ""
    hsn_sac_code: str = ""
    name: str = Field(min_length=1, max_length=180)
    description: str = ""
    category: str = "General"
    item_type: str = "product"
    unit_price: float = Field(default=0.0, ge=0.0, allow_inf_nan=False)
    unit_cost_cogs: float = Field(default=0.0, ge=0.0, allow_inf_nan=False)
    default_tax_rate: float = Field(default=18.0, ge=0.0, le=100.0, allow_inf_nan=False)
    stock_qty: float = Field(default=0.0, allow_inf_nan=False)
    reorder_level: float = Field(default=5.0, ge=0.0, allow_inf_nan=False)
    is_active: bool = True


class CatalogItemUpdate(BaseModel):
    sku_or_code: Optional[str] = None
    hsn_sac_code: Optional[str] = None
    name: Optional[str] = Field(default=None, min_length=1, max_length=180)
    description: Optional[str] = None
    category: Optional[str] = None
    item_type: Optional[str] = None
    unit_price: Optional[float] = Field(default=None, ge=0.0, allow_inf_nan=False)
    unit_cost_cogs: Optional[float] = Field(default=None, ge=0.0, allow_inf_nan=False)
    default_tax_rate: Optional[float] = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    stock_qty: Optional[float] = Field(default=None, allow_inf_nan=False)
    reorder_level: Optional[float] = Field(default=None, ge=0.0, allow_inf_nan=False)
    is_active: Optional[bool] = None


class CatalogItemOut(BaseModel):
    id: int
    business_id: int
    sku_or_code: Optional[str] = ""
    hsn_sac_code: Optional[str] = ""
    name: str
    description: Optional[str] = ""
    category: str
    item_type: str
    unit_price: float
    unit_cost_cogs: float
    default_tax_rate: float
    stock_qty: float
    reorder_level: float
    is_active: bool

    model_config = {"from_attributes": True}


class InvoiceItemIn(BaseModel):
    catalog_item_id: Optional[int] = None
    item_name: str = Field(min_length=1, max_length=200)
    description: str = ""
    hsn_sac_code: str = ""
    item_category: str = "General"
    quantity: float = Field(default=1.0, gt=0.0, le=1_000_000.0, allow_inf_nan=False)
    unit_label: str = "pcs"
    unit_price: float = Field(default=0.0, ge=0.0, le=1_000_000_000.0, allow_inf_nan=False)
    unit_cost_snapshot: Optional[float] = Field(default=None, ge=0.0, allow_inf_nan=False)
    discount_pct: float = Field(default=0.0, ge=0.0, le=100.0, allow_inf_nan=False)
    tax_rate: float = Field(default=18.0, ge=0.0, le=100.0, allow_inf_nan=False)
    custom_fields_json: Dict[str, Any] = Field(default_factory=dict)


class InvoiceItemOut(BaseModel):
    id: int
    invoice_id: int
    catalog_item_id: Optional[int] = None
    item_name: str
    description: Optional[str] = ""
    hsn_sac_code: Optional[str] = ""
    item_category: str
    quantity: float
    unit_label: str
    unit_price: float
    unit_cost_snapshot: float
    discount_pct: float
    tax_rate: float
    line_total: float
    custom_fields_json: str

    model_config = {"from_attributes": True}


class InvoiceCreate(BaseModel):
    client_id: int
    invoice_number: Optional[str] = Field(default=None, max_length=60)
    doc_type: DocTypeCreate = "invoice"
    status: DocStatusInput = "sent"
    supply_type: SupplyTypeInput = "domestic"
    currency: Optional[str] = None
    exchange_rate: float = Field(default=1.0, gt=0.0, le=100_000.0, allow_inf_nan=False)
    issue_date: date = Field(default_factory=date.today)
    due_date: Optional[date] = None
    cart_discount_pct: float = Field(default=0.0, ge=0.0, le=100.0, allow_inf_nan=False)
    extra_charges: Dict[str, float] = Field(default_factory=dict)
    notes: str = ""
    terms: str = ""
    metadata: Dict[str, Any] = Field(default_factory=dict)
    items: List[InvoiceItemIn] = Field(min_length=1)


class InvoiceUpdate(BaseModel):
    client_id: Optional[int] = None
    doc_type: Optional[DocTypeCreate] = None
    status: Optional[DocStatusInput] = None
    supply_type: Optional[SupplyTypeInput] = None
    currency: Optional[str] = None
    exchange_rate: Optional[float] = Field(default=None, gt=0.0, le=100_000.0, allow_inf_nan=False)
    issue_date: Optional[date] = None
    due_date: Optional[date] = None
    cart_discount_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    extra_charges: Optional[Dict[str, float]] = None
    notes: Optional[str] = None
    terms: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None
    items: Optional[List[InvoiceItemIn]] = Field(default=None, min_length=1)


class CreditNoteCreate(BaseModel):
    issue_date: date = Field(default_factory=date.today)
    credit_reason: str = "Goods Returned / Billing Adjustment"
    restore_stock: bool = True
    notes: str = ""
    items: List[InvoiceItemIn] = Field(min_length=1)


class PaymentCreate(BaseModel):
    amount: float = Field(gt=0.0, le=1_000_000_000.0, allow_inf_nan=False)
    payment_date: date = Field(default_factory=date.today)
    payment_method: str = "UPI"
    reference_number: str = ""
    notes: str = ""


class PaymentOut(BaseModel):
    id: int
    invoice_id: int
    business_id: int
    amount: float
    payment_date: date
    payment_method: str
    reference_number: Optional[str] = ""
    notes: Optional[str] = ""

    model_config = {"from_attributes": True}


class InvoiceOut(BaseModel):
    id: int
    business_id: int
    client_id: int
    client_name: Optional[str] = None
    client_company: Optional[str] = None
    client_email: Optional[str] = None
    client_phone: Optional[str] = None
    invoice_number: str
    doc_type: str
    status: str
    supply_type: str = "domestic"
    issue_date: date
    due_date: date
    subtotal: float
    discount_total: float
    cart_discount_pct: float = 0.0
    tax_total: float
    cgst_total: float
    sgst_total: float
    igst_total: float
    extra_charges_json: str
    grand_total: float
    amount_paid: float
    credited_amount: float = 0.0
    currency: str
    exchange_rate: float = 1.0
    parent_invoice_id: Optional[int] = None
    parent_invoice_number: Optional[str] = None
    credit_reason: Optional[str] = ""
    notes: Optional[str] = ""
    terms: Optional[str] = ""
    metadata_json: str
    created_at: datetime
    items: List[InvoiceItemOut] = []
    payments: List[PaymentOut] = []

    @field_serializer("created_at")
    def _ser_created(self, v: datetime) -> str:
        return _iso_utc(v)

    model_config = {"from_attributes": True}


class RecurringScheduleCreate(BaseModel):
    client_id: int
    frequency: FrequencyInput = "monthly"
    next_run_date: date = Field(default_factory=date.today)
    template_json: Dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True


class RecurringScheduleOut(BaseModel):
    id: int
    business_id: int
    client_id: int
    client_name: Optional[str] = None
    frequency: str
    next_run_date: date
    template_json: str
    is_active: bool

    model_config = {"from_attributes": True}


class AuditLogOut(BaseModel):
    id: int
    business_id: Optional[int] = None
    user_id: Optional[int] = None
    action: str
    entity_type: str
    entity_id: Optional[int] = None
    timestamp: datetime
    details_json: str

    @field_serializer("timestamp")
    def _ser_ts(self, v: datetime) -> str:
        return _iso_utc(v)

    model_config = {"from_attributes": True}
