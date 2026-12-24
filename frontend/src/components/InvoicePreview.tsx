import React, { useEffect, useState } from 'react';
import { Globe, Landmark, QrCode } from 'lucide-react';
import { fetchBlobUrl, formatINR } from '../api';
import { BusinessConfigSpec, BusinessProfile, Client, InvoiceItem } from '../types';

interface Props {
  business: BusinessProfile;
  config: BusinessConfigSpec;
  client: Client | null;
  docType: string;
  supplyType: string;
  currency: string;
  exchangeRate: number;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  items: InvoiceItem[];
  cartDiscountPct: number;
  extraCharges: Record<string, number>;
  metadata: Record<string, any>;
  notes: string;
  terms: string;
  theme: 'classic_corporate' | 'modern_minimal' | 'compact_pos';
}

export const InvoicePreview: React.FC<Props> = ({
  business,
  config,
  client,
  docType,
  supplyType,
  currency,
  exchangeRate,
  invoiceNumber,
  issueDate,
  dueDate,
  items,
  cartDiscountPct,
  extraCharges,
  metadata,
  notes,
  terms,
  theme,
}) => {
  const zeroRated = supplyType === 'export_lut' || supplyType === 'exempt';
  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;

  const computedLines = items.map((it) => {
    const gross = Number(it.quantity || 0) * Number(it.unit_price || 0);
    const disc = gross * (Number(it.discount_pct || 0) / 100);
    const afterItemDisc = gross - disc;
    const cartDisc = afterItemDisc * (Number(cartDiscountPct || 0) / 100);
    const taxable = afterItemDisc - cartDisc;
    const effRate = zeroRated ? 0 : Number(it.tax_rate || 0);
    const tax = taxable * (effRate / 100);
    subtotal += gross;
    discountTotal += disc + cartDisc;
    taxTotal += tax;
    return { ...it, effective_tax_rate: effRate, line_total: taxable + tax };
  });

  const isIntra =
    supplyType === 'domestic' &&
    (!client || (business.state_code === client.state_code && client.state_code !== '96'));
  const cgst = !zeroRated && isIntra ? taxTotal / 2 : 0;
  const sgst = !zeroRated && isIntra ? taxTotal / 2 : 0;
  const igst = !zeroRated && !isIntra ? taxTotal : 0;

  const isDeductionKey = (key: string) => {
    const spec = config.extra_charge_fields?.find((f) => f.key === key);
    if (spec) return Boolean(spec.is_deduction);
    const k = key.toLowerCase();
    return k.includes('deduction') || k === 'retainer_deduction' || k === 'advance_deduction' || k === 'less_advance';
  };

  let extraSum = 0;
  Object.entries(extraCharges).forEach(([k, v]) => {
    const val = Number(v || 0);
    if (isDeductionKey(k)) {
      extraSum -= Math.abs(val);
    } else {
      extraSum += val;
    }
  });

  const tdsPct = Number(metadata?.tds_pct || 0);
  const tdsAmt = tdsPct > 0 ? (subtotal - discountTotal) * (tdsPct / 100) : 0;
  const grandTotal = Math.max(0, subtotal - discountTotal + taxTotal + extraSum - tdsAmt);

  const docTitle =
    supplyType === 'export_lut' && docType === 'invoice'
      ? 'EXPORT INVOICE (LUT)'
      : docType === 'quote'
      ? 'QUOTATION'
      : docType === 'proforma'
      ? 'PROFORMA INVOICE'
      : 'TAX INVOICE';

  const accent = business.theme_color || '#1E3A8A';
  const curr = (currency || business.currency || 'INR').toUpperCase();
  const hasRealUpi = Boolean(business.upi_id && business.upi_id.includes('@')) && curr === 'INR';

  // Fetch a real scannable NPCI UPI QR PNG (debounced) so the live preview matches the PDF
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!hasRealUpi || docType === 'credit_note') {
      setQrUrl(null);
      return;
    }
    let cancelled = false;
    let activeBlob: string | null = null;
    const timer = setTimeout(() => {
      const amt = business.upi_qr_lock_amount !== false ? Math.max(0, Number(grandTotal.toFixed(2))) : 0;
      const invTag = encodeURIComponent(invoiceNumber || 'PREVIEW');
      fetchBlobUrl(`/api/businesses/${business.id}/upi-qr-preview?amount=${amt}&invoice_number=${invTag}`)
        .then((url) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          activeBlob = url;
          setQrUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrUrl(null);
        });
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (activeBlob) URL.revokeObjectURL(activeBlob);
    };
  }, [hasRealUpi, docType, business.id, business.upi_id, business.upi_qr_lock_amount, grandTotal.toFixed(2), invoiceNumber]);

  const supplyBadge =
    supplyType === 'export_lut'
      ? 'Export under LUT (0% GST Zero-Rated)'
      : supplyType === 'export_igst'
      ? 'Export with IGST'
      : supplyType === 'exempt'
      ? 'Non-GST / Tax-Exempt (0%)'
      : isIntra
      ? 'Intra-State Supply (CGST + SGST)'
      : 'Inter-State Supply (IGST)';

  if (theme === 'compact_pos') {
    return (
      <div className="mx-auto max-w-[330px] bg-white border-2 border-dashed border-slate-300 rounded-lg p-5 font-mono text-xs text-slate-800 shadow-md">
        <div className="text-center border-b border-dashed border-slate-300 pb-3">
          <div className="font-bold text-sm uppercase">{business.name}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">{business.address}</div>
          {business.gstin_or_tax_id && <div className="text-[10px]">GSTIN: {business.gstin_or_tax_id}</div>}
          <div className="mt-2 font-bold">{docTitle} #{invoiceNumber || 'AUTO'}</div>
          <div className="text-[10px] text-slate-500">Date: {issueDate} | Due: {dueDate}</div>
          <div className="text-[10px]">Cust: {client ? client.name : 'Walk-in Customer'}</div>
        </div>
        <div className="py-2 border-b border-dashed border-slate-300 space-y-1.5">
          {computedLines.map((it, idx) => (
            <div key={idx} className="flex justify-between gap-2">
              <div className="truncate">
                {it.item_name || 'Item'} <span className="text-slate-400">x{it.quantity}</span>
              </div>
              <div className="font-semibold">{formatINR(it.line_total, curr)}</div>
            </div>
          ))}
        </div>
        <div className="py-2 space-y-1 border-b border-dashed border-slate-300">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatINR(subtotal, curr)}</span></div>
          {discountTotal > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>-{formatINR(discountTotal, curr)}</span></div>}
          {supplyType === 'export_lut' ? (
            <div className="flex justify-between text-blue-700"><span>GST (LUT 0%)</span><span>{formatINR(0, curr)}</span></div>
          ) : supplyType === 'exempt' ? (
            <div className="flex justify-between text-slate-500"><span>Tax (Exempt)</span><span>{formatINR(0, curr)}</span></div>
          ) : isIntra ? (
            <>
              <div className="flex justify-between"><span>CGST</span><span>{formatINR(cgst, curr)}</span></div>
              <div className="flex justify-between"><span>SGST</span><span>{formatINR(sgst, curr)}</span></div>
            </>
          ) : (
            <div className="flex justify-between"><span>IGST</span><span>{formatINR(igst, curr)}</span></div>
          )}
          {Object.entries(extraCharges).map(([k, v]) =>
            v ? (
              <div key={k} className="flex justify-between">
                <span className="capitalize">{k.replace(/_/g, ' ')}</span>
                <span>{isDeductionKey(k) ? `-${formatINR(Math.abs(Number(v)), curr)}` : formatINR(Number(v), curr)}</span>
              </div>
            ) : null
          )}
          {tdsAmt > 0 && (
            <div className="flex justify-between text-amber-700"><span>TDS ({tdsPct}%)</span><span>-{formatINR(tdsAmt, curr)}</span></div>
          )}
          <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-200">
            <span>TOTAL</span><span>{formatINR(grandTotal, curr)}</span>
          </div>
        </div>
        {supplyType === 'export_lut' && (
          <div className="pt-2 text-[9px] text-center text-blue-800 border-b border-dashed border-slate-300 pb-2">
            Export under LUT (0% GST){business.lut_arn ? ` · ARN: ${business.lut_arn}` : ''}
          </div>
        )}
        {hasRealUpi && (
          <div className="pt-3 flex flex-col items-center text-center">
            <div className="p-1.5 border border-slate-300 rounded bg-white">
              {qrUrl ? (
                <img src={qrUrl} alt={`UPI QR for ${business.upi_id}`} className="w-20 h-20 object-contain" />
              ) : (
                <QrCode className="w-16 h-16 text-slate-300 animate-pulse" />
              )}
            </div>
            <div className="text-[10px] text-slate-600 mt-1.5 break-all">Scan UPI QR ({business.upi_id})</div>
          </div>
        )}
        {(notes || terms) && (
          <div className="pt-2 mt-2 border-t border-dashed border-slate-300 text-[9px] text-slate-500 text-center space-y-0.5">
            {notes && <div>{notes}</div>}
            {terms && <div>{terms}</div>}
          </div>
        )}
      </div>
    );
  }

  const isMinimal = theme === 'modern_minimal';

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-md overflow-hidden text-xs text-slate-800">
      {/* Header */}
      <div
        className="px-4 sm:px-6 py-4 sm:py-5 flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3"
        style={isMinimal ? { borderBottom: `3px solid ${accent}` } : { backgroundColor: accent, color: '#ffffff' }}
      >
        <div className="min-w-0">
          <div className="text-base sm:text-lg font-bold tracking-tight break-words" style={isMinimal ? { color: accent } : {}}>
            {business.name}
          </div>
          <div className={`text-[11px] mt-0.5 max-w-xs ${isMinimal ? 'text-slate-500' : 'text-white/80'}`}>
            {business.address}
          </div>
          {business.gstin_or_tax_id && (
            <div className={`text-[11px] mt-1 font-medium break-all ${isMinimal ? 'text-slate-600' : 'text-white/90'}`}>
              GSTIN: {business.gstin_or_tax_id} (State {business.state_code})
            </div>
          )}
        </div>
        <div className="sm:text-right shrink-0">
          <div className="text-sm sm:text-base font-extrabold tracking-wide" style={isMinimal ? { color: accent } : {}}>
            {docTitle}
          </div>
          <div className={`text-[11px] mt-0.5 sm:mt-1 ${isMinimal ? 'text-slate-600' : 'text-white/90'}`}>
            No: <span className="font-semibold">{invoiceNumber || 'AUTO-GENERATED'}</span>
          </div>
          <div className={`text-[11px] ${isMinimal ? 'text-slate-500' : 'text-white/80'}`}>
            Issue: {issueDate} &middot; Due: {dueDate}
          </div>
        </div>
      </div>

      {/* LUT Export Declaration Banner */}
      {supplyType === 'export_lut' && (
        <div className="mx-4 sm:mx-6 mt-3 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-[10px] text-blue-900 flex items-center gap-2">
          <Globe className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            <b>SUPPLY MEANT FOR EXPORT UNDER LUT WITHOUT PAYMENT OF IGST (0% GST).</b>
            {business.lut_arn ? ` LUT ARN: ${business.lut_arn}` : ' (Add LUT ARN in Workspace Settings)'}
          </span>
        </div>
      )}

      {/* Bill To & Dynamic Metadata */}
      <div className="px-4 sm:px-6 py-3.5 sm:py-4 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 border-b border-slate-100 bg-slate-50/50">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Bill To</div>
          {client ? (
            <div className="mt-1">
              <div className="font-bold text-slate-900 text-sm break-words">{client.company_name || client.name}</div>
              {client.company_name && <div className="text-slate-600">Attn: {client.name}</div>}
              <div className="text-slate-500 text-[11px]">{client.billing_address}</div>
              <div className="text-slate-600 text-[11px] mt-0.5 break-all">
                {client.state_code === '96' ? `${client.country || 'Export'} (Code 96)` : `State: ${client.state_code}`}
                {client.tax_id ? ` • Tax ID: ${client.tax_id}` : ''}
              </div>
            </div>
          ) : (
            <div className="mt-1 text-slate-400 italic">Select a client on the left...</div>
          )}
        </div>
        <div className="sm:text-right space-y-0.5 min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Supply &amp; Workspace Details</div>
          <div className="text-[11px] font-semibold text-blue-700">{supplyBadge}</div>
          {curr !== (business.currency || 'INR').toUpperCase() && (
            <div className="text-[11px] text-teal-700 font-medium">
              Currency: {curr} (1 {curr} = {formatINR(exchangeRate, business.currency)})
            </div>
          )}
          {config.header_fields.map((hf) =>
            metadata[hf.key] ? (
              <div key={hf.key} className="text-[11px] text-slate-600 break-words">
                <span className="font-medium">{hf.label}:</span> {metadata[hf.key]}
              </div>
            ) : null
          )}
        </div>
      </div>

      {/* Items: stacked compact cards on mobile (zero horizontal clipping or vertical scroll traps), classic 7-col table on sm+ */}
      <div className="px-4 py-3 sm:hidden space-y-2.5">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-200 pb-1.5">
          <span>Items ({computedLines.length})</span>
          <span>Line Total</span>
        </div>
        {computedLines.map((it, idx) => (
          <div key={idx} className="pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <div className="font-semibold text-xs text-slate-900 leading-snug min-w-0 break-words">
                {it.item_name || 'Untitled item'}
              </div>
              <div className="font-bold text-xs text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                {formatINR(it.line_total, curr)}
              </div>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-500 tabular-nums">
              {it.hsn_sac_code && (
                <span>
                  {config.tax_code_label}: <span className="font-mono text-slate-600">{it.hsn_sac_code}</span>
                </span>
              )}
              <span>
                {it.quantity} {it.unit_label} &times; {formatINR(it.unit_price, curr)}
              </span>
              {Number(it.discount_pct || 0) > 0 && (
                <span className="text-emerald-700 font-medium">-{it.discount_pct}% disc</span>
              )}
              <span>{it.effective_tax_rate}% tax</span>
            </div>
          </div>
        ))}
      </div>

      <div className="hidden sm:block px-4 py-3.5 iq-table-wrap">
        <table className="w-full text-[11px] text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-[9.5px] uppercase text-slate-500">
              <th className="py-1.5 pr-1.5">Item</th>
              <th className="py-1.5 px-1">{config.tax_code_label}</th>
              <th className="py-1.5 px-1 text-right">Qty</th>
              <th className="py-1.5 px-1 text-right">Rate</th>
              <th className="py-1.5 px-1 text-right">Disc</th>
              <th className="py-1.5 px-1 text-right">Tax</th>
              <th className="py-1.5 pl-1.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {computedLines.map((it, idx) => (
              <tr key={idx}>
                <td className="py-2 pr-1.5 font-medium text-slate-800 max-w-[160px] break-words">{it.item_name || 'Untitled item'}</td>
                <td className="py-2 px-1 text-slate-500 whitespace-nowrap">{it.hsn_sac_code || '-'}</td>
                <td className="py-2 px-1 text-right whitespace-nowrap">{it.quantity} {it.unit_label}</td>
                <td className="py-2 px-1 text-right whitespace-nowrap">{formatINR(it.unit_price, curr)}</td>
                <td className="py-2 px-1 text-right whitespace-nowrap">{it.discount_pct}%</td>
                <td className="py-2 px-1 text-right whitespace-nowrap">{it.effective_tax_rate}%</td>
                <td className="py-2 pl-1.5 text-right font-semibold whitespace-nowrap">{formatINR(it.line_total, curr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Totals & Real UPI QR or Wire Details (Totals first & full-width on mobile so numbers never clip) */}
      <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-3.5 sm:gap-3 items-start">
        <div className="order-2 sm:order-1 sm:col-span-7 min-w-0">
          {hasRealUpi ? (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2.5 overflow-hidden">
              <div className="p-1 bg-white rounded border border-slate-200 shrink-0">
                {qrUrl ? (
                  <img src={qrUrl} alt={`UPI QR for ${business.upi_id}`} className="w-14 h-14 object-contain" />
                ) : (
                  <QrCode className="w-14 h-14 text-slate-300 animate-pulse" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-bold text-slate-800 text-[11px] flex flex-wrap items-center gap-1 leading-tight">
                  <span>UPI Instant Pay</span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold uppercase shrink-0">Live</span>
                </div>
                <div className="text-[10.5px] font-mono text-blue-700 break-all leading-snug">{business.upi_id}</div>
                <div className="text-[10px] text-slate-500 leading-tight">
                  {business.upi_qr_lock_amount !== false ? 'Exact amount pre-filled' : 'Open amount in UPI app'}
                </div>
              </div>
            </div>
          ) : business.bank_details ? (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2.5 min-w-0 overflow-hidden">
              <Landmark className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-slate-800 text-[11px]">
                  {curr !== 'INR' ? 'International Wire / SWIFT Details' : 'Bank Transfer Details'}
                </div>
                <div className="text-[10px] text-slate-600 mt-0.5 leading-relaxed break-words">{business.bank_details}</div>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-slate-50 border border-dashed border-slate-300 text-[10px] text-slate-500">
              {curr !== 'INR'
                ? 'UPI QR is automatically hidden on foreign-currency invoices. Add SWIFT/Bank details in Workspace Settings.'
                : 'No UPI ID configured — QR hidden on PDF. Add your real UPI ID in Workspace Settings.'}
            </div>
          )}
        </div>

        <div className="order-1 sm:order-2 sm:col-span-5 min-w-0 space-y-1 text-[11px] tabular-nums">
          <div className="flex justify-between gap-2"><span className="text-slate-500">Subtotal</span><span className="whitespace-nowrap">{formatINR(subtotal, curr)}</span></div>
          {discountTotal > 0 && (
            <div className="flex justify-between gap-2 text-emerald-700"><span>Discounts</span><span className="whitespace-nowrap">-{formatINR(discountTotal, curr)}</span></div>
          )}
          {supplyType === 'export_lut' ? (
            <div className="flex justify-between gap-2 text-blue-700"><span>GST (Export LUT 0%)</span><span className="whitespace-nowrap">{formatINR(0, curr)}</span></div>
          ) : supplyType === 'exempt' ? (
            <div className="flex justify-between gap-2 text-slate-500"><span>Tax (Exempt 0%)</span><span className="whitespace-nowrap">{formatINR(0, curr)}</span></div>
          ) : isIntra ? (
            <>
              <div className="flex justify-between gap-2"><span className="text-slate-500">CGST</span><span className="whitespace-nowrap">{formatINR(cgst, curr)}</span></div>
              <div className="flex justify-between gap-2"><span className="text-slate-500">SGST</span><span className="whitespace-nowrap">{formatINR(sgst, curr)}</span></div>
            </>
          ) : (
            <div className="flex justify-between gap-2"><span className="text-slate-500">IGST</span><span className="whitespace-nowrap">{formatINR(igst, curr)}</span></div>
          )}
          {Object.entries(extraCharges).map(([k, v]) =>
            v ? (
              <div key={k} className={`flex justify-between gap-2 ${isDeductionKey(k) ? 'text-amber-700' : ''}`}>
                <span className="text-slate-500 capitalize truncate">{k.replace(/_/g, ' ')}</span>
                <span className="whitespace-nowrap">{isDeductionKey(k) ? `-${formatINR(Math.abs(Number(v)), curr)}` : formatINR(Number(v), curr)}</span>
              </div>
            ) : null
          )}
          {tdsAmt > 0 && (
            <div className="flex justify-between gap-2 text-amber-700"><span>TDS ({tdsPct}%)</span><span className="whitespace-nowrap">-{formatINR(tdsAmt, curr)}</span></div>
          )}
          <div className="flex justify-between gap-2 font-bold text-sm pt-2 mt-1 border-t border-slate-200" style={{ color: accent }}>
            <span className="whitespace-nowrap">Grand Total</span>
            <span className="whitespace-nowrap">{formatINR(grandTotal, curr)}</span>
          </div>
          {curr !== (business.currency || 'INR').toUpperCase() && (
            <div className="text-right text-[10px] text-slate-500">
              ≈ {formatINR(grandTotal * exchangeRate, business.currency)} in {business.currency}
            </div>
          )}
        </div>
      </div>

      {(notes || terms) && (
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-100 text-[10px] text-slate-500 space-y-1">
          {notes && <div><span className="font-semibold text-slate-700">Notes:</span> {notes}</div>}
          {terms && <div><span className="font-semibold text-slate-700">Terms:</span> {terms}</div>}
        </div>
      )}
    </div>
  );
};
