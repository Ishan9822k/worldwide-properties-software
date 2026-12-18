import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getSession } from "@/lib/auth";
import { LoginForm } from "../../login/login-form";

export const metadata = { title: "Customer sign in" };

export default async function CustomerLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const s = await getSession();
  if (s) redirect(s.role === "customer" ? "/customer" : s.role === "associate" ? "/associate" : "/admin");
  const { error } = await searchParams;
  return (
    <AuthShell title="Your property account" subtitle="View your booking, payment schedule and receipts.">
      <LoginForm audience="customer" initialError={typeof error === "string" ? error : undefined} />
      <p className="mt-6 text-center text-xs text-muted">Don&apos;t have a login? Ask your property advisor or our office to enable portal access for you.</p>
    </AuthShell>
  );
}
