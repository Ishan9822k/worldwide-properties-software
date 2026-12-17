import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getSession } from "@/lib/auth";
import { LoginForm } from "../../login/login-form";

export const metadata = { title: "Associate sign in" };

export default async function AssociateLoginPage() {
  const s = await getSession();
  if (s) redirect(s.role === "associate" ? "/associate" : "/admin");
  return (
    <AuthShell
      title="Associate portal"
      subtitle="Track your leads, customers and commission."
      footer={<>Company staff? <Link href="/login" className="font-medium text-accent hover:underline">Admin sign in</Link></>}
    >
      <LoginForm audience="associate" />
    </AuthShell>
  );
}
