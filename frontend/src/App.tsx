import React, { useEffect, useState } from 'react';
import { apiFetch, clearToken, getToken } from './api';
import { OnboardingModal } from './components/OnboardingModal';
import { Sidebar } from './components/Sidebar';
import { WorkspaceSettingsModal } from './components/WorkspaceSettingsModal';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CatalogPage } from './pages/CatalogPage';
import { ClientsPage } from './pages/ClientsPage';
import { DashboardPage } from './pages/DashboardPage';
import { InvoiceBuilderPage } from './pages/InvoiceBuilderPage';
import { InvoicesListPage } from './pages/InvoicesListPage';
import { LoginPage } from './pages/LoginPage';
import { RecurringPage } from './pages/RecurringPage';
import { BusinessConfigSpec, BusinessProfile, CurrencySpec, User } from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [configs, setConfigs] = useState<Record<string, BusinessConfigSpec>>({});
  const [states, setStates] = useState<Record<string, string>>({});
  const [currencies, setCurrencies] = useState<Record<string, CurrencySpec>>({});
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [activeBusiness, setActiveBusiness] = useState<BusinessProfile | null>(null);
  const [activePage, setActivePage] = useState('dashboard');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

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
      setActiveBusiness(bizList[0]);
    } else if (bizList.length === 0) {
      setShowOnboarding(true);
    }
  };

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    apiFetch<User>('/api/auth/me')
      .then((u) => {
        setUser(u);
        return loadWorkspaceData();
      })
      .catch(() => clearToken())
      .finally(() => setCheckingAuth(false));
  }, []);

  if (checkingAuth) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Starting InvoIQ...</div>;
  }

  if (!user) {
    return (
      <LoginPage
        onAuthenticated={(u) => {
          setUser(u);
          loadWorkspaceData();
        }}
      />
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
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        businesses={businesses}
        activeBusiness={activeBusiness}
        onSelectBusiness={(b) => setActiveBusiness(b)}
        onOpenOnboarding={() => setShowOnboarding(true)}
        onOpenSettings={() => setShowSettings(true)}
        user={user}
        onLogout={() => {
          clearToken();
          setUser(null);
          setActiveBusiness(null);
        }}
      />

      <main className="flex-1 overflow-y-auto min-h-screen">
        {activeBusiness ? (
          <>
            {activePage === 'dashboard' && <DashboardPage business={activeBusiness} onNavigate={setActivePage} />}
            {activePage === 'analytics' && <AnalyticsPage business={activeBusiness} />}
            {activePage === 'builder' && (
              <InvoiceBuilderPage
                business={activeBusiness}
                config={activeConfig}
                currencies={currencies}
                onOpenSettings={() => setShowSettings(true)}
                onSaved={() => {}}
              />
            )}
            {activePage === 'invoices' && <InvoicesListPage business={activeBusiness} onNavigate={setActivePage} />}
            {activePage === 'clients' && <ClientsPage business={activeBusiness} states={states} currencies={currencies} />}
            {activePage === 'catalog' && <CatalogPage business={activeBusiness} />}
            {activePage === 'recurring' && <RecurringPage business={activeBusiness} />}
          </>
        ) : (
          <div className="p-10 text-center text-slate-500">Create your first business workspace to get started.</div>
        )}
      </main>

      {showOnboarding && (
        <OnboardingModal
          configs={configs}
          states={states}
          onClose={() => setShowOnboarding(false)}
          onCreated={(biz) => {
            setBusinesses((prev) => [...prev, biz]);
            setActiveBusiness(biz);
            setShowOnboarding(false);
          }}
        />
      )}

      {showSettings && activeBusiness && (
        <WorkspaceSettingsModal
          business={activeBusiness}
          states={states}
          onClose={() => setShowSettings(false)}
          onUpdated={(updated) => {
            setBusinesses((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
            setActiveBusiness(updated);
            setShowSettings(false);
          }}
        />
      )}
    </div>
  );
}
