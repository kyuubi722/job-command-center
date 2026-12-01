import { prisma } from "@/lib/prisma";
import type { SenderRuleKind as DbKind } from "@/generated/prisma/client";
import {
  MAX_RULES_PER_LIST,
  parsePatternList,
  validatePattern,
  type SenderRuleKind,
  type SenderRules,
} from "@/lib/sender-rules";

export type RuleResult = { ok: true; rules: SenderRules } | { ok: false; error: string };

export async function loadSenderRules(userId: string): Promise<SenderRules> {
  const rows = await prisma.senderRule.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { kind: true, pattern: true },
  });
  return {
    watch: rows.filter((r) => r.kind === "WATCH").map((r) => r.pattern),
    ignore: rows.filter((r) => r.kind === "IGNORE").map((r) => r.pattern),
  };
}

/** Any change clears the history marker so the next sync is a full query sync that sees older mail. */
function resetHistory(userId: string) {
  return prisma.syncState.upsert({
    where: { userId },
    create: { userId, lastHistoryId: null },
    update: { lastHistoryId: null },
  });
}

const OTHER: Record<SenderRuleKind, SenderRuleKind> = { WATCH: "IGNORE", IGNORE: "WATCH" };

/**
 * Adds a pattern to one list. A pattern lives on one list only, so adding it here removes it from the other.
 * Existing InboxMessages and Applications are never touched.
 */
export async function addSenderRule(userId: string, kind: SenderRuleKind, raw: unknown): Promise<RuleResult> {
  const v = validatePattern(raw);
  if (!v.ok) return v;
  const error = await prisma.$transaction(async (tx) => {
    const exists = await tx.senderRule.findUnique({
      where: { userId_kind_pattern: { userId, kind: kind as DbKind, pattern: v.pattern } },
      select: { id: true },
    });
    if (exists) return null; // already there: nothing to change
    if ((await tx.senderRule.count({ where: { userId, kind: kind as DbKind } })) >= MAX_RULES_PER_LIST) {
      return `You can have up to ${MAX_RULES_PER_LIST} entries in this list. Remove one first.`;
    }
    await tx.senderRule.deleteMany({ where: { userId, kind: OTHER[kind] as DbKind, pattern: v.pattern } });
    await tx.senderRule.create({ data: { userId, kind: kind as DbKind, pattern: v.pattern } });
    await tx.syncState.upsert({
      where: { userId },
      create: { userId, lastHistoryId: null },
      update: { lastHistoryId: null },
    });
    return null;
  });
  if (error) return { ok: false, error };
  return { ok: true, rules: await loadSenderRules(userId) };
}

export async function removeSenderRule(userId: string, kind: SenderRuleKind, raw: unknown): Promise<RuleResult> {
  const v = validatePattern(raw);
  if (!v.ok) return v;
  const { count } = await prisma.senderRule.deleteMany({ where: { userId, kind: kind as DbKind, pattern: v.pattern } });
  if (count > 0) await resetHistory(userId);
  return { ok: true, rules: await loadSenderRules(userId) };
}

/**
 * One-time import of the deprecated IGNORE_SENDERS env var: only when set and the user has no IGNORE rules yet.
 * Returns the number of rules imported.
 */
export async function importEnvIgnoreSenders(userId: string, raw = process.env.IGNORE_SENDERS): Promise<number> {
  const patterns = parsePatternList(raw);
  if (!patterns.length) return 0;
  if ((await prisma.senderRule.count({ where: { userId, kind: "IGNORE" } })) > 0) return 0;
  const { count } = await prisma.senderRule.createMany({
    data: patterns.map((pattern) => ({ userId, kind: "IGNORE" as const, pattern })),
    skipDuplicates: true,
  });
  console.log(`[sync] Imported ${count} IGNORE_SENDERS entries as Ignore rules (env var is deprecated; manage them under Sources).`);
  return count;
}
