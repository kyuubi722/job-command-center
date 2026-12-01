"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import type { ApplicationStatus } from "@/generated/prisma/client";
import { moveApplication } from "@/app/actions";
import {
  COLLAPSED_BY_DEFAULT,
  STATUS_DOT,
  STATUS_LABEL,
  STATUS_ORDER,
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

export function Board({ cards }: { cards: CardData[] }) {
  const [optimistic, setOptimistic] = useOptimistic(
    cards,
    (state, move: { id: string; status: ApplicationStatus }) =>
      state.map((c) => (c.id === move.id ? { ...c, status: move.status, manual: true } : c)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<ApplicationStatus | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  // Columns the user has flipped away from their default (open, or collapsed for COLLAPSED_BY_DEFAULT).
  const [toggled, setToggled] = useState<Set<ApplicationStatus>>(new Set());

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

  function toggle(status: ApplicationStatus) {
    setToggled((prev) => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  }

  const dropProps = (status: ApplicationStatus) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(status);
    },
    onDragLeave: () => setDragOver((d) => (d === status ? null : d)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(null);
      setDragging(null);
      const id = e.dataTransfer.getData("text/plain");
      if (id) move(id, status);
    },
  });

  return (
    <div>
      <p role="alert" className="mb-2 text-sm text-danger empty:hidden">{error}</p>
      <div className="flex items-start gap-4 overflow-x-auto pb-2">
        {STATUS_ORDER.map((status) => {
          const col = optimistic.filter((c) => c.status === status);
          const collapsed = COLLAPSED_BY_DEFAULT.includes(status) !== toggled.has(status);

          if (collapsed) {
            return (
              <button
                key={status}
                type="button"
                onClick={() => toggle(status)}
                aria-label={`Show ${STATUS_LABEL[status]} column, ${col.length} cards`}
                {...dropProps(status)}
                className={`flex w-11 shrink-0 cursor-pointer flex-col items-center gap-2.5 rounded-card border py-3 text-[13px] font-medium text-ink-2 ${
                  dragOver === status
                    ? "border-accent bg-accent-soft"
                    : "border-line bg-sunken hover:bg-hover"
                }`}
              >
                <span className={`size-2 rounded-full ${STATUS_DOT[status]}`} aria-hidden />
                <span style={{ writingMode: "vertical-rl" }}>{STATUS_LABEL[status]}</span>
                <span className="font-mono font-normal">{col.length}</span>
              </button>
            );
          }

          return (
            <section
              key={status}
              aria-label={`${STATUS_LABEL[status]}, ${col.length} applications`}
              {...dropProps(status)}
              className={`flex min-w-[230px] flex-1 basis-0 flex-col gap-2.5 rounded-card p-1 transition-colors ${
                dragOver === status ? "bg-accent-soft" : ""
              }`}
            >
              <h2 className="mx-1 mb-0.5 flex items-center gap-2 text-[13px] font-semibold">
                <span className={`size-2 rounded-full ${STATUS_DOT[status]}`} aria-hidden />
                {STATUS_LABEL[status]}
                <span className="font-mono font-normal text-ink-2">{col.length}</span>
                <button
                  type="button"
                  onClick={() => toggle(status)}
                  aria-label={`Collapse ${STATUS_LABEL[status]} column`}
                  className="ml-auto cursor-pointer rounded px-1.5 text-xs font-normal text-ink-2 hover:bg-sunken"
                >
                  Collapse
                </button>
              </h2>
              {col.map((c) => (
                <Card
                  key={c.id}
                  card={c}
                  lifted={dragging === c.id}
                  onDragStart={() => setDragging(c.id)}
                  onDragEnd={() => {
                    setDragging(null);
                    setDragOver(null);
                  }}
                />
              ))}
              {col.length === 0 && <p className="px-1 py-4 text-center text-xs text-ink-3">Nothing here</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Card({
  card,
  lifted,
  onDragStart,
  onDragEnd,
}: {
  card: CardData;
  lifted: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const followUp = needsFollowUp(card.status, card.daysSince);
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", card.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={`cursor-grab rounded-card border bg-surface transition-[box-shadow,transform] duration-150 active:cursor-grabbing ${
        lifted
          ? "rotate-[1.5deg] border-accent shadow-lift"
          : "border-line shadow-card hover:-translate-y-px hover:shadow-card-hover"
      }`}
    >
      <Link
        href={`/?app=${card.id}`}
        scroll={false}
        draggable={false}
        className="block rounded-card p-3"
      >
        <span className="flex items-start justify-between gap-2">
          <span className="leading-[1.3] font-semibold">{card.company}</span>
          <span className="rounded-chip bg-sunken px-1.5 py-0.5 font-mono text-xs text-ink-2">
            {ageLabel(card.daysSince)}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-ink-3">{card.role}</span>
        {followUp && (
          <span className="mt-2.5 mr-2 inline-flex items-center gap-1.5 rounded-chip bg-warn-bg px-2 py-[3px] text-xs font-medium text-warn-ink">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            Follow up
          </span>
        )}
        {card.manual && (
          <span
            className="mt-2.5 inline-block rounded-chip border border-line-strong px-1.5 py-px text-[11px] font-medium text-ink-2"
            title="Status set by hand"
          >
            manual
          </span>
        )}
      </Link>
    </article>
  );
}
