import { configuredChain } from "./providers";

/** True when at least one provider in CLASSIFIER_CHAIN has credentials. Never returns the values. */
export function isClassifierConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return configuredChain(env).length > 0;
}
