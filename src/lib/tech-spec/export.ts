// Technical Page export: the same data for the print page and the CSV.
import type { Db } from "@/db/client";
import { csvText } from "../budget/export";
import { HANDOVER_STATUS } from "../handover/catalog";
import { listHandover } from "../handover/service";
import { buildName, pattern } from "../naming/naming";
import { listSchemes } from "../naming/service";
import { today } from "../schedule/dates";
import { getTechSpec } from "../services";
import { TECH_SECTIONS } from "./schema";

/** Only filled fields. The caller must have checked membership. */
export async function techExport(db: Db, projectId: string) {
  const [spec, handover, schemes] = await Promise.all([getTechSpec(db, projectId), listHandover(db, projectId), listSchemes(db, projectId)]);
  return {
    sections: TECH_SECTIONS.map((s) => ({ title: s.title, rows: s.fields.filter((f) => spec[f.key]).map((f) => ({ label: f.label, value: spec[f.key] })) })).filter((s) => s.rows.length),
    handover,
    schemes: schemes.map((s) => ({ name: s.name, pattern: pattern(s.def), example: buildName(s.def, today()) })),
  };
}

export async function techCsvRows(db: Db, projectId: string): Promise<string[][]> {
  const d = await techExport(db, projectId);
  const rows = [
    ...d.sections.flatMap((s) => s.rows.map((r) => [s.title, r.label, r.value, "", "", "", ""])),
    ...d.handover.map((h) => ["Dokumen ke editor offline", h.name, "", HANDOVER_STATUS[h.status], h.pic, h.note, h.url]),
    ...d.schemes.map((s) => ["Penamaan file", s.name, s.pattern, "", "", `Contoh: ${s.example}`, ""]),
  ];
  return [["Bagian", "Item", "Nilai", "Status", "PIC", "Catatan", "Link"], ...rows.map((r) => r.map(csvText))];
}
