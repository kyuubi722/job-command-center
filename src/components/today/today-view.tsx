"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import type { ApplicationStatus } from "@/generated/prisma/client";
import { moveApplication } from "@/app/actions";
import { AddApplication } from "@/components/add-application";
import { useSyncPhase } from "@/components/sync-pill";
import {
  FOLLOW_UP_AFTER_DAYS,
  PROGRESS_STEPS,
  STATUS_LABEL,
  STATUS_ORDER,
  STATUS_TEXT,
  ageLabel,
  needsFollowUp,
} from "@/components/status";

export type CardData = {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  manual: boolean;
  daysSince: number;
};

type Filter = "Active" | ApplicationStatus | "Closed";
const FILTERS: { key: Filter; label: string; dot: string }[] = [
  { key: "Active", label: "Active", dot: "bg-ink" },
  { key: "APPLIED", label: "Applied", dot: "bg-status-applied" },
  { key: "SCREENING", label: "Screening", dot: "bg-status-screening" },
  { key: "INTERVIEW", label: "Interview", dot: "bg-status-interview" },
  { key: "OFFER", label: "Offer", dot: "bg-status-offer" },
  { key: "TALENT_NETWORK", label: "Talent network", dot: "bg-status-talent-network" },
  { key: "Closed", label: "Closed", dot: "bg-status-rejected" },
];
const isClosed = (s: ApplicationStatus) => s === "REJECTED" || s === "GHOSTED";
const matches = (f: Filter, s: ApplicationStatus) =>
  f === "Active" ? s !== "TALENT_NETWORK" && !isClosed(s) : f === "Closed" ? isClosed(s) : s === f;

const btn =
  "inline-flex h-9 items-center rounded-control border border-line-strong px-3.5 text-[13px] font-medium whitespace-nowrap hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent";

export function TodayView({
  cards,
  dateLabel,
  unclassifiedNote,
  summary,
}: {
  cards: CardData[];
  dateLabel: string;
  unclassifiedNote: React.ReactNode;
  summary: string;
}) {
  const [optimistic, setOptimistic] = useOptimistic(
    cards,
    (state, move: { id: string; status: ApplicationStatus }) =>
      state.map((c) => (c.id === move.id ? { ...c, status: move.status, manual: true } : c)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("Active");
  const phase = useSyncPhase();

  function move(id: string, status: ApplicationStatus) {
    const card = cards.find((c) => c.id === id);
    if (!card || card.status === status) return;
    setError(null);
    startTransition(async () => {
      setOptimistic({ id, status });
      try {
        const res = await moveApplication(id, status);
        if (!res.ok) setError(res.error);
      } catch {
        setError("Could not move the application.");
      }
    });
  }

  const followUps = optimistic.filter((c) => needsFollowUp(c.status, c.daysSince));
  const visible = optimistic.filter((c) => matches(filter, c.status));
  const headline = followUps.length
    ? `${followUps.length} ${followUps.length === 1 ? "thing needs" : "things need"} you today`
    : "You’re clear for today";

  return (
    <>
      {phase === "reauth" && (
        <div role="alert" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-card border border-warn-line bg-warn-bg p-5">
          <div className="min-w-60 flex-1">
            <p className="font-semibold text-warn-ink">Gmail access expired</p>
            <p className="mt-0.5 leading-normal text-ink-2">
              We can’t see new emails until you reconnect. Your pipeline and notes are safe.
            </p>
          </div>
          <Link href="/signin" className="inline-flex h-10 items-center rounded-control bg-warn-ink px-4 font-semibold text-warn-bg">
            Reconnect
          </Link>
        </div>
      )}

      <header className="flex flex-wrap items-end gap-4">
        <div className="min-w-64 flex-1">
          <p className="font-mono text-xs tracking-wider text-ink-2 uppercase">{dateLabel}</p>
          <h1 className="mt-1.5 font-display text-[28px] leading-[1.1] font-semibold tracking-tight text-balance md:text-[40px]">
            {headline}
          </h1>
          <p className="mt-2 font-mono text-[13px] text-ink-2">{summary}</p>
        </div>
        {/* Skeleton: Sync review is not implemented yet, so no count and no action. */}
        <button
          type="button"
          aria-disabled="true"
          className="inline-flex h-11 cursor-not-allowed items-center gap-2.5 rounded-[10px] border border-line-strong bg-sunken px-4 font-medium"
        >
          <span aria-hidden className="size-2 rounded-full bg-ink" />
          Review changes from Gmail
        </button>
      </header>
      {unclassifiedNote}

      <section aria-labelledby="moves-h" className="flex flex-col gap-4">
        <h2 id="moves-h" className="font-display text-[15px] font-semibold text-ink-2">Next moves</h2>
        {followUps.length === 0 ? (
          <p className="rounded-card border border-line bg-surface px-5 py-6 text-ink-2">
            Nothing needs a nudge right now. We’ll flag applications that go quiet for {FOLLOW_UP_AFTER_DAYS} days.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            <h3 className="font-mono text-xs font-medium tracking-wider text-warn-ink uppercase">
              Needs you now · {followUps.length}
            </h3>
            <ol className="flex flex-col overflow-hidden rounded-card border border-warn-line bg-surface">
              {followUps.map((c, i) => (
                <li key={c.id} className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 hover:bg-hover ${i ? "border-t border-line" : ""}`}>
                  {/* Skeleton: marking a move done is not implemented. */}
                  <button
                    type="button"
                    disabled
                    aria-label={`Mark done: Follow up with ${c.company}`}
                    className="size-6 flex-none cursor-not-allowed rounded-full border-2 border-[#4a4d55]"
                  />
                  <div className="min-w-52 flex-1">
                    <p className="font-medium">Follow up with {c.company}</p>
                    <p className="mt-0.5 text-[13px] text-ink-2">
                      No reply for {c.daysSince} days. Follow up, or mark it ghosted.
                    </p>
                  </div>
                  <span className="rounded-chip bg-warn-bg px-2 py-0.5 font-mono text-xs text-warn-ink">{c.daysSince}d silent</span>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => move(c.id, "GHOSTED")} className={`${btn} text-ink-2`}>
                      Mark ghosted
                    </button>
                    {/* Skeleton: no Gmail deep link yet. */}
                    <button type="button" disabled className={btn}>Follow up in Gmail</button>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
        {/* Skeleton: completed moves are not tracked yet. */}
        <details className="rounded-card border border-line px-5 opacity-60">
          <summary aria-disabled="true" className="flex h-12 cursor-not-allowed items-center font-medium text-ink-2" onClick={(e) => e.preventDefault()}>
            Done today
          </summary>
        </details>
      </section>

      <section id="pipeline" aria-labelledby="pipe-h" className="flex scroll-mt-6 flex-col gap-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="pipe-h" className="min-w-24 flex-1 font-display text-[15px] font-semibold text-ink-2">Pipeline</h2>
          <AddApplication />
        </div>
        <div role="group" aria-label="Filter by stage" className="flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => {
            const on = filter === f.key;
            const n = optimistic.filter((c) => matches(f.key, c.status)).length;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(f.key)}
                className={`inline-flex h-11 flex-none cursor-pointer items-center gap-2 rounded-full border px-3.5 text-[13px] md:h-8 ${
                  on ? "border-ink bg-ink text-canvas" : "border-line-strong text-ink-2 hover:bg-sunken"
                }`}
              >
                <span aria-hidden className={`size-[7px] rounded-full ${f.dot}`} />
                {f.label} <span className="font-mono">{n}</span>
              </button>
            );
          })}
        </div>
        <p role="alert" className="text-sm text-danger empty:hidden">{error}</p>

        <div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line font-mono text-[11px] tracking-wider text-ink-3 uppercase">
                <th scope="col" className="px-5 py-3 font-normal">Company</th>
                <th scope="col" className="px-2 py-3 font-normal">Stage</th>
                <th scope="col" className="px-2 py-3 font-normal">Last email</th>
                <th scope="col" className="px-5 py-3 text-right font-normal">Waiting on</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((c, i) => {
                const steps = PROGRESS_STEPS[c.status] ?? 0;
                return (
                  <tr key={c.id} className={`hover:bg-hover ${i ? "border-t border-line" : ""}`}>
                    <td className="max-w-0 min-w-52 px-5 py-3.5">
                      <Link href={`/?app=${c.id}`} scroll={false} className="block rounded-chip">
                        <span className="flex items-center gap-2">
                          <span className="font-semibold">{c.company}</span>
                          {needsFollowUp(c.status, c.daysSince) && (
                            <span className="rounded-chip bg-warn-bg px-2 py-px text-xs font-medium text-warn-ink">Follow up</span>
                          )}
                          {c.manual && (
                            <span className="rounded-[5px] border border-line-strong px-1.5 text-[11px] text-ink-2" title="Status set by hand">
                              Manual
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-[13px] text-ink-2">{c.role}</span>
                      </Link>
                    </td>
                    <td className="min-w-44 px-2 py-3.5">
                      <div aria-hidden className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((k) => (
                          <span key={k} className={`h-1.5 rounded-[3px] ${k <= steps ? `bg-current ${STATUS_TEXT[c.status]}` : "bg-segment"}`} />
                        ))}
                      </div>
                      <select
                        aria-label={`Stage for ${c.company}`}
                        value={c.status}
                        onChange={(e) => move(c.id, e.target.value as ApplicationStatus)}
                        className={`mt-1.5 -ml-1 cursor-pointer rounded bg-transparent py-0.5 text-xs font-medium ${STATUS_TEXT[c.status]}`}
                      >
                        {STATUS_ORDER.map((s) => (
                          <option key={s} value={s} className="bg-surface text-ink">{STATUS_LABEL[s]}</option>
                        ))}
                      </select>
                    </td>
                    <td className="min-w-48 px-2 py-3.5 text-[13px] text-ink-2">
                      {/* Email subjects are not loaded on this page; show the last activity age. */}
                      Last activity · {ageLabel(c.daysSince)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-[13px] text-ink-2">
                      <span aria-label="Not available">—</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible.length === 0 && <p className="px-5 py-8 text-center text-ink-3">Nothing here</p>}
        </div>
      </section>
    </>
  );
}
