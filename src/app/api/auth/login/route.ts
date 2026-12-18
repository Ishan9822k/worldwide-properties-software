import { NextResponse, type NextRequest } from "next/server";
import { signInWithCredentials } from "@/lib/login";

export const dynamic = "force-dynamic";

function loginPath(audience: unknown): string {
  return audience === "associate" ? "/associate/login" : audience === "customer" ? "/customer/login" : "/login";
}

export async function POST(req: NextRequest) {
  const ct = req.headers.get("content-type") ?? "";
  let data: Record<string, unknown> = {};
  try {
    if (ct.includes("application/json")) {
      data = (await req.json()) as Record<string, unknown>;
    } else {
      const form = await req.formData();
      data = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const res = await signInWithCredentials(data, ip);
  const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");

  if (wantsJson) {
    return res.ok
      ? NextResponse.json({ ok: true, redirectTo: res.redirectTo })
      : NextResponse.json({ ok: false, error: res.error }, { status: res.status });
  }

  if (res.ok) return NextResponse.redirect(new URL(res.redirectTo, req.url), 303);
  const back = new URL(loginPath(data.audience), req.url);
  back.searchParams.set("error", res.error);
  return NextResponse.redirect(back, 303);
}
