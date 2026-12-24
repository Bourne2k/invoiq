import React, { useState } from 'react';
import { apiFetch, formatINR } from '../api';
import { Invoice, InvoiceItem } from '../types';
import { todayISO } from '../utils/format';
import { Modal } from './ui/Modal';

interface Props {
  businessId: number;
  invoice: Invoice;
  onClose: () => void;
  onCreated: () => void;
}

const CREDIT_REASONS = [
  'Partial Goods Return',
  'Full Order Return / Cancellation',
  'Post-Sale Discount / Price Adjustment',
  'Billing / Quantity Correction',
  'Service Scope Reduction',
];

export const CreditNoteModal: React.FC<Props> = ({ businessId, invoice, onClose, onCreated }) => {
  const [reason, setReason] = useState(CREDIT_REASONS[0]);
  const [issueDate, setIssueDate] = useState(todayISO());
  const [restoreStock, setRestoreStock] = useState(true);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<InvoiceItem[]>((invoice.items || []).map((it) => ({ ...it })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const zeroRated = invoice.supply_type === 'export_lut' || invoice.supply_type === 'exempt';

  const creditTotal = items.reduce((sum, it) => {
    const qty = Number(it.quantity || 0);
    if (qty <= 0) return sum;
    const gross = qty * Number(it.unit_price || 0);
    const afterDisc = gross * (1 - Number(it.discount_pct || 0) / 100);
    const tax = zeroRated ? 0 : afterDisc * (Number(it.tax_rate || 0) / 100);
    return sum + afterDisc + tax;
  }, 0);

  const remainingCreditable = Math.max(0, invoice.grand_total - (invoice.credited_amount || 0));

  const updateQty = (idx: number, qty: number) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: Math.max(0, qty) } : it)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeItems = items.filter((it) => Number(it.quantity) > 0);
    if (activeItems.length === 0) {
      setError('Set a positive quantity on at least one item to credit.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiFetch(`/api/businesses/${businessId}/invoices/${invoice.id}/credit-note`, {
        method: 'POST',
        body: JSON.stringify({
          issue_date: issueDate,
          credit_reason: reason,
          restore_stock: restoreStock,
          notes,
          items: activeItems.map((it) => ({
            catalog_item_id: it.catalog_item_id || null,
            item_name: it.item_name,
            description: it.description || '',
            hsn_sac_code: it.hsn_sac_code || '',
            item_category: it.item_category || 'General',
            quantity: Number(it.quantity),
            unit_label: it.unit_label || 'pcs',
            unit_price: Number(it.unit_price),
            unit_cost_snapshot: it.unit_cost_snapshot,
            discount_pct: Number(it.discount_pct || 0),
            tax_rate: zeroRated ? 0 : Number(it.tax_rate || 0),
          })),
        }),
      });
      onCreated();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Issue Credit Note" size="md">
      <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
          Against <b>{invoice.invoice_number}</b> ({invoice.client_company || invoice.client_name}) &middot; Remaining creditable:{' '}
          <b className="tabular-nums">{formatINR(remainingCreditable, invoice.currency)}</b>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="cn-reason" className="block font-semibold text-slate-700 mb-1">Reason for Credit Note</label>
            <select id="cn-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">
              {CREDIT_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cn-date" className="block font-semibold text-slate-700 mb-1">Credit Note Date</label>
            <input id="cn-date" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
          </div>
        </div>

        <div className="iq-table-wrap border border-slate-200 rounded-xl">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3">Item</th>
                <th className="py-2 px-3 text-right">Rate</th>
                <th className="py-2 px-3 text-right">Tax%</th>
                <th className="py-2 px-3 text-right w-28">Credit Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {items.map((it, idx) => (
                <tr key={idx}>
                  <td className="py-2 px-3 font-medium text-slate-800">{it.item_name}</td>
                  <td className="py-2 px-3 text-right">{formatINR(it.unit_price, invoice.currency)}</td>
                  <td className="py-2 px-3 text-right">{zeroRated ? 0 : it.tax_rate}%</td>
                  <td className="py-2 px-3 text-right">
                    <input
                      aria-label={`Credit quantity for ${it.item_name}`}
                      type="number"
                      min="0"
                      step="any"
                      value={it.quantity}
                      onChange={(e) => updateQty(idx, Number(e.target.value))}
                      className="w-20 text-right border border-slate-300 rounded px-2 py-1"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
          <input type="checkbox" checked={restoreStock} onChange={(e) => setRestoreStock(e.target.checked)} className="rounded border-slate-300 text-rose-600" />
          <span>Restore returned quantities back to catalog stock (when inventory tracking is on)</span>
        </label>

        <div>
          <label htmlFor="cn-notes" className="block font-semibold text-slate-700 mb-1">Notes (optional)</label>
          <input id="cn-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Reference return slip or approval note…" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
        </div>

        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between">
          <span className="font-semibold text-rose-900">Total Credit Note Value</span>
          <span className="text-base font-extrabold text-rose-700 tabular-nums">{formatINR(creditTotal, invoice.currency)}</span>
        </div>

        {error && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50"
          >
            {saving ? 'Issuing…' : 'Issue Credit Note'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
