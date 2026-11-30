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
          ? "This Google account isn't allowed. Try a different account."
          : "Sign-in failed. Please try again."}
      </span>
    </div>
  );
}

export default function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex min-h-screen flex-1 items-center justify-center bg-sunken p-8">
      <div className="flex w-full max-w-[400px] flex-col gap-4">
        <main className="flex flex-col items-center gap-3 rounded-card border border-line bg-surface px-8 py-10 text-center shadow-panel">
          <h1 className="font-display text-[28px] font-semibold tracking-tight">Job Command Center</h1>
          <p className="mb-4 leading-normal text-ink-3">Track every application, straight from your inbox.</p>
          <form
            className="w-full"
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: "/" });
            }}
          >
            <button
              type="submit"
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-control border border-line-strong bg-surface font-medium hover:bg-sunken"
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
          <p className="mt-2 text-xs text-ink-3">We only read job-related emails. Nothing is sent or changed.</p>
        </main>
        <Suspense fallback={null}>
          <SignInError searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
