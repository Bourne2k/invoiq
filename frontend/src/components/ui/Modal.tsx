import React, { useEffect, useRef } from 'react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  lightDismiss?: boolean;
  children: React.ReactNode;
}

/**
 * Accessible native <dialog> wrapper following modern web modal standards:
 * - showModal() provides inert background, top layer, Esc close, and focus return.
 * - Pointer-down/up bounds fallback handles click-outside dismissal across browsers.
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  labelledBy,
  size = 'md',
  lightDismiss = true,
  children,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);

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
      aria-labelledby={labelledBy}
      className={`iq-dialog ${sizeClass}`}
      onClose={() => {
        if (ref.current) ref.current.returnValue = '';
        onClose();
      }}
      onPointerDown={(e) => {
        if (!lightDismiss || !ref.current) return;
        pressedOutside.current = isOutside(e, ref.current);
      }}
      onPointerUp={(e) => {
        if (!lightDismiss || !ref.current) return;
        if (pressedOutside.current && isOutside(e, ref.current)) {
          ref.current.close();
        }
        pressedOutside.current = false;
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
        {children}
      </div>
    </dialog>
  );
};
