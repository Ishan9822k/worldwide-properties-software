import { renderToBuffer, Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { assertBookingVisible } from "@/data/scope";
import { DomainError } from "@/data/common";
import { rupeesInWords } from "@/lib/words";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

const NAVY = "#14213d", GOLD = "#b8893a";
const st = StyleSheet.create({
  page: { padding: 40, fontSize: 10, color: "#222", fontFamily: "Helvetica" },
  head: { borderBottomWidth: 2, borderBottomColor: GOLD, paddingBottom: 12, marginBottom: 18, flexDirection: "row", justifyContent: "space-between" },
  brand: { fontSize: 20, color: NAVY, fontFamily: "Times-Bold" },
  small: { fontSize: 8, color: "#666", marginTop: 2 },
  title: { fontSize: 14, color: NAVY, fontFamily: "Times-Bold", textAlign: "right" },
  row: { flexDirection: "row", marginBottom: 6 },
  label: { width: 110, color: "#666" },
  val: { flex: 1, fontFamily: "Helvetica-Bold" },
  amountBox: { marginTop: 18, padding: 14, backgroundColor: "#f8f6f1", borderLeftWidth: 4, borderLeftColor: GOLD },
  amount: { fontSize: 20, color: NAVY, fontFamily: "Helvetica-Bold" },
  foot: { position: "absolute", bottom: 40, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: "#666" },
  void: { color: "#b4281f", fontFamily: "Helvetica-Bold", fontSize: 14, marginTop: 10 },
});

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  if (!s || !can(s.role, "payments.read")) return new Response("Forbidden", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [p] = await db.select().from(schema.payments).where(eq(schema.payments.id, id));
  if (!p) return new Response("Not found", { status: 404 });
  try {
    await assertBookingVisible(db, { id: s.userId, role: s.role, name: s.name }, p.bookingId);
  } catch (e) {
    if (e instanceof DomainError) return new Response("Not found", { status: 404 });
    throw e;
  }
  const [b] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, p.bookingId));
  const [c] = await db.select().from(schema.customers).where(eq(schema.customers.id, b.customerId));
  const [u] = await db.select().from(schema.units).where(eq(schema.units.id, b.unitId));
  const [proj] = await db.select().from(schema.projects).where(eq(schema.projects.id, u.projectId));
  const [co] = await db.select().from(schema.settings).where(eq(schema.settings.key, "company"));
  const company = (co?.value as { name?: string; address?: string; phone?: string } | undefined) ?? {};

  const inr = (paise: number) => `Rs. ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2 }).format(paise / 100)}`;
  const pdf = await renderToBuffer(
    <Document title={`Receipt ${p.receiptNo}`}>
      <Page size="A4" style={st.page}>
        <View style={st.head}>
          <View>
            <Text style={st.brand}>{company.name ?? "PropertyHub Realty"}</Text>
            <Text style={st.small}>{company.address ?? "Pune, Maharashtra"}</Text>
            <Text style={st.small}>{company.phone ?? ""}</Text>
          </View>
          <View><Text style={st.title}>PAYMENT RECEIPT</Text><Text style={st.small}>{p.receiptNo}</Text></View>
        </View>
        <View style={st.row}><Text style={st.label}>Date</Text><Text style={st.val}>{formatDate(p.paidOn)}</Text></View>
        <View style={st.row}><Text style={st.label}>Received from</Text><Text style={st.val}>{c.name} ({c.phone})</Text></View>
        <View style={st.row}><Text style={st.label}>Booking</Text><Text style={st.val}>{b.bookingNo}</Text></View>
        <View style={st.row}><Text style={st.label}>Property</Text><Text style={st.val}>{proj.name} — Unit {u.unitNo}</Text></View>
        <View style={st.row}><Text style={st.label}>Payment mode</Text><Text style={st.val}>{p.mode.replace("_", " ").toUpperCase()}{p.referenceNo ? `  |  Ref: ${p.referenceNo}` : ""}</Text></View>
        <View style={st.amountBox}>
          <Text style={st.amount}>{inr(p.amount)}</Text>
          <Text style={{ marginTop: 4 }}>{rupeesInWords(p.amount)}</Text>
        </View>
        {p.status === "reversed" && <Text style={st.void}>REVERSED — {p.reversalReason}</Text>}
        <View style={st.foot}>
          <Text>This is a computer-generated receipt. Subject to realisation of cheque/instrument.</Text>
          <Text>Authorised signatory</Text>
        </View>
      </Page>
    </Document>,
  );
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${p.receiptNo.replace(/\//g, "-")}.pdf"`, "Cache-Control": "private, no-store" } });
}
