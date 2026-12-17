import Link from "next/link";
import { Search } from "lucide-react";
import { PAGE_SIZE } from "@/data/queries";
import { buttonClass } from "./ui";

export function SearchBar({ q, placeholder, hidden }: { q?: string; placeholder: string; hidden?: Record<string, string | undefined> }) {
  return (
    <form className="relative w-full max-w-sm" role="search">
      {Object.entries(hidden ?? {}).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input name="q" defaultValue={q} placeholder={placeholder} aria-label={placeholder}
        className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25" />
    </form>
  );
}

export function Pagination({ page, total, basePath, params }: { page: number; total: number; basePath: string; params?: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params ?? {})) if (v) sp.set(k, v);
    sp.set("page", String(p));
    return `${basePath}?${sp}`;
  };
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted">
      <span>{total} record{total === 1 ? "" : "s"} · page {page} of {pages}</span>
      <div className="flex gap-2">
        {page > 1 && <Link href={href(page - 1)} className={buttonClass({ variant: "outline", size: "sm" })}>Previous</Link>}
        {page < pages && <Link href={href(page + 1)} className={buttonClass({ variant: "outline", size: "sm" })}>Next</Link>}
      </div>
    </div>
  );
}

export const pageParam = (v: string | undefined) => Math.max(1, Number.parseInt(v ?? "1", 10) || 1);
