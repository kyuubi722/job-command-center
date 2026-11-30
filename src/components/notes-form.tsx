"use client";

import { useActionState } from "react";
import { saveNotes, type ActionResult } from "@/app/actions";

export function NotesForm({ id, notes }: { id: string; notes: string }) {
  const [state, action, pending] = useActionState(saveNotes.bind(null, id), null as ActionResult | null);
  return (
    <form action={action} className="flex flex-col gap-1.5">
      <label htmlFor="notes" className="label">Notes</label>
      <textarea id="notes" name="notes" rows={4} maxLength={5000} defaultValue={notes} className="field resize-y" />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn-secondary">Save notes</button>
        <span role="status" className="text-sm">
          {state?.ok && <span className="text-emerald-800">Saved.</span>}
          {state && !state.ok && <span className="text-danger">{state.error}</span>}
        </span>
      </div>
    </form>
  );
}
