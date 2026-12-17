import { myProfile } from "@/data/portal";
import { Card } from "@/components/ui";
import { ProfileForms } from "@/components/portal-ui";
import { requireSession } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { logoutAction } from "../../../login/actions";

export const metadata = { title: "Profile" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const s = await requireSession({ role: "associate" });
  const p = await myProfile({ id: s.userId, role: "associate", name: s.name });
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">{translator(s.language)("profile.title")}</h1>
      <Card className="mb-6 p-5"><dl className="grid grid-cols-[7rem_1fr] gap-y-2 text-sm">
        <dt className="text-muted">Name</dt><dd>{p.name}</dd><dt className="text-muted">Code</dt><dd>{p.code}</dd><dt className="text-muted">Email</dt><dd className="break-all">{p.email}</dd><dt className="text-muted">Mobile</dt><dd>{p.phone}</dd>
        <dt className="text-muted">PAN</dt><dd>{p.pan ?? "—"}</dd><dt className="text-muted">Aadhaar</dt><dd>{p.aadhaarMasked ?? "—"}</dd><dt className="text-muted">Joined</dt><dd>{formatDate(p.joinedOn)}</dd>
        <dt className="text-muted">Bank</dt><dd>{p.hasBank ? "On file (encrypted) — contact admin to change" : "Not on file"}</dd></dl></Card>
      <ProfileForms language={p.language} />
      <form action={logoutAction} className="mt-8 md:hidden"><button className="w-full rounded-xl border border-border py-3 text-sm font-medium">Sign out</button></form>
    </>
  );
}
