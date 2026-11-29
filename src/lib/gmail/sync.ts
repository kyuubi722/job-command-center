import { google } from "googleapis";
import { prisma } from "@/lib/prisma";
import { getGoogleAuth } from "@/lib/google";
import { buildGmailQuery, matchJobEmail } from "./prefilter";
import { sanitizeEmail } from "./sanitize";
import {
  fetchMessages,
  getProfileHistoryId,
  listAddedSince,
  listMessageIds,
} from "./fetch";

export type SyncResult = { scanned: number; stored: number; skipped: number };
export type SyncOptions = { sinceDays?: number; maxMessages?: number; concurrency?: number };

const DEFAULTS = { sinceDays: 90, maxMessages: 500, concurrency: 5 };

export async function syncUser(userId: string, opts: SyncOptions = {}): Promise<SyncResult> {
  const { sinceDays, maxMessages, concurrency } = { ...DEFAULTS, ...opts };
  try {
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
      ids = await listMessageIds(gmail, buildGmailQuery({ sinceDays }), maxMessages);
    }

    // Skip messages we already hold.
    const existing = await prisma.inboxMessage.findMany({
      where: { gmailMessageId: { in: ids } },
      select: { gmailMessageId: true },
    });
    const have = new Set(existing.map((e) => e.gmailMessageId));
    const fresh = ids.filter((id) => !have.has(id));

    const messages = await fetchMessages(gmail, fresh, concurrency);
    const rows = [];
    for (const m of messages) {
      const matchReason = matchJobEmail({ from: m.from, subject: m.subject, snippet: m.snippet });
      if (!matchReason) continue;
      rows.push({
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
      });
    }
    const created = rows.length
      ? await prisma.inboxMessage.createMany({ data: rows, skipDuplicates: true })
      : { count: 0 };

    const data = { lastHistoryId: nextHistoryId, lastSyncedAt: new Date(), lastError: null };
    await prisma.syncState.upsert({ where: { userId }, create: { userId, ...data }, update: data });

    return { scanned: ids.length, stored: created.count, skipped: ids.length - created.count };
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
