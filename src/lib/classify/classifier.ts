import type { EmailInput } from "./prompt";
import { chainNames, configuredChain, allProviders, type ClassifierProvider } from "./providers";
import { describeFailure } from "./providers/types";
import { validateClassification, type Classification } from "./schema";

export { DEFAULT_ANTHROPIC_MODEL as DEFAULT_CLASSIFIER_MODEL } from "./providers/anthropic";

export type ClassifyOutcome = { classification: Classification; provider: string; model: string };

export class AllProvidersFailedError extends Error {
  constructor(readonly failures: { provider: string; reason: string }[]) {
    super(
      failures.length === 0
        ? "no classifier provider is configured"
        : `all classifier providers failed: ${failures.map((f) => `${f.provider}: ${f.reason}`).join("; ")}`,
    );
  }
}

/**
 * Tries each provider in order and returns the first result that passes validateClassification.
 * Any failure (network, timeout, 429/5xx, auth, refusal, max_tokens, bad JSON, bad shape) moves on.
 * `providers` overrides the env-driven chain (tests, eval --provider).
 */
export async function classifyEmail(email: EmailInput, providers: ClassifierProvider[] = configuredChain()): Promise<ClassifyOutcome> {
  const failures: { provider: string; reason: string }[] = [];
  for (const [i, p] of providers.entries()) {
    try {
      const classification = validateClassification(await p.classify(email));
      return { classification, provider: p.name, model: p.model };
    } catch (err) {
      const reason = describeFailure(err);
      failures.push({ provider: p.name, reason });
      const next = providers[i + 1];
      if (next) console.warn(`classifier: ${p.name} failed (${reason}); falling back to ${next.name}`);
    }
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
