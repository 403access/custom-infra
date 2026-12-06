/**
 * Minimal fetch wrapper used by every platform client.
 *
 * - one place for timeouts, auth headers and JSON handling
 * - errors carry the HTTP status and a truncated body for actionable messages
 * - retries are explicit, never silent: a mutating call must not run twice by accident
 */
export interface HttpOptions {
  baseUrl: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  basicAuth?: { username: string; password: string };
  bearerToken?: string;
}

export interface HttpResponse<T> {
  status: number;
  headers: Headers;
  body: T;
}

export class HttpError extends Error {
  constructor(
    public readonly method: string,
    public readonly url: string,
    public readonly status: number,
    public readonly body: string,
  ) {
    super(`${method} ${url} failed with ${status}: ${body.slice(0, 300)}`);
    this.name = "HttpError";
  }
}

export class HttpClient {
  constructor(private readonly options: HttpOptions) {}

  private headers(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...this.options.headers,
      ...extra,
    };
    if (this.options.basicAuth) {
      const { username, password } = this.options.basicAuth;
      headers.Authorization = `Basic ${btoa(`${username}:${password}`)}`;
    } else if (this.options.bearerToken) {
      headers.Authorization = `Bearer ${this.options.bearerToken}`;
    }
    return headers;
  }

  async request<T>(
    method: string,
    path: string,
    options: { body?: unknown; headers?: Record<string, string>; expect?: number[] } = {},
  ): Promise<HttpResponse<T>> {
    const url = `${this.options.baseUrl.replace(/\/$/, "")}${path}`;
    const headers = this.headers(options.headers);
    if (options.body !== undefined && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const init: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 15_000),
    };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);
    const response = await fetch(url, init);
    const text = await response.text();
    const expected = options.expect ?? [];
    if (!response.ok && !expected.includes(response.status)) {
      throw new HttpError(method, url, response.status, text);
    }
    let body: unknown = text;
    if (text && (response.headers.get("content-type") ?? "").includes("application/json")) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    return { status: response.status, headers: response.headers, body: body as T };
  }

  get<T>(path: string): Promise<HttpResponse<T>> {
    return this.request<T>("GET", path);
  }

  post<T>(path: string, body: unknown, expect?: number[]): Promise<HttpResponse<T>> {
    return this.request<T>("POST", path, expect ? { body, expect } : { body });
  }

  patch<T>(path: string, body: unknown): Promise<HttpResponse<T>> {
    return this.request<T>("PATCH", path, { body });
  }

  put<T>(path: string, body: unknown): Promise<HttpResponse<T>> {
    return this.request<T>("PUT", path, { body });
  }

  delete<T>(path: string, expect?: number[]): Promise<HttpResponse<T>> {
    return this.request<T>("DELETE", path, expect ? { expect } : {});
  }
}

/** Retries only idempotent GETs on transient failures. */
export async function getWithRetry<T>(
  client: HttpClient,
  path: string,
  attempts = 3,
): Promise<HttpResponse<T>> {
  let last: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await client.get<T>(path);
    } catch (error) {
      last = error;
      if (error instanceof HttpError && error.status < 500) throw error;
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, attempt * 250));
    }
  }
  throw last;
}
