import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  action?: ToastAction;
}

interface ToastCtx {
  push: (kind: ToastKind, message: string, action?: ToastAction, durationMs?: number) => void;
  success: (message: string, action?: ToastAction) => void;
  error: (message: string) => void;
  info: (message: string, action?: ToastAction, durationMs?: number) => void;
}

const ToastContext = createContext<ToastCtx>({
  push: () => {},
  success: () => {},
  error: () => {},
  info: () => {},
});

let nextToastId = 1;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const layerRef = useRef<HTMLDivElement>(null);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: string, action?: ToastAction, durationMs?: number) => {
      const id = nextToastId++;
      setItems((prev) => [...prev.slice(-3), { id, kind, message, action }]);
      const ttl = durationMs ?? (action ? 8000 : kind === 'error' ? 5500 : 3500);
      if (ttl > 0) setTimeout(() => dismiss(id), ttl);
    },
    [dismiss]
  );

  // Promote toast stack into the browser Top Layer via popover="manual" so it always floats above <dialog> modals
  useEffect(() => {
    const el = layerRef.current as any;
    if (!el || typeof el.showPopover !== 'function') return;
    try {
      if (items.length > 0) {
        // Re-show after any newly opened dialog so the toast stack stays topmost
        if (el.matches(':popover-open')) el.hidePopover();
        el.showPopover();
      } else if (el.matches(':popover-open')) {
        el.hidePopover();
      }
    } catch {
      // Fallback to standard fixed z-index rendering
    }
  }, [items.length]);

  const ctx: ToastCtx = {
    push,
    success: useCallback((m: string, action?: ToastAction) => push('success', m, action), [push]),
    error: useCallback((m: string) => push('error', m), [push]),
    info: useCallback((m: string, action?: ToastAction, d?: number) => push('info', m, action, d), [push]),
  };

  return (
    <ToastContext.Provider value={ctx}>
      {children}
      <div
        ref={layerRef}
        {...({ popover: 'manual' } as any)}
        className="iq-toast-layer fixed bottom-4 right-4 left-auto top-auto m-0 p-0 bg-transparent border-0 overflow-visible flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none z-[120]"
        role="status"
        aria-live="polite"
      >
        {items.map((t) => {
          const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? AlertCircle : Info;
          const cls =
            t.kind === 'success'
              ? 'bg-emerald-950 text-emerald-50 border-emerald-700'
              : t.kind === 'error'
              ? 'bg-rose-950 text-rose-50 border-rose-700'
              : 'bg-slate-900 text-slate-50 border-slate-700';
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-xl text-xs font-medium ${cls}`}
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">
                <span>{t.message}</span>
                {t.action && (
                  <button
                    type="button"
                    onClick={() => {
                      t.action!.onClick();
                      dismiss(t.id);
                    }}
                    className="ml-2 underline underline-offset-2 font-bold text-white hover:opacity-90"
                  >
                    {t.action.label}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="opacity-70 hover:opacity-100 shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  return useContext(ToastContext);
}
