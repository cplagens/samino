// The sync provider of this build. The redirect URI is the app's own address (origin + base path),
// as registered in the provider's app registration.

import { oneDriveConfig, type OAuthConfig } from './oauth';

/** OneDrive sign-in config for this app, or null when the build offers no sync (no client id). */
export function syncConfig(): OAuthConfig | null {
  return oneDriveConfig(new URL(import.meta.env.BASE_URL, location.origin).href);
}

/** A device name to suggest (shown to the user's other devices, stored encrypted). */
export function suggestedDeviceName(userAgent = navigator.userAgent): string {
  if (/iPhone/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(userAgent)) return 'Android';
  if (/Windows/.test(userAgent)) return 'Windows';
  if (/Macintosh/.test(userAgent)) return 'Mac';
  if (/Linux/.test(userAgent)) return 'Linux';
  return 'Browser';
}
