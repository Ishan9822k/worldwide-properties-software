import ExcelJS from "exceljs";
import { renderToBuffer, Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { Col, Report } from "@/data/reports";
import { formatDate } from "./format";

const fmt = (c: Col, v: string | number | null | undefined, pdf = false) => {
  if (v === null || v === undefined) return "";
  if (c.type === "money") return (pdf ? "Rs. " : "") + new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2 }).format(Number(v) / 100);
  if (c.type === "int") return new Intl.NumberFormat("en-IN").format(Number(v));
  if (c.type === "pct") return `${v}%`;
  if (c.type === "date") return formatDate(String(v));
  return String(v);
};

export async function reportXlsx(r: Report, range: { from: string; to: string }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(r.title.slice(0, 30));
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  ws.addRow([`${formatDate(range.from)} to ${formatDate(range.to)} · generated ${formatDate(new Date())}`]);
  ws.addRow([]);
  ws.addRow(r.columns.map((c) => c.label)).font = { bold: true };
  for (const row of r.rows) ws.addRow(r.columns.map((c) => (c.type === "money" ? Number(row[c.key] ?? 0) / 100 : c.type === "int" || c.type === "pct" ? Number(row[c.key] ?? 0) : row[c.key] ?? "")));
  if (r.totals) { const t = ws.addRow(r.columns.map((c, i) => (i === 0 ? "Total" : c.key in r.totals! ? (c.type === "money" ? r.totals![c.key] / 100 : r.totals![c.key]) : ""))); t.font = { bold: true }; }
  r.columns.forEach((c, i) => { const col = ws.getColumn(i + 1); col.width = c.type === "text" ? 26 : 16; if (c.type === "money") col.numFmt = "#,##0.00"; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const st = StyleSheet.create({
  page: { padding: 30, fontSize: 8.5, fontFamily: "Helvetica", color: "#222" },
  h1: { fontSize: 16, fontFamily: "Times-Bold", color: "#14213d" }, sub: { color: "#666", marginTop: 3, marginBottom: 12 },
  th: { flexDirection: "row", backgroundColor: "#14213d", color: "#fff", padding: 4, fontFamily: "Helvetica-Bold" },
  tr: { flexDirection: "row", padding: 4, borderBottomWidth: 0.5, borderBottomColor: "#ddd" },
});

export async function reportPdf(r: Report, range: { from: string; to: string }, company: string) {
  const w = `${100 / r.columns.length}%`;
  const cell = (c: Col): { width: string; textAlign: "left" | "right" } => ({ width: w, textAlign: c.type === "text" ? "left" : "right" });
  const doc = (
    <Document>
      <Page size="A4" orientation="landscape" style={st.page}>
        <Text style={st.h1}>{company} — {r.title}</Text>
        <Text style={st.sub}>{formatDate(range.from)} to {formatDate(range.to)} · {r.description}</Text>
        <View style={st.th}>{r.columns.map((c) => <Text key={c.key} style={cell(c)}>{c.label}</Text>)}</View>
        {r.rows.map((row, i) => <View key={i} style={st.tr} wrap={false}>{r.columns.map((c) => <Text key={c.key} style={cell(c)}>{fmt(c, row[c.key], true)}</Text>)}</View>)}
        {r.totals && <View style={[st.tr, { fontFamily: "Helvetica-Bold" }]}>{r.columns.map((c, i) => <Text key={c.key} style={cell(c)}>{i === 0 ? "Total" : c.key in r.totals! ? fmt(c, r.totals![c.key], true) : ""}</Text>)}</View>}
      </Page>
    </Document>
  );
  return Buffer.from(await renderToBuffer(doc));
}
export { fmt as fmtCell };
