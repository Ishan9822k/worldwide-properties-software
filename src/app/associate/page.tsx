import { requireSession } from "@/lib/auth";
import { Card } from "@/components/ui";
import { logoutAction } from "../login/actions";

export const metadata = { title: "Associate portal" };

export default async function AssociateHome() {
  const s = await requireSession({ role: "associate" });
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-3xl font-semibold">Hello, {s.name.split(" ")[0]}</h1>
      <Card className="mt-6 p-6 text-sm text-muted">
        Your associate dashboard, leads, customers and commission ledger arrive in Phase 2. Your account and data isolation are already in place.
      </Card>
      <form action={logoutAction} className="mt-6"><button className="text-sm text-muted underline">Sign out</button></form>
    </main>
  );
}
