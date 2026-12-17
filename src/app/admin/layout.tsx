import { requireSession } from "@/lib/auth";
import { AdminNav } from "@/components/admin-nav";
import { logoutAction } from "../login/actions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession({ staff: true });
  return (
    <div className="min-h-dvh">
      <AdminNav name={s.name} role={s.role} logout={logoutAction} />
      <main className="mx-auto min-w-0 max-w-7xl overflow-x-clip px-4 py-6 sm:px-8 lg:ml-72 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
