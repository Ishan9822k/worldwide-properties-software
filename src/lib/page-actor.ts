import "server-only";
import { requireSession } from "./auth";
import type { Actor } from "@/data/common";

/** Staff session → Actor for server components. Redirects to login otherwise. */
export async function staffActor(): Promise<Actor> {
  const s = await requireSession({ staff: true });
  return { id: s.userId, role: s.role, name: s.name };
}
