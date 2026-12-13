// Which browser Samino runs in, and how to keep it on the Home Screen there. The detection only reads
// the user agent locally to pick the right instructions; nothing is stored or sent anywhere.

export type BrowserKind =
  | 'ios-safari' // Safari on iPhone/iPad
  | 'ios-other' // Chrome, Firefox, Edge, … on iPhone/iPad (all WebKit; can add to Home Screen since iOS 16.4)
  | 'in-app' // browser inside Instagram, Facebook, Google app, …: no install, data may vanish
  | 'android' // Chrome, Edge, … on Android
  | 'android-samsung'
  | 'android-firefox'
  | 'mac-safari' // Safari on the Mac: File → Add to Dock
  | 'desktop-chromium' // Chrome, Edge, Brave, … on the computer
  | 'desktop-firefox' // cannot install web apps
  | 'other';

export function detectBrowser(userAgent: string, maxTouchPoints = 0): BrowserKind {
  const ua = userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (/FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Line\/|GSA\/|Twitter|TikTok|musical_ly|Snapchat|Pinterest/.test(ua)) {
    return 'in-app';
  }
  if (iOS) return /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|Brave/.test(ua) ? 'ios-other' : 'ios-safari';
  if (/Android/.test(ua)) {
    if (/SamsungBrowser/.test(ua)) return 'android-samsung';
    if (/Firefox/.test(ua)) return 'android-firefox';
    return 'android';
  }
  if (/Firefox/.test(ua)) return 'desktop-firefox';
  if (/Chrome|Chromium|Edg\//.test(ua)) return 'desktop-chromium';
  if (/Macintosh/.test(ua) && /Safari/.test(ua)) return 'mac-safari';
  return 'other';
}

/** The browser's own install dialog (Chrome, Edge, Samsung Internet), when it offers one. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Chromium only: lists installed apps the manifest names in `related_applications`. */
type RelatedAppsNavigator = Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };

class InstallState {
  prompt = $state<InstallPromptEvent | null>(null);
  installed = $state(false);

  /** Call once at startup: the browser fires `beforeinstallprompt` early. */
  listen(): void {
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault(); // show our own button instead of the browser's mini bar
      this.prompt = event as InstallPromptEvent;
      this.installed = false; // the browser offers to install, so it is not installed (any more)
    });
    window.addEventListener('appinstalled', () => {
      this.prompt = null;
      this.installed = true;
    });
    // The tab often stays open while the app is installed and later removed from the Home Screen
    // again: look again whenever the tab comes back, so the hint does not stay hidden.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.refresh();
    });
    void this.refresh();
  }

  /** Re-checks whether the app is installed. Without a way to ask, an earlier "installed" is
   *  forgotten: showing the hint once too often is better than never again. */
  async refresh(): Promise<void> {
    const nav = navigator as RelatedAppsNavigator;
    if (nav.getInstalledRelatedApps) {
      try {
        this.installed = (await nav.getInstalledRelatedApps()).length > 0;
        return;
      } catch {
        // fall through
      }
    }
    if (document.visibilityState === 'visible' && this.installed && !this.prompt) this.installed = false;
  }

  async install(): Promise<void> {
    const event = this.prompt;
    if (!event) return;
    this.prompt = null; // the event can be used only once
    await event.prompt();
    if ((await event.userChoice).outcome === 'accepted') this.installed = true;
  }
}

export const install = new InstallState();
