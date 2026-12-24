// Early cross-browser PWA install capture (runs before React mounts so beforeinstallprompt is never missed)
type Listener = () => void;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let initialized = false;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as any).standalone)
  );
}

export function detectInstallPlatform(): 'ios' | 'macos-safari' | 'firefox' | 'chromium' | 'android' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (ua.includes('firefox')) return 'firefox';
  if (ua.includes('safari') && !ua.includes('chrome') && !ua.includes('chromium') && !ua.includes('edg')) {
    return 'macos-safari';
  }
  if (/android/.test(ua)) return 'android';
  if (ua.includes('chrome') || ua.includes('edg') || ua.includes('chromium') || ua.includes('brave')) {
    return 'chromium';
  }
  return 'other';
}

export function isInsecureHttpContext(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  return window.location.protocol !== 'https:' && !isLocal;
}

export function initPwaInstallCapture(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installed = isStandaloneMode();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    emit();
  });

  const mq = window.matchMedia('(display-mode: standalone)');
  mq.addEventListener?.('change', (ev) => {
    if (ev.matches) {
      installed = true;
      emit();
    }
  });
}

export function getPwaInstallState() {
  return {
    canPromptNative: Boolean(deferredPrompt),
    isInstalled: installed || isStandaloneMode(),
    platform: detectInstallPlatform(),
    isInsecureHttp: isInsecureHttpContext(),
  };
}

export function subscribePwaInstall(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function triggerNativeInstallPrompt(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const evt = deferredPrompt;
  deferredPrompt = null;
  emit();
  await evt.prompt();
  try {
    const { outcome } = await evt.userChoice;
    if (outcome === 'accepted') {
      installed = true;
      emit();
    }
    return outcome;
  } catch {
    return 'dismissed';
  }
}
