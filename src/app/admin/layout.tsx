import { requireSession } from "@/lib/auth";
import { AdminNav } from "@/components/admin-nav";
import { logoutAction } from "../login/actions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession({ staff: true });
  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-fg">Skip to content</a>
      <AdminNav name={s.name} role={s.role} logout={logoutAction} />
      <main id="main" className="mx-auto min-w-0 max-w-7xl overflow-x-clip px-4 py-6 sm:px-8 lg:ml-72 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
