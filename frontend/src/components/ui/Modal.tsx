import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  labelledBy?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  lightDismiss?: boolean;
  hideClose?: boolean;
  children: React.ReactNode;
}

/**
 * Accessible native <dialog> wrapper:
 * - showModal() provides inert background, top layer, Esc close, and focus return.
 * - Optional title/subtitle renders a consistent modal header.
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  labelledBy,
  size = 'md',
  lightDismiss = true,
  hideClose = false,
  children,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const autoTitleId = useId();
  const effectiveLabelId = labelledBy || (title ? autoTitleId : undefined);
  const allowOutsideClose = lightDismiss && !hideClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const sizeClass =
    size === 'sm' ? 'iq-dialog-sm' : size === 'md' ? 'iq-dialog-md' : size === 'xl' ? 'iq-dialog-xl' : '';

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={effectiveLabelId}
      className={`iq-dialog ${sizeClass}`}
      onCancel={(e) => {
        if (hideClose) e.preventDefault();
      }}
      onClose={() => {
        if (ref.current) ref.current.returnValue = '';
        if (!hideClose) onClose();
      }}
      onPointerDown={(e) => {
        if (!allowOutsideClose || !ref.current) return;
        pressedOutside.current = isOutside(e, ref.current);
      }}
      onPointerUp={(e) => {
        if (!allowOutsideClose || !ref.current) return;
        if (pressedOutside.current && isOutside(e, ref.current)) {
          ref.current.close();
        }
        pressedOutside.current = false;
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden">
        {title && (
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h2 id={autoTitleId} className="font-bold text-sm sm:text-base text-slate-900 leading-snug">
                {title}
              </h2>
              {subtitle && <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>}
            </div>
            {!hideClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 shrink-0"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
        <div className="overflow-y-auto flex-1 min-h-0">{children}</div>
      </div>
    </dialog>
  );
};
