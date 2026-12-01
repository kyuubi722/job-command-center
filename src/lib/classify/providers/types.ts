import Anthropic from "@anthropic-ai/sdk";
import type { EmailInput } from "../prompt";
import { InvalidClassificationError } from "../schema";

export type Env = Record<string, string | undefined>;

export const DEFAULT_TIMEOUT_MS = 30_000;

/** One LLM backend. `classify` returns the raw parsed JSON; the chain validates it. */
export interface ClassifierProvider {
  readonly name: string;
  readonly model: string;
  isConfigured(): boolean;
  classify(email: EmailInput): Promise<unknown>;
}

/** A provider failure with a reason that is safe to log: never email content, never keys. */
export class ProviderError extends Error {}

export const DEFAULT_RATE_LIMIT_WAIT_MS = 10_000;

/** A 429. `waitMs` is how long the provider asked us to wait (or the default when it did not say). */
export class RateLimitError extends ProviderError {
  constructor(readonly waitMs: number) {
    super("HTTP 429");
  }
}

/** Parses Groq-style durations such as "7.66s", "2m59.56s", "1h2m" or "250ms" to ms; null if unparseable. */
export function parseDurationMs(value: string | null | undefined): number | null {
  const text = value?.trim();
  if (!text || !/^(?:\d+(?:\.\d+)?(?:ms|h|m|s))+$/.test(text)) return null;
  const unit = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 } as const;
  let total = 0;
  for (const [, n, u] of text.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) total += Number(n) * unit[u as keyof typeof unit];
  return Math.round(total);
}

/**
 * Wait requested by a 429: `retry-after` (seconds or HTTP date), else the token reset (or the request reset
 * when no requests remain), else the default.
 */
export function rateLimitWaitMs(headers: Headers, now = Date.now()): number {
  const retryAfter = headers.get("retry-after")?.trim();
  if (retryAfter) {
    if (/^\d+(?:\.\d+)?$/.test(retryAfter)) return Math.round(Number(retryAfter) * 1000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.max(0, date - now);
  }
  const out = headers.get("x-ratelimit-remaining-requests")?.trim() === "0";
  const reset = out
    ? (parseDurationMs(headers.get("x-ratelimit-reset-requests")) ?? parseDurationMs(headers.get("x-ratelimit-reset-tokens")))
    : (parseDurationMs(headers.get("x-ratelimit-reset-tokens")) ?? parseDurationMs(headers.get("x-ratelimit-reset-requests")));
  return reset ?? DEFAULT_RATE_LIMIT_WAIT_MS;
}

export function timeoutMs(env: Env): number {
  const n = Number(env.CLASSIFIER_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

/** Short, content-free description of why a provider call failed. */
export function describeFailure(err: unknown): string {
  if (err instanceof ProviderError) return err.message;
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (err instanceof Anthropic.APIError && typeof err.status === "number") return `HTTP ${err.status}`;
  if (err instanceof Anthropic.APIConnectionError) return "network error";
  if (err instanceof InvalidClassificationError) return `invalid output: ${err.message.slice(0, 120)}`;
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") return "timeout";
    return `network error (${err.name})`;
  }
  return "unknown error";
}

export function parseJsonOutput(text: string): unknown {
  // json_object mode can still wrap the object in a markdown fence.
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(stripped);
  } catch {
    throw new ProviderError("invalid JSON");
  }
}
