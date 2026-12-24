import React, { useEffect, useState } from 'react';
import { ArrowRight, Download, Globe, Plus, RefreshCw, Save, Settings, Trash2, UserPlus, X } from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../api';
import { NavIntent } from '../components/CommandPalette';
import { InvoicePreview } from '../components/InvoicePreview';
import { InfoTip } from '../components/ui/InfoTip';
import { useToast } from '../components/ui/Toast';
import { BusinessConfigSpec, BusinessProfile, CatalogItem, Client, CurrencySpec, Invoice, InvoiceItem } from '../types';
import { addDaysISO, todayISO } from '../utils/format';

interface Props {
  business: BusinessProfile;
  config: BusinessConfigSpec;
  currencies: Record<string, CurrencySpec>;
  editingInvoice?: Invoice | null;
  initialClientId?: number;
  initialDocType?: 'invoice' | 'quote' | 'proforma';
  onClearEdit?: () => void;
  onOpenSettings: () => void;
  onNavigate?: (page: string, intent?: NavIntent) => void;
}

export const InvoiceBuilderPage: React.FC<Props> = ({
  business,
  config,
  currencies,
  editingInvoice = null,
  initialClientId,
  initialDocType,
  onClearEdit,
  onOpenSettings,
  onNavigate,
}) => {
  const toast = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [clientId, setClientId] = useState<number>(0);
  const [docType, setDocType] = useState<'invoice' | 'quote' | 'proforma'>(initialDocType || 'invoice');
  const [status, setStatus] = useState<'sent' | 'draft'>('sent');
  const [supplyType, setSupplyType] = useState<'domestic' | 'export_lut' | 'export_igst' | 'exempt'>('domestic');
  const [currency, setCurrency] = useState<string>(business.currency || 'INR');
  const [exchangeRate, setExchangeRate] = useState<number>(1.0);
  const [issueDate, setIssueDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(() => addDaysISO(todayISO(), business.default_payment_terms || 15));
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
  const [resetTick, setResetTick] = useState(0);

  const loadFxRates = async (refresh = false) => {
    setLoadingFx(true);
    try {
      const res = await apiFetch<{ rates: Record<string, number>; date: string; source: string }>(
        `/api/businesses/fx-rates?base=${business.currency || 'INR'}${refresh ? '&refresh=true' : ''}`,
        { skipCache: refresh }
      );
      setFxInfo(res);
      if (refresh && res.source === 'frankfurter_ecb') {
        toast.success(`Live exchange rates updated (${res.date}).`);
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
    const today = todayISO();
    const defaultDueStr = addDaysISO(today, business.default_payment_terms || 15);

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
        setCartDiscountPct(Number(editingInvoice.cart_discount_pct || 0));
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

      setDocType(initialDocType || 'invoice');
      setStatus('sent');
      setTerms(config.default_terms || '');
      setMetadata({});
      setExtraCharges({});
      setSupplyType('domestic');
      setCurrency(business.currency || 'INR');
      setExchangeRate(1.0);
      setIssueDate(today);
      setDueDate(defaultDueStr);
      setCartDiscountPct(0);
      if (initialClientId && cl.some((c) => c.id === initialClientId)) {
        const clObj = cl.find((c) => c.id === initialClientId)!;
        setClientId(clObj.id);
        const isForeign = clObj.state_code === '96' || (clObj.country && clObj.country.toLowerCase() !== 'india');
        if (isForeign) {
          const targetCurr = (clObj.default_currency || 'USD').toUpperCase();
          setSupplyType('export_lut');
          setCurrency(targetCurr);
          setExchangeRate(fxInfo?.rates?.[targetCurr] || currencies[targetCurr]?.default_rate || 1.0);
        }
      } else if (cl.length > 0) {
        setClientId(cl[0].id);
      } else {
        setClientId(0);
      }

      if (cat.length > 0) {
        const first = cat[0];
        setItems([
          {
            catalog_item_id: first.id,
            item_name: first.name,
            description: first.description,
            hsn_sac_code: first.hsn_sac_code,
            item_category: first.category,
            quantity: 1,
            unit_label: config.default_unit_label || 'pcs',
            unit_price: first.unit_price,
            unit_cost_snapshot: first.unit_cost_cogs,
            discount_pct: 0,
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
  }, [business.id, editingInvoice?.id, resetTick]);

  const selectedClient = clients.find((c) => c.id === clientId) || null;

  const lookupFallbackRate = (targetCurr: string) => {
    const baseDef = currencies[business.currency || 'INR']?.default_rate || 1.0;
    const tgtDef = currencies[targetCurr]?.default_rate;
    if (tgtDef && baseDef > 0) return Number((tgtDef / baseDef).toFixed(4));
    return 1.0;
  };

  const handleSelectClient = (newId: number) => {
    setClientId(newId);
    const cl = clients.find((c) => c.id === newId);
    if (!cl) return;
    const isForeign = cl.state_code === '96' || (cl.country && cl.country.toLowerCase() !== 'india');
    if (isForeign) {
      setSupplyType('export_lut');
      const targetCurr = (cl.default_currency || 'USD').toUpperCase();
      setCurrency(targetCurr);
      setExchangeRate(fxInfo?.rates?.[targetCurr] || lookupFallbackRate(targetCurr));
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
      setExchangeRate(fxInfo?.rates?.[newCurr] || lookupFallbackRate(newCurr));
    }
  };

  const handleIssueDateChange = (val: string) => {
    setIssueDate(val);
    if (val && dueDate < val) {
      setDueDate(addDaysISO(val, business.default_payment_terms || 15));
    }
  };

  const updateItem = (idx: number, patch: Partial<InvoiceItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const pickCatalogItem = (idx: number, catId: number) => {
    if (!catId) {
      updateItem(idx, { catalog_item_id: null });
      return;
    }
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

  const handleItemNameEdit = (idx: number, newName: string) => {
    const it = items[idx];
    // Detach stale catalog link/COGS if user renames a picked catalog item to something unrelated
    const catMatch = it.catalog_item_id ? catalog.find((c) => c.id === it.catalog_item_id) : null;
    const unlink = Boolean(catMatch && catMatch.name.trim().toLowerCase() !== newName.trim().toLowerCase());
    updateItem(
      idx,
      unlink
        ? { item_name: newName, catalog_item_id: null, unit_cost_snapshot: undefined }
        : { item_name: newName }
    );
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
      setError('Please select or add a client first.');
      return;
    }
    if (dueDate < issueDate) {
      setError('Due date cannot be earlier than the issue date.');
      return;
    }
    const validItems = items.filter((i) => i.item_name.trim());
    if (validItems.length === 0) {
      setError('Add at least one line item with a name.');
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
    } catch (e: any) {
      setError(e.message);
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAnother = () => {
    if (onClearEdit) onClearEdit();
    setSavedInvoice(null);
    setResetTick((t) => t + 1);
  };

  const zeroRated = supplyType === 'export_lut' || supplyType === 'exempt';
  const docLabel = docType === 'quote' ? 'Quote' : docType === 'proforma' ? 'Proforma' : 'Invoice';
  const isEditing = Boolean(editingInvoice && editingInvoice.business_id === business.id);

  return (
    <div className="p-4 md:p-6 max-w-[1440px] mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 flex flex-wrap items-center gap-2">
            {isEditing ? `Editing ${editingInvoice!.invoice_number}` : `New ${docLabel}`}
            {isEditing && onClearEdit && (
              <button
                type="button"
                onClick={onClearEdit}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-300"
              >
                <X className="w-3 h-3" /> Start Fresh
              </button>
            )}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tailored for <span className="font-semibold text-blue-700">{config.label}</span> with live preview, GST splits &amp; currency conversion.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            title="Configure UPI ID, LUT ARN & Bank/SWIFT"
          >
            <Settings className="w-3.5 h-3.5" /> Payment Setup
          </button>
          <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 text-xs" role="group" aria-label="PDF layout">
            {[
              { id: 'classic_corporate', label: 'Classic' },
              { id: 'modern_minimal', label: 'Minimal' },
              { id: 'compact_pos', label: 'POS' },
            ].map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() => setTheme(t.id as any)}
                className={`px-3 py-1.5 rounded-md font-medium transition ${theme === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {!savedInvoice && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : isEditing ? 'Save Changes' : `Save ${docLabel}`}
            </button>
          )}
        </div>
      </div>

      {/* Post-save banner (prevents accidental double-saving duplicates!) */}
      {savedInvoice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3">
          <span>
            Saved <b>{savedInvoice.invoice_number}</b> successfully.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadWithAuth(
                  `/api/businesses/${business.id}/invoices/${savedInvoice.id}/pdf?theme=${theme}`,
                  `${savedInvoice.invoice_number}.pdf`
                ).catch((e) => toast.error(e.message))
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('invoices', { q: savedInvoice.invoice_number })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-semibold hover:bg-emerald-100"
              >
                View in Invoices <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleCreateAnother}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" /> Create Another
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">{error}</div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Dynamic Form */}
        <div className="xl:col-span-6 card p-4 sm:p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ib-type" className="block text-[11px] font-semibold text-slate-600 mb-1">Document Type</label>
              <select id="ib-type" value={docType} onChange={(e) => setDocType(e.target.value as any)} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-2 text-xs">
                <option value="invoice">Tax Invoice</option>
                <option value="quote">Quote / Estimate</option>
                <option value="proforma">Proforma Invoice</option>
              </select>
            </div>
            <div>
              <label htmlFor="ib-issue" className="block text-[11px] font-semibold text-slate-600 mb-1">Issue Date</label>
              <input id="ib-issue" type="date" value={issueDate} onChange={(e) => handleIssueDateChange(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="ib-due" className="block text-[11px] font-semibold text-slate-600 mb-1">Due Date</label>
              <input id="ib-due" type="date" min={issueDate} value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="ib-client" className="text-[11px] font-semibold text-slate-600">Client</label>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('clients')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    <UserPlus className="w-3 h-3" /> {clients.length === 0 ? 'Add first client' : 'Manage clients'}
                  </button>
                )}
              </div>
              {clients.length === 0 ? (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  No clients saved yet — click <b>Add first client</b> above to continue.
                </div>
              ) : (
                <select id="ib-client" value={clientId} onChange={(e) => handleSelectClient(Number(e.target.value))} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-2 text-xs">
                  {clients.map((c) => {
                    const isForeign = c.state_code === '96' || (c.country && c.country.toLowerCase() !== 'india');
                    return (
                      <option key={c.id} value={c.id}>
                        {c.company_name || c.name} —{' '}
                        {isForeign
                          ? `${c.country || 'Export'} (${c.default_currency || 'USD'} · 0% LUT)`
                          : `${c.state_code === business.state_code ? 'Same State (CGST+SGST)' : `State ${c.state_code} (IGST)`}`}
                      </option>
                    );
                  })}
                </select>
              )}
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="ib-status" className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
              <select id="ib-status" value={status} onChange={(e) => setStatus(e.target.value as any)} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-2 text-xs">
                <option value="sent">Final (Sent)</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>

          {/* Tax / Export Mode & Multi-Currency Strip */}
          <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-900">
                <Globe className="w-3.5 h-3.5 shrink-0" /> Tax Mode &amp; Currency
                <InfoTip
                  label="About tax modes and exchange rates"
                  text="Domestic GST splits into CGST+SGST (same state) or IGST (other state). Export under LUT charges 0% GST for overseas clients. Live FX rates come from the European Central Bank."
                />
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
                className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] font-semibold px-2.5 py-1 rounded-full bg-white border border-teal-200 text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                title="Refresh live exchange rates from European Central Bank"
              >
                <RefreshCw className={`w-3 h-3 shrink-0 ${loadingFx ? 'animate-spin' : ''}`} />
                {fxInfo?.source === 'frankfurter_ecb' ? `ECB ${fxInfo.date}` : 'Refresh FX'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="ib-supply" className="block text-[10px] font-semibold text-slate-600 mb-1">Tax Mode</label>
                <select
                  id="ib-supply"
                  value={supplyType}
                  onChange={(e) => setSupplyType(e.target.value as any)}
                  className="w-full border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs"
                >
                  <option value="domestic">Domestic GST</option>
                  <option value="export_lut">Export under LUT (0%)</option>
                  <option value="export_igst">Export with IGST</option>
                  <option value="exempt">Tax-Exempt (0%)</option>
                </select>
              </div>
              <div>
                <label htmlFor="ib-curr" className="block text-[10px] font-semibold text-slate-600 mb-1">Currency</label>
                <select
                  id="ib-curr"
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="w-full border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs"
                >
                  {Object.entries(currencies).length > 0
                    ? Object.entries(currencies).map(([code, c]) => (
                        <option key={code} value={code}>
                          {code} ({c.symbol.trim()})
                        </option>
                      ))
                    : ['INR', 'USD', 'EUR', 'GBP'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="ib-fx" className="block text-[10px] font-semibold text-slate-600 mb-1">
                  Rate (1 {currency} = {business.currency})
                </label>
                <input
                  id="ib-fx"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  disabled={currency === business.currency}
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(Number(e.target.value))}
                  className="w-full border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs disabled:bg-slate-100 tabular-nums"
                />
              </div>
            </div>
            {currency !== (business.currency || 'INR').toUpperCase() && supplyType === 'domestic' && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span>Foreign currency selected with <b>Domestic GST</b>. Overseas exports under LUT use 0% GST.</span>
                <button
                  type="button"
                  onClick={() => setSupplyType('export_lut')}
                  className="px-2.5 py-1 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700"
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
                {config.label} Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {config.header_fields.map((hf) => (
                  <div key={hf.key}>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      {hf.label}
                      {hf.key === 'tds_pct' && (
                        <InfoTip
                          label="About TDS"
                          text="Tax Deducted at Source — percentage your client holds back and deposits with the government on your behalf."
                        />
                      )}
                    </label>
                    {hf.type === 'select' ? (
                      <select
                        value={metadata[hf.key] || ''}
                        onChange={(e) => setMetadata({ ...metadata, [hf.key]: e.target.value })}
                        className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Select…</option>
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
              <div className="flex items-center gap-3">
                {catalog.length === 0 && onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('catalog')}
                    className="text-xs text-slate-500 hover:text-blue-600 font-medium"
                  >
                    + Add catalog items
                  </button>
                )}
                <button type="button" onClick={addLine} className="text-xs text-blue-600 hover:underline font-semibold flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </button>
              </div>
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                  <select
                    aria-label={`Pick catalog item for row ${idx + 1}`}
                    value={it.catalog_item_id || ''}
                    onChange={(e) => pickCatalogItem(idx, Number(e.target.value))}
                    className="w-full sm:w-40 border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs shrink-0"
                  >
                    <option value="">Custom item…</option>
                    {catalog.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <div className="flex gap-2 flex-1 min-w-0 items-center">
                    <input
                      value={it.item_name}
                      onChange={(e) => handleItemNameEdit(idx, e.target.value)}
                      placeholder="Item or service name"
                      className="flex-1 min-w-0 border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-medium"
                    />
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 shrink-0"
                        aria-label={`Remove row ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[10px] font-medium text-slate-500 flex items-center">
                      {config.tax_code_label}
                    </label>
                    <input value={it.hsn_sac_code} onChange={(e) => updateItem(idx, { hsn_sac_code: e.target.value })} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-slate-500">Qty</label>
                    <input type="number" min="0.01" step="any" value={it.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs tabular-nums" />
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-slate-500">Unit</label>
                    <input value={it.unit_label} onChange={(e) => updateItem(idx, { unit_label: e.target.value })} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-slate-500">Rate ({currency})</label>
                    <input type="number" min="0" step="0.01" value={it.unit_price} onChange={(e) => updateItem(idx, { unit_price: Number(e.target.value) })} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs tabular-nums" />
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-slate-500">Disc %</label>
                    <input type="number" min="0" max="100" step="0.1" value={it.discount_pct} onChange={(e) => updateItem(idx, { discount_pct: Number(e.target.value) })} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs tabular-nums" />
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-slate-500">Tax %</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      disabled={zeroRated}
                      value={zeroRated ? 0 : it.tax_rate}
                      onChange={(e) => updateItem(idx, { tax_rate: Number(e.target.value) })}
                      className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs disabled:bg-slate-100 tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Cart Discount & Extra Charges */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200">
            <div>
              <label htmlFor="ib-cart-disc" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Overall Discount (%)
              </label>
              <input id="ib-cart-disc" type="number" min="0" max="100" step="0.5" value={cartDiscountPct} onChange={(e) => setCartDiscountPct(Number(e.target.value))} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs tabular-nums" />
            </div>
            {config.extra_charge_fields.map((ef) => (
              <div key={ef.key}>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">{ef.label}</label>
                <input
                  type="number"
                  step="0.01"
                  value={extraCharges[ef.key] || 0}
                  onChange={(e) => setExtraCharges({ ...extraCharges, [ef.key]: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs tabular-nums"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ib-notes" className="block text-[11px] font-semibold text-slate-600 mb-1">Notes</label>
              <textarea id="ib-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs" />
            </div>
            <div>
              <label htmlFor="ib-terms" className="block text-[11px] font-semibold text-slate-600 mb-1">Terms &amp; Conditions</label>
              <textarea id="ib-terms" rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs" />
            </div>
          </div>
        </div>

        {/* RIGHT: Live Preview */}
        <div className="xl:col-span-6 xl:sticky xl:top-6">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold text-slate-700">Live Preview</span>
            <span className="text-[11px]">Layout: <b className="text-slate-900 capitalize">{theme.replace('_', ' ')}</b></span>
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
