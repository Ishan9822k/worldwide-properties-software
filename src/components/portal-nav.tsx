"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, CalendarCheck, Home, IndianRupee, LogOut, Network, Percent, UserCircle, Users, Briefcase } from "lucide-react";
import { cn } from "./ui";
import { ThemeToggle } from "./theme-toggle";
import { NavPending } from "./nav-pending";
import { tr, type Key } from "@/lib/i18n";

type Item = { href: string; key: Key; icon: typeof Home; exact?: boolean };
export const ASSOCIATE_ITEMS: Item[] = [
  { href: "/associate", key: "nav.home", icon: Home, exact: true },
  { href: "/associate/inventory", key: "nav.inventory", icon: Building2 },
  { href: "/associate/leads", key: "nav.leads", icon: Briefcase },
  { href: "/associate/customers", key: "nav.customers", icon: Users },
  { href: "/associate/commission", key: "nav.commission", icon: Percent },
  { href: "/associate/team", key: "nav.team", icon: Network },
  { href: "/associate/profile", key: "nav.profile", icon: UserCircle },
];
export const CUSTOMER_ITEMS: Item[] = [
  { href: "/customer", key: "nav.home", icon: Home, exact: true },
  { href: "/customer/payments", key: "nav.payments", icon: IndianRupee },
  { href: "/customer/profile", key: "nav.profile", icon: UserCircle },
];
void CalendarCheck;

export function PortalNav({ items, name, lang }: { items: Item[]; name: string; lang: string; logout?: () => Promise<void> }) {
  const path = usePathname();
  const active = (i: Item) => (i.exact ? path === i.href : path.startsWith(i.href));
  return (
    <>
      <div className="fixed right-3 top-3 z-40 md:hidden"><ThemeToggle labelled className="shadow-sm" /></div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {items.map((i) => (
          <Link key={i.href} href={i.href} prefetch aria-current={active(i) ? "page" : undefined} className={cn("flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium", active(i) ? "text-accent" : "text-muted")}>
            <i.icon className="size-5" aria-hidden />{tr(lang, i.key)}
          </Link>
        ))}
      </nav>
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-border bg-surface p-5 md:flex">
        <span className="mb-6 flex items-center gap-2 font-display text-xl"><Building2 className="size-6 text-accent" aria-hidden /> PropertyHub</span>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
          {items.map((i) => <Link key={i.href} href={i.href} prefetch aria-current={active(i) ? "page" : undefined} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium", active(i) ? "bg-primary text-primary-fg" : "text-foreground/70 hover:bg-surface-2")}><i.icon className="size-4" aria-hidden />{tr(lang, i.key)}<NavPending /></Link>)}
        </nav>
        <div className="border-t border-border pt-4"><div className="mb-3 flex items-center justify-between"><p className="truncate text-sm font-medium">{name}</p></div><ThemeToggle labelled className="mb-2 w-full" />
          <form action="/api/auth/logout" method="post"><button type="submit" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-2"><LogOut className="size-4" aria-hidden /> {tr(lang, "nav.signout")}</button></form></div>
      </aside>
    </>
  );
}
