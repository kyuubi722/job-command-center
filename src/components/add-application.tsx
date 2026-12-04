"use client";

import { useActionState, useEffect, useState } from "react";
import { addApplication, type ActionResult } from "@/app/actions";
import { DialogShell } from "@/components/dialog-shell";

const ADD_EVENT = "jcc:add";

/** Opens the add dialog from elsewhere (the empty state). */
export function requestAdd() {
  window.dispatchEvent(new Event(ADD_EVENT));
}

export function AddApplication() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(ADD_EVENT, onOpen);
    return () => window.removeEventListener(ADD_EVENT, onOpen);
  }, []);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-primary pr-4 pl-3.5">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
        Add application
      </button>
      {open && (
        <DialogShell variant="modal" label="Add application" onClose={() => setOpen(false)}>
          <AddForm onDone={(el) => el.closest("dialog")?.close()} />
        </DialogShell>
      )}
    </>
  );
}

function AddForm({ onDone }: { onDone: (form: HTMLFormElement) => void }) {
  const [form, setForm] = useState<HTMLFormElement | null>(null);
  const [state, action, pending] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await addApplication(prev, fd);
    if (res.ok && form) onDone(form);
    return res;
  }, null);

  return (
    <form ref={setForm} action={action} className="flex flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold">Add application</h2>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="add-company" className="label">Company</label>
        <input id="add-company" name="company" required maxLength={120} autoFocus className="field" />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="add-role" className="label">Role</label>
        <input id="add-role" name="role" required maxLength={160} className="field" />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="add-date" className="label">Applied date (optional)</label>
        <input id="add-date" name="appliedAt" type="date" className="field" />
      </div>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-danger">{state.error}</p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn-secondary"
          onClick={(e) => e.currentTarget.closest("dialog")?.close()}
        >
          Cancel
        </button>
        <button type="submit" disabled={pending} className="btn-primary">Add application</button>
      </div>
    </form>
  );
}
