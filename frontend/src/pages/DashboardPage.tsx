import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  DollarSign,
  Download,
  FilePlus2,
  Lightbulb,
  Package,
  Percent,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  apiFetch,
  downloadWithAuth,
  formatCompactCurrency,
  formatMonthLabel,
  formatWholeCurrency,
} from '../api';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
  onNavigate: (page: string) => void;
}

const ForecastDot = (props: any) => {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || !payload?.is_forecast) return null;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={4.5}
      fill="#0F766E"
      stroke="#FFFFFF"
      strokeWidth={2}
      strokeDasharray="none"
    />
  );
};

const ActualDot = (props: any) => {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || payload?.actual == null || !payload?.is_partial) return null;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={4}
      fill="#FFFFFF"
      stroke="#1D4ED8"
      strokeWidth={2.5}
      strokeDasharray="none"
    />
  );
};

const ForecastTooltip = ({ active, payload, label, currency }: any) => {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  const isForecast = Boolean(row?.is_forecast);
  const isPartial = Boolean(row?.is_partial);

  return (
    <div className="bg-slate-900 text-white rounded-xl px-3.5 py-2.5 shadow-xl border border-slate-700 text-xs space-y-1.5 min-w-[210px]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-700/80 pb-1">
        <span className="font-bold">{formatMonthLabel(label)}</span>
        {isPartial && (
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
            MTD Partial
          </span>
        )}
        {isForecast && (
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300">
            Forecast
          </span>
        )}
      </div>
      {row?.actual != null && (
        <div className="flex justify-between gap-4 tabular-nums">
          <span className="text-blue-300">Billed Revenue</span>
          <span className="font-semibold">{formatWholeCurrency(row.actual, currency)}</span>
        </div>
      )}
      {row?.collected != null && (
        <div className="flex justify-between gap-4 tabular-nums">
          <span className="text-emerald-300">Cash Collected</span>
          <span className="font-semibold">{formatWholeCurrency(row.collected, currency)}</span>
        </div>
      )}
      {row?.fitted != null && !isForecast && (
        <div className="flex justify-between gap-4 tabular-nums">
          <span className="text-slate-400">Model Fit</span>
          <span className="font-medium text-slate-200">{formatWholeCurrency(row.fitted, currency)}</span>
        </div>
      )}
      {row?.forecast != null && isForecast && (
        <div className="flex justify-between gap-4 tabular-nums">
          <span className="text-teal-300">ML Forecast</span>
          <span className="font-bold">{formatWholeCurrency(row.forecast, currency)}</span>
        </div>
      )}
      {Array.isArray(row?.ci_band) && isForecast && (
        <div className="flex justify-between gap-4 tabular-nums text-[11px] text-slate-300">
          <span>90% Interval</span>
          <span>
            {formatCompactCurrency(row.ci_band[0], currency)} – {formatCompactCurrency(row.ci_band[1], currency)}
          </span>
        </div>
      )}
      {row?.invoice_count != null && (
        <div className="text-[10px] text-slate-400 pt-0.5 border-t border-slate-800">
          {row.invoice_count} invoice(s) issued{isPartial ? ' • excluded from ML fit' : ''}
        </div>
      )}
    </div>
  );
};

export const DashboardPage: React.FC<Props> = ({ business, onNavigate }) => {
  const toast = useToast();
  const [bundle, setBundle] = useState<any>(null);
  const [range, setRange] = useState<'all' | '12m' | '6m'>('all');
  const [showFit, setShowFit] = useState(true);
  const [showCollected, setShowCollected] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    let qs = '';
    if (range !== 'all') {
      const d = new Date();
      d.setMonth(d.getMonth() - (range === '12m' ? 12 : 6));
      qs = `?start_date=${d.toISOString().slice(0, 10)}`;
    }
    apiFetch(`/api/analytics/${business.id}/dashboard-bundle${qs}`, { signal: ctrl.signal })
      .then((res) => {
        if (!ctrl.signal.aborted) setBundle(res);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') toast.error(err.message || 'Failed to load dashboard.');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [business.id, range]);

  const overview = bundle?.overview;
  const forecast = bundle?.forecast;
  const anomalies = bundle?.anomalies;

  const { chartData, anchorMonth, firstForecastMonth, lastForecastMonth, windowLabel } = useMemo(() => {
    const raw: any[] = forecast?.series || [];
    const actualRows = raw.filter((r) => !r.is_forecast);
    const forecastRows = raw.filter((r) => r.is_forecast);
    const sliceCount = range === '6m' ? 6 : range === '12m' ? 12 : actualRows.length;
    const slicedActuals = actualRows.slice(-sliceCount);
    const combined = [...slicedActuals, ...forecastRows];

    const anchor = forecast?.metrics?.anchor_month || slicedActuals[slicedActuals.length - 1]?.month || null;

    const mapped = combined.map((row: any) => {
      const isAnchor = anchor && row.month === anchor && !row.is_forecast;
      const inForecast = Boolean(row.is_forecast || row.is_forecast_overlay);
      return {
        ...row,
        forecast_line: inForecast ? row.forecast : isAnchor ? row.actual : null,
        ci_band:
          inForecast && row.lower_bound != null && row.upper_bound != null
            ? [row.lower_bound, row.upper_bound]
            : isAnchor && row.actual != null
            ? [row.actual, row.actual]
            : null,
      };
    });

    return {
      chartData: mapped,
      anchorMonth: anchor,
      firstForecastMonth: forecastRows[0]?.month || anchor,
      lastForecastMonth: forecastRows[forecastRows.length - 1]?.month || null,
      windowLabel: range === '6m' ? '6-Month' : range === '12m' ? '12-Month' : `${slicedActuals.length}-Month`,
    };
  }, [forecast, range]);

  if (loading && !bundle) {
    return <DashboardSkeleton />;
  }
  if (!overview || !forecast) {
    return <div className="p-8 text-sm text-slate-500">No analytics data available yet.</div>;
  }

  const fm = forecast.metrics;
  const confTier: string = fm.confidence_tier || 'Moderate';
  const confBadgeClass =
    confTier === 'High'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : confTier === 'Moderate'
      ? 'bg-blue-50 text-blue-700 border-blue-200'
      : 'bg-amber-50 text-amber-800 border-amber-300';

  const mapeBadgeClass =
    fm.mape <= 15
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : fm.mape <= 25
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-rose-50 text-rose-700 border-rose-200';

  const kpiCards = [
    {
      label: 'Gross Billed Revenue',
      value: formatWholeCurrency(overview.total_revenue, business.currency),
      sub:
        overview.credit_note_total > 0
          ? `Net ${formatCompactCurrency(overview.net_revenue, business.currency)} • ${overview.invoice_count} inv`
          : `${overview.invoice_count} invoices • AOV ${formatCompactCurrency(overview.aov, business.currency)}`,
      icon: DollarSign,
      accent: 'text-blue-600 bg-blue-50',
    },
    {
      label: 'Net Collected',
      value: formatWholeCurrency(overview.net_collected, business.currency),
      sub: `${overview.collection_rate_pct}% collection efficiency`,
      icon: TrendingUp,
      accent: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Outstanding Receivables',
      value: formatWholeCurrency(overview.outstanding_receivables, business.currency),
      sub: `${overview.overdue_count} overdue • DSO ${overview.dso_days}d`,
      icon: Clock,
      accent: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Gross Margin & MoM',
      value: `${overview.gross_margin_pct}%`,
      sub: `MoM ${overview.mom_growth_pct >= 0 ? '+' : ''}${overview.mom_growth_pct}%${overview.mom_basis ? ` (${formatMonthLabel(overview.mom_basis.split(' vs ')[0])})` : ''}`,
      icon: Percent,
      accent: 'text-teal-600 bg-teal-50',
    },
  ];

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1440px] mx-auto">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">{business.name}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Executive KPIs, holdout-validated 3-month forecast, and MAD-based statistical insights.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 text-xs" role="group" aria-label="Date range">
            {(['all', '12m', '6m'] as const).map((r) => (
              <button
                type="button"
                key={r}
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 rounded-md font-medium transition ${
                  range === r ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {r === 'all' ? '18M Full' : r === '12m' ? 'Last 12M' : 'Last 6M'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              downloadWithAuth(`/api/analytics/${business.id}/tax-export.csv`, `invoiq_tax_ledger_${business.id}.csv`).catch(
                (e) => toast.error(e.message)
              )
            }
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Tax CSV
          </button>
          <button
            type="button"
            onClick={() => onNavigate('builder')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
          >
            + New Invoice
          </button>
        </div>
      </div>

      {/* Empty Workspace Launchpad */}
      {overview.invoice_count === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="card p-8 md:p-10 space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                <Sparkles className="w-3.5 h-3.5" /> Ready to Launch
              </span>
              <h2 className="text-xl font-bold text-slate-900 mt-3">
                Welcome to {business.name}
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                This workspace has no invoices yet. Once you issue your first invoice, KPI cards, the 3-month ML forecast, RFM scoring, cash-flow alerts, and GSTR-1 reports will populate automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('builder')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm shrink-0"
            >
              <FilePlus2 className="w-4 h-4" /> Create First Invoice
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {[
              {
                title: '1. Add Clients',
                desc: 'Save domestic GST or foreign export clients (USD, EUR, GBP, AED).',
                page: 'clients',
                icon: Users,
                tint: 'bg-blue-50 text-blue-600 border-blue-100',
              },
              {
                title: '2. Build Catalog',
                desc: 'Set unit prices, COGS for margin tracking, HSN/SAC codes, and stock.',
                page: 'catalog',
                icon: Package,
                tint: 'bg-teal-50 text-teal-600 border-teal-100',
              },
              {
                title: '3. Issue First Invoice',
                desc: 'Live scannable UPI QR, ECB FX rates, GST splits, and PDF export.',
                page: 'builder',
                icon: FilePlus2,
                tint: 'bg-emerald-50 text-emerald-600 border-emerald-100',
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <button
                  type="button"
                  key={step.title}
                  onClick={() => onNavigate(step.page)}
                  className="text-left p-4 rounded-xl bg-slate-50/80 hover:bg-white border border-slate-200/80 hover:border-blue-300 hover:shadow-sm transition group"
                >
                  <div className={`w-9 h-9 rounded-lg border flex items-center justify-center ${step.tint}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="font-bold text-sm text-slate-900 mt-3 flex items-center justify-between">
                    {step.title}
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 transition" />
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{step.desc}</p>
                </button>
              );
            })}
          </div>
        </motion.div>
      ) : (
      <>
      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((k, idx) => {
          const Icon = k.icon;
          return (
            <motion.div
              key={k.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.045, duration: 0.24, ease: 'easeOut' }}
              className="card-hover p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{k.label}</span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${k.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">{k.value}</div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">{k.sub}</div>
            </motion.div>
          );
        })}
      </div>

      {/* Adaptive Industry KPIs */}
      {overview.industry_kpis?.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {overview.industry_kpis.map((ik: any) => (
            <div key={ik.key} className="bg-slate-900 text-white rounded-xl px-4 py-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                  Archetype KPI &middot; {ik.label}
                </div>
                <div className="text-lg font-bold mt-0.5 tabular-nums">
                  {ik.unit === business.currency ? formatWholeCurrency(ik.value, business.currency) : `${ik.value} ${ik.unit}`}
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

      {/* Main Forecast Chart + Executive Insights */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                {windowLabel} Actuals &amp; 3-Month Revenue Forecast
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {fm.model} &middot; 90% prediction interval
                {fm.partial_month_excluded ? ' • current MTD excluded from fit' : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
              <span className={`px-2.5 py-1 rounded-full font-semibold border ${confBadgeClass}`}>
                {confTier} &middot; R² {Number(fm.r2).toFixed(2)}
              </span>
              <span className={`px-2.5 py-1 rounded-full font-semibold border ${mapeBadgeClass}`}>
                {fm.holdout_mape != null ? 'Holdout ' : ''}MAPE {fm.mape}%
              </span>
              <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 font-semibold border border-teal-200">
                Next 3M: {formatWholeCurrency(fm.predicted_next_3m_total, business.currency)}
              </span>
            </div>
          </div>

          {/* Series Toggles */}
          <div className="flex flex-wrap items-center gap-2 mb-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 font-medium">
              <span className="w-2.5 h-0.5 bg-blue-700 rounded" /> Billed Revenue
            </span>
            <button
              type="button"
              onClick={() => setShowCollected((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border transition ${
                showCollected
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-white text-slate-400 border-slate-200 line-through'
              }`}
            >
              <span className="w-2.5 h-0.5 bg-emerald-600 rounded" /> Cash Collected (Pay Date)
            </button>
            <button
              type="button"
              onClick={() => setShowFit((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border transition ${
                showFit
                  ? 'bg-slate-100 text-slate-700 border-slate-300'
                  : 'bg-white text-slate-400 border-slate-200 line-through'
              }`}
            >
              <span className="w-2.5 h-0.5 bg-slate-500 rounded" /> Model Fit
            </button>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 font-medium">
              <span className="w-2.5 h-2.5 rounded-sm bg-teal-200 border border-teal-500" /> 3M Forecast + 90% Band
            </span>
          </div>

          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 5 }}>
                <defs>
                  <linearGradient id="actualGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                {firstForecastMonth && lastForecastMonth && (
                  <ReferenceArea
                    x1={anchorMonth || firstForecastMonth}
                    x2={lastForecastMonth}
                    fill="#CCFBF1"
                    fillOpacity={0.18}
                  />
                )}
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={formatMonthLabel}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                  minTickGap={18}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => formatCompactCurrency(v, business.currency)}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip content={<ForecastTooltip currency={business.currency} />} />
                {anchorMonth && (
                  <ReferenceLine
                    x={anchorMonth}
                    stroke="#64748B"
                    strokeDasharray="3 3"
                    label={{ value: 'Forecast →', position: 'insideTopRight', fontSize: 10, fill: '#475569' }}
                  />
                )}
                <Area
                  type="linear"
                  dataKey="actual"
                  name="Billed Revenue"
                  fill="url(#actualGrad)"
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  dot={<ActualDot />}
                  activeDot={{ r: 5, fill: '#1D4ED8', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
                {showCollected && (
                  <Line
                    type="linear"
                    dataKey="collected"
                    name="Cash Collected"
                    stroke="#059669"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, fill: '#059669', stroke: '#FFFFFF', strokeWidth: 2 }}
                    isAnimationActive={false}
                    connectNulls={false}
                  />
                )}
                {showFit && (
                  <Line
                    type="monotone"
                    dataKey="fitted"
                    name="Model Fit"
                    stroke="#94A3B8"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={false}
                    isAnimationActive={false}
                    connectNulls={false}
                  />
                )}
                <Area
                  type="linear"
                  dataKey="ci_band"
                  name="90% Confidence Band"
                  fill="#14B8A6"
                  fillOpacity={0.22}
                  stroke="#14B8A6"
                  strokeWidth={1}
                  strokeOpacity={0.45}
                  activeDot={false}
                  isAnimationActive={false}
                  connectNulls={true}
                />
                <Line
                  type="linear"
                  dataKey="forecast_line"
                  name="3M ML Forecast"
                  stroke="#0F766E"
                  strokeWidth={2.75}
                  strokeDasharray="6 4"
                  dot={<ForecastDot />}
                  activeDot={{ r: 6, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={false}
                  connectNulls={true}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {confTier === 'Low (Volatile)' && (
            <div className="mt-3 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Historical monthly billing is volatile (MAPE {fm.mape}%). Pair this trend with the <b>13-Week Cash Schedule</b> in Sales Intelligence for near-term planning.
              </span>
            </div>
          )}
        </div>

        {/* Automated Executive Insights */}
        <div className="xl:col-span-4 card p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-600" />
              Executive Insights
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs text-blue-600 hover:underline font-medium flex items-center gap-0.5"
            >
              Deep Dive <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2.5 overflow-y-auto flex-1 pr-1 max-h-[380px]">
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
            {(!anomalies?.insights || anomalies.insights.length === 0) && (
              <div className="text-xs text-slate-400 text-center py-8">
                Create more invoices to unlock automated insights.
              </div>
            )}
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};
