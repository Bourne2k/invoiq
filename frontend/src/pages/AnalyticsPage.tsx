import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  FilePlus2,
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
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  apiFetch,
  formatCompactCurrency,
  formatINR,
  formatMonthLabel,
  formatShortLabel,
  formatWholeCurrency,
} from '../api';
import { NavIntent } from '../components/CommandPalette';
import { GrowthHubTab } from '../components/GrowthHubTab';
import { Gstr1PackTab } from '../components/Gstr1PackTab';
import { InfoTip } from '../components/ui/InfoTip';
import { AnalyticsSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
  initialTab?: string;
  onNavigate?: (page: string, intent?: NavIntent) => void;
}

type TabId = 'growth' | 'cashflow' | 'rfm' | 'profitability' | 'gstr1';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'growth', label: 'Growth' },
  { id: 'cashflow', label: 'Cash Flow' },
  { id: 'rfm', label: 'Clients' },
  { id: 'profitability', label: 'Margins' },
  { id: 'gstr1', label: 'GST' },
];

const SEG_COLORS: Record<string, string> = {
  Champions: '#059669',
  Loyal: '#2563EB',
  'Potential Loyalist': '#0EA5E9',
  New: '#8B5CF6',
  'At-Risk': '#D97706',
  Hibernating: '#DC2626',
};

function readInitialTab(): TabId {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/');
  if (parts[0] === 'analytics' && TABS.some((t) => t.id === parts[1])) {
    return parts[1] as TabId;
  }
  return 'growth';
}

export const AnalyticsPage: React.FC<Props> = ({ business, initialTab, onNavigate }) => {
  const toast = useToast();
  const [tab, setTab] = useState<TabId>(() => {
    if (initialTab && TABS.some((t) => t.id === initialTab)) return initialTab as TabId;
    return readInitialTab();
  });

  useEffect(() => {
    if (initialTab && TABS.some((t) => t.id === initialTab)) {
      setTab(initialTab as TabId);
    }
  }, [initialTab]);
  const [paretoMode, setParetoMode] = useState<'clients' | 'products'>('clients');
  const [rfmFilter, setRfmFilter] = useState<string>('at_risk');
  const [gstrPeriod, setGstrPeriod] = useState<{ start?: string; end?: string }>({});

  const [growthHub, setGrowthHub] = useState<any>(null);
  const [cashflowDeep, setCashflowDeep] = useState<any>(null);
  const [gstr1, setGstr1] = useState<any>(null);
  const [rfm, setRfm] = useState<any>(null);
  const [pareto, setPareto] = useState<any>(null);
  const [cashflow, setCashflow] = useState<any>(null);
  const [profitability, setProfitability] = useState<any>(null);
  const [loadingTab, setLoadingTab] = useState<boolean>(false);

  // Reset tab payloads when switching workspace
  useEffect(() => {
    setGrowthHub(null);
    setCashflowDeep(null);
    setGstr1(null);
    setRfm(null);
    setPareto(null);
    setCashflow(null);
    setProfitability(null);
  }, [business.id]);

  const loadTab = useCallback(
    async (targetTab: TabId, opts?: { force?: boolean; gstrStart?: string; gstrEnd?: string }) => {
      const force = Boolean(opts?.force);
      const fetchOpts = force ? { skipCache: true } : {};

      if (targetTab === 'growth' && (force || !growthHub)) {
        setLoadingTab(true);
        try {
          setGrowthHub(await apiFetch(`/api/analytics/${business.id}/growth-hub`, fetchOpts));
        } catch (e: any) {
          toast.error(e.message);
        } finally {
          setLoadingTab(false);
        }
      } else if (targetTab === 'cashflow' && (force || !cashflowDeep || !cashflow)) {
        setLoadingTab(true);
        try {
          const [cfd, cf] = await Promise.all([
            apiFetch(`/api/analytics/${business.id}/cashflow-deep`, fetchOpts),
            apiFetch(`/api/analytics/${business.id}/cashflow`, fetchOpts),
          ]);
          setCashflowDeep(cfd);
          setCashflow(cf);
        } catch (e: any) {
          toast.error(e.message);
        } finally {
          setLoadingTab(false);
        }
      } else if (targetTab === 'rfm' && (force || !rfm || !pareto)) {
        setLoadingTab(true);
        try {
          const [r, p] = await Promise.all([
            apiFetch(`/api/analytics/${business.id}/rfm`, fetchOpts),
            apiFetch(`/api/analytics/${business.id}/pareto`, fetchOpts),
          ]);
          setRfm(r);
          setPareto(p);
        } catch (e: any) {
          toast.error(e.message);
        } finally {
          setLoadingTab(false);
        }
      } else if (targetTab === 'profitability' && (force || !profitability || !cashflowDeep)) {
        setLoadingTab(true);
        try {
          const [pr, cfd] = await Promise.all([
            apiFetch(`/api/analytics/${business.id}/profitability`, fetchOpts),
            apiFetch(`/api/analytics/${business.id}/cashflow-deep`, fetchOpts),
          ]);
          setProfitability(pr);
          setCashflowDeep(cfd);
        } catch (e: any) {
          toast.error(e.message);
        } finally {
          setLoadingTab(false);
        }
      } else if (targetTab === 'gstr1' && (force || !gstr1 || opts?.gstrStart !== undefined || opts?.gstrEnd !== undefined)) {
        setLoadingTab(true);
        try {
          const params = new URLSearchParams();
          const st = opts?.gstrStart ?? gstrPeriod.start;
          const en = opts?.gstrEnd ?? gstrPeriod.end;
          if (st) params.set('start_date', st);
          if (en) params.set('end_date', en);
          const qs = params.toString() ? `?${params.toString()}` : '';
          setGstr1(await apiFetch(`/api/analytics/${business.id}/gstr1${qs}`, fetchOpts));
        } catch (e: any) {
          toast.error(e.message);
        } finally {
          setLoadingTab(false);
        }
      }
    },
    [business.id, growthHub, cashflowDeep, cashflow, rfm, pareto, profitability, gstr1, gstrPeriod]
  );

  // Lazy-fetch only the currently active tab
  useEffect(() => {
    loadTab(tab);
  }, [tab, business.id]);

  const selectTab = (id: TabId) => {
    setTab(id);
    window.location.hash = `#analytics/${id}`;
  };

  const paretoData = pareto ? (paretoMode === 'clients' ? pareto.clients_pareto : pareto.products_pareto) : [];
  const rfmRows = rfm
    ? rfmFilter === 'all'
      ? rfm.clients
      : rfmFilter === 'at_risk'
      ? rfm.at_risk_high_value
      : rfm.clients.filter((c: any) => c.segment === rfmFilter)
    : [];

  const renderEmptyState = (title: string, desc: string) => (
    <div className="card p-8 md:p-10 text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto border border-blue-100">
        <FilePlus2 className="w-6 h-6" />
      </div>
      <div className="max-w-md mx-auto">
        <h3 className="text-base font-bold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{desc}</p>
      </div>
      {onNavigate && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onNavigate('builder')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
          >
            <FilePlus2 className="w-3.5 h-3.5" /> Create First Invoice
          </button>
          <button
            type="button"
            onClick={() => onNavigate('clients')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Users className="w-3.5 h-3.5" /> Add Client
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1440px] mx-auto">
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Insights &amp; GST Reports</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track business health, upcoming cash flow, top &amp; slipping clients, item margins, and filing-ready GST tables.
          </p>
        </div>

        {/* Single-row scrollable accessible tablist with animated underline indicator + arrow key support */}
        <div
          role="tablist"
          aria-label="Insights sections"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const cur = TABS.findIndex((t) => t.id === tab);
            const next = e.key === 'ArrowRight' ? (cur + 1) % TABS.length : (cur - 1 + TABS.length) % TABS.length;
            selectTab(TABS[next].id);
            document.getElementById(`tab-${TABS[next].id}`)?.focus();
          }}
          className="flex items-center gap-1 border-b border-slate-200/90 overflow-x-auto no-scrollbar"
        >
          {TABS.map((t) => {
            const selected = tab === t.id;
            return (
              <button
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-controls={`panel-${t.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                key={t.id}
                onClick={() => selectTab(t.id)}
                className={`iq-tab relative shrink-0 px-3 sm:px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  selected ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
                {selected && (
                  <motion.span
                    layoutId="analytics-tab-underline"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute left-0 right-0 bottom-0 h-0.5 rounded-t bg-blue-600"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Lazy-loaded Tab Panels */}
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="min-h-[300px]">
        {loadingTab &&
          ((tab === 'growth' && !growthHub) ||
            (tab === 'cashflow' && (!cashflowDeep || !cashflow)) ||
            (tab === 'rfm' && (!rfm || !pareto)) ||
            (tab === 'profitability' && (!profitability || !cashflowDeep)) ||
            (tab === 'gstr1' && !gstr1)) && <AnalyticsSkeleton />}

        <AnimatePresence mode="wait">
          <motion.div
            key={`${business.id}-${tab}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
        {/* TAB 1: GROWTH & ASPIRATIONS HUB */}
        {tab === 'growth' && growthHub && (
          <GrowthHubTab
            business={business}
            data={growthHub}
            onNavigate={onNavigate}
            onGoalsSaved={() => {
              loadTab('growth', { force: true });
              toast.success('Business goals updated.');
            }}
          />
        )}

        {/* TAB 2: CASH FLOW, 13-WEEK ROLLING FORECAST & PROFIT-VS-CASH GAP */}
        {tab === 'cashflow' && cashflow && cashflowDeep && (
          cashflowDeep.profit_vs_cash.length === 0 && cashflow.client_reliability.length === 0 ? (
            renderEmptyState(
              'No Cash Flow History Yet',
              'Once you issue invoices and record payments, InvoIQ projects your 13-week rolling inflows, aging buckets, profit-vs-cash gap, and per-client payment reliability scores.'
            )
          ) : (
          <div className="space-y-5">
            {cashflowDeep.overdue_immediate_pool > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <b>{formatWholeCurrency(cashflowDeep.overdue_immediate_pool, business.currency)}</b> is already past due and rolled into Week 1 of the Expected bar below.
                </span>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('invoices', { status: 'overdue' })}
                    className="font-bold text-amber-900 underline inline-flex items-center gap-0.5"
                  >
                    Chase overdue <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-blue-600" /> Next 13 Weeks Cash Inflow
                    <InfoTip
                      label="About reliability-adjusted inflows"
                      text="Due Date shows when invoices are officially due. Expected shifts each invoice by how many days late that client usually pays."
                    />
                  </h3>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full tabular-nums">
                    Expected: {formatWholeCurrency(cashflowDeep.total_13w_expected, business.currency)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Official due dates vs. expected arrival based on client payment history
                </p>
                {cashflowDeep.cash_runway && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3.5 tabular-nums">
                    {[
                      { label: 'Past Due Now', val: cashflowDeep.cash_runway.past_due, cls: 'bg-amber-50 border-amber-200 text-amber-900' },
                      { label: 'Next 30d', val: cashflowDeep.cash_runway.days_0_30, cls: 'bg-blue-50 border-blue-200 text-blue-900' },
                      { label: '31–60d', val: cashflowDeep.cash_runway.days_31_60, cls: 'bg-slate-50 border-slate-200 text-slate-800' },
                      { label: '61–90d', val: cashflowDeep.cash_runway.days_61_90, cls: 'bg-slate-50 border-slate-200 text-slate-800' },
                    ].map((b) => (
                      <div key={b.label} className={`rounded-lg border px-2.5 py-1.5 ${b.cls}`}>
                        <div className="text-[9.5px] font-bold uppercase opacity-75">{b.label}</div>
                        <div className="text-xs font-extrabold mt-0.5">{formatCompactCurrency(b.val, business.currency)}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cashflowDeep.rolling_13_weeks} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="week_label"
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickFormatter={(s) => {
                          const match = String(s).match(/\(([^)]+)\)/);
                          return match ? match[1] : String(s).split(' ')[0];
                        }}
                        interval="preserveStartEnd"
                        minTickGap={28}
                        tickLine={false}
                      />
                      <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => formatCompactCurrency(v, business.currency)} axisLine={false} tickLine={false} width={52} />
                      <Tooltip
                        wrapperStyle={{ pointerEvents: 'none', maxWidth: '72vw', fontSize: '11px' }}
                        formatter={(v: any) => formatWholeCurrency(Number(v), business.currency)}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="contractual_inflow" name="Official Due" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="reliability_adjusted_inflow" name="Expected" fill="#2563EB" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {cashflowDeep.top_overdue_clients?.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Top Overdue — Chase First</div>
                    {cashflowDeep.top_overdue_clients.map((c: any) => (
                      <div key={c.client_id} className="flex items-center justify-between gap-2 text-xs py-1">
                        <div className="min-w-0 truncate">
                          <span className="font-semibold text-slate-900">{c.company_name}</span>
                          <span className="text-[10px] text-slate-400 ml-1.5">
                            {c.invoice_count} inv &middot; {c.max_days_overdue}d late
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="font-bold text-amber-700">{formatWholeCurrency(c.overdue_amount, business.currency)}</span>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('invoices', { status: 'overdue', q: c.company_name })}
                              className="text-[10.5px] font-bold text-blue-700 hover:underline whitespace-nowrap"
                            >
                              Chase →
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card p-5">
                <h3 className="font-bold text-sm text-slate-900 mb-1">Monthly Profit vs. Cash Received</h3>
                <p className="text-xs text-slate-500 mb-4">
                  Spotting months that looked profitable on paper but felt tight on cash
                </p>
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={cashflowDeep.profit_vs_cash} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={formatMonthLabel} interval="preserveStartEnd" minTickGap={28} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => formatCompactCurrency(v, business.currency)} axisLine={false} tickLine={false} width={52} />
                      <Tooltip
                        wrapperStyle={{ pointerEvents: 'none', maxWidth: '72vw', fontSize: '11px' }}
                        labelFormatter={formatMonthLabel}
                        formatter={(v: any) => formatWholeCurrency(Number(v), business.currency)}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="billed_revenue" name="Billed Revenue" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                      <Area type="linear" dataKey="cash_collected" name="Cash Collected" stroke="#059669" fill="#10B981" fillOpacity={0.16} strokeWidth={2} />
                      <Line type="linear" dataKey="gross_profit" name="Gross Profit" stroke="#1E3A8A" strokeWidth={2.2} dot={{ r: 2.5 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="card p-5">
                <h3 className="font-bold text-sm text-slate-900 mb-1 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-amber-600" /> Unpaid Invoices by Age
                </h3>
                <p className="text-xs text-slate-500 mb-4">Unpaid balances (net of credit notes) grouped by days overdue</p>
                <div className="h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cashflow.aging_buckets} margin={{ top: 6, right: 8, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#64748B' }} interval="preserveStartEnd" minTickGap={14} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => formatCompactCurrency(v, business.currency)} axisLine={false} tickLine={false} width={52} />
                      <Tooltip
                        wrapperStyle={{ pointerEvents: 'none', maxWidth: '72vw', fontSize: '11px' }}
                        formatter={(v: any, _n: any, props: any) => [
                          `${formatWholeCurrency(Number(v), business.currency)} (${props?.payload?.count || 0} inv)`,
                          'Outstanding',
                        ]}
                      />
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
                <p className="text-xs text-slate-500 mb-3">Sorted from highest late-payment risk to most punctual</p>
                <div className="overflow-auto max-h-[260px]">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Client</th>
                        <th className="py-2 px-3 text-right">Score</th>
                        <th className="py-2 px-3 text-right">Avg Late</th>
                        <th className="py-2 px-3 text-right">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {cashflow.client_reliability.map((c: any) => (
                        <tr key={c.client_id} className="hover:bg-slate-50">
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
                          <td className="py-2 px-3 text-right font-semibold">{formatWholeCurrency(c.outstanding, business.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {cashflow.expected_inflow?.length > 0 && (
              <div className="card p-5">
                <h3 className="font-bold text-sm text-slate-900 mb-1">Near-Term Due Date Calendar (Next 60 Days)</h3>
                <p className="text-xs text-slate-500 mb-3">Unpaid invoice value grouped by contractual due week</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {cashflow.expected_inflow.map((w: any) => (
                    <div key={w.week} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-center">
                      <div className="text-[10px] text-slate-500 font-semibold">{w.week}</div>
                      <div className="text-xs font-bold text-slate-900 mt-0.5 tabular-nums">
                        {formatCompactCurrency(w.expected_amount, business.currency)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          )
        )}

        {/* TAB 3: RFM QUINTILE SCORING & PARETO */}
        {tab === 'rfm' && rfm && pareto && (
          rfm.clients.length === 0 ? (
            renderEmptyState(
              'No Clients Scored Yet',
              'Issue your first invoice to unlock Recency-Frequency-Monetary (RFM) quintile scoring, Pareto 80/20 distribution curves, and client concentration risk checks.'
            )
          ) : (
          <div className="space-y-5">
            <div
              className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${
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
              <div className="flex gap-2.5 text-xs shrink-0 tabular-nums">
                <div className="px-3 py-1.5 rounded-lg bg-white/80 border border-slate-200">
                  Top 1: <span className="font-bold">{pareto.concentration_risk.top1_share_pct}%</span>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-white/80 border border-slate-200">
                  Top 3: <span className="font-bold">{pareto.concentration_risk.top3_share_pct}%</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="card p-5">
                <h3 className="font-bold text-sm text-slate-900 mb-1 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" /> Client Segments by Revenue
                  <InfoTip
                    label="What is RFM scoring?"
                    text="Scores every client 1–5 on Recency (how recently they bought), Frequency (how often), and Monetary value (how much they spent). Higher total = healthier relationship."
                  />
                </h3>
                <p className="text-xs text-slate-500 mb-4">Tap any segment to filter the client list below</p>
                {(() => {
                  const totalRev = rfm.segment_summary.reduce((acc: number, x: any) => acc + Number(x.total_revenue || 0), 0) || 1;
                  const maxRev = Math.max(...rfm.segment_summary.map((x: any) => Number(x.total_revenue || 0)), 1);
                  return (
                    <div className="space-y-3">
                      {rfm.segment_summary.map((s: any) => {
                        const rev = Number(s.total_revenue || 0);
                        const sharePct = (rev / totalRev) * 100;
                        const barPct = (rev / maxRev) * 100;
                        const color = SEG_COLORS[s.segment] || '#3B82F6';
                        const active = rfmFilter === s.segment;
                        return (
                          <button
                            type="button"
                            key={s.segment}
                            onClick={() => setRfmFilter(active ? 'all' : s.segment)}
                            className={`w-full text-left p-2.5 -mx-1 rounded-xl border transition ${
                              active ? 'bg-blue-50/70 border-blue-300 ring-1 ring-blue-200' : 'border-transparent hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                                <span className="font-bold text-slate-900 truncate">{s.segment}</span>
                                <span className="text-[10.5px] text-slate-400 shrink-0 tabular-nums">
                                  {s.count} client{s.count === 1 ? '' : 's'}
                                </span>
                              </div>
                              <div className="text-right tabular-nums shrink-0">
                                <span className="font-bold text-slate-900">{formatCompactCurrency(rev, business.currency)}</span>
                                <span className="text-[10.5px] text-slate-400 ml-1.5">{sharePct.toFixed(0)}%</span>
                              </div>
                            </div>
                            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{ width: `${Math.max(rev > 0 ? 3 : 0, barPct)}%`, backgroundColor: color }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              <div className="card p-5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h3 className="font-bold text-sm text-slate-900 flex items-center">
                    Top Revenue Share (80/20)
                    <InfoTip
                      label="What is 80/20 Pareto?"
                      text="Usually ~20% of clients or items generate ~80% of sales. The amber badge/line marks the 80% cumulative revenue threshold so you can spot over-reliance quickly."
                    />
                  </h3>
                  <div className="flex bg-slate-100 rounded-lg p-0.5 text-[11px] font-semibold shrink-0">
                    <button
                      type="button"
                      onClick={() => setParetoMode('clients')}
                      className={`px-2.5 py-1 rounded-md ${paretoMode === 'clients' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
                    >
                      Clients
                    </button>
                    <button
                      type="button"
                      onClick={() => setParetoMode('products')}
                      className={`px-2.5 py-1 rounded-md ${paretoMode === 'products' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
                    >
                      Products
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-500 mb-4">Top contributors &amp; cumulative share (amber marks 80%)</p>

                {/* Mobile: crisp ranked horizontal rows (zero angled/clumped X-axis text) */}
                <div className="md:hidden space-y-2.5">
                  {(() => {
                    const top = paretoData.slice(0, 8);
                    const maxP = Math.max(...top.map((d: any) => Number(d.revenue || 0)), 1);
                    return top.map((d: any, idx: number) => {
                      const pct = (Number(d.revenue || 0) / maxP) * 100;
                      const cum = Number(d.cum_pct || 0);
                      const inTop80 = idx === 0 || Number(top[idx - 1]?.cum_pct || 0) < 80;
                      return (
                        <div key={`${d.label}-${idx}`} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800 truncate min-w-0">
                              <span className="text-slate-400 mr-1">{idx + 1}.</span>
                              {d.label}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                              <span className="font-bold text-slate-900">{formatCompactCurrency(Number(d.revenue || 0), business.currency)}</span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  inTop80 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {cum.toFixed(0)}%
                              </span>
                            </div>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${inTop80 ? 'bg-blue-900' : 'bg-slate-400'}`}
                              style={{ width: `${Math.max(2, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>

                {/* Desktop: classic dual-axis Pareto curve */}
                <div className="hidden md:block h-[280px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={paretoData.slice(0, 8)} margin={{ top: 6, right: 8, left: 4, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickFormatter={(s) => formatShortLabel(String(s), 11)}
                        interval={0}
                        angle={-18}
                        textAnchor="end"
                        height={52}
                        tickLine={false}
                      />
                      <YAxis yAxisId="left" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => formatCompactCurrency(v, business.currency)} axisLine={false} tickLine={false} width={54} />
                      <YAxis yAxisId="right" orientation="right" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} width={40} />
                      <Tooltip
                        wrapperStyle={{ pointerEvents: 'none', maxWidth: '72vw', fontSize: '11px' }}
                        formatter={(value: any, name: string) =>
                          name.includes('%')
                            ? [`${Number(value).toFixed(1)}%`, name]
                            : [formatWholeCurrency(Number(value), business.currency), name]
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
                      <ReferenceLine yAxisId="right" y={80} stroke="#D97706" strokeDasharray="4 4" />
                      <Bar yAxisId="left" dataKey="revenue" name="Revenue" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                      <Line yAxisId="right" type="linear" dataKey="cum_pct" name="Cumulative %" stroke="#F59E0B" strokeWidth={2.5} dot={{ r: 3 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="font-bold text-sm text-slate-900">
                  {rfmFilter === 'at_risk'
                    ? 'Retention List (At-Risk High-Value)'
                    : rfmFilter === 'all'
                    ? `All Scored Clients (${rfm.clients.length})`
                    : `${rfmFilter} Clients (${rfmRows.length})`}
                </h3>
                <div className="flex flex-wrap items-center bg-slate-100 rounded-lg p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setRfmFilter('at_risk')}
                    className={`px-3 py-1 rounded-md ${rfmFilter === 'at_risk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
                  >
                    At-Risk ({rfm.at_risk_high_value.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRfmFilter('all')}
                    className={`px-3 py-1 rounded-md ${rfmFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
                  >
                    All ({rfm.clients.length})
                  </button>
                  {rfmFilter !== 'at_risk' && rfmFilter !== 'all' && (
                    <span className="px-2.5 py-1 rounded-md bg-blue-600 text-white ml-0.5">
                      {rfmFilter}
                    </span>
                  )}
                </div>
              </div>
              {rfmFilter === 'at_risk' && rfmRows.length === 0 ? (
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>No high-value clients are currently at risk of churning. Switch to <b>All Clients</b> to inspect every account.</span>
                </div>
              ) : (
              <div className="iq-table-wrap">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Client / Company</th>
                      <th className="py-2.5 px-3">Segment</th>
                      <th className="py-2.5 px-3 text-right">Last Order</th>
                      <th className="py-2.5 px-3 text-right">Orders</th>
                      <th className="py-2.5 px-3 text-right">Net Spend</th>
                      <th className="py-2.5 px-3 text-center">R-F-M</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {rfmRows.map((c: any) => (
                      <tr key={c.client_id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {c.company_name} <span className="font-normal text-slate-500">({c.name})</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white whitespace-nowrap"
                            style={{ backgroundColor: SEG_COLORS[c.segment] || '#64748B' }}
                          >
                            {c.segment}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium text-amber-700 whitespace-nowrap">{c.recency_days}d ago</td>
                        <td className="py-2.5 px-3 text-right">{c.frequency}</td>
                        <td className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{formatINR(c.monetary, business.currency)}</td>
                        <td className="py-2.5 px-3 text-center font-mono">{c.r_score}-{c.f_score}-{c.m_score}</td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('builder', { clientId: c.client_id })}
                              className="text-[11px] font-semibold text-blue-600 hover:underline"
                            >
                              New Invoice →
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </div>
          </div>
          )
        )}

        {/* TAB 4: PROFITABILITY, ITEM MARGINS & OPERATIONAL ALERTS */}
        {tab === 'profitability' && profitability && cashflowDeep && (
          profitability.by_category.length === 0 && (!profitability.by_item || profitability.by_item.length === 0) ? (
            renderEmptyState(
              'No Margin Data Yet',
              'Create invoices with catalog items (including unit COGS) to analyze gross profit by category, discount erosion, low-margin SKUs, and operational anomaly alerts.'
            )
          ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
              <div className="card p-4">
                <div className="text-[11px] text-slate-500 font-semibold uppercase">Discount Erosion (Line + Cart)</div>
                <div className="text-2xl font-bold text-red-600 mt-1">{formatWholeCurrency(profitability.discount_erosion_total, business.currency)}</div>
                <div className="text-xs text-slate-500 mt-0.5">{profitability.discount_erosion_pct}% of gross pre-discount sales</div>
              </div>
              <div className="card p-4">
                <div className="text-[11px] text-slate-500 font-semibold uppercase">Low-Margin SKUs Flagged (&lt;18%)</div>
                <div className="text-2xl font-bold text-amber-600 mt-1">{profitability.low_margin_count ?? profitability.low_margin_items.length}</div>
                <div className="text-xs text-slate-500 mt-0.5">Review unit pricing or item cost</div>
              </div>
              <div className="card p-4">
                <div className="text-[11px] text-slate-500 font-semibold uppercase">Active Operational Alerts</div>
                <div className="text-2xl font-bold text-blue-700 mt-1">{cashflowDeep.operational_alerts.length}</div>
                <div className="text-xs text-slate-500 mt-0.5">Dormant buyers, thin margins &amp; credit breaches</div>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="card p-5">
                <h3 className="font-bold text-sm text-slate-900 mb-3">Revenue vs. COGS vs. Gross Profit by Category</h3>
                <div className="h-[280px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={profitability.by_category} margin={{ top: 6, right: 8, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="category" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(s) => formatShortLabel(String(s), 10)} interval="preserveStartEnd" minTickGap={16} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => formatCompactCurrency(v, business.currency)} axisLine={false} tickLine={false} width={52} />
                      <Tooltip
                        wrapperStyle={{ pointerEvents: 'none', maxWidth: '72vw', fontSize: '11px' }}
                        formatter={(v: any) => formatWholeCurrency(Number(v), business.currency)}
                      />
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
                            a.severity === 'critical' ? 'bg-red-50/70 border-red-200' : 'bg-amber-50/70 border-amber-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">{a.title}</span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 shrink-0">
                              {a.category}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">{a.detail}</div>
                          {a.action_page && onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate(a.action_page, a.action_params)}
                              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                            >
                              {a.action_label || 'Open'} <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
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
                          <span className="font-bold text-red-700 tabular-nums">{it.margin_pct}% margin</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {profitability.by_item?.length > 0 && (
              <div className="card p-5">
                <h3 className="font-bold text-sm text-slate-900 mb-3">Item-Level Profitability Breakdown (Top 15)</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Item / Service</th>
                        <th className="py-2.5 px-3 text-right">Qty</th>
                        <th className="py-2.5 px-3 text-right">Net Revenue</th>
                        <th className="py-2.5 px-3 text-right">COGS</th>
                        <th className="py-2.5 px-3 text-right">Gross Profit</th>
                        <th className="py-2.5 px-3 text-right">Discount Lost</th>
                        <th className="py-2.5 px-3 text-right">Margin %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {profitability.by_item.map((it: any) => (
                        <tr key={it.item_name} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{it.item_name}</td>
                          <td className="py-2.5 px-3 text-right">{it.quantity}</td>
                          <td className="py-2.5 px-3 text-right">{formatWholeCurrency(it.revenue, business.currency)}</td>
                          <td className="py-2.5 px-3 text-right text-slate-500">{formatWholeCurrency(it.cogs, business.currency)}</td>
                          <td className="py-2.5 px-3 text-right font-semibold text-emerald-700">{formatWholeCurrency(it.gross_profit, business.currency)}</td>
                          <td className="py-2.5 px-3 text-right text-amber-700">{formatWholeCurrency(it.discount_lost, business.currency)}</td>
                          <td className="py-2.5 px-3 text-right">
                            <span className={`font-bold ${it.margin_pct < 18 ? 'text-red-600' : 'text-emerald-700'}`}>
                              {it.margin_pct}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
          )
        )}

        {/* TAB 5: CA-READY GSTR-1 & TABLE 12 HSN PACK */}
        {tab === 'gstr1' && gstr1 && (
          <Gstr1PackTab
            business={business}
            gstr1={gstr1}
            startDate={gstrPeriod.start || ''}
            endDate={gstrPeriod.end || ''}
            onFilterPeriod={(st, en) => {
              setGstrPeriod({ start: st, end: en });
              loadTab('gstr1', { force: true, gstrStart: st, gstrEnd: en });
            }}
          />
        )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
