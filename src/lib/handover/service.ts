// Documents handed to the offline editor. Audit summaries never contain the link URL.
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { handoverItems } from "@/db/schema";
import { InputError, pgSafe, record, requireRole, type Tx } from "../services";
import { cleanUrl } from "../url";
import { HANDOVER_DEFAULTS, HANDOVER_STATUS, type HandoverStatus } from "./catalog";

export const MAX_ITEMS = 60;
const text = (v: unknown, max: number) => pgSafe(String(v ?? "").slice(0, max)).trim();
const cleanName = (v: unknown) => {
  const name = text(v, 100);
  if (!name) throw new InputError("Nama dokumen wajib diisi.");
  return name;
};
const own = (projectId: string, id: string) => {
  if (!z.string().uuid().safeParse(id).success) throw new InputError("Dokumen tidak ditemukan.");
  return and(eq(handoverItems.id, id), eq(handoverItems.projectId, projectId));
};

export async function listHandover(db: Db, projectId: string) {
  return db.select().from(handoverItems).where(eq(handoverItems.projectId, projectId)).orderBy(asc(handoverItems.sortOrder), asc(handoverItems.createdAt));
}
export type HandoverItem = Awaited<ReturnType<typeof listHandover>>[number];

/** Inserts the names that are not there yet (case-insensitive, enforced by the unique index). Returns the number added. */
async function insert(tx: Tx, projectId: string, names: string[]) {
  const [{ n, max }] = await tx.select({ n: sql<number>`count(*)::int`, max: sql<number>`coalesce(max(${handoverItems.sortOrder}), 0)::int` }).from(handoverItems).where(eq(handoverItems.projectId, projectId));
  if (n >= MAX_ITEMS) throw new InputError(`Maksimal ${MAX_ITEMS} dokumen.`);
  return (await tx.insert(handoverItems).values(names.map((name, i) => ({ projectId, name, sortOrder: max + 1 + i }))).onConflictDoNothing().returning()).length;
}

export async function addDefaultHandover(db: Db, userId: string, projectId: string) {
  await requireRole(db, userId, projectId, "asset.edit");
  return db.transaction(async (tx) => {
    const added = await insert(tx, projectId, HANDOVER_DEFAULTS);
    if (added) await record(tx, { projectId, userId, entity: "handover", entityId: projectId, action: "create", summary: `Menambah ${added} dokumen bawaan ke serah terima editor offline` });
    return added;
  });
}

export async function addHandover(db: Db, userId: string, projectId: string, name: string) {
  await requireRole(db, userId, projectId, "asset.edit");
  const clean = cleanName(name);
  await db.transaction(async (tx) => {
    if (!(await insert(tx, projectId, [clean]))) throw new InputError(`"${clean}" sudah ada di daftar.`);
    await record(tx, { projectId, userId, entity: "handover", entityId: projectId, action: "create", summary: `Menambah dokumen serah terima "${clean}"` });
  });
}

export type HandoverPatch = { status?: string; pic?: string; note?: string; url?: string };

export async function updateHandover(db: Db, userId: string, projectId: string, id: string, patch: HandoverPatch) {
  await requireRole(db, userId, projectId, "asset.edit");
  const set: Partial<{ status: HandoverStatus; pic: string; note: string; url: string }> = {};
  if (patch.status !== undefined) {
    if (!Object.hasOwn(HANDOVER_STATUS, patch.status)) throw new InputError("Status tidak valid.");
    set.status = patch.status as HandoverStatus;
  }
  if (patch.pic !== undefined) set.pic = text(patch.pic, 100);
  if (patch.note !== undefined) set.note = text(patch.note, 500);
  if (patch.url !== undefined) set.url = String(patch.url).trim() ? cleanUrl(String(patch.url)) : "";
  if (!Object.keys(set).length) return;
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(handoverItems).where(own(projectId, id));
    if (!before) throw new InputError("Dokumen tidak ditemukan.");
    await tx.update(handoverItems).set(set).where(eq(handoverItems.id, id));
    const status = set.status && set.status !== before.status ? `: ${HANDOVER_STATUS[set.status]}` : "";
    await record(tx, { projectId, userId, entity: "handover", entityId: id, action: "update", summary: `Memperbarui serah terima "${before.name}"${status}`, before, after: set });
  });
}

export async function deleteHandover(db: Db, userId: string, projectId: string, id: string) {
  await requireRole(db, userId, projectId, "asset.edit");
  await db.transaction(async (tx) => {
    const [gone] = await tx.delete(handoverItems).where(own(projectId, id)).returning();
    if (!gone) throw new InputError("Dokumen tidak ditemukan.");
    await record(tx, { projectId, userId, entity: "handover", entityId: id, action: "delete", summary: `Menghapus dokumen serah terima "${gone.name}"`, before: gone });
  });
}
