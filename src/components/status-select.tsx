"use client";

import { useOptimistic, useState, useTransition } from "react";
import type { ApplicationStatus } from "@/generated/prisma/client";
import { moveApplication } from "@/app/actions";
import { STATUS_DOT, STATUS_LABEL, STATUS_ORDER } from "@/components/status";

/** Status picker for the detail view. Uses the same action as drag-and-drop (sets statusManuallySet). */
export function StatusSelect({ id, status }: { id: string; status: ApplicationStatus }) {
  const [optimistic, setOptimistic] = useOptimistic(status);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function change(next: ApplicationStatus) {
    setError(null);
    startTransition(async () => {
      setOptimistic(next);
      try {
        const res = await moveApplication(id, next);
        if (!res.ok) setError(res.error);
      } catch {
        setError("Could not change the status.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="status" className="label">Status</label>
      <div className="relative">
        <span
          className={`pointer-events-none absolute top-1/2 left-3 size-2 -translate-y-1/2 rounded-full ${STATUS_DOT[optimistic]}`}
          aria-hidden
        />
        <select
          id="status"
          value={optimistic}
          onChange={(e) => change(e.target.value as ApplicationStatus)}
          className="field h-10 cursor-pointer pl-8"
        >
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
      </div>
      <p role="alert" className="text-sm text-danger empty:hidden">{error}</p>
    </div>
  );
}
