import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ApplicationDetail } from "@/components/application-detail";

export default function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-6 sm:px-8">
      <Link href="/" className="w-fit rounded text-[13px] font-medium text-accent-ink hover:underline">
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
  return (
    <div className="rounded-card border border-line bg-surface shadow-card">
      <ApplicationDetail userId={userId} id={id} inDrawer={false} />
    </div>
  );
}
