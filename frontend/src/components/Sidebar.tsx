import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BrainCircuit,
  Building2,
  Download,
  FilePlus2,
  FileText,
  LogOut,
  Package,
  Plus,
  Repeat,
  Settings,
  Users,
} from 'lucide-react';
import { BusinessProfile, User } from '../types';

interface Props {
  activePage: string;
  onNavigate: (page: string) => void;
  businesses: BusinessProfile[];
  activeBusiness: BusinessProfile | null;
  onSelectBusiness: (b: BusinessProfile) => void;
  onOpenOnboarding: () => void;
  onOpenSettings: () => void;
  user: User;
  onLogout: () => void;
}

const ARCHETYPE_BADGE: Record<string, string> = {
  retail_ecommerce: 'Retail & E-Com',
  freelancer_agency: 'Agency / Freelance',
  b2b_wholesale: 'B2B Wholesale',
  service_repair: 'Service & Repair',
  saas_subscription: 'SaaS Recurring',
};

export const Sidebar: React.FC<Props> = ({
  activePage,
  onNavigate,
  businesses,
  activeBusiness,
  onSelectBusiness,
  onOpenOnboarding,
  onOpenSettings,
  user,
  onLogout,
}) => {
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } finally {
      setInstallPrompt(null);
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Executive Dashboard', icon: BarChart3 },
    { id: 'analytics', label: 'Deep Sales Intelligence', icon: BrainCircuit, badge: 'BI' },
    { id: 'builder', label: 'Live Invoice Builder', icon: FilePlus2 },
    { id: 'invoices', label: 'Invoices & Credit Notes', icon: FileText },
    { id: 'clients', label: 'Clients & CRM', icon: Users },
    { id: 'catalog', label: 'Catalog & Stock', icon: Package },
    { id: 'recurring', label: 'Recurring & Audit', icon: Repeat },
  ];

  return (
    <aside className="w-64 bg-slate-900 text-slate-100 flex flex-col shrink-0 min-h-screen border-r border-slate-800">
      <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-teal-400 flex items-center justify-center font-bold text-white shadow">
          IQ
        </div>
        <div>
          <div className="font-bold text-lg tracking-tight leading-none">InvoIQ</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Adaptive Sales Intelligence</div>
        </div>
      </div>

      {/* Workspace Switcher */}
      <div className="p-3 border-b border-slate-800">
        <div className="flex items-center justify-between mb-1.5 px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </span>
          <div className="flex items-center gap-2">
            {activeBusiness && (
              <button
                onClick={onOpenSettings}
                className="text-[11px] text-slate-300 hover:text-white flex items-center gap-0.5 font-medium"
                title="Workspace Settings (UPI ID, LUT ARN, Bank/SWIFT)"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={onOpenOnboarding}
              className="text-[11px] text-teal-400 hover:text-teal-300 flex items-center gap-0.5 font-medium"
              title="Create New Business Workspace"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
          </div>
        </div>
        <select
          value={activeBusiness?.id || ''}
          onChange={(e) => {
            const found = businesses.find((b) => b.id === Number(e.target.value));
            if (found) onSelectBusiness(found);
          }}
          className="w-full bg-slate-800 border border-slate-700 text-slate-100 text-xs rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {activeBusiness && (
          <div className="mt-2 flex items-center justify-between px-1 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-medium">
              <Building2 className="w-3 h-3" />
              {ARCHETYPE_BADGE[activeBusiness.business_type] || activeBusiness.business_type}
            </span>
            <span className="text-slate-400">
              {activeBusiness.upi_id ? 'UPI Ready' : 'No UPI'}
            </span>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4" />
                {item.label}
              </span>
              {item.badge && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Optional 1-Click PWA Install Button (only shown when browser supports install prompt) */}
      {installPrompt && !installed && (
        <div className="px-3 pb-2">
          <button
            onClick={handleInstallPwa}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/40 hover:bg-teal-500/30 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Install InvoIQ App
          </button>
        </div>
      )}

      {/* Footer User */}
      <div className="p-3 border-t border-slate-800">
        <div className="flex items-center justify-between px-2 py-1.5">
          <div className="truncate pr-2">
            <div className="text-xs font-semibold text-slate-200 truncate">{user.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
          </div>
          <button
            onClick={onLogout}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
