import { sql } from "drizzle-orm";
import { customType } from "drizzle-orm/pg-core";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/** Money is ALWAYS stored as integer paise (1 INR = 100 paise). Never floats. */
const money = (name: string) => bigint(name, { mode: "number" });
const pk = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const deletedAt = () => timestamp("deleted_at", { withTimezone: true });

export const roleEnum = pgEnum("role", ["admin", "accounts", "associate", "customer"]);
export const userStatusEnum = pgEnum("user_status", ["active", "suspended", "invited"]);
export const projectStatusEnum = pgEnum("project_status", ["upcoming", "ongoing", "completed", "archived"]);
export const unitStatusEnum = pgEnum("unit_status", ["available", "hold", "booked", "sold", "cancelled"]);
export const customerSourceEnum = pgEnum("customer_source", ["direct", "associate"]);
export const leadStatusEnum = pgEnum("lead_status", ["new", "contacted", "site_visit", "negotiation", "booked", "lost"]);
export const bookingStatusEnum = pgEnum("booking_status", ["pending_approval", "active", "completed", "cancelled"]);
export const installmentStatusEnum = pgEnum("installment_status", ["pending", "partial", "paid", "cancelled"]);
export const paymentStatusEnum = pgEnum("payment_status", ["received", "reversed"]);
export const paymentModeEnum = pgEnum("payment_mode", ["cash", "cheque", "upi", "bank_transfer", "card", "dd"]);
export const commissionStatusEnum = pgEnum("commission_status", ["pending", "earned", "payable", "paid", "reversed", "held"]);
export const payoutStatusEnum = pgEnum("payout_status", ["draft", "paid", "cancelled"]);

/* ────── Identity ────── */

export const users = pgTable(
  "users",
  {
    id: pk(),
    role: roleEnum("role").notNull(),
    name: text("name").notNull(),
    phone: varchar("phone", { length: 20 }),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    status: userStatusEnum("status").notNull().default("active"),
    language: varchar("language", { length: 5 }).notNull().default("en"),
    /** Bumped to force-logout every session of this user. */
    sessionVersion: integer("session_version").notNull().default(0),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLogin: timestamp("last_login", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`), index("users_role_idx").on(t.role)],
);

export const associates = pgTable(
  "associates",
  {
    userId: uuid("user_id").primaryKey().references(() => users.id),
    associateCode: varchar("associate_code", { length: 20 }).notNull(),
    parentAssociateId: uuid("parent_associate_id"),
    pan: varchar("pan", { length: 10 }),
    aadhaarMasked: varchar("aadhaar_masked", { length: 14 }),
    address: text("address"),
    /** AES-256-GCM encrypted JSON {accountName, accountNo, ifsc, bank}. */
    bankDetailsEnc: text("bank_details_enc"),
    joinedOn: date("joined_on").notNull().defaultNow(),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("associates_code_uq").on(t.associateCode), index("associates_parent_idx").on(t.parentAssociateId)],
);

/* ────── Inventory ────── */

export const projects = pgTable(
  "projects",
  {
    id: pk(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    type: varchar("type", { length: 30 }).notNull().default("plots"), // plots | flats | villas | mixed
    location: text("location"),
    city: text("city"),
    state: text("state"),
    lat: text("lat"),
    lng: text("lng"),
    description: text("description"),
    status: projectStatusEnum("status").notNull().default("ongoing"),
    launchDate: date("launch_date"),
    bannerUrl: text("banner_url"),
    brochureUrl: text("brochure_url"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex("projects_slug_uq").on(t.slug)],
);

export const units = pgTable(
  "units",
  {
    id: pk(),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    unitNo: varchar("unit_no", { length: 30 }).notNull(),
    type: varchar("type", { length: 30 }).notNull().default("plot"),
    area: integer("area").notNull(), // stored x100 (e.g. 1250.50 sq ft -> 125050)
    areaUnit: varchar("area_unit", { length: 10 }).notNull().default("sqft"),
    facing: varchar("facing", { length: 20 }),
    basePrice: money("base_price").notNull(),
    extraCharges: money("extra_charges").notNull().default(0),
    totalPrice: money("total_price").notNull(),
    status: unitStatusEnum("status").notNull().default("available"),
    holdUntil: timestamp("hold_until", { withTimezone: true }),
    holdBy: uuid("hold_by").references(() => users.id),
    /** Grid position for the inventory map. */
    layoutRow: integer("layout_row"),
    layoutCol: integer("layout_col"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex("units_project_no_uq").on(t.projectId, t.unitNo),
    index("units_project_status_idx").on(t.projectId, t.status),
  ],
);

/* ────── Customers & CRM ────── */

export const customers = pgTable(
  "customers",
  {
    id: pk(),
    name: text("name").notNull(),
    phone: varchar("phone", { length: 20 }).notNull(),
    email: text("email"),
    address: text("address"),
    pan: varchar("pan", { length: 10 }),
    aadhaarMasked: varchar("aadhaar_masked", { length: 14 }),
    source: customerSourceEnum("source").notNull().default("direct"),
    associateId: uuid("associate_id").references(() => associates.userId),
    userId: uuid("user_id").references(() => users.id), // Phase 4 customer portal
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("customers_associate_idx").on(t.associateId), index("customers_phone_idx").on(t.phone)],
);

export const leads = pgTable(
  "leads",
  {
    id: pk(),
    name: text("name").notNull(),
    phone: varchar("phone", { length: 20 }).notNull(),
    interest: text("interest"),
    source: varchar("source", { length: 40 }),
    associateId: uuid("associate_id").references(() => associates.userId),
    status: leadStatusEnum("status").notNull().default("new"),
    nextFollowUp: timestamp("next_follow_up", { withTimezone: true }),
    notes: text("notes"),
    convertedCustomerId: uuid("converted_customer_id").references(() => customers.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("leads_associate_idx").on(t.associateId), index("leads_status_idx").on(t.status)],
);

export const leadActivities = pgTable("lead_activities", {
  id: pk(),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  kind: varchar("kind", { length: 20 }).notNull(), // call | visit | note | follow_up
  outcome: text("outcome"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
});

/** Project cover photo. Bytes live in their own table so everyday project queries never drag image data along. */
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array | string }>({
  dataType: () => "bytea",
  toDriver: (v) => v,
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : typeof v === "string" ? Buffer.from(v.replace(/^\\x/, ""), "hex") : Buffer.from(v)),
});
export const projectImages = pgTable("project_images", {
  projectId: uuid("project_id").primaryKey().references(() => projects.id),
  mime: varchar("mime", { length: 30 }).notNull(),
  data: bytea("data").notNull(),
  updatedAt: updatedAt(),
});

/* ────── Sales ────── */

export const paymentPlans = pgTable("payment_plans", {
  id: pk(),
  name: text("name").notNull(),
  /** [{label, percent, offsetDays}] â€” percentages must total 100. */
  schedule: jsonb("schedule").$type<{ label: string; percent: number; offsetDays: number }[]>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const bookings = pgTable(
  "bookings",
  {
    id: pk(),
    bookingNo: varchar("booking_no", { length: 30 }).notNull(),
    customerId: uuid("customer_id").notNull().references(() => customers.id),
    unitId: uuid("unit_id").notNull().references(() => units.id),
    associateId: uuid("associate_id").references(() => associates.userId),
    bookingDate: date("booking_date").notNull(),
    listPrice: money("list_price").notNull(),
    discount: money("discount").notNull().default(0),
    totalPrice: money("total_price").notNull(), // listPrice - discount
    tokenAmount: money("token_amount").notNull().default(0),
    paymentPlanId: uuid("payment_plan_id").references(() => paymentPlans.id),
    status: bookingStatusEnum("status").notNull().default("active"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    cancellationCharges: money("cancellation_charges"),
    refundAmount: money("refund_amount"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("bookings_no_uq").on(t.bookingNo),
    index("bookings_customer_idx").on(t.customerId),
    index("bookings_associate_idx").on(t.associateId),
    index("bookings_unit_idx").on(t.unitId),
  ],
);

export const installments = pgTable(
  "installments",
  {
    id: pk(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id),
    seq: integer("seq").notNull(),
    label: text("label").notNull(),
    dueDate: date("due_date").notNull(),
    amount: money("amount").notNull(),
    paidAmount: money("paid_amount").notNull().default(0),
    status: installmentStatusEnum("status").notNull().default("pending"),
  },
  (t) => [index("installments_booking_idx").on(t.bookingId), index("installments_due_idx").on(t.status, t.dueDate)],
);

export const payments = pgTable(
  "payments",
  {
    id: pk(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id),
    installmentId: uuid("installment_id").references(() => installments.id),
    amount: money("amount").notNull(),
    paidOn: date("paid_on").notNull(),
    mode: paymentModeEnum("mode").notNull(),
    referenceNo: text("reference_no"),
    receiptNo: varchar("receipt_no", { length: 30 }).notNull(),
    /** Client-supplied key making payment recording idempotent. */
    idempotencyKey: text("idempotency_key"),
    receivedBy: uuid("received_by").references(() => users.id),
    notes: text("notes"),
    status: paymentStatusEnum("status").notNull().default("received"),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
    reversalReason: text("reversal_reason"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("payments_receipt_uq").on(t.receiptNo),
    uniqueIndex("payments_idem_uq").on(t.idempotencyKey),
    index("payments_booking_idx").on(t.bookingId),
    index("payments_paid_on_idx").on(t.paidOn),
  ],
);

export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: pk(),
    paymentId: uuid("payment_id").notNull().references(() => payments.id),
    installmentId: uuid("installment_id").notNull().references(() => installments.id),
    amount: money("amount").notNull(),
  },
  (t) => [index("alloc_payment_idx").on(t.paymentId), index("alloc_inst_idx").on(t.installmentId)],
);

/* ────── Commission (engine built in Phase 2) ────── */

export const commissionRules = pgTable("commission_rules", {
  id: pk(),
  name: text("name").notNull(),
  scope: varchar("scope", { length: 20 }).notNull().default("global"), // global|project|unit_type|associate
  scopeRef: text("scope_ref"),
  calcType: varchar("calc_type", { length: 20 }).notNull(), // percent|fixed_unit|fixed_area|slab
  /** percent in basis points (250 = 2.5%), or paise for fixed types. */
  value: bigint("value", { mode: "number" }),
  slabs: jsonb("slabs").$type<{ from: number; to: number | null; bps: number }[]>(),
  slabBasis: varchar("slab_basis", { length: 20 }), // units | value
  slabMode: varchar("slab_mode", { length: 20 }), // all | incremental
  trigger: varchar("trigger", { length: 20 }).notNull().default("payment"), // booking|payment|milestone
  milestones: jsonb("milestones").$type<number[]>(),
  levelOverrides: jsonb("level_overrides").$type<number[]>(), // bps per upline level
  effectiveFrom: date("effective_from").notNull(),
  effectiveTo: date("effective_to"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const commissionEntries = pgTable(
  "commission_entries",
  {
    id: pk(),
    associateId: uuid("associate_id").notNull().references(() => associates.userId),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id),
    paymentId: uuid("payment_id").references(() => payments.id),
    level: integer("level").notNull().default(0),
    /** For clawback entries: the original entry this one reverses (prevents double clawback). */
    reversesEntryId: uuid("reverses_entry_id"),
    ruleId: uuid("rule_id").references(() => commissionRules.id),
    /** Immutable copy of the rule used â€” history is never rewritten. */
    ruleSnapshot: jsonb("rule_snapshot"),
    baseAmount: money("base_amount").notNull(),
    amount: money("amount").notNull(), // negative for clawbacks
    status: commissionStatusEnum("status").notNull().default("pending"),
    earnedOn: date("earned_on"),
    explanation: text("explanation"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("commission_assoc_idx").on(t.associateId, t.status), index("commission_booking_idx").on(t.bookingId)],
);

export const payouts = pgTable(
  "payouts",
  {
    id: pk(),
    associateId: uuid("associate_id").notNull().references(() => associates.userId),
    grossAmount: money("gross_amount").notNull(),
    tdsAmount: money("tds_amount").notNull().default(0),
    netAmount: money("net_amount").notNull(),
    paidOn: date("paid_on").notNull(),
    mode: paymentModeEnum("mode").notNull(),
    referenceNo: text("reference_no"),
    voucherNo: varchar("voucher_no", { length: 30 }).notNull(),
    status: payoutStatusEnum("status").notNull().default("paid"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("payouts_voucher_uq").on(t.voucherNo)],
);

export const payoutItems = pgTable("payout_items", {
  id: pk(),
  payoutId: uuid("payout_id").notNull().references(() => payouts.id),
  commissionEntryId: uuid("commission_entry_id").notNull().references(() => commissionEntries.id),
});

/* ────── Platform ────── */

export const documents = pgTable("documents", {
  id: pk(),
  ownerType: varchar("owner_type", { length: 20 }).notNull(),
  ownerId: uuid("owner_id").notNull(),
  docType: varchar("doc_type", { length: 30 }).notNull(),
  fileUrl: text("file_url").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  createdAt: createdAt(),
});

export const notifications = pgTable("notifications", {
  id: pk(),
  userId: uuid("user_id").references(() => users.id),
  channel: varchar("channel", { length: 20 }).notNull().default("email"),
  toAddress: text("to_address"),
  templateKey: varchar("template_key", { length: 40 }),
  /** queued | sent | logged (no provider configured) | failed */
  status: varchar("status", { length: 12 }).notNull().default("queued"),
  error: text("error"),
  title: text("title").notNull(),
  body: text("body"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: pk(),
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    action: text("action").notNull(),
    entity: varchar("entity", { length: 40 }).notNull(),
    entityId: text("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_at_idx").on(t.at)],
);

export const settings = pgTable("settings", {
  key: varchar("key", { length: 80 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

/** Sequential, gap-free-per-transaction counters (receipt, booking, voucher numbers). */
export const counters = pgTable("counters", {
  key: varchar("key", { length: 60 }).primaryKey(),
  value: integer("value").notNull().default(0),
});

