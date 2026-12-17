import Link from "next/link";
import { Building2 } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-[#14213d] p-12 text-[#fdfbf6] lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, #b8893a 0, transparent 40%), radial-gradient(circle at 85% 80%, #25598f 0, transparent 45%)" }} />
        <svg className="absolute inset-0 size-full opacity-[0.06]" aria-hidden><defs><pattern id="g" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#fff" strokeWidth="1" /></pattern></defs><rect width="100%" height="100%" fill="url(#g)" /></svg>
        <div className="relative flex items-center gap-3 font-display text-2xl"><Building2 className="size-7 text-[#d9b05f]" /> PropertyHub</div>
        <div className="relative max-w-lg">
          <p className="font-display text-5xl leading-tight">Every plot, every payment, every partner — <span className="text-[#d9b05f]">in one place.</span></p>
          <p className="mt-5 text-[#fdfbf6]/70">Inventory, bookings, collections and associate commissions with the clarity your business deserves.</p>
        </div>
        <p className="relative text-xs text-[#fdfbf6]/50">© {new Date().getFullYear()} PropertyHub</p>
      </section>
      <section className="relative flex items-center justify-center px-6 py-12">
        <div className="absolute right-5 top-5"><ThemeToggle labelled /></div>
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 font-display text-xl lg:hidden"><Building2 className="size-6 text-accent" /> PropertyHub</div>
          <h1 className="text-3xl font-semibold">{title}</h1>
          <p className="mb-8 mt-1 text-sm text-muted">{subtitle}</p>
          {children}
          {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
          <p className="mt-8 text-center text-xs text-muted"><Link href="/" className="hover:underline">Back to home</Link></p>
        </div>
      </section>
    </main>
  );
}
