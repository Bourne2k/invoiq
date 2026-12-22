import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Globe } from 'lucide-react';
import { downloadWithAuth, formatINR } from '../api';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
  gstr1: any;
}

export const Gstr1PackTab: React.FC<Props> = ({ business, gstr1 }) => {
  const [section, setSection] = useState<'hsn' | 'b2b' | 'exports' | 'credit_notes' | 'b2c'>('hsn');

  const net = gstr1.net_liability;

  return (
    <div className="space-y-5">
      {/* Header & CA Export Buttons */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-600" /> CA-Ready GSTR-1 &amp; GSTR-3B Liability Pack
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Auto-reconciles B2B, B2C, 0% LUT Exports, Credit Notes, and Table 12 HSN-Wise Outward Supply Summaries.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                downloadWithAuth(
                  `/api/analytics/${business.id}/gstr1-export.csv?section=hsn`,
                  `GSTR1_Table12_HSN_${business.id}.csv`
                )
              }
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <Download className="w-3.5 h-3.5" /> Export Table 12 HSN (CSV)
            </button>
            <button
              onClick={() =>
                downloadWithAuth(
                  `/api/analytics/${business.id}/gstr1-export.csv?section=b2b`,
                  `GSTR1_B2B_${business.id}.csv`
                )
              }
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> B2B CSV
            </button>
            <button
              onClick={() =>
                downloadWithAuth(
                  `/api/analytics/${business.id}/gstr1-export.csv?section=exports`,
                  `GSTR1_Exports_${business.id}.csv`
                )
              }
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> Exports CSV
            </button>
            <button
              onClick={() =>
                downloadWithAuth(
                  `/api/analytics/${business.id}/gstr1-export.csv?section=credit_notes`,
                  `GSTR1_CreditNotes_${business.id}.csv`
                )
              }
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> Credit Notes CSV
            </button>
          </div>
        </div>

        {/* Net GST Liability Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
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

        {/* GSTIN Validation Audit */}
        {gstr1.gstin_issues.length > 0 ? (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">{gstr1.gstin_issues.length} Client GSTIN Format Warning(s) Detected</div>
              <div className="text-[11px] mt-0.5">
                {gstr1.gstin_issues.slice(0, 3).map((x: any) => `${x.client_name} (${x.gstin})`).join(', ')} — verify before GSTR-1 portal upload.
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>
              All domestic B2B client GSTINs passed 15-character checksum format validation.
              {gstr1.lut_arn && <> &middot; <b>LUT ARN Active:</b> {gstr1.lut_arn}</>}
            </span>
          </div>
        )}
      </div>

      {/* Section Tabs */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'hsn', label: `Table 12: HSN/SAC Summary (${gstr1.counts.hsn_rows})` },
            { id: 'b2b', label: `Sec 4: B2B Register (${gstr1.counts.b2b})` },
            { id: 'exports', label: `Sec 6A: Exports (${gstr1.counts.exports})` },
            { id: 'credit_notes', label: `Sec 9B: Credit Notes (${gstr1.counts.credit_notes})` },
            { id: 'b2c', label: `Sec 7: B2C Summary (${gstr1.counts.b2c_groups})` },
          ].map((t) => (
            <button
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
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">HSN / SAC</th>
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
              <tbody className="divide-y divide-slate-100">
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
          )}

          {section === 'b2b' && (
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
              <tbody className="divide-y divide-slate-100">
                {gstr1.b2b_register.slice(0, 50).map((r: any) => (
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
          )}

          {section === 'exports' && (
            gstr1.exports_register.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No export invoices in this workspace yet. Select a foreign client (State 96) in the Invoice Builder to create 0% GST LUT export invoices.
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
                    <th className="py-2.5 px-3 text-right">Taxable (INR)</th>
                    <th className="py-2.5 px-3 text-right">IGST (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gstr1.exports_register.map((r: any) => (
                    <tr key={r.invoice_number} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-bold text-teal-800">{r.invoice_number}</td>
                      <td className="py-2.5 px-3">{r.issue_date}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold">{r.client}</div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1"><Globe className="w-3 h-3" /> {r.country}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 font-semibold text-[10px]">{r.export_type}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold">{formatINR(r.foreign_value, r.currency)}</td>
                      <td className="py-2.5 px-3 text-right">₹{r.exchange_rate}</td>
                      <td className="py-2.5 px-3 text-right font-bold">{formatINR(r.taxable_value_inr, 'INR')}</td>
                      <td className="py-2.5 px-3 text-right">{formatINR(r.igst_inr, 'INR')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {section === 'credit_notes' && (
            gstr1.credit_notes_register.length === 0 ? (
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
                <tbody className="divide-y divide-slate-100">
                  {gstr1.credit_notes_register.map((r: any) => (
                    <tr key={r.note_number} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-bold text-rose-700">{r.note_number}</td>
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
            )
          )}

          {section === 'b2c' && (
            gstr1.b2c_summary.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">All domestic clients in this workspace have GSTINs (reported under B2B).</div>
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
                <tbody className="divide-y divide-slate-100">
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
            )
          )}
        </div>
      </div>
    </div>
  );
};
