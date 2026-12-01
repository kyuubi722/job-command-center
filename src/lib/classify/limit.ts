export const MAX_CLASSIFY_LIMIT = 20;

/** Parses an optional batch size from a body or query value: integers clamped to 1..20, anything else means "no limit given". */
export function parseLimit(raw: unknown): number | undefined {
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (typeof n !== "number" || !Number.isFinite(n)) return undefined;
  return Math.min(MAX_CLASSIFY_LIMIT, Math.max(1, Math.trunc(n)));
}
