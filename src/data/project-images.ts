import { eq } from "drizzle-orm";
import { getDb, schema, type Executor } from "@/db";
import { audit, DomainError, type Actor } from "./common";

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** Identifies the image type from its first bytes (never trusts the filename or browser-supplied type). */
export function sniffImage(b: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}

/** Validates and stores (or replaces) a project's cover photo. Staff only — callers enforce the inventory.write permission. */
export async function setProjectImage(actor: Actor, projectId: string, file: File, tx?: Executor) {
  if (!file || file.size === 0) throw new DomainError("Choose an image file");
  if (file.size > MAX_IMAGE_BYTES) throw new DomainError("Image is too large (max 3 MB)");
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniffImage(data);
  if (!mime) throw new DomainError("Only JPG, PNG or WebP images are allowed");
  const db = tx ?? (await getDb());
  const [p] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p) throw new DomainError("Project not found", "not_found");
  await db.insert(schema.projectImages).values({ projectId, mime, data }).onConflictDoUpdate({ target: schema.projectImages.projectId, set: { mime, data, updatedAt: new Date() } });
  await db.update(schema.projects).set({ bannerUrl: `/api/project-image/${projectId}?v=${Date.now()}`, updatedAt: new Date() }).where(eq(schema.projects.id, projectId));
  await audit(db, actor, "project.image_set", "project", projectId, null, { mime, bytes: data.length });
}

export async function removeProjectImage(actor: Actor, projectId: string) {
  const db = await getDb();
  await db.delete(schema.projectImages).where(eq(schema.projectImages.projectId, projectId));
  await db.update(schema.projects).set({ bannerUrl: null, updatedAt: new Date() }).where(eq(schema.projects.id, projectId));
  await audit(db, actor, "project.image_remove", "project", projectId, null, null);
}
