import { Card } from "@/components/ui";
import { ProfileForms } from "@/components/portal-ui";
import { requireSession } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { logoutAction } from "../../../login/actions";

export const metadata = { title: "Profile" };
export const dynamic = "force-dynamic";

export default async function CustomerProfile() {
  const s = await requireSession({ role: "customer" });
  const t = translator(s.language);
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">{t("profile.title")}</h1>
      <Card className="mb-6 p-5"><dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm"><dt className="text-muted">Name</dt><dd>{s.name}</dd><dt className="text-muted">Email</dt><dd className="break-all">{s.email}</dd></dl></Card>
      <ProfileForms language={s.language} kind="customer" />
      <form action={logoutAction} className="mt-8 md:hidden"><button className="w-full rounded-xl border border-border py-3 text-sm font-medium">{t("nav.signout")}</button></form>
    </>
  );
}
