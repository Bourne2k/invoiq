import React, { useEffect, useState } from 'react';
import { Download, FilePlus2, Globe, Pencil, Plus, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, downloadWithAuth, formatINR } from '../api';
import { NavIntent } from '../components/CommandPalette';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile, Client, CurrencySpec } from '../types';

interface Props {
  business: BusinessProfile;
  states: Record<string, string>;
  currencies: Record<string, CurrencySpec>;
  initialQuery?: string;
  onNavigate?: (page: string, intent?: NavIntent) => void;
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

export const ClientsPage: React.FC<Props> = ({ business, states, currencies, initialQuery, onNavigate }) => {
  const toast = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [q, setQ] = useState(initialQuery || '');
  const [appliedQ, setAppliedQ] = useState(initialQuery || '');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState(() => emptyForm(business.state_code));

  const load = (queryText = appliedQ) => {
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
    const init = initialQuery || '';
    setQ(init);
    setAppliedQ(init);
    load(init);
  }, [business.id, initialQuery]);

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
      load(appliedQ);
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
      await apiFetch(`/api/businesses/${business.id}/clients/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Client deleted.');
      setDeleteTarget(null);
      load(appliedQ);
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
      const res = await apiFetch(`/api/businesses/${business.id}/clients/import-csv`, { method: 'POST', body: fd });
      toast.success(`Imported ${res.imported} client(s)${res.skipped ? ` (${res.skipped} skipped)` : ''}.`);
      load(appliedQ);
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
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Clients</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Save Indian GST and overseas export customers for quick invoicing.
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
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> Add Client
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="card p-5 space-y-4 text-xs">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="cl-name" className="block text-[11px] font-semibold text-slate-600 mb-1">Contact Name *</label>
              <input id="cl-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Aarav Mehta" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cl-co" className="block text-[11px] font-semibold text-slate-600 mb-1">Company Name</label>
              <input id="cl-co" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} placeholder="Mehta Tech Mart" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cl-email" className="block text-[11px] font-semibold text-slate-600 mb-1">Email</label>
              <input id="cl-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="billing@company.com" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cl-phone" className="block text-[11px] font-semibold text-slate-600 mb-1">Phone / WhatsApp</label>
              <input id="cl-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cl-state" className="block text-[11px] font-semibold text-slate-600 mb-1">State / Export</label>
              <select id="cl-state" value={form.state_code} onChange={(e) => handleStateChange(e.target.value)} className="w-full border border-slate-300 bg-white rounded-lg px-3 py-2">
                {Object.entries(states)
                  .sort((a, b) => (a[0] === '96' ? 1 : b[0] === '96' ? -1 : a[1].localeCompare(b[1])))
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v} ({k})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="cl-country" className="block text-[11px] font-semibold text-slate-600 mb-1">Country</label>
              <input id="cl-country" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cl-curr" className="block text-[11px] font-semibold text-slate-600 mb-1">Default Currency</label>
              <select id="cl-curr" value={form.default_currency} onChange={(e) => setForm({ ...form, default_currency: e.target.value })} className="w-full border border-slate-300 bg-white rounded-lg px-3 py-2">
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
            </div>
            <div>
              <label htmlFor="cl-tax" className="block text-[11px] font-semibold text-slate-600 mb-1">GSTIN / VAT / Tax ID</label>
              <input id="cl-tax" value={form.tax_id} onChange={(e) => setForm({ ...form, tax_id: e.target.value.toUpperCase() })} placeholder="Optional" className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cl-addr" className="block text-[11px] font-semibold text-slate-600 mb-1">Billing Address</label>
              <input id="cl-addr" value={form.billing_address} onChange={(e) => setForm({ ...form, billing_address: e.target.value })} placeholder="Street, City, PIN" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="cl-limit" className="block text-[11px] font-semibold text-slate-600 mb-1">Credit Limit</label>
              <input id="cl-limit" type="number" min="0" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-2 tabular-nums" />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={saving} className="w-full bg-blue-600 text-white rounded-lg font-semibold py-2 hover:bg-blue-700 disabled:opacity-60">
                {saving ? 'Saving…' : editingId != null ? 'Update Client' : 'Save Client'}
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
                  load(q);
                }
              }}
              placeholder="Search name, company, or email…"
              className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setAppliedQ(q);
              load(q);
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
          >
            Search
          </button>
          {appliedQ && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                setAppliedQ('');
                load('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50"
            >
              <RotateCcw className="w-3 h-3" /> Clear
            </button>
          )}
        </div>

        {loading ? (
          <TableSkeleton rows={6} />
        ) : clients.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No clients found. Click <b>Add Client</b> or import a CSV to get started.
          </div>
        ) : (
          <div className="iq-table-wrap">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-3">Company / Contact</th>
                  <th className="py-2.5 px-3">Email &amp; Phone</th>
                  <th className="py-2.5 px-3">Tax Mode</th>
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
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {isForeign ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-800">
                            <Globe className="w-3 h-3" /> {c.country || 'Export'} ({c.default_currency || 'USD'} &middot; LUT 0%)
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              c.state_code === business.state_code ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {states[c.state_code] || `State ${c.state_code}`} ({c.state_code === business.state_code ? 'CGST+SGST' : 'IGST'})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">{c.tax_id || '-'}</td>
                      <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">{formatINR(c.credit_limit, c.default_currency || business.currency)}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex justify-end gap-1">
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('builder', { clientId: c.id })}
                              className="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold inline-flex items-center gap-1"
                              title={`Create invoice for ${c.company_name || c.name}`}
                            >
                              <FilePlus2 className="w-3.5 h-3.5" /> Invoice
                            </button>
                          )}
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
                            onClick={() => setDeleteTarget(c)}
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

      <ConfirmDialog
        open={deleteTarget != null}
        title={`Delete ${deleteTarget?.company_name || deleteTarget?.name}?`}
        message="Clients with existing invoices cannot be deleted until their invoices are removed."
        confirmLabel="Delete Client"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
