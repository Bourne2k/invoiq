import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BrainCircuit,
  Building2,
  FilePlus2,
  FileText,
  Package,
  Repeat,
  Search,
  Users,
} from 'lucide-react';
import { apiFetch, formatWholeCurrency } from '../api';
import { BusinessProfile, Client, Invoice } from '../types';
import { Modal } from './ui/Modal';

export interface NavIntent {
  status?: string;
  q?: string;
  tab?: string;
  lowStockOnly?: boolean;
  clientId?: number;
  docType?: 'invoice' | 'quote' | 'proforma';
}

interface Props {
  open: boolean;
  onClose: () => void;
  business: BusinessProfile | null;
  businesses: BusinessProfile[];
  onNavigate: (page: string, intent?: NavIntent) => void;
  onSelectBusiness: (b: BusinessProfile) => void;
}

const STATIC_ACTIONS = [
  { id: 'act-new-inv', label: 'Create New Invoice', sub: 'Open Invoice Builder', icon: FilePlus2, page: 'builder' },
  { id: 'act-new-quote', label: 'Create New Quote', sub: 'Draft an estimate or proforma', icon: FilePlus2, page: 'builder', intent: { docType: 'quote' as const } },
  { id: 'nav-dashboard', label: 'Overview', sub: 'Revenue, collections & forecast', icon: BarChart3, page: 'dashboard' },
  { id: 'nav-analytics', label: 'Insights & Growth', sub: 'Health score, 13-week cash, RFM & margins', icon: BrainCircuit, page: 'analytics', intent: { tab: 'growth' } },
  { id: 'nav-gstr1', label: 'GST Reports (GSTR-1)', sub: 'HSN Table 12, B2B, Exports & Credit Notes', icon: FileText, page: 'analytics', intent: { tab: 'gstr1' } },
  { id: 'nav-overdue', label: 'View Overdue Invoices', sub: 'Filter unpaid past-due bills for follow-up', icon: FileText, page: 'invoices', intent: { status: 'overdue' } },
  { id: 'nav-invoices', label: 'Invoices & Credit Notes', sub: 'Manage all billing documents', icon: FileText, page: 'invoices' },
  { id: 'nav-clients', label: 'Clients', sub: 'Customer directory & balances', icon: Users, page: 'clients' },
  { id: 'nav-catalog', label: 'Catalog & Stock', sub: 'Products, services, costs & reorder alerts', icon: Package, page: 'catalog' },
  { id: 'nav-recurring', label: 'Recurring & Activity', sub: 'Auto-billing schedules & activity log', icon: Repeat, page: 'recurring' },
];

export const CommandPalette: React.FC<Props> = ({
  open,
  onClose,
  business,
  businesses,
  onNavigate,
  onSelectBusiness,
}) => {
  const [query, setQuery] = useState('');
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  useEffect(() => {
    if (!open || !business) return;
    setQuery('');
    let active = true;
    const trimmed = query.trim();
    const timer = setTimeout(() => {
      Promise.all([
        apiFetch<Client[]>(`/api/businesses/${business.id}/clients${trimmed ? `?q=${encodeURIComponent(trimmed)}` : ''}`).catch(() => []),
        apiFetch<Invoice[]>(`/api/businesses/${business.id}/invoices?page=1&page_size=6${trimmed ? `&q=${encodeURIComponent(trimmed)}` : ''}`).catch(() => []),
      ]).then(([cl, inv]) => {
        if (active) {
          setClients(cl.slice(0, 5));
          setInvoices(inv.slice(0, 5));
        }
      });
    }, trimmed ? 180 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, business?.id, query]);

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return STATIC_ACTIONS;
    return STATIC_ACTIONS.filter(
      (a) => a.label.toLowerCase().includes(q) || a.sub.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredBusinesses = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return businesses.filter((b) => b.id !== business?.id);
    return businesses.filter((b) => b.name.toLowerCase().includes(q) && b.id !== business?.id);
  }, [businesses, business?.id, query]);

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose} title="Quick Jump & Search" size="md">
      <div className="flex flex-col max-h-[72vh]">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2.5 bg-slate-50">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, invoice #, client, or workspace…"
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="text-[10px] font-semibold text-slate-500 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
            Esc
          </kbd>
        </div>

        <div className="overflow-y-auto p-2 space-y-3 text-xs">
          {filteredActions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Actions &amp; Pages
              </div>
              {filteredActions.map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    type="button"
                    key={a.id}
                    onClick={() => {
                      onNavigate(a.page, a.intent);
                      onClose();
                    }}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg hover:bg-blue-50 text-left transition"
                  >
                    <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{a.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">{a.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {invoices.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Recent Invoices
              </div>
              {invoices.map((inv) => (
                <button
                  type="button"
                  key={inv.id}
                  onClick={() => {
                    onNavigate('invoices', { q: inv.invoice_number });
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{inv.invoice_number}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {inv.client_company || inv.client_name} &middot; {inv.status}
                    </div>
                  </div>
                  <span className="font-bold text-slate-700 tabular-nums shrink-0">
                    {formatWholeCurrency(inv.grand_total, inv.currency)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {clients.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Clients
              </div>
              {clients.map((cl) => (
                <button
                  type="button"
                  key={cl.id}
                  onClick={() => {
                    onNavigate('clients', { q: cl.company_name || cl.name });
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{cl.company_name || cl.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{cl.email || cl.phone || cl.country}</div>
                  </div>
                  <span className="text-[11px] text-blue-600 font-semibold shrink-0">Open →</span>
                </button>
              ))}
            </div>
          )}

          {filteredBusinesses.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Switch Workspace
              </div>
              {filteredBusinesses.map((b) => (
                <button
                  type="button"
                  key={b.id}
                  onClick={() => {
                    onSelectBusiness(b);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left transition"
                >
                  <Building2 className="w-4 h-4 text-slate-500" />
                  <span className="font-semibold text-slate-800">{b.name}</span>
                </button>
              ))}
            </div>
          )}

          {filteredActions.length === 0 && invoices.length === 0 && clients.length === 0 && filteredBusinesses.length === 0 && (
            <div className="py-8 text-center text-slate-400">No matches for &ldquo;{query}&rdquo;.</div>
          )}
        </div>
      </div>
    </Modal>
  );
};
