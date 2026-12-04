"use client";

import { useActionState } from "react";
import { saveNotes, type ActionResult } from "@/app/actions";

export function NotesForm({ id, notes }: { id: string; notes: string }) {
  const [state, action, pending] = useActionState(saveNotes.bind(null, id), null as ActionResult | null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="notes" className="label">Notes</label>
      <textarea id="notes" name="notes" rows={3} maxLength={5000} defaultValue={notes} placeholder="What happened, what to prep, who you spoke to" className="field resize-y leading-normal" />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn-primary">Save notes</button>
        <span role="status" className="text-sm">
          {state?.ok && <span className="text-ok-light">Saved.</span>}
          {state && !state.ok && <span className="text-danger">{state.error}</span>}
        </span>
      </div>
    </form>
  );
}
