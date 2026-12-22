import React, { useState } from 'react';
import { Globe, Info, QrCode, Save, Settings, X } from 'lucide-react';
import { apiFetch } from '../api';
import { BusinessProfile } from '../types';

interface Props {
  business: BusinessProfile;
  states: Record<string, string>;
  onClose: () => void;
  onUpdated: (biz: BusinessProfile) => void;
}

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export const WorkspaceSettingsModal: React.FC<Props> = ({ business, states, onClose, onUpdated }) => {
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

  const upiTrimmed = upiId.trim();
  const upiInvalid = upiTrimmed.length > 0 && !UPI_REGEX.test(upiTrimmed);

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

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Workspace Settings & Payment Config</h2>
              <p className="text-[11px] text-slate-500">Configure real UPI QR, Export LUT ARN, and International Wire / Bank details.</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          {/* Core Identity */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Business Name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} required className="w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Home State (GST)</label>
              <select value={stateCode} onChange={(e) => setStateCode(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2">
                {Object.entries(states)
                  .filter(([code]) => code !== '96')
                  .map(([code, label]) => (
                    <option key={code} value={code}>{code} — {label}</option>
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
                UPI QRs are generated 100% locally with zero fees. Note: NPCI caps personal UPI IDs at 50 incoming credits/day (use a Merchant UPI ID for high-volume retail). Payments are confirmed manually via <b>Record Payment</b>.
              </span>
            </div>
          </div>

          {/* Export / International Billing */}
          <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-3">
            <div className="flex items-center gap-2 font-bold text-teal-900">
              <Globe className="w-4 h-4" /> Foreign Sales, Export LUT & Bank / Wire Details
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
              <label className="block font-semibold text-slate-700 mb-1">Bank / NEFT / SWIFT Wire Details (shown on Foreign & Bank PDFs)</label>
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
                  className={`w-7 h-7 rounded-full border-2 ${themeColor === c ? 'border-slate-900 scale-110' : 'border-transparent'}`}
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
        </form>
      </div>
    </div>
  );
};
