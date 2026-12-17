import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { notify } from "./notify";
import { formatINR } from "./money";
import { formatDate } from "./format";

/** Best-effort, post-commit notifications. They never throw and never roll back business data. */
export async function onPaymentRecorded(p: { id: string; bookingId: string; amount: number; receiptNo: string; createdAt: Date }) {
  const db = await getDb();
  const [r] = await db.select({ email: schema.customers.email, phone: schema.customers.phone, name: schema.customers.name, bookingNo: schema.bookings.bookingNo })
    .from(schema.bookings).innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId)).where(eq(schema.bookings.id, p.bookingId));
  if (!r) return;
  await notify({ key: "payment_received", to: r.email, phone: r.phone, vars: { customer: r.name, amount: formatINR(p.amount, { decimals: true }), receiptNo: p.receiptNo, bookingNo: r.bookingNo } });
}

export async function onPayoutPaid(p: { associateId: string; voucherNo: string; grossAmount: number; tdsAmount: number; netAmount: number }) {
  const db = await getDb();
  const [u] = await db.select({ email: schema.users.email, phone: schema.users.phone, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, p.associateId));
  if (!u) return;
  await notify({ key: "payout_paid", to: u.email, phone: u.phone, userId: p.associateId, vars: { associate: u.name, net: formatINR(p.netAmount, { decimals: true }), gross: formatINR(p.grossAmount, { decimals: true }), tds: formatINR(p.tdsAmount, { decimals: true }), voucherNo: p.voucherNo } });
}

export { formatDate };
