import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { BarChart3, Layers, Lock, ShieldCheck, Sparkles } from 'lucide-react';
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

  const features = [
    { icon: Layers, color: 'text-teal-300', text: '5 Config-Driven Business Archetypes' },
    { icon: BarChart3, color: 'text-blue-300', text: '3-Month Revenue Forecast, RFM & Pareto Risk' },
    { icon: ShieldCheck, color: 'text-emerald-300', text: 'Automatic CGST/SGST vs. IGST + Live UPI QR' },
  ];

  return (
    <div className="min-h-screen iq-auth-bg flex items-center justify-center p-4 sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-12 bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl shadow-black/40 border border-white/15 overflow-hidden"
      >
        <div className="md:col-span-6 bg-slate-950/95 text-white p-8 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full bg-blue-600/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-16 w-56 h-56 rounded-full bg-teal-500/15 blur-3xl pointer-events-none" />
          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-7">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-teal-400 flex items-center justify-center font-bold text-lg shadow-lg shadow-blue-900/40">
                IQ
              </div>
              <div>
                <div className="text-xl font-bold tracking-tight">InvoIQ</div>
                <div className="text-xs text-slate-400">Adaptive Invoicing &amp; Sales Intelligence</div>
              </div>
            </div>
            <h1 className="text-2xl font-bold leading-snug tracking-tight">
              Turn every invoice into predictive revenue intelligence.
            </h1>
            <p className="text-sm text-slate-300 mt-3 leading-relaxed">
              Built for Retail, Freelancers, B2B Wholesale, Service Trades, and SaaS teams with automated GST splits, live ECB FX rates, scannable UPI QRs, and ML forecasting.
            </p>
            <div className="mt-7 space-y-3 text-xs text-slate-100">
              {features.map((f, idx) => {
                const Icon = f.icon;
                return (
                  <motion.div
                    key={f.text}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.05 + idx * 0.04, duration: 0.18 }}
                    className="flex items-center gap-2.5 bg-white/10 border border-white/15 rounded-lg px-3 py-2"
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${f.color}`} />
                    <span>{f.text}</span>
                  </motion.div>
                );
              })}
            </div>
          </div>
          <div className="relative z-10 text-[11px] text-slate-400 pt-6 mt-6 border-t border-slate-800/90 flex items-center justify-between gap-2">
            <span>LDRP ITR Gandhinagar &middot; B.E. CE Capstone</span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Lock className="w-3 h-3 text-emerald-400" /> bcrypt + JWT
            </span>
          </div>
        </div>

        <div className="md:col-span-6 p-8 flex flex-col justify-center bg-white">
          <h2 className="text-xl font-bold text-slate-900">
            {isRegister ? 'Create Account' : 'Sign in to InvoIQ'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Use the 1-click Demo Login to explore 3 pre-seeded businesses with 18 months of analytics data.
          </p>

          <button
            type="button"
            onClick={handleDemoLogin}
            disabled={loading}
            className="mt-5 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-teal-600 text-white font-semibold text-sm shadow-md shadow-blue-900/15 hover:opacity-95 active:scale-[0.99] transition flex items-center justify-center gap-2 disabled:opacity-60"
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
                <input
                  required
                  minLength={2}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={isRegister ? 8 : undefined}
                maxLength={128}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
              />
              {isRegister && (
                <p className="text-[11px] text-slate-500 mt-1">Minimum 8 characters (stored securely with bcrypt).</p>
              )}
            </div>
            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-medium">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-slate-900 text-white font-semibold text-sm hover:bg-slate-800 active:scale-[0.99] transition disabled:opacity-60"
            >
              {isRegister ? 'Register' : 'Sign In'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setError('');
            }}
            className="mt-4 text-xs text-blue-600 hover:underline text-center font-medium"
          >
            {isRegister ? 'Already have an account? Sign in' : 'Need a new account? Register'}
          </button>
        </div>
      </motion.div>
    </div>
  );
};
