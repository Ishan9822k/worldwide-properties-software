import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getSession } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Admin sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const s = await getSession();
  if (s) redirect(s.role === "associate" ? "/associate" : s.role === "customer" ? "/customer" : "/admin");
  const { error } = await searchParams;
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to the admin console."
      footer={<>Are you an associate? <Link href="/associate/login" className="font-medium text-accent hover:underline">Associate sign in</Link> · Customer? <Link href="/customer/login" className="font-medium text-accent hover:underline">Customer sign in</Link></>}
    >
      <LoginForm audience="staff" initialError={typeof error === "string" ? error : undefined} />
    </AuthShell>
  );
}
