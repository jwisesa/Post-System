// Link hub. Audit summaries name the link but never contain its URL.
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { projectLinks } from "@/db/schema";
import { InputError, pgSafe, record, requireRole } from "../services";
import { cleanUrl } from "../url";

export const MAX_LINKS = 100;
export type LinkInput = { title: string; url: string; category: string; note: string; pinned: boolean; shareable: boolean };

const text = (v: unknown, max: number) => pgSafe(String(v ?? "").slice(0, max)).trim();
function clean(i: LinkInput): LinkInput {
  const title = text(i.title, 100);
  if (!title) throw new InputError("Judul link wajib diisi.");
  return { title, url: cleanUrl(String(i.url ?? "")), category: text(i.category, 40) || "Lainnya", note: text(i.note, 300), pinned: i.pinned === true, shareable: i.shareable === true };
}
const own = (projectId: string, id: string) => {
  if (!z.string().uuid().safeParse(id).success) throw new InputError("Link tidak ditemukan.");
  return and(eq(projectLinks.id, id), eq(projectLinks.projectId, projectId));
};
const order = [desc(projectLinks.pinned), asc(projectLinks.sortOrder), asc(projectLinks.createdAt)];

export async function listLinks(db: Db, projectId: string) {
  return db.select().from(projectLinks).where(eq(projectLinks.projectId, projectId)).orderBy(...order);
}
export type ProjectLink = Awaited<ReturnType<typeof listLinks>>[number];

/** For view-only pages: only flagged links, only the fields a viewer needs. The caller checks the link's "links" section. */
export async function listShareableLinks(db: Db, projectId: string) {
  return db
    .select({ id: projectLinks.id, title: projectLinks.title, url: projectLinks.url, category: projectLinks.category, note: projectLinks.note })
    .from(projectLinks)
    .where(and(eq(projectLinks.projectId, projectId), eq(projectLinks.shareable, true)))
    .orderBy(...order);
}

/** id null: create. */
export async function saveLink(db: Db, userId: string, projectId: string, id: string | null, input: LinkInput) {
  await requireRole(db, userId, projectId, "asset.edit");
  const data = clean(input);
  const flag = data.shareable ? " (boleh dibagikan)" : "";
  await db.transaction(async (tx) => {
    if (!id) {
      const [{ n, max }] = await tx.select({ n: sql<number>`count(*)::int`, max: sql<number>`coalesce(max(${projectLinks.sortOrder}), 0)::int` }).from(projectLinks).where(eq(projectLinks.projectId, projectId));
      if (n >= MAX_LINKS) throw new InputError(`Maksimal ${MAX_LINKS} link per project.`);
      const [row] = await tx.insert(projectLinks).values({ ...data, projectId, createdBy: userId, sortOrder: max + 1 }).returning();
      await record(tx, { projectId, userId, entity: "project_link", entityId: row.id, action: "create", summary: `Menambah link "${data.title}"${flag}`, after: data });
      return;
    }
    const [before] = await tx.select().from(projectLinks).where(own(projectId, id));
    if (!before) throw new InputError("Link tidak ditemukan.");
    await tx.update(projectLinks).set(data).where(eq(projectLinks.id, id));
    // URLs live only in before/after (admin change log, for recovery: there are no backups), never in the summary.
    await record(tx, { projectId, userId, entity: "project_link", entityId: id, action: "update", summary: `Mengubah link "${data.title}"${flag}`, before: { title: before.title, url: before.url, shareable: before.shareable }, after: { title: data.title, url: data.url, shareable: data.shareable } });
  });
}

export async function deleteLink(db: Db, userId: string, projectId: string, id: string) {
  await requireRole(db, userId, projectId, "asset.edit");
  await db.transaction(async (tx) => {
    const [gone] = await tx.delete(projectLinks).where(own(projectId, id)).returning();
    if (!gone) throw new InputError("Link tidak ditemukan.");
    await record(tx, { projectId, userId, entity: "project_link", entityId: id, action: "delete", summary: `Menghapus link "${gone.title}"`, before: gone });
  });
}

/** Swaps a link with its neighbour inside the same group (pinned links always sort first). */
export async function moveLink(db: Db, userId: string, projectId: string, id: string, dir: -1 | 1) {
  await requireRole(db, userId, projectId, "asset.edit");
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(projectLinks).where(eq(projectLinks.projectId, projectId)).orderBy(...order);
    const i = rows.findIndex((r) => r.id === id);
    const j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || !rows[j] || rows[j].pinned !== rows[i].pinned) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    for (const [n, r] of rows.entries()) if (r.sortOrder !== n) await tx.update(projectLinks).set({ sortOrder: n }).where(eq(projectLinks.id, r.id));
    await record(tx, { projectId, userId, entity: "project_link", entityId: id, action: "update", summary: `Mengubah urutan link "${rows[j].title}"` });
  });
}
