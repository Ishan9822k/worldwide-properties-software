import { and, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { schema, type Executor } from "@/db";
import { DomainError, type Actor } from "./common";

/**
 * Row-level isolation (application layer — the RLS equivalent for this deployment).
 *
 * EVERY read of customer / booking / payment / commission / lead data by an associate MUST go through
 * these helpers. They resolve the set of associate ids the actor may see (self, plus downline once
 * multi-level is enabled in Phase 4) and return SQL predicates. Guessing an ID never bypasses this:
 * single-record fetches use the same predicate and return "not found".
 */
export async function visibleAssociateIds(_db: Executor, actor: Actor): Promise<string[] | "all"> {
  if (actor.role === "admin" || actor.role === "accounts") return "all";
  if (actor.role === "associate") return [actor.id];
  return [];
}

export function assocPredicate(col: Parameters<typeof eq>[0], ids: string[] | "all"): SQL | undefined {
  if (ids === "all") return undefined;
  if (ids.length === 0) return eq(col, "00000000-0000-0000-0000-000000000000");
  return inArray(col as never, ids);
}

export const notDeleted = (col: Parameters<typeof isNull>[0]) => isNull(col);

/** Throws not_found (never "forbidden", to avoid leaking existence) when the actor can't see the booking. */
export async function assertBookingVisible(db: Executor, actor: Actor, bookingId: string) {
  const ids = await visibleAssociateIds(db, actor);
  const where = and(eq(schema.bookings.id, bookingId), assocPredicate(schema.bookings.associateId, ids));
  const [b] = await db.select().from(schema.bookings).where(where).limit(1);
  if (!b) throw new DomainError("Booking not found", "not_found");
  return b;
}
