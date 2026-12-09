import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { namingSchemes } from "@/db/schema";
import { InputError, pgSafe, record, requireRole } from "../services";
import { EPISODE_PREFIXES, MAX_VALUE, SEPARATORS, TOKEN_TYPES, type Scheme, type TokenType } from "./naming";

export const MAX_SCHEMES = 30;
const schema = z.object({
  sep: z.enum(SEPARATORS),
  pad: z.number().int().min(1).max(6),
  tokens: z.array(z.object({ type: z.enum(TOKEN_TYPES as [TokenType, ...TokenType[]]), on: z.boolean(), value: z.string().max(MAX_VALUE), pre: z.enum(EPISODE_PREFIXES).optional() })).max(TOKEN_TYPES.length)
    .refine((t) => new Set(t.map((x) => x.type)).size === t.length && t.some((x) => x.on)),
});

export function cleanScheme(input: unknown): Scheme {
  const r = schema.safeParse(input);
  if (!r.success) throw new InputError("Skema nama tidak valid. Aktifkan minimal satu bagian.");
  // A saved scheme always uses the date of the day it is used.
  return { ...r.data, tokens: r.data.tokens.map(({ pre, ...t }) => ({ ...t, ...(t.type === "episode" && pre ? { pre } : {}), value: t.type === "date" ? "" : pgSafe(t.value) })) };
}

export async function listSchemes(db: Db, projectId: string) {
  return db.select({ id: namingSchemes.id, name: namingSchemes.name, def: namingSchemes.def }).from(namingSchemes).where(eq(namingSchemes.projectId, projectId)).orderBy(asc(namingSchemes.createdAt));
}

/** Saving under an existing name (case-insensitive) overwrites that scheme. */
export async function saveScheme(db: Db, userId: string, projectId: string, name: string, input: unknown) {
  await requireRole(db, userId, projectId, "tech.edit");
  const clean = pgSafe(String(name ?? "").slice(0, 60)).trim();
  if (!clean) throw new InputError("Nama skema wajib diisi.");
  const def = cleanScheme(input);
  await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(namingSchemes).where(and(eq(namingSchemes.projectId, projectId), sql`lower(${namingSchemes.name}) = lower(${clean})`));
    if (!cur) {
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(namingSchemes).where(eq(namingSchemes.projectId, projectId));
      if (n >= MAX_SCHEMES) throw new InputError(`Maksimal ${MAX_SCHEMES} skema per project.`);
    }
    const [row] = cur
      ? await tx.update(namingSchemes).set({ name: clean, def }).where(eq(namingSchemes.id, cur.id)).returning()
      : await tx.insert(namingSchemes).values({ projectId, name: clean, def }).returning();
    await record(tx, { projectId, userId, entity: "naming_scheme", entityId: row.id, action: cur ? "update" : "create", summary: `${cur ? "Memperbarui" : "Menyimpan"} skema nama "${clean}"` });
  });
}

export async function deleteScheme(db: Db, userId: string, projectId: string, id: string) {
  await requireRole(db, userId, projectId, "tech.edit");
  if (!z.string().uuid().safeParse(id).success) throw new InputError("Skema tidak ditemukan.");
  await db.transaction(async (tx) => {
    const [gone] = await tx.delete(namingSchemes).where(and(eq(namingSchemes.id, id), eq(namingSchemes.projectId, projectId))).returning();
    if (!gone) throw new InputError("Skema tidak ditemukan.");
    await record(tx, { projectId, userId, entity: "naming_scheme", entityId: id, action: "delete", summary: `Menghapus skema nama "${gone.name}"`, before: gone.def });
  });
}
