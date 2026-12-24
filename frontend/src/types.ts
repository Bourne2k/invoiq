export interface User {
  id: number;
  name: string;
  email: string;
  role: string;
  created_at: string;
}

export interface BusinessProfile {
  id: number;
  user_id: number;
  name: string;
  business_type: string;
  currency: string;
  tax_regime: string;
  state_code: string;
  gstin_or_tax_id: string;
  address: string;
  logo_url: string;
  theme_color: string;
  default_payment_terms: number;
  upi_id?: string;
  upi_qr_lock_amount?: boolean;
  lut_arn?: string;
  bank_details?: string;
  config_json: string;
  created_at: string;
}

export interface Client {
  id: number;
  business_id: number;
  name: string;
  company_name: string;
  email: string;
  phone: string;
  country?: string;
  state_code: string;
  default_currency?: string;
  tax_id: string;
  billing_address: string;
  credit_limit: number;
  created_at: string;
}

export interface CatalogItem {
  id: number;
  business_id: number;
  sku_or_code: string;
  hsn_sac_code: string;
  name: string;
  description: string;
  category: string;
  item_type: string;
  unit_price: number;
  unit_cost_cogs: number;
  default_tax_rate: number;
  stock_qty: number;
  reorder_level: number;
  is_active: boolean;
}

export interface InvoiceItem {
  id?: number;
  catalog_item_id?: number | null;
  item_name: string;
  description: string;
  hsn_sac_code: string;
  item_category: string;
  quantity: number;
  unit_label: string;
  unit_price: number;
  unit_cost_snapshot?: number;
  discount_pct: number;
  tax_rate: number;
  line_total?: number;
}

export interface Payment {
  id: number;
  invoice_id: number;
  business_id: number;
  amount: number;
  payment_date: string;
  payment_method: string;
  reference_number: string;
  notes: string;
}

export interface Invoice {
  id: number;
  business_id: number;
  client_id: number;
  client_name?: string;
  client_company?: string;
  client_email?: string;
  client_phone?: string;
  invoice_number: string;
  doc_type: string;
  status: string;
  supply_type?: string;
  issue_date: string;
  due_date: string;
  subtotal: number;
  discount_total: number;
  cart_discount_pct?: number;
  tax_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  extra_charges_json: string;
  grand_total: number;
  amount_paid: number;
  credited_amount?: number;
  currency: string;
  exchange_rate?: number;
  parent_invoice_id?: number | null;
  parent_invoice_number?: string | null;
  credit_reason?: string;
  notes: string;
  terms: string;
  metadata_json: string;
  created_at: string;
  items: InvoiceItem[];
  payments: Payment[];
}

export interface RecurringSchedule {
  id: number;
  business_id: number;
  client_id: number;
  client_name?: string;
  frequency: string;
  next_run_date: string;
  template_json: string;
  is_active: boolean;
}

export interface CurrencySpec {
  symbol: string;
  pdf_symbol: string;
  name: string;
  default_rate: number;
}

export interface BusinessConfigSpec {
  key: string;
  label: string;
  tagline: string;
  icon: string;
  default_theme: string;
  supported_themes: string[];
  default_unit_label: string;
  default_tax_rate: number;
  default_payment_terms: number;
  auto_deduct_stock: boolean;
  enable_gst_split: boolean;
  enable_tds: boolean;
  tax_code_label: string;
  header_fields: Array<{ key: string; label: string; type: string; placeholder?: string; options?: string[] }>;
  extra_charge_fields: Array<{ key: string; label: string; default: number; is_deduction?: boolean }>;
  line_item_columns: string[];
  item_types: string[];
  industry_kpis: string[];
  default_terms: string;
}
