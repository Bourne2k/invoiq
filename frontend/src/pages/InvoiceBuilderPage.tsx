import React, { useEffect, useState } from 'react';
import { Download, Globe, Plus, RefreshCw, Save, Settings, Trash2, X } from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../api';
import { InvoicePreview } from '../components/InvoicePreview';
import { useToast } from '../components/ui/Toast';
import { BusinessConfigSpec, BusinessProfile, CatalogItem, Client, CurrencySpec, Invoice, InvoiceItem } from '../types';

interface Props {
  business: BusinessProfile;
  config: BusinessConfigSpec;
  currencies: Record<string, CurrencySpec>;
  editingInvoice?: Invoice | null;
  onClearEdit?: () => void;
  onOpenSettings: () => void;
  onSaved: () => void;
}

export const InvoiceBuilderPage: React.FC<Props> = ({
  business,
  config,
  currencies,
  editingInvoice = null,
  onClearEdit,
  onOpenSettings,
  onSaved,
}) => {
  const toast = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [clientId, setClientId] = useState<number>(0);
  const [docType, setDocType] = useState<'invoice' | 'quote' | 'proforma'>('invoice');
  const [status, setStatus] = useState<'sent' | 'draft'>('sent');
  const [supplyType, setSupplyType] = useState<'domestic' | 'export_lut' | 'export_igst' | 'exempt'>('domestic');
  const [currency, setCurrency] = useState<string>(business.currency || 'INR');
  const [exchangeRate, setExchangeRate] = useState<number>(1.0);
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + (business.default_payment_terms || 15));
    return d.toISOString().slice(0, 10);
  });
  const [cartDiscountPct, setCartDiscountPct] = useState(0);
  const [extraCharges, setExtraCharges] = useState<Record<string, number>>({});
  const [metadata, setMetadata] = useState<Record<string, any>>({});
  const [notes, setNotes] = useState('Thank you for your business!');
  const [terms, setTerms] = useState(config.default_terms || '');
  const [theme, setTheme] = useState<'classic_corporate' | 'modern_minimal' | 'compact_pos'>(
    (config.default_theme as any) || 'classic_corporate'
  );
  const [items, setItems] = useState<InvoiceItem[]>([
    {
      catalog_item_id: null,
      item_name: '',
      description: '',
      hsn_sac_code: '',
      item_category: 'General',
      quantity: 1,
      unit_label: config.default_unit_label || 'pcs',
      unit_price: 0,
      discount_pct: 0,
      tax_rate: config.default_tax_rate || 18,
    },
  ]);
  const [saving, setSaving] = useState(false);
  const [savedInvoice, setSavedInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState('');
  const [fxInfo, setFxInfo] = useState<{ rates: Record<string, number>; date: string; source: string } | null>(null);
  const [loadingFx, setLoadingFx] = useState(false);

  const loadFxRates = async (refresh = false) => {
    setLoadingFx(true);
    try {
      const res = await apiFetch<{ rates: Record<string, number>; date: string; source: string }>(
        `/api/businesses/fx-rates?base=${business.currency || 'INR'}${refresh ? '&refresh=true' : ''}`,
        { skipCache: refresh }
      );
      setFxInfo(res);
      if (refresh && res.source === 'frankfurter_ecb') {
        toast.success(`Live ECB exchange rates updated (${res.date}).`);
      }
      return res;
    } catch {
      return null;
    } finally {
      setLoadingFx(false);
    }
  };

  useEffect(() => {
    loadFxRates(false);
  }, [business.currency]);

  useEffect(() => {
    setSavedInvoice(null);
    setError('');
    setTheme((config.default_theme as any) || 'classic_corporate');
    const due = new Date();
    due.setDate(due.getDate() + (business.default_payment_terms || 15));
    const defaultDueStr = due.toISOString().slice(0, 10);

    Promise.all([
      apiFetch<Client[]>(`/api/businesses/${business.id}/clients`),
      apiFetch<CatalogItem[]>(`/api/businesses/${business.id}/catalog`),
    ]).then(([cl, cat]) => {
      setClients(cl);
      setCatalog(cat);

      if (editingInvoice && editingInvoice.business_id === business.id) {
        setClientId(editingInvoice.client_id);
        setDocType((editingInvoice.doc_type as any) || 'invoice');
        setStatus((editingInvoice.status === 'draft' ? 'draft' : 'sent') as any);
        setSupplyType((editingInvoice.supply_type as any) || 'domestic');
        setCurrency(editingInvoice.currency || business.currency || 'INR');
        setExchangeRate(editingInvoice.exchange_rate || 1.0);
        setIssueDate(editingInvoice.issue_date);
        setDueDate(editingInvoice.due_date);
        setNotes(editingInvoice.notes || '');
        setTerms(editingInvoice.terms || config.default_terms || '');
        try {
          setExtraCharges(JSON.parse(editingInvoice.extra_charges_json || '{}'));
        } catch {
          setExtraCharges({});
        }
        try {
          setMetadata(JSON.parse(editingInvoice.metadata_json || '{}'));
        } catch {
          setMetadata({});
        }
        setCartDiscountPct(0);
        setItems(
          (editingInvoice.items || []).map((it) => ({
            catalog_item_id: it.catalog_item_id ?? null,
            item_name: it.item_name,
            description: it.description || '',
            hsn_sac_code: it.hsn_sac_code || '',
            item_category: it.item_category || 'General',
            quantity: it.quantity,
            unit_label: it.unit_label || config.default_unit_label || 'pcs',
            unit_price: it.unit_price,
            unit_cost_snapshot: it.unit_cost_snapshot,
            discount_pct: it.discount_pct || 0,
            tax_rate: it.tax_rate || 0,
          }))
        );
        return;
      }

      setDocType('invoice');
      setStatus('sent');
      setTerms(config.default_terms || '');
      setMetadata({});
      setExtraCharges({});
      setSupplyType('domestic');
      setCurrency(business.currency || 'INR');
      setExchangeRate(1.0);
      setIssueDate(new Date().toISOString().slice(0, 10));
      setDueDate(defaultDueStr);
      setCartDiscountPct(0);
      if (cl.length > 0) setClientId(cl[0].id);
      else setClientId(0);
      if (cat.length > 0) {
        const first = cat[0];
        setItems([
          {
            catalog_item_id: first.id,
            item_name: first.name,
            description: first.description,
            hsn_sac_code: first.hsn_sac_code,
            item_category: first.category,
            quantity: 2,
            unit_label: config.default_unit_label || 'pcs',
            unit_price: first.unit_price,
            unit_cost_snapshot: first.unit_cost_cogs,
            discount_pct: 5,
            tax_rate: first.default_tax_rate,
          },
        ]);
      } else {
        setItems([
          {
            catalog_item_id: null,
            item_name: '',
            description: '',
            hsn_sac_code: '',
            item_category: 'General',
            quantity: 1,
            unit_label: config.default_unit_label || 'pcs',
            unit_price: 0,
            discount_pct: 0,
            tax_rate: config.default_tax_rate || 18,
          },
        ]);
      }
    });
  }, [business.id, editingInvoice?.id]);

  const selectedClient = clients.find((c) => c.id === clientId) || null;

  const handleSelectClient = (newId: number) => {
    setClientId(newId);
    const cl = clients.find((c) => c.id === newId);
    if (!cl) return;
    const isForeign = cl.state_code === '96' || (cl.country && cl.country.toLowerCase() !== 'india');
    if (isForeign) {
      setSupplyType('export_lut');
      const targetCurr = (cl.default_currency || 'USD').toUpperCase();
      setCurrency(targetCurr);
      setExchangeRate(fxInfo?.rates?.[targetCurr] || currencies[targetCurr]?.default_rate || 92.8);
    } else {
      setSupplyType('domestic');
      setCurrency(business.currency || 'INR');
      setExchangeRate(1.0);
    }
  };

  const handleCurrencyChange = (newCurr: string) => {
    setCurrency(newCurr);
    if (newCurr === (business.currency || 'INR')) {
      setExchangeRate(1.0);
    } else {
      setExchangeRate(fxInfo?.rates?.[newCurr] || currencies[newCurr]?.default_rate || 92.8);
    }
  };

  const updateItem = (idx: number, patch: Partial<InvoiceItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const pickCatalogItem = (idx: number, catId: number) => {
    const found = catalog.find((c) => c.id === catId);
    if (!found) return;
    updateItem(idx, {
      catalog_item_id: found.id,
      item_name: found.name,
      description: found.description,
      hsn_sac_code: found.hsn_sac_code,
      item_category: found.category,
      unit_price: found.unit_price,
      unit_cost_snapshot: found.unit_cost_cogs,
      tax_rate: found.default_tax_rate,
    });
  };

  const addLine = () => {
    setItems((prev) => [
      ...prev,
      {
        catalog_item_id: null,
        item_name: '',
        description: '',
        hsn_sac_code: '',
        item_category: 'General',
        quantity: 1,
        unit_label: config.default_unit_label || 'pcs',
        unit_price: 0,
        discount_pct: 0,
        tax_rate: config.default_tax_rate || 18,
      },
    ]);
  };

  const handleSave = async () => {
    if (!clientId) {
      setError('Please select a client.');
      return;
    }
    const validItems = items.filter((i) => i.item_name.trim());
    if (validItems.length === 0) {
      setError('Add at least one line item.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        client_id: clientId,
        doc_type: docType,
        status,
        supply_type: supplyType,
        currency,
        exchange_rate: Number(exchangeRate) || 1.0,
        issue_date: issueDate,
        due_date: dueDate,
        cart_discount_pct: cartDiscountPct,
        extra_charges: extraCharges,
        metadata,
        notes,
        terms,
        items: validItems,
      };
      const isUpdating = Boolean(editingInvoice && editingInvoice.business_id === business.id);
      const inv = await apiFetch<Invoice>(
        isUpdating
          ? `/api/businesses/${business.id}/invoices/${editingInvoice!.id}`
          : `/api/businesses/${business.id}/invoices`,
        {
          method: isUpdating ? 'PUT' : 'POST',
          body: JSON.stringify(payload),
        }
      );
      setSavedInvoice(inv);
      toast.success(isUpdating ? `Updated ${inv.invoice_number}.` : `Saved ${inv.invoice_number}.`);
      onSaved();
    } catch (e: any) {
      setError(e.message);
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const zeroRated = supplyType === 'export_lut' || supplyType === 'exempt';

  return (
    <div className="p-6 max-w-[1520px] mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            {editingInvoice ? `Editing ${editingInvoice.invoice_number}` : 'Live Split-Screen Invoice Builder'}
            {editingInvoice && onClearEdit && (
              <button
                type="button"
                onClick={onClearEdit}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-300"
              >
                <X className="w-3 h-3" /> New Blank
              </button>
            )}
          </h1>
          <p className="text-xs text-slate-500">
            Adaptive schema active for <span className="font-semibold text-blue-700">{config.label}</span> — supports Domestic GST &amp; 0% LUT Foreign Exports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            title="Configure UPI ID, LUT ARN & Bank/SWIFT"
          >
            <Settings className="w-3.5 h-3.5" /> UPI &amp; Export Settings
          </button>
          <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 text-xs">
            {[
              { id: 'classic_corporate', label: 'Classic' },
              { id: 'modern_minimal', label: 'Minimal' },
              { id: 'compact_pos', label: 'POS' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTheme(t.id as any)}
                className={`px-3 py-1.5 rounded-md font-medium ${theme === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {savedInvoice && (
            <button
              onClick={() =>
                downloadWithAuth(
                  `/api/businesses/${business.id}/invoices/${savedInvoice.id}/pdf?theme=${theme}`,
                  `${savedInvoice.invoice_number}.pdf`
                )
              }
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : editingInvoice ? 'Update Document' : `Save ${docType === 'quote' ? 'Quote' : 'Invoice'}`}
          </button>
        </div>
      </div>

      {savedInvoice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
          <span>
            Saved <b>{savedInvoice.invoice_number}</b> successfully! Ledgers updated.
          </span>
          <button
            onClick={() =>
              downloadWithAuth(
                `/api/businesses/${business.id}/invoices/${savedInvoice.id}/pdf?theme=${theme}`,
                `${savedInvoice.invoice_number}.pdf`
              )
            }
            className="font-bold underline"
          >
            Download PDF ({theme})
          </button>
        </div>
      )}
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Dynamic Form */}
        <div className="xl:col-span-6 card p-5 space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Document Type</label>
              <select value={docType} onChange={(e) => setDocType(e.target.value as any)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs">
                <option value="invoice">Tax Invoice</option>
                <option value="quote">Quotation / Estimate</option>
                <option value="proforma">Proforma Invoice</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Issue Date</label>
              <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Due Date</label>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Client</label>
              <select value={clientId} onChange={(e) => handleSelectClient(Number(e.target.value))} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs">
                {clients.map((c) => {
                  const isForeign = c.state_code === '96' || (c.country && c.country.toLowerCase() !== 'india');
                  return (
                    <option key={c.id} value={c.id}>
                      {c.company_name || c.name} — {isForeign ? `${c.country || 'Export'} (${c.default_currency || 'USD'} · 0% LUT)` : `State ${c.state_code} (${c.state_code === business.state_code ? 'CGST+SGST' : 'IGST'})`}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as any)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs">
                <option value="sent">Sent (Finalize)</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>

          {/* Tax / Export Mode & Multi-Currency Strip */}
          <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-900">
                <Globe className="w-3.5 h-3.5" /> Tax Supply Mode &amp; Foreign Currency
              </div>
              <button
                type="button"
                disabled={loadingFx}
                onClick={async () => {
                  const res = await loadFxRates(true);
                  if (res?.rates && currency !== (business.currency || 'INR') && res.rates[currency]) {
                    setExchangeRate(res.rates[currency]);
                  }
                }}
                className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-teal-200 text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                title="Refresh live exchange rates from European Central Bank (Frankfurter API)"
              >
                <RefreshCw className={`w-3 h-3 ${loadingFx ? 'animate-spin' : ''}`} />
                {fxInfo?.source === 'frankfurter_ecb' ? `Live ECB (${fxInfo.date})` : 'Refresh FX'}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="md:col-span-1">
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">Tax Supply Mode</label>
                <select
                  value={supplyType}
                  onChange={(e) => setSupplyType(e.target.value as any)}
                  className="w-full border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs"
                >
                  <option value="domestic">Domestic GST</option>
                  <option value="export_lut">Export under LUT (0% GST)</option>
                  <option value="export_igst">Export with IGST</option>
                  <option value="exempt">Non-GST / Exempt (0%)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">Invoice Currency</label>
                <select
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="w-full border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs"
                >
                  {Object.entries(currencies).length > 0
                    ? Object.entries(currencies).map(([code, c]) => (
                        <option key={code} value={code}>{code} ({c.symbol.trim()})</option>
                      ))
                    : ['INR', 'USD', 'EUR', 'GBP'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  FX Rate (1 {currency} = {business.currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  disabled={currency === business.currency}
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(Number(e.target.value))}
                  className="w-full border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs disabled:bg-slate-100"
                />
              </div>
            </div>
            {currency !== (business.currency || 'INR').toUpperCase() && supplyType === 'domestic' && (
              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span>Foreign currency selected with <b>Domestic GST</b>. Export of services/goods under LUT is 0% GST.</span>
                <button
                  type="button"
                  onClick={() => setSupplyType('export_lut')}
                  className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold hover:bg-amber-700"
                >
                  Switch to Export LUT (0%)
                </button>
              </div>
            )}
          </div>

          {/* Dynamic Archetype Header Fields */}
          {config.header_fields.length > 0 && (
            <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-100 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-800">
                {config.label} Specific Fields
              </div>
              <div className="grid grid-cols-2 gap-3">
                {config.header_fields.map((hf) => (
                  <div key={hf.key}>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">{hf.label}</label>
                    {hf.type === 'select' ? (
                      <select
                        value={metadata[hf.key] || ''}
                        onChange={(e) => setMetadata({ ...metadata, [hf.key]: e.target.value })}
                        className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Select...</option>
                        {(hf.options || []).map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={hf.type === 'number' ? 'number' : hf.type === 'date' ? 'date' : 'text'}
                        placeholder={hf.placeholder || ''}
                        value={metadata[hf.key] || ''}
                        onChange={(e) => setMetadata({ ...metadata, [hf.key]: e.target.value })}
                        className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Line Items</span>
              <button onClick={addLine} className="text-xs text-blue-600 hover:underline font-semibold flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex gap-2 items-center">
                  <select
                    value={it.catalog_item_id || ''}
                    onChange={(e) => pickCatalogItem(idx, Number(e.target.value))}
                    className="w-44 border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs"
                  >
                    <option value="">Pick from catalog...</option>
                    {catalog.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <input
                    value={it.item_name}
                    onChange={(e) => updateItem(idx, { item_name: e.target.value })}
                    placeholder="Item / Service name"
                    className="flex-1 border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-medium"
                  />
                  {items.length > 1 && (
                    <button onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-5 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500">{config.tax_code_label}</label>
                    <input value={it.hsn_sac_code} onChange={(e) => updateItem(idx, { hsn_sac_code: e.target.value })} className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Qty</label>
                    <input type="number" min="0.1" step="0.5" value={it.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })} className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Rate ({currency})</label>
                    <input type="number" min="0" value={it.unit_price} onChange={(e) => updateItem(idx, { unit_price: Number(e.target.value) })} className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Disc %</label>
                    <input type="number" min="0" max="100" value={it.discount_pct} onChange={(e) => updateItem(idx, { discount_pct: Number(e.target.value) })} className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Tax %</label>
                    <input
                      type="number"
                      min="0"
                      max="28"
                      disabled={zeroRated}
                      value={zeroRated ? 0 : it.tax_rate}
                      onChange={(e) => updateItem(idx, { tax_rate: Number(e.target.value) })}
                      className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Cart Discount & Extra Charges */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cart Discount (%)</label>
              <input type="number" min="0" max="50" value={cartDiscountPct} onChange={(e) => setCartDiscountPct(Number(e.target.value))} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs" />
            </div>
            {config.extra_charge_fields.map((ef) => (
              <div key={ef.key}>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">{ef.label}</label>
                <input
                  type="number"
                  value={extraCharges[ef.key] || 0}
                  onChange={(e) => setExtraCharges({ ...extraCharges, [ef.key]: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Notes</label>
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Terms & Conditions</label>
              <textarea rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs" />
            </div>
          </div>
        </div>

        {/* RIGHT: Live WYSIWYG Preview */}
        <div className="xl:col-span-6 sticky top-6">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold text-slate-700">Live WYSIWYG Preview</span>
            <span className="text-[11px]">Theme: <b className="text-slate-900">{theme.replace('_', ' ')}</b></span>
          </div>
          <InvoicePreview
            business={business}
            config={config}
            client={selectedClient}
            docType={docType}
            supplyType={supplyType}
            currency={currency}
            exchangeRate={exchangeRate}
            invoiceNumber={savedInvoice?.invoice_number || editingInvoice?.invoice_number || ''}
            issueDate={issueDate}
            dueDate={dueDate}
            items={items}
            cartDiscountPct={cartDiscountPct}
            extraCharges={extraCharges}
            metadata={metadata}
            notes={notes}
            terms={terms}
            theme={theme}
          />
        </div>
      </div>
    </div>
  );
};
