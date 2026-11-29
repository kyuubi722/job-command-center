import Link from "next/link";
import { auth, signOut } from "@/lib/auth";
import { SyncButton } from "@/components/sync-button";

export async function Header() {
  const session = await auth();
  const email = session?.user?.email;
  return (
    <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="rounded font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
          Job Command Center
        </Link>
        <div className="ml-auto flex items-center gap-3">
          {session?.user && (
            <>
              <SyncButton />
              {email && (
                <span className="hidden max-w-[16rem] truncate text-sm text-zinc-600 sm:inline dark:text-zinc-400">
                  {email}
                </span>
              )}
              <form
                action={async () => {
                  "use server";
                  await signOut({ redirectTo: "/signin" });
                }}
              >
                <button type="submit" className="btn-secondary">
                  Sign out
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
