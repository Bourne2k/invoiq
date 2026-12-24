import React, { useEffect, useState } from 'react';
import { History, Pause, Play, Plus, Repeat, Trash2, X } from 'lucide-react';
import { apiFetch, formatINR } from '../api';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile, Client, RecurringSchedule } from '../types';
import { formatDateTimeLocal, todayISO } from '../utils/format';

interface Props {
  business: BusinessProfile;
}

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  CREATE_INVOICE: { label: 'Created Invoice', color: 'bg-blue-100 text-blue-800' },
  UPDATE_INVOICE: { label: 'Updated Invoice', color: 'bg-sky-100 text-sky-800' },
  DELETE_INVOICE: { label: 'Deleted Invoice', color: 'bg-rose-100 text-rose-800' },
  CREATE_CREDIT_NOTE: { label: 'Issued Credit Note', color: 'bg-rose-100 text-rose-800' },
  DELETE_CREDIT_NOTE: { label: 'Deleted Credit Note', color: 'bg-rose-100 text-rose-800' },
  CONVERT_TO_INVOICE: { label: 'Converted Quote', color: 'bg-teal-100 text-teal-800' },
  RECORD_PAYMENT: { label: 'Payment Recorded', color: 'bg-emerald-100 text-emerald-800' },
  VOID_PAYMENT: { label: 'Payment Voided', color: 'bg-amber-100 text-amber-800' },
  CREATE_CLIENT: { label: 'Added Client', color: 'bg-indigo-100 text-indigo-800' },
  IMPORT_CLIENTS_CSV: { label: 'Imported Clients', color: 'bg-indigo-100 text-indigo-800' },
  CREATE_CATALOG_ITEM: { label: 'Added Item', color: 'bg-slate-200 text-slate-800' },
  IMPORT_CATALOG_CSV: { label: 'Imported Catalog', color: 'bg-slate-200 text-slate-800' },
  CREATE_BUSINESS: { label: 'Created Business', color: 'bg-blue-100 text-blue-800' },
  UPDATE_BUSINESS: { label: 'Updated Settings', color: 'bg-slate-200 text-slate-800' },
  CREATE_RECURRING: { label: 'Added Schedule', color: 'bg-teal-100 text-teal-800' },
  UPDATE_RECURRING: { label: 'Updated Schedule', color: 'bg-slate-200 text-slate-800' },
  DELETE_RECURRING: { label: 'Deleted Schedule', color: 'bg-rose-100 text-rose-800' },
  RUN_RECURRING_INVOICE: { label: 'Auto-Billed Invoice', color: 'bg-emerald-100 text-emerald-800' },
};

function summarizeLog(detailsJson: string, fallbackCurrency: string): string {
  try {
    const d = JSON.parse(detailsJson || '{}');
    const parts: string[] = [];
    if (d.invoice_number) parts.push(d.invoice_number);
    if (d.credit_note_number) parts.push(`${d.credit_note_number} against ${d.parent_invoice_number || ''}`);
    if (d.new_invoice_number) parts.push(`→ ${d.new_invoice_number}`);
    if (d.name) parts.push(d.name);
    if (d.client) parts.push(d.client);
    if (d.amount != null) parts.push(formatINR(Number(d.amount), d.currency || fallbackCurrency));
    if (d.grand_total != null && d.amount == null) parts.push(formatINR(Number(d.grand_total), d.currency || fallbackCurrency));
    if (d.voided_amount != null) parts.push(`Voided ${formatINR(Number(d.voided_amount), fallbackCurrency)}`);
    if (d.method) parts.push(`via ${d.method}`);
    if (d.status) parts.push(`(${d.status})`);
    if (d.imported != null) parts.push(`${d.imported} imported${d.skipped ? `, ${d.skipped} skipped` : ''}`);
    if (d.fields?.length) parts.push(`Changed: ${d.fields.join(', ')}`);
    return parts.join(' • ') || 'Action completed';
  } catch {
    return 'Action completed';
  }
}

export const RecurringPage: React.FC<Props> = ({ business }) => {
  const toast = useToast();
  const [schedules, setSchedules] = useState<RecurringSchedule[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RecurringSchedule | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState({
    client_id: 0,
    item_name: 'Monthly Retainer / Subscription',
    hsn_sac_code: '998314',
    amount: 25000,
    tax_rate: 18,
    frequency: 'monthly',
    next_run_date: todayISO(),
  });

  const load = () => {
    setLoading(true);
    Promise.all([
      apiFetch<RecurringSchedule[]>(`/api/businesses/${business.id}/recurring`, { skipCache: true }),
      apiFetch<any[]>(`/api/businesses/${business.id}/audit-logs?limit=40`, { skipCache: true }),
      apiFetch<Client[]>(`/api/businesses/${business.id}/clients`),
    ])
      .then(([s, l, cl]) => {
        setSchedules(s);
        setLogs(l);
        setClients(cl);
        if (cl.length > 0 && form.client_id === 0) {
          setForm((prev) => ({ ...prev, client_id: cl[0].id }));
        }
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setShowCreate(false);
    setForm((prev) => ({ ...prev, client_id: 0, next_run_date: todayISO() }));
    load();
  }, [business.id]);

  const handleRunDue = async () => {
    setRunning(true);
    try {
      const res = await apiFetch(`/api/businesses/${business.id}/recurring/run-due`, { method: 'POST' });
      if (res.generated_count > 0) {
        toast.success(`Created ${res.generated_count} invoice(s): ${res.invoices.join(', ')}`);
      } else {
        toast.info('No schedules are due today.');
      }
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setRunning(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.client_id) {
      toast.error('Please select a client.');
      return;
    }
    try {
      await apiFetch(`/api/businesses/${business.id}/recurring`, {
        method: 'POST',
        body: JSON.stringify({
          client_id: Number(form.client_id),
          frequency: form.frequency,
          next_run_date: form.next_run_date,
          is_active: true,
          template_json: {
            item_name: form.item_name.trim(),
            hsn_sac_code: form.hsn_sac_code.trim(),
            amount: Number(form.amount),
            tax_rate: Number(form.tax_rate),
          },
        }),
      });
      toast.success('Recurring schedule saved.');
      setShowCreate(false);
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleToggleActive = async (s: RecurringSchedule) => {
    try {
      await apiFetch(`/api/businesses/${business.id}/recurring/${s.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !s.is_active }),
      });
      toast.info(s.is_active ? 'Schedule paused.' : 'Schedule resumed.');
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/businesses/${business.id}/recurring/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Schedule deleted.');
      setDeleteTarget(null);
      load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Recurring &amp; Activity</h1>
          <p className="text-xs text-slate-500 mt-0.5">Automate repeat invoices and review recent business activity.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="w-3.5 h-3.5" /> New Schedule
          </button>
          <button
            type="button"
            disabled={running}
            onClick={handleRunDue}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" /> {running ? 'Running…' : 'Run Due Now'}
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="card p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm text-slate-900">Create Recurring Schedule</h2>
            <button type="button" onClick={() => setShowCreate(false)} className="p-1 rounded hover:bg-slate-100 text-slate-500" aria-label="Close form">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2">
              <label htmlFor="rc-client" className="block text-[11px] font-semibold text-slate-600 mb-1">Client *</label>
              <select
                id="rc-client"
                required
                value={form.client_id}
                onChange={(e) => setForm({ ...form, client_id: Number(e.target.value) })}
                className="w-full border border-slate-300 bg-white rounded-lg px-3 py-2"
              >
                <option value={0}>Select client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name || c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="rc-item" className="block text-[11px] font-semibold text-slate-600 mb-1">Plan / Description *</label>
              <input id="rc-item" required value={form.item_name} onChange={(e) => setForm({ ...form, item_name: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="rc-freq" className="block text-[11px] font-semibold text-slate-600 mb-1">Frequency</label>
              <select id="rc-freq" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className="w-full border border-slate-300 bg-white rounded-lg px-3 py-2">
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label htmlFor="rc-date" className="block text-[11px] font-semibold text-slate-600 mb-1">Next Run Date</label>
              <input id="rc-date" type="date" value={form.next_run_date} onChange={(e) => setForm({ ...form, next_run_date: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="rc-hsn" className="block text-[11px] font-semibold text-slate-600 mb-1">HSN / SAC</label>
              <input id="rc-hsn" value={form.hsn_sac_code} onChange={(e) => setForm({ ...form, hsn_sac_code: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label htmlFor="rc-amt" className="block text-[11px] font-semibold text-slate-600 mb-1">Amount (pre-tax)</label>
              <input id="rc-amt" type="number" min="1" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-2 tabular-nums" />
            </div>
            <div>
              <label htmlFor="rc-tax" className="block text-[11px] font-semibold text-slate-600 mb-1">Tax %</label>
              <input id="rc-tax" type="number" min="0" max="100" step="0.5" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })} className="w-full border border-slate-300 rounded-lg px-3 py-2 tabular-nums" />
            </div>
            <div className="flex items-end lg:col-span-3">
              <button type="submit" className="w-full bg-blue-600 text-white font-semibold rounded-lg py-2 hover:bg-blue-700">
                Save Schedule
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="card p-5">
          <h2 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
            <Repeat className="w-4 h-4 text-blue-600" /> Schedules ({schedules.length})
          </h2>
          {loading ? (
            <TableSkeleton rows={4} />
          ) : schedules.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No recurring schedules yet. Click <b>New Schedule</b> to automate repeat bills.</div>
          ) : (
            <div className="space-y-2.5">
              {schedules.map((s) => {
                let tpl: any = {};
                try {
                  tpl = JSON.parse(s.template_json);
                } catch {}
                return (
                  <div
                    key={s.id}
                    className={`p-3.5 rounded-xl border flex justify-between items-center gap-3 text-xs ${
                      s.is_active ? 'border-slate-200 bg-slate-50/70' : 'border-slate-200 bg-slate-100/60 opacity-75'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{s.client_name}</div>
                      <div className="text-slate-600 truncate">
                        {tpl.item_name || 'Recurring Plan'} &middot; <span className="capitalize font-semibold">{s.frequency}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">Next bill: {s.next_run_date}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <div className="font-bold text-slate-900">{formatINR(tpl.amount || 0, tpl.currency || business.currency)}</div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            s.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {s.is_active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(s)}
                        className="p-1.5 rounded bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                        title={s.is_active ? 'Pause schedule' : 'Resume schedule'}
                        aria-label={s.is_active ? 'Pause schedule' : 'Resume schedule'}
                      >
                        {s.is_active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="p-1.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                        title="Delete schedule"
                        aria-label="Delete schedule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" /> Recent Activity
          </h2>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : logs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No activity recorded yet.</div>
          ) : (
            <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
              {logs.map((l) => {
                const meta = ACTION_LABELS[l.action] || { label: l.action.replace(/_/g, ' '), color: 'bg-slate-200 text-slate-700' };
                return (
                  <div key={l.id} className="p-3 rounded-xl border border-slate-100 bg-slate-50/80 text-xs flex justify-between items-start gap-3">
                    <div className="min-w-0">
                      <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.color}`}>
                        {meta.label}
                      </span>
                      <div className="text-[11px] text-slate-700 mt-1 truncate">
                        {summarizeLog(l.details_json, business.currency)}
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                      {formatDateTimeLocal(l.timestamp)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget != null}
        title={`Delete recurring schedule for ${deleteTarget?.client_name}?`}
        message="Past invoices already created by this schedule will not be affected."
        confirmLabel="Delete Schedule"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
