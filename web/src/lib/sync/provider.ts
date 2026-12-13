// The sync providers of this build: those with a client id set at build time. The redirect URI is
// the app's own address (origin + base path), as registered with the provider.

import { googleDriveConfig, oneDriveConfig, type OAuthConfig, type ProviderId } from './oauth';

/** Sign-in configs of the providers this build offers; empty = no sync in this build. */
export function syncConfigs(): OAuthConfig[] {
  const redirectUri = new URL(import.meta.env.BASE_URL, location.origin).href;
  return [googleDriveConfig(redirectUri), oneDriveConfig(redirectUri)].filter((c) => c !== null);
}

/** The provider's product name (not translated). */
export const providerName = (provider: ProviderId): string => (provider === 'gdrive' ? 'Google Drive' : 'OneDrive');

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
