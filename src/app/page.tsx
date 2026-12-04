import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isClassifierConfigured } from "@/lib/classify";
import { countUnclassified, daysSince, listApplicationsByStatus } from "@/lib/applications";
import { TodayView, type CardData } from "@/components/today/today-view";
import { EmptyState } from "@/components/empty-state";
import { Drawer } from "@/components/drawer";
import { ApplicationDetail } from "@/components/application-detail";
import { STATUS_ORDER, summarize } from "@/components/status";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-8 px-5 pt-8 pb-28 md:gap-10 md:px-[clamp(20px,4vw,56px)] md:pt-10 md:pb-16">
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
  const { active, interviews, rate } = summarize(cards.map((c) => c.status));

  const note =
    unclassified > 0 && total > 0 ? (
      <p className="inline-flex items-center gap-2 self-start rounded-full border border-warn-line bg-warn-bg px-3 py-1 text-[13px] font-medium text-warn-ink">
        {unclassified} synced {unclassified === 1 ? "email" : "emails"} waiting to be classified
        {!configured && " · Add an API key (Anthropic, Gemini or Groq) to .env to classify them"}
      </p>
    ) : null;
  const dateLabel = new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const summary =
    total === 0
      ? "No applications yet"
      : `${active} active · ${interviews} ${interviews === 1 ? "interview" : "interviews"} · ${rate} response`;

  return (
    <>
      {total === 0 ? (
        <EmptyState unclassified={unclassified} classifierConfigured={configured} />
      ) : (
        <TodayView cards={cards} dateLabel={dateLabel} unclassifiedNote={note} summary={summary} />
      )}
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
