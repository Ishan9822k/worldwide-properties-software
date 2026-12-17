import { NextResponse, type NextRequest } from "next/server";

/**
 * Cheap edge gate: no cookie → login. Real verification (signature, user status, session version, role)
 * happens server-side in requireSession()/requirePermission() — this is only a fast first filter.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasCookie = req.cookies.has("ph_session");
  const protectedArea = pathname.startsWith("/admin") || (pathname.startsWith("/associate") && !pathname.startsWith("/associate/login")) || (pathname.startsWith("/customer") && !pathname.startsWith("/customer/login"));
  if (protectedArea && !hasCookie) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.startsWith("/associate") ? "/associate/login" : pathname.startsWith("/customer") ? "/customer/login" : "/login";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*", "/associate/:path*", "/customer/:path*"] };
