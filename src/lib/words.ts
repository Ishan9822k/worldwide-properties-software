const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) { parts.push(`${ones[Math.floor(n / 100)]} Hundred`); n %= 100; }
  if (n >= 20) { parts.push(tens[Math.floor(n / 10)] + (n % 10 ? ` ${ones[n % 10]}` : "")); }
  else if (n > 0) parts.push(ones[n]);
  return parts.join(" ");
}

/** Indian numbering: Crore / Lakh / Thousand. Input in paise. */
export function rupeesInWords(paise: number): string {
  let rupees = Math.floor(Math.abs(paise) / 100);
  const ps = Math.abs(paise) % 100;
  if (rupees === 0 && ps === 0) return "Zero Rupees Only";
  const out: string[] = [];
  const crore = Math.floor(rupees / 1e7); rupees %= 1e7;
  const lakh = Math.floor(rupees / 1e5); rupees %= 1e5;
  const thousand = Math.floor(rupees / 1e3); rupees %= 1e3;
  if (crore) out.push(`${below1000(crore)} Crore`);
  if (lakh) out.push(`${below1000(lakh)} Lakh`);
  if (thousand) out.push(`${below1000(thousand)} Thousand`);
  if (rupees) out.push(below1000(rupees));
  let s = out.join(" ");
  if (s) s += " Rupees";
  if (ps) s += `${s ? " and " : ""}${below1000(ps)} Paise`;
  return `${s} Only`;
}
