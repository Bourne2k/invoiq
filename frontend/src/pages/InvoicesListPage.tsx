import React, { useEffect, useState } from 'react';
import {
  ArrowRightCircle,
  BellRing,
  CreditCard,
  Download,
  Eye,
  FileMinus2,
  FileText,
  Globe,
  Search,
  X,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, fetchBlobUrl, formatINR } from '../api';
import { CreditNoteModal } from '../components/CreditNoteModal';
import { FollowUpModal } from '../components/FollowUpModal';
import { PaymentModal } from '../components/PaymentModal';
import { BusinessProfile, Invoice } from '../types';

interface Props {
  business: BusinessProfile;
  onNavigate: (page: string) => void;
}

const STATUS_STYLE: Record<string, string> = {
  paid: 'bg-emerald-100 text-emerald-800',
  partial: 'bg-blue-100 text-blue-800',
  sent: 'bg-sky-100 text-sky-800',
  draft: 'bg-slate-100 text-slate-700',
  overdue: 'bg-red-100 text-red-800',
  credited: 'bg-rose-100 text-rose-800',
  cancelled: 'bg-slate-200 text-slate-500',
};

export const InvoicesListPage: React.FC<Props> = ({ business, onNavigate }) => {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [docType, setDocType] = useState('all');
  const [search, setSearch] = useState('');
  const [theme, setTheme] = useState<'classic_corporate' | 'modern_minimal' | 'compact_pos'>('classic_corporate');
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [creditTarget, setCreditTarget] = useState<Invoice | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<Invoice | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; inv: Invoice } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== 'all') params.set('status_filter', statusFilter);
    if (docType !== 'all') params.set('doc_type', docType);
    if (search.trim()) params.set('q', search.trim());
    apiFetch<Invoice[]>(`/api/businesses/${business.id}/invoices?${params.toString()}`)
      .then(setInvoices)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [business.id, statusFilter, docType]);

  const handleConvert = async (inv: Invoice) => {
    await apiFetch(`/api/businesses/${business.id}/invoices/${inv.id}/convert`, { method: 'POST' });
    load();
  };

  const handleOpenPreview = async (inv: Invoice) => {
    const url = await fetchBlobUrl(`/api/businesses/${business.id}/invoices/${inv.id}/pdf?theme=${theme}`);
    setPdfPreview({ url, inv });
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Invoices, Quotes, Credit Notes &amp; Follow-Ups</h1>
          <p className="text-xs text-slate-500">
            Full lifecycle tracking: 1-click Quote conversion, Credit Notes, escalating WhatsApp/Email reminders, and multi-currency PDFs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={theme}
            onChange={(e) => setTheme(e.target.value as any)}
            className="border border-slate-200 bg-white rounded-lg px-3 py-2 text-xs font-medium"
          >
            <option value="classic_corporate">PDF Theme: Classic Corporate</option>
            <option value="modern_minimal">PDF Theme: Modern Minimal</option>
            <option value="compact_pos">PDF Theme: Compact POS/Thermal</option>
          </select>
          <button
            onClick={() => onNavigate('builder')}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            + Create Document
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search invoice # or client..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
          />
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
              key={dt.id}
              onClick={() => setDocType(dt.id)}
              className={`px-3 py-1.5 rounded-lg font-medium ${docType === dt.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {dt.label}
            </button>
          ))}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="paid">Paid</option>
          <option value="partial">Partial</option>
          <option value="sent">Sent</option>
          <option value="overdue">Overdue</option>
          <option value="credited">Credited</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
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
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">Loading documents...</td></tr>
              ) : (
                invoices.slice(0, 80).map((inv) => {
                  const credited = inv.credited_amount || 0;
                  const balance = Math.max(0, inv.grand_total - inv.amount_paid - credited);
                  const isCN = inv.doc_type === 'credit_note';
                  const isExport = inv.supply_type === 'export_lut' || inv.supply_type === 'export_igst';
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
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
                      <td className="py-3 px-4 text-slate-600">
                        <div>{inv.issue_date}</div>
                        {!isCN && <div className="text-[10px] text-slate-400">Due {inv.due_date}</div>}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${STATUS_STYLE[inv.status] || 'bg-slate-100'}`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className={`py-3 px-4 text-right font-bold ${isCN ? 'text-rose-700' : 'text-slate-900'}`}>
                        {isCN ? '-' : ''}{formatINR(inv.grand_total, inv.currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="text-emerald-700 font-medium">{formatINR(inv.amount_paid, inv.currency)}</div>
                        {credited > 0 && (
                          <div className="text-[10px] text-rose-600">CN: -{formatINR(credited, inv.currency)}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex justify-end gap-1">
                          {(inv.doc_type === 'quote' || inv.doc_type === 'proforma') && (
                            <button
                              onClick={() => handleConvert(inv)}
                              className="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold flex items-center gap-1"
                              title="Convert Quote to Tax Invoice"
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5" /> Convert
                            </button>
                          )}
                          {inv.doc_type === 'invoice' && balance > 0.01 && (
                            <>
                              <button
                                onClick={() => setPayTarget(inv)}
                                className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold flex items-center gap-1"
                                title="Record Payment"
                              >
                                <CreditCard className="w-3.5 h-3.5" /> Pay
                              </button>
                              <button
                                onClick={() => setFollowUpTarget(inv)}
                                className="px-2 py-1 rounded bg-amber-50 text-amber-800 hover:bg-amber-100 font-semibold flex items-center gap-1"
                                title="Send WhatsApp / Email Follow-Up"
                              >
                                <BellRing className="w-3.5 h-3.5" /> Remind
                              </button>
                            </>
                          )}
                          {inv.doc_type === 'invoice' && inv.grand_total - credited > 0.01 && (
                            <button
                              onClick={() => setCreditTarget(inv)}
                              className="p-1.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                              title="Issue Credit Note"
                            >
                              <FileMinus2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => handleOpenPreview(inv)}
                            className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                            title="Preview PDF"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              downloadWithAuth(
                                `/api/businesses/${business.id}/invoices/${inv.id}/pdf?theme=${theme}`,
                                `${inv.invoice_number}.pdf`
                              )
                            }
                            className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                            title="Download PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {payTarget && (
        <PaymentModal
          businessId={business.id}
          invoice={payTarget}
          onClose={() => setPayTarget(null)}
          onRecorded={() => {
            setPayTarget(null);
            load();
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
            load();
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

      {pdfPreview && (
        <div className="fixed inset-0 bg-slate-900/70 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                PDF Preview — {pdfPreview.inv.invoice_number} ({theme})
              </div>
              <button
                onClick={() => {
                  URL.revokeObjectURL(pdfPreview.url);
                  setPdfPreview(null);
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <iframe src={pdfPreview.url} className="flex-1 w-full" title="Invoice PDF Preview" />
          </div>
        </div>
      )}
    </div>
  );
};
