import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isCron } from "@/lib/cron-auth";
import { prisma } from "@/lib/prisma";
import { parseLimit } from "@/lib/classify/limit";
import { classifyPending, isClassifierConfigured, type ClassifyResult } from "@/lib/classify";

export const maxDuration = 300;

/** Classifies stored InboxMessages. Separate from /api/sync so it can be re-run without touching Gmail. */
export async function POST(req: Request) {
  const cron = isCron(req);
  if (!cron) {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Checked after auth so unauthenticated callers learn nothing about configuration.
  if (!isClassifierConfigured()) {
    return NextResponse.json({ error: "classifier_not_configured" }, { status: 503 });
  }

  // Optional batch size (JSON body or ?limit=); cron calls without one keep the default.
  const body = (await req.json().catch(() => null)) as { limit?: unknown } | null;
  const limit = parseLimit(body?.limit) ?? parseLimit(new URL(req.url).searchParams.get("limit"));

  let userIds: string[];
  if (cron) {
    const users = await prisma.inboxMessage.findMany({
      where: { processedAt: null },
      select: { userId: true },
      distinct: ["userId"],
    });
    userIds = users.map((u) => u.userId);
  } else {
    const session = await auth();
    userIds = [session!.user!.id!];
  }

  const totals: ClassifyResult = { classified: 0, updated: 0, created: 0, unrelated: 0, unmatched: 0, failed: 0, deferred: 0 };
  let remaining = 0;
  for (const userId of userIds) {
    const r = await classifyPending(userId, { limit });
    for (const k of Object.keys(totals) as (keyof ClassifyResult)[]) totals[k] += r[k];
    remaining += await prisma.inboxMessage.count({ where: { userId, processedAt: null } });
  }
  return NextResponse.json({ users: userIds.length, ...totals, remaining });
}
