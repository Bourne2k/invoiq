import React, { useState } from 'react';
import { BarChart3, Layers, ShieldCheck, Sparkles } from 'lucide-react';
import { apiFetch, setToken } from '../api';
import { User } from '../types';

interface Props {
  onAuthenticated: (user: User) => void;
}

export const LoginPage: React.FC<Props> = ({ onAuthenticated }) => {
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('demo@invoiq.in');
  const [password, setPassword] = useState('invoiq2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleDemoLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/auth/demo-login', { method: 'POST' });
      setToken(res.access_token);
      onAuthenticated(res.user);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const path = isRegister ? '/api/auth/register' : '/api/auth/login';
      const body = isRegister ? { name, email, password } : { email, password };
      const res = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
      setToken(res.access_token);
      onAuthenticated(res.user);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-12 bg-white rounded-2xl shadow-2xl overflow-hidden">
        <div className="md:col-span-6 bg-slate-900 text-white p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-teal-400 flex items-center justify-center font-bold text-lg">
                IQ
              </div>
              <div>
                <div className="text-xl font-bold">InvoIQ</div>
                <div className="text-xs text-slate-400">Adaptive Invoicing & Sales Intelligence</div>
              </div>
            </div>
            <h1 className="text-2xl font-bold leading-snug">
              Turn every invoice into predictive revenue intelligence.
            </h1>
            <p className="text-sm text-slate-300 mt-3 leading-relaxed">
              Built for Retail, Freelancers, B2B Wholesale, Service Trades, and SaaS teams with automated GST splits, QR PDFs, and an ML-powered analytics engine.
            </p>
            <div className="mt-6 space-y-3 text-xs text-slate-300">
              <div className="flex items-center gap-2.5"><Layers className="w-4 h-4 text-teal-400" /> 5 Config-Driven Business Archetypes</div>
              <div className="flex items-center gap-2.5"><BarChart3 className="w-4 h-4 text-blue-400" /> 3-Month Revenue Forecast, RFM & Pareto Risk</div>
              <div className="flex items-center gap-2.5"><ShieldCheck className="w-4 h-4 text-emerald-400" /> Automatic CGST/SGST vs. IGST + UPI QR PDFs</div>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 pt-6 border-t border-slate-800">
            LDRP Institute of Technology & Research, Gandhinagar &middot; B.E. Computer Engineering Capstone
          </div>
        </div>

        <div className="md:col-span-6 p-8 flex flex-col justify-center">
          <h2 className="text-xl font-bold text-slate-900">
            {isRegister ? 'Create Account' : 'Sign in to InvoIQ'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Use the 1-click Demo Login to explore 3 pre-seeded businesses with 18 months of analytics data.
          </p>

          <button
            onClick={handleDemoLogin}
            disabled={loading}
            className="mt-5 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-teal-600 text-white font-semibold text-sm shadow hover:opacity-95 flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Loading Demo...' : '1-Click Demo Login (3 Seeded Workspaces)'}
          </button>

          <div className="relative my-5 text-center">
            <div className="border-t border-slate-200" />
            <span className="bg-white px-3 text-[11px] text-slate-400 relative -top-2.5">or continue with credentials</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {isRegister && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>
            {error && <div className="text-xs text-red-600 font-medium">{error}</div>}
            <button type="submit" disabled={loading} className="w-full py-2.5 rounded-lg bg-slate-900 text-white font-semibold text-sm hover:bg-slate-800">
              {isRegister ? 'Register' : 'Sign In'}
            </button>
          </form>

          <button
            onClick={() => setIsRegister(!isRegister)}
            className="mt-4 text-xs text-blue-600 hover:underline text-center"
          >
            {isRegister ? 'Already have an account? Sign in' : 'Need a new account? Register'}
          </button>
        </div>
      </div>
    </div>
  );
};
