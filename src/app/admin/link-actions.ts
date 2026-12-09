"use server";
// Link hub, handover checklist and naming schemes. Called from client components; return results for toasts.

import * as h from "@/lib/handover/service";
import * as l from "@/lib/links/service";
import * as n from "@/lib/naming/service";
import { InputError, getTechSpec, setProjectCode, updateTechSpec } from "@/lib/services";
import { runForClient as run } from "./action-helpers";

const done = async () => ({});

export async function saveLinkAction(slug: string, id: string | null, input: l.LinkInput) {
  return run(slug, (db, u, p) => l.saveLink(db, u, p, id, input).then(done));
}
export async function deleteLinkAction(slug: string, id: string) {
  return run(slug, (db, u, p) => l.deleteLink(db, u, p, id).then(done));
}
export async function moveLinkAction(slug: string, id: string, dir: -1 | 1) {
  return run(slug, (db, u, p) => l.moveLink(db, u, p, id, dir).then(done));
}
export async function addDefaultHandoverAction(slug: string) {
  return run(slug, (db, u, p) => h.addDefaultHandover(db, u, p).then(done));
}
export async function addHandoverAction(slug: string, name: string) {
  return run(slug, (db, u, p) => h.addHandover(db, u, p, name).then(done));
}
export async function updateHandoverAction(slug: string, id: string, patch: h.HandoverPatch) {
  return run(slug, (db, u, p) => h.updateHandover(db, u, p, id, patch).then(done));
}
export async function deleteHandoverAction(slug: string, id: string) {
  return run(slug, (db, u, p) => h.deleteHandover(db, u, p, id).then(done));
}
export async function setProjectCodeAction(slug: string, code: string) {
  return run(slug, (db, u, p) => setProjectCode(db, u, p, code).then(done));
}
export async function saveSchemeAction(slug: string, name: string, def: unknown) {
  return run(slug, (db, u, p) => n.saveScheme(db, u, p, name, def).then(done));
}
export async function deleteSchemeAction(slug: string, id: string) {
  return run(slug, (db, u, p) => n.deleteScheme(db, u, p, id).then(done));
}
/** Writes a generated name into the Technical Page's file or shot naming field (supervisor, audited). */
export async function useAsConventionAction(slug: string, key: "fileNaming" | "shotNaming", value: string) {
  return run(slug, async (db, u, p) => {
    if (key !== "fileNaming" && key !== "shotNaming") throw new InputError("Field tidak valid.");
    await updateTechSpec(db, u, p, { ...(await getTechSpec(db, p)), [key]: String(value) }, "Dari generator nama");
    return {};
  });
}
