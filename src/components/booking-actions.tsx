"use client";
import { useState, useTransition } from "react";
import { Button, Card, Field, Input, Select, Textarea } from "./ui";
import { ActionForm } from "./action-form";
import { IdemKey } from "./idem-key";
import { cancelBookingAction, recordPaymentAction, reversePaymentAction } from "@/app/admin/actions";
import { formatINR } from "@/lib/money";

export function RecordPayment({ bookingId, outstanding, today, installments }: { bookingId: string; outstanding: number; today: string; installments: { id: string; label: string; due: number }[] }) {
  return (
    <Card className="p-5">
      <h3 className="font-display text-xl">Record payment</h3>
      <p className="mb-4 text-xs text-muted">Outstanding: {formatINR(outstanding)}. A numbered receipt is generated automatically.</p>
      <ActionForm action={recordPaymentAction} submitLabel="Record payment" onSuccess="Payment recorded. Receipt generated — see the Payments table.">
        {(e) => (
          <div className="grid gap-4 sm:grid-cols-2">
            <IdemKey />
            <input type="hidden" name="bookingId" value={bookingId} />
            <Field label="Amount (₹)" error={e.amount}><Input type="number" name="amount" min={1} step="1" required /></Field>
            <Field label="Date" error={e.paidOn}><Input type="date" name="paidOn" defaultValue={today} required /></Field>
            <Field label="Mode" error={e.mode}>
              <Select name="mode" defaultValue="upi"><option value="upi">UPI</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="dd">Demand draft</option></Select>
            </Field>
            <Field label="Reference (UTR / cheque no.)" error={e.referenceNo}><Input name="referenceNo" /></Field>
            <Field label="Apply to" hint="Defaults to the oldest unpaid instalment." error={e.installmentId}>
              <Select name="installmentId" defaultValue="">
                <option value="">Oldest due first</option>
                {installments.map((i) => <option key={i.id} value={i.id}>{i.label} — {formatINR(i.due)} due</option>)}
              </Select>
            </Field>
            <Field label="Notes" error={e.notes}><Input name="notes" /></Field>
          </div>
        )}
      </ActionForm>
    </Card>
  );
}

export function ReversePayment({ paymentId, receiptNo }: { paymentId: string; receiptNo: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => {
        const reason = window.prompt(`Reason for reversing ${receiptNo}? (e.g. cheque bounced)`);
        if (!reason?.trim()) return;
        start(async () => { const r = await reversePaymentAction(paymentId, reason); setErr(r.ok ? null : r.error); });
      }}>Reverse</Button>
      {err && <span role="alert" className="ml-2 text-xs text-danger">{err}</span>}
    </span>
  );
}

export function CancelBooking({ bookingId, paid }: { bookingId: string; paid: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [charges, setCharges] = useState(0);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!open) return <Button variant="outline" onClick={() => setOpen(true)}>Cancel booking</Button>;
  const refund = Math.max(0, paid / 100 - charges);
  return (
    <Card className="border-danger/40 p-5">
      <h3 className="font-display text-xl text-danger">Cancel booking</h3>
      <p className="mb-4 text-xs text-muted">The unit returns to inventory and open instalments are cancelled. Refund = amount paid − cancellation charges.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Reason (required)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
        <Field label="Cancellation charges (₹)"><Input type="number" min={0} value={charges} onChange={(e) => setCharges(Number(e.target.value))} /></Field>
        <div className="self-end text-sm">Refund due: <b>{formatINR(Math.round(refund * 100))}</b></div>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
      <div className="mt-4 flex gap-2">
        <Button variant="danger" disabled={pending || !reason.trim()} onClick={() => start(async () => {
          const r = await cancelBookingAction(bookingId, reason, charges);
          setMsg(r.ok ? { ok: true, text: `Cancelled. Refund of ${formatINR(r.data!.refund)} is due to the customer.` } : { ok: false, text: r.error });
        })}>{pending ? "Cancelling…" : "Confirm cancellation"}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Keep booking</Button>
      </div>
    </Card>
  );
}
