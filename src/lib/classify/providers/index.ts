import { createAnthropicProvider } from "./anthropic";
import { createGeminiProvider, createGroqProvider } from "./openai-compatible";
import type { ClassifierProvider, Env } from "./types";

export const DEFAULT_CHAIN = "anthropic,gemini,groq";

export function allProviders(env: Env = process.env): Record<string, ClassifierProvider> {
  return {
    anthropic: createAnthropicProvider(env),
    gemini: createGeminiProvider(env),
    groq: createGroqProvider(env),
  };
}

/** Provider names from CLASSIFIER_CHAIN (default anthropic,gemini,groq); unknown names are dropped. */
export function chainNames(env: Env = process.env): string[] {
  const raw = env.CLASSIFIER_CHAIN?.trim() || DEFAULT_CHAIN;
  const known = new Set(Object.keys(allProviders(env)));
  const names = raw.split(",").map((n) => n.trim().toLowerCase()).filter((n) => known.has(n));
  return [...new Set(names)];
}

/** The configured providers of the chain, in order. */
export function configuredChain(env: Env = process.env): ClassifierProvider[] {
  const all = allProviders(env);
  return chainNames(env).map((n) => all[n]).filter((p) => p.isConfigured());
}

export type { ClassifierProvider } from "./types";
