import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { WifiOff } from 'lucide-react';
import { apiFetch, clearToken, getToken, setOnUnauthorized } from './api';
import { CommandPalette, NavIntent } from './components/CommandPalette';
import { InstallAppModal } from './components/InstallAppModal';
import { Sidebar } from './components/Sidebar';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { DashboardSkeleton } from './components/ui/Skeleton';
import { ToastProvider, useToast } from './components/ui/Toast';
import { BusinessConfigSpec, BusinessProfile, CurrencySpec, Invoice, User } from './types';
import { getPwaInstallState, triggerNativeInstallPrompt } from './utils/pwaInstall';

// Route-level code splitting: login & shell stay tiny; Recharts & pages load on demand
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const InvoiceBuilderPage = lazy(() => import('./pages/InvoiceBuilderPage').then((m) => ({ default: m.InvoiceBuilderPage })));
const InvoicesListPage = lazy(() => import('./pages/InvoicesListPage').then((m) => ({ default: m.InvoicesListPage })));
const ClientsPage = lazy(() => import('./pages/ClientsPage').then((m) => ({ default: m.ClientsPage })));
const CatalogPage = lazy(() => import('./pages/CatalogPage').then((m) => ({ default: m.CatalogPage })));
const RecurringPage = lazy(() => import('./pages/RecurringPage').then((m) => ({ default: m.RecurringPage })));
const OnboardingModal = lazy(() => import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal })));
const WorkspaceSettingsModal = lazy(() =>
  import('./components/WorkspaceSettingsModal').then((m) => ({ default: m.WorkspaceSettingsModal }))
);

const VALID_PAGES = new Set(['dashboard', 'analytics', 'builder', 'invoices', 'clients', 'catalog', 'recurring']);

function readHashPage(): string {
  const raw = window.location.hash.replace(/^#\/?/, '').split('/')[0];
  return VALID_PAGES.has(raw) ? raw : 'dashboard';
}

function AppShell() {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [slowStart, setSlowStart] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [configs, setConfigs] = useState<Record<string, BusinessConfigSpec>>({});
  const [states, setStates] = useState<Record<string, string>>({});
  const [currencies, setCurrencies] = useState<Record<string, CurrencySpec>>({});
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [activeBusiness, setActiveBusiness] = useState<BusinessProfile | null>(null);
  const [activePage, setActivePage] = useState<string>(readHashPage);
  const [navIntent, setNavIntent] = useState<NavIntent | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);

  const navigate = (page: string, intent?: NavIntent) => {
    if (page !== 'builder') setEditingInvoice(null);
    setNavIntent(intent || null);
    setActivePage(page);
    const targetHash = page === 'analytics' && intent?.tab ? `#analytics/${intent.tab}` : `#${page}`;
    if (window.location.hash !== targetHash && !(page === 'analytics' && !intent?.tab && window.location.hash.startsWith('#analytics/'))) {
      window.location.hash = targetHash;
    }
  };

  const handleOpenInstall = async () => {
    const pwa = getPwaInstallState();
    if (pwa.canPromptNative) {
      const outcome = await triggerNativeInstallPrompt();
      if (outcome !== 'unavailable') return;
    }
    setShowInstallModal(true);
  };

  useEffect(() => {
    const onHash = () => setActivePage(readHashPage());
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && user) {
        e.preventDefault();
        setShowSearch((v) => !v);
      }
    };
    const onSwUpdate = (e: Event) => {
      const reg = (e as CustomEvent<ServiceWorkerRegistration>).detail;
      toast.info(
        'A new version of InvoIQ is ready.',
        {
          label: 'Reload',
          onClick: () => {
            reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
            window.location.reload();
          },
        },
        0
      );
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('invoiq:sw-update', onSwUpdate);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('invoiq:sw-update', onSwUpdate);
    };
  }, [user, toast]);

  useEffect(() => {
    setOnUnauthorized(() => {
      setUser(null);
      setActiveBusiness(null);
      toast.info('Your session expired. Please sign in again.');
    });
    return () => setOnUnauthorized(null);
  }, [toast]);

  const loadWorkspaceData = async () => {
    const [cfgRes, bizList] = await Promise.all([
      apiFetch('/api/businesses/configs'),
      apiFetch<BusinessProfile[]>('/api/businesses'),
    ]);
    setConfigs(cfgRes.archetypes || {});
    setStates(cfgRes.states || {});
    setCurrencies(cfgRes.currencies || {});
    setBusinesses(bizList);
    if (bizList.length > 0 && !activeBusiness) {
      const savedBizId = Number(localStorage.getItem('invoiq_active_biz') || '0');
      const matched = bizList.find((b) => b.id === savedBizId) || bizList[0];
      setActiveBusiness(matched);
    } else if (bizList.length === 0) {
      setShowOnboarding(true);
    }
  };

  useEffect(() => {
    const slowTimer = setTimeout(() => setSlowStart(true), 3000);
    const token = getToken();
    if (!token) {
      clearTimeout(slowTimer);
      setCheckingAuth(false);
      return;
    }
    apiFetch<User>('/api/auth/me', { skipCache: true })
      .then((u) => {
        setUser(u);
        return loadWorkspaceData();
      })
      .catch(() => clearToken())
      .finally(() => {
        clearTimeout(slowTimer);
        setCheckingAuth(false);
      });
    return () => clearTimeout(slowTimer);
  }, []);

  const handleSelectBusiness = (b: BusinessProfile | null) => {
    setEditingInvoice(null);
    setNavIntent(null);
    setActiveBusiness(b);
    if (b) {
      localStorage.setItem('invoiq_active_biz', String(b.id));
    } else {
      localStorage.removeItem('invoiq_active_biz');
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center iq-canvas gap-3 p-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-teal-500 flex items-center justify-center font-bold text-white shadow-lg animate-pulse">
          IQ
        </div>
        <div className="text-sm font-semibold text-slate-700">Starting InvoIQ…</div>
        {slowStart && (
          <p className="text-xs text-slate-500 max-w-xs">
            Waking up the cloud server — this can take ~30–60 seconds when idle.
          </p>
        )}
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<div className="min-h-dvh flex items-center justify-center iq-auth-bg text-slate-300 text-sm">Loading InvoIQ…</div>}>
        <LoginPage
          onAuthenticated={(u) => {
            setUser(u);
            loadWorkspaceData();
          }}
        />
      </Suspense>
    );
  }

  const activeConfig =
    (activeBusiness && configs[activeBusiness.business_type]) ||
    Object.values(configs)[0] || {
      key: 'retail_ecommerce',
      label: 'Retail & E-Commerce',
      tagline: '',
      icon: 'ShoppingBag',
      default_theme: 'classic_corporate',
      supported_themes: ['classic_corporate'],
      default_unit_label: 'pcs',
      default_tax_rate: 18,
      default_payment_terms: 15,
      auto_deduct_stock: true,
      enable_gst_split: true,
      enable_tds: false,
      tax_code_label: 'HSN Code',
      header_fields: [],
      extra_charge_fields: [],
      line_item_columns: [],
      item_types: ['product'],
      industry_kpis: [],
      default_terms: '',
    };

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row iq-canvas text-slate-900">
      <Sidebar
        activePage={activePage}
        onNavigate={(p) => navigate(p)}
        businesses={businesses}
        activeBusiness={activeBusiness}
        onSelectBusiness={(b) => handleSelectBusiness(b)}
        onOpenOnboarding={() => setShowOnboarding(true)}
        onOpenSettings={() => setShowSettings(true)}
        onOpenSearch={() => setShowSearch(true)}
        onOpenInstall={handleOpenInstall}
        user={user}
        onLogout={() => {
          clearToken();
          setUser(null);
          handleSelectBusiness(null);
        }}
      />

      <main className="flex-1 min-w-0 min-h-dvh flex flex-col">
        {offline && (
          <div className="bg-amber-600 text-white text-xs font-medium px-4 py-2 flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>You&apos;re offline. Live data and saving resume automatically once reconnected.</span>
          </div>
        )}
        <div className="flex-1 min-w-0">
          <ErrorBoundary>
            <Suspense fallback={<DashboardSkeleton />}>
              {activeBusiness ? (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`${activeBusiness.id}-${activePage}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                  >
                    {activePage === 'dashboard' && <DashboardPage business={activeBusiness} onNavigate={navigate} />}
                    {activePage === 'analytics' && (
                      <AnalyticsPage
                        business={activeBusiness}
                        onNavigate={navigate}
                        initialTab={navIntent?.tab}
                      />
                    )}
                    {activePage === 'builder' && (
                      <InvoiceBuilderPage
                        business={activeBusiness}
                        config={activeConfig}
                        currencies={currencies}
                        editingInvoice={editingInvoice}
                        initialClientId={navIntent?.clientId}
                        initialDocType={navIntent?.docType}
                        onClearEdit={() => setEditingInvoice(null)}
                        onOpenSettings={() => setShowSettings(true)}
                        onNavigate={navigate}
                      />
                    )}
                    {activePage === 'invoices' && (
                      <InvoicesListPage
                        business={activeBusiness}
                        onNavigate={navigate}
                        initialStatusFilter={navIntent?.status}
                        initialQuery={navIntent?.q}
                        onEditInvoice={(inv) => {
                          setEditingInvoice(inv);
                          setNavIntent(null);
                          setActivePage('builder');
                          window.location.hash = '#builder';
                        }}
                      />
                    )}
                    {activePage === 'clients' && (
                      <ClientsPage
                        business={activeBusiness}
                        states={states}
                        currencies={currencies}
                        initialQuery={navIntent?.q}
                        onNavigate={navigate}
                      />
                    )}
                    {activePage === 'catalog' && (
                      <CatalogPage
                        business={activeBusiness}
                        initialQuery={navIntent?.q}
                        initialLowStockOnly={navIntent?.lowStockOnly}
                      />
                    )}
                    {activePage === 'recurring' && <RecurringPage business={activeBusiness} />}
                  </motion.div>
                </AnimatePresence>
              ) : (
                <div className="p-10 text-center space-y-3">
                  <p className="text-slate-600 text-sm">Set up your first business to start invoicing.</p>
                  <button
                    type="button"
                    onClick={() => setShowOnboarding(true)}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                  >
                    + Add Business
                  </button>
                </div>
              )}
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>

      <CommandPalette
        open={showSearch}
        onClose={() => setShowSearch(false)}
        business={activeBusiness}
        businesses={businesses}
        onNavigate={navigate}
        onSelectBusiness={(b) => handleSelectBusiness(b)}
      />

      <InstallAppModal open={showInstallModal} onClose={() => setShowInstallModal(false)} />

      {showOnboarding && (
        <Suspense fallback={null}>
          <OnboardingModal
            configs={configs}
            states={states}
            allowClose={businesses.length > 0}
            onClose={() => setShowOnboarding(false)}
            onCreated={(biz) => {
              setBusinesses((prev) => [...prev, biz]);
              handleSelectBusiness(biz);
              setShowOnboarding(false);
              toast.success(`Business "${biz.name}" is ready.`);
            }}
          />
        </Suspense>
      )}

      {showSettings && activeBusiness && (
        <Suspense fallback={null}>
          <WorkspaceSettingsModal
            business={activeBusiness}
            states={states}
            onClose={() => setShowSettings(false)}
            onUpdated={(updated) => {
              setBusinesses((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
              setActiveBusiness(updated);
              setShowSettings(false);
              toast.success('Business settings saved.');
            }}
            onDeleted={(deletedId) => {
              const remaining = businesses.filter((b) => b.id !== deletedId);
              setBusinesses(remaining);
              handleSelectBusiness(remaining[0] || null);
              setShowSettings(false);
              toast.success('Business deleted.');
              if (remaining.length === 0) setShowOnboarding(true);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    </MotionConfig>
  );
}
