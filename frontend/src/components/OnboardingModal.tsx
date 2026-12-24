import React, { useState } from 'react';
import { Briefcase, Check, Cloud, Factory, ShoppingBag, Wrench } from 'lucide-react';
import { apiFetch } from '../api';
import { BusinessConfigSpec, BusinessProfile } from '../types';
import { Modal } from './ui/Modal';

interface Props {
  configs: Record<string, BusinessConfigSpec>;
  states: Record<string, string>;
  allowClose?: boolean;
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

const SWATCH_NAMES: Record<string, string> = {
  '#1E3A8A': 'Royal Blue',
  '#0F766E': 'Teal',
  '#334155': 'Slate',
  '#7C3AED': 'Violet',
  '#B91C1C': 'Crimson',
};

export const OnboardingModal: React.FC<Props> = ({ configs, states, allowClose = true, onClose, onCreated }) => {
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
          name: name.trim(),
          business_type: selectedType,
          currency: 'INR',
          tax_regime: 'GST',
          state_code: stateCode,
          gstin_or_tax_id: gstin.trim(),
          address: address.trim(),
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
    <Modal
      open
      onClose={allowClose ? onClose : () => {}}
      title="Set Up Your Business"
      subtitle="Pick the model closest to yours — invoice fields, tax rules, PDF layout, and metrics adapt automatically."
      size="lg"
      hideClose={!allowClose}
    >
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
                <div className="font-semibold text-sm text-slate-900 pr-6">{cfg.label}</div>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
          <div>
            <label htmlFor="ob-name" className="block text-xs font-semibold text-slate-700 mb-1">Business Name *</label>
            <input
              id="ob-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Horizon Studio Pvt Ltd"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="ob-state" className="block text-xs font-semibold text-slate-700 mb-1">Home State (for GST split)</label>
            <select
              id="ob-state"
              value={stateCode}
              onChange={(e) => setStateCode(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              {Object.entries(states)
                .filter(([code]) => code !== '96')
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([code, label]) => (
                  <option key={code} value={code}>
                    {label} ({code})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="ob-gstin" className="block text-xs font-semibold text-slate-700 mb-1">GSTIN / Tax ID (optional)</label>
            <input
              id="ob-gstin"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              placeholder="24AABCH1234K1Z5"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">Invoice Accent Color</span>
            <div className="flex items-center gap-2.5">
              {Object.entries(SWATCH_NAMES).map(([hex, label]) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Select ${label} accent color`}
                  aria-pressed={themeColor === hex}
                  onClick={() => setThemeColor(hex)}
                  className={`w-7 h-7 rounded-full border-2 transition ${themeColor === hex ? 'border-slate-900 scale-110' : 'border-transparent hover:scale-105'}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ob-addr" className="block text-xs font-semibold text-slate-700 mb-1">Business Address (optional)</label>
            <input
              id="ob-addr"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, City, State, PIN"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>

        {error && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-medium">{error}</div>}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          {allowClose && (
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Creating…' : 'Create Business'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
