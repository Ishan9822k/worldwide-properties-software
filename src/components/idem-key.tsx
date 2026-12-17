"use client";
import { useState } from "react";

/** One stable idempotency key per form instance: a double-click or retry can never create two records. */
export function IdemKey() {
  const [key] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random()}`));
  return <input type="hidden" name="idempotencyKey" value={key} />;
}
