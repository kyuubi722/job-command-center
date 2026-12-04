import { Suspense } from "react";
import { signIn } from "@/lib/auth";

type SearchParams = Promise<{ error?: string }>;

// Reading searchParams is request-time data; under cacheComponents it must sit inside <Suspense>
// so the rest of the page can still be prerendered.
async function SignInError({ searchParams }: { searchParams: SearchParams }) {
  const { error } = await searchParams;
  if (!error) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-card border border-danger-line bg-danger-bg px-3.5 py-3 leading-snug text-danger-ink"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-px flex-none">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16.5v.01" />
      </svg>
      <span>
        {error === "AccessDenied"
          ? "This Google account isn't on the access list. Sign in with the account you were invited with."
          : "Sign-in failed. Please try again."}
      </span>
    </div>
  );
}

function Tick() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-0.5 flex-none text-ok-light">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function Cross() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden className="mt-0.5 flex-none text-danger">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export default function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex min-h-screen flex-1 items-center justify-center bg-canvas px-5 py-12">
      <main className="flex w-full max-w-5xl flex-wrap items-center gap-12">
        <div className="flex min-w-0 flex-1 basis-96 flex-col items-start gap-5">
          <p className="font-display text-[17px] font-bold">Job Command Center</p>
          <h1 className="font-display text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl">
            Your job search, sorted from your inbox.
          </h1>
          <p className="max-w-md text-base leading-relaxed text-ink-2">
            Track every application, straight from your inbox.
          </p>
          <form
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: "/" });
            }}
          >
            <button
              type="submit"
              className="flex h-12 cursor-pointer items-center justify-center gap-3 rounded-control bg-ink px-5 font-semibold text-canvas hover:opacity-90"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                <path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.2-4.8 3.2-8z" />
                <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.3 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.6H2.1v2.8A11 11 0 0 0 12 23z" />
                <path fill="#FBBC05" d="M5.8 14.1a6.600 6.600 0 0 1 0-4.200V7.100H2.100a11 11 0 0 0 0 9.800z" />
                <path fill="#EA4335" d="M12 5.4c1.600 0 3.100.6 4.200 1.700l3.200-3.200A11 11 0 0 0 2.100 7.100l3.700 2.800C6.700 7.300 9.100 5.400 12 5.400z" />
              </svg>
              Continue with Google
            </button>
          </form>
          <div className="w-full max-w-md">
            <Suspense fallback={null}>
              <SignInError searchParams={searchParams} />
            </Suspense>
          </div>
        </div>
        <section aria-labelledby="perm-h" className="flex min-w-0 flex-1 basis-80 flex-col gap-5 rounded-card border border-line bg-surface p-7">
          <h2 id="perm-h" className="font-display text-lg font-semibold">What Gmail access means</h2>
          <div className="flex flex-col gap-2.5">
            <h3 className="font-mono text-[11px] font-medium tracking-wider text-ok-light uppercase">We read</h3>
            <ul className="flex flex-col gap-2.5 leading-snug">
              <li className="flex gap-2.5"><Tick />Gmail, read-only, searched for job-application emails</li>
            </ul>
          </div>
          <div className="h-px bg-line" />
          <div className="flex flex-col gap-2.5">
            <h3 className="font-mono text-[11px] font-medium tracking-wider text-danger uppercase">We never</h3>
            <ul className="flex flex-col gap-2.5 leading-snug">
              <li className="flex gap-2.5"><Cross />Send, delete or change email</li>
            </ul>
          </div>
          <p className="text-[13px] leading-normal text-ink-2">Google grants read-only Gmail access. The app only searches for application emails and never sends or changes anything.</p>
        </section>
      </main>
    </div>
  );
}
