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
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { BusinessProfile, User } from '../types';
import { getPwaInstallState, subscribePwaInstall } from '../utils/pwaInstall';

interface Props {
  activePage: string;
  onNavigate: (page: string) => void;
  businesses: BusinessProfile[];
  activeBusiness: BusinessProfile | null;
  onSelectBusiness: (b: BusinessProfile) => void;
  onOpenOnboarding: () => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenInstall: () => void;
  user: User;
  onLogout: () => void;
}

const ARCHETYPE_BADGE: Record<string, string> = {
  retail_ecommerce: 'Retail',
  freelancer_agency: 'Agency',
  b2b_wholesale: 'Wholesale',
  service_repair: 'Service',
  saas_subscription: 'SaaS',
};

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Overview', icon: BarChart3 },
  { id: 'analytics', label: 'Insights & GST', icon: BrainCircuit },
  { id: 'builder', label: 'New Invoice', icon: FilePlus2 },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'catalog', label: 'Catalog & Stock', icon: Package },
  { id: 'recurring', label: 'Recurring & Log', icon: Repeat },
];

export const Sidebar: React.FC<Props> = ({
  activePage,
  onNavigate,
  businesses,
  activeBusiness,
  onSelectBusiness,
  onOpenOnboarding,
  onOpenSettings,
  onOpenSearch,
  onOpenInstall,
  user,
  onLogout,
}) => {
  const [pwa, setPwa] = useState(getPwaInstallState);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => subscribePwaInstall(() => setPwa(getPwaInstallState())), []);

  useEffect(() => {
    const dlg = drawerRef.current;
    if (!dlg) return;
    if (drawerOpen && !dlg.open) {
      dlg.showModal();
    } else if (!drawerOpen && dlg.open) {
      dlg.close();
    }
  }, [drawerOpen]);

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
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">Invoicing &amp; Cash Flow</div>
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

      {/* Quick Search Button */}
      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            onOpenSearch();
          }}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-400 hover:text-slate-200 transition"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5" />
            Quick jump…
          </span>
          <kbd className="text-[10px] font-semibold text-slate-500 bg-slate-950 border border-slate-700/80 px-1.5 py-0.5 rounded">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Workspace Switcher */}
      <div className="p-3 border-b border-slate-800">
        <div className="flex items-center justify-between mb-1.5 px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Business</span>
          <div className="flex items-center gap-2">
            {activeBusiness && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenSettings();
                }}
                className="text-[11px] text-slate-300 hover:text-white flex items-center gap-0.5 font-medium"
                title="Business settings (UPI, LUT, Bank details, Delete)"
                aria-label="Business settings"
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
              title="Add a new business workspace"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
          </div>
        </div>
        <select
          aria-label="Active business"
          value={activeBusiness?.id || ''}
          onChange={(e) => {
            const found = businesses.find((b) => b.id === Number(e.target.value));
            if (found) onSelectBusiness(found);
          }}
          className="w-full bg-slate-900 border border-slate-700/80 text-slate-100 text-xs rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
            {(activeBusiness.currency || 'INR').toUpperCase() === 'INR' ? (
              <span className={activeBusiness.upi_id ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                {activeBusiness.upi_id ? 'UPI QR On' : 'Add UPI'}
              </span>
            ) : (
              <span className="text-slate-400 font-medium">{activeBusiness.currency}</span>
            )}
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
            </button>
          );
        })}
      </nav>

      {/* Always-accessible PWA Install CTA (hidden only once running standalone) */}
      {!pwa.isInstalled && (
        <div className="px-3 pb-2.5">
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onOpenInstall();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-teal-500/15 text-teal-300 border border-teal-500/35 hover:bg-teal-500/25 transition"
          >
            <Download className="w-3.5 h-3.5" />
            {pwa.canPromptNative ? 'Install InvoIQ App' : 'Get App (Install)'}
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
            title="Sign out"
            aria-label="Sign out"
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
      <header className="lg:hidden sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            className="p-1.5 -ml-1 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-blue-500 to-teal-400 flex items-center justify-center font-bold text-xs shrink-0">
            IQ
          </div>
          <div className="text-sm font-bold leading-tight truncate">{activeBusiness?.name || 'InvoIQ'}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            aria-label="Quick search"
          >
            <Search className="w-4 h-4" />
          </button>
          {!pwa.isInstalled && (
            <button
              type="button"
              onClick={onOpenInstall}
              className="p-1.5 rounded-lg text-teal-300 hover:text-teal-200 hover:bg-slate-800"
              aria-label="Install app"
              title="Install InvoIQ App"
            >
              <Download className="w-4 h-4" />
            </button>
          )}
          {activeBusiness && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
              aria-label="Business settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Desktop Always-Visible Sticky Sidebar */}
      <aside className="hidden lg:block shrink-0 h-dvh sticky top-0">{renderInner(false)}</aside>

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
        <div className="h-[100dvh] w-fit">{renderInner(true)}</div>
      </dialog>
    </>
  );
};
