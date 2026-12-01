import { google } from "googleapis";
import { prisma } from "@/lib/prisma";
import { getGoogleAuth } from "@/lib/google";
import { buildGmailQuery, matchJobEmail } from "./prefilter";
import { sanitizeEmail } from "./sanitize";
import { importEnvIgnoreSenders, loadSenderRules } from "@/lib/sender-rules-store";
import type { SenderRules } from "@/lib/sender-rules";
import {
  createPacer,
  fetchMessages,
  getProfileHistoryId,
  listAddedSince,
  listMessageIds,
  type ParsedMessage,
} from "./fetch";

export type SyncResult = { scanned: number; stored: number; skipped: number };
export type SyncOptions = {
  sinceDays?: number;
  maxMessages?: number;
  concurrency?: number;
  /** Gmail quota units we allow ourselves per minute; messages.get costs 5. */
  unitsPerMinute?: number;
};

const DEFAULTS = { sinceDays: 90, maxMessages: 500, concurrency: 3, unitsPerMinute: 3000 };
const GET_COST_UNITS = 5;
// Saving per batch means a failure keeps earlier batches, and the next sync skips them.
const BATCH_SIZE = 50;

function toRow(userId: string, m: ParsedMessage, rules: SenderRules) {
  const matchReason = matchJobEmail({ from: m.from, subject: m.subject, snippet: m.snippet, rules });
  if (!matchReason) return null;
  return {
    userId,
    gmailMessageId: m.gmailMessageId,
    threadId: m.threadId,
    fromAddress: m.fromAddress,
    fromName: m.fromName,
    subject: m.subject,
    receivedAt: m.receivedAt,
    snippet: m.snippet,
    bodyText: sanitizeEmail({ html: m.html, text: m.text }),
    labelIds: m.labelIds,
    matchReason,
  };
}

export async function syncUser(userId: string, opts: SyncOptions = {}): Promise<SyncResult> {
  const { sinceDays, maxMessages, concurrency, unitsPerMinute } = { ...DEFAULTS, ...opts };
  try {
    await importEnvIgnoreSenders(userId);
    const rules = await loadSenderRules(userId);
    const auth = await getGoogleAuth(userId);
    const gmail = google.gmail({ version: "v1", auth });
    const state = await prisma.syncState.findUnique({ where: { userId } });

    // Record the profile historyId before listing so nothing arriving mid-sync is missed.
    const profileHistoryId = await getProfileHistoryId(gmail);
    let ids: string[] | null = null;
    let nextHistoryId = profileHistoryId;

    if (state?.lastHistoryId) {
      try {
        const r = await listAddedSince(gmail, state.lastHistoryId, maxMessages);
        ids = r.ids;
        nextHistoryId = r.historyId ?? profileHistoryId;
      } catch (err) {
        if ((err as { code?: number }).code !== 404) throw err;
        ids = null; // history expired: fall back to a query sync
      }
    }
    if (ids === null) {
      ids = await listMessageIds(gmail, buildGmailQuery({ sinceDays, rules }), maxMessages);
    }

    // Skip messages we already hold.
    const existing = await prisma.inboxMessage.findMany({
      where: { gmailMessageId: { in: ids } },
      select: { gmailMessageId: true },
    });
    const have = new Set(existing.map((e) => e.gmailMessageId));
    const fresh = ids.filter((id) => !have.has(id));

    const pace = createPacer((60_000 * GET_COST_UNITS) / unitsPerMinute);
    let stored = 0;
    for (let i = 0; i < fresh.length; i += BATCH_SIZE) {
      const messages = await fetchMessages(gmail, fresh.slice(i, i + BATCH_SIZE), { concurrency, pace });
      const rows = messages.map((m) => toRow(userId, m, rules)).filter((r) => r !== null);
      if (rows.length) {
        stored += (await prisma.inboxMessage.createMany({ data: rows, skipDuplicates: true })).count;
      }
    }

    // Only a complete run advances the history marker, so an interrupted sync re-lists and resumes.
    const data = { lastHistoryId: nextHistoryId, lastSyncedAt: new Date(), lastError: null };
    await prisma.syncState.upsert({ where: { userId }, create: { userId, ...data }, update: data });

    return { scanned: ids.length, stored, skipped: ids.length - stored };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.syncState
      .upsert({
        where: { userId },
        create: { userId, lastError: message.slice(0, 500) },
        update: { lastError: message.slice(0, 500) },
      })
      .catch(() => {});
    throw err;
  }
}
