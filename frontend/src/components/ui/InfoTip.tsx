import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface Props {
  text: string;
  label?: string;
}

/** Accessible toggletip explaining financial, tax, or analytics terms in plain English. */
export const InfoTip: React.FC<Props> = ({ text, label = 'More information' }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="relative inline-flex items-center align-middle ml-1">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="text-slate-400 hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-full p-0.5 transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className="absolute z-40 bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 max-w-[80vw] rounded-xl bg-slate-900 text-slate-50 text-[11px] font-normal normal-case tracking-normal leading-relaxed px-3 py-2.5 shadow-xl border border-slate-700 text-left"
        >
          {text}
        </span>
      )}
    </span>
  );
};
