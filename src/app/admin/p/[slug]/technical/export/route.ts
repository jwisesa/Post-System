import { getDb } from "@/db/client";
import { getCurrentUser } from "@/lib/auth/session";
import { toCsv } from "@/lib/schedule/csv";
import { today } from "@/lib/schedule/dates";
import { getProjectForUser } from "@/lib/services";
import { techCsvRows } from "@/lib/tech-spec/export";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const db = await getDb();
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const row = await getProjectForUser(db, user.id, slug);
  if (!row) return new Response("Not found", { status: 404 });
  return new Response("﻿" + toCsv(await techCsvRows(db, row.project.id)), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${row.project.slug}-technical-${today()}.csv"` },
  });
}
