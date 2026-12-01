import type { EmailInput } from "./prompt";
import { chainNames, configuredChain, allProviders, type ClassifierProvider } from "./providers";
import { describeFailure, RateLimitError } from "./providers/types";
import { validateClassification, type Classification } from "./schema";

export { DEFAULT_ANTHROPIC_MODEL as DEFAULT_CLASSIFIER_MODEL } from "./providers/anthropic";

export type ClassifyOutcome = { classification: Classification; provider: string; model: string };

export class AllProvidersFailedError extends Error {
  constructor(readonly failures: { provider: string; reason: string; rateLimited?: boolean }[]) {
    super(
      failures.length === 0
        ? "no classifier provider is configured"
        : `all classifier providers failed: ${failures.map((f) => `${f.provider}: ${f.reason}`).join("; ")}`,
    );
  }
}

/** True when every provider failed because of a rate limit, so retrying right away cannot help. */
export function isRateLimited(err: unknown): boolean {
  return err instanceof AllProvidersFailedError && err.failures.length > 0 && err.failures.every((f) => f.rateLimited);
}

export const MAX_RATE_LIMIT_RETRIES = 3;
export const DEFAULT_MAX_RATE_WAIT_MS = 60_000;

export type ClassifyOptions = {
  /** Longest 429 wait worth sitting out; longer ones fall through to the next provider. */
  maxRateWaitMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

function maxRateWaitMs(env: Record<string, string | undefined> = process.env): number {
  const raw = env.CLASSIFIER_MAX_RATE_WAIT_MS?.trim();
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_MAX_RATE_WAIT_MS;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Tries each provider in order and returns the first result that passes validateClassification.
 * Any failure (network, timeout, 429/5xx, auth, refusal, max_tokens, bad JSON, bad shape) moves on.
 * A RateLimitError whose wait fits under the cap (CLASSIFIER_MAX_RATE_WAIT_MS, default 60s) is waited out
 * and retried on the same provider, up to 3 times; otherwise the chain moves on.
 * `providers` overrides the env-driven chain (tests, eval --provider).
 */
export async function classifyEmail(
  email: EmailInput,
  providers: ClassifierProvider[] = configuredChain(),
  opts: ClassifyOptions = {},
): Promise<ClassifyOutcome> {
  const failures: { provider: string; reason: string; rateLimited?: boolean }[] = [];
  const cap = opts.maxRateWaitMs ?? maxRateWaitMs();
  const sleep = opts.sleep ?? defaultSleep;
  for (const [i, p] of providers.entries()) {
    let retries = 0;
    for (;;) {
      try {
        const classification = validateClassification(await p.classify(email));
        return { classification, provider: p.name, model: p.model };
      } catch (err) {
        if (err instanceof RateLimitError && err.waitMs <= cap && retries < MAX_RATE_LIMIT_RETRIES) {
          retries++;
          console.warn(`classifier: ${p.name} rate limited; waiting ${err.waitMs}ms (retry ${retries}/${MAX_RATE_LIMIT_RETRIES})`);
          await sleep(err.waitMs + Math.floor(Math.random() * 500));
          continue;
        }
        failures.push({ provider: p.name, reason: describeFailure(err), rateLimited: err instanceof RateLimitError });
        break;
      }
    }
    const next = providers[i + 1];
    if (next) console.warn(`classifier: ${p.name} failed (${failures[failures.length - 1].reason}); falling back to ${next.name}`);
  }
  throw new AllProvidersFailedError(failures);
}

/** A single configured provider by name, for the eval script. */
export function singleProvider(name: string, env: Record<string, string | undefined> = process.env): ClassifierProvider {
  const p = allProviders(env)[name];
  if (!p) throw new Error(`unknown provider "${name}" (expected one of: ${chainNames({ CLASSIFIER_CHAIN: "anthropic,gemini,groq" }).join(", ")})`);
  if (!p.isConfigured()) throw new Error(`provider "${name}" is not configured`);
  return p;
}
