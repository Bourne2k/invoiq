import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Clock,
  DollarSign,
  Download,
  Lightbulb,
  Percent,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, downloadWithAuth, formatINR } from '../api';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
  onNavigate: (page: string) => void;
}

export const DashboardPage: React.FC<Props> = ({ business, onNavigate }) => {
  const [overview, setOverview] = useState<any>(null);
  const [forecast, setForecast] = useState<any>(null);
  const [anomalies, setAnomalies] = useState<any>(null);
  const [range, setRange] = useState<'all' | '12m' | '6m'>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    let qs = '';
    if (range !== 'all') {
      const d = new Date();
      d.setMonth(d.getMonth() - (range === '12m' ? 12 : 6));
      qs = `?start_date=${d.toISOString().slice(0, 10)}`;
    }
    Promise.all([
      apiFetch(`/api/analytics/${business.id}/overview${qs}`),
      apiFetch(`/api/analytics/${business.id}/forecast`),
      apiFetch(`/api/analytics/${business.id}/anomalies`),
    ])
      .then(([ov, fc, an]) => {
        if (!active) return;
        setOverview(ov);
        setForecast(fc);
        setAnomalies(an);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [business.id, range]);

  if (loading || !overview || !forecast) {
    return <div className="p-8 text-sm text-slate-500">Loading Sales Intelligence Engine...</div>;
  }

  const kpiCards = [
    {
      label: 'Total Revenue',
      value: formatINR(overview.total_revenue, business.currency),
      sub: `${overview.invoice_count} invoices • AOV ${formatINR(overview.aov, business.currency)}`,
      icon: DollarSign,
      accent: 'text-blue-600 bg-blue-50',
    },
    {
      label: 'Net Collected',
      value: formatINR(overview.net_collected, business.currency),
      sub: `${overview.collection_rate_pct}% collection efficiency`,
      icon: TrendingUp,
      accent: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Outstanding Receivables',
      value: formatINR(overview.outstanding_receivables, business.currency),
      sub: `${overview.overdue_count} overdue • DSO ${overview.dso_days} days`,
      icon: Clock,
      accent: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Gross Margin & MoM',
      value: `${overview.gross_margin_pct}%`,
      sub: `MoM Growth: ${overview.mom_growth_pct >= 0 ? '+' : ''}${overview.mom_growth_pct}%`,
      icon: Percent,
      accent: 'text-teal-600 bg-teal-50',
    },
  ];

  const chartData = (forecast.series || []).map((row: any) => ({
    ...row,
    ci_band: row.is_forecast && row.lower_bound != null && row.upper_bound != null ? [row.lower_bound, row.upper_bound] : null,
  }));

  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {business.name} — Sales Intelligence Overview
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time executive KPIs, 3-month predictive revenue forecast, and automated statistical insights.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 text-xs">
            {(['all', '12m', '6m'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 rounded-md font-medium ${range === r ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {r === 'all' ? '18M Full' : r === '12m' ? 'Last 12M' : 'Last 6M'}
              </button>
            ))}
          </div>
          <button
            onClick={() => downloadWithAuth(`/api/analytics/${business.id}/tax-export.csv`, `invoiq_tax_ledger_${business.id}.csv`)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Tax CSV
          </button>
          <button
            onClick={() => onNavigate('builder')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
          >
            + New Invoice
          </button>
        </div>
      </div>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{k.label}</span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${k.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">{k.value}</div>
              <div className="text-xs text-slate-500 mt-1">{k.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Industry-Specific Adaptive KPIs */}
      {overview.industry_kpis?.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {overview.industry_kpis.map((ik: any) => (
            <div key={ik.key} className="bg-slate-900 text-white rounded-xl px-4 py-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                  Archetype KPI &middot; {ik.label}
                </div>
                <div className="text-lg font-bold mt-0.5">
                  {ik.unit === business.currency ? formatINR(ik.value, business.currency) : `${ik.value} ${ik.unit}`}
                </div>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                  ik.status === 'warning'
                    ? 'bg-amber-500/20 text-amber-300'
                    : ik.status === 'good'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-blue-500/20 text-blue-300'
                }`}
              >
                {ik.status}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Main Forecast Chart + Executive Insights Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-600" />
                18-Month Actuals & 3-Month Predictive Revenue Forecast
              </h2>
              <p className="text-xs text-slate-500">
                {forecast.metrics.model} with 90% confidence interval bands
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                R² = {forecast.metrics.r2}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 font-semibold border border-teal-200">
                MAPE = {forecast.metrics.mape}%
              </span>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                Next 3M: {formatINR(forecast.metrics.predicted_next_3m_total, business.currency)}
              </span>
            </div>
          </div>

          <div className="h-[330px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value: any, name: string) => [
                    Array.isArray(value)
                      ? `${formatINR(value[0])} – ${formatINR(value[1])}`
                      : formatINR(Number(value)),
                    name,
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="actual"
                  name="Actual Revenue"
                  fill="#DBEAFE"
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="collected"
                  name="Cash Collected"
                  stroke="#059669"
                  strokeWidth={2}
                  dot={false}
                />
                <Area
                  type="monotone"
                  dataKey="upper_bound"
                  name="Forecast Upper Band"
                  fill="#CCFBF1"
                  stroke="#14B8A6"
                  strokeDasharray="4 4"
                  fillOpacity={0.45}
                />
                <Line
                  type="monotone"
                  dataKey="forecast"
                  name="3M ML Forecast"
                  stroke="#0F766E"
                  strokeWidth={3}
                  strokeDasharray="6 3"
                  dot={{ r: 4, fill: '#0F766E' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* AI / Automated Executive Insights Feed */}
        <div className="xl:col-span-4 card p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-600" />
              Automated Executive Insights
            </h2>
            <button
              onClick={() => onNavigate('analytics')}
              className="text-xs text-blue-600 hover:underline font-medium flex items-center gap-0.5"
            >
              Deep Dive <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-3 overflow-y-auto flex-1 pr-1">
            {(anomalies?.insights || []).map((ins: any, idx: number) => (
              <div
                key={idx}
                className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                  ins.severity === 'warning'
                    ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                    : ins.severity === 'positive'
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    : 'bg-blue-50/70 border-blue-200 text-blue-950'
                }`}
              >
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  {ins.severity === 'warning' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  ) : (
                    <Lightbulb className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  )}
                  {ins.title}
                </div>
                <p className="text-[11px] opacity-90">{ins.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
