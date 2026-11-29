import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { daysSince, listApplicationsByStatus } from "@/lib/applications";
import { Board, type CardData } from "@/components/board";
import { AddApplicationForm } from "@/components/add-application-form";
import { STATUS_ORDER } from "@/components/status";

export default function Home() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading applications...</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/signin");

  const grouped = await listApplicationsByStatus(userId);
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
  const responded = cards.filter((c) => c.status !== "APPLIED").length;
  const rate = total ? `${Math.round((responded / total) * 100)}%` : "-";

  const stats = [
    ["Total", total],
    ["Active", active],
    ["Interviews", count("INTERVIEW")],
    ["Offers", count("OFFER")],
    ["Response rate", rate],
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <dt className="text-xs uppercase tracking-wide text-zinc-500">{label}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      {total === 0 && (
        <section className="rounded-lg border border-dashed border-zinc-300 p-6 dark:border-zinc-700">
          <h2 className="font-semibold">No applications yet</h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Applications appear here after you sync Gmail: use the Sync Gmail button above. If you
            applied somewhere that never sent an email, add it by hand.
          </p>
        </section>
      )}

      <AddApplicationForm />
      <Board cards={cards} />
    </div>
  );
}
