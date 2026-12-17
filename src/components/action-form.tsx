"use client";
import { createContext, useActionState, useContext, type ReactNode } from "react";
import { Button, Field } from "./ui";
import type { ActionResult } from "@/lib/action";

type Action = (prev: ActionResult<never> | null, form: FormData) => Promise<ActionResult<never>>;
const ErrorsCtx = createContext<Record<string, string>>({});

/** A <Field> that picks up its own server-side validation error by `name` from the enclosing ActionForm. */
export function FormField({ name, ...p }: { name: string; label: string; hint?: string; children: ReactNode }) {
  const errors = useContext(ErrorsCtx);
  return <Field {...p} error={errors[name]} />;
}

/** Form wrapper: pending state, top-level error banner, per-field errors via context. Children may be nodes or a render fn (client callers). */
export function ActionForm({ action, children, submitLabel, className, onSuccess }: {
  action: (prev: unknown, form: FormData) => Promise<ActionResult<any>>;
  children: ReactNode | ((errors: Record<string, string>) => ReactNode);
  submitLabel: string;
  className?: string;
  onSuccess?: ReactNode;
}) {
  const [state, run, pending] = useActionState(action as Action, null);
  const errors = state && !state.ok ? state.fieldErrors ?? {} : {};
  return (
    <ErrorsCtx.Provider value={errors}>
      <form action={run} className={className}>
        {typeof children === "function" ? children(errors) : children}
        {state && !state.ok && <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
        {state?.ok && onSuccess && <div role="status" className="mt-4 rounded-xl bg-success-soft px-3 py-2 text-sm text-success">{onSuccess}</div>}
        <Button type="submit" className="mt-5" disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
      </form>
    </ErrorsCtx.Provider>
  );
}
