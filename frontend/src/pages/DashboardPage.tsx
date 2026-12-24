import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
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
import { NavIntent } from '../components/CommandPalette';
import { InfoTip } from '../components/ui/InfoTip';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile } from '../types';
import { toLocalISO } from '../utils/format';

interface Props {
  business: BusinessProfile;
  onNavigate: (page: string, intent?: NavIntent) => void;
}

const ForecastDot = (props: any) => {
  const { cx, cy, payload, activeMonth } = props;
  if (cx == null || cy == null || !payload?.is_forecast) return null;
  const isActive = activeMonth && payload.month === activeMonth;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={isActive ? 6 : 4}
      fill="#0F766E"
      stroke="#FFFFFF"
      strokeWidth={isActive ? 2.5 : 1.75}
    />
  );
};

const SelectedDot = (props: any) => {
  const { cx, cy, payload, activeMonth } = props;
  if (cx == null || cy == null || payload?.actual_full == null) return null;
  if (!activeMonth || payload.month !== activeMonth) return null;
  return <circle cx={cx} cy={cy} r={5} fill="#1D4ED8" stroke="#FFFFFF" strokeWidth={2.5} />;
};

export const DashboardPage: React.FC<Props> = ({ business, onNavigate }) => {
  const toast = useToast();
  const [bundle, setBundle] = useState<any>(null);
  const [range, setRange] = useState<'all' | '12m' | '6m'>('all');
  const [showFit, setShowFit] = useState(true);
  const [showCollected, setShowCollected] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    let qs = '';
    if (range !== 'all') {
      const d = new Date();
      d.setMonth(d.getMonth() - (range === '12m' ? 12 : 6));
      qs = `?start_date=${toLocalISO(d)}`;
    }
    apiFetch(`/api/analytics/${business.id}/dashboard-bundle${qs}`, { signal: ctrl.signal })
      .then((res) => {
        if (!ctrl.signal.aborted) setBundle(res);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') toast.error(err.message || 'Failed to load overview.');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [business.id, range]);

  const overview = bundle?.overview;
  const forecast = bundle?.forecast;
  const anomalies = bundle?.anomalies;

  const { chartData, anchorMonth, firstForecastMonth, lastForecastMonth, windowLabel, mtdRow, defaultIdx } = useMemo(() => {
    const raw: any[] = forecast?.series || [];
    const partialRow = raw.find((r) => !r.is_forecast && r.is_partial) || null;
    // Exclude the incomplete current month from the solid actual line so it never plunges vertically to ₹0
    const completedRows = raw.filter((r) => !r.is_forecast && !r.is_partial);
    const forecastRows = raw.filter((r) => r.is_forecast || r.is_forecast_overlay);

    const sliceCount = range === '6m' ? 6 : range === '12m' ? 12 : completedRows.length;
    const slicedActuals = completedRows.slice(-sliceCount);
    const combined = [...slicedActuals, ...forecastRows.filter((fr) => !slicedActuals.some((a) => a.month === fr.month))];

    const anchor =
      (forecast?.metrics?.anchor_month && slicedActuals.some((r) => r.month === forecast.metrics.anchor_month)
        ? forecast.metrics.anchor_month
        : slicedActuals[slicedActuals.length - 1]?.month) || null;

    const mapped = combined.map((row: any) => {
      const isAnchor = anchor && row.month === anchor && !row.is_forecast && !row.is_forecast_overlay;
      const inForecast = Boolean(row.is_forecast || row.is_forecast_overlay);
      const isPartialOverlay = Boolean(row.is_forecast_overlay);
      return {
        ...row,
        actual_full: !row.is_forecast && !row.is_partial ? row.actual : null,
        collected_full: !row.is_forecast && !row.is_partial ? row.collected : null,
        fitted_full: !row.is_forecast && !row.is_partial ? row.fitted : null,
        forecast_line: inForecast ? row.forecast : isAnchor ? row.actual : null,
        is_forecast_point: inForecast,
        is_mtd_overlay: isPartialOverlay,
        ci_band:
          inForecast && row.lower_bound != null && row.upper_bound != null
            ? [row.lower_bound, row.upper_bound]
            : isAnchor && row.actual != null
            ? [row.actual, row.actual]
            : null,
      };
    });

    const defIdx = Math.max(0, slicedActuals.length - 1);
    return {
      chartData: mapped,
      anchorMonth: anchor,
      firstForecastMonth: forecastRows[0]?.month || anchor,
      lastForecastMonth: forecastRows[forecastRows.length - 1]?.month || null,
      windowLabel: range === '6m' ? '6-Month' : range === '12m' ? '12-Month' : `${slicedActuals.length}-Month`,
      mtdRow: partialRow,
      defaultIdx: defIdx,
    };
  }, [forecast, range]);

  useEffect(() => {
    setSelectedIdx(null);
  }, [business.id, range]);

  if (loading && !bundle) return <DashboardSkeleton />;
  if (!overview || !forecast) {
    return <div className="p-8 text-sm text-slate-500">No data available yet.</div>;
  }

  const fm = forecast.metrics;
  const confTier: string = fm.confidence_tier || 'Moderate';
  const accuracyPct = Math.max(0, Math.round(100 - Number(fm.mape || 0)));
  const activeIdx =
    selectedIdx != null && selectedIdx >= 0 && selectedIdx < chartData.length ? selectedIdx : defaultIdx;
  const activePoint = chartData[activeIdx] || null;
  const activeMonth = activePoint?.month || null;
  const confBadgeClass =
    confTier === 'High'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : confTier === 'Moderate'
      ? 'bg-blue-50 text-blue-700 border-blue-200'
      : 'bg-amber-50 text-amber-800 border-amber-300';

  const kpiCards = [
    {
      label: 'Net Revenue',
      tip: 'Total finalized invoices minus credit notes in the selected period.',
      value: formatWholeCurrency(overview.net_revenue, business.currency),
      sub:
        overview.credit_note_total > 0
          ? `Gross ${formatCompactCurrency(overview.total_revenue, business.currency)} • ${overview.invoice_count} inv`
          : `${overview.invoice_count} inv • Avg ${formatCompactCurrency(overview.aov, business.currency)}`,
      icon: DollarSign,
      accent: 'text-blue-600 bg-blue-50',
      onClick: () => onNavigate('invoices', { status: 'all' }),
      cta: 'View invoices →',
    },
    {
      label: 'Collected',
      tip: 'Total cash received against invoices issued in this period.',
      value: formatWholeCurrency(overview.net_collected, business.currency),
      sub: `${overview.collection_rate_pct}% collected so far`,
      icon: TrendingUp,
      accent: 'text-emerald-600 bg-emerald-50',
      onClick: () => onNavigate('invoices', { status: 'paid' }),
      cta: 'Paid invoices →',
    },
    {
      label: 'Unpaid Balance',
      tip: `Money clients still owe you. Avg. days to get paid (DSO): ${overview.dso_days} days.`,
      value: formatWholeCurrency(overview.outstanding_receivables, business.currency),
      sub: `${overview.overdue_count} overdue • ~${Math.round(overview.dso_days)}d to get paid`,
      icon: Clock,
      accent: overview.overdue_count > 0 ? 'text-amber-600 bg-amber-50' : 'text-slate-600 bg-slate-100',
      onClick: () => onNavigate('invoices', { status: overview.overdue_count > 0 ? 'overdue' : 'sent' }),
      cta: overview.overdue_count > 0 ? 'Chase overdue →' : 'View unpaid →',
    },
    {
      label: 'Gross Margin',
      tip: 'Share of revenue left after subtracting item cost (COGS) and discounts.',
      value: `${overview.gross_margin_pct}%`,
      sub: `Month change ${overview.mom_growth_pct >= 0 ? '+' : ''}${overview.mom_growth_pct}%${overview.mom_basis ? ` (${formatMonthLabel(overview.mom_basis.split(' vs ')[0])})` : ''}`,
      icon: Percent,
      accent: 'text-teal-600 bg-teal-50',
      onClick: () => onNavigate('analytics', { tab: 'profitability' }),
      cta: 'See margins →',
    },
  ];

  const handleIndustryKpiClick = (key: string) => {
    if (key === 'low_stock_risk_count') onNavigate('catalog', { lowStockOnly: true });
    else if (key === 'discount_erosion_pct') onNavigate('analytics', { tab: 'profitability' });
    else if (key === 'interstate_revenue_pct') onNavigate('analytics', { tab: 'gstr1' });
    else if (key === 'credit_utilization_pct') onNavigate('clients');
    else onNavigate('analytics', { tab: 'growth' });
  };

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1440px] mx-auto">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">{business.name}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Snapshot of revenue, payments owed, and what&apos;s projected next.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 text-xs" role="group" aria-label="Time window">
            {([
              { id: 'all', label: 'All Time' },
              { id: '12m', label: '12M' },
              { id: '6m', label: '6M' },
            ] as const).map((r) => (
              <button
                type="button"
                key={r.id}
                onClick={() => setRange(r.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition ${
                  range === r.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {r.label}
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
          className="card p-6 md:p-10 space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                <Sparkles className="w-3.5 h-3.5" /> Ready to Launch
              </span>
              <h2 className="text-xl font-bold text-slate-900 mt-3">Welcome to {business.name}</h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Issue your first invoice and this overview will automatically light up with revenue trends, overdue reminders, margin tracking, and GST reports.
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
              { title: '1. Add Clients', desc: 'Save Indian GST or overseas export customers.', page: 'clients', icon: Users, tint: 'bg-blue-50 text-blue-600 border-blue-100' },
              { title: '2. Build Catalog', desc: 'Add prices, item costs (for margin tracking) & HSN/SAC.', page: 'catalog', icon: Package, tint: 'bg-teal-50 text-teal-600 border-teal-100' },
              { title: '3. Send First Invoice', desc: 'Live preview, scannable UPI QR, FX rates & PDF.', page: 'builder', icon: FilePlus2, tint: 'bg-emerald-50 text-emerald-600 border-emerald-100' },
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
        <div className={`space-y-5 transition-opacity duration-150 ${loading ? 'opacity-60' : 'opacity-100'}`}>
          {/* Primary Clickable KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {kpiCards.map((k, idx) => {
              const Icon = k.icon;
              return (
                <motion.button
                  type="button"
                  key={k.label}
                  onClick={k.onClick}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04, duration: 0.22, ease: 'easeOut' }}
                  className="card-hover p-5 text-left flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide flex items-center">
                        {k.label}
                        <InfoTip label={`About ${k.label}`} text={k.tip} />
                      </span>
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${k.accent}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">{k.value}</div>
                    <div className="text-xs text-slate-500 mt-1 tabular-nums">{k.sub}</div>
                  </div>
                  <div className="text-[11px] font-semibold text-blue-600 mt-3 opacity-80 group-hover:opacity-100 group-hover:translate-x-0.5 transition">
                    {k.cta}
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* Clickable Adaptive Business KPIs */}
          {overview.industry_kpis?.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {overview.industry_kpis.map((ik: any) => (
                <button
                  type="button"
                  key={ik.key}
                  onClick={() => handleIndustryKpiClick(ik.key)}
                  className="bg-slate-900 hover:bg-slate-800 text-white rounded-xl px-4 py-3.5 flex items-center justify-between text-left transition"
                >
                  <div>
                    <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">{ik.label}</div>
                    <div className="text-lg font-bold mt-0.5 tabular-nums">
                      {ik.unit === business.currency
                        ? formatWholeCurrency(ik.value, business.currency)
                        : `${ik.value} ${ik.unit}`}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase shrink-0 ${
                      ik.status === 'warning'
                        ? 'bg-amber-500/20 text-amber-300'
                        : ik.status === 'good'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-blue-500/20 text-blue-300'
                    }`}
                  >
                    {ik.status}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Main Forecast Chart + Actionable Next Steps */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-blue-600" />
                    {windowLabel} Revenue &amp; 3-Month Outlook
                    <InfoTip
                      label="How this forecast works"
                      text={`Model: ${fm.model}. R² = ${Number(fm.r2).toFixed(2)}, ${fm.holdout_mape != null ? 'holdout ' : ''}error (MAPE) = ${fm.mape}%. Shaded teal band shows the likely 90% range.${fm.partial_month_excluded ? ' The current incomplete month is excluded from fitting so it does not skew the trend.' : ''}`}
                    />
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Solid blue = billed (net of credits), green = cash received, dashed teal = projected next 3 months.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                  <span className={`px-2.5 py-1 rounded-full font-semibold border ${confBadgeClass}`}>
                    {confTier} &middot; ~{accuracyPct}% est. accuracy
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 font-semibold border border-teal-200">
                    Next 3M: {formatWholeCurrency(fm.predicted_next_3m_total, business.currency)}
                  </span>
                </div>
              </div>

              {/* Series Toggles */}
              <div className="flex flex-wrap items-center gap-1.5 mb-3 text-[11px]">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 font-medium">
                  <span className="w-2.5 h-0.5 bg-blue-700 rounded" /> Net Revenue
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
                  <span className="w-2.5 h-0.5 bg-emerald-600 rounded" /> Cash Received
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
                  <span className="w-2.5 h-0.5 bg-slate-500 rounded" /> Trend
                </button>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 font-medium">
                  <span className="w-2.5 h-2.5 rounded-sm bg-teal-200 border border-teal-500" /> 3M Outlook
                </span>
              </div>

              {/* Pinned Interactive Readout Strip — updates on tap/hover/stepper so zero chart pixels are ever covered */}
              {activePoint && (
                <div className="mb-3 rounded-xl bg-slate-900 text-white px-3 py-2.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold whitespace-nowrap">{formatMonthLabel(activePoint.month)}</span>
                      {activePoint.is_forecast_point ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300 whitespace-nowrap">
                          {activePoint.is_mtd_overlay ? 'Projected (MTD in progress)' : 'Projected'}
                        </span>
                      ) : activePoint.invoice_count != null ? (
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">
                          {activePoint.invoice_count} inv
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedIdx(Math.max(0, activeIdx - 1))}
                        disabled={activeIdx <= 0}
                        className="p-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-30"
                        aria-label="Previous month"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedIdx(Math.min(chartData.length - 1, activeIdx + 1))}
                        disabled={activeIdx >= chartData.length - 1}
                        className="p-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-30"
                        aria-label="Next month"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-x-5 gap-y-1 tabular-nums text-[11px]">
                    {activePoint.actual_full != null && (
                      <div>
                        <span className="text-blue-300 mr-1.5">Net</span>
                        <span className="font-bold">{formatWholeCurrency(activePoint.actual_full, business.currency)}</span>
                      </div>
                    )}
                    {activePoint.collected_full != null && showCollected && (
                      <div>
                        <span className="text-emerald-300 mr-1.5">Cash</span>
                        <span className="font-bold">{formatWholeCurrency(activePoint.collected_full, business.currency)}</span>
                      </div>
                    )}
                    {activePoint.fitted_full != null && showFit && (
                      <div>
                        <span className="text-slate-400 mr-1.5">Trend</span>
                        <span className="font-medium text-slate-200">{formatWholeCurrency(activePoint.fitted_full, business.currency)}</span>
                      </div>
                    )}
                    {activePoint.is_forecast_point && activePoint.forecast != null && (
                      <div>
                        <span className="text-teal-300 mr-1.5">Forecast</span>
                        <span className="font-bold">{formatWholeCurrency(activePoint.forecast, business.currency)}</span>
                      </div>
                    )}
                    {activePoint.is_forecast_point && Array.isArray(activePoint.ci_band) && (
                      <div>
                        <span className="text-slate-400 mr-1.5">Range</span>
                        <span className="text-slate-200">
                          {formatCompactCurrency(activePoint.ci_band[0], business.currency)}–{formatCompactCurrency(activePoint.ci_band[1], business.currency)}
                        </span>
                      </div>
                    )}
                    {activePoint.is_mtd_overlay && (
                      <div>
                        <span className="text-amber-300 mr-1.5">MTD so far</span>
                        <span className="font-semibold">{formatWholeCurrency(activePoint.actual ?? 0, business.currency)}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="h-[260px] sm:h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    margin={{ top: 18, right: 12, left: 0, bottom: 4 }}
                    onMouseMove={(state: any) => {
                      if (typeof state?.activeTooltipIndex === 'number') setSelectedIdx(state.activeTooltipIndex);
                    }}
                    onClick={(state: any) => {
                      if (typeof state?.activeTooltipIndex === 'number') setSelectedIdx(state.activeTooltipIndex);
                    }}
                  >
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
                        fillOpacity={0.22}
                      />
                    )}
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 10, fill: '#64748B' }}
                      tickFormatter={formatMonthLabel}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                      minTickGap={28}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748B' }}
                      tickFormatter={(v) => formatCompactCurrency(v, business.currency)}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    <Tooltip
                      content={() => null}
                      cursor={{ stroke: '#334155', strokeWidth: 1, strokeDasharray: '3 3', strokeOpacity: 0.55 }}
                    />
                    {anchorMonth && (
                      <ReferenceLine
                        x={anchorMonth}
                        stroke="#64748B"
                        strokeDasharray="3 3"
                        label={{ value: 'Forecast →', position: 'top', fontSize: 10, fill: '#0F766E', offset: 4 }}
                      />
                    )}
                    {activeMonth && (
                      <ReferenceLine x={activeMonth} stroke="#1D4ED8" strokeOpacity={0.35} strokeWidth={1.5} />
                    )}
                    <Area
                      type="linear"
                      dataKey="actual_full"
                      name="Net Revenue"
                      fill="url(#actualGrad)"
                      stroke="#1D4ED8"
                      strokeWidth={2.25}
                      dot={<SelectedDot activeMonth={activeMonth} />}
                      activeDot={{ r: 5, fill: '#1D4ED8', stroke: '#FFFFFF', strokeWidth: 2 }}
                      isAnimationActive={false}
                      connectNulls={false}
                    />
                    {showCollected && (
                      <Line
                        type="linear"
                        dataKey="collected_full"
                        name="Cash Received"
                        stroke="#059669"
                        strokeWidth={1.75}
                        dot={false}
                        activeDot={{ r: 4, fill: '#059669', stroke: '#FFFFFF', strokeWidth: 2 }}
                        isAnimationActive={false}
                        connectNulls={false}
                      />
                    )}
                    {showFit && (
                      <Line
                        type="monotone"
                        dataKey="fitted_full"
                        name="Trend Line"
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
                      name="Likely Range"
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
                      name="3M Outlook"
                      stroke="#0F766E"
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                      dot={<ForecastDot activeMonth={activeMonth} />}
                      activeDot={{ r: 6, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 2 }}
                      isAnimationActive={false}
                      connectNulls={true}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              {mtdRow && (
                <div className="mt-2.5 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                  <span>
                    <b className="text-slate-800">{formatMonthLabel(mtdRow.month)} (in progress):</b>{' '}
                    {formatWholeCurrency(mtdRow.actual, business.currency)} billed &middot; {mtdRow.invoice_count} inv
                  </span>
                  <span className="text-[10px] text-slate-500">Excluded from line so partial month doesn&apos;t look like a drop</span>
                </div>
              )}
              {confTier === 'Low (Volatile)' && (
                <div className="mt-3 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    Monthly sales swing significantly. Use the <b>13-Week Cash Schedule</b> for short-term cash planning.
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('analytics', { tab: 'cashflow' })}
                    className="font-bold text-amber-900 underline"
                  >
                    Open schedule →
                  </button>
                </div>
              )}
            </div>

            {/* Actionable Highlights */}
            <div className="xl:col-span-4 card p-5 flex flex-col">
              <div className="flex items-center justify-between mb-3 gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-teal-600" />
                    Action Highlights
                  </h2>
                  {range !== 'all' && (
                    <span className="text-[10px] text-slate-400 font-medium">Based on all-time history</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics', { tab: 'growth' })}
                  className="text-xs text-blue-600 hover:underline font-medium flex items-center gap-0.5 shrink-0"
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
                    {ins.action_page && (
                      <button
                        type="button"
                        onClick={() => onNavigate(ins.action_page, ins.action_params)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-slate-900 hover:underline"
                      >
                        {ins.action_label || 'Take action'} <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
                {(!anomalies?.insights || anomalies.insights.length === 0) && (
                  <div className="text-xs text-slate-400 text-center py-8">
                    Issue a few more invoices to unlock automatic highlights.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
