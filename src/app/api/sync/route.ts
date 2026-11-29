import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { GoogleReauthRequiredError } from "@/lib/google";
import { syncUser, type SyncResult } from "@/lib/gmail/sync";

export const maxDuration = 300;

function isCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization");
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  let userIds: string[];
  if (isCron(req)) {
    const accounts = await prisma.account.findMany({
      where: { provider: "google" },
      select: { userId: true },
      distinct: ["userId"],
    });
    userIds = accounts.map((a) => a.userId);
  } else {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    userIds = [session.user.id];
  }

  const totals: SyncResult = { scanned: 0, stored: 0, skipped: 0 };
  const failures: { userId: string; error: string }[] = [];
  for (const userId of userIds) {
    try {
      const r = await syncUser(userId);
      totals.scanned += r.scanned;
      totals.stored += r.stored;
      totals.skipped += r.skipped;
    } catch (err) {
      if (err instanceof GoogleReauthRequiredError) {
        if (userIds.length === 1) return NextResponse.json({ reauth: true }, { status: 409 });
        failures.push({ userId, error: "reauth" });
      } else {
        if (userIds.length === 1) return NextResponse.json({ error: "sync failed" }, { status: 500 });
        failures.push({ userId, error: "sync failed" });
      }
    }
  }
  return NextResponse.json({ users: userIds.length, ...totals, failures });
}
