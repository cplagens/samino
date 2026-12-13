/// <reference types="svelte" />
/// <reference types="vite/client" />

/** Version from package.json, set at build time (vite.config.ts). */
declare const __APP_VERSION__: string;
declare const __APP_BUILD__: string;

interface ImportMetaEnv {
  /** Entra ID app registration for OneDrive sync; unset = sync not offered in this build. */
  readonly VITE_ONEDRIVE_CLIENT_ID?: string;
  /** Google Cloud OAuth client ("Web application") for Google Drive sync; unset = not offered. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}
