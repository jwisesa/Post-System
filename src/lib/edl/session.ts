// Work in progress in the EDL tool (one reel + version): autosaved on the device and exportable as one file.
import { z } from "zod";
import { framesToTc, tcToFrames, type EdlEvent } from "./edl";

/** Marker types. `resolve` is the colour name Resolve reads from a marker EDL. */
export const KINDS = [
  { key: "vfx", label: "VFX", resolve: "Red", dot: "bg-red-600" },
  { key: "online", label: "Online", resolve: "Yellow", dot: "bg-yellow-400" },
  { key: "color", label: "Color", resolve: "Green", dot: "bg-green-600" },
  { key: "sound", label: "Sound", resolve: "Purple", dot: "bg-purple-600" },
  { key: "note", label: "Catatan", resolve: "Blue", dot: "bg-blue-600" },
] as const;
export type Kind = (typeof KINDS)[number]["key"];
export const kindOf = (k: Kind) => KINDS.find((x) => x.key === k)!;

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
  markers: z.array(z.object({ f: z.number().int().min(0), note: z.string(), kind: z.enum(["vfx", "online", "color", "sound", "note"]).default("note") })),
  reel: z.string().default(""),
  version: z.string().default(""),
  reelPos: z.enum(["none", "mid", "front"]).default("mid"),
  /** Shot naming convention for this tab only (test cam, teaser); empty = the Technical Page one. */
  convention: z.string().default(""),
  /** Last scene number typed, used for the next VFX shot. */
  scene: z.string().default(""),
  /** VFX shot naming per event index. `num` is assigned once so names do not shift; `name` is a manual override. */
  shots: z.record(z.string(), z.object({ scene: z.string(), num: z.number(), name: z.string() })).default({}),
});
export type Session = z.infer<typeof sessionSchema>;
export type Marker = Session["markers"][number];
export type ShotNames = Session["shots"];

export function readSession(text: string | null): Session | null {
  if (!text?.trimStart().startsWith("{")) return null;
  try { return sessionSchema.safeParse(JSON.parse(text)).data ?? null; } catch { return null; }
}

export const markersIn = (e: EdlEvent, markers: Marker[], fps: number) =>
  markers.filter((m) => m.f >= tcToFrames(e.recIn, fps) && m.f < tcToFrames(e.recOut, fps)).sort((a, b) => a.f - b.f);

/** Scope of work as exported: the typed note (else the EDL marker name), then the markers added in the player. */
export function scopeOf(e: EdlEvent, note: string | undefined, markers: Marker[], fps: number) {
  const own = markersIn(e, markers, fps).map((m) => `${framesToTc(m.f, fps)} [${kindOf(m.kind).label}] ${m.note}`.trim());
  if (!own.length) return note?.trim() || undefined;
  return [note?.trim() || e.locator, ...own].filter(Boolean).join("; ");
}

/** Adds or removes one term in a comma-separated scope. */
export function toggleTerm(scope: string, term: string) {
  const terms = scope.split(",").map((t) => t.trim()).filter(Boolean);
  const rest = terms.filter((t) => t.toLowerCase() !== term.toLowerCase());
  return (rest.length === terms.length ? [...terms, term] : rest).join(", ");
}

/** Reel and version as written in a file name or EDL title: `FILM_R4_LOCK_V3` -> R4, v3. */
export function detectReel(...names: string[]) {
  const find = (re: RegExp) => names.map((n) => re.exec(n)?.[1]).find(Boolean);
  const r = find(/(?:^|[^a-z])(?:reel|r)[ _-]?0?(\d{1,2})(?![\da-z])/i);
  const v = find(/(?:^|[^a-z])v(\d{1,3})(?![\da-z])/i);
  return { reel: r ? `R${r}` : "", version: v ? `v${Number(v)}` : "" };
}

// scenes are compared as typed, ignoring case and leading zeros: "012" = "12", and "12A" is its own scene
const sceneKey = (s: string) => s.trim().toUpperCase().replace(/^0+(?=.)/, "");

/** Next shot number: steps of 10, per reel (each reel is its own session) and per scene; `null` counts every shot. */
export const nextShotNum = (shots: ShotNames, scene: string | null) =>
  Math.max(0, ...Object.values(shots).filter((s) => scene === null || sceneKey(s.scene) === sceneKey(scene)).map((s) => s.num)) + 10;

const SC = /SC(\d+|#+)/i, SH = /SH(\d+|#+)/i, REEL = /(^|_)R(\d+|#+)_/i;
const template = (convention: string) => (SH.test(convention) ? convention.trim() : "PRJ_SC###_SH####");

/** A convention without an `SC` part (e.g. `PRJ_R1_SH0010`) has no scene: shots are numbered through the reel. */
export const usesScene = (convention: string) => SC.test(template(convention));

/** Shot name in the project's convention (Technical Page), with the reel where asked. */
export function buildShotName(o: { convention: string; code: string; reel: string; reelPos: Session["reelPos"]; scene: string; num: number }) {
  let t = template(o.convention);
  if (SC.test(t) && !o.scene.trim()) return "";
  const written = REEL.exec(t)?.[2] ?? "";
  const reel = o.reelPos === "none" ? "" : o.reel || (/^\d+$/.test(written) ? `R${written}` : "");
  const part = reel && o.reelPos === "mid" ? `${reel}_` : "";
  t = REEL.test(t) ? t.replace(REEL, `$1${part}`) : t.replace(SC.test(t) ? SC : SH, `${part}$&`);
  t = t.replace(/^PRJ(?=_)/, o.code || "PRJ");
  const pad = (re: RegExp, v: string | number) => String(v).padStart(re.exec(t)![1].length, "0");
  if (SC.test(t)) t = t.replace(SC, `SC${pad(SC, o.scene.trim())}`);
  t = t.replace(SH, `SH${pad(SH, o.num)}`);
  return reel && o.reelPos === "front" ? `${reel}_${t}` : t;
}

/** What `buildShotName` gets for a tab: its own convention is used as written, without inserting the reel. */
export function namingFor(s: Pick<Session, "convention" | "reel" | "reelPos">, project: { code: string; convention: string }) {
  const own = s.convention.trim();
  return own ? { code: project.code, convention: own, reel: "", reelPos: "mid" as const } : { ...project, reel: s.reel, reelPos: s.reelPos };
}

type Labeled = { f: number; kind: Kind; text: string };

/** Marker EDL for Resolve: Timelines > Import > Timeline Markers from EDL. */
export function resolveMarkerEdl(title: string, items: Labeled[], fps: number) {
  const lines = [`TITLE: ${title}`, "FCM: NON-DROP FRAME", ""];
  items.forEach((m, i) => {
    const a = framesToTc(m.f, fps), b = framesToTc(m.f + 1, fps);
    lines.push(`${String(i + 1).padStart(3, "0")}  001      V     C        ${a} ${b} ${a} ${b}  `, ` |C:ResolveColor${kindOf(m.kind).resolve} |M:${m.text.replace(/[|\r\n]+/g, " ")} |D:1`, "");
  });
  return lines.join("\r\n");
}

/** FCP7 XML with one empty sequence carrying the markers, for Premiere (which does not read markers from an EDL). */
export function premiereMarkerXml(title: string, items: Labeled[], fps: number, startFrame: number) {
  const x = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  const rate = `<rate><timebase>${Math.round(fps)}</timebase><ntsc>${Number.isInteger(fps) ? "FALSE" : "TRUE"}</ntsc></rate>`;
  const end = Math.max(1, ...items.map((m) => m.f - startFrame + 1));
  const markers = items.filter((m) => m.f >= startFrame).map((m) => `<marker><name>${x(m.text)}</name><comment>${x(m.text)}</comment><in>${m.f - startFrame}</in><out>-1</out></marker>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4"><sequence><name>${x(title)}</name><duration>${end}</duration>${rate}
<timecode>${rate}<string>${framesToTc(startFrame, fps)}</string><frame>${startFrame}</frame><displayformat>NDF</displayformat></timecode>
<media><video><track></track></video></media>
${markers}
</sequence></xmeml>
`;
}
