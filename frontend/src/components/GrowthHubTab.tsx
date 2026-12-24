import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Edit3,
  FilePlus2,
  Filter,
  Globe,
  Package,
  Save,
  Sliders,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiFetch, formatWholeCurrency } from '../api';
import { NavIntent } from './CommandPalette';
import { InfoTip } from './ui/InfoTip';
import { useToast } from './ui/Toast';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
  data: any;
  onGoalsSaved: () => void;
  onNavigate?: (page: string, intent?: NavIntent) => void;
}

export const GrowthHubTab: React.FC<Props> = ({ business, data, onGoalsSaved, onNavigate }) => {
  const toast = useToast();
  const [editingGoals, setEditingGoals] = useState(false);
  const [mTarget, setMTarget] = useState(String(data.goals.monthly_revenue_target));
  const [qTarget, setQTarget] = useState(String(data.goals.quarterly_revenue_target));
  const [aTarget, setATarget] = useState(String(data.goals.annual_revenue_target));
  const [gmTarget, setGmTarget] = useState(String(data.goals.target_gross_margin_pct));
  const [dsoTarget, setDsoTarget] = useState(String(data.goals.target_dso_days ?? 20));
  const [milestoneLabel, setMilestoneLabel] = useState(data.goals.milestone_label || '');
  const [savingGoals, setSavingGoals] = useState(false);

  // Keep form fields synchronized when goals refresh after save or workspace change
  useEffect(() => {
    setMTarget(String(data.goals.monthly_revenue_target));
    setQTarget(String(data.goals.quarterly_revenue_target));
    setATarget(String(data.goals.annual_revenue_target));
    setGmTarget(String(data.goals.target_gross_margin_pct));
    setDsoTarget(String(data.goals.target_dso_days ?? 20));
    setMilestoneLabel(data.goals.milestone_label || '');
  }, [
    data.goals.monthly_revenue_target,
    data.goals.quarterly_revenue_target,
    data.goals.annual_revenue_target,
    data.goals.target_gross_margin_pct,
    data.goals.target_dso_days,
    data.goals.milestone_label,
  ]);

  // Interactive What-If Growth Simulator Sliders
  const [priceLiftPct, setPriceLiftPct] = useState(5);
  const [discountTrimPct, setDiscountTrimPct] = useState(2);
  const [newClients, setNewClients] = useState(3);
  const [repeatLiftPct, setRepeatLiftPct] = useState(10);

  const base = data.simulator_baseline;
  const baseRev = Number(base.annual_revenue || 0);
  const baseMargin = Number(base.gross_margin_pct || 25) / 100;
  const baseProfit = baseRev * baseMargin;
  const baseCogs = baseRev * (1 - baseMargin);

  // Mathematically grounded What-If projection:
  // 1) Volume lift from new clients + higher repeat rate
  const avgRevPerClient = base.active_clients > 0 ? baseRev / base.active_clients : base.aov * 4;
  const addedClientRev = newClients * avgRevPerClient;
  const repeatRev = baseRev * (repeatLiftPct / 100);
  const volumeRev = baseRev + addedClientRev + repeatRev;
  const volumeCogs = baseCogs * (baseRev > 0 ? volumeRev / baseRev : 1);

  // 2) Price lift & discount trim go straight to top-line & bottom-line with 0 extra COGS
  const priceGain = volumeRev * (priceLiftPct / 100);
  const effectiveTrim = Math.min(discountTrimPct, Number(base.discount_erosion_pct || 0));
  const discountGain = volumeRev * (effectiveTrim / 100);

  const simRevenue = volumeRev + priceGain + discountGain;
  const simProfit = Math.max(0, simRevenue - volumeCogs);
  const extraProfit = simProfit - baseProfit;
  const simMarginPct = simRevenue > 0 ? (simProfit / simRevenue) * 100 : 0;

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGoals(true);
    try {
      await apiFetch(`/api/analytics/${business.id}/goals`, {
        method: 'PUT',
        body: JSON.stringify({
          monthly_revenue_target: Number(mTarget),
          quarterly_revenue_target: Number(qTarget),
          annual_revenue_target: Number(aTarget),
          target_gross_margin_pct: Number(gmTarget),
          target_dso_days: Number(dsoTarget),
          milestone_label: milestoneLabel,
        }),
      });
      setEditingGoals(false);
      onGoalsSaved();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save goals.');
    } finally {
      setSavingGoals(false);
    }
  };

  const hasData = data.has_data !== false && data.health_scorecard?.total_score != null;
  const setup = data.setup_status || { clients_count: 0, catalog_count: 0, invoices_count: 0 };
  const score = data.health_scorecard?.total_score ?? 0;
  const scoreColor =
    score >= 82 ? 'text-emerald-600' : score >= 68 ? 'text-blue-600' : score >= 52 ? 'text-amber-600' : 'text-red-600';

  const conf = data.forecast_confidence;
  const confStyle =
    conf.tier === 'High'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
      : conf.tier === 'Moderate'
      ? 'bg-blue-50 border-blue-200 text-blue-900'
      : 'bg-amber-50 border-amber-200 text-amber-900';

  if (!hasData) {
    const steps = [
      {
        done: setup.clients_count > 0,
        title: 'Add your first client',
        desc: 'Domestic GST or foreign export client (USD/EUR/GBP).',
        cta: 'Go to Clients',
        page: 'clients',
        icon: Users,
      },
      {
        done: setup.catalog_count > 0,
        title: 'Add products or services',
        desc: 'Include COGS so margin & discount analytics work automatically.',
        cta: 'Go to Catalog',
        page: 'catalog',
        icon: Package,
      },
      {
        done: setup.invoices_count > 0,
        title: 'Create your first invoice',
        desc: 'Unlocks Health Scorecard, Forecast, RFM, Cash Flow & GSTR-1.',
        cta: 'Open Builder',
        page: 'builder',
        icon: FilePlus2,
      },
    ];
    const completedCount = steps.filter((s) => s.done).length;
    return (
      <div className="space-y-5">
        <div className="card p-6 md:p-8 bg-gradient-to-br from-white via-blue-50/40 to-teal-50/40">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">
                <Sparkles className="w-3.5 h-3.5" /> Brand-New Workspace
              </span>
              <h3 className="text-xl font-bold text-slate-900 mt-3">
                Welcome to {business.name} — Let&apos;s activate your analytics
              </h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                No invoices have been finalized yet, so your Business Health Score, revenue forecast, and growth levers are paused instead of showing placeholder zeros. Complete the 3 quick steps below to bring everything to life.
              </p>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-slate-900 text-white text-center shrink-0 min-w-[110px]">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Setup</div>
              <div className="text-2xl font-black mt-0.5 tabular-nums">{completedCount}/3</div>
              <div className="text-[10px] text-teal-300 font-semibold">Complete</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
            {steps.map((st, idx) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.title}
                  className={`p-4 rounded-xl border transition flex flex-col justify-between gap-3 ${
                    st.done ? 'bg-emerald-50/70 border-emerald-200' : 'bg-white border-slate-200 hover:border-blue-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${st.done ? 'bg-emerald-600 text-white' : 'bg-blue-50 text-blue-700'}`}>
                        {st.done ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                      </div>
                      <span className="text-[10px] font-bold uppercase text-slate-400">Step {idx + 1}</span>
                    </div>
                    <div className="font-bold text-sm text-slate-900">{st.title}</div>
                    <p className="text-[11px] text-slate-500 mt-1">{st.desc}</p>
                  </div>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(st.page)}
                      className={`inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-lg text-xs font-semibold transition ${
                        st.done
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {st.done ? 'View' : st.cta} <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Row: Business Health Scorecard + Top 3 Quantified Growth Levers */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-blue-600" /> Business Health Scorecard
                </h3>
                <p className="text-[11px] text-slate-500">5-pillar holistic diagnostic for solo founders &amp; SMB owners</p>
              </div>
              <div className="text-right">
                <div className={`text-3xl font-black leading-none ${scoreColor}`}>
                  {score}<span className="text-sm text-slate-400 font-semibold">/100</span>
                </div>
                <div className="text-[11px] font-bold text-slate-700 mt-1">{data.health_scorecard.grade}</div>
              </div>
            </div>

            <div className="space-y-2.5 mt-4">
              {data.health_scorecard.pillars.map((p: any) => {
                const pct = Math.round((p.score / p.max) * 100);
                return (
                  <div key={p.name}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-semibold text-slate-700">{p.name}</span>
                      <span className="text-slate-500">
                        {p.metric} &middot; <b className="text-slate-900">{p.score}/{p.max}</b>
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.55, ease: 'easeOut' }}
                        className={`h-full rounded-full ${pct >= 75 ? 'bg-emerald-500' : pct >= 55 ? 'bg-blue-500' : 'bg-amber-500'}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={`mt-4 p-2.5 rounded-lg border text-[11px] ${confStyle}`}>
            <b>Forecast Confidence: {conf.tier}</b> — {conf.note}
          </div>
        </div>

        <div className="xl:col-span-7 card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-500" /> Top 3 Actions to Grow Faster
              </h3>
              <p className="text-[11px] text-slate-500">Highest-impact moves based on your billing &amp; margin data</p>
            </div>
            {data.attainment.export_share_pct > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 text-[11px] font-bold tabular-nums">
                <Globe className="w-3.5 h-3.5" /> Exports: {data.attainment.export_share_pct}% ({formatWholeCurrency(data.attainment.export_revenue, business.currency)})
              </span>
            )}
          </div>

          <div className="space-y-3">
            {data.top_levers.map((lv: any, i: number) => (
              <div key={i} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-900">{i + 1}. {lv.title}</div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{lv.action}</p>
                  {lv.action_page && onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(lv.action_page, lv.action_params)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                    >
                      {lv.action_label || 'Open'} <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <span className="shrink-0 self-start sm:self-center px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-extrabold text-blue-700 tabular-nums">
                  {lv.impact_label}
                </span>
              </div>
            ))}
          </div>

          {/* Quote-to-Cash Funnel Mini-Strip */}
          <div className="pt-2 border-t border-slate-100 grid grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-100">
              <div className="text-[10px] font-bold uppercase text-blue-700 flex items-center gap-1">
                <Filter className="w-3 h-3" /> Open Quote Pipeline
              </div>
              <div className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                {formatWholeCurrency(data.quote_funnel.open_pipeline_value, business.currency)}
              </div>
              <div className="text-[10px] text-slate-500">{data.quote_funnel.open_quotes_count} active quote(s)</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Quote Win Rate</div>
              <div className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">{data.quote_funnel.win_rate_pct}%</div>
              <div className="text-[10px] text-slate-500">
                {data.quote_funnel.converted_count} converted{data.quote_funnel.avg_days_to_close != null ? ` • avg ${data.quote_funnel.avg_days_to_close}d` : ''}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-600">Annualized Run-Rate</div>
              <div className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                {formatWholeCurrency(data.attainment.annualized_run_rate, business.currency)}
              </div>
              <div className="text-[10px] text-slate-500">Based on trailing 3M pace</div>
            </div>
          </div>
        </div>
      </div>

      {/* Middle Row: Goals & Aspirations Tracker + Milestone Ladder */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-emerald-600" /> Revenue Goals &amp; Aspirations — {data.goals.milestone_label}
            </h3>
            <p className="text-[11px] text-slate-500">
              Track live attainment against your own monthly, quarterly, and annual targets.
            </p>
          </div>
          <button
            onClick={() => setEditingGoals(!editingGoals)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="w-3.5 h-3.5" /> {editingGoals ? 'Close Editor' : 'Customize Targets'}
          </button>
        </div>

        {editingGoals && (
          <form onSubmit={handleSaveGoals} className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">Aspiration / Milestone Title</label>
              <input value={milestoneLabel} onChange={(e) => setMilestoneLabel(e.target.value)} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Target Gross Margin %</label>
              <input type="number" min="1" max="95" step="0.5" value={gmTarget} onChange={(e) => setGmTarget(e.target.value)} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Target DSO (Days)</label>
              <input type="number" min="1" max="120" value={dsoTarget} onChange={(e) => setDsoTarget(e.target.value)} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Monthly Target</label>
              <input type="number" min="1" value={mTarget} onChange={(e) => setMTarget(e.target.value)} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Quarterly Target</label>
              <input type="number" min="1" value={qTarget} onChange={(e) => setQTarget(e.target.value)} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Annual Target</label>
              <input type="number" min="1" value={aTarget} onChange={(e) => setATarget(e.target.value)} className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5" />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={savingGoals} className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-60">
                <Save className="w-3.5 h-3.5" /> {savingGoals ? 'Saving...' : 'Save Goals'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              title: 'This Month Target',
              actual: data.attainment.current_month_revenue,
              target: data.goals.monthly_revenue_target,
              pct: data.attainment.monthly_pct,
              sub:
                data.attainment.required_daily_run_rate > 0
                  ? `${data.attainment.days_left_in_month}d left · Need ${formatWholeCurrency(data.attainment.required_daily_run_rate, business.currency)}/day`
                  : 'Monthly goal achieved!',
            },
            {
              title: 'This Quarter Target',
              actual: data.attainment.current_quarter_revenue,
              target: data.goals.quarterly_revenue_target,
              pct: data.attainment.quarterly_pct,
              sub: `Target: ${formatWholeCurrency(data.goals.quarterly_revenue_target, business.currency)}`,
            },
            {
              title: 'Trailing 12M vs Annual Goal',
              actual: data.attainment.trailing_12m_revenue,
              target: data.goals.annual_revenue_target,
              pct: data.attainment.annual_pct,
              sub: `Target: ${formatWholeCurrency(data.goals.annual_revenue_target, business.currency)}`,
            },
          ].map((g) => (
            <div key={g.title} className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">{g.title}</span>
                <span className={`font-extrabold tabular-nums ${g.pct >= 100 ? 'text-emerald-600' : 'text-blue-700'}`}>{g.pct}%</span>
              </div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">{formatWholeCurrency(g.actual, business.currency)}</div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${g.pct >= 100 ? 'bg-emerald-500' : 'bg-blue-600'}`}
                  style={{ width: `${Math.min(100, g.pct)}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">{g.sub}</div>
            </div>
          ))}
        </div>

        {/* Growth Milestones Ladder */}
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">Annual Revenue Milestone Ladder</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {data.milestones.map((m: any) => (
              <div
                key={m.label}
                className={`p-2.5 rounded-xl border text-center ${
                  m.reached
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <div className="flex items-center justify-center gap-1 font-bold text-xs">
                  {m.reached && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                  {m.label}
                </div>
                <div className="text-[10px] mt-1 font-semibold">{m.reached ? 'Unlocked' : `${m.progress_pct}% there`}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Interactive What-If Growth & Profit Simulator */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-violet-600" /> What-If Profit Simulator
              <InfoTip
                label="How the simulator estimates profit"
                text="New clients & repeat orders scale revenue and cost together. Price increases & smaller discounts add straight to profit (assuming sales volume holds steady)."
              />
            </h3>
            <p className="text-[11px] text-slate-500">
              Slide to see how pricing, discount limits, and new clients affect your next 12 months.
            </p>
          </div>
          <span className="text-[11px] text-slate-500 tabular-nums">
            Baseline: <b>{formatWholeCurrency(baseRev, business.currency)}</b> rev &middot; <b>{base.gross_margin_pct}%</b> margin
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
          <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex justify-between font-semibold mb-1.5">
                <span>Price Adjustment</span>
                <span className="text-blue-700">+{priceLiftPct}%</span>
              </div>
              <input type="range" min="0" max="25" value={priceLiftPct} onChange={(e) => setPriceLiftPct(Number(e.target.value))} className="w-full accent-blue-600" />
              <div className="text-[10px] text-slate-500 mt-1">Goes straight to profit (assumes same volume)</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex justify-between font-semibold mb-1.5">
                <span>Trim Discounts</span>
                <span className="text-emerald-700">-{effectiveTrim}% {discountTrimPct > Number(base.discount_erosion_pct || 0) ? '(max)' : ''}</span>
              </div>
              <input type="range" min="0" max="10" step="0.5" value={discountTrimPct} onChange={(e) => setDiscountTrimPct(Number(e.target.value))} className="w-full accent-emerald-600" />
              <div className="text-[10px] text-slate-500 mt-1">Capped at current avg discount ({base.discount_erosion_pct}%)</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex justify-between font-semibold mb-1.5">
                <span>New Clients Won</span>
                <span className="text-violet-700">+{newClients} clients</span>
              </div>
              <input type="range" min="0" max="20" value={newClients} onChange={(e) => setNewClients(Number(e.target.value))} className="w-full accent-violet-600" />
              <div className="text-[10px] text-slate-500 mt-1">Active base: {base.active_clients} clients</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex justify-between font-semibold mb-1.5">
                <span>Repeat Order Growth</span>
                <span className="text-teal-700">+{repeatLiftPct}%</span>
              </div>
              <input type="range" min="0" max="40" value={repeatLiftPct} onChange={(e) => setRepeatLiftPct(Number(e.target.value))} className="w-full accent-teal-600" />
              <div className="text-[10px] text-slate-500 mt-1">Avg {base.avg_orders_per_client} orders/client/yr</div>
            </div>
          </div>

          <div className="xl:col-span-5 p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-blue-950 text-white space-y-3 tabular-nums">
            <div className="text-[11px] uppercase tracking-wider text-blue-300 font-bold flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" /> Simulated 12-Month Outcome
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="text-[11px] text-slate-400">Projected Revenue</div>
                <div className="text-xl font-black text-white">{formatWholeCurrency(simRevenue, business.currency)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Projected Gross Profit</div>
                <div className="text-xl font-black text-emerald-400">{formatWholeCurrency(simProfit, business.currency)}</div>
              </div>
            </div>
            <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-300">Extra Annual Profit</span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-extrabold">
                +{formatWholeCurrency(extraProfit, business.currency)} ({simMarginPct.toFixed(1)}% margin)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
