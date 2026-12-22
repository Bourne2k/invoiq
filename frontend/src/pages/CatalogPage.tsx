import React, { useEffect, useState } from 'react';
import { AlertCircle, Download, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, downloadWithAuth, formatINR } from '../api';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile, CatalogItem } from '../types';

interface Props {
  business: BusinessProfile;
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

export const CatalogPage: React.FC<Props> = ({ business }) => {
  const toast = useToast();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [q, setQ] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const load = (queryText = q) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (lowStockOnly) params.set('low_stock_only', 'true');
    if (queryText.trim()) params.set('q', queryText.trim());
    apiFetch<CatalogItem[]>(`/api/businesses/${business.id}/catalog?${params.toString()}`, { skipCache: true })
      .then(setItems)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [business.id, lowStockOnly]);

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

  const handleDelete = async (it: CatalogItem) => {
    if (!window.confirm(`Delete catalog item "${it.name}"?`)) return;
    try {
      await apiFetch(`/api/businesses/${business.id}/catalog/${it.id}`, { method: 'DELETE' });
      toast.success('Item deleted.');
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    try {
      const res = await apiFetch(`/api/businesses/${business.id}/catalog/import-csv`, { method: 'POST', body: fd });
      toast.success(`Imported ${res.imported} catalog item(s).`);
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
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Catalog, COGS &amp; Inventory</h1>
          <p className="text-xs text-slate-500">Track unit pricing, COGS for margin analytics, HSN/SAC codes, and real-time stock alerts.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLowStockOnly(!lowStockOnly)}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
              lowStockOnly ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {lowStockOnly ? 'Showing Low Stock' : 'Filter Low Stock'}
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
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="card p-5 space-y-3 text-xs">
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
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <input required placeholder="Item Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 col-span-2" />
            <input placeholder="SKU" value={form.sku_or_code} onChange={(e) => setForm({ ...form, sku_or_code: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <input placeholder="HSN / SAC" value={form.hsn_sac_code} onChange={(e) => setForm({ ...form, hsn_sac_code: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <select value={form.item_type} onChange={(e) => setForm({ ...form, item_type: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2">
              <option value="product">Product</option>
              <option value="service">Service</option>
              <option value="part">Part</option>
              <option value="labor">Labor</option>
              <option value="plan">Plan</option>
            </select>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Unit Price</label>
              <input type="number" step="0.01" min="0" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">COGS</label>
              <input type="number" step="0.01" min="0" value={form.unit_cost_cogs} onChange={(e) => setForm({ ...form, unit_cost_cogs: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Tax %</label>
              <input type="number" step="0.5" min="0" max="100" value={form.default_tax_rate} onChange={(e) => setForm({ ...form, default_tax_rate: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Stock Qty</label>
              <input type="number" step="1" min="0" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Reorder Level</label>
              <input type="number" step="1" min="0" value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-1.5" />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={saving} className="w-full bg-blue-600 text-white rounded-lg font-semibold py-2 hover:bg-blue-700 disabled:opacity-60">
                {saving ? 'Saving...' : editingId != null ? 'Update Item' : 'Save Item'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="card p-4">
        <div className="flex items-center gap-2 max-w-md mb-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="Search items by name, SKU, or category..."
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <button type="button" onClick={() => load()} className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700">
            Search
          </button>
        </div>

        {loading ? (
          <TableSkeleton rows={6} />
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">No catalog items found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">SKU / Name</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">HSN/SAC</th>
                  <th className="py-2.5 px-4 text-right">Unit Price</th>
                  <th className="py-2.5 px-4 text-right">COGS</th>
                  <th className="py-2.5 px-4 text-right">Margin %</th>
                  <th className="py-2.5 px-4 text-right">Stock</th>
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
                          {it.sku_or_code} &middot; {it.item_type}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{it.category}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{it.hsn_sac_code}</td>
                      <td className="py-2.5 px-4 text-right font-semibold">{formatINR(it.unit_price, business.currency)}</td>
                      <td className="py-2.5 px-4 text-right text-slate-500">{formatINR(it.unit_cost_cogs, business.currency)}</td>
                      <td className="py-2.5 px-4 text-right">
                        <span className={`font-bold ${margin < 18 ? 'text-red-600' : 'text-emerald-700'}`}>{margin.toFixed(1)}%</span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {it.item_type === 'service' || it.item_type === 'plan' || it.item_type === 'labor' ? (
                          <span className="text-slate-400 capitalize">{it.item_type}</span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-[10px]">
                            <AlertCircle className="w-3 h-3" /> {it.stock_qty} (Low)
                          </span>
                        ) : (
                          <span className="font-semibold text-slate-800">{it.stock_qty}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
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
                            onClick={() => handleDelete(it)}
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
    </div>
  );
};
