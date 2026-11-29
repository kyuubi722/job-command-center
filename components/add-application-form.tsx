"use client";

import { useActionState, useRef, useState } from "react";
import { addApplication, type ActionResult } from "@/app/actions";

export function AddApplicationForm() {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(
    async (prev: ActionResult | null, fd: FormData) => {
      const res = await addApplication(prev, fd);
      if (res.ok) {
        formRef.current?.reset();
        setOpen(false);
      }
      return res;
    },
    null,
  );

  if (!open) {
    return (
      <div>
        <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
          Add application
        </button>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action={action}
      className="grid gap-3 rounded-lg border border-zinc-200 bg-white p-4 sm:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div>
        <label htmlFor="add-company" className="mb-1 block text-sm font-medium">Company</label>
        <input id="add-company" name="company" required maxLength={120} className="field" />
      </div>
      <div>
        <label htmlFor="add-role" className="mb-1 block text-sm font-medium">Role</label>
        <input id="add-role" name="role" required maxLength={160} className="field" />
      </div>
      <div>
        <label htmlFor="add-date" className="mb-1 block text-sm font-medium">Applied date</label>
        <input id="add-date" name="appliedAt" type="date" className="field" />
      </div>
      <div className="flex items-end gap-2">
        <button type="submit" disabled={pending} className="btn-primary">Add</button>
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-700 sm:col-span-4 dark:text-red-400">{state.error}</p>
      )}
    </form>
  );
}
