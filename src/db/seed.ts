import bcrypt from "bcryptjs";
import { getDb, schema } from "./index";
import { runMigrations } from "./migrate";
import { createBooking, holdUnit, recordPayment, cancelBooking } from "@/data/sales";
import { encryptField, maskAadhaar } from "@/lib/crypto";
import { addDays, todayIST } from "@/lib/format";
import type { Actor } from "@/data/common";
import { createPayout, saveCommissionSettings, setEntriesStatus } from "@/data/commission";

export const DEMO_PASSWORD = "Demo@1234";

// Deterministic PRNG so the demo data is identical on every run.
let seedState = 20260401;
const rnd = () => ((seedState = (seedState * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));

const FIRST = ["Aarav", "Vivaan", "Aditya", "Sai", "Arjun", "Rohan", "Karan", "Rahul", "Amit", "Sanjay", "Priya", "Sneha", "Anjali", "Pooja", "Neha", "Kavita", "Meera", "Sunita", "Rekha", "Swati"];
const LAST = ["Patil", "Deshmukh", "Jadhav", "Pawar", "Shinde", "Kulkarni", "Joshi", "More", "Gaikwad", "Kale", "Sharma", "Mehta", "Desai", "Chavan", "Bhosale"];
const person = () => `${pick(FIRST)} ${pick(LAST)}`;
const phone = () => `9${int(100000000, 999999999)}`;

export async function seed() {
  await runMigrations();
  const db = await getDb();
  const [existing] = await db.select().from(schema.users).limit(1);
  if (existing) {
    console.log("Database already has data — run `npm run db:reset` for a fresh demo.");
    return;
  }
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const today = todayIST();

  const [admin] = await db.insert(schema.users).values({ role: "admin", name: "Owner Admin", email: "admin@propertyhub.demo", phone: "9800000001", passwordHash: hash }).returning();
  await db.insert(schema.users).values({ role: "accounts", name: "Accounts Desk", email: "accounts@propertyhub.demo", phone: "9800000002", passwordHash: hash });
  const actor: Actor = { id: admin.id, role: "admin", name: admin.name };

  // Associates — two small hierarchies (used when multi-level is enabled in Phase 4).
  const assocNames = ["Ramesh Patil", "Suresh Jadhav", "Anita Deshmukh", "Vikram Shinde", "Pallavi Kulkarni", "Nitin More", "Seema Pawar", "Ganesh Kale"];
  const assocUsers = await db.insert(schema.users).values(
    assocNames.map((n, i) => ({ role: "associate" as const, name: n, email: `associate${i + 1}@propertyhub.demo`, phone: phone(), passwordHash: hash, language: i % 3 === 0 ? "mr" : "en" })),
  ).returning();
  const parents = [null, 0, 0, null, 3, 3, 1, null];
  await db.insert(schema.associates).values(
    assocUsers.map((u, i) => ({
      userId: u.id,
      associateCode: `ASC${String(i + 1).padStart(3, "0")}`,
      parentAssociateId: parents[i] === null ? null : assocUsers[parents[i]!].id,
      pan: `ABCDE${1000 + i}F`,
      aadhaarMasked: maskAadhaar(`${int(100000000000, 999999999999)}`),
      address: `${int(1, 99)}, Shivaji Nagar, Pune`,
      bankDetailsEnc: encryptField(JSON.stringify({ bank: "HDFC Bank", accountName: u.name, accountNo: `5010${int(1000000, 9999999)}`, ifsc: "HDFC0000123" })),
      joinedOn: addDays(today, -int(120, 600)),
    })),
  );

  const [plan1, plan2, plan3] = await db.insert(schema.paymentPlans).values([
    { name: "Standard 30 / 30 / 40", schedule: [{ label: "Booking", percent: 30, offsetDays: 0 }, { label: "Second instalment", percent: 30, offsetDays: 45 }, { label: "On possession", percent: 40, offsetDays: 120 }] },
    { name: "Quarterly 4 x 25%", schedule: [{ label: "Q1", percent: 25, offsetDays: 0 }, { label: "Q2", percent: 25, offsetDays: 30 }, { label: "Q3", percent: 25, offsetDays: 60 }, { label: "Q4", percent: 25, offsetDays: 90 }] },
    { name: "Down payment 100%", schedule: [{ label: "Full payment", percent: 100, offsetDays: 15 }] },
  ]).returning();

  const projDefs = [
    { name: "Green Valley Enclave", slug: "green-valley-enclave", type: "plots", city: "Pune", location: "Hinjewadi Phase 3", rate: 420000, rows: 6, cols: 8, area: [1000, 2400], desc: "Gated NA-sanctioned plots with 40ft roads, clubhouse and landscaped gardens." },
    { name: "Riverside Heights", slug: "riverside-heights", type: "flats", city: "Pune", location: "Baner", rate: 780000, rows: 6, cols: 6, area: [650, 1450], desc: "Premium 2 & 3 BHK residences with river-facing balconies and rooftop amenities." },
    { name: "Sahyadri Villas", slug: "sahyadri-villas", type: "villas", city: "Lonavala", location: "Tungarli", rate: 950000, rows: 5, cols: 6, area: [1800, 3200], desc: "Boutique villas set against the Sahyadri hills with private plunge pools." },
  ];
  const unitIds: { id: string; projectId: string }[] = [];
  const facings = ["East", "West", "North", "South", "North-East"];
  for (const d of projDefs) {
    const [p] = await db.insert(schema.projects).values({
      name: d.name, slug: d.slug, type: d.type, city: d.city, state: "Maharashtra", location: d.location, description: d.desc,
      status: "ongoing", launchDate: addDays(today, -int(150, 400)),
    }).returning();
    const rows = [];
    for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) {
      const area = int(d.area[0], d.area[1]);
      const base = Math.round((area * d.rate * (0.92 + rnd() * 0.2)) / 1000) * 1000; // paise
      const extra = Math.round(base * 0.03);
      rows.push({
        projectId: p.id, unitNo: d.type === "flats" ? `${r + 1}0${c + 1}` : `${String.fromCharCode(65 + r)}-${c + 1}`,
        type: d.type === "plots" ? "plot" : d.type === "flats" ? "flat" : "villa", area: area * 100, areaUnit: "sqft",
        facing: pick(facings), basePrice: base, extraCharges: extra, totalPrice: base + extra, layoutRow: r, layoutCol: c,
      });
    }
    const inserted = await db.insert(schema.units).values(rows).returning({ id: schema.units.id, projectId: schema.units.projectId });
    unitIds.push(...inserted);
  }

  // Commission rules (demo values — your policy is configured in Admin → Commission).
  const villas = (await db.select().from(schema.projects)).find((p) => p.slug === "sahyadri-villas")!;
  await db.insert(schema.commissionRules).values([
    { name: "Standard 2% on collections", scope: "global", calcType: "percent", value: 200, trigger: "payment", effectiveFrom: addDays(today, -400), levelOverrides: [100, 50] },
    { name: "Sahyadri Villas 3% by milestones", scope: "project", scopeRef: villas.id, calcType: "percent", value: 300, trigger: "milestone", milestones: [25, 50, 100], effectiveFrom: addDays(today, -400) },
    { name: "Top performer fixed bonus rate", scope: "associate", scopeRef: assocUsers[0].id, calcType: "percent", value: 250, trigger: "payment", effectiveFrom: addDays(today, -400) },
  ]);
  await saveCommissionSettings(actor, { multiLevel: false, maxLevels: 3, autoApprove: false, tdsBps: 200, tdsThresholdPaise: 3000000 }); // demo TDS values only

  // 40 customers: ~70% via associates.
  const custRows = Array.from({ length: 40 }, (_, i) => {
    const viaAssoc = i % 10 < 7;
    return {
      name: person(), phone: phone(), email: `customer${i + 1}@example.com`, address: `${int(1, 200)}, ${pick(["Kothrud", "Aundh", "Wakad", "Baner", "Hadapsar"])}, Pune`,
      pan: `KLMNO${2000 + i}P`, source: viaAssoc ? ("associate" as const) : ("direct" as const),
      associateId: viaAssoc ? assocUsers[i % assocUsers.length].id : null,
    };
  });
  const customers = await db.insert(schema.customers).values(custRows).returning();

  // Bookings in varied states, created through the real service so invariants hold.
  const shuffled = [...unitIds].sort(() => rnd() - 0.5);
  const plans = [plan1, plan2, plan3];
  const bookings: { id: string; plan: number; total: number }[] = [];
  for (let i = 0; i < 28; i++) {
    const u = shuffled[i];
    const cust = customers[i];
    const daysAgo = int(10, 170);
    const bookingDate = addDays(today, -daysAgo);
    const planIdx = i % 3;
    const [unit] = await db.select().from(schema.units).where((await import("drizzle-orm")).eq(schema.units.id, u.id));
    const b = await createBooking(actor, {
      customerId: cust.id, unitId: u.id, bookingDate, discount: i % 4 === 0 ? Math.round(unit.totalPrice * 0.02) : 0,
      tokenAmount: Math.round((unit.totalPrice * 0.05) / 1000) * 1000, tokenMode: pick(["upi", "cheque", "bank_transfer"] as const),
      tokenReference: `TKN${int(100000, 999999)}`, paymentPlanId: plans[planIdx].id, idempotencyKey: `seed-bk-${i}`,
    });
    bookings.push({ id: b.id, plan: planIdx, total: b.totalPrice });
  }

  // Payments: most customers pay on time; some lag (=> overdue); a few pay in full.
  const { eq, asc } = await import("drizzle-orm");
  for (let i = 0; i < bookings.length; i++) {
    const b = bookings[i];
    const insts = await db.select().from(schema.installments).where(eq(schema.installments.bookingId, b.id)).orderBy(asc(schema.installments.seq));
    const behaviour = i % 7 === 0 ? "full" : i % 5 === 0 ? "lagging" : "regular";
    for (const inst of insts) {
      const remaining = inst.amount - inst.paidAmount;
      if (remaining <= 0 || inst.dueDate > today && behaviour !== "full") continue;
      if (behaviour === "lagging" && inst.seq > 1) continue; // leaves overdue instalments
      await recordPayment(actor, {
        bookingId: b.id, amount: behaviour === "regular" && inst.seq % 2 === 0 && remaining > 100000 ? Math.round(remaining * 0.6 / 1000) * 1000 : remaining,
        paidOn: inst.dueDate > today ? today : inst.dueDate, mode: pick(["upi", "bank_transfer", "cheque", "cash"] as const),
        referenceNo: `REF${int(100000, 999999)}`, idempotencyKey: `seed-pay-${i}-${inst.seq}`,
      });
    }
  }
  // One cancellation, and two units on hold.
  await cancelBooking(actor, bookings[27].id, { reason: "Customer unable to arrange funds", charges: 50000 });
  for (const u of shuffled.slice(28, 30)) await holdUnit(actor, u.id, 48);

  // Approve most commission, pay two associates (so ledgers, payouts and a few negative/held cases all show).
  const all = await db.select().from(schema.commissionEntries);
  const approve = all.filter((e) => e.status === "earned" && e.amount > 0).slice(0, Math.floor(all.length * 0.7)).map((e) => e.id);
  await setEntriesStatus(actor, approve, "payable");
  for (const a of [assocUsers[0], assocUsers[1]]) {
    try { await createPayout(actor, { associateId: a.id, mode: "bank_transfer", paidOn: addDays(today, -3), referenceNo: `UTR${int(100000, 999999)}` }); } catch { /* nothing payable */ }
  }

  // Customer portal logins for the first three customers who have a booking (demo only).
  const withBooking = [...new Set((await db.select({ c: schema.bookings.customerId }).from(schema.bookings)).map((r) => r.c))].slice(0, 3);
  for (const cid of withBooking) {
    const c = customers.find((x) => x.id === cid)!;
    const [u] = await db.insert(schema.users).values({ role: "customer", name: c.name, email: c.email!, phone: c.phone, passwordHash: hash }).returning();
    await db.update(schema.customers).set({ userId: u.id }).where(eq(schema.customers.id, cid));
  }
  const portalEmails = customers.filter((c) => withBooking.includes(c.id)).map((c) => c.email).join(" | ");

  // Leads for associates.
  const stages = ["new", "contacted", "site_visit", "negotiation", "lost"] as const;
  await db.insert(schema.leads).values(Array.from({ length: 24 }, (_, i) => ({
    name: person(), phone: phone(), interest: pick(["Green Valley plots", "2 BHK Baner", "Lonavala villa"]), source: pick(["Referral", "Walk-in", "Facebook", "Hoarding"]),
    associateId: assocUsers[i % assocUsers.length].id, status: stages[i % stages.length],
    nextFollowUp: new Date(Date.now() + int(-2, 6) * 86400_000),
  })));

  console.log(`Seeded: 3 projects, ${unitIds.length} units, ${customers.length} customers, ${bookings.length} bookings, 8 associates.`);
  console.log(`Demo logins (password ${DEMO_PASSWORD}): admin@propertyhub.demo | accounts@propertyhub.demo | associate1@propertyhub.demo ... associate8@propertyhub.demo`);
  console.log(`Customer portal logins (same password): ${portalEmails}`);
}

if (process.argv[1]?.endsWith("seed.ts")) {
  seed().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
