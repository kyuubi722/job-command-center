/** True when an Anthropic credential is present (the SDK reads either variable). Never returns the value. */
export function isClassifierConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.ANTHROPIC_API_KEY?.trim() || env.ANTHROPIC_AUTH_TOKEN?.trim());
}
