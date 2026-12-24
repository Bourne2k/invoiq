import React, { useState } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, ChevronLeft, ChevronRight, Download, FileSpreadsheet, Globe } from 'lucide-react';
import { downloadWithAuth, formatINR } from '../api';
import { toLocalISO } from '../utils/format';
import { InfoTip } from './ui/InfoTip';
import { useToast } from './ui/Toast';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
  gstr1: any;
  startDate: string;
  endDate: string;
  onFilterPeriod: (start: string, end: string) => void;
}

const B2B_PAGE_SIZE = 25;

export const Gstr1PackTab: React.FC<Props> = ({ business, gstr1, startDate, endDate, onFilterPeriod }) => {
  const toast = useToast();
  const [section, setSection] = useState<'hsn' | 'b2b' | 'exports' | 'credit_notes' | 'b2c'>('hsn');
  const [b2bPage, setB2bPage] = useState(1);
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [activePreset, setActivePreset] = useState<'all' | 'this_month' | 'last_month' | 'this_quarter' | 'custom'>(
    startDate || endDate ? 'custom' : 'all'
  );

  const net = gstr1.net_liability;

  const periodQs = (() => {
    const p = new URLSearchParams();
    if (startDate) p.set('start_date', startDate);
    if (endDate) p.set('end_date', endDate);
    const s = p.toString();
    return s ? `&${s}` : '';
  })();

  const exportCsv = (sec: string, filename: string) => {
    downloadWithAuth(`/api/analytics/${business.id}/gstr1-export.csv?section=${sec}${periodQs}`, filename).catch((e) =>
      toast.error(e.message || 'CSV export failed.')
    );
  };

  const applyPreset = (preset: 'all' | 'this_month' | 'last_month' | 'this_quarter') => {
    const now = new Date();
    let st = '';
    let en = '';
    if (preset === 'this_month') {
      st = toLocalISO(new Date(now.getFullYear(), now.getMonth(), 1));
      en = toLocalISO(now);
    } else if (preset === 'last_month') {
      st = toLocalISO(new Date(now.getFullYear(), now.getMonth() - 1, 1));
      en = toLocalISO(new Date(now.getFullYear(), now.getMonth(), 0));
    } else if (preset === 'this_quarter') {
      const qStartM = Math.floor(now.getMonth() / 3) * 3;
      st = toLocalISO(new Date(now.getFullYear(), qStartM, 1));
      en = toLocalISO(now);
    }
    setActivePreset(preset);
    setDraftStart(st);
    setDraftEnd(en);
    setB2bPage(1);
    onFilterPeriod(st, en);
  };

  const b2bTotal = gstr1.b2b_register.length;
  const b2bTotalPages = Math.max(1, Math.ceil(b2bTotal / B2B_PAGE_SIZE));
  const safeB2bPage = Math.min(b2bPage, b2bTotalPages);
  const b2bSlice = gstr1.b2b_register.slice((safeB2bPage - 1) * B2B_PAGE_SIZE, safeB2bPage * B2B_PAGE_SIZE);

  return (
    <div className="space-y-5">
      {/* Header & Filing Period Filter */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-600" /> CA-Ready GSTR-1 &amp; GSTR-3B Liability Pack
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Auto-reconciles B2B, B2C, 0% LUT Exports, Credit Notes, Table 12 HSN summary, and mod-36 GSTIN check digits.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => exportCsv('hsn', `GSTR1_Table12_HSN_${business.id}.csv`)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <Download className="w-3.5 h-3.5" /> HSN CSV
            </button>
            <button
              type="button"
              onClick={() => exportCsv('b2b', `GSTR1_B2B_${business.id}.csv`)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> B2B CSV
            </button>
            <button
              type="button"
              onClick={() => exportCsv('b2c', `GSTR1_B2C_${business.id}.csv`)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> B2C CSV
            </button>
            <button
              type="button"
              onClick={() => exportCsv('exports', `GSTR1_Exports_${business.id}.csv`)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> Exports CSV
            </button>
            <button
              type="button"
              onClick={() => exportCsv('credit_notes', `GSTR1_CreditNotes_${business.id}.csv`)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> Credits CSV
            </button>
          </div>
        </div>

        {/* Filing Period Filter */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-2 text-xs">
          <Calendar className="w-4 h-4 text-slate-500" />
          <span className="font-semibold text-slate-700 mr-1">Filing Period:</span>
          {[
            { id: 'all' as const, label: 'All Time' },
            { id: 'this_month' as const, label: 'This Month' },
            { id: 'last_month' as const, label: 'Last Month' },
            { id: 'this_quarter' as const, label: 'This Quarter' },
          ].map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => applyPreset(p.id)}
              className={`px-2.5 py-1 rounded-md border font-medium transition ${
                activePreset === p.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
              }`}
            >
              {p.label}
            </button>
          ))}
          <div className="flex items-center gap-1.5 sm:ml-auto flex-wrap">
            <input
              type="date"
              aria-label="Start date"
              value={draftStart}
              onChange={(e) => setDraftStart(e.target.value)}
              className="border border-slate-300 bg-white rounded-md px-2 py-1 text-xs"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              aria-label="End date"
              value={draftEnd}
              onChange={(e) => setDraftEnd(e.target.value)}
              className="border border-slate-300 bg-white rounded-md px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                setActivePreset('custom');
                setB2bPage(1);
                onFilterPeriod(draftStart, draftEnd);
              }}
              className="px-3 py-1 rounded-md bg-slate-900 text-white font-semibold hover:bg-slate-800"
            >
              Apply
            </button>
          </div>
        </div>

        {/* Net GST Liability Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 tabular-nums">
          {[
            { label: 'Net Taxable Value', value: net.net_taxable, sub: `CN adj: -${formatINR(net.credit_note_taxable, business.currency)}` },
            { label: 'Net CGST Payable', value: net.net_cgst, sub: 'Intra-State 50%' },
            { label: 'Net SGST Payable', value: net.net_sgst, sub: 'Intra-State 50%' },
            { label: 'Net IGST Payable', value: net.net_igst, sub: 'Inter-State / WPAY' },
            { label: 'Total Net GST Liability', value: net.net_total_tax, sub: 'GSTR-3B Ready', accent: true },
          ].map((k) => (
            <div key={k.label} className={`p-3.5 rounded-xl border ${k.accent ? 'bg-blue-50 border-blue-200' : 'bg-slate-50 border-slate-200'}`}>
              <div className="text-[10px] uppercase font-bold text-slate-500">{k.label}</div>
              <div className={`text-base font-extrabold mt-0.5 ${k.accent ? 'text-blue-800' : 'text-slate-900'}`}>
                {formatINR(k.value, business.currency)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">{k.sub}</div>
            </div>
          ))}
        </div>

        {/* Own + Client GSTIN Check-Digit Audit */}
        {!gstr1.business_gstin_valid && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-950 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {gstr1.business_gstin ? `Your business GSTIN (${gstr1.business_gstin}) failed validation` : 'No business GSTIN added yet'}
              </div>
              <div className="text-[11px] mt-0.5">Add or fix your 15-character GSTIN in Business Settings before filing GSTR-1.</div>
            </div>
          </div>
        )}
        {gstr1.gstin_issues.length > 0 ? (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">{gstr1.gstin_issues.length} Client GSTIN Warning(s)</div>
              <div className="text-[11px] mt-0.5">
                {gstr1.gstin_issues.slice(0, 4).map((x: any) => `${x.client_name} (${x.gstin})`).join(', ')} — verify before portal upload.
              </div>
            </div>
          </div>
        ) : gstr1.business_gstin_valid ? (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Your GSTIN &amp; all B2B client GSTINs passed format and check-digit verification.
              {gstr1.lut_arn && <> &middot; <b>LUT ARN:</b> {gstr1.lut_arn}</>}
            </span>
          </div>
        ) : null}
      </div>

      {/* Section Tabs */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'hsn', label: `Table 12: HSN/SAC (${gstr1.counts.hsn_rows})` },
            { id: 'b2b', label: `Sec 4: B2B Register (${gstr1.counts.b2b})` },
            { id: 'exports', label: `Sec 6A: Exports (${gstr1.counts.exports})` },
            { id: 'credit_notes', label: `Sec 9B: Credit Notes (${gstr1.counts.credit_notes})` },
            { id: 'b2c', label: `Sec 7: B2C Summary (${gstr1.counts.b2c_groups})` },
          ].map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => setSection(t.id as any)}
              className={`px-3.5 py-1.5 rounded-lg font-semibold ${
                section === t.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {section === 'hsn' && (
            gstr1.hsn_table_12.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No HSN/SAC entries found in this filing period.
              </div>
            ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">
                    HSN / SAC
                    <InfoTip label="About HSN/SAC" text="Standard tax classification codes required in GSTR-1 Table 12 (HSN for goods, SAC for services)." />
                  </th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">UQC</th>
                  <th className="py-2.5 px-3 text-right">Rate%</th>
                  <th className="py-2.5 px-3 text-right">Net Qty</th>
                  <th className="py-2.5 px-3 text-right">Taxable Value</th>
                  <th className="py-2.5 px-3 text-right">CGST</th>
                  <th className="py-2.5 px-3 text-right">SGST</th>
                  <th className="py-2.5 px-3 text-right">IGST</th>
                  <th className="py-2.5 px-3 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {gstr1.hsn_table_12.map((r: any, idx: number) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{r.hsn_sac}</td>
                    <td className="py-2.5 px-3 text-slate-700">{r.description}</td>
                    <td className="py-2.5 px-3 uppercase text-slate-500">{r.uqc}</td>
                    <td className="py-2.5 px-3 text-right">{r.tax_rate}%</td>
                    <td className="py-2.5 px-3 text-right font-medium">{r.total_qty}</td>
                    <td className="py-2.5 px-3 text-right">{formatINR(r.taxable_value, business.currency)}</td>
                    <td className="py-2.5 px-3 text-right">{formatINR(r.cgst, business.currency)}</td>
                    <td className="py-2.5 px-3 text-right">{formatINR(r.sgst, business.currency)}</td>
                    <td className="py-2.5 px-3 text-right">{formatINR(r.igst, business.currency)}</td>
                    <td className="py-2.5 px-3 text-right font-bold">{formatINR(r.total_value, business.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            )
          )}

          {section === 'b2b' && (
            <>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">GSTIN</th>
                    <th className="py-2.5 px-3">Receiver</th>
                    <th className="py-2.5 px-3">Invoice #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Place of Supply</th>
                    <th className="py-2.5 px-3 text-right">Taxable</th>
                    <th className="py-2.5 px-3 text-right">CGST</th>
                    <th className="py-2.5 px-3 text-right">SGST</th>
                    <th className="py-2.5 px-3 text-right">IGST</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {b2bSlice.map((r: any) => (
                    <tr key={r.invoice_number} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono">
                        <span className={r.gstin_valid ? 'text-slate-800' : 'text-red-600 font-bold'}>{r.gstin}</span>
                      </td>
                      <td className="py-2 px-3 font-medium">{r.receiver_name}</td>
                      <td className="py-2 px-3 font-mono font-semibold">{r.invoice_number}</td>
                      <td className="py-2 px-3">{r.invoice_date}</td>
                      <td className="py-2 px-3">{r.place_of_supply}</td>
                      <td className="py-2 px-3 text-right">{formatINR(r.taxable_value, business.currency)}</td>
                      <td className="py-2 px-3 text-right">{formatINR(r.cgst, business.currency)}</td>
                      <td className="py-2 px-3 text-right">{formatINR(r.sgst, business.currency)}</td>
                      <td className="py-2 px-3 text-right">{formatINR(r.igst, business.currency)}</td>
                      <td className="py-2 px-3 text-right font-bold">{formatINR(r.invoice_value, business.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {b2bTotal > B2B_PAGE_SIZE && (
                <div className="flex items-center justify-between pt-3 mt-2 border-t border-slate-100 text-xs text-slate-600">
                  <span>
                    Showing {(safeB2bPage - 1) * B2B_PAGE_SIZE + 1}–{Math.min(safeB2bPage * B2B_PAGE_SIZE, b2bTotal)} of {b2bTotal} invoices
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeB2bPage <= 1}
                      onClick={() => setB2bPage((p) => Math.max(1, p - 1))}
                      className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-semibold px-2 tabular-nums">
                      {safeB2bPage} / {b2bTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeB2bPage >= b2bTotalPages}
                      onClick={() => setB2bPage((p) => Math.min(b2bTotalPages, p + 1))}
                      className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
                      aria-label="Next page"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {section === 'exports' &&
            (gstr1.exports_register.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No export invoices in this period. Select a foreign client (State 96) in the Invoice Builder to create 0% GST LUT export invoices.
              </div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Invoice #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Client / Country</th>
                    <th className="py-2.5 px-3">Export Type</th>
                    <th className="py-2.5 px-3 text-right">Foreign Value</th>
                    <th className="py-2.5 px-3 text-right">FX Rate</th>
                    <th className="py-2.5 px-3 text-right">Taxable ({business.currency})</th>
                    <th className="py-2.5 px-3 text-right">IGST ({business.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {gstr1.exports_register.map((r: any) => (
                    <tr key={r.invoice_number} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-bold text-teal-800">{r.invoice_number}</td>
                      <td className="py-2.5 px-3">{r.issue_date}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold">{r.client}</div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1">
                          <Globe className="w-3 h-3" /> {r.country}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 font-semibold text-[10px]">{r.export_type}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold">{formatINR(r.foreign_value, r.currency)}</td>
                      <td className="py-2.5 px-3 text-right">{formatINR(r.exchange_rate, business.currency)}</td>
                      <td className="py-2.5 px-3 text-right font-bold">{formatINR(r.taxable_value_inr, business.currency)}</td>
                      <td className="py-2.5 px-3 text-right">{formatINR(r.igst_inr, business.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}

          {section === 'credit_notes' &&
            (gstr1.credit_notes_register.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No credit notes issued in this period.</div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Credit Note #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Against Invoice</th>
                    <th className="py-2.5 px-3">Client</th>
                    <th className="py-2.5 px-3">Reason</th>
                    <th className="py-2.5 px-3 text-right">Taxable Adj</th>
                    <th className="py-2.5 px-3 text-right">Tax Adj</th>
                    <th className="py-2.5 px-3 text-right">Total Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {gstr1.credit_notes_register.map((r: any) => (
                  <tr key={r.note_number} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-rose-700">{r.note_number}</div>
                      {r.note_type && <span className="text-[10px] font-bold text-slate-500">{r.note_type}</span>}
                    </td>
                      <td className="py-2.5 px-3">{r.note_date}</td>
                      <td className="py-2.5 px-3 font-mono">{r.original_invoice}</td>
                      <td className="py-2.5 px-3 font-medium">{r.client}</td>
                      <td className="py-2.5 px-3 text-slate-600">{r.reason}</td>
                      <td className="py-2.5 px-3 text-right">-{formatINR(r.taxable_value, business.currency)}</td>
                      <td className="py-2.5 px-3 text-right">-{formatINR(r.cgst + r.sgst + r.igst, business.currency)}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-rose-700">-{formatINR(r.note_value, business.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}

          {section === 'b2c' &&
            (gstr1.b2c_summary.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                All domestic clients in this workspace have GSTINs (reported under B2B).
              </div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Place of Supply</th>
                    <th className="py-2.5 px-3">Supply Type</th>
                    <th className="py-2.5 px-3 text-right">Invoices</th>
                    <th className="py-2.5 px-3 text-right">Taxable</th>
                    <th className="py-2.5 px-3 text-right">Total Tax</th>
                    <th className="py-2.5 px-3 text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {gstr1.b2c_summary.map((r: any, idx: number) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 font-semibold">{r.place_of_supply}</td>
                      <td className="py-2.5 px-3">{r.supply_type}</td>
                      <td className="py-2.5 px-3 text-right">{r.invoice_count}</td>
                      <td className="py-2.5 px-3 text-right">{formatINR(r.taxable_value, business.currency)}</td>
                      <td className="py-2.5 px-3 text-right">{formatINR(r.cgst + r.sgst + r.igst, business.currency)}</td>
                      <td className="py-2.5 px-3 text-right font-bold">{formatINR(r.total_value, business.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
        </div>
      </div>
    </div>
  );
};
