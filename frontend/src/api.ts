export { formatINR, formatCompactCurrency, formatWholeCurrency, formatMonthLabel, formatShortLabel } from './utils/format';

const API_BASE = '';
const GET_CACHE_TTL_MS = 45_000;
const getCache = new Map<string, { ts: number; data: any }>();
let onUnauthorizedCb: (() => void) | null = null;

export function setOnUnauthorized(cb: (() => void) | null) {
  onUnauthorizedCb = cb;
}

export function getToken(): string | null {
  return localStorage.getItem('invoiq_token');
}

export function setToken(token: string) {
  localStorage.setItem('invoiq_token', token);
}

export function clearToken() {
  localStorage.removeItem('invoiq_token');
  getCache.clear();
}

export function invalidateApiCache(matchPrefix?: string) {
  if (!matchPrefix) {
    getCache.clear();
    return;
  }
  for (const key of getCache.keys()) {
    if (key.includes(matchPrefix)) {
      getCache.delete(key);
    }
  }
}

export interface ApiFetchOptions extends RequestInit {
  cacheTtlMs?: number;
  skipCache?: boolean;
}

function buildHeaders(options: RequestInit): Record<string, string> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function handleError(res: Response): Promise<never> {
  if (res.status === 401 && onUnauthorizedCb) {
    clearToken();
    onUnauthorizedCb();
  }
  let msg = `Request failed (${res.status})`;
  try {
    const err = await res.json();
    msg = err.detail || msg;
  } catch {}
  throw new Error(msg);
}

export async function apiFetch<T = any>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const ttl = options.cacheTtlMs ?? GET_CACHE_TTL_MS;

  if (isGet && !options.skipCache && ttl > 0) {
    const hit = getCache.get(path);
    if (hit && Date.now() - hit.ts < ttl) {
      return hit.data as T;
    }
  }

  const headers = buildHeaders(options);
  const { cacheTtlMs: _t, skipCache: _s, ...fetchOpts } = options;
  const res = await fetch(`${API_BASE}${path}`, { ...fetchOpts, headers });
  if (!res.ok) {
    return handleError(res);
  }

  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : ((await res.text()) as any);

  if (isGet && ttl > 0) {
    getCache.set(path, { ts: Date.now(), data });
  } else if (!isGet) {
    // Any mutation clears cached GET responses for snappy fresh data
    getCache.clear();
  }
  return data as T;
}

export async function apiFetchWithHeaders<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<{ data: T; headers: Headers }> {
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers: buildHeaders(options) });
  if (!res.ok) {
    return handleError(res);
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : ((await res.text()) as any);
  return { data: data as T, headers: res.headers };
}

export async function downloadWithAuth(path: string, filename: string) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    return handleError(res);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function fetchBlob(path: string): Promise<Blob> {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    return handleError(res);
  }
  return res.blob();
}

export async function fetchBlobUrl(path: string): Promise<string> {
  const blob = await fetchBlob(path);
  return URL.createObjectURL(blob);
}
