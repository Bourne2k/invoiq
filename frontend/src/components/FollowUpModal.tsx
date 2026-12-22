import React, { useEffect, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, Send, X } from 'lucide-react';
import { apiFetch, formatINR } from '../api';
import { Invoice } from '../types';

interface FollowUpStage {
  key: string;
  label: string;
  tone: string;
  subject: string;
  message: string;
  whatsapp_url: string;
  mailto_url: string;
}

interface FollowUpPayload {
  invoice_id: number;
  invoice_number: string;
  client_name: string;
  client_phone: string;
  client_email: string;
  balance_due: number;
  currency: string;
  days_overdue: number;
  recommended_stage: string;
  stages: FollowUpStage[];
}

interface Props {
  businessId: number;
  invoice: Invoice;
  onClose: () => void;
}

export const FollowUpModal: React.FC<Props> = ({ businessId, invoice, onClose }) => {
  const [data, setData] = useState<FollowUpPayload | null>(null);
  const [activeKey, setActiveKey] = useState<string>('due_today');
  const [draftMessage, setDraftMessage] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiFetch<FollowUpPayload>(`/api/businesses/${businessId}/invoices/${invoice.id}/followup`).then((res) => {
      setData(res);
      setActiveKey(res.recommended_stage);
      const st = res.stages.find((s) => s.key === res.recommended_stage) || res.stages[0];
      if (st) {
        setDraftSubject(st.subject);
        setDraftMessage(st.message);
      }
    });
  }, [businessId, invoice.id]);

  const selectStage = (st: FollowUpStage) => {
    setActiveKey(st.key);
    setDraftSubject(st.subject);
    setDraftMessage(st.message);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(draftMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const cleanPhone = (data?.client_phone || '').replace(/[^0-9]/g, '');
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const liveWhatsappUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(draftMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(draftMessage)}`;
  const liveMailtoUrl = `mailto:${encodeURIComponent(data?.client_email || '')}?subject=${encodeURIComponent(draftSubject)}&body=${encodeURIComponent(draftMessage)}`;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-amber-50 rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <Send className="w-5 h-5 text-amber-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">1-Click Overdue Follow-Up Playbook</h2>
              <p className="text-[11px] text-slate-600">
                {invoice.invoice_number} &middot; {invoice.client_company || invoice.client_name}
                {data && (
                  <>
                    {' '}&middot; Balance: <b>{formatINR(data.balance_due, data.currency)}</b>
                    {data.days_overdue > 0 ? (
                      <span className="ml-1.5 text-red-700 font-bold">({data.days_overdue}d overdue)</span>
                    ) : (
                      <span className="ml-1.5 text-emerald-700 font-semibold">(Upcoming)</span>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-amber-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!data ? (
          <div className="p-8 text-center text-xs text-slate-400">Preparing escalating follow-up templates...</div>
        ) : (
          <div className="p-6 space-y-4 text-xs">
            {/* Stage selector */}
            <div>
              <div className="text-[11px] font-semibold text-slate-500 mb-2">
                Escalation Stage (auto-selected based on overdue age):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {data.stages.map((st) => {
                  const isRec = st.key === data.recommended_stage;
                  const active = st.key === activeKey;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => selectStage(st)}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition border ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {st.label}
                      {isRec && <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-400 text-slate-900 font-bold">AUTO</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Email Subject</label>
              <input
                value={draftSubject}
                onChange={(e) => setDraftSubject(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 font-medium"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Message Body (Editable)</label>
              <textarea
                rows={7}
                value={draftMessage}
                onChange={(e) => setDraftMessage(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 leading-relaxed font-sans"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied!' : 'Copy Message'}
              </button>
              <div className="flex items-center gap-2">
                <a
                  href={liveMailtoUrl}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
                >
                  <Mail className="w-3.5 h-3.5" /> Open in Email
                </a>
                <a
                  href={liveWhatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Send via WhatsApp
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
