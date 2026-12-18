"use client";
import { useLinkStatus } from "next/link";

/** Render inside a <Link>: shows a spinner the instant it is clicked, until the next page is ready. */
export function NavPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`ml-auto size-3.5 shrink-0 rounded-full border-2 border-current border-t-transparent ${pending ? "animate-spin opacity-70" : "hidden"}`} />;
}
