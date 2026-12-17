import "server-only";
import { headers } from "next/headers";
import { requirePermission, ForbiddenError } from "./auth";
import type { Permission } from "./rbac";
import type { Actor } from "@/data/common";
import { DomainError } from "@/data/common";
import { ZodError } from "zod";

export type ActionResult<T = unknown> = { ok: true; data?: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Resolves the acting user for a server action, enforcing the permission server-side. */
export async function actorFor(permission: Permission): Promise<Actor> {
  const s = await requirePermission(permission);
  const h = await headers();
  return { id: s.userId, role: s.role, name: s.name, ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local" };
}

/** Wraps an action body so validation/domain/permission errors become friendly results instead of 500s. */
export async function safely<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const i of e.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
      return { ok: false, error: "Please fix the highlighted fields.", fieldErrors };
    }
    if (e instanceof DomainError) return { ok: false, error: e.message };
    if (e instanceof ForbiddenError) return { ok: false, error: "You don't have permission to do that." };
    // Next.js redirect()/notFound() throw control-flow errors that must propagate.
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error("[action-error]", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Server-action guard for the associate portal: identity ALWAYS comes from the session, never from form input. */
export async function associateActor(): Promise<Actor> {
  const { getSession } = await import("./auth");
  const s = await getSession();
  if (!s || s.role !== "associate") throw new ForbiddenError("Associates only");
  const h = await headers();
  return { id: s.userId, role: "associate", name: s.name, ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local" };
}
