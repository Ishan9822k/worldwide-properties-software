import { and, asc, desc, eq, sql } from "drizzle-orm";
import { scoped } from "@/db/rls";
import { onPaymentRecorded } from "@/lib/notify-events";
import { getSetting } from "./settings";
import { getDb, schema, type Executor } from "@/db";
import { addDays } from "@/lib/format";
import { splitByPercent } from "@/lib/money";
import { assertBookingVisible } from "./scope";
import { accrue, clawbackForBooking, clawbackForPayment } from "./commission";
import { audit, DomainError, financialYear, nextNumber, type Actor } from "./common";

type PaymentMode = (typeof schema.paymentModeEnum.enumValues)[number];

export type CreateBookingInput = {
  customerId: string;
  unitId: string;
  associateId?: string | null;
  bookingDate: string; // YYYY-MM-DD
  discount: number; // paise
  tokenAmount: number; // paise
  tokenMode?: PaymentMode;
  tokenReference?: string;
  paymentPlanId?: string | null;
  idempotencyKey?: string;
};

/**
 * Creates a booking, locks the unit, generates installments and (optionally) records the token payment —
 * all in ONE transaction: either everything succeeds or nothing does.
 */
export async function createBooking(actor: Actor, input: CreateBookingInput) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    // Row lock prevents two admins booking the same unit concurrently.
    const [unit] = await tx.select().from(schema.units).where(eq(schema.units.id, input.unitId)).for("update");
    if (!unit || unit.deletedAt) throw new DomainError("Unit not found", "not_found");
    const holdExpired = unit.status === "hold" && unit.holdUntil && unit.holdUntil < new Date();
    if (unit.status !== "available" && !holdExpired) throw new DomainError(`Unit ${unit.unitNo} is not available (${unit.status})`, "conflict");

    const [customer] = await tx.select().from(schema.customers).where(eq(schema.customers.id, input.customerId));
    if (!customer || customer.deletedAt) throw new DomainError("Customer not found", "not_found");

    const associateId = input.associateId ?? (customer.source === "associate" ? customer.associateId : null);
    if (input.discount < 0 || input.discount > unit.totalPrice) throw new DomainError("Invalid discount");
    const total = unit.totalPrice - input.discount;
    if (input.tokenAmount < 0 || input.tokenAmount > total) throw new DomainError("Token amount exceeds the price");

    const bookingNo = await nextNumber(tx, `booking-${financialYear()}`, `${(await getSetting(tx, "numbering")).booking}/${financialYear()}/`, 5);
    const [booking] = await tx
      .insert(schema.bookings)
      .values({
        bookingNo,
        customerId: input.customerId,
        unitId: input.unitId,
        associateId,
        bookingDate: input.bookingDate,
        listPrice: unit.totalPrice,
        discount: input.discount,
        totalPrice: total,
        tokenAmount: input.tokenAmount,
        paymentPlanId: input.paymentPlanId ?? null,
        status: "active",
        createdBy: actor.id,
      })
      .returning();

    await accrue(tx, booking, { kind: "booking" }, actor); // booking-trigger commission (no-op for payment/milestone rules)
    await buildInstallments(tx, booking.id, total, input.bookingDate, input.paymentPlanId ?? null);
    await tx.update(schema.units).set({ status: "booked", holdUntil: null, holdBy: null, updatedAt: new Date() }).where(eq(schema.units.id, unit.id));
    await audit(tx, actor, "booking.create", "booking", booking.id, null, booking);
    await audit(tx, actor, "unit.status", "unit", unit.id, { status: unit.status }, { status: "booked" });

    if (input.tokenAmount > 0) {
      await applyPayment(tx, actor, {
        bookingId: booking.id,
        amount: input.tokenAmount,
        paidOn: input.bookingDate,
        mode: input.tokenMode ?? "cash",
        referenceNo: input.tokenReference,
        notes: "Token / booking amount",
        idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:token` : undefined,
      });
    }
    return booking;
  });
}

async function buildInstallments(tx: Executor, bookingId: string, total: number, bookingDate: string, planId: string | null) {
  let schedule: { label: string; percent: number; offsetDays: number }[] = [{ label: "Full payment", percent: 100, offsetDays: 30 }];
  if (planId) {
    const [plan] = await tx.select().from(schema.paymentPlans).where(eq(schema.paymentPlans.id, planId));
    if (!plan) throw new DomainError("Payment plan not found", "not_found");
    schedule = plan.schedule;
  }
  const amounts = splitByPercent(total, schedule.map((s) => s.percent));
  await tx.insert(schema.installments).values(
    schedule.map((s, i) => ({
      bookingId,
      seq: i + 1,
      label: s.label,
      dueDate: addDays(bookingDate, s.offsetDays),
      amount: amounts[i],
    })),
  );
}

export type RecordPaymentInput = {
  bookingId: string;
  amount: number; // paise
  paidOn: string;
  mode: PaymentMode;
  referenceNo?: string;
  notes?: string;
  installmentId?: string | null;
  idempotencyKey?: string;
};

/** Idempotent: re-submitting the same idempotencyKey returns the original payment instead of double-charging. */
export async function recordPayment(actor: Actor, input: RecordPaymentInput) {
  const db = await getDb();
  const replay = input.idempotencyKey ? (await db.select({ id: schema.payments.id }).from(schema.payments).where(eq(schema.payments.idempotencyKey, input.idempotencyKey))).length > 0 : false;
  const p = await db.transaction((tx) => applyPayment(tx, actor, input));
  if (!replay) await onPaymentRecorded(p); // after commit; best-effort; a replayed request must not re-send
  return p;
}

async function applyPayment(tx: Executor, actor: Actor, input: RecordPaymentInput) {
  if (input.idempotencyKey) {
    const [existing] = await tx.select().from(schema.payments).where(eq(schema.payments.idempotencyKey, input.idempotencyKey));
    if (existing) return existing;
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new DomainError("Amount must be greater than zero");

  const [booking] = await tx.select().from(schema.bookings).where(eq(schema.bookings.id, input.bookingId)).for("update");
  if (!booking) throw new DomainError("Booking not found", "not_found");
  if (booking.status === "cancelled") throw new DomainError("Booking is cancelled", "conflict");

  const insts = await tx.select().from(schema.installments)
    .where(and(eq(schema.installments.bookingId, booking.id)))
    .orderBy(asc(schema.installments.seq)).for("update");
  const open = insts.filter((i) => i.status !== "paid" && i.status !== "cancelled");
  const outstanding = open.reduce((s, i) => s + (i.amount - i.paidAmount), 0);
  if (input.amount > outstanding) throw new DomainError("Payment exceeds the outstanding balance on this booking");

  const [{ paidBefore }] = await tx.select({ paidBefore: sql<number>`coalesce(sum(${schema.payments.amount}),0)::bigint` }).from(schema.payments).where(and(eq(schema.payments.bookingId, booking.id), eq(schema.payments.status, "received")));
  const receiptNo = await nextNumber(tx, `receipt-${financialYear()}`, `${(await getSetting(tx, "numbering")).receipt}/${financialYear()}/`, 6);
  const [payment] = await tx.insert(schema.payments).values({
    bookingId: booking.id,
    installmentId: input.installmentId ?? null,
    amount: input.amount,
    paidOn: input.paidOn,
    mode: input.mode,
    referenceNo: input.referenceNo,
    notes: input.notes,
    receiptNo,
    idempotencyKey: input.idempotencyKey ?? null,
    receivedBy: actor.id,
  }).returning();

  // Allocate: chosen installment first, then the rest in order.
  const ordered = input.installmentId
    ? [...open.filter((i) => i.id === input.installmentId), ...open.filter((i) => i.id !== input.installmentId)]
    : open;
  let remaining = input.amount;
  for (const inst of ordered) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, inst.amount - inst.paidAmount);
    const paid = inst.paidAmount + take;
    await tx.update(schema.installments).set({ paidAmount: paid, status: paid >= inst.amount ? "paid" : "partial" }).where(eq(schema.installments.id, inst.id));
    await tx.insert(schema.paymentAllocations).values({ paymentId: payment.id, installmentId: inst.id, amount: take });
    remaining -= take;
  }

  if (outstanding - input.amount === 0) {
    await tx.update(schema.bookings).set({ status: "completed", updatedAt: new Date() }).where(eq(schema.bookings.id, booking.id));
    await tx.update(schema.units).set({ status: "sold", updatedAt: new Date() }).where(eq(schema.units.id, booking.unitId));
  }
  await audit(tx, actor, "payment.record", "payment", payment.id, null, payment);
  await accrue(tx, booking, { kind: "payment", payment, paidBefore: Number(paidBefore) }, actor); // same transaction as the money
  return payment;
}

/** Reverses a payment (never deletes): restores installments, reopens booking/unit, keeps the receipt number. */
export async function reversePayment(actor: Actor, paymentId: string, reason: string) {
  if (!reason.trim()) throw new DomainError("A reason is required to reverse a payment");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(schema.payments).where(eq(schema.payments.id, paymentId)).for("update");
    if (!p) throw new DomainError("Payment not found", "not_found");
    if (p.status === "reversed") throw new DomainError("Payment already reversed", "conflict");
    const allocs = await tx.select().from(schema.paymentAllocations).where(eq(schema.paymentAllocations.paymentId, p.id));
    for (const a of allocs) {
      await tx.update(schema.installments).set({
        paidAmount: sql`${schema.installments.paidAmount} - ${a.amount}`,
        status: sql`case when ${schema.installments.paidAmount} - ${a.amount} <= 0 then 'pending'::installment_status else 'partial'::installment_status end`,
      }).where(eq(schema.installments.id, a.installmentId));
    }
    const [booking] = await tx.select().from(schema.bookings).where(eq(schema.bookings.id, p.bookingId));
    if (booking.status === "completed") {
      await tx.update(schema.bookings).set({ status: "active", updatedAt: new Date() }).where(eq(schema.bookings.id, booking.id));
      await tx.update(schema.units).set({ status: "booked", updatedAt: new Date() }).where(eq(schema.units.id, booking.unitId));
    }
    const [updated] = await tx.update(schema.payments).set({ status: "reversed", reversedAt: new Date(), reversalReason: reason }).where(eq(schema.payments.id, p.id)).returning();
    await audit(tx, actor, "payment.reverse", "payment", p.id, p, updated);
    await clawbackForPayment(tx, actor, p.id, `payment ${p.receiptNo} reversed (${reason})`);
    return updated;
  });
}

/** Cancels a booking: frees the unit, cancels open installments, computes refund = paid − charges. */
export async function cancelBooking(actor: Actor, bookingId: string, opts: { reason: string; charges: number }) {
  if (!opts.reason.trim()) throw new DomainError("A cancellation reason is required");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [b] = await tx.select().from(schema.bookings).where(eq(schema.bookings.id, bookingId)).for("update");
    if (!b) throw new DomainError("Booking not found", "not_found");
    if (b.status === "cancelled") throw new DomainError("Booking already cancelled", "conflict");
    const [{ paid }] = await tx.select({ paid: sql<number>`coalesce(sum(${schema.payments.amount}),0)::bigint` })
      .from(schema.payments).where(and(eq(schema.payments.bookingId, b.id), eq(schema.payments.status, "received")));
    const paidNum = Number(paid);
    if (opts.charges < 0 || opts.charges > paidNum) throw new DomainError("Cancellation charges cannot exceed the amount paid");
    const refund = paidNum - opts.charges;
    const [updated] = await tx.update(schema.bookings).set({
      status: "cancelled", cancelledAt: new Date(), cancelReason: opts.reason,
      cancellationCharges: opts.charges, refundAmount: refund, updatedAt: new Date(),
    }).where(eq(schema.bookings.id, b.id)).returning();
    await tx.update(schema.installments).set({ status: "cancelled" }).where(and(eq(schema.installments.bookingId, b.id), sql`${schema.installments.status} <> 'paid'`));
    await tx.update(schema.units).set({ status: "available", updatedAt: new Date() }).where(eq(schema.units.id, b.unitId));
    await audit(tx, actor, "booking.cancel", "booking", b.id, b, updated);
    await clawbackForBooking(tx, actor, b.id, `booking ${b.bookingNo} cancelled (${opts.reason})`);
    return { booking: updated, refund };
  });
}

export async function holdUnit(actor: Actor, unitId: string, hours: number) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [u] = await tx.select().from(schema.units).where(eq(schema.units.id, unitId)).for("update");
    if (!u) throw new DomainError("Unit not found", "not_found");
    if (u.status !== "available") throw new DomainError("Only available units can be held", "conflict");
    const until = new Date(Date.now() + hours * 3600_000);
    await tx.update(schema.units).set({ status: "hold", holdUntil: until, holdBy: actor.id, updatedAt: new Date() }).where(eq(schema.units.id, unitId));
    await audit(tx, actor, "unit.hold", "unit", unitId, { status: u.status }, { status: "hold", until });
  });
}

export async function releaseUnit(actor: Actor, unitId: string) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [u] = await tx.select().from(schema.units).where(eq(schema.units.id, unitId)).for("update");
    if (!u || u.status !== "hold") throw new DomainError("Unit is not on hold", "conflict");
    await tx.update(schema.units).set({ status: "available", holdUntil: null, holdBy: null, updatedAt: new Date() }).where(eq(schema.units.id, unitId));
    await audit(tx, actor, "unit.release", "unit", unitId, { status: "hold" }, { status: "available" });
  });
}

/** Single-booking read honouring associate isolation. */
async function getBookingDetail_(actor: Actor, bookingId: string) {
  const db = await getDb();
  const booking = await assertBookingVisible(db, actor, bookingId);
  const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, booking.customerId));
  const [unit] = await db.select().from(schema.units).where(eq(schema.units.id, booking.unitId));
  const [project] = await db.select().from(schema.projects).where(eq(schema.projects.id, unit.projectId));
  const insts = await db.select().from(schema.installments).where(eq(schema.installments.bookingId, bookingId)).orderBy(asc(schema.installments.seq));
  const pays = await db.select().from(schema.payments).where(eq(schema.payments.bookingId, bookingId)).orderBy(desc(schema.payments.createdAt));
  return { booking, customer, unit, project, installments: insts, payments: pays };
}

/* Every function below runs under Postgres RLS for associate/customer actors (see src/db/rls.ts). */
export const getBookingDetail = scoped(getBookingDetail_);
