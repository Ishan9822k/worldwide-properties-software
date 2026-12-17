import crypto from "node:crypto";

function key(): Buffer {
  const hex = process.env.FIELD_ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) throw new Error("FIELD_ENCRYPTION_KEY must be 64 hex chars");
  return Buffer.from(hex, "hex");
}

/** AES-256-GCM. Output: base64(iv|tag|ciphertext). */
export function encryptField(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64");
}

export function decryptField(payload: string): string {
  const buf = Buffer.from(payload, "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8");
}

/** XXXX XXXX 1234 */
export function maskAadhaar(a: string): string {
  const digits = a.replace(/\D/g, "");
  return digits.length === 12 ? `XXXX XXXX ${digits.slice(8)}` : "";
}
