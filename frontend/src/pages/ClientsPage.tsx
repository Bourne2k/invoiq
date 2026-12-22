import React, { useEffect, useState } from 'react';
import { Download, Globe, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, downloadWithAuth, formatINR } from '../api';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile, Client, CurrencySpec } from '../types';

interface Props {
  business: BusinessProfile;
  states: Record<string, string>;
  currencies: Record<string, CurrencySpec>;
}

const emptyForm = (stateCode: string) => ({
  name: '',
  company_name: '',
  email: '',
  phone: '',
  country: 'India',
  state_code: stateCode || '24',
  default_currency: 'INR',
  tax_id: '',
  billing_address: '',
  credit_limit: 100000,
});

export const ClientsPage: React.FC<Props> = ({ business, states, currencies }) => {
  const toast = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [q, setQ] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => emptyForm(business.state_code));

  const load = (queryText = q) => {
    setLoading(true);
    const qs = queryText.trim() ? `?q=${encodeURIComponent(queryText.trim())}` : '';
    apiFetch<Client[]>(`/api/businesses/${business.id}/clients${qs}`, { skipCache: true })
      .then(setClients)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm(business.state_code));
    load('');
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

  const openEdit = (c: Client) => {
    setEditingId(c.id);
    setForm({
      name: c.name || '',
      company_name: c.company_name || '',
      email: c.email || '',
      phone: c.phone || '',
      country: c.country || 'India',
      state_code: c.state_code || business.state_code || '24',
      default_currency: c.default_currency || 'INR',
      tax_id: c.tax_id || '',
      billing_address: c.billing_address || '',
      credit_limit: c.credit_limit || 0,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId != null) {
        await apiFetch(`/api/businesses/${business.id}/clients/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        toast.success(`Updated client "${form.company_name || form.name}".`);
      } else {
        await apiFetch(`/api/businesses/${business.id}/clients`, {
          method: 'POST',
          body: JSON.stringify(form),
        });
        toast.success(`Added client "${form.company_name || form.name}".`);
      }
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm(business.state_code));
      load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Client) => {
    if (!window.confirm(`Delete client "${c.company_name || c.name}"?`)) return;
    try {
      await apiFetch(`/api/businesses/${business.id}/clients/${c.id}`, { method: 'DELETE' });
      toast.success('Client deleted.');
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
      const res = await apiFetch(`/api/businesses/${business.id}/clients/import-csv`, { method: 'POST', body: fd });
      toast.success(`Imported ${res.imported} client(s).`);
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
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Clients &amp; Customer Directory</h1>
          <p className="text-xs text-slate-500">
            Manage domestic GST (CGST/SGST vs IGST) and international export clients (0% LUT / multi-currency).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50">
            <Upload className="w-3.5 h-3.5" /> Import CSV
            <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() =>
              downloadWithAuth(`/api/businesses/${business.id}/clients/export.csv`, 'invoiq_clients.csv').catch((e) =>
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
              setForm(emptyForm(business.state_code));
              setShowForm(!showForm);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Client
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="card p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm text-slate-900">{editingId != null ? 'Edit Client' : 'Add New Client'}</h2>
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
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input required placeholder="Contact Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <input placeholder="Company Name" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <input placeholder="Phone / WhatsApp" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <select value={form.state_code} onChange={(e) => handleStateChange(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2">
              {Object.entries(states).map(([k, v]) => (
                <option key={k} value={k}>
                  {k} — {v}
                </option>
              ))}
            </select>
            <input placeholder="Country" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <select value={form.default_currency} onChange={(e) => setForm({ ...form, default_currency: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2">
              {Object.entries(currencies).length > 0
                ? Object.entries(currencies).map(([code, c]) => (
                    <option key={code} value={code}>
                      {code} — {c.name}
                    </option>
                  ))
                : ['INR', 'USD', 'EUR', 'GBP'].map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
            </select>
            <input placeholder="GSTIN / VAT / EIN Tax ID" value={form.tax_id} onChange={(e) => setForm({ ...form, tax_id: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 font-mono" />
            <input placeholder="Billing Address" value={form.billing_address} onChange={(e) => setForm({ ...form, billing_address: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 md:col-span-2" />
            <input type="number" min="0" placeholder="Credit Limit" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <button type="submit" disabled={saving} className="bg-blue-600 text-white rounded-lg font-semibold py-2 hover:bg-blue-700 disabled:opacity-60">
              {saving ? 'Saving...' : editingId != null ? 'Update Client' : 'Save Client'}
            </button>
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
              placeholder="Search clients by name, company, or email..."
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <button type="button" onClick={() => load()} className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700">
            Search
          </button>
        </div>

        {loading ? (
          <TableSkeleton rows={6} />
        ) : clients.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No clients found. Click <b>Add Client</b> or import a CSV to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-3">Company / Contact</th>
                  <th className="py-2.5 px-3">Email &amp; Phone</th>
                  <th className="py-2.5 px-3">Jurisdiction &amp; Tax Mode</th>
                  <th className="py-2.5 px-3">Tax ID</th>
                  <th className="py-2.5 px-3 text-right">Credit Limit</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {clients.map((c) => {
                  const isForeign = c.state_code === '96' || (c.country && c.country.toLowerCase() !== 'india');
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{c.company_name || c.name}</div>
                        <div className="text-[11px] text-slate-500">{c.name}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div>{c.email || '-'}</div>
                        <div className="text-[11px] text-slate-400">{c.phone}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        {isForeign ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-800">
                            <Globe className="w-3 h-3" /> {c.country || 'Export'} ({c.default_currency || 'USD'} &middot; 0% LUT)
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              c.state_code === business.state_code ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            State {c.state_code} ({c.state_code === business.state_code ? 'CGST+SGST' : 'IGST'})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{c.tax_id || '-'}</td>
                      <td className="py-2.5 px-3 text-right font-semibold">{formatINR(c.credit_limit, c.default_currency || business.currency)}</td>
                      <td className="py-2.5 px-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                            title="Edit client"
                            aria-label={`Edit ${c.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(c)}
                            className="p-1.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                            title="Delete client"
                            aria-label={`Delete ${c.name}`}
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
