import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch, formatINR } from '../api';
import { Invoice } from '../types';

interface Props {
  businessId: number;
  invoice: Invoice;
  onClose: () => void;
  onRecorded: () => void;
}

export const PaymentModal: React.FC<Props> = ({ businessId, invoice, onClose, onRecorded }) => {
  const balance = Math.max(0, Number((invoice.grand_total - invoice.amount_paid - (invoice.credited_amount || 0)).toFixed(2)));
  const [amount, setAmount] = useState(String(balance));
  const [method, setMethod] = useState(invoice.currency && invoice.currency !== 'INR' ? 'SWIFT Wire' : 'UPI');
  const [refNo, setRefNo] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/api/businesses/${businessId}/invoices/${invoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(amount),
          payment_date: payDate,
          payment_method: method,
          reference_number: refNo,
          notes,
        }),
      });
      onRecorded();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl max-w-md w-full border border-slate-200">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="font-bold text-slate-900 text-sm">Record Payment — {invoice.invoice_number}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between text-xs">
            <span className="text-slate-500">Outstanding Balance</span>
            <span className="font-bold text-slate-900">{formatINR(balance, invoice.currency)}</span>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Amount Received ({invoice.currency})</label>
            <input type="number" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Date</label>
              <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Method</label>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm">
                <option>UPI</option>
                <option>SWIFT Wire</option>
                <option>NEFT/RTGS</option>
                <option>Bank Transfer</option>
                <option>Corporate Card</option>
                <option>Cash</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reference / UTR / SWIFT No.</label>
            <input value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="UTR402918273" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional payment remarks" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs rounded-lg border border-slate-300">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">
              {saving ? 'Recording...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
