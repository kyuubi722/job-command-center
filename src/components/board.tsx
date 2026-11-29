"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import type { ApplicationStatus } from "@/generated/prisma/client";
import { moveApplication } from "@/app/actions";
import { STATUS_DOT, STATUS_LABEL, STATUS_ORDER } from "@/components/status";

export type CardData = {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  manual: boolean;
  daysSince: number;
};

export function Board({ cards }: { cards: CardData[] }) {
  const [optimistic, setOptimistic] = useOptimistic(
    cards,
    (state, move: { id: string; status: ApplicationStatus }) =>
      state.map((c) => (c.id === move.id ? { ...c, status: move.status, manual: true } : c)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<ApplicationStatus | null>(null);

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

  return (
    <div>
      <p role="alert" className="mb-2 text-sm text-red-700 dark:text-red-400">{error}</p>
      <div className="flex gap-3 overflow-x-auto pb-3">
        {STATUS_ORDER.map((status) => {
          const col = optimistic.filter((c) => c.status === status);
          return (
            <section
              key={status}
              aria-label={`${STATUS_LABEL[status]}, ${col.length} applications`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(status);
              }}
              onDragLeave={() => setDragOver((d) => (d === status ? null : d))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(null);
                const id = e.dataTransfer.getData("text/plain");
                if (id) move(id, status);
              }}
              className={`flex w-64 shrink-0 flex-col gap-2 rounded-lg border p-2 sm:w-72 ${
                dragOver === status
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
                  : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50"
              }`}
            >
              <h2 className="flex items-center gap-2 px-1 text-sm font-semibold">
                <span className={`size-2 rounded-full ${STATUS_DOT[status]}`} aria-hidden />
                {STATUS_LABEL[status]}
                <span className="ml-auto rounded-full bg-zinc-200 px-2 text-xs dark:bg-zinc-800">{col.length}</span>
              </h2>
              {col.map((c) => (
                <Card key={c.id} card={c} onMove={move} />
              ))}
              {col.length === 0 && (
                <p className="px-1 py-4 text-center text-xs text-zinc-500">Nothing here</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Card({ card, onMove }: { card: CardData; onMove: (id: string, s: ApplicationStatus) => void }) {
  const quiet = card.daysSince >= 21 && (card.status === "APPLIED" || card.status === "SCREENING");
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", card.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className="cursor-grab rounded-md border border-zinc-200 bg-white p-3 shadow-sm active:cursor-grabbing dark:border-zinc-800 dark:bg-zinc-900"
    >
      <Link
        href={`/applications/${card.id}`}
        draggable={false}
        className="block rounded font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        {card.company}
      </Link>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{card.role}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-zinc-500">
        <span>{card.daysSince === 0 ? "Today" : `${card.daysSince}d ago`}</span>
        {card.manual && (
          <span className="rounded bg-zinc-100 px-1.5 dark:bg-zinc-800" title="Status set by hand">manual</span>
        )}
        {quiet && <span className="text-amber-700 dark:text-amber-400">quiet 21+ days</span>}
      </p>
      <label className="sr-only" htmlFor={`status-${card.id}`}>
        Status for {card.company}
      </label>
      <select
        id={`status-${card.id}`}
        value={card.status}
        onChange={(e) => onMove(card.id, e.target.value as ApplicationStatus)}
        className="field mt-2"
      >
        {STATUS_ORDER.map((s) => (
          <option key={s} value={s}>{STATUS_LABEL[s]}</option>
        ))}
      </select>
    </article>
  );
}
