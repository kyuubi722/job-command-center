import Link from "next/link";
import { auth, signOut } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isClassifierConfigured } from "@/lib/classify";
import { SyncPill } from "@/components/sync-pill";
import { loadSenderRules } from "@/lib/sender-rules-store";
import { AccountMenu } from "@/components/account-menu";
import { NavLinks } from "@/components/shell/nav-links";

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/signin" });
}

/** App shell: sidebar on desktop, compact top bar plus bottom tab bar on phone. The sync pill must mount once (it owns the sync event). */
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
    <>
      <header className="flex items-center gap-3 border-b border-line bg-canvas px-4 py-2.5 md:sticky md:top-0 md:h-screen md:w-62 md:flex-none md:flex-col md:items-stretch md:gap-1 md:border-r md:border-b-0 md:px-4 md:py-6">
        <Link href="/" className="flex items-center gap-2.5 rounded-control font-display text-[17px] font-bold tracking-tight md:px-3 md:pb-6">
          <span aria-hidden className="inline-flex size-[22px] items-center justify-center rounded-md bg-accent text-accent-on">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </span>
          Command Center
        </Link>
        <NavLinks variant="side" />
        <div className="ml-auto flex min-w-0 items-center gap-2 md:mt-auto md:ml-0 md:flex-col md:items-stretch md:gap-2 md:border-t md:border-line md:pt-3">
          <SyncPill
            lastSyncedAt={sync?.lastSyncedAt?.toISOString() ?? null}
            lastError={sync?.lastError ?? null}
            classifierConfigured={isClassifierConfigured()}
          />
          <AccountMenu email={user.email ?? ""} signOutAction={signOutAction} senderRules={senderRules} />
        </div>
      </header>
      <NavLinks variant="tabs" />
    </>
  );
}
