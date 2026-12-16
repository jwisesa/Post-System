// Work in progress in the EDL tool: autosaved on the device and exportable as one file to hand over.
import { z } from "zod";
import { framesToTc, tcToFrames, type EdlEvent } from "./edl";

const sessionSchema = z.object({
  v: z.literal(1),
  file: z.string(),
  text: z.string(),
  fps: z.string(),
  handles: z.number().int().min(0),
  pattern: z.string(),
  start: z.number(),
  step: z.number(),
  startTc: z.string(),
  picked: z.array(z.number().int().min(0)),
  notes: z.record(z.string(), z.string()),
  /** Markers added in the player; `f` is the record timecode in frames. */
  markers: z.array(z.object({ f: z.number().int().min(0), note: z.string() })),
});
export type Session = z.infer<typeof sessionSchema>;
export type Marker = Session["markers"][number];

export function readSession(text: string | null): Session | null {
  if (!text?.trimStart().startsWith("{")) return null;
  try { return sessionSchema.safeParse(JSON.parse(text)).data ?? null; } catch { return null; }
}

export const markersIn = (e: EdlEvent, markers: Marker[], fps: number) =>
  markers.filter((m) => m.f >= tcToFrames(e.recIn, fps) && m.f < tcToFrames(e.recOut, fps)).sort((a, b) => a.f - b.f);

/** Scope of work as exported: the typed note (else the EDL marker name), then the markers added in the player. */
export function scopeOf(e: EdlEvent, note: string | undefined, markers: Marker[], fps: number) {
  const own = markersIn(e, markers, fps).map((m) => `${framesToTc(m.f, fps)} ${m.note}`.trim());
  if (!own.length) return note?.trim() || undefined;
  return [note?.trim() || e.locator, ...own].filter(Boolean).join("; ");
}

/** Adds or removes one term in a comma-separated scope. */
export function toggleTerm(scope: string, term: string) {
  const terms = scope.split(",").map((t) => t.trim()).filter(Boolean);
  const rest = terms.filter((t) => t.toLowerCase() !== term.toLowerCase());
  return (rest.length === terms.length ? [...terms, term] : rest).join(", ");
}
