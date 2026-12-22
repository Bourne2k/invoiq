import React, { useEffect, useState } from 'react';
import { AlertCircle, Download, Plus, Upload } from 'lucide-react';
import { apiFetch, downloadWithAuth, formatINR } from '../api';
import { BusinessProfile, CatalogItem } from '../types';

interface Props {
  business: BusinessProfile;
}

export const CatalogPage: React.FC<Props> = ({ business }) => {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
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

  const load = () => {
    apiFetch<CatalogItem[]>(`/api/businesses/${business.id}/catalog?low_stock_only=${lowStockOnly}`).then(setItems);
  };

  useEffect(() => {
    load();
  }, [business.id, lowStockOnly]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(`/api/businesses/${business.id}/catalog`, {
      method: 'POST',
      body: JSON.stringify(form),
    });
    setShowAdd(false);
    load();
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    await apiFetch(`/api/businesses/${business.id}/catalog/import-csv`, { method: 'POST', body: fd });
    load();
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Catalog, COGS & Inventory</h1>
          <p className="text-xs text-slate-500">Track unit pricing, COGS for margin analytics, HSN/SAC codes, and real-time stock alerts.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setLowStockOnly(!lowStockOnly)}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border ${lowStockOnly ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700 border-slate-200'}`}
          >
            {lowStockOnly ? 'Showing Low Stock' : 'Filter Low Stock'}
          </button>
          <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold">
            <Upload className="w-3.5 h-3.5" /> Import CSV
            <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
          </label>
          <button
            onClick={() => downloadWithAuth(`/api/businesses/${business.id}/catalog/export.csv`, 'invoiq_catalog.csv')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button onClick={() => setShowAdd(!showAdd)} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleCreate} className="card p-5 grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
          <input required placeholder="Item Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 col-span-2" />
          <input placeholder="SKU" value={form.sku_or_code} onChange={(e) => setForm({ ...form, sku_or_code: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input placeholder="HSN / SAC" value={form.hsn_sac_code} onChange={(e) => setForm({ ...form, hsn_sac_code: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input type="number" placeholder="Unit Price" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input type="number" placeholder="COGS" value={form.unit_cost_cogs} onChange={(e) => setForm({ ...form, unit_cost_cogs: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input type="number" placeholder="Tax %" value={form.default_tax_rate} onChange={(e) => setForm({ ...form, default_tax_rate: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input type="number" placeholder="Stock Qty" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <button type="submit" className="bg-blue-600 text-white rounded-lg font-semibold py-2">Save Item</button>
        </form>
      )}

      <div className="card overflow-hidden">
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
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it) => {
                const margin = it.unit_price > 0 ? ((it.unit_price - it.unit_cost_cogs) / it.unit_price) * 100 : 0;
                const isLow = it.item_type === 'product' && it.stock_qty <= it.reorder_level;
                return (
                  <tr key={it.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-bold text-slate-900">{it.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{it.sku_or_code} &middot; {it.item_type}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{it.category}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{it.hsn_sac_code}</td>
                    <td className="py-2.5 px-4 text-right font-semibold">{formatINR(it.unit_price, business.currency)}</td>
                    <td className="py-2.5 px-4 text-right text-slate-500">{formatINR(it.unit_cost_cogs, business.currency)}</td>
                    <td className="py-2.5 px-4 text-right">
                      <span className={`font-bold ${margin < 18 ? 'text-red-600' : 'text-emerald-700'}`}>{margin.toFixed(1)}%</span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {it.item_type === 'service' ? (
                        <span className="text-slate-400">Service</span>
                      ) : isLow ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-[10px]">
                          <AlertCircle className="w-3 h-3" /> {it.stock_qty} (Low)
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-800">{it.stock_qty}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
