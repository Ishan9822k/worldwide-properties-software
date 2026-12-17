import ExcelJS from "exceljs";
import { getDb } from "@/db";
import { getAssociate } from "@/data/associates";
import { balances, ledger } from "@/data/commission";
import { formatDate } from "./format";

/** Commission statement workbook for ONE associate. Callers must have already authorised access to that associate. */
export async function buildStatementXlsx(associateId: string): Promise<{ buffer: Buffer; filename: string } | null> {
  const a = await getAssociate(associateId);
  if (!a) return null;
  const db = await getDb();
  const [rows, bal] = await Promise.all([ledger(db, associateId), balances(db, associateId)]);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Commission statement");
  ws.addRow([`Commission statement — ${a.user.name} (${a.assoc.associateCode})`]).font = { bold: true, size: 14 };
  ws.addRow([`Generated ${formatDate(new Date())}`]);
  ws.addRow([]);
  const head = ws.addRow(["Date", "Booking", "Project", "Unit", "Customer", "Level", "Status", "Amount (₹)", "Running balance (₹)", "How calculated"]);
  head.font = { bold: true };
  for (const r of rows) ws.addRow([formatDate(r.at), r.bookingNo, r.project, r.unitNo, r.customer, r.level, r.status, r.amount / 100, r.running / 100, r.explanation ?? ""]);
  ws.addRow([]);
  ws.addRow(["", "", "", "", "", "", "Awaiting approval", bal.earned / 100]);
  ws.addRow(["", "", "", "", "", "", "Payable", bal.payable / 100]);
  ws.addRow(["", "", "", "", "", "", "Paid", bal.paid / 100]);
  ws.columns.forEach((c, i) => { c.width = [12, 18, 22, 10, 22, 7, 16, 16, 20, 60][i]; });
  ws.getColumn(8).numFmt = "#,##0.00"; ws.getColumn(9).numFmt = "#,##0.00";
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `statement-${a.assoc.associateCode}.xlsx` };
}
