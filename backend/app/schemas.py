from datetime import date, datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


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

    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class BusinessProfileCreate(BaseModel):
    name: str
    business_type: str = "retail_ecommerce"
    currency: str = "INR"
    tax_regime: str = "GST"
    state_code: str = "24"
    gstin_or_tax_id: str = ""
    address: str = ""
    logo_url: str = ""
    theme_color: str = "#1E3A8A"
    default_payment_terms: int = 15
    upi_id: str = ""
    upi_qr_lock_amount: bool = True
    lut_arn: str = ""
    bank_details: str = ""
    config_json: Optional[Dict[str, Any]] = None


class BusinessProfileUpdate(BaseModel):
    name: Optional[str] = None
    business_type: Optional[str] = None
    currency: Optional[str] = None
    tax_regime: Optional[str] = None
    state_code: Optional[str] = None
    gstin_or_tax_id: Optional[str] = None
    address: Optional[str] = None
    logo_url: Optional[str] = None
    theme_color: Optional[str] = None
    default_payment_terms: Optional[int] = None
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

    model_config = {"from_attributes": True}


class ClientCreate(BaseModel):
    name: str
    company_name: str = ""
    email: str = ""
    phone: str = ""
    country: str = "India"
    state_code: str = "24"
    default_currency: str = ""
    tax_id: str = ""
    billing_address: str = ""
    credit_limit: float = 0.0


class ClientUpdate(BaseModel):
    name: Optional[str] = None
    company_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    country: Optional[str] = None
    state_code: Optional[str] = None
    default_currency: Optional[str] = None
    tax_id: Optional[str] = None
    billing_address: Optional[str] = None
    credit_limit: Optional[float] = None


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

    model_config = {"from_attributes": True}


class CatalogItemCreate(BaseModel):
    sku_or_code: str = ""
    hsn_sac_code: str = ""
    name: str
    description: str = ""
    category: str = "General"
    item_type: str = "product"
    unit_price: float = 0.0
    unit_cost_cogs: float = 0.0
    default_tax_rate: float = 18.0
    stock_qty: float = 0.0
    reorder_level: float = 5.0
    is_active: bool = True


class CatalogItemUpdate(BaseModel):
    sku_or_code: Optional[str] = None
    hsn_sac_code: Optional[str] = None
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    item_type: Optional[str] = None
    unit_price: Optional[float] = None
    unit_cost_cogs: Optional[float] = None
    default_tax_rate: Optional[float] = None
    stock_qty: Optional[float] = None
    reorder_level: Optional[float] = None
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
    item_name: str
    description: str = ""
    hsn_sac_code: str = ""
    item_category: str = "General"
    quantity: float = 1.0
    unit_label: str = "pcs"
    unit_price: float = 0.0
    unit_cost_snapshot: Optional[float] = None
    discount_pct: float = 0.0
    tax_rate: float = 18.0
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
    invoice_number: Optional[str] = None
    doc_type: str = "invoice"
    status: str = "sent"
    supply_type: str = "domestic"
    currency: Optional[str] = None
    exchange_rate: float = 1.0
    issue_date: date = Field(default_factory=date.today)
    due_date: Optional[date] = None
    cart_discount_pct: float = 0.0
    extra_charges: Dict[str, float] = Field(default_factory=dict)
    notes: str = ""
    terms: str = ""
    metadata: Dict[str, Any] = Field(default_factory=dict)
    items: List[InvoiceItemIn]


class InvoiceUpdate(BaseModel):
    client_id: Optional[int] = None
    doc_type: Optional[str] = None
    status: Optional[str] = None
    supply_type: Optional[str] = None
    currency: Optional[str] = None
    exchange_rate: Optional[float] = None
    issue_date: Optional[date] = None
    due_date: Optional[date] = None
    cart_discount_pct: Optional[float] = None
    extra_charges: Optional[Dict[str, float]] = None
    notes: Optional[str] = None
    terms: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None
    items: Optional[List[InvoiceItemIn]] = None


class CreditNoteCreate(BaseModel):
    issue_date: date = Field(default_factory=date.today)
    credit_reason: str = "Goods Returned / Billing Adjustment"
    restore_stock: bool = True
    notes: str = ""
    items: List[InvoiceItemIn]


class PaymentCreate(BaseModel):
    amount: float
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

    model_config = {"from_attributes": True}


class RecurringScheduleCreate(BaseModel):
    client_id: int
    frequency: str = "monthly"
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

    model_config = {"from_attributes": True}
