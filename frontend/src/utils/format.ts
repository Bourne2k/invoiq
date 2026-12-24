const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AED: 'AED ',
  SGD: 'S$',
  AUD: 'A$',
  CAD: 'C$',
};

export function currencySymbol(currency: string = 'INR'): string {
  const curr = (currency || 'INR').toUpperCase();
  return CURRENCY_SYMBOLS[curr] || `${curr} `;
}

export function formatINR(amount: number, currency: string = 'INR'): string {
  const val = Number(amount || 0);
  const curr = (currency || 'INR').toUpperCase();
  const hasCents = Math.abs(Math.round(val * 100) % 100) !== 0;
  const digits = hasCents ? 2 : 0;
  if (curr === 'INR') {
    return '₹' + val.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  const sym = currencySymbol(curr);
  return `${sym}${val.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatWholeCurrency(amount: number, currency: string = 'INR'): string {
  const val = Math.round(Number(amount || 0));
  const curr = (currency || 'INR').toUpperCase();
  if (curr === 'INR') {
    return '₹' + val.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }
  return `${currencySymbol(curr)}${val.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

/**
 * Compact chart axis currency formatter.
 * Uses Indian notation (K / L / Cr) for INR and standard (K / M) for other currencies.
 */
export function formatCompactCurrency(amount: number, currency: string = 'INR'): string {
  const raw = Number(amount || 0);
  const sign = raw < 0 ? '-' : '';
  const abs = Math.abs(raw);
  const curr = (currency || 'INR').toUpperCase();
  const sym = currencySymbol(curr);

  if (abs === 0) return `${sym}0`;

  if (curr === 'INR') {
    if (abs >= 1e7) return `${sign}${sym}${(abs / 1e7).toFixed(abs >= 1e8 ? 1 : 2).replace(/\.?0+$/, '')}Cr`;
    if (abs >= 1e5) return `${sign}${sym}${(abs / 1e5).toFixed(abs >= 1e6 ? 1 : 1).replace(/\.0$/, '')}L`;
    if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(0)}K`;
    return `${sign}${sym}${Math.round(abs)}`;
  }

  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1).replace(/\.0$/, '')}K`;
  return `${sign}${sym}${Math.round(abs)}`;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Format "2026-12" -> "Dec '26" */
export function formatMonthLabel(isoYm: string): string {
  if (!isoYm || typeof isoYm !== 'string') return '';
  const parts = isoYm.split('-');
  if (parts.length < 2) return isoYm;
  const yr = parts[0].slice(-2);
  const moIdx = parseInt(parts[1], 10) - 1;
  if (moIdx < 0 || moIdx > 11) return isoYm;
  return `${SHORT_MONTHS[moIdx]} '${yr}`;
}

export function formatShortLabel(text: string, maxLen: number = 14): string {
  if (!text) return '';
  return text.length > maxLen ? text.slice(0, maxLen - 1).trimEnd() + '…' : text;
}

/** Local calendar date YYYY-MM-DD (avoids IST/UTC off-by-1-day shifts from toISOString()). */
export function toLocalISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayISO(): string {
  return toLocalISO(new Date());
}

export function addDaysISO(isoDate: string, days: number): string {
  const parts = (isoDate || '').split('-').map(Number);
  const base = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
  base.setDate(base.getDate() + days);
  return toLocalISO(base);
}

/** Format ISO timestamps safely as local date/time (appends Z if naive UTC). */
export function formatDateTimeLocal(ts: string): string {
  if (!ts) return '';
  const hasTz = /[zZ]|[+-]\d{2}:\d{2}$/.test(ts);
  const d = new Date(hasTz ? ts : `${ts}Z`);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
