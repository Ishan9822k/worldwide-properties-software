"use client";
import { useState, type FormEvent } from "react";
import { Button, Field, Input } from "@/components/ui";

export function LoginForm({ audience, initialError }: { audience: "staff" | "associate" | "customer"; initialError?: string }) {
  const [error, setError] = useState<string | undefined>(initialError);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        body: new FormData(e.currentTarget),
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; redirectTo?: string; error?: string } | null;
      if (!res.ok || !data?.ok || !data.redirectTo) {
        setError(data?.error ?? "Unable to sign in. Please try again.");
        setPending(false);
        return;
      }
      // Full page navigation avoids nested RSC Server Action cold starts and guarantees fresh chunks/cookies.
      window.location.assign(data.redirectTo);
    } catch {
      setError("Network error while signing in. Please try again.");
      setPending(false);
    }
  }

  return (
    <form action="/api/auth/login" method="post" onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="audience" value={audience} />
      <Field label="Email">
        <Input name="email" type="email" autoComplete="username" required placeholder="you@company.com" />
      </Field>
      <Field label="Password">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
