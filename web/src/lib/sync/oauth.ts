// Sign-in for the sync provider: OAuth 2.0 authorization code flow with PKCE, written with `fetch`
// (no Microsoft SDK). Microsoft identity platform, "single-page application" redirect platform:
// the token endpoint answers browsers via CORS and gives a refresh token (about 24 h, rotating).
//
// Flow: `beginSignIn` makes the verifier + state, keeps them in a `PendingStore` and returns the
// URL to open; the provider redirects back with `?code=…&state=…`; `completeSignIn` checks the
// state and exchanges the code. `TokenSource` then hands out access tokens to `OneDriveCloud`
// and refreshes them. Tokens are kept on this device only (the caller decides where).

import type { AccessToken } from './onedrive';

export interface OAuthConfig {
  clientId: string;
  /** e.g. `https://login.microsoftonline.com/consumers/oauth2/v2.0` – `/authorize` and `/token` are added. */
  endpoint: string;
  scopes: string[];
  /** Where the provider sends the user back: the app's own address, registered in the app registration. */
  redirectUri: string;
}

/** Personal Microsoft accounts (OneDrive), app folder only. `offline_access` gives the refresh token. */
export const ONEDRIVE_ENDPOINT = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
export const ONEDRIVE_SCOPES = ['Files.ReadWrite.AppFolder', 'offline_access'];

/** Client id of the Entra ID app registration, set at build time (`VITE_ONEDRIVE_CLIENT_ID`). */
export const oneDriveClientId: string = import.meta.env.VITE_ONEDRIVE_CLIENT_ID ?? '';

/** OneDrive config for this build, or null when the build has no client id (sync not offered). */
export function oneDriveConfig(redirectUri: string, clientId = oneDriveClientId): OAuthConfig | null {
  if (!clientId) return null;
  return { clientId, endpoint: ONEDRIVE_ENDPOINT, scopes: ONEDRIVE_SCOPES, redirectUri };
}

export interface Tokens {
  accessToken: string;
  refreshToken?: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
}

/** What `beginSignIn` must remember until the redirect comes back (may be a page reload later). */
export interface PendingSignIn {
  state: string;
  verifier: string;
  createdAt: number;
}

export interface PendingStore {
  get(): Promise<PendingSignIn | undefined>;
  set(pending: PendingSignIn): Promise<void>;
  clear(): Promise<void>;
}

/**
 * Sign-in failed or is needed again. `code` is the provider's error code (e.g. `access_denied`,
 * `invalid_grant`), or one of ours: `state_mismatch`, `no_pending`, `network`, `bad_response`.
 * Never carries tokens or the authorization code.
 */
export class OAuthError extends Error {
  constructor(readonly code: string) {
    super(`Sign-in failed (${code})`);
  }
  /** The user has to sign in again (refresh token expired, revoked or missing). */
  get signInRequired(): boolean {
    return this.code === 'invalid_grant' || this.code === 'interaction_required' || this.code === 'no_refresh_token';
  }
}

/** A sign-in started longer ago than this is not accepted any more. */
const PENDING_MAX_AGE = 15 * 60_000;
/** Refresh this long before the access token expires. */
const EXPIRY_MARGIN = 5 * 60_000;

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(byteCount: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(byteCount)));
}

/** S256 code challenge for a verifier (RFC 7636). */
export async function codeChallenge(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(hash));
}

/** Starts a sign-in: remembers verifier + state and returns the provider URL to navigate to. */
export async function beginSignIn(config: OAuthConfig, pending: PendingStore, now = Date.now()): Promise<string> {
  const verifier = randomString(32); // 43 characters, the minimum RFC 7636 allows
  const state = randomString(16);
  await pending.set({ state, verifier, createdAt: now });
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    redirect_uri: config.redirectUri,
    scope: config.scopes.join(' '),
    state,
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: 'S256',
    response_mode: 'query',
    prompt: 'select_account',
  });
  return `${config.endpoint}/authorize?${params}`;
}

/** True when `url` is a redirect back from the provider (has `code` or `error`, and `state`). */
export function isSignInRedirect(url: URL): boolean {
  return url.searchParams.has('state') && (url.searchParams.has('code') || url.searchParams.has('error'));
}

/**
 * Finishes a sign-in from the redirect URL: checks the state, exchanges the code for tokens.
 * The pending sign-in is cleared in every case (a code works only once). The caller should then
 * remove the query from the address bar (`history.replaceState`).
 */
export async function completeSignIn(
  config: OAuthConfig,
  redirect: URL,
  pending: PendingStore,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  now = Date.now(),
): Promise<Tokens> {
  const started = await pending.get();
  await pending.clear();
  const error = redirect.searchParams.get('error');
  if (error) throw new OAuthError(error);
  if (!started || now - started.createdAt > PENDING_MAX_AGE) throw new OAuthError('no_pending');
  if (redirect.searchParams.get('state') !== started.state) throw new OAuthError('state_mismatch');
  const code = redirect.searchParams.get('code');
  if (!code) throw new OAuthError('bad_response');
  return tokenRequest(
    config,
    {
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      code_verifier: started.verifier,
    },
    fetchImpl,
    now,
  );
}

/** New tokens from a refresh token. Microsoft rotates it: keep the returned one. */
export function refreshTokens(
  config: OAuthConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  now = Date.now(),
): Promise<Tokens> {
  return tokenRequest(config, { grant_type: 'refresh_token', refresh_token: refreshToken }, fetchImpl, now);
}

async function tokenRequest(
  config: OAuthConfig,
  fields: Record<string, string>,
  fetchImpl: typeof fetch,
  now: number,
): Promise<Tokens> {
  const body = new URLSearchParams({ client_id: config.clientId, scope: config.scopes.join(' '), ...fields });
  let res: Response;
  try {
    res = await fetchImpl(`${config.endpoint}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch {
    throw new OAuthError('network');
  }
  let json: Record<string, unknown>;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new OAuthError('bad_response');
  }
  if (!res.ok) throw new OAuthError(typeof json.error === 'string' ? json.error : 'bad_response');
  const { access_token, refresh_token, expires_in } = json;
  if (typeof access_token !== 'string' || typeof expires_in !== 'number') throw new OAuthError('bad_response');
  return {
    accessToken: access_token,
    refreshToken: typeof refresh_token === 'string' ? refresh_token : undefined,
    expiresAt: now + expires_in * 1000,
  };
}

/**
 * Hands out access tokens (an `AccessToken` for `OneDriveCloud`): the stored one while it is
 * valid, otherwise a refreshed one, which is saved via `save` (the refresh token rotates).
 * Concurrent callers share one refresh. Throws `OAuthError` with `signInRequired` when the user
 * has to sign in again.
 */
export class TokenSource {
  private refreshing: Promise<Tokens> | null = null;

  constructor(
    private readonly config: OAuthConfig,
    private tokens: Tokens,
    private readonly save: (tokens: Tokens) => Promise<void>,
    private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init),
    private readonly clock: () => number = Date.now,
  ) {}

  readonly accessToken: AccessToken = async (refresh) => {
    if (!refresh && this.tokens.expiresAt - EXPIRY_MARGIN > this.clock()) return this.tokens.accessToken;
    return (await this.refresh()).accessToken;
  };

  private refresh(): Promise<Tokens> {
    this.refreshing ??= (async () => {
      try {
        const current = this.tokens.refreshToken;
        if (!current) throw new OAuthError('no_refresh_token');
        const fresh = await refreshTokens(this.config, current, this.fetchImpl, this.clock());
        // Keep the old refresh token if the provider sent none.
        this.tokens = { ...fresh, refreshToken: fresh.refreshToken ?? current };
        await this.save(this.tokens);
        return this.tokens;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }
}
