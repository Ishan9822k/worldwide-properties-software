import { requireSession } from "@/lib/auth";
import { AssociateNav } from "@/components/associate-nav";
import { logoutAction } from "../../login/actions";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession({ role: "associate" });
  return (
    <div className="min-h-dvh pb-24 md:pb-0 md:pl-64">
      <AssociateNav name={s.name} logout={logoutAction} />
      <main className="mx-auto min-w-0 max-w-3xl overflow-x-clip px-4 py-6 md:px-8 md:py-10">{children}</main>
    </div>
  );
}
