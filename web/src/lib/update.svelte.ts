// Service worker registration. A new version installs in the background; once it has taken over,
// the app offers a reload (never reloads by itself – the user might be writing).

export type UpdateCheck = 'idle' | 'checking' | 'upToDate' | 'found' | 'failed';

class UpdateState {
  ready = $state(false);
  check = $state<UpdateCheck>('idle');
  registration: ServiceWorkerRegistration | null = null;

  /** Asks the server for a new service worker now (the "Check for updates" button). */
  async checkNow(): Promise<void> {
    if (!this.registration) {
      this.check = 'failed';
      return;
    }
    this.check = 'checking';
    try {
      await this.registration.update();
      const pending = this.registration.installing ?? this.registration.waiting;
      this.check = this.ready || pending ? 'found' : 'upToDate';
    } catch {
      this.check = 'failed'; // offline, usually
    }
  }
}

export const update = new UpdateState();

/** Checks at most this often while the app stays open (Android keeps installed apps alive for long). */
const CHECK_INTERVAL_MS = 30 * 60 * 1000;

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  const hadController = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) update.ready = true;
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(
      (registration) => {
        update.registration = registration;
        let lastCheck = Date.now();
        const check = () => {
          lastCheck = Date.now();
          registration.update().catch(() => {});
        };
        // Check whenever the app comes back to the foreground or online, and now and then while open.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check();
        });
        window.addEventListener('online', check);
        setInterval(() => {
          if (document.visibilityState === 'visible' && Date.now() - lastCheck >= CHECK_INTERVAL_MS) check();
        }, 60 * 1000);
      },
      (error) => console.warn('Samino: service worker registration failed', error),
    );
  });
}
