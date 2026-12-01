import Link from "next/link";
import { auth, signOut } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isClassifierConfigured } from "@/lib/classify";
import { SyncPill } from "@/components/sync-pill";
import { loadSenderRules } from "@/lib/sender-rules-store";
import { AccountMenu } from "@/components/account-menu";

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/signin" });
}

export async function Header() {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) return null;
  const sync = await prisma.syncState.findUnique({
    where: { userId: user.id },
    select: { lastSyncedAt: true, lastError: true },
  });
  const senderRules = await loadSenderRules(user.id);
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-4 px-4 py-3.5 sm:px-8">
        <Link href="/" className="rounded font-display text-xl font-semibold tracking-tight">
          Job Command Center
        </Link>
        <div className="ml-auto flex items-center gap-4">
          <SyncPill
            lastSyncedAt={sync?.lastSyncedAt?.toISOString() ?? null}
            lastError={sync?.lastError ?? null}
            classifierConfigured={isClassifierConfigured()}
          />
          <AccountMenu email={user.email ?? ""} signOutAction={signOutAction} senderRules={senderRules} />
        </div>
      </div>
    </header>
  );
}
