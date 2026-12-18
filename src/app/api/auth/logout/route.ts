import { NextResponse, type NextRequest } from "next/server";
import { destroySession, getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const s = await getSession();
  await destroySession();
  const to = s?.role === "associate" ? "/associate/login" : s?.role === "customer" ? "/customer/login" : "/login";
  return NextResponse.redirect(new URL(to, req.url), 303);
}
