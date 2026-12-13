// What the provider adapters (OneDrive, Google Drive) share: the access token callback, the error
// type and authorized requests with one token refresh on 401.

/** Returns a valid access token; `refresh` asks for a new one (the old one was rejected). */
export type AccessToken = (refresh: boolean) => Promise<string>;

/** A failed provider request. `status` 0 means no connection. Nothing was changed locally. */
export class CloudError extends Error {
  constructor(
    readonly status: number,
    /** Seconds to wait before the next round, when the provider says so (429, 503). */
    readonly retryAfter?: number,
  ) {
    super(status === 0 ? 'Cloud not reachable' : `Cloud request failed (${status})`);
  }
}

export class AuthorizedClient {
  constructor(
    protected readonly token: AccessToken,
    protected readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /** A request with the access token; a rejected token is refreshed once. */
  protected async request(url: string, init: RequestInit = {}, accept: number[] = []): Promise<Response> {
    let res = await this.send(url, init, await this.token(false));
    if (res.status === 401) res = await this.send(url, init, await this.token(true));
    if (res.ok || accept.includes(res.status)) return res;
    throw this.failure(res);
  }

  protected async send(url: string, init: RequestInit, token?: string): Promise<Response> {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    try {
      return await this.fetchImpl(url, { ...init, headers, cache: 'no-store' });
    } catch {
      throw new CloudError(0);
    }
  }

  protected failure(res: Response): CloudError {
    const seconds = Number(res.headers.get('Retry-After'));
    return new CloudError(res.status, Number.isFinite(seconds) && seconds > 0 ? seconds : undefined);
  }
}
