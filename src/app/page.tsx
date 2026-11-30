import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isClassifierConfigured } from "@/lib/classify";
import { countUnclassified, daysSince, listApplicationsByStatus } from "@/lib/applications";
import { Board, type CardData } from "@/components/board";
import { AddApplication } from "@/components/add-application";
import { EmptyState } from "@/components/empty-state";
import { Drawer } from "@/components/drawer";
import { ApplicationDetail } from "@/components/application-detail";
import { STATUS_ORDER } from "@/components/status";

// The Board/Table toggle from the mockup is intentionally absent: there is no table view yet.
export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-6 sm:px-8">
      <Suspense fallback={<p className="text-ink-3">Loading applications...</p>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/signin");

  const { app } = await searchParams;
  const openId = typeof app === "string" && app.length > 0 && app.length <= 64 ? app : null;

  const [grouped, unclassified] = await Promise.all([listApplicationsByStatus(userId), countUnclassified(userId)]);
  const configured = isClassifierConfigured();
  const cards: CardData[] = STATUS_ORDER.flatMap((s) => grouped[s]).map((a) => {
    const last = a.lastEventAt ?? a.appliedAt ?? a.createdAt;
    return {
      id: a.id,
      company: a.company,
      role: a.role,
      status: a.status,
      manual: a.statusManuallySet,
      daysSince: daysSince(last),
    };
  });

  const total = cards.length;
  const count = (s: string) => cards.filter((c) => c.status === s).length;
  const active = count("APPLIED") + count("SCREENING") + count("INTERVIEW");
  const interviews = count("INTERVIEW");
  const responded = cards.filter((c) => c.status !== "APPLIED").length;
  const rate = total ? `${Math.round((responded / total) * 100)}%` : "-";

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <p className="min-w-56 flex-1 font-mono text-[13px] text-ink-2">
          {total === 0
            ? "No applications yet"
            : `${active} active · ${interviews} ${interviews === 1 ? "interview" : "interviews"} · ${rate} response`}
        </p>
        {/* With an empty board the empty state carries this message instead, so it is said once. */}
        {unclassified > 0 && total > 0 && (
          <p className="inline-flex items-center gap-2 rounded-full border border-warn-line bg-warn-bg px-3 py-1 text-[13px] font-medium text-warn-ink">
            {unclassified} synced {unclassified === 1 ? "email" : "emails"} waiting to be classified
            {!configured && " · Add an API key (Anthropic, Gemini or Groq) to .env to classify them"}
          </p>
        )}
        <AddApplication />
      </div>
      {total === 0 ? <EmptyState unclassified={unclassified} classifierConfigured={configured} /> : <Board cards={cards} />}
      {openId && (
        <Drawer key={openId}>
          <Suspense fallback={<p className="p-6 text-ink-3">Loading...</p>}>
            <ApplicationDetail userId={userId} id={openId} inDrawer />
          </Suspense>
        </Drawer>
      )}
    </>
  );
}
