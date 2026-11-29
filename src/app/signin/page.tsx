import { Suspense } from "react";
import { signIn } from "@/lib/auth";

type SearchParams = Promise<{ error?: string }>;

// Reading searchParams is request-time data; under cacheComponents it must sit inside <Suspense>
// so the rest of the page can still be prerendered.
async function SignInError({ searchParams }: { searchParams: SearchParams }) {
  const { error } = await searchParams;
  if (!error) return null;
  return (
    <p role="alert" className="mt-4 rounded bg-red-50 p-3 text-sm text-red-700">
      {error === "AccessDenied"
        ? "That Google account isn't allowed to use this app."
        : "Sign-in failed. Please try again."}
    </p>
  );
}

export default function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-zinc-900">Job Command Center</h1>
        <p className="mt-1 text-sm text-zinc-600">Sign in to continue.</p>
        <Suspense fallback={null}>
          <SignInError searchParams={searchParams} />
        </Suspense>
        <form
          className="mt-6"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <button
            type="submit"
            className="w-full rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
          >
            Sign in with Google
          </button>
        </form>
      </div>
    </main>
  );
}
