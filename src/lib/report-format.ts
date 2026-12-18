import type { Col } from "@/data/reports";
import { formatDate } from "./format";

export const fmtCell = (c: Col, v: string | number | null | undefined, pdf = false) => {
  if (v === null || v === undefined) return "";
  if (c.type === "money") return (pdf ? "Rs. " : "") + new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2 }).format(Number(v) / 100);
  if (c.type === "int") return new Intl.NumberFormat("en-IN").format(Number(v));
  if (c.type === "pct") return `${v}%`;
  if (c.type === "date") return formatDate(String(v));
  return String(v);
};
