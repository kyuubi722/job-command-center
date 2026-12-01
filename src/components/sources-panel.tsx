"use client";

import { useActionState, useEffect, useId, useOptimistic, useRef, useState, startTransition } from "react";
import { addSenderRuleAction, removeSenderRuleAction, type SenderRulesResult } from "@/app/actions";
import { DialogShell } from "@/components/dialog-shell";
import { DrawerClose } from "@/components/drawer";
import { MAX_RULES_PER_LIST, type SenderRuleKind, type SenderRules } from "@/lib/sender-rules";

const SECTIONS: { kind: SenderRuleKind; title: string; hint: string; list: keyof SenderRules }[] = [
  {
    kind: "WATCH",
    title: "Look out for",
    hint: "Always check mail from these senders. Prefer specific addresses; a whole domain like @google.com also pulls in account and billing mail.",
    list: "watch",
  },
  { kind: "IGNORE", title: "Ignore", hint: "Never consider mail from these senders, whatever it says.", list: "ignore" },
];

export function SourcesPanel({ initial, onClose }: { initial: SenderRules; onClose: () => void }) {
  const [rules, setRules] = useState(initial);
  const [shown, removeOptimistic] = useOptimistic(rules, (cur, r: { list: keyof SenderRules; pattern: string }) => ({
    ...cur,
    [r.list]: cur[r.list].filter((p) => p !== r.pattern),
  }));
  const [changed, setChanged] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  function apply(res: SenderRulesResult) {
    if (res.ok) {
      setRules(res.rules);
      setChanged(true);
    }
  }

  function remove(kind: SenderRuleKind, list: keyof SenderRules, pattern: string) {
    setRemoveError(null);
    startTransition(async () => {
      removeOptimistic({ list, pattern });
      const res = await removeSenderRuleAction(kind, pattern);
      if (res.ok) apply(res);
      else setRemoveError(res.error);
    });
  }

  return (
    <DialogShell variant="drawer" label="Sources" onClose={onClose}>
      <div className="flex items-center justify-between border-b border-line px-6 py-3">
        <h2 className="font-display text-lg font-semibold">Sources</h2>
        <DrawerClose />
      </div>
      <div className="flex flex-col gap-8 p-6">
        {SECTIONS.map((s) => (
          <Section
            key={s.kind}
            {...s}
            patterns={shown[s.list]}
            onResult={apply}
            onRemove={(p) => remove(s.kind, s.list, p)}
          />
        ))}
        {removeError && (
          <p role="alert" className="text-sm text-danger">
            {removeError}
          </p>
        )}
        {changed && (
          <p role="status" className="rounded-control bg-sunken px-3 py-2 text-[13px] text-ink-2">
            Changes apply on the next sync (full rescan).
          </p>
        )}
      </div>
    </DialogShell>
  );
}

function Section({
  kind,
  title,
  hint,
  patterns,
  onResult,
  onRemove,
}: {
  kind: SenderRuleKind;
  title: string;
  hint: string;
  patterns: string[];
  onResult: (r: SenderRulesResult) => void;
  onRemove: (pattern: string) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [state, action, pending] = useActionState(async (prev: SenderRulesResult | null, fd: FormData) => {
    const res = await addSenderRuleAction(kind, prev, fd);
    onResult(res);
    return res;
  }, null);

  useEffect(() => {
    if (state?.ok && input.current) {
      input.current.value = "";
      input.current.focus();
    }
  }, [state]);

  const full = patterns.length >= MAX_RULES_PER_LIST;
  const error = state && !state.ok ? state.error : null;

  return (
    <section aria-labelledby={`${id}-t`} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h3 id={`${id}-t`} className="text-sm font-semibold">
          {title}
        </h3>
        <span className="text-xs text-ink-3" aria-label={`${patterns.length} of ${MAX_RULES_PER_LIST} used`}>
          {patterns.length}/{MAX_RULES_PER_LIST}
        </span>
      </div>
      <p id={`${id}-h`} className="text-[13px] text-ink-2">
        {hint}
      </p>
      {patterns.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={`${title} senders`}>
          {patterns.map((p) => (
            <li key={p} className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-sunken py-0.5 pr-1 pl-3 text-[13px]">
              <span className="break-all">{p}</span>
              <button
                type="button"
                aria-label={`Remove ${p} from ${title}`}
                onClick={() => onRemove(p)}
                className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-ink-2 hover:bg-hover"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form action={action} className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-i`} className="label">
          Add to {title}
        </label>
        <div className="flex gap-2">
          <input
            ref={input}
            id={`${id}-i`}
            name="pattern"
            type="text"
            inputMode="email"
            autoComplete="off"
            spellCheck={false}
            placeholder="name@example.com or @example.com"
            disabled={full}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-h${error ? ` ${id}-e` : ""}`}
            className="field"
          />
          <button type="submit" disabled={pending || full} className="btn-secondary">
            Add
          </button>
        </div>
        {error && (
          <p id={`${id}-e`} role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {full && !error && <p className="text-sm text-ink-2">This list is full. Remove an entry to add another.</p>}
      </form>
    </section>
  );
}
