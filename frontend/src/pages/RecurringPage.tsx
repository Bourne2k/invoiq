import React, { useEffect, useState } from 'react';
import { History, Pause, Play, Plus, Repeat, Trash2, X } from 'lucide-react';
import { apiFetch, formatINR } from '../api';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile, Client, RecurringSchedule } from '../types';

interface Props {
  business: BusinessProfile;
}

export const RecurringPage: React.FC<Props> = ({ business }) => {
  const toast = useToast();
  const [schedules, setSchedules] = useState<RecurringSchedule[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    client_id: 0,
    item_name: 'Monthly Retainer / Subscription',
    hsn_sac_code: '998314',
    amount: 25000,
    tax_rate: 18,
    frequency: 'monthly',
    next_run_date: new Date().toISOString().slice(0, 10),
  });

  const load = () => {
    setLoading(true);
    Promise.all([
      apiFetch<RecurringSchedule[]>(`/api/businesses/${business.id}/recurring`, { skipCache: true }),
      apiFetch<any[]>(`/api/businesses/${business.id}/audit-logs?limit=30`, { skipCache: true }),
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
    setForm((prev) => ({ ...prev, client_id: 0 }));
    load();
  }, [business.id]);

  const handleRunDue = async () => {
    setRunning(true);
    try {
      const res = await apiFetch(`/api/businesses/${business.id}/recurring/run-due`, { method: 'POST' });
      if (res.generated_count > 0) {
        toast.success(`Generated ${res.generated_count} invoice(s): ${res.invoices.join(', ')}`);
      } else {
        toast.info('No schedules were due today.');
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
      toast.success('Recurring schedule created.');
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

  const handleDelete = async (s: RecurringSchedule) => {
    if (!window.confirm(`Delete recurring schedule for "${s.client_name}"?`)) return;
    try {
      await apiFetch(`/api/businesses/${business.id}/recurring/${s.id}`, { method: 'DELETE' });
      toast.success('Recurring schedule deleted.');
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Recurring Billing &amp; Audit Trail</h1>
          <p className="text-xs text-slate-500">Create, pause, and run subscription/retainer invoices and inspect system audit logs.</p>
        </div>
        <div className="flex items-center gap-2">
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
            <Play className="w-3.5 h-3.5" /> {running ? 'Running...' : 'Run Due Now'}
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="card p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm text-slate-900">Create Recurring Schedule</h2>
            <button type="button" onClick={() => setShowCreate(false)} className="p-1 rounded hover:bg-slate-100 text-slate-500" aria-label="Close form">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-3">
            <select
              required
              value={form.client_id}
              onChange={(e) => setForm({ ...form, client_id: Number(e.target.value) })}
              className="border border-slate-300 rounded-lg px-3 py-2 md:col-span-2"
            >
              <option value={0}>Select client...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company_name || c.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Plan / Line Item Name"
              value={form.item_name}
              onChange={(e) => setForm({ ...form, item_name: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 md:col-span-2"
            />
            <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2">
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
            <input type="date" value={form.next_run_date} onChange={(e) => setForm({ ...form, next_run_date: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <input placeholder="HSN / SAC" value={form.hsn_sac_code} onChange={(e) => setForm({ ...form, hsn_sac_code: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <input type="number" min="1" step="0.01" placeholder="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <input type="number" min="0" max="100" step="0.5" placeholder="Tax %" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-3 py-2" />
            <button type="submit" className="bg-blue-600 text-white font-semibold rounded-lg py-2 hover:bg-blue-700 md:col-span-3">
              Save Recurring Schedule
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h2 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
            <Repeat className="w-4 h-4 text-blue-600" /> Recurring Schedules ({schedules.length})
          </h2>
          {loading ? (
            <TableSkeleton rows={4} />
          ) : schedules.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No recurring schedules yet. Click <b>New Schedule</b> to automate billing.</div>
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
                      <div className="text-[11px] text-slate-400">Next run: {s.next_run_date}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <div className="font-bold text-slate-900">{formatINR(tpl.amount || 0, business.currency)}</div>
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
                        onClick={() => handleDelete(s)}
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
            <History className="w-4 h-4 text-slate-600" /> Workspace Audit Log
          </h2>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {logs.map((l) => (
                <div key={l.id} className="p-2.5 rounded-lg border border-slate-100 bg-slate-50 text-xs flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-blue-700">{l.action}</span>
                    <span className="text-slate-500 ml-2">
                      {l.entity_type} #{l.entity_id}
                    </span>
                    <div className="text-[10px] text-slate-500 mt-0.5 font-mono truncate max-w-md">{l.details_json}</div>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">{new Date(l.timestamp).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
