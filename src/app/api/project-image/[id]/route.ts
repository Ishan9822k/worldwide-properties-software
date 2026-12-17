import { eq } from "drizzle-orm";
import { getRootDb, schema } from "@/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Project photos are shown to every signed-in role (staff, associates, customers). Anonymous visitors get nothing. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getSession())) return new Response("Forbidden", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const [img] = await (await getRootDb()).select().from(schema.projectImages).where(eq(schema.projectImages.projectId, id));
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), {
    headers: { "Content-Type": img.mime, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'", "Cache-Control": "private, max-age=3600" },
  });
}
