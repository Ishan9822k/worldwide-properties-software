/** Money helpers. All amounts are integer paise. */
export const toPaise = (rupees: number | string): number => {
  const n = typeof rupees === "string" ? Number(rupees.replace(/,/g, "")) : rupees;
  if (!Number.isFinite(n)) throw new Error("Invalid amount");
  return Math.round(n * 100);
};

export const fromPaise = (paise: number): number => paise / 100;

/** ₹12,50,000 — Indian digit grouping. */
export function formatINR(paise: number, opts: { decimals?: boolean } = {}): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: opts.decimals ? 2 : 0,
    maximumFractionDigits: opts.decimals ? 2 : 0,
  }).format(rupees);
}

/** Compact: ₹1.25 Cr, ₹12.5 L */
export function formatINRCompact(paise: number): string {
  const r = Math.abs(paise / 100);
  const sign = paise < 0 ? "-" : "";
  if (r >= 1e7) return `${sign}₹${(r / 1e7).toFixed(2).replace(/\.?0+$/, "")} Cr`;
  if (r >= 1e5) return `${sign}₹${(r / 1e5).toFixed(2).replace(/\.?0+$/, "")} L`;
  return `${sign}₹${new Intl.NumberFormat("en-IN").format(Math.round(r))}`;
}

/** Split `total` into parts by integer percents with no paise lost (remainder goes to the last part). */
export function splitByPercent(total: number, percents: number[]): number[] {
  const sum = percents.reduce((a, b) => a + b, 0);
  if (sum !== 100) throw new Error("Percentages must total 100");
  const parts = percents.map((p) => Math.floor((total * p) / 100));
  parts[parts.length - 1] += total - parts.reduce((a, b) => a + b, 0);
  return parts;
}
