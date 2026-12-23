import React, { useState } from 'react';
import { AlertTriangle, Globe, Info, QrCode, Save, Settings, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api';
import { Modal } from './ui/Modal';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
  states: Record<string, string>;
  onClose: () => void;
  onUpdated: (biz: BusinessProfile) => void;
  onDeleted: (deletedId: number) => void;
}

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export const WorkspaceSettingsModal: React.FC<Props> = ({ business, states, onClose, onUpdated, onDeleted }) => {
  const [name, setName] = useState(business.name);
  const [stateCode, setStateCode] = useState(business.state_code || '24');
  const [gstin, setGstin] = useState(business.gstin_or_tax_id || '');
  const [address, setAddress] = useState(business.address || '');
  const [paymentTerms, setPaymentTerms] = useState(business.default_payment_terms || 15);
  const [themeColor, setThemeColor] = useState(business.theme_color || '#1E3A8A');
  const [upiId, setUpiId] = useState(business.upi_id || '');
  const [upiLockAmount, setUpiLockAmount] = useState(business.upi_qr_lock_amount !== false);
  const [lutArn, setLutArn] = useState(business.lut_arn || '');
  const [bankDetails, setBankDetails] = useState(business.bank_details || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Danger Zone — Delete Workspace
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState('');
  const [deleting, setDeleting] = useState(false);

  const upiTrimmed = upiId.trim();
  const upiInvalid = upiTrimmed.length > 0 && !UPI_REGEX.test(upiTrimmed);
  const canDelete = deleteTyped.trim().toLowerCase() === business.name.trim().toLowerCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (upiInvalid) {
      setError('Invalid UPI ID format. Use a valid VPA like business@okhdfcbank or leave blank to hide QR.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const updated = await apiFetch<BusinessProfile>(`/api/businesses/${business.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: name.trim(),
          state_code: stateCode,
          gstin_or_tax_id: gstin.trim(),
          address: address.trim(),
          default_payment_terms: Number(paymentTerms) || 15,
          theme_color: themeColor,
          upi_id: upiTrimmed,
          upi_qr_lock_amount: upiLockAmount,
          lut_arn: lutArn.trim(),
          bank_details: bankDetails.trim(),
        }),
      });
      onUpdated(updated);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!canDelete) return;
    setDeleting(true);
    setError('');
    try {
      await apiFetch(`/api/businesses/${business.id}`, { method: 'DELETE' });
      onDeleted(business.id);
    } catch (err: any) {
      setError(err.message || 'Failed to delete workspace.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal open onClose={onClose} labelledBy="ws-settings-title" size="md">
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
        <div className="flex items-center gap-2.5">
          <Settings className="w-5 h-5 text-blue-600" />
          <div>
            <h2 id="ws-settings-title" className="text-base font-bold text-slate-900">
              Workspace Settings &amp; Payment Config
            </h2>
            <p className="text-[11px] text-slate-500">
              Configure real UPI QR, Export LUT ARN, International Wire details, or delete this workspace.
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500" aria-label="Close">
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs overflow-y-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Business Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required className="w-full border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Home State (GST)</label>
            <select value={stateCode} onChange={(e) => setStateCode(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">
              {Object.entries(states)
                .filter(([code]) => code !== '96')
                .map(([code, label]) => (
                  <option key={code} value={code}>
                    {code} — {label}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">GSTIN / Tax ID</label>
            <input value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="24AABCN8821K1Z5" className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Default Payment Terms (Days)</label>
            <input type="number" min="0" max="180" value={paymentTerms} onChange={(e) => setPaymentTerms(Number(e.target.value))} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
          </div>
          <div className="md:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Registered Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
          </div>
        </div>

        {/* UPI QR Configuration */}
        <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
          <div className="flex items-center gap-2 font-bold text-blue-900">
            <QrCode className="w-4 h-4" /> Real UPI QR Configuration (INR Invoices Only)
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Merchant / Business UPI ID (VPA)</label>
            <input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. yourshop@okhdfcbank (leave blank to hide QR on PDFs)"
              className={`w-full border rounded-lg px-3 py-2 bg-white font-mono ${upiInvalid ? 'border-red-400 focus:ring-red-400' : 'border-slate-300'}`}
            />
            {upiInvalid && (
              <p className="text-[11px] text-red-600 mt-1">Must match NPCI VPA format like name@okhdfcbank or shop@ybl.</p>
            )}
          </div>
          <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={upiLockAmount}
              onChange={(e) => setUpiLockAmount(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Pre-fill exact Balance Due in QR (uncheck to let clients type partial amounts)</span>
          </label>
          <div className="flex items-start gap-2 text-[11px] text-slate-600 bg-white/80 p-2.5 rounded-lg border border-blue-100">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <span>
              UPI QRs render <b>for real</b> in both Live Preview and PDFs using zero paid APIs. Payments are confirmed manually via <b>Record Payment</b>.
            </span>
          </div>
        </div>

        {/* Export / International Billing */}
        <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-3">
          <div className="flex items-center gap-2 font-bold text-teal-900">
            <Globe className="w-4 h-4" /> Foreign Sales, Export LUT &amp; Bank / Wire Details
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">GST LUT ARN (for 0% GST Software / Service Exports)</label>
            <input
              value={lutArn}
              onChange={(e) => setLutArn(e.target.value)}
              placeholder="e.g. AD240426008192X"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Bank / NEFT / SWIFT Wire Details</label>
            <textarea
              rows={2}
              value={bankDetails}
              onChange={(e) => setBankDetails(e.target.value)}
              placeholder="ICICI Bank • A/C: 002405019283 • IFSC: ICIC0000024 • SWIFT: ICICINBBCTS"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
            />
          </div>
        </div>

        {/* Brand Color */}
        <div>
          <label className="block font-semibold text-slate-700 mb-1.5">Brand Accent Color</label>
          <div className="flex items-center gap-2.5">
            {['#1E3A8A', '#0F766E', '#334155', '#7C3AED', '#B91C1C', '#0369A1'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setThemeColor(c)}
                aria-label={`Set theme color ${c}`}
                className={`w-7 h-7 rounded-full border-2 transition ${themeColor === c ? 'border-slate-900 scale-110' : 'border-transparent hover:scale-105'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        {error && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || upiInvalid}
            className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Workspace Settings'}
          </button>
        </div>

        {/* Danger Zone */}
        <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-rose-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600" /> Danger Zone — Delete Workspace
              </div>
              <p className="text-[11px] text-rose-800/80 mt-0.5">
                Permanently removes <b>{business.name}</b> along with all its clients, catalog items, invoices, credit notes, and payments.
              </p>
            </div>
            {!showDeleteConfirm && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-700 font-semibold hover:bg-rose-100"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
          </div>
          {showDeleteConfirm && (
            <div className="pt-2 border-t border-rose-200 space-y-2.5">
              <label className="block text-[11px] text-rose-900">
                Type <b className="font-mono">{business.name}</b> to confirm permanent deletion:
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  value={deleteTyped}
                  onChange={(e) => setDeleteTyped(e.target.value)}
                  placeholder={business.name}
                  className="flex-1 min-w-[180px] border border-rose-300 bg-white rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setDeleteTyped('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-50"
                >
                  Keep
                </button>
                <button
                  type="button"
                  disabled={!canDelete || deleting}
                  onClick={handleDeleteWorkspace}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {deleting ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
};
