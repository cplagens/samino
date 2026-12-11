// Service worker registration. A new version installs in the background; once it has taken over,
// the app offers a reload (never reloads by itself – the user might be writing).

class UpdateState {
  ready = $state(false);
}

export const update = new UpdateState();

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  const hadController = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) update.ready = true;
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(
      (registration) => {
        // Check for a new version whenever the app comes back to the foreground.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') registration.update().catch(() => {});
        });
      },
      (error) => console.warn('Samino: service worker registration failed', error),
    );
  });
}
