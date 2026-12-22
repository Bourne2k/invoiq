import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  ShieldAlert,
  TrendingDown,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, formatINR } from '../api';
import { GrowthHubTab } from '../components/GrowthHubTab';
import { Gstr1PackTab } from '../components/Gstr1PackTab';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
}

const SEG_COLORS: Record<string, string> = {
  Champions: '#059669',
  Loyal: '#2563EB',
  'Potential Loyalist': '#0EA5E9',
  New: '#8B5CF6',
  'At-Risk': '#D97706',
  Hibernating: '#DC2626',
};

export const AnalyticsPage: React.FC<Props> = ({ business }) => {
  const [tab, setTab] = useState<'growth' | 'cashflow' | 'rfm' | 'profitability' | 'gstr1'>('growth');
  const [growthHub, setGrowthHub] = useState<any>(null);
  const [cashflowDeep, setCashflowDeep] = useState<any>(null);
  const [gstr1, setGstr1] = useState<any>(null);
  const [rfm, setRfm] = useState<any>(null);
  const [pareto, setPareto] = useState<any>(null);
  const [cashflow, setCashflow] = useState<any>(null);
  const [profitability, setProfitability] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = () => {
    setLoading(true);
    Promise.all([
      apiFetch(`/api/analytics/${business.id}/growth-hub`),
      apiFetch(`/api/analytics/${business.id}/cashflow-deep`),
      apiFetch(`/api/analytics/${business.id}/gstr1`),
      apiFetch(`/api/analytics/${business.id}/rfm`),
      apiFetch(`/api/analytics/${business.id}/pareto`),
      apiFetch(`/api/analytics/${business.id}/cashflow`),
      apiFetch(`/api/analytics/${business.id}/profitability`),
    ])
      .then(([gh, cfd, g1, r, p, c, pr]) => {
        setGrowthHub(gh);
        setCashflowDeep(cfd);
        setGstr1(g1);
        setRfm(r);
        setPareto(p);
        setCashflow(c);
        setProfitability(pr);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, [business.id]);

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Running Deep Sales Intelligence Models...</div>;
  }

  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Deep Sales Intelligence &amp; Growth Engine</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            One-stop command center: health scorecard, goals &amp; what-if simulator, 13-week cash flow, RFM/Pareto, and CA-ready GSTR-1.
          </p>
        </div>
        <div className="flex flex-wrap bg-white border border-slate-200 rounded-xl p-1 text-xs font-semibold gap-0.5">
          {[
            { id: 'growth', label: 'Growth & Goals' },
            { id: 'cashflow', label: 'Cash Flow & 13-Wk' },
            { id: 'rfm', label: 'RFM & Pareto' },
            { id: 'profitability', label: 'Margins & Alerts' },
            { id: 'gstr1', label: 'CA-Ready GSTR-1' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-2 rounded-lg transition ${
                tab === t.id ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: HOLISTIC ENTREPRENEUR GROWTH & ASPIRATIONS HUB */}
      {tab === 'growth' && growthHub && (
        <GrowthHubTab business={business} data={growthHub} onGoalsSaved={loadAll} />
      )}

      {/* TAB 2: CASH FLOW, 13-WEEK ROLLING FORECAST & PROFIT-VS-CASH GAP */}
      {tab === 'cashflow' && cashflow && cashflowDeep && (
        <div className="space-y-6">
          {/* 13-Week Rolling Cash Inflow + Profit vs Cash Gap */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="card p-5">
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-blue-600" /> Rolling 13-Week Cash Inflow Forecast
                </h3>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  13W Expected: {formatINR(cashflowDeep.total_13w_expected, business.currency)}
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-4">
                Contractual due dates vs. reliability-adjusted inflows (weighted by each client&apos;s historical days late)
              </p>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cashflowDeep.rolling_13_weeks}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="week_label" tick={{ fontSize: 10 }} interval={1} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: any) => formatINR(Number(v), business.currency)} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="contractual_inflow" name="Contractual Due" fill="#94A3B8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="reliability_adjusted_inflow" name="Reliability-Adjusted" fill="#2563EB" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-1">Monthly Profit vs. Actual Cash Collected</h3>
              <p className="text-xs text-slate-500 mb-4">
                Spots &ldquo;profitable on paper, tight on cash&rdquo; months when receivables lag behind billing
              </p>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={cashflowDeep.profit_vs_cash}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: any) => formatINR(Number(v), business.currency)} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="billed_revenue" name="Billed Revenue" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                    <Area type="monotone" dataKey="cash_collected" name="Cash Collected" stroke="#059669" fill="#10B981" fillOpacity={0.18} strokeWidth={2} />
                    <Line type="monotone" dataKey="gross_profit" name="Gross Profit" stroke="#1E3A8A" strokeWidth={2} dot={{ r: 2.5 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="card p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-1 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-amber-600" /> Receivables Aging Buckets
              </h3>
              <p className="text-xs text-slate-500 mb-4">Unpaid balances grouped by days past due date</p>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cashflow.aging_buckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: any) => formatINR(Number(v), business.currency)} />
                    <Bar dataKey="amount" name="Outstanding" radius={[6, 6, 0, 0]}>
                      {cashflow.aging_buckets.map((_: any, i: number) => (
                        <Cell key={i} fill={['#10B981', '#3B82F6', '#F59E0B', '#F97316', '#DC2626'][i] || '#64748B'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-1">Per-Client Payment Reliability Scores (0–100)</h3>
              <p className="text-xs text-slate-500 mb-3">Sorted from highest risk to most punctual payers</p>
              <div className="overflow-y-auto max-h-[270px]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Client</th>
                      <th className="py-2 px-3 text-right">Score</th>
                      <th className="py-2 px-3 text-right">Avg Late</th>
                      <th className="py-2 px-3 text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cashflow.client_reliability.map((c: any) => (
                      <tr key={c.client_id}>
                        <td className="py-2 px-3 font-medium text-slate-900">{c.company_name}</td>
                        <td className="py-2 px-3 text-right">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                              c.reliability_score >= 80
                                ? 'bg-emerald-100 text-emerald-800'
                                : c.reliability_score >= 60
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {c.reliability_score}/100
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right text-slate-600">{c.avg_days_late}d</td>
                        <td className="py-2 px-3 text-right font-semibold">{formatINR(c.outstanding, business.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RFM & PARETO */}
      {tab === 'rfm' && rfm && pareto && (
        <div className="space-y-6">
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${
              pareto.concentration_risk.warning
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-emerald-50 border-emerald-200 text-emerald-950'
            }`}
          >
            <div className="flex items-center gap-3">
              <ShieldAlert className={`w-5 h-5 shrink-0 ${pareto.concentration_risk.warning ? 'text-amber-600' : 'text-emerald-600'}`} />
              <div>
                <div className="font-bold text-sm">
                  {pareto.concentration_risk.warning ? 'Client Concentration Risk Warning' : 'Client Revenue Concentration Healthy'}
                </div>
                <div className="text-xs opacity-90">{pareto.concentration_risk.message}</div>
              </div>
            </div>
            <div className="flex gap-3 text-xs shrink-0">
              <div className="px-3 py-1.5 rounded-lg bg-white/80 border border-slate-200">
                Top 1: <span className="font-bold">{pareto.concentration_risk.top1_share_pct}%</span>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-white/80 border border-slate-200">
                Top 3: <span className="font-bold">{pareto.concentration_risk.top3_share_pct}%</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="card p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-1 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" /> RFM Customer Segments by Revenue
              </h3>
              <p className="text-xs text-slate-500 mb-4">Recency, Frequency &amp; Monetary quintile clustering (1–5 scale)</p>
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rfm.segment_summary}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="segment" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: any) => formatINR(Number(v), business.currency)} />
                    <Bar dataKey="total_revenue" name="Segment Revenue" radius={[6, 6, 0, 0]}>
                      {rfm.segment_summary.map((s: any) => (
                        <Cell key={s.segment} fill={SEG_COLORS[s.segment] || '#3B82F6'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-1">Pareto (80/20) Client Revenue Distribution</h3>
              <p className="text-xs text-slate-500 mb-4">Revenue bars vs. cumulative revenue percentage curve</p>
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={pareto.clients_pareto.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={50} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="revenue" name="Revenue" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="right" type="monotone" dataKey="cum_pct" name="Cumulative %" stroke="#F59E0B" strokeWidth={2.5} dot={{ r: 3 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="card p-5">
            <h3 className="font-bold text-sm text-slate-900 mb-3">
              Actionable Retention List — At-Risk &amp; Hibernating High-Value Clients
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3">Client / Company</th>
                    <th className="py-2.5 px-3">Segment</th>
                    <th className="py-2.5 px-3 text-right">Recency (Days)</th>
                    <th className="py-2.5 px-3 text-right">Orders</th>
                    <th className="py-2.5 px-3 text-right">Lifetime Spend</th>
                    <th className="py-2.5 px-3 text-center">R-F-M</th>
                    <th className="py-2.5 px-3">Last Order</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(rfm.at_risk_high_value.length ? rfm.at_risk_high_value : rfm.clients.slice(0, 6)).map((c: any) => (
                    <tr key={c.client_id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{c.company_name} <span className="font-normal text-slate-500">({c.name})</span></td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white" style={{ backgroundColor: SEG_COLORS[c.segment] || '#64748B' }}>
                          {c.segment}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-amber-700">{c.recency_days}d</td>
                      <td className="py-2.5 px-3 text-right">{c.frequency}</td>
                      <td className="py-2.5 px-3 text-right font-bold">{formatINR(c.monetary, business.currency)}</td>
                      <td className="py-2.5 px-3 text-center font-mono">{c.r_score}-{c.f_score}-{c.m_score}</td>
                      <td className="py-2.5 px-3 text-slate-500">{c.last_invoice_date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PROFITABILITY & CONCRETE OPERATIONAL ALERTS */}
      {tab === 'profitability' && profitability && cashflowDeep && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="card p-4">
              <div className="text-xs text-slate-500 font-semibold uppercase">Discount Erosion (Revenue Lost)</div>
              <div className="text-2xl font-bold text-red-600 mt-1">{formatINR(profitability.discount_erosion_total, business.currency)}</div>
              <div className="text-xs text-slate-500 mt-0.5">{profitability.discount_erosion_pct}% of gross pre-discount sales</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-slate-500 font-semibold uppercase">Low-Margin SKUs Flagged (&lt;18%)</div>
              <div className="text-2xl font-bold text-amber-600 mt-1">{profitability.low_margin_items.length}</div>
              <div className="text-xs text-slate-500 mt-0.5">Review unit pricing or COGS procurement</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-slate-500 font-semibold uppercase">Active Operational Alerts</div>
              <div className="text-2xl font-bold text-blue-700 mt-1">{cashflowDeep.operational_alerts.length}</div>
              <div className="text-xs text-slate-500 mt-0.5">Dormant repeat buyers, thin margins &amp; credit breaches</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="card p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-3">Revenue vs. COGS vs. Gross Profit by Category</h3>
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={profitability.by_category}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: any) => formatINR(Number(v), business.currency)} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="revenue" name="Net Revenue" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="cogs" name="COGS" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="gross_profit" name="Gross Profit" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5 space-y-4">
              <div>
                <h3 className="font-bold text-sm text-slate-900 mb-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" /> Concrete Operational Alerts
                </h3>
                {cashflowDeep.operational_alerts.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    No urgent operational anomalies — repeat cycles, margins, and credit limits look healthy.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                    {cashflowDeep.operational_alerts.map((a: any, idx: number) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-lg border text-xs ${
                          a.severity === 'critical'
                            ? 'bg-red-50/70 border-red-200'
                            : 'bg-amber-50/70 border-amber-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{a.title}</span>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                            {a.category}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">{a.detail}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {profitability.low_margin_items.length > 0 && (
                <div>
                  <h4 className="font-bold text-xs text-slate-700 uppercase mb-2 flex items-center gap-1.5">
                    <TrendingDown className="w-3.5 h-3.5 text-red-500" /> Low-Margin Items Flagged
                  </h4>
                  <div className="space-y-1.5">
                    {profitability.low_margin_items.map((it: any) => (
                      <div key={it.item_name} className="flex justify-between text-xs px-3 py-1.5 rounded bg-red-50/70 border border-red-100">
                        <span className="font-medium text-slate-800">{it.item_name}</span>
                        <span className="font-bold text-red-700">{it.margin_pct}% margin</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: CA-READY GSTR-1 & TABLE 12 HSN PACK */}
      {tab === 'gstr1' && gstr1 && <Gstr1PackTab business={business} gstr1={gstr1} />}
    </div>
  );
};
