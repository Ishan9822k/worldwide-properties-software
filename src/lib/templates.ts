/** Notification templates. Defaults live in code; admins override subject/body per key in Settings → Templates. */
export type TemplateKey = "payment_received" | "payout_paid" | "overdue_reminder" | "follow_up_reminder";
export type Template = { subject: string; body: string };

export const TEMPLATE_META: Record<TemplateKey, { label: string; vars: string[]; audience: string }> = {
  payment_received: { label: "Payment received", vars: ["customer", "amount", "receiptNo", "bookingNo", "company"], audience: "Customer" },
  payout_paid: { label: "Commission payout", vars: ["associate", "net", "gross", "tds", "voucherNo", "company"], audience: "Associate" },
  overdue_reminder: { label: "Overdue instalment reminder", vars: ["customer", "amount", "dueDate", "bookingNo", "company"], audience: "Customer" },
  follow_up_reminder: { label: "Lead follow-up reminder", vars: ["associate", "count", "leads", "company"], audience: "Associate" },
};

export const DEFAULT_TEMPLATES: Record<TemplateKey, Template> = {
  payment_received: { subject: "Payment received — {{receiptNo}}", body: "Dear {{customer}},\n\nWe have received your payment of {{amount}} against booking {{bookingNo}}. Receipt number: {{receiptNo}}.\n\nThank you,\n{{company}}" },
  payout_paid: { subject: "Commission payout {{voucherNo}}", body: "Dear {{associate}},\n\nYour commission payout has been processed.\nGross: {{gross}}\nTDS: {{tds}}\nNet paid: {{net}}\nVoucher: {{voucherNo}}\n\nRegards,\n{{company}}" },
  overdue_reminder: { subject: "Payment reminder — booking {{bookingNo}}", body: "Dear {{customer}},\n\nThis is a gentle reminder that {{amount}} for booking {{bookingNo}} was due on {{dueDate}}. Please arrange the payment at the earliest.\n\nThank you,\n{{company}}" },
  follow_up_reminder: { subject: "{{count}} lead follow-up(s) due", body: "Hello {{associate}},\n\nYou have {{count}} lead follow-up(s) due today or overdue:\n{{leads}}\n\n{{company}}" },
};

/** {{var}} substitution. Unknown variables render empty; values are plain text (never evaluated). */
export function render(t: Template, vars: Record<string, string | number>): Template {
  const sub = (s: string) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => Object.hasOwn(vars, k) ? String(vars[k] ?? "") : "");
  return { subject: sub(t.subject), body: sub(t.body) };
}
