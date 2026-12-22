import React, { useEffect, useState } from 'react';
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
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, apiFetchWithHeaders, downloadWithAuth, fetchBlobUrl, formatINR } from '../api';
import { CreditNoteModal } from '../components/CreditNoteModal';
import { FollowUpModal } from '../components/FollowUpModal';
import { PaymentModal } from '../components/PaymentModal';
import { Modal } from '../components/ui/Modal';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { BusinessProfile, Invoice } from '../types';

interface Props {
  business: BusinessProfile;
  onNavigate: (page: string) => void;
  onEditInvoice: (inv: Invoice) => void;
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

export const InvoicesListPage: React.FC<Props> = ({ business, onNavigate, onEditInvoice }) => {
  const toast = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [docType, setDocType] = useState('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [theme, setTheme] = useState<'classic_corporate' | 'modern_minimal' | 'compact_pos'>('classic_corporate');
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [creditTarget, setCreditTarget] = useState<Invoice | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<Invoice | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Invoice | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; inv: Invoice } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = (targetPage = page, qText = appliedSearch) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== 'all') params.set('status_filter', statusFilter);
    if (docType !== 'all') params.set('doc_type', docType);
    if (qText.trim()) params.set('q', qText.trim());
    params.set('page', String(targetPage));
    params.set('page_size', String(PAGE_SIZE));

    apiFetchWithHeaders<Invoice[]>(`/api/businesses/${business.id}/invoices?${params.toString()}`)
      .then(({ data, headers }) => {
        setInvoices(data);
        const total = Number(headers.get('X-Total-Count') || data.length);
        setTotalCount(total);
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setPage(1);
    load(1, appliedSearch);
  }, [business.id, statusFilter, docType, appliedSearch]);

  const handleSearchSubmit = () => {
    setAppliedSearch(search);
  };

  const handleConvert = async (inv: Invoice) => {
    try {
      await apiFetch(`/api/businesses/${business.id}/invoices/${inv.id}/convert`, { method: 'POST' });
      toast.success(`Converted ${inv.invoice_number} to Tax Invoice.`);
      load(page);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleCancel = async (inv: Invoice) => {
    if (!window.confirm(`Mark ${inv.invoice_number} as cancelled?`)) return;
    try {
      await apiFetch(`/api/businesses/${business.id}/invoices/${inv.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'cancelled' }),
      });
      toast.info(`${inv.invoice_number} cancelled.`);
      load(page);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleDelete = async (inv: Invoice) => {
    if (!window.confirm(`Permanently delete ${inv.invoice_number}?`)) return;
    try {
      await apiFetch(`/api/businesses/${business.id}/invoices/${inv.id}`, { method: 'DELETE' });
      toast.success(`${inv.invoice_number} deleted.`);
      load(page);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleOpenPreview = async (inv: Invoice) => {
    try {
      const url = await fetchBlobUrl(`/api/businesses/${business.id}/invoices/${inv.id}/pdf?theme=${theme}`);
      setPdfPreview({ url, inv });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="p-4 md:p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Invoices, Quotes, Credit Notes &amp; Follow-Ups</h1>
          <p className="text-xs text-slate-500">
            Full lifecycle tracking: Edit drafts, convert quotes, issue credit notes, inspect payment history, and send WhatsApp/Email reminders.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="PDF theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value as any)}
            className="border border-slate-200 bg-white rounded-lg px-3 py-2 text-xs font-medium"
          >
            <option value="classic_corporate">PDF: Classic Corporate</option>
            <option value="modern_minimal">PDF: Modern Minimal</option>
            <option value="compact_pos">PDF: Compact POS/Thermal</option>
          </select>
          <button
            type="button"
            onClick={() => onNavigate('builder')}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            + Create Document
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearchSubmit()}
              placeholder="Search invoice # or client..."
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <button
            type="button"
            onClick={handleSearchSubmit}
            className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
          >
            Search
          </button>
        </div>
        <div className="flex gap-1.5 text-xs flex-wrap">
          {[
            { id: 'all', label: 'All' },
            { id: 'invoice', label: 'Invoices' },
            { id: 'credit_note', label: 'Credit Notes' },
            { id: 'quote', label: 'Quotes' },
            { id: 'proforma', label: 'Proforma' },
          ].map((dt) => (
            <button
              type="button"
              key={dt.id}
              onClick={() => setDocType(dt.id)}
              className={`px-3 py-1.5 rounded-lg font-medium ${docType === dt.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {dt.label}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="paid">Paid</option>
          <option value="partial">Partial</option>
          <option value="sent">Sent</option>
          <option value="overdue">Overdue</option>
          <option value="credited">Credited</option>
          <option value="draft">Draft</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={8} />
        ) : invoices.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No matching documents found.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Number</th>
                    <th className="py-3 px-4">Type / Supply</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Issue / Due</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Settled</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {invoices.map((inv) => {
                    const credited = inv.credited_amount || 0;
                    const balance = Math.max(0, inv.grand_total - inv.amount_paid - credited);
                    const isCN = inv.doc_type === 'credit_note';
                    const isExport = inv.supply_type === 'export_lut' || inv.supply_type === 'export_igst';
                    const isEditable = inv.doc_type !== 'credit_note' && inv.status !== 'cancelled' && inv.amount_paid <= 0.01;
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className={`font-mono font-bold ${isCN ? 'text-rose-700' : 'text-slate-900'}`}>
                            {inv.invoice_number}
                          </div>
                          {isCN && inv.parent_invoice_number && (
                            <div className="text-[10px] text-rose-500">Ref: {inv.parent_invoice_number}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="capitalize font-medium text-slate-700">{inv.doc_type.replace('_', ' ')}</div>
                          {isExport && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-teal-700 font-semibold">
                              <Globe className="w-3 h-3" /> {inv.supply_type === 'export_lut' ? 'Export LUT 0%' : 'Export IGST'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-800">{inv.client_company || inv.client_name}</div>
                          <div className="text-[10px] text-slate-400">{inv.client_name}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                          <div>{inv.issue_date}</div>
                          {!isCN && <div className="text-[10px] text-slate-400">Due {inv.due_date}</div>}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${STATUS_STYLE[inv.status] || 'bg-slate-100'}`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className={`py-3 px-4 text-right font-bold ${isCN ? 'text-rose-700' : 'text-slate-900'}`}>
                          {isCN ? '-' : ''}
                          {formatINR(inv.grand_total, inv.currency)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="text-emerald-700 font-medium">{formatINR(inv.amount_paid, inv.currency)}</div>
                          {credited > 0 && (
                            <div className="text-[10px] text-rose-600 whitespace-nowrap">CN: -{formatINR(credited, inv.currency)}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex justify-end items-center gap-1 flex-nowrap">
                            {(inv.doc_type === 'quote' || inv.doc_type === 'proforma') && inv.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => handleConvert(inv)}
                                className="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold flex items-center gap-1"
                                title="Convert Quote to Tax Invoice"
                              >
                                <ArrowRightCircle className="w-3.5 h-3.5" /> Convert
                              </button>
                            )}
                            {inv.doc_type === 'invoice' && inv.status !== 'cancelled' && inv.status !== 'draft' && balance > 0.01 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPayTarget(inv)}
                                  className="px-1.5 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold flex items-center gap-0.5 whitespace-nowrap"
                                  title="Record Payment"
                                >
                                  <CreditCard className="w-3.5 h-3.5" /> Pay
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setFollowUpTarget(inv)}
                                  className="px-1.5 py-1 rounded bg-amber-50 text-amber-800 hover:bg-amber-100 font-semibold flex items-center gap-0.5 whitespace-nowrap"
                                  title="Send WhatsApp / Email Follow-Up"
                                >
                                  <BellRing className="w-3.5 h-3.5" /> Remind
                                </button>
                              </>
                            )}
                            {inv.payments?.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setHistoryTarget(inv)}
                                className="p-1.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                title="Payment History"
                                aria-label="Payment history"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isEditable && (
                              <button
                                type="button"
                                onClick={() => onEditInvoice(inv)}
                                className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                                title="Edit document"
                                aria-label={`Edit ${inv.invoice_number}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {inv.doc_type === 'invoice' && inv.status !== 'cancelled' && inv.grand_total - credited > 0.01 && (
                              <button
                                type="button"
                                onClick={() => setCreditTarget(inv)}
                                className="p-1.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                                title="Issue Credit Note"
                                aria-label={`Issue credit note for ${inv.invoice_number}`}
                              >
                                <FileMinus2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenPreview(inv)}
                              className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                              title="Preview PDF"
                              aria-label={`Preview ${inv.invoice_number}`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadWithAuth(
                                  `/api/businesses/${business.id}/invoices/${inv.id}/pdf?theme=${theme}`,
                                  `${inv.invoice_number}.pdf`
                                ).catch((e) => toast.error(e.message))
                              }
                              className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                              title="Download PDF"
                              aria-label={`Download ${inv.invoice_number}`}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            {inv.doc_type === 'invoice' && inv.status !== 'cancelled' && inv.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() => handleCancel(inv)}
                                className="p-1.5 rounded bg-slate-100 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                                title="Cancel invoice"
                                aria-label={`Cancel ${inv.invoice_number}`}
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDelete(inv)}
                              className="p-1.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                              title="Delete document"
                              aria-label={`Delete ${inv.invoice_number}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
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
        labelledBy="pay-hist-title"
        size="md"
      >
        {historyTarget && (
          <>
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 id="pay-hist-title" className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-600" /> Payment History — {historyTarget.invoice_number}
              </h2>
              <button type="button" onClick={() => setHistoryTarget(null)} className="p-1 rounded-lg hover:bg-slate-200" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-2.5 text-xs">
              {historyTarget.payments.map((p) => (
                <div key={p.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex justify-between items-center gap-3">
                  <div>
                    <div className="font-bold text-slate-900">{p.payment_method}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.payment_date} {p.reference_number ? `• Ref: ${p.reference_number}` : ''}
                    </div>
                    {p.notes && <div className="text-[11px] text-slate-400 mt-0.5">{p.notes}</div>}
                  </div>
                  <div className="font-extrabold text-emerald-700 text-sm tabular-nums">
                    {formatINR(p.amount, historyTarget.currency)}
                  </div>
                </div>
              ))}
            </div>
          </>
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
          <div className="h-[85vh] flex flex-col">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 id="pdf-preview-title" className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                PDF Preview — {pdfPreview.inv.invoice_number} ({theme})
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
    </div>
  );
};
