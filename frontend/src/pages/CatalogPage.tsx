import React, { useEffect, useState } from 'react';
import { AlertCircle, Download, Pencil, Plus, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, downloadWithAuth, formatINR } from '../api';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { InfoTip } from '../components/ui/InfoTip';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile, CatalogItem } from '../types';

interface Props {
  business: BusinessProfile;
  initialQuery?: string;
  initialLowStockOnly?: boolean;
}

const emptyForm = () => ({
  sku_or_code: '',
  hsn_sac_code: '',
  name: '',
  category: 'General',
  item_type: 'product',
  unit_price: 1000,
  unit_cost_cogs: 650,
  default_tax_rate: 18,
  stock_qty: 20,
  reorder_level: 5,
});

export const CatalogPage: React.FC<Props> = ({ business, initialQuery, initialLowStockOnly }) => {
  const toast = useToast();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [q, setQ] = useState(initialQuery || '');
  const [appliedQ, setAppliedQ] = useState(initialQuery || '');
  const [lowStockOnly, setLowStockOnly] = useState(Boolean(initialLowStockOnly));
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const load = (queryText = appliedQ, lowFlag = lowStockOnly) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (lowFlag) params.set('low_stock_only', 'true');
    if (queryText.trim()) params.set('q', queryText.trim());
    apiFetch<CatalogItem[]>(`/api/businesses/${business.id}/catalog?${params.toString()}`, { skipCache: true })
      .then(setItems)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setShowForm(false);
    setEditingId(null);
    const initQ = initialQuery || '';
    const initLow = Boolean(initialLowStockOnly);
    setQ(initQ);
    setAppliedQ(initQ);
    setLowStockOnly(initLow);
    load(initQ, initLow);
  }, [business.id, initialQuery, initialLowStockOnly]);

  const openEdit = (it: CatalogItem) => {
    setEditingId(it.id);
    setForm({
      sku_or_code: it.sku_or_code || '',
      hsn_sac_code: it.hsn_sac_code || '',
      name: it.name || '',
      category: it.category || 'General',
      item_type: it.item_type || 'product',
      unit_price: it.unit_price || 0,
      unit_cost_cogs: it.unit_cost_cogs || 0,
      default_tax_rate: it.default_tax_rate ?? 18,
      stock_qty: it.stock_qty || 0,
      reorder_level: it.reorder_level || 5,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId != null) {
        await apiFetch(`/api/businesses/${business.id}/catalog/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        toast.success(`Updated "${form.name}".`);
      } else {
        await apiFetch(`/api/businesses/${business.id}/catalog`, {
          method: 'POST',
          body: JSON.stringify(form),
        });
        toast.success(`Added "${form.name}".`);
      }
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
      load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/businesses/${business.id}/catalog/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Item deleted.');
      setDeleteTarget(null);
      load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    try {
      const res = await apiFetch(`/api/businesses/${business.id}/catalog/import-csv`, { method: 'POST', body: fd });
      toast.success(`Imported ${res.imported} item(s)${res.skipped ? ` (${res.skipped} skipped)` : ''}.`);
      load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Catalog &amp; Stock</h1>
          <p className="text-xs text-slate-500 mt-0.5">Track selling prices, item cost (for margins), HSN/SAC codes, and reorder alerts.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !lowStockOnly;
              setLowStockOnly(next);
              load(appliedQ, next);
            }}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border transition ${
              lowStockOnly ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {lowStockOnly ? 'Low Stock Only ✓' : 'Low Stock'}
          </button>
          <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50">
            <Upload className="w-3.5 h-3.5" /> Import CSV
            <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() =>
              downloadWithAuth(`/api/businesses/${business.id}/catalog/export.csv`, 'invoiq_catalog.csv').catch((e) =>
                toast.error(e.message)
              )
            }
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm(emptyForm());
              setShowForm(!showForm);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="card p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm text-slate-900">{editingId != null ? 'Edit Catalog Item' : 'Add Catalog Item'}</h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
              className="p-1 rounded hover:bg-slate-100 text-slate-500"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="cat-name" className="block text-[11px] font-semibold text-slate-600 mb-1">Item / Service Name *</label>
              <input id="cat-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Bluetooth Speaker" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cat-sku" className="block text-[11px] font-semibold text-slate-600 mb-1">SKU / Code</label>
              <input id="cat-sku" value={form.sku_or_code} onChange={(e) => setForm({ ...form, sku_or_code: e.target.value })} placeholder="Optional" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cat-hsn" className="block text-[11px] font-semibold text-slate-600 mb-1">HSN / SAC</label>
              <input id="cat-hsn" value={form.hsn_sac_code} onChange={(e) => setForm({ ...form, hsn_sac_code: e.target.value })} placeholder="e.g., 8518" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cat-grp" className="block text-[11px] font-semibold text-slate-600 mb-1">Category</label>
              <input id="cat-grp" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cat-type" className="block text-[11px] font-semibold text-slate-600 mb-1">Type</label>
              <select id="cat-type" value={form.item_type} onChange={(e) => setForm({ ...form, item_type: e.target.value })} className="w-full border border-slate-300 bg-white rounded-lg px-3 py-2">
                <option value="product">Product</option>
                <option value="service">Service</option>
                <option value="part">Part</option>
                <option value="labor">Labor</option>
                <option value="plan">Plan</option>
              </select>
            </div>
            <div>
              <label htmlFor="cat-price" className="block text-[11px] font-semibold text-slate-600 mb-1">Selling Price</label>
              <input id="cat-price" type="number" step="0.01" min="0" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5 tabular-nums" />
            </div>
            <div>
              <label htmlFor="cat-cost" className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center">
                Item Cost
                <InfoTip label="About item cost" text="Your cost to buy or deliver 1 unit (COGS). InvoIQ uses this to compute real profit margins automatically." />
              </label>
              <input id="cat-cost" type="number" step="0.01" min="0" value={form.unit_cost_cogs} onChange={(e) => setForm({ ...form, unit_cost_cogs: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5 tabular-nums" />
            </div>
            <div>
              <label htmlFor="cat-tax" className="block text-[11px] font-semibold text-slate-600 mb-1">Default Tax %</label>
              <input id="cat-tax" type="number" step="0.5" min="0" max="100" value={form.default_tax_rate} onChange={(e) => setForm({ ...form, default_tax_rate: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5 tabular-nums" />
            </div>
            <div>
              <label htmlFor="cat-stock" className="block text-[11px] font-semibold text-slate-600 mb-1">Stock Qty</label>
              <input id="cat-stock" type="number" step="1" min="0" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5 tabular-nums" />
            </div>
            <div>
              <label htmlFor="cat-reorder" className="block text-[11px] font-semibold text-slate-600 mb-1">Low-Stock Alert At</label>
              <input id="cat-reorder" type="number" step="1" min="0" value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5 tabular-nums" />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={saving} className="w-full bg-blue-600 text-white rounded-lg font-semibold py-2 hover:bg-blue-700 disabled:opacity-60">
                {saving ? 'Saving…' : editingId != null ? 'Update Item' : 'Save Item'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2 max-w-lg mb-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setAppliedQ(q);
                  load(q, lowStockOnly);
                }
              }}
              placeholder="Search name, SKU, or category…"
              className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setAppliedQ(q);
              load(q, lowStockOnly);
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
          >
            Search
          </button>
          {(appliedQ || lowStockOnly) && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                setAppliedQ('');
                setLowStockOnly(false);
                load('', false);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50"
            >
              <RotateCcw className="w-3 h-3" /> Clear
            </button>
          )}
        </div>

        {loading ? (
          <TableSkeleton rows={6} />
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">No catalog items found.</div>
        ) : (
          <div className="iq-table-wrap">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">Item / SKU</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">HSN/SAC</th>
                  <th className="py-2.5 px-3 text-right">Price</th>
                  <th className="py-2.5 px-3 text-right">Cost</th>
                  <th className="py-2.5 px-3 text-right">Margin</th>
                  <th className="py-2.5 px-3 text-right">Stock</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {items.map((it) => {
                  const margin = it.unit_price > 0 ? ((it.unit_price - it.unit_cost_cogs) / it.unit_price) * 100 : 0;
                  const isLow = (it.item_type === 'product' || it.item_type === 'part') && it.stock_qty <= it.reorder_level;
                  return (
                    <tr key={it.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <div className="font-bold text-slate-900">{it.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {it.sku_or_code || 'NO-SKU'} &middot; {it.item_type}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{it.category}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">{it.hsn_sac_code || '-'}</td>
                      <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">{formatINR(it.unit_price, business.currency)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-500 whitespace-nowrap">{formatINR(it.unit_cost_cogs, business.currency)}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span className={`font-bold ${margin < 18 ? 'text-red-600' : 'text-emerald-700'}`}>{margin.toFixed(1)}%</span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {it.item_type === 'service' || it.item_type === 'plan' || it.item_type === 'labor' ? (
                          <span className="text-slate-400 capitalize">{it.item_type}</span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-[10px]">
                            <AlertCircle className="w-3 h-3" /> {it.stock_qty} Low
                          </span>
                        ) : (
                          <span className="font-semibold text-slate-800">{it.stock_qty}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(it)}
                            className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                            title="Edit item"
                            aria-label={`Edit ${it.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(it)}
                            className="p-1.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                            title="Delete item"
                            aria-label={`Delete ${it.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget != null}
        title={`Delete "${deleteTarget?.name}"?`}
        message="Existing invoices keep their historical price and description snapshot."
        confirmLabel="Delete Item"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
