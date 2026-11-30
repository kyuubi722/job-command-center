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
