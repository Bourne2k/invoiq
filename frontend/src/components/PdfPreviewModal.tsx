import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Invoice } from '../types';
import { Modal } from './ui/Modal';

interface Props {
  preview: { blob: Blob; url: string; inv: Invoice; theme: string } | null;
  onClose: () => void;
  onError?: (msg: string) => void;
}

/**
 * Universal PDF Preview Modal powered by lazy-loaded pdfjs-dist canvas rendering.
 * Avoids Android Chrome's blocked blob-PDF <iframe> screen and iOS Safari single-page
 * truncation while keeping invoice bytes 100% local in the browser.
 */
export const PdfPreviewModal: React.FC<Props> = ({ preview, onClose, onError }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pageCount, setPageCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const canShareFiles = (() => {
    if (!preview || typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) return false;
    try {
      const f = new File([preview.blob], `${preview.inv.invoice_number}.pdf`, { type: 'application/pdf' });
      return navigator.canShare({ files: [f] });
    } catch {
      return false;
    }
  })();

  useEffect(() => {
    setZoom(1);
    setPageCount(0);
    setRenderError(null);
  }, [preview?.url]);

  useEffect(() => {
    if (!preview) return;
    let cancelled = false;
    let pdfDoc: any = null;

    const renderPdf = async () => {
      setRendering(true);
      setRenderError(null);
      try {
        const [pdfjsLib, workerMod] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

        const data = new Uint8Array(await preview.blob.arrayBuffer());
        const task = pdfjsLib.getDocument({ data });
        pdfDoc = await task.promise;
        if (cancelled) {
          pdfDoc.destroy?.();
          return;
        }

        const total = pdfDoc.numPages || 1;
        setPageCount(total);

        const host = containerRef.current;
        const scroller = host?.parentElement;
        if (!host || !scroller) return;
        host.innerHTML = '';

        // Measure the visible scroll container (not `host`, which is `hidden` during render!)
        const padX = window.innerWidth < 640 ? 16 : 32;
        const availWidth = Math.max(280, scroller.clientWidth - padX);
        const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 2.5);

        for (let p = 1; p <= total; p++) {
          if (cancelled) break;
          const page = await pdfDoc.getPage(p);
          const unscaled = page.getViewport({ scale: 1 });
          const fitScale = Math.min(2.2, availWidth / unscaled.width);
          const viewport = page.getViewport({ scale: fitScale * zoom });

          const wrapper = document.createElement('div');
          wrapper.className = 'mx-auto bg-white rounded-lg shadow-md border border-slate-200 overflow-hidden';
          wrapper.style.width = `${Math.floor(viewport.width)}px`;

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.style.display = 'block';

          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas 2D context unavailable');
          ctx.scale(dpr, dpr);

          wrapper.appendChild(canvas);
          if (total > 1) {
            const label = document.createElement('div');
            label.className = 'px-3 py-1 bg-slate-50 border-t border-slate-100 text-[10px] text-slate-500 text-center font-medium';
            label.textContent = `Page ${p} of ${total}`;
            wrapper.appendChild(label);
          }
          host.appendChild(wrapper);

          await page.render({ canvasContext: ctx, viewport }).promise;
        }
      } catch (err: any) {
        if (!cancelled) {
          setRenderError(err?.message || 'Unable to render inline preview on this device.');
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    renderPdf();
    return () => {
      cancelled = true;
      pdfDoc?.destroy?.();
    };
  }, [preview?.url, zoom]);

  const handleDownload = () => {
    if (!preview) return;
    const a = document.createElement('a');
    a.href = preview.url;
    a.download = `${preview.inv.invoice_number}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleShare = async () => {
    if (!preview) return;
    try {
      const file = new File([preview.blob], `${preview.inv.invoice_number}.pdf`, { type: 'application/pdf' });
      await navigator.share({
        title: `${preview.inv.invoice_number}`,
        text: `Invoice ${preview.inv.invoice_number} for ${preview.inv.client_company || preview.inv.client_name}`,
        files: [file],
      });
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        onError?.(err?.message || 'Could not share PDF.');
      }
    }
  };

  return (
    <Modal open={preview != null} onClose={onClose} labelledBy="pdf-preview-title" size="xl">
      {preview && (
        <div className="h-[88dvh] flex flex-col">
          {/* Header & Actions */}
          <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="min-w-0 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600 shrink-0" />
              <div className="min-w-0">
                <h2 id="pdf-preview-title" className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                  {preview.inv.invoice_number}
                </h2>
                <div className="text-[10px] text-slate-500 capitalize truncate">
                  {preview.theme.replace(/_/g, ' ')}
                  {pageCount > 0 ? ` · ${pageCount} page${pageCount > 1 ? 's' : ''}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!renderError && (
                <div className="hidden sm:flex items-center gap-0.5 bg-slate-100 rounded-lg p-0.5 mr-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                    disabled={zoom <= 0.75}
                    className="p-1 rounded hover:bg-white disabled:opacity-40 text-slate-700"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] font-semibold text-slate-600 px-1.5 tabular-nums">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
                    disabled={zoom >= 2}
                    className="p-1 rounded hover:bg-white disabled:opacity-40 text-slate-700"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {canShareFiles && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>
              )}
              <a
                href={preview.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Open</span>
              </a>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 ml-0.5"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Canvas Scroll Body */}
          <div className="flex-1 min-h-0 overflow-auto bg-slate-100/90 p-2 sm:p-4 relative">
            {rendering && (
              <div className="flex flex-col items-center justify-center py-12 gap-2 text-xs text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                <span>Rendering invoice PDF…</span>
              </div>
            )}

            {renderError && !rendering && (
              <div className="max-w-sm mx-auto mt-10 bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3 shadow-sm">
                <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
                <div className="font-bold text-sm text-slate-900">Inline preview unavailable</div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {renderError} Use the buttons below to view, share, or download the generated PDF directly.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PDF
                  </button>
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Open in Tab
                  </a>
                </div>
              </div>
            )}

            <div
              ref={containerRef}
              className={`space-y-4 ${rendering || renderError ? 'hidden' : 'block'}`}
            />
          </div>
        </div>
      )}
    </Modal>
  );
};
