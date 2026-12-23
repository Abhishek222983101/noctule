// Part 4.3: one JSON request helper for the gate. Every attempt has a time
// limit; retries go only to what is safe to repeat (a read, or a write the
// caller says may be repeated), never to any other answer; the token never
// appears in an error; a redirect to another host is refused, so the token
// cannot travel there. See SYSTEM-ARCHITECTURE.md §13 and THREAT-MODEL risks
// 7 and 10.

export type RequestJsonOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: string;
  // A write is sent again only when the caller says repeating it is safe.
  safeToRepeat?: boolean;
  // The time limit of one attempt, headers included.
  timeoutMs?: number;
  // Attempts in total, not retries.
  tries?: number;
};

export type JsonResponse = { status: number; body: unknown };

const DEFAULT_TRIES = 3;
const DEFAULT_TIMEOUT_MS = 30_000;
const RETRYABLE_STATUS = [429, 502, 503, 504];
const READ_METHODS = ["GET", "HEAD"];
const REDIRECT_STATUS = [301, 302, 303, 307, 308];
const MAX_REDIRECTS = 5;
const MAX_RETRY_AFTER_MS = 60_000;
const RETRY_DELAYS_MS = [250, 1_000];

// A failure the call may survive by trying again.
class Retryable extends Error {
  retryAfterMs: number | null;

  constructor(message: string, options?: { cause?: unknown; retryAfterMs?: number | null }) {
    super(message, options);
    this.name = "Retryable";
    this.retryAfterMs = options?.retryAfterMs ?? null;
  }
}

// Header values can carry the token; no error text ever repeats them.
function sanitize(text: string, secrets: string[]): string {
  let clean = text;
  for (const secret of secrets) {
    clean = clean.split(secret).join("[removed]");
  }
  return clean;
}

function excerpt(text: string): string {
  return text.length <= 200 ? text : `${text.slice(0, 200)}…`;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isAbort(error: unknown): boolean {
  const name = (error as { name?: string } | undefined)?.name;
  return name === "AbortError" || name === "TimeoutError";
}

// Retry-After in seconds; a wait is never longer than a minute.
function retryAfterMs(value: string | null): number | null {
  if (value === null) return null;
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
}

function delayFor(error: Retryable, attempt: number): number {
  if (error.retryAfterMs !== null) return error.retryAfterMs;
  return RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)] ?? 1_000;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// One attempt, following same-host redirects only.
// A lost connection or a stop anywhere — headers or body — is a failure the
// call may survive by trying again.
function networkRetryable(error: unknown, timeoutMs: number, secrets: string[]): Retryable {
  const reason = isAbort(error)
    ? `the request timed out after ${timeoutMs} ms`
    : sanitize(describe(error), secrets);
  return new Retryable(reason, { cause: error });
}

async function attemptOnce(
  url: string,
  method: string,
  options: RequestJsonOptions,
  secrets: string[],
): Promise<JsonResponse> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let target = new URL(url).toString();
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    // The limit covers the whole attempt: a server that sends headers and
    // then stops in the middle of the body must hit it too.
    try {
      let response: Response;
      try {
        response = await fetch(target, {
          method,
          headers: options.headers ?? {},
          ...(options.body === undefined ? {} : { body: options.body }),
          redirect: "manual",
          signal: controller.signal,
        });
      } catch (error) {
        throw networkRetryable(error, timeoutMs, secrets);
      }
      const location = response.headers.get("location");
      if (REDIRECT_STATUS.includes(response.status) && location !== null) {
        const next = new URL(location, target);
        if (!READ_METHODS.includes(method)) {
          throw new Error(
            `refused: a redirect of a ${method} is never followed; repeating a write somewhere else is not safe`,
          );
        }
        if (next.origin !== new URL(target).origin) {
          throw new Error(
            `refused: a redirect goes to another host (${next.origin}); the token must not travel there`,
          );
        }
        target = next.toString();
        continue;
      }
      if (RETRYABLE_STATUS.includes(response.status)) {
        throw new Retryable(`the server answered ${response.status} for ${method} ${target}`, {
          retryAfterMs: retryAfterMs(response.headers.get("retry-after")),
        });
      }
      let text: string;
      try {
        text = await response.text();
      } catch (error) {
        throw networkRetryable(error, timeoutMs, secrets);
      }
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        throw new Error(
          `the answer to ${method} ${target} is not JSON (status ${response.status}): ${sanitize(excerpt(text), secrets)}`,
        );
      }
      return { status: response.status, body };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("the request was redirected too many times");
}

// Every part of an authorization header is a secret: the whole value, each
// word of it long enough to be one ("Bearer abc…"), and the decoded side of a
// "Basic …" pair — a server that repeats the bare token must not leak it.
function secretsOf(headers: Record<string, string> | undefined): string[] {
  const secrets: string[] = [];
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (value === "") continue;
    secrets.push(value);
    if (!/authorization/i.test(name)) continue;
    let afterBasic = false;
    for (const part of value.split(/\s+/)) {
      if (/^basic$/i.test(part)) {
        afterBasic = true;
        continue;
      }
      if (part.length >= 8) secrets.push(part);
      if (!afterBasic) continue;
      afterBasic = false;
      const decoded = Buffer.from(part, "base64").toString("utf8");
      if (decoded.length >= 8 && /^[\x20-\x7e]+$/.test(decoded)) {
        secrets.push(decoded);
        for (const piece of decoded.split(":")) {
          if (piece.length >= 8) secrets.push(piece);
        }
      }
    }
  }
  return secrets;
}

export async function requestJson(url: string, options: RequestJsonOptions = {}): Promise<JsonResponse> {
  const method = options.method ?? "GET";
  const tries = Math.max(1, options.tries ?? DEFAULT_TRIES);
  const secrets = secretsOf(options.headers);
  const mayRetry = READ_METHODS.includes(method) || options.safeToRepeat === true;
  for (let attempt = 1; ; attempt++) {
    try {
      return await attemptOnce(url, method, options, secrets);
    } catch (error) {
      if (!(error instanceof Retryable) || !mayRetry || attempt >= tries) {
        if (error instanceof Retryable) {
          throw new Error(sanitize(error.message, secrets), { cause: error });
        }
        throw error;
      }
      await sleep(delayFor(error, attempt));
    }
  }
}
