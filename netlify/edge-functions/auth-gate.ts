/**
 * Fast CDN edge cookie gate matching Next.js protected routes without triggering
 * @netlify/plugin-nextjs's Windows Node-middleware bundling bug.
 * Full JWT/DB session verification still runs server-side in requireSession()/getSession().
 */
export default async function authGate(req: Request): Promise<Response | undefined> {
  const url = new URL(req.url);
  const { pathname } = url;
  if (pathname === "/associate/login" || pathname === "/customer/login") return;

  const cookie = req.headers.get("cookie") ?? "";
  if (/(?:^|;\s*)ph_session=[^;\s]+/.test(cookie)) return;

  url.pathname = pathname.startsWith("/associate")
    ? "/associate/login"
    : pathname.startsWith("/customer")
      ? "/customer/login"
      : "/login";
  return Response.redirect(url, 307);
}

export const config = {
  path: ["/admin", "/admin/*", "/associate", "/associate/*", "/customer", "/customer/*"],
  excludedPath: ["/associate/login", "/customer/login"],
};
