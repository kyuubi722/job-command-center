/** User-editable sender lists: pattern validation and matching. Pure, no I/O. */

export const MAX_RULES_PER_LIST = 30;
export const MAX_PATTERN_LENGTH = 64; // keeps 30+30 rules inside the Gmail query length budget

export type SenderRuleKind = "WATCH" | "IGNORE";
export type SenderRules = { watch: string[]; ignore: string[] };
export const NO_RULES: SenderRules = { watch: [], ignore: [] };

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const DOMAIN = `${LABEL}(?:\\.${LABEL})*\\.[a-z]{2,24}`;
const ADDRESS_RE = new RegExp(`^[a-z0-9][a-z0-9._%+'-]*@${DOMAIN}$`);
const DOMAIN_RE = new RegExp(`^@${DOMAIN}$`);

export const INVALID_PATTERN_MESSAGE =
  "Enter an email address like name@example.com, or a whole domain like @example.com.";

export type PatternResult = { ok: true; pattern: string } | { ok: false; error: string };

/** Lower-cases and trims, then accepts only `name@domain.tld` or `@domain.tld`. */
export function validatePattern(raw: unknown): PatternResult {
  const pattern = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!pattern) return { ok: false, error: "Enter an email address or domain." };
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return { ok: false, error: `Too long (max ${MAX_PATTERN_LENGTH} characters).` };
  }
  if (!ADDRESS_RE.test(pattern) && !DOMAIN_RE.test(pattern)) return { ok: false, error: INVALID_PATTERN_MESSAGE };
  return { ok: true, pattern };
}

/** Parses a comma-separated list (the deprecated IGNORE_SENDERS env var), dropping invalid and duplicate entries. */
export function parsePatternList(raw: string | undefined): string[] {
  const out = new Set<string>();
  for (const part of (raw ?? "").split(",")) {
    const r = validatePattern(part);
    if (r.ok) out.add(r.pattern);
  }
  return [...out].slice(0, MAX_RULES_PER_LIST);
}

/** The bare address from a From header ("Name <a@b.c>" or "a@b.c"), lower-cased. */
export function senderAddress(from: string): string {
  return (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
}

export function senderDomain(from: string): string {
  const m = from.match(/@([^>\s]+)/);
  return (m?.[1] ?? "").toLowerCase().replace(/[>"']+$/, "");
}

export function domainMatches(domain: string, base: string): boolean {
  return domain === base || domain.endsWith(`.${base}`);
}

/** An exact address matches itself only; "@domain" matches the domain and its subdomains, never look-alikes. */
export function matchesPattern(from: string, pattern: string): boolean {
  return pattern.startsWith("@")
    ? domainMatches(senderDomain(from), pattern.slice(1))
    : senderAddress(from) === pattern;
}

export function firstMatchingPattern(from: string, patterns: string[]): string | null {
  return patterns.find((p) => matchesPattern(from, p)) ?? null;
}
