// Installs AspirePath as an app (a web app on the home screen).
// The installed app loads the live website, so every site update shows in it.

let deferredPrompt = null;
let installed = false;
const listeners = new Set();

const notify = () => listeners.forEach((fn) => fn());

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true);

export const isIos = (ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') =>
  /iphone|ipad|ipod/i.test(ua) ||
  (/macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);

export const isAndroid = (ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') => /android/i.test(ua);

export function initInstallApp() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    notify();
  });
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

export const getInstallState = () => ({
  canPrompt: Boolean(deferredPrompt),
  installed: installed || isStandalone(),
});

export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable';
  const event = deferredPrompt;
  deferredPrompt = null;
  notify();
  event.prompt();
  const choice = await event.userChoice;
  if (choice?.outcome === 'accepted') {
    installed = true;
    notify();
  }
  return choice?.outcome || 'dismissed';
}

export function subscribeInstallState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
