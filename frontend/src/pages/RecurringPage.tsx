import React, { useEffect, useState } from 'react';
import { History, Play, Repeat } from 'lucide-react';
import { apiFetch, formatINR } from '../api';
import { BusinessProfile, RecurringSchedule } from '../types';

interface Props {
  business: BusinessProfile;
}

export const RecurringPage: React.FC<Props> = ({ business }) => {
  const [schedules, setSchedules] = useState<RecurringSchedule[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [runMsg, setRunMsg] = useState('');

  const load = () => {
    Promise.all([
      apiFetch<RecurringSchedule[]>(`/api/businesses/${business.id}/recurring`),
      apiFetch<any[]>(`/api/businesses/${business.id}/audit-logs?limit=25`),
    ]).then(([s, l]) => {
      setSchedules(s);
      setLogs(l);
    });
  };

  useEffect(() => {
    load();
  }, [business.id]);

  const handleRunDue = async () => {
    const res = await apiFetch(`/api/businesses/${business.id}/recurring/run-due`, { method: 'POST' });
    setRunMsg(
      res.generated_count > 0
        ? `Generated ${res.generated_count} recurring invoice(s): ${res.invoices.join(', ')}`
        : 'No schedules were due today.'
    );
    load();
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Recurring Billing Automation & Audit Trail</h1>
          <p className="text-xs text-slate-500">Automate subscription/retainer invoices and inspect immutable system audit logs.</p>
        </div>
        <button
          onClick={handleRunDue}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
        >
          <Play className="w-3.5 h-3.5" /> Run Due Schedules Now
        </button>
      </div>

      {runMsg && <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 font-medium">{runMsg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h2 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
            <Repeat className="w-4 h-4 text-blue-600" /> Active Recurring Schedules
          </h2>
          <div className="space-y-2.5">
            {schedules.map((s) => {
              let tpl: any = {};
              try { tpl = JSON.parse(s.template_json); } catch {}
              return (
                <div key={s.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex justify-between items-center text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{s.client_name}</div>
                    <div className="text-slate-600">{tpl.item_name || 'Recurring Plan'} &middot; <span className="capitalize font-semibold">{s.frequency}</span></div>
                    <div className="text-[11px] text-slate-400">Next run: {s.next_run_date}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-slate-900">{formatINR(tpl.amount || 0, business.currency)}</div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">Active</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" /> Workspace Audit Log
          </h2>
          <div className="space-y-2 max-h-[380px] overflow-y-auto">
            {logs.map((l) => (
              <div key={l.id} className="p-2.5 rounded-lg border border-slate-100 bg-slate-50 text-xs flex justify-between items-start gap-2">
                <div>
                  <span className="font-mono font-bold text-blue-700">{l.action}</span>
                  <span className="text-slate-500 ml-2">{l.entity_type} #{l.entity_id}</span>
                  <div className="text-[10px] text-slate-500 mt-0.5 font-mono truncate max-w-md">{l.details_json}</div>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">{new Date(l.timestamp).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
