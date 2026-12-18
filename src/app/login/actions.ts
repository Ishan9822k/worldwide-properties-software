"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { destroySession, getSession } from "@/lib/auth";
import { signInWithCredentials } from "@/lib/login";

export type LoginState = { error?: string };

export async function loginAction(_: LoginState, form: FormData): Promise<LoginState> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const data = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  const res = await signInWithCredentials(data, ip);
  if (!res.ok) return { error: res.error };
  redirect(res.redirectTo);
}

export async function logoutAction() {
  const s = await getSession();
  await destroySession();
  redirect(s?.role === "associate" ? "/associate/login" : s?.role === "customer" ? "/customer/login" : "/login");
}
