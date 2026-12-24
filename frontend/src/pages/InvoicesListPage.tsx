import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  Ban,
  BellRing,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Eye,
  FileMinus2,
  FileText,
  Globe,
  History,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, apiFetchWithHeaders, downloadWithAuth, fetchBlobUrl, formatINR } from '../api';
import { NavIntent } from '../components/CommandPalette';
import { CreditNoteModal } from '../components/CreditNoteModal';
import { FollowUpModal } from '../components/FollowUpModal';
import { PaymentModal } from '../components/PaymentModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile, Invoice } from '../types';

interface Props {
  business: BusinessProfile;
  onNavigate: (page: string, intent?: NavIntent) => void;
  onEditInvoice: (inv: Invoice) => void;
  initialStatusFilter?: string;
  initialQuery?: string;
}

const PAGE_SIZE = 25;

const STATUS_STYLE: Record<string, string> = {
  paid: 'bg-emerald-100 text-emerald-800',
  partial: 'bg-blue-100 text-blue-800',
  sent: 'bg-sky-100 text-sky-800',
  draft: 'bg-slate-100 text-slate-700',
  overdue: 'bg-red-100 text-red-800',
  credited: 'bg-rose-100 text-rose-800',
  cancelled: 'bg-slate-200 text-slate-500',
};

export const InvoicesListPage: React.FC<Props> = ({
  business,
  onNavigate,
  onEditInvoice,
  initialStatusFilter,
  initialQuery,
}) => {
  const toast = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'all');
  const [docType, setDocType] = useState('all');
  const [search, setSearch] = useState(initialQuery || '');
  const [appliedSearch, setAppliedSearch] = useState(initialQuery || '');
  const [theme, setTheme] = useState<'classic_corporate' | 'modern_minimal' | 'compact_pos'>('classic_corporate');
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [creditTarget, setCreditTarget] = useState<Invoice | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<Invoice | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Invoice | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; inv: Invoice } | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (openMenuId === null) return;
    const closeOnClick = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const closeOnEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', closeOnClick);
    document.addEventListener('keydown', closeOnEsc);
    return () => {
      document.removeEventListener('mousedown', closeOnClick);
      document.removeEventListener('keydown', closeOnEsc);
    };
  }, [openMenuId]);

  const load = (targetPage = page, qText = appliedSearch, sf = statusFilter, dt = docType) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (sf !== 'all') params.set('status_filter', sf);
    if (dt !== 'all') params.set('doc_type', dt);
    if (qText.trim()) params.set('q', qText.trim());
    params.set('page', String(targetPage));
    params.set('page_size', String(PAGE_SIZE));

    apiFetchWithHeaders<Invoice[]>(`/api/businesses/${business.id}/invoices?${params.toString()}`)
      .then(({ data, headers }) => {
        setInvoices(data);
        setTotalCount(Number(headers.get('X-Total-Count') || data.length));
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setPage(1);
    load(1, appliedSearch, statusFilter, docType);
  }, [business.id, statusFilter, docType, appliedSearch]);

  const handleConvert = async (inv: Invoice) => {
    try {
      await apiFetch(`/api/businesses/${business.id}/invoices/${inv.id}/convert`, { method: 'POST' });
      toast.success(`Converted ${inv.invoice_number} to Tax Invoice.`);
      load(page);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const askCancel = (inv: Invoice) => {
    setOpenMenuId(null);
    setConfirmState({
      title: `Cancel ${inv.invoice_number}?`,
      message: 'This marks the invoice cancelled, removes it from revenue/analytics, and restores deducted catalog stock.',
      confirmLabel: 'Cancel Invoice',
      onConfirm: async () => {
        await apiFetch(`/api/businesses/${business.id}/invoices/${inv.id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: 'cancelled' }),
        });
        toast.info(`${inv.invoice_number} cancelled.`);
        load(page);
      },
    });
  };

  const askDelete = (inv: Invoice) => {
    setOpenMenuId(null);
    setConfirmState({
      title: `Delete ${inv.invoice_number}?`,
      message: 'This permanently removes this document and its line items. Any linked Credit Note must be deleted first.',
      confirmLabel: 'Delete Permanently',
      onConfirm: async () => {
        await apiFetch(`/api/businesses/${business.id}/invoices/${inv.id}`, { method: 'DELETE' });
        toast.success(`${inv.invoice_number} deleted.`);
        load(page);
      },
    });
  };

  const handleVoidPayment = (inv: Invoice, paymentId: number, amount: number) => {
    setConfirmState({
      title: 'Void payment entry?',
      message: `Remove this ${formatINR(amount, inv.currency)} payment from ${inv.invoice_number}? The invoice balance and status will recalculate automatically.`,
      confirmLabel: 'Void Payment',
      onConfirm: async () => {
        await apiFetch(`/api/businesses/${business.id}/invoices/${inv.id}/payments/${paymentId}`, {
          method: 'DELETE',
        });
        toast.info('Payment voided.');
        setHistoryTarget(null);
        load(page);
      },
    });
  };

  const handleOpenPreview = async (inv: Invoice) => {
    setOpenMenuId(null);
    try {
      const url = await fetchBlobUrl(`/api/businesses/${business.id}/invoices/${inv.id}/pdf?theme=${theme}`);
      setPdfPreview({ url, inv });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const hasFilters = statusFilter !== 'all' || docType !== 'all' || appliedSearch.trim() !== '';
  const clearFilters = () => {
    setStatusFilter('all');
    setDocType('all');
    setSearch('');
    setAppliedSearch('');
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="p-4 md:p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Invoices</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track invoices, quotes, credit notes, payments, and reminders.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="PDF layout style"
            value={theme}
            onChange={(e) => setTheme(e.target.value as any)}
            className="border border-slate-200 bg-white rounded-lg px-3 py-2 text-xs font-medium"
          >
            <option value="classic_corporate">PDF: Classic</option>
            <option value="modern_minimal">PDF: Minimal</option>
            <option value="compact_pos">PDF: POS Receipt</option>
          </select>
          <button
            type="button"
            onClick={() => onNavigate('builder')}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm"
          >
            + New Invoice
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="flex gap-2 flex-1 min-w-[210px]">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && setAppliedSearch(search)}
              placeholder="Search invoice # or client…"
              className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => setAppliedSearch(search)}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
          >
            Search
          </button>
        </div>
        <div className="flex gap-1 text-xs flex-wrap">
          {[
            { id: 'all', label: 'All' },
            { id: 'invoice', label: 'Invoices' },
            { id: 'credit_note', label: 'Credits' },
            { id: 'quote', label: 'Quotes' },
            { id: 'proforma', label: 'Proforma' },
          ].map((dt) => (
            <button
              type="button"
              key={dt.id}
              onClick={() => setDocType(dt.id)}
              className={`px-2.5 py-1.5 rounded-lg font-medium transition ${docType === dt.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {dt.label}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="overdue">Overdue</option>
          <option value="sent">Sent</option>
          <option value="partial">Partial</option>
          <option value="paid">Paid</option>
          <option value="credited">Credited</option>
          <option value="draft">Draft</option>
          <option value="cancelled">Cancelled</option>
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50"
          >
            <RotateCcw className="w-3 h-3" /> Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={8} />
        ) : invoices.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <div className="text-sm font-semibold text-slate-700">No matching documents</div>
            <p className="text-xs text-slate-400">
              {hasFilters ? 'Try clearing your search or status filter.' : 'Create your first invoice to see it here.'}
            </p>
          </div>
        ) : (
          <>
            <div className="iq-table-wrap" ref={menuWrapRef}>
              <table className="w-full text-[11px] text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 pl-4 pr-2">Number</th>
                    <th className="py-2.5 px-2">Client</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Issued / Due</th>
                    <th className="py-2.5 px-2">Status</th>
                    <th className="py-2.5 px-2 text-right">Total</th>
                    <th className="py-2.5 px-2 text-right whitespace-nowrap">Balance</th>
                    <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {invoices.map((inv) => {
                    const credited = inv.credited_amount || 0;
                    const balance = Math.max(0, inv.grand_total - inv.amount_paid - credited);
                    const isCN = inv.doc_type === 'credit_note';
                    const isExport = inv.supply_type === 'export_lut' || inv.supply_type === 'export_igst';
                    const isEditable = inv.doc_type !== 'credit_note' && inv.status !== 'cancelled' && inv.amount_paid <= 0.01 && credited <= 0.01;
                    const canPay = inv.doc_type === 'invoice' && inv.status !== 'cancelled' && inv.status !== 'draft' && balance > 0.01;
                    const canConvert = (inv.doc_type === 'quote' || inv.doc_type === 'proforma') && inv.status !== 'cancelled';
                    const menuOpen = openMenuId === inv.id;

                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 pl-4 pr-2 whitespace-nowrap">
                          <div className={`font-mono font-bold text-xs ${isCN ? 'text-rose-700' : 'text-slate-900'}`}>
                            {inv.invoice_number}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
                            <span className="capitalize text-slate-500">{inv.doc_type.replace('_', ' ')}</span>
                            {isExport && (
                              <span className="inline-flex items-center gap-0.5 text-teal-700 font-semibold">
                                <Globe className="w-2.5 h-2.5" /> {inv.supply_type === 'export_lut' ? 'LUT 0%' : 'Export'}
                              </span>
                            )}
                            {isCN && inv.parent_invoice_number && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDocType('all');
                                  setStatusFilter('all');
                                  setSearch(inv.parent_invoice_number!);
                                  setAppliedSearch(inv.parent_invoice_number!);
                                }}
                                className="text-rose-600 hover:underline font-medium"
                              >
                                Ref: {inv.parent_invoice_number}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 max-w-[155px]">
                          <div className="font-semibold text-slate-800 truncate">{inv.client_company || inv.client_name}</div>
                          {inv.client_company && inv.client_name && (
                            <div className="text-[10px] text-slate-400 truncate">{inv.client_name}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap">
                          <div>{inv.issue_date}</div>
                          {!isCN && <div className="text-[10px] text-slate-400">Due {inv.due_date}</div>}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${STATUS_STYLE[inv.status] || 'bg-slate-100'}`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className={`py-2.5 px-2 text-right font-bold whitespace-nowrap ${isCN ? 'text-rose-700' : 'text-slate-900'}`}>
                          {isCN ? '-' : ''}
                          {formatINR(inv.grand_total, inv.currency)}
                        </td>
                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                          {isCN ? (
                            <span className="text-[11px] text-slate-400">—</span>
                          ) : (
                            <>
                              <div className={balance > 0.01 ? 'font-semibold text-slate-800' : 'text-emerald-700 font-semibold'}>
                                {balance > 0.01 ? formatINR(balance, inv.currency) : 'Settled'}
                              </div>
                              {credited > 0 && (
                                <div className="text-[10px] text-rose-600">CN -{formatINR(credited, inv.currency)}</div>
                              )}
                            </>
                          )}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 whitespace-nowrap">
                          <div className="flex justify-end items-center gap-1 relative">
                            {canConvert && (
                              <button
                                type="button"
                                onClick={() => handleConvert(inv)}
                                className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold flex items-center gap-1"
                              >
                                <ArrowRightCircle className="w-3.5 h-3.5" /> Convert
                              </button>
                            )}
                            {canPay && (
                              <button
                                type="button"
                                onClick={() => setPayTarget(inv)}
                                className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold flex items-center gap-1"
                              >
                                <CreditCard className="w-3.5 h-3.5" /> Pay
                              </button>
                            )}
                            {canPay && inv.status === 'overdue' && (
                              <button
                                type="button"
                                onClick={() => setFollowUpTarget(inv)}
                                className="p-1.5 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100"
                                title="Send WhatsApp or Email reminder"
                                aria-label={`Send reminder for ${inv.invoice_number}`}
                              >
                                <BellRing className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenPreview(inv)}
                              className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                              title="Preview PDF"
                              aria-label={`Preview ${inv.invoice_number}`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() => setOpenMenuId(menuOpen ? null : inv.id)}
                                aria-expanded={menuOpen}
                                aria-label={`More actions for ${inv.invoice_number}`}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                              >
                                <MoreHorizontal className="w-3.5 h-3.5" />
                              </button>
                              {menuOpen && (
                                <div className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-30 text-left text-xs">
                                  {canPay && inv.status !== 'overdue' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setFollowUpTarget(inv);
                                      }}
                                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-amber-50 text-amber-900"
                                    >
                                      <BellRing className="w-3.5 h-3.5" /> Send Reminder
                                    </button>
                                  )}
                                  {inv.payments?.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setHistoryTarget(inv);
                                      }}
                                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-50 text-slate-700"
                                    >
                                      <History className="w-3.5 h-3.5 text-emerald-600" /> Payment History ({inv.payments.length})
                                    </button>
                                  )}
                                  {isEditable && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        onEditInvoice(inv);
                                      }}
                                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-50 text-slate-700"
                                    >
                                      <Pencil className="w-3.5 h-3.5" /> Edit Document
                                    </button>
                                  )}
                                  {inv.doc_type === 'invoice' && inv.status !== 'cancelled' && inv.status !== 'draft' && inv.grand_total - credited > 0.01 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setCreditTarget(inv);
                                      }}
                                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-rose-50 text-rose-700"
                                    >
                                      <FileMinus2 className="w-3.5 h-3.5" /> Issue Credit Note
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      downloadWithAuth(
                                        `/api/businesses/${business.id}/invoices/${inv.id}/pdf?theme=${theme}`,
                                        `${inv.invoice_number}.pdf`
                                      ).catch((e) => toast.error(e.message));
                                    }}
                                    className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-50 text-slate-700"
                                  >
                                    <Download className="w-3.5 h-3.5" /> Download PDF
                                  </button>
                                  <div className="my-1 border-t border-slate-100" />
                                  {inv.doc_type === 'invoice' && inv.status !== 'cancelled' && inv.status !== 'paid' && (
                                    <button
                                      type="button"
                                      onClick={() => askCancel(inv)}
                                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-amber-50 text-amber-800"
                                    >
                                      <Ban className="w-3.5 h-3.5" /> Cancel Invoice
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => askDelete(inv)}
                                    className="w-full px-3 py-2 flex items-center gap-2 hover:bg-rose-50 text-rose-700 font-medium"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, totalCount)} of <b>{totalCount}</b> document(s)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    const next = Math.max(1, page - 1);
                    setPage(next);
                    load(next);
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-semibold px-2 tabular-nums">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => {
                    const next = Math.min(totalPages, page + 1);
                    setPage(next);
                    load(next);
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
                  aria-label="Next page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {payTarget && (
        <PaymentModal
          businessId={business.id}
          invoice={payTarget}
          onClose={() => setPayTarget(null)}
          onRecorded={() => {
            setPayTarget(null);
            toast.success('Payment recorded.');
            load(page);
          }}
        />
      )}

      {creditTarget && (
        <CreditNoteModal
          businessId={business.id}
          invoice={creditTarget}
          onClose={() => setCreditTarget(null)}
          onCreated={() => {
            setCreditTarget(null);
            toast.success('Credit Note issued.');
            load(page);
          }}
        />
      )}

      {followUpTarget && (
        <FollowUpModal
          businessId={business.id}
          invoice={followUpTarget}
          onClose={() => setFollowUpTarget(null)}
        />
      )}

      <Modal
        open={historyTarget != null}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget ? `Payment History — ${historyTarget.invoice_number}` : ''}
        size="md"
      >
        {historyTarget && (
          <div className="p-5 space-y-2.5 text-xs">
            {historyTarget.payments.map((p) => (
              <div key={p.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex justify-between items-center gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900">{p.payment_method}</div>
                  <div className="text-[11px] text-slate-500">
                    {p.payment_date} {p.reference_number ? `• Ref: ${p.reference_number}` : ''}
                  </div>
                  {p.notes && <div className="text-[11px] text-slate-400 mt-0.5">{p.notes}</div>}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="font-extrabold text-emerald-700 text-sm tabular-nums">
                    {formatINR(p.amount, historyTarget.currency)}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleVoidPayment(historyTarget, p.id, p.amount)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    title="Void this payment"
                    aria-label={`Void payment of ${p.amount}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={pdfPreview != null}
        onClose={() => {
          if (pdfPreview) URL.revokeObjectURL(pdfPreview.url);
          setPdfPreview(null);
        }}
        labelledBy="pdf-preview-title"
        size="xl"
      >
        {pdfPreview && (
          <div className="h-[85dvh] flex flex-col">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 id="pdf-preview-title" className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                PDF Preview — {pdfPreview.inv.invoice_number} ({theme.replace('_', ' ')})
              </h2>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(pdfPreview.url);
                  setPdfPreview(null);
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <iframe src={pdfPreview.url} className="flex-1 w-full" title="Invoice PDF Preview" />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmState != null}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        busy={confirmBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          setConfirmBusy(true);
          try {
            await confirmState.onConfirm();
            setConfirmState(null);
          } catch (e: any) {
            toast.error(e.message || 'Action failed.');
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
    </div>
  );
};
