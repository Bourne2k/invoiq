import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Copy, Mail, MessageCircle } from 'lucide-react';
import { apiFetch, formatINR } from '../api';
import { Invoice } from '../types';
import { Modal } from './ui/Modal';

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
  const [loadError, setLoadError] = useState('');
  const [activeKey, setActiveKey] = useState<string>('due_today');
  const [draftMessage, setDraftMessage] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadError('');
    apiFetch<FollowUpPayload>(`/api/businesses/${businessId}/invoices/${invoice.id}/followup`)
      .then((res) => {
        if (!active) return;
        setData(res);
        setActiveKey(res.recommended_stage);
        const st = res.stages.find((s) => s.key === res.recommended_stage) || res.stages[0];
        if (st) {
          setDraftSubject(st.subject);
          setDraftMessage(st.message);
        }
      })
      .catch((err: any) => {
        if (active) setLoadError(err.message || 'Could not load reminder templates.');
      });
    return () => {
      active = false;
    };
  }, [businessId, invoice.id]);

  const selectStage = (st: FollowUpStage) => {
    setActiveKey(st.key);
    setDraftSubject(st.subject);
    setDraftMessage(st.message);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draftMessage);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = draftMessage;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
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
    <Modal open onClose={onClose} title="Send Payment Reminder" size="md">
      {loadError ? (
        <div className="p-6 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : !data ? (
        <div className="p-8 text-center text-xs text-slate-400">Preparing reminder templates…</div>
      ) : (
        <div className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <b>{invoice.invoice_number}</b> &middot; {invoice.client_company || invoice.client_name}
            </div>
            <div className="tabular-nums">
              Balance: <b>{formatINR(data.balance_due, data.currency)}</b>{' '}
              {data.days_overdue > 0 ? (
                <span className="ml-1 text-red-700 font-bold">({data.days_overdue}d overdue)</span>
              ) : (
                <span className="ml-1 text-emerald-700 font-semibold">(Upcoming)</span>
              )}
            </div>
          </div>

          {(!data.client_phone || !data.client_email) && (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
              {!data.client_phone && !data.client_email
                ? 'No phone or email saved for this client yet — copy the message or select a recipient after opening WhatsApp/Email.'
                : !data.client_phone
                ? 'No phone number saved — WhatsApp will ask you to pick the contact.'
                : 'No email saved — your email app will ask you to enter the address.'}
            </div>
          )}

          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-2">
              Tone &amp; timing (auto-picked from how overdue it is):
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
                    {isRec && <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-400 text-slate-900 font-bold">BEST</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="fu-subj" className="block font-semibold text-slate-700 mb-1">Email Subject</label>
            <input
              id="fu-subj"
              value={draftSubject}
              onChange={(e) => setDraftSubject(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label htmlFor="fu-msg" className="block font-semibold text-slate-700 mb-1">Message (edit freely before sending)</label>
            <textarea
              id="fu-msg"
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
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={liveMailtoUrl}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
              >
                <Mail className="w-3.5 h-3.5" /> Open Email
              </a>
              <a
                href={liveWhatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
              >
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
