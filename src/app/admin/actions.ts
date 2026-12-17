"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { actorFor, safely, type ActionResult } from "@/lib/action";
import { audit, DomainError } from "@/data/common";
import { cancelBooking, createBooking, holdUnit, recordPayment, releaseUnit, reversePayment } from "@/data/sales";
import { toPaise } from "@/lib/money";
import { removeProjectImage, setProjectImage } from "@/data/project-images";

const rupees = z.coerce.number().min(0).max(100_000_000_00);
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const phone = z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");
const pan = z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/i, "Invalid PAN").optional().or(z.literal(""));
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const fd = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

/* ───── Projects & units ───── */

const projectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(["plots", "flats", "villas", "mixed"]),
  city: z.string().trim().max(80).optional(),
  location: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  status: z.enum(["upcoming", "ongoing", "completed", "archived"]),
});

export async function createProjectAction(_: unknown, form: FormData): Promise<ActionResult<{ id: string }>> {
  let id = "";
  const res = await safely(async () => {
    const actor = await actorFor("inventory.write");
    const v = projectSchema.parse(fd(form));
    const db = await getDb();
    let slug = slugify(v.name);
    const [dupe] = await db.select().from(schema.projects).where(eq(schema.projects.slug, slug));
    if (dupe) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    const [p] = await db.insert(schema.projects).values({ ...v, slug, state: "Maharashtra" }).returning();
    await audit(db, actor, "project.create", "project", p.id, null, p);
    id = p.id;
    const image = form.get("image");
    if (image instanceof File && image.size > 0) await setProjectImage(actor, p.id, image, db);
  });
  if (!res.ok) return res;
  revalidatePath("/admin/projects");
  redirect(`/admin/projects/${id}`);
}

export async function setProjectImageAction(projectId: string, _: unknown, form: FormData): Promise<ActionResult> {
  const res = await safely(async () => {
    const actor = await actorFor("inventory.write");
    await setProjectImage(actor, z.string().uuid().parse(projectId), form.get("image") as File);
  });
  revalidatePath("/admin/projects"); revalidatePath(`/admin/projects/${projectId}`);
  return res;
}

export async function removeProjectImageAction(projectId: string): Promise<ActionResult> {
  const res = await safely(async () => { const actor = await actorFor("inventory.write"); await removeProjectImage(actor, z.string().uuid().parse(projectId)); });
  revalidatePath("/admin/projects"); revalidatePath(`/admin/projects/${projectId}`);
  return res;
}

/** CSV columns: unit_no,type,area,area_unit,facing,base_price,extra_charges  (prices in ₹, area as a number). */
export async function importUnitsAction(projectId: string, _: unknown, form: FormData): Promise<ActionResult<{ created: number; skipped: string[] }>> {
  const res = await safely(async () => {
    const actor = await actorFor("inventory.write");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new DomainError("Choose a CSV file");
    if (file.size > 1_000_000) throw new DomainError("File too large (max 1 MB)");
    const lines = (await file.text()).replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
    const header = lines.shift()?.split(",").map((h) => h.trim().toLowerCase()) ?? [];
    const need = ["unit_no", "area", "base_price"];
    if (need.some((n) => !header.includes(n))) throw new DomainError(`CSV must include columns: ${need.join(", ")}`);
    if (lines.length > 2000) throw new DomainError("Max 2000 rows per import");
    const col = (cells: string[], name: string) => cells[header.indexOf(name)]?.trim() ?? "";
    const db = await getDb();
    const existing = new Set((await db.select({ n: schema.units.unitNo }).from(schema.units).where(eq(schema.units.projectId, projectId))).map((r) => r.n));
    const rows: (typeof schema.units.$inferInsert)[] = [];
    const skipped: string[] = [];
    lines.forEach((line, i) => {
      const c = line.split(",");
      const unitNo = col(c, "unit_no");
      const area = Number(col(c, "area"));
      const base = Number(col(c, "base_price"));
      const extra = Number(col(c, "extra_charges") || 0);
      if (!unitNo || !(area > 0) || !(base > 0) || !(extra >= 0) || existing.has(unitNo)) { skipped.push(`Row ${i + 2}${unitNo ? ` (${unitNo})` : ""}`); return; }
      existing.add(unitNo);
      rows.push({
        projectId, unitNo, type: col(c, "type") || "plot", area: Math.round(area * 100), areaUnit: col(c, "area_unit") || "sqft",
        facing: col(c, "facing") || null, basePrice: toPaise(base), extraCharges: toPaise(extra), totalPrice: toPaise(base + extra),
      });
    });
    if (rows.length) await db.insert(schema.units).values(rows);
    await audit(db, actor, "units.import", "project", projectId, null, { created: rows.length, skipped: skipped.length });
    return { created: rows.length, skipped };
  });
  revalidatePath(`/admin/projects/${projectId}`);
  return res;
}

export async function holdUnitAction(unitId: string, projectId: string, hours: number): Promise<ActionResult> {
  const res = await safely(async () => holdUnit(await actorFor("inventory.write"), unitId, Math.min(Math.max(hours, 1), 24 * 14)));
  revalidatePath(`/admin/projects/${projectId}`);
  return res;
}
export async function releaseUnitAction(unitId: string, projectId: string): Promise<ActionResult> {
  const res = await safely(async () => releaseUnit(await actorFor("inventory.write"), unitId));
  revalidatePath(`/admin/projects/${projectId}`);
  return res;
}

/* ───── Customers ───── */

const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone,
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().trim().max(300).optional(),
  pan,
  associateId: z.string().uuid().optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional(),
});

export async function createCustomerAction(_: unknown, form: FormData): Promise<ActionResult<{ id: string }>> {
  let id = "";
  const res = await safely(async () => {
    const actor = await actorFor("customers.write");
    const v = customerSchema.parse(fd(form));
    const db = await getDb();
    const [c] = await db.insert(schema.customers).values({
      name: v.name, phone: v.phone, email: v.email || null, address: v.address || null, pan: v.pan?.toUpperCase() || null, notes: v.notes || null,
      source: v.associateId ? "associate" : "direct", associateId: v.associateId || null,
    }).returning();
    await audit(db, actor, "customer.create", "customer", c.id, null, c);
    id = c.id;
  });
  if (!res.ok) return res;
  revalidatePath("/admin/customers");
  redirect(`/admin/customers/${id}`);
}

/* ───── Bookings & payments ───── */

const bookingSchema = z.object({
  customerId: z.string().uuid("Select a customer"),
  unitId: z.string().uuid("Select a unit"),
  associateId: z.string().uuid().optional().or(z.literal("")),
  bookingDate: iso,
  discount: rupees.default(0),
  tokenAmount: rupees.default(0),
  tokenMode: z.enum(["cash", "cheque", "upi", "bank_transfer", "card", "dd"]).default("cash"),
  tokenReference: z.string().max(80).optional(),
  paymentPlanId: z.string().uuid().optional().or(z.literal("")),
  idempotencyKey: z.string().min(8).max(80),
});

export async function createBookingAction(_: unknown, form: FormData): Promise<ActionResult<{ id: string }>> {
  let id = "";
  const res = await safely(async () => {
    const actor = await actorFor("bookings.write");
    const v = bookingSchema.parse(fd(form));
    const b = await createBooking(actor, {
      customerId: v.customerId, unitId: v.unitId, associateId: v.associateId || null, bookingDate: v.bookingDate,
      discount: toPaise(v.discount), tokenAmount: toPaise(v.tokenAmount), tokenMode: v.tokenMode, tokenReference: v.tokenReference,
      paymentPlanId: v.paymentPlanId || null, idempotencyKey: v.idempotencyKey,
    });
    id = b.id;
  });
  if (!res.ok) return res;
  revalidatePath("/admin", "layout");
  redirect(`/admin/bookings/${id}`);
}

const paymentSchema = z.object({
  bookingId: z.string().uuid(),
  amount: rupees.refine((n) => n > 0, "Enter an amount"),
  paidOn: iso,
  mode: z.enum(["cash", "cheque", "upi", "bank_transfer", "card", "dd"]),
  referenceNo: z.string().max(80).optional(),
  notes: z.string().max(300).optional(),
  installmentId: z.string().uuid().optional().or(z.literal("")),
  idempotencyKey: z.string().min(8).max(80),
});

export async function recordPaymentAction(_: unknown, form: FormData): Promise<ActionResult<{ paymentId: string; receiptNo: string }>> {
  const res = await safely(async () => {
    const actor = await actorFor("payments.write");
    const v = paymentSchema.parse(fd(form));
    const p = await recordPayment(actor, { ...v, amount: toPaise(v.amount), installmentId: v.installmentId || null });
    return { paymentId: p.id, receiptNo: p.receiptNo };
  });
  if (res.ok) revalidatePath("/admin", "layout");
  return res;
}

export async function reversePaymentAction(paymentId: string, reason: string): Promise<ActionResult> {
  const res = await safely(async () => { await reversePayment(await actorFor("payments.reverse"), paymentId, reason); });
  revalidatePath("/admin", "layout");
  return res;
}

export async function cancelBookingAction(bookingId: string, reason: string, chargesRupees: number): Promise<ActionResult<{ refund: number }>> {
  const res = await safely(async () => {
    const r = await cancelBooking(await actorFor("bookings.cancel"), bookingId, { reason, charges: toPaise(chargesRupees) });
    return { refund: r.refund };
  });
  revalidatePath("/admin", "layout");
  return res;
}
