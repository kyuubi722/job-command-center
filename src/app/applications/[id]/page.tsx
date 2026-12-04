import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ApplicationDetail } from "@/components/application-detail";

export default function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-1 px-4 py-6 sm:px-8">
      <Link href="/" className="inline-flex w-fit items-center gap-1.5 rounded py-2 text-[13px] text-ink-2 hover:text-ink">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 6l-6 6 6 6" />
        </svg>
        Back to board
      </Link>
      <Suspense fallback={<p className="text-ink-3">Loading...</p>}>
        <Detail params={params} />
      </Suspense>
    </main>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/signin");
  return <ApplicationDetail userId={userId} id={id} inDrawer={false} />;
}
