import type { gmail_v1 } from "googleapis";

export type ParsedMessage = {
  gmailMessageId: string;
  threadId: string;
  from: string;
  fromAddress: string;
  fromName: string | null;
  subject: string;
  receivedAt: Date;
  snippet: string | null;
  labelIds: string[];
  html?: string;
  text?: string;
  historyId: string | null;
};

type Part = gmail_v1.Schema$MessagePart;

function decodeBase64Url(data: string): string {
  return Buffer.from(data, "base64url").toString("utf8");
}

/** Walk the MIME tree collecting the first text/plain and text/html bodies. */
export function extractBodies(payload: Part | undefined | null): { html?: string; text?: string } {
  const found: { html?: string; text?: string } = {};
  const walk = (part: Part) => {
    if (part.filename) return; // attachment
    const data = part.body?.data;
    if (data) {
      if (part.mimeType === "text/plain" && found.text === undefined) found.text = decodeBase64Url(data);
      else if (part.mimeType === "text/html" && found.html === undefined) found.html = decodeBase64Url(data);
    }
    part.parts?.forEach(walk);
  };
  if (payload) walk(payload);
  return found;
}

export function parseFrom(from: string): { address: string; name: string | null } {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { address: m[2].trim().toLowerCase(), name: m[1].trim() || null };
  return { address: from.trim().toLowerCase(), name: null };
}

export function parseMessage(msg: gmail_v1.Schema$Message): ParsedMessage | null {
  if (!msg.id || !msg.threadId) return null;
  const headers = msg.payload?.headers ?? [];
  const h = (name: string) => headers.find((x) => x.name?.toLowerCase() === name)?.value ?? "";
  const from = h("from");
  const { address, name } = parseFrom(from);
  const internal = Number(msg.internalDate);
  const receivedAt = Number.isFinite(internal) && internal > 0 ? new Date(internal) : new Date(h("date") || Date.now());
  return {
    gmailMessageId: msg.id,
    threadId: msg.threadId,
    from,
    fromAddress: address,
    fromName: name,
    subject: h("subject"),
    receivedAt: Number.isNaN(receivedAt.getTime()) ? new Date() : receivedAt,
    snippet: msg.snippet ?? null,
    labelIds: msg.labelIds ?? [],
    historyId: msg.historyId ?? null,
    ...extractBodies(msg.payload),
  };
}

export type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

type ApiError = {
  code?: number | string;
  status?: number;
  message?: string;
  errors?: { reason?: string }[];
  response?: { status?: number; headers?: Headers | Record<string, string> };
};

const RATE_LIMIT_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"]);

/** True for Gmail's "slow down" answers: HTTP 429, or 403 with a rate-limit reason. */
export function isRateLimitError(err: unknown): boolean {
  const e = (err ?? {}) as ApiError;
  const status = Number(e.code ?? e.status ?? e.response?.status);
  if (status === 429) return true;
  if (status !== 403) return false;
  return (
    (e.errors ?? []).some((x) => x.reason !== undefined && RATE_LIMIT_REASONS.has(x.reason)) ||
    /rate limit|quota exceeded/i.test(e.message ?? "")
  );
}

function retryAfterMs(err: unknown): number | null {
  const headers = (err as ApiError).response?.headers;
  if (!headers) return null;
  const raw = typeof (headers as Headers).get === "function"
    ? (headers as Headers).get("retry-after")
    : (headers as Record<string, string>)["retry-after"];
  const seconds = Number(raw);
  return raw && Number.isFinite(seconds) ? seconds * 1000 : null;
}

export type RetryOptions = { retries?: number; baseMs?: number; maxMs?: number; sleep?: Sleep };

/** Run `fn`, waiting and retrying with exponential backoff when Gmail rate-limits us. Other errors throw at once. */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { retries = 6, baseMs = 1000, maxMs = 60_000, sleep = realSleep } = opts;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !isRateLimitError(err)) throw err;
      const wait = retryAfterMs(err) ?? Math.min(maxMs, baseMs * 2 ** attempt);
      await sleep(wait + Math.floor(Math.random() * 250)); // jitter so parallel workers don't retry in lockstep
    }
  }
}

/** Spaces out calls so they start at least `minIntervalMs` apart, shared across concurrent workers. */
export function createPacer(minIntervalMs: number, sleep: Sleep = realSleep): () => Promise<void> {
  let nextAt = 0;
  return async () => {
    const now = Date.now();
    const at = Math.max(now, nextAt);
    nextAt = at + minIntervalMs;
    if (at > now) await sleep(at - now);
  };
}

/** List message ids matching a Gmail query, paginating up to `cap`. */
export async function listMessageIds(gmail: gmail_v1.Gmail, q: string, cap: number): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const res = await withRetry(() =>
      gmail.users.messages.list({
        userId: "me",
        q,
        maxResults: Math.min(100, cap - ids.length),
        pageToken,
      }),
    );
    for (const m of res.data.messages ?? []) if (m.id) ids.push(m.id);
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken && ids.length < cap);
  return ids;
}

/** Message ids added since `startHistoryId`. Throws with code 404 if the id expired. */
export async function listAddedSince(
  gmail: gmail_v1.Gmail,
  startHistoryId: string,
  cap: number,
): Promise<{ ids: string[]; historyId: string | null }> {
  const ids = new Set<string>();
  let pageToken: string | undefined;
  let historyId: string | null = null;
  do {
    const res = await withRetry(() =>
      gmail.users.history.list({
        userId: "me",
        startHistoryId,
        historyTypes: ["messageAdded"],
        pageToken,
        maxResults: 500,
      }),
    );
    historyId = res.data.historyId ?? historyId;
    for (const h of res.data.history ?? [])
      for (const a of h.messagesAdded ?? []) if (a.message?.id) ids.add(a.message.id);
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken && ids.size < cap);
  return { ids: [...ids].slice(0, cap), historyId };
}

export async function getProfileHistoryId(gmail: gmail_v1.Gmail): Promise<string | null> {
  const res = await withRetry(() => gmail.users.getProfile({ userId: "me" }));
  return res.data.historyId ?? null;
}

export type FetchOptions = { concurrency?: number; pace?: () => Promise<void>; retry?: RetryOptions };

/** Fetch full messages with small concurrency, paced and retried. Messages that 404 (deleted) are skipped. */
export async function fetchMessages(
  gmail: gmail_v1.Gmail,
  ids: string[],
  { concurrency = 3, pace, retry }: FetchOptions = {},
): Promise<ParsedMessage[]> {
  const results: (ParsedMessage | null)[] = new Array(ids.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const i = next++;
      try {
        const res = await withRetry(async () => {
          await pace?.();
          return gmail.users.messages.get({ userId: "me", id: ids[i], format: "full" });
        }, retry);
        results[i] = parseMessage(res.data);
      } catch (err) {
        if ((err as { code?: number }).code === 404) continue;
        throw err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
  return results.filter((m): m is ParsedMessage => m !== null);
}
