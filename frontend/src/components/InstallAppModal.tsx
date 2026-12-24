import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Monitor, Share2, Smartphone, ShieldAlert } from 'lucide-react';
import {
  getPwaInstallState,
  subscribePwaInstall,
  triggerNativeInstallPrompt,
} from '../utils/pwaInstall';
import { Modal } from './ui/Modal';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const InstallAppModal: React.FC<Props> = ({ open, onClose }) => {
  const [state, setState] = useState(getPwaInstallState);

  useEffect(() => subscribePwaInstall(() => setState(getPwaInstallState())), []);

  if (!open) return null;

  const handleNative = async () => {
    const res = await triggerNativeInstallPrompt();
    if (res === 'accepted') onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Install InvoIQ App" size="sm">
      <div className="p-5 space-y-4 text-sm text-slate-700">
        {state.isInstalled ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-emerald-900">Already installed</div>
              <p className="text-xs text-emerald-800 mt-1">
                You&apos;re using InvoIQ in standalone app mode.
              </p>
            </div>
          </div>
        ) : state.canPromptNative ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 leading-relaxed">
              Install InvoIQ on your device for instant 1-click launch from your desktop or home screen, full-screen workspace, and faster offline shell loading.
            </p>
            <button
              type="button"
              onClick={handleNative}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
            >
              <Download className="w-4 h-4" /> Install InvoIQ Now
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {state.isInsecureHttp && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Browser install requires <b>HTTPS</b> (or <b>localhost</b>). Open InvoIQ on your live HTTPS link to install.
                </span>
              </div>
            )}

            {state.platform === 'ios' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Smartphone className="w-4 h-4 text-blue-600" /> iPhone / iPad (Safari)
                </div>
                <ol className="text-xs text-slate-600 space-y-2 list-decimal list-inside bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  <li>
                    Tap the <span className="inline-flex items-center gap-0.5 font-semibold text-slate-800"><Share2 className="w-3.5 h-3.5" /> Share</span> button in Safari&apos;s toolbar.
                  </li>
                  <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
                  <li>Tap <b>Add</b> in the top-right corner.</li>
                </ol>
              </div>
            )}

            {state.platform === 'macos-safari' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Monitor className="w-4 h-4 text-blue-600" /> Mac (Safari)
                </div>
                <ol className="text-xs text-slate-600 space-y-2 list-decimal list-inside bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  <li>Open <b>File</b> in the top menu bar.</li>
                  <li>Click <b>Add to Dock…</b> and confirm.</li>
                </ol>
              </div>
            )}

            {state.platform === 'firefox' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Monitor className="w-4 h-4 text-blue-600" /> Firefox
                </div>
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3.5 leading-relaxed">
                  Firefox desktop does not include built-in PWA installation. On Android, tap the <b>⋮ menu → Install</b>. On desktop, open InvoIQ in <b>Chrome</b> or <b>Edge</b> to install it as an app window.
                </p>
              </div>
            )}

            {(state.platform === 'chromium' || state.platform === 'android' || state.platform === 'other') && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Monitor className="w-4 h-4 text-blue-600" /> Chrome / Edge / Brave
                </div>
                <ol className="text-xs text-slate-600 space-y-2 list-decimal list-inside bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  <li>Look for the <b>Install InvoIQ</b> icon on the right side of the address bar.</li>
                  <li>Or open the browser menu (<b>⋮</b> / <b>⋯</b>) → <b>Save and share</b> → <b>Install page as app…</b> (Android: <b>Add to Home screen</b>).</li>
                  <li>If you previously dismissed the prompt, wait a moment or reload once in a regular (non-Incognito) tab.</li>
                </ol>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
};
