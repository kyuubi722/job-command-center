"use client";

import { removeApplication } from "@/app/actions";

export function DeleteButton({ id, company }: { id: string; company: string }) {
  return (
    <form
      action={removeApplication.bind(null, id)}
      onSubmit={(e) => {
        if (!window.confirm(`Delete the ${company} application and its email timeline? This cannot be undone.`)) {
          e.preventDefault();
        }
      }}
    >
      <button type="submit" className="btn-danger">Delete application</button>
    </form>
  );
}
