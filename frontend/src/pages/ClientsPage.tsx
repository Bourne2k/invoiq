import React, { useEffect, useState } from 'react';
import { Download, Globe, Plus, Search, Upload } from 'lucide-react';
import { apiFetch, downloadWithAuth, formatINR } from '../api';
import { BusinessProfile, Client, CurrencySpec } from '../types';

interface Props {
  business: BusinessProfile;
  states: Record<string, string>;
  currencies: Record<string, CurrencySpec>;
}

export const ClientsPage: React.FC<Props> = ({ business, states, currencies }) => {
  const [clients, setClients] = useState<Client[]>([]);
  const [q, setQ] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    name: '',
    company_name: '',
    email: '',
    phone: '',
    country: 'India',
    state_code: business.state_code || '24',
    default_currency: 'INR',
    tax_id: '',
    billing_address: '',
    credit_limit: 100000,
  });

  const load = () => {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    apiFetch<Client[]>(`/api/businesses/${business.id}/clients${qs}`).then(setClients);
  };

  useEffect(() => {
    load();
  }, [business.id]);

  const handleStateChange = (newState: string) => {
    if (newState === '96') {
      setForm({
        ...form,
        state_code: '96',
        country: form.country === 'India' ? 'United States' : form.country,
        default_currency: form.default_currency === 'INR' ? 'USD' : form.default_currency,
      });
    } else {
      setForm({ ...form, state_code: newState, country: 'India', default_currency: 'INR' });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(`/api/businesses/${business.id}/clients`, {
      method: 'POST',
      body: JSON.stringify(form),
    });
    setShowAdd(false);
    setForm({
      name: '',
      company_name: '',
      email: '',
      phone: '',
      country: 'India',
      state_code: business.state_code || '24',
      default_currency: 'INR',
      tax_id: '',
      billing_address: '',
      credit_limit: 100000,
    });
    load();
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    await apiFetch(`/api/businesses/${business.id}/clients/import-csv`, { method: 'POST', body: fd });
    load();
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Clients & Customer Directory</h1>
          <p className="text-xs text-slate-500">
            Manage domestic GST (CGST/SGST vs IGST) and international export clients (0% LUT / multi-currency).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50">
            <Upload className="w-3.5 h-3.5" /> Import CSV
            <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
          </label>
          <button
            onClick={() => downloadWithAuth(`/api/businesses/${business.id}/clients/export.csv`, 'invoiq_clients.csv')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button onClick={() => setShowAdd(!showAdd)} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
            <Plus className="w-3.5 h-3.5" /> Add Client
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleCreate} className="card p-5 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <input required placeholder="Contact Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input placeholder="Company Name" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input placeholder="Phone / WhatsApp" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <select value={form.state_code} onChange={(e) => handleStateChange(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2">
            {Object.entries(states).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
          </select>
          <input placeholder="Country (e.g. India, United States)" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <select value={form.default_currency} onChange={(e) => setForm({ ...form, default_currency: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2">
            {Object.entries(currencies).length > 0
              ? Object.entries(currencies).map(([code, c]) => (
                  <option key={code} value={code}>{code} — {c.name}</option>
                ))
              : ['INR', 'USD', 'EUR', 'GBP'].map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
          <input placeholder="GSTIN / VAT / EIN Tax ID" value={form.tax_id} onChange={(e) => setForm({ ...form, tax_id: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <input placeholder="Billing Address" value={form.billing_address} onChange={(e) => setForm({ ...form, billing_address: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 md:col-span-2" />
          <input type="number" placeholder="Credit Limit" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-3 py-2" />
          <button type="submit" className="bg-blue-600 text-white rounded-lg font-semibold py-2">Save Client</button>
        </form>
      )}

      <div className="card p-4">
        <div className="relative max-w-md mb-4">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search clients by name, company, or email..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Company / Contact</th>
                <th className="py-2.5 px-3">Email & Phone</th>
                <th className="py-2.5 px-3">Jurisdiction & Tax Mode</th>
                <th className="py-2.5 px-3">Tax ID</th>
                <th className="py-2.5 px-3 text-right">Credit Limit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clients.map((c) => {
                const isForeign = c.state_code === '96' || (c.country && c.country.toLowerCase() !== 'india');
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{c.company_name || c.name}</div>
                      <div className="text-[11px] text-slate-500">{c.name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      <div>{c.email}</div>
                      <div className="text-[11px] text-slate-400">{c.phone}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {isForeign ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-800">
                          <Globe className="w-3 h-3" /> {c.country || 'Export'} ({c.default_currency || 'USD'} &middot; 0% LUT)
                        </span>
                      ) : (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${c.state_code === business.state_code ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'}`}>
                          State {c.state_code} ({c.state_code === business.state_code ? 'CGST+SGST' : 'IGST'})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{c.tax_id || '-'}</td>
                    <td className="py-2.5 px-3 text-right font-semibold">{formatINR(c.credit_limit, c.default_currency || business.currency)}</td>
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
