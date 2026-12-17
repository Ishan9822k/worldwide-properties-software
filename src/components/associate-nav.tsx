"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Home, LogOut, Percent, UserCircle, Users, Briefcase } from "lucide-react";
import { cn } from "./ui";
import { ThemeToggle } from "./theme-toggle";

const ITEMS = [
  { href: "/associate", label: "Home", icon: Home, exact: true },
  { href: "/associate/inventory", label: "Inventory", icon: Building2 },
  { href: "/associate/leads", label: "Leads", icon: Briefcase },
  { href: "/associate/customers", label: "Customers", icon: Users },
  { href: "/associate/commission", label: "Commission", icon: Percent },
  { href: "/associate/profile", label: "Profile", icon: UserCircle },
];

export function AssociateNav({ name, logout }: { name: string; logout: () => Promise<void> }) {
  const path = usePathname();
  const active = (i: (typeof ITEMS)[number]) => (i.exact ? path === i.href : path.startsWith(i.href));
  return (
    <>
      {/* Phone: bottom tab bar */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {ITEMS.map((i) => (
          <Link key={i.href} href={i.href} aria-current={active(i) ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium", active(i) ? "text-accent" : "text-muted")}>
            <i.icon className="size-5" />{i.label}
          </Link>
        ))}
      </nav>
      {/* Desktop: sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-border bg-surface p-5 md:flex">
        <span className="mb-6 flex items-center gap-2 font-display text-xl"><Building2 className="size-6 text-accent" /> PropertyHub</span>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
          {ITEMS.map((i) => <Link key={i.href} href={i.href} aria-current={active(i) ? "page" : undefined} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium", active(i) ? "bg-primary text-primary-fg" : "text-foreground/70 hover:bg-surface-2")}><i.icon className="size-4" />{i.label}</Link>)}
        </nav>
        <div className="border-t border-border pt-4"><div className="mb-3 flex items-center justify-between"><p className="truncate text-sm font-medium">{name}</p><ThemeToggle /></div>
          <form action={logout}><button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-2"><LogOut className="size-4" /> Sign out</button></form></div>
      </aside>
    </>
  );
}
