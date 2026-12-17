import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;
const { sniffImage, setProjectImage } = await import("@/data/project-images");
const { runMigrations } = await import("@/db/migrate");
const { getRootDb, schema } = await import("@/db");

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const actor = { id: "00000000-0000-0000-0000-000000000001", role: "admin" as const, name: "A" };

describe("project images", () => {
  it("identifies images by content, not by name", () => {
    expect(sniffImage(png)).toBe("image/png");
    expect(sniffImage(jpg)).toBe("image/jpeg");
    expect(sniffImage(Buffer.from("<svg onload=alert(1)>".padEnd(40)))).toBeNull();
    expect(sniffImage(Buffer.from("<html><script>x</script></html>".padEnd(40)))).toBeNull();
  });
  it("stores a valid image, replaces it, and rejects fakes and oversize files", async () => {
    await runMigrations();
    const db = await getRootDb();
    const [u] = await db.insert(schema.users).values({ role: "admin", name: "A", email: "a@t.dev", passwordHash: "x" }).returning();
    const a = { ...actor, id: u.id };
    const [p] = await db.insert(schema.projects).values({ name: "P", slug: "p" }).returning();
    await setProjectImage(a, p.id, new File([png], "a.png", { type: "image/png" }));
    await setProjectImage(a, p.id, new File([jpg], "b.png", { type: "image/png" })); // claimed png, really jpeg
    const rows = await db.select().from(schema.projectImages);
    expect(rows).toHaveLength(1);
    expect(rows[0].mime).toBe("image/jpeg");
    await expect(setProjectImage(a, p.id, new File(["<svg/>"], "x.png", { type: "image/png" }))).rejects.toThrow(/JPG, PNG or WebP/);
    await expect(setProjectImage(a, p.id, new File([Buffer.alloc(3 * 1024 * 1024 + 1)], "big.png"))).rejects.toThrow(/too large/);
    const [after] = await db.select().from(schema.projects);
    expect(after.bannerUrl).toMatch(/^\/api\/project-image\//);
  });
});
