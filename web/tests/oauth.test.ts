import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  beginSignIn,
  codeChallenge,
  completeSignIn,
  googleDriveConfig,
  isSignInRedirect,
  OAuthError,
  oneDriveConfig,
  TokenSource,
  withoutSignInResponse,
  type OAuthConfig,
  type PendingSignIn,
  type PendingStore,
  type Tokens,
} from '../src/lib/sync/oauth';

const config: OAuthConfig = {
  provider: 'onedrive',
  clientId: 'client-1',
  endpoint: 'https://login.example/oauth2/v2.0',
  scopes: ['Files.ReadWrite.AppFolder', 'offline_access'],
  redirectUri: 'https://app.example/samino/',
};

class MemoryPending implements PendingStore {
  value: PendingSignIn | undefined;
  async get() {
    return this.value;
  }
  async set(p: PendingSignIn) {
    this.value = p;
  }
  async clear() {
    this.value = undefined;
  }
}

/** Token endpoint in memory: issues codes for verifiers, rotates refresh tokens. */
class FakeLogin {
  requests: URLSearchParams[] = [];
  /** code → expected code_verifier */
  codes = new Map<string, string>();
  validRefresh = new Set<string>();
  private counter = 0;
  offline = false;

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    if (this.offline) throw new TypeError('Failed to fetch');
    expect(String(input)).toBe(`${config.endpoint}/token`);
    expect(init.method).toBe('POST');
    const body = new URLSearchParams(String(init.body));
    this.requests.push(body);
    if (body.get('client_id') !== config.clientId) return this.error('invalid_client');
    if (body.get('grant_type') === 'authorization_code') {
      const code = body.get('code')!;
      const verifier = this.codes.get(code);
      this.codes.delete(code);
      if (!verifier || verifier !== body.get('code_verifier')) return this.error('invalid_grant');
      if (body.get('redirect_uri') !== config.redirectUri) return this.error('invalid_grant');
      return this.issue();
    }
    if (body.get('grant_type') === 'refresh_token') {
      const old = body.get('refresh_token')!;
      if (!this.validRefresh.delete(old)) return this.error('invalid_grant');
      return this.issue();
    }
    return this.error('unsupported_grant_type');
  };

  private issue(): Response {
    this.counter += 1;
    const refresh = `r${this.counter}`;
    this.validRefresh.add(refresh);
    return Response.json({ access_token: `a${this.counter}`, refresh_token: refresh, expires_in: 3600 });
  }

  private error(error: string): Response {
    return Response.json({ error, error_description: 'details' }, { status: 400 });
  }
}

/** Starts a sign-in and plays the provider: returns the redirect URL it would send back. */
async function signInRedirect(login: FakeLogin, pending: MemoryPending, now = 1000): Promise<URL> {
  const url = new URL(await beginSignIn(config, pending, now));
  const verifier = pending.value!.verifier;
  expect(url.searchParams.get('code_challenge')).toBe(await codeChallenge(verifier));
  login.codes.set('code-1', verifier);
  return new URL(`${config.redirectUri}?code=code-1&state=${url.searchParams.get('state')}`);
}

describe('PKCE', () => {
  it('computes the S256 challenge (base64url of SHA-256, no padding)', async () => {
    const verifier = 'a-verifier_with.some~chars0123456789abcdefgh';
    const expected = createHash('sha256').update(verifier).digest('base64url');
    expect(await codeChallenge(verifier)).toBe(expected);
  });

  it('builds the authorize URL and remembers verifier + state', async () => {
    const pending = new MemoryPending();
    const url = new URL(await beginSignIn(config, pending, 5));
    expect(`${url.origin}${url.pathname}`).toBe(`${config.endpoint}/authorize`);
    const p = url.searchParams;
    expect(p.get('client_id')).toBe('client-1');
    expect(p.get('response_type')).toBe('code');
    expect(p.get('redirect_uri')).toBe(config.redirectUri);
    expect(p.get('scope')).toBe('Files.ReadWrite.AppFolder offline_access');
    expect(p.get('code_challenge_method')).toBe('S256');
    expect(p.get('state')).toBe(pending.value!.state);
    expect(pending.value!.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pending.value!.createdAt).toBe(5);
    expect(url.toString()).not.toContain(pending.value!.verifier);
  });

  it('recognizes redirects back from the provider', () => {
    expect(isSignInRedirect(new URL('https://a/?code=x&state=y'))).toBe(true);
    expect(isSignInRedirect(new URL('https://a/?error=access_denied&state=y'))).toBe(true);
    expect(isSignInRedirect(new URL('https://a/?tab=help'))).toBe(false);
    expect(isSignInRedirect(new URL('https://a/#state=y&access_token=t&expires_in=3599'))).toBe(true);
    expect(isSignInRedirect(new URL('https://a/#error=access_denied&state=y'))).toBe(true);
    expect(isSignInRedirect(new URL('https://a/#/journal'))).toBe(false);
  });

  it('takes the code or token out of the address, keeping the route', () => {
    expect(withoutSignInResponse(new URL('https://a/samino/?code=x&state=y#/sync'))).toBe('/samino/#/sync');
    expect(withoutSignInResponse(new URL('https://a/samino/#state=y&access_token=t'))).toBe('/samino/');
  });

  it('needs a client id to offer OneDrive', () => {
    expect(oneDriveConfig('https://a/', '')).toBeNull();
    expect(oneDriveConfig('https://a/', 'id')?.scopes).toContain('offline_access');
  });
});

describe('completeSignIn', () => {
  it('exchanges the code with the verifier and clears the pending sign-in', async () => {
    const login = new FakeLogin();
    const pending = new MemoryPending();
    const redirect = await signInRedirect(login, pending);
    const tokens = await completeSignIn(config, redirect, pending, login.fetch, 2000);
    expect(tokens).toEqual({ provider: 'onedrive', accessToken: 'a1', refreshToken: 'r1', expiresAt: 2000 + 3600_000 });
    expect(pending.value).toBeUndefined();
    // The code works once.
    await expect(completeSignIn(config, redirect, pending, login.fetch, 2000)).rejects.toMatchObject({ code: 'no_pending' });
  });

  it('rejects a wrong state without calling the token endpoint', async () => {
    const login = new FakeLogin();
    const pending = new MemoryPending();
    const redirect = await signInRedirect(login, pending);
    redirect.searchParams.set('state', 'forged');
    await expect(completeSignIn(config, redirect, pending, login.fetch, 2000)).rejects.toMatchObject({ code: 'state_mismatch' });
    expect(login.requests).toHaveLength(0);
    expect(pending.value).toBeUndefined();
  });

  it('rejects a sign-in that was started too long ago', async () => {
    const login = new FakeLogin();
    const pending = new MemoryPending();
    const redirect = await signInRedirect(login, pending, 0);
    await expect(completeSignIn(config, redirect, pending, login.fetch, 16 * 60_000)).rejects.toMatchObject({
      code: 'no_pending',
    });
  });

  it('passes on the provider error (user cancelled)', async () => {
    const pending = new MemoryPending();
    await beginSignIn(config, pending);
    const redirect = new URL(`${config.redirectUri}?error=access_denied&state=${pending.value!.state}`);
    const error = await completeSignIn(config, redirect, pending, new FakeLogin().fetch).catch((e) => e);
    expect(error).toBeInstanceOf(OAuthError);
    expect(error.code).toBe('access_denied');
    expect(pending.value).toBeUndefined();
  });

  it('reports a wrong verifier and no connection', async () => {
    const login = new FakeLogin();
    const pending = new MemoryPending();
    const redirect = await signInRedirect(login, pending);
    login.codes.set('code-1', 'other-verifier');
    await expect(completeSignIn(config, redirect, pending, login.fetch, 2000)).rejects.toMatchObject({ code: 'invalid_grant' });

    const again = await signInRedirect(login, pending);
    login.offline = true;
    await expect(completeSignIn(config, again, pending, login.fetch, 2000)).rejects.toMatchObject({ code: 'network' });
  });
});

describe('Google sign-in (token flow)', () => {
  const google = googleDriveConfig('https://app.example/samino/', 'g-client')!;

  async function begin(pending: MemoryPending) {
    return new URL(await beginSignIn(google, pending));
  }

  it('asks for the app folder scope only, without PKCE', async () => {
    expect(googleDriveConfig('https://a/', '')).toBeNull();
    const pending = new MemoryPending();
    const url = await begin(pending);
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const p = url.searchParams;
    expect(p.get('response_type')).toBe('token');
    expect(p.get('scope')).toBe('https://www.googleapis.com/auth/drive.appdata');
    expect(p.get('client_id')).toBe('g-client');
    expect(p.has('code_challenge')).toBe(false);
    expect(pending.value).toMatchObject({ provider: 'gdrive', state: p.get('state') });
  });

  it('takes the token from the fragment, without a token request', async () => {
    const pending = new MemoryPending();
    const state = (await begin(pending)).searchParams.get('state');
    const redirect = new URL(`https://app.example/samino/#state=${state}&access_token=g1&token_type=Bearer&expires_in=3599`);
    const fetchImpl = async () => {
      throw new Error('no request expected');
    };
    expect(await completeSignIn(google, redirect, pending, fetchImpl, 1000)).toEqual({
      provider: 'gdrive',
      accessToken: 'g1',
      expiresAt: 1000 + 3599_000,
    });
    expect(pending.value).toBeUndefined();
  });

  it('rejects a wrong state, a missing token and a sign-in started for the other provider', async () => {
    const pending = new MemoryPending();
    await begin(pending);
    await expect(
      completeSignIn(google, new URL('https://a/#state=other&access_token=g1&expires_in=3599'), pending),
    ).rejects.toMatchObject({ code: 'state_mismatch' });

    let state = (await begin(pending)).searchParams.get('state');
    await expect(completeSignIn(google, new URL(`https://a/#state=${state}&error=x&access_token=`), pending)).rejects.toMatchObject({
      code: 'x',
    });
    state = (await begin(pending)).searchParams.get('state');
    await expect(completeSignIn(google, new URL(`https://a/#state=${state}&access_token=g1`), pending)).rejects.toMatchObject({
      code: 'bad_response',
    });

    state = new URL(await beginSignIn(config, pending)).searchParams.get('state');
    await expect(
      completeSignIn(google, new URL(`https://a/#state=${state}&access_token=g1&expires_in=3599`), pending),
    ).rejects.toMatchObject({ code: 'state_mismatch' });
  });

  it('asks for a new sign-in when the token expired (no refresh token)', async () => {
    let now = 0;
    const source = new TokenSource(google, { provider: 'gdrive', accessToken: 'g1', expiresAt: 3599_000 }, async () => {}, undefined, () => now);
    expect(await source.accessToken(false)).toBe('g1');
    now = 3599_000;
    const error = await source.accessToken(false).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OAuthError);
    expect((error as OAuthError).signInRequired).toBe(true);
  });
});

describe('TokenSource', () => {
  async function signedIn(login: FakeLogin) {
    const pending = new MemoryPending();
    const tokens = await completeSignIn(config, await signInRedirect(login, pending), pending, login.fetch, 0);
    const saved: Tokens[] = [];
    let now = 0;
    const source = new TokenSource(config, tokens, async (t) => void saved.push(t), login.fetch, () => now);
    return { source, saved, setNow: (t: number) => (now = t) };
  }

  it('reuses a valid token and refreshes before it expires, keeping the rotated refresh token', async () => {
    const login = new FakeLogin();
    const { source, saved, setNow } = await signedIn(login);
    expect(await source.accessToken(false)).toBe('a1');
    expect(login.requests).toHaveLength(1);

    setNow(3600_000 - 60_000); // inside the 5-minute margin
    expect(await source.accessToken(false)).toBe('a2');
    expect(saved).toEqual([{ provider: 'onedrive', accessToken: 'a2', refreshToken: 'r2', expiresAt: 3540_000 + 3600_000 }]);
    expect(login.requests.at(-1)!.get('refresh_token')).toBe('r1');
  });

  it('refreshes when the cloud rejected the token, once for concurrent callers', async () => {
    const login = new FakeLogin();
    const { source } = await signedIn(login);
    const [a, b] = await Promise.all([source.accessToken(true), source.accessToken(true)]);
    expect([a, b]).toEqual(['a2', 'a2']);
    expect(login.requests).toHaveLength(2);
  });

  it('asks for a new sign-in when the refresh token is no longer valid', async () => {
    const login = new FakeLogin();
    const { source, saved } = await signedIn(login);
    login.validRefresh.clear();
    const error = (await source.accessToken(true).catch((e) => e)) as OAuthError;
    expect(error.signInRequired).toBe(true);
    expect(saved).toHaveLength(0);
    // A later call tries again (no stuck promise).
    await expect(source.accessToken(true)).rejects.toMatchObject({ code: 'invalid_grant' });
  });

  it('a network failure is not a sign-in request', async () => {
    const login = new FakeLogin();
    const { source } = await signedIn(login);
    login.offline = true;
    const error = (await source.accessToken(true).catch((e) => e)) as OAuthError;
    expect(error.code).toBe('network');
    expect(error.signInRequired).toBe(false);
  });
});
