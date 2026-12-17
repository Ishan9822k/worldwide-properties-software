import { renderToBuffer, Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { rupeesInWords } from "./words";
import { formatDate } from "./format";

const st = StyleSheet.create({
  page: { padding: 40, fontSize: 10, color: "#222", fontFamily: "Helvetica" },
  head: { borderBottomWidth: 2, borderBottomColor: "#b8893a", paddingBottom: 12, marginBottom: 18, flexDirection: "row", justifyContent: "space-between" },
  brand: { fontSize: 20, color: "#14213d", fontFamily: "Times-Bold" }, title: { fontSize: 14, color: "#14213d", fontFamily: "Times-Bold", textAlign: "right" },
  small: { fontSize: 8, color: "#666", marginTop: 2 }, row: { flexDirection: "row", marginBottom: 6 }, label: { width: 120, color: "#666" }, val: { flex: 1, fontFamily: "Helvetica-Bold" },
  th: { flexDirection: "row", backgroundColor: "#14213d", color: "#fff", padding: 5, marginTop: 14, fontFamily: "Helvetica-Bold" },
  tr: { flexDirection: "row", padding: 5, borderBottomWidth: 0.5, borderBottomColor: "#ddd" },
  box: { marginTop: 16, padding: 12, backgroundColor: "#f8f6f1", borderLeftWidth: 4, borderLeftColor: "#b8893a" },
  foot: { position: "absolute", bottom: 40, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: "#666" },
});
const inr = (p: number) => `Rs. ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2 }).format(p / 100)}`;

/** Returns null when the payout doesn't exist. Authorisation is the caller's job. */
export async function buildVoucherPdf(payoutId: string, onlyAssociateId?: string): Promise<{ buffer: Buffer; filename: string } | null> {
  const db = await getDb();
  const [p] = await db.select().from(schema.payouts).where(eq(schema.payouts.id, payoutId));
  if (!p || (onlyAssociateId && p.associateId !== onlyAssociateId)) return null;
  const [a] = await db.select({ name: schema.users.name, code: schema.associates.associateCode, pan: schema.associates.pan }).from(schema.associates).innerJoin(schema.users, eq(schema.users.id, schema.associates.userId)).where(eq(schema.associates.userId, p.associateId));
  const items = await db.select({ amount: schema.commissionEntries.amount, bookingNo: schema.bookings.bookingNo, unitNo: schema.units.unitNo, customer: schema.customers.name, expl: schema.commissionEntries.explanation })
    .from(schema.payoutItems).innerJoin(schema.commissionEntries, eq(schema.commissionEntries.id, schema.payoutItems.commissionEntryId))
    .innerJoin(schema.bookings, eq(schema.bookings.id, schema.commissionEntries.bookingId)).innerJoin(schema.units, eq(schema.units.id, schema.bookings.unitId)).innerJoin(schema.customers, eq(schema.customers.id, schema.bookings.customerId))
    .where(eq(schema.payoutItems.payoutId, p.id));
  const [co] = await db.select().from(schema.settings).where(eq(schema.settings.key, "company"));
  const company = (co?.value as { name?: string; address?: string } | undefined) ?? {};
  const buffer = await renderToBuffer(
    <Document title={`Voucher ${p.voucherNo}`}>
      <Page size="A4" style={st.page}>
        <View style={st.head}><View><Text style={st.brand}>{company.name ?? "PropertyHub Realty"}</Text><Text style={st.small}>{company.address ?? "Pune, Maharashtra"}</Text></View>
          <View><Text style={st.title}>COMMISSION PAYOUT VOUCHER</Text><Text style={st.small}>{p.voucherNo}</Text></View></View>
        <View style={st.row}><Text style={st.label}>Paid to</Text><Text style={st.val}>{a.name} ({a.code}){a.pan ? `  |  PAN ${a.pan}` : ""}</Text></View>
        <View style={st.row}><Text style={st.label}>Date</Text><Text style={st.val}>{formatDate(p.paidOn)}</Text></View>
        <View style={st.row}><Text style={st.label}>Mode / reference</Text><Text style={st.val}>{p.mode.replace("_", " ").toUpperCase()}{p.referenceNo ? `  |  ${p.referenceNo}` : ""}</Text></View>
        <View style={st.th}><Text style={{ width: 110 }}>Booking</Text><Text style={{ width: 60 }}>Unit</Text><Text style={{ flex: 1 }}>Customer</Text><Text style={{ width: 90, textAlign: "right" }}>Commission</Text></View>
        {items.map((i, k) => <View key={k} style={st.tr}><Text style={{ width: 110 }}>{i.bookingNo}</Text><Text style={{ width: 60 }}>{i.unitNo}</Text><Text style={{ flex: 1 }}>{i.customer}</Text><Text style={{ width: 90, textAlign: "right" }}>{inr(i.amount)}</Text></View>)}
        <View style={st.box}>
          <View style={st.row}><Text style={st.label}>Gross commission</Text><Text style={st.val}>{inr(p.grossAmount)}</Text></View>
          <View style={st.row}><Text style={st.label}>TDS deducted</Text><Text style={st.val}>{inr(p.tdsAmount)}</Text></View>
          <View style={st.row}><Text style={st.label}>Net paid</Text><Text style={{ ...st.val, fontSize: 14, color: "#14213d" }}>{inr(p.netAmount)}</Text></View>
          <Text style={{ marginTop: 4 }}>{rupeesInWords(p.netAmount)}</Text>
        </View>
        <View style={st.foot}><Text>Computer-generated voucher. TDS treatment as configured by the company.</Text><Text>Authorised signatory</Text></View>
      </Page>
    </Document>,
  );
  return { buffer, filename: `${p.voucherNo.replace(/\//g, "-")}.pdf` };
}
