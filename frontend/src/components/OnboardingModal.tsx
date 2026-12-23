import React, { useState } from 'react';
import { Briefcase, Check, Cloud, Factory, ShoppingBag, Wrench, X } from 'lucide-react';
import { apiFetch } from '../api';
import { BusinessConfigSpec, BusinessProfile } from '../types';

interface Props {
  configs: Record<string, BusinessConfigSpec>;
  states: Record<string, string>;
  onClose: () => void;
  onCreated: (biz: BusinessProfile) => void;
}

const ICONS: Record<string, any> = {
  ShoppingBag,
  Briefcase,
  Factory,
  Wrench,
  Cloud,
};

export const OnboardingModal: React.FC<Props> = ({ configs, states, onClose, onCreated }) => {
  const keys = Object.keys(configs);
  const [selectedType, setSelectedType] = useState<string>(keys[0] || 'retail_ecommerce');
  const [name, setName] = useState('');
  const [stateCode, setStateCode] = useState('24');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [themeColor, setThemeColor] = useState('#1E3A8A');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a business name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const biz = await apiFetch<BusinessProfile>('/api/businesses', {
        method: 'POST',
        body: JSON.stringify({
          name,
          business_type: selectedType,
          currency: 'INR',
          tax_regime: 'GST',
          state_code: stateCode,
          gstin_or_tax_id: gstin,
          address,
          theme_color: themeColor,
          default_payment_terms: configs[selectedType]?.default_payment_terms || 15,
        }),
      });
      onCreated(biz);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 rounded-t-2xl">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Adaptive Business Archetype Selector</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose an industry archetype — InvoIQ dynamically adapts fields, tax splits, PDF themes, and KPIs.
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {Object.values(configs).map((cfg) => {
              const Icon = ICONS[cfg.icon] || ShoppingBag;
              const active = selectedType === cfg.key;
              return (
                <button
                  type="button"
                  key={cfg.key}
                  onClick={() => setSelectedType(cfg.key)}
                  className={`text-left p-4 rounded-xl border-2 transition relative ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  {active && (
                    <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-2.5 ${active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="font-semibold text-sm text-slate-900">{cfg.label}</div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{cfg.tagline}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      {cfg.tax_code_label}
                    </span>
                    {cfg.auto_deduct_stock && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                        Auto Stock
                      </span>
                    )}
                    {cfg.enable_tds && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-teal-100 text-teal-800 font-medium">
                        TDS Ready
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Business Name *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Horizon Cloud SaaS Pvt Ltd"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Home State (for CGST/SGST vs IGST)</label>
              <select
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN / Tax ID</label>
              <input
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                placeholder="24AABCH1234K1Z5"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Brand Accent Color</label>
              <div className="flex items-center gap-2">
                {['#1E3A8A', '#0F766E', '#334155', '#7C3AED', '#B91C1C'].map((c) => (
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
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Registered Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Sector 15, Gandhinagar, Gujarat"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>

          {error && <div className="text-xs text-red-600 font-medium">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Creating Workspace...' : 'Create Adaptive Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
