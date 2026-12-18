"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BadgeIndianRupee, Building2, CalendarCheck, Handshake, LayoutDashboard, LogOut, Menu, Percent, ScrollText, Users, X, Target, BarChart3, Settings } from "lucide-react";
import { cn } from "./ui";
import { ThemeToggle } from "./theme-toggle";
import { NavPending } from "./nav-pending";

const ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/projects", label: "Projects & Units", icon: Building2 },
  { href: "/admin/customers", label: "Customers", icon: Users },
  { href: "/admin/bookings", label: "Bookings", icon: CalendarCheck },
  { href: "/admin/payments", label: "Payments", icon: BadgeIndianRupee },
  { href: "/admin/associates", label: "Associates", icon: Handshake, adminOnly: true },
  { href: "/admin/commission", label: "Commission", icon: Percent },
  { href: "/admin/leads", label: "Leads", icon: Target },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/settings", label: "Settings", icon: Settings, adminOnly: true },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText, adminOnly: true },
];

export function AdminNav({ name, role }: { name: string; role: string; logout?: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const items = ITEMS.filter((i) => !i.adminOnly || role === "admin");

  const nav = (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
      {items.map((i) => {
        const active = i.exact ? path === i.href : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            prefetch
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-fg shadow-sm" : "text-foreground/70 hover:bg-surface-2 hover:text-foreground",
            )}
          >
            <i.icon className="size-4" /> {i.label}<NavPending />
          </Link>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="mt-4 border-t border-border pt-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-xs capitalize text-muted">{role}</p>
        </div>
      </div>
      <ThemeToggle labelled className="mb-2 w-full" />
      <form action="/api/auth/logout" method="post">
        <button type="submit" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-foreground"><LogOut className="size-4" /> Sign out</button>
      </form>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
        <span className="flex items-center gap-2 font-display text-lg"><Building2 className="size-5 text-accent" /> PropertyHub</span>
        <span className="ml-auto mr-2"><ThemeToggle /></span>
        <button aria-label="Open menu" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-xl border border-border"><Menu className="size-5" /></button>
      </header>
      {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-border bg-surface p-5 transition-transform lg:z-20 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="mb-6 flex items-center justify-between">
          <span className="flex items-center gap-2 font-display text-xl"><Building2 className="size-6 text-accent" /> PropertyHub</span>
          <button aria-label="Close menu" className="lg:hidden" onClick={() => setOpen(false)}><X className="size-5" /></button>
        </div>
        {nav}
        {footer}
      </aside>
    </>
  );
}
