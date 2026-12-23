import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart3,
  BrainCircuit,
  Building2,
  Download,
  FilePlus2,
  FileText,
  LogOut,
  Menu,
  Package,
  Plus,
  Repeat,
  Settings,
  Users,
  X,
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

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Executive Dashboard', icon: BarChart3 },
  { id: 'analytics', label: 'Sales Intelligence', icon: BrainCircuit, badge: 'BI' },
  { id: 'builder', label: 'Invoice Builder', icon: FilePlus2 },
  { id: 'invoices', label: 'Invoices & Credits', icon: FileText },
  { id: 'clients', label: 'Clients & CRM', icon: Users },
  { id: 'catalog', label: 'Catalog & Stock', icon: Package },
  { id: 'recurring', label: 'Recurring & Audit', icon: Repeat },
];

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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);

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

  useEffect(() => {
    const dlg = drawerRef.current;
    if (!dlg) return;
    if (drawerOpen && !dlg.open) {
      dlg.showModal();
    } else if (!drawerOpen && dlg.open) {
      dlg.close();
    }
  }, [drawerOpen]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } finally {
      setInstallPrompt(null);
    }
  };

  const navigateAndClose = (page: string) => {
    onNavigate(page);
    setDrawerOpen(false);
  };

  const renderInner = (isMobileDrawer: boolean) => (
    <div className="w-64 bg-slate-950 text-slate-100 flex flex-col h-full border-r border-slate-800/80 shadow-xl shadow-slate-950/10">
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-teal-400 flex items-center justify-center font-bold text-white shadow shrink-0">
            IQ
          </div>
          <div className="min-w-0">
            <div className="font-bold text-lg tracking-tight leading-none">InvoIQ</div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">Sales Intelligence</div>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close navigation menu"
            autoFocus
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Workspace Switcher */}
      <div className="p-3 border-b border-slate-800">
        <div className="flex items-center justify-between mb-1.5 px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Workspace</span>
          <div className="flex items-center gap-2">
            {activeBusiness && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenSettings();
                }}
                className="text-[11px] text-slate-300 hover:text-white flex items-center gap-0.5 font-medium"
                title="Workspace Settings (UPI ID, LUT ARN, Bank/SWIFT)"
                aria-label="Workspace settings"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                onOpenOnboarding();
              }}
              className="text-[11px] text-teal-400 hover:text-teal-300 flex items-center gap-0.5 font-medium"
              title="Create New Business Workspace"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
          </div>
        </div>
        <select
          aria-label="Active workspace"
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
            <span className="text-slate-400">{activeBusiness.upi_id ? 'UPI Ready' : 'No UPI'}</span>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => navigateAndClose(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active ? 'text-white' : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={isMobileDrawer ? 'sidebar-active-pill-mobile' : 'sidebar-active-pill-desktop'}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600 to-blue-500 shadow-md shadow-blue-950/40"
                />
              )}
              <span className="relative z-10 flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </span>
              {item.badge && (
                <span className={`relative z-10 text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                  active
                    ? 'bg-white/20 text-white border-white/30'
                    : 'bg-teal-500/20 text-teal-300 border-teal-500/30'
                }`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* PWA Install CTA */}
      {installPrompt && !installed && (
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={handleInstallPwa}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/40 hover:bg-teal-500/30 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Install InvoIQ App
          </button>
        </div>
      )}

      {/* User Footer */}
      <div className="p-3 border-t border-slate-800">
        <div className="flex items-center justify-between px-2 py-1.5">
          <div className="truncate pr-2">
            <div className="text-xs font-semibold text-slate-200 truncate">{user.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onLogout();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile / Tablet Sticky Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            className="p-1.5 -ml-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-blue-500 to-teal-400 flex items-center justify-center font-bold text-xs shrink-0">
            IQ
          </div>
          <div className="truncate">
            <div className="text-sm font-bold leading-tight truncate">{activeBusiness?.name || 'InvoIQ'}</div>
          </div>
        </div>
        {activeBusiness && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            aria-label="Workspace settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        )}
      </header>

      {/* Desktop Always-Visible Sticky Sidebar */}
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{renderInner(false)}</aside>

      {/* Mobile Modal Navigation Drawer (<dialog>) */}
      <dialog
        ref={drawerRef}
        id="mobile-nav-drawer"
        aria-label="Navigation drawer"
        className="iq-drawer lg:hidden"
        onClose={() => setDrawerOpen(false)}
        onClick={(e) => {
          if (e.target === drawerRef.current) setDrawerOpen(false);
        }}
      >
        <div className="h-[100svh] w-fit">{renderInner(true)}</div>
      </dialog>
    </>
  );
};
