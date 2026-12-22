import React, { useState } from 'react';
import { FileMinus2, X } from 'lucide-react';
import { apiFetch, formatINR } from '../api';
import { Invoice, InvoiceItem } from '../types';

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
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [restoreStock, setRestoreStock] = useState(true);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<InvoiceItem[]>(
    (invoice.items || []).map((it) => ({ ...it }))
  );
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
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-rose-50 rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <FileMinus2 className="w-5 h-5 text-rose-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Issue Credit Note</h2>
              <p className="text-[11px] text-slate-600">
                Against <b>{invoice.invoice_number}</b> ({invoice.client_company || invoice.client_name}) &middot; Max creditable: <b>{formatINR(remainingCreditable, invoice.currency)}</b>
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-rose-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reason for Credit Note</label>
              <select value={reason} onChange={(e) => setReason(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2">
                {CREDIT_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Credit Note Date</label>
              <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Item</th>
                  <th className="py-2 px-3 text-right">Rate</th>
                  <th className="py-2 px-3 text-right">Tax%</th>
                  <th className="py-2 px-3 text-right w-28">Credit Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 font-medium text-slate-800">{it.item_name}</td>
                    <td className="py-2 px-3 text-right">{formatINR(it.unit_price, invoice.currency)}</td>
                    <td className="py-2 px-3 text-right">{zeroRated ? 0 : it.tax_rate}%</td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min="0"
                        step="0.5"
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
            <span>Restore returned product quantities back to Catalog inventory (when stock tracking is enabled)</span>
          </label>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Notes (optional)</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Reference return slip or approval note..." className="w-full border border-slate-300 rounded-lg px-3 py-2" />
          </div>

          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between">
            <span className="font-semibold text-rose-900">Total Credit Note Value</span>
            <span className="text-base font-extrabold text-rose-700">{formatINR(creditTotal, invoice.currency)}</span>
          </div>

          {error && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              {saving ? 'Issuing...' : 'Issue Credit Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
