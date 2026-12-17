import { requireSession } from "@/lib/auth";
import { ASSOCIATE_ITEMS, PortalNav } from "@/components/portal-nav";
import { logoutAction } from "../../login/actions";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession({ role: "associate" });
  return (
    <div className="min-h-dvh pb-24 md:pb-0 md:pl-64" lang={s.language}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-fg">Skip to content</a>
      <PortalNav items={ASSOCIATE_ITEMS} name={s.name} lang={s.language} logout={logoutAction} />
      <main id="main" className="mx-auto min-w-0 max-w-3xl overflow-x-clip px-4 pb-6 pt-16 md:px-8 md:py-10">{children}</main>
    </div>
  );
}
