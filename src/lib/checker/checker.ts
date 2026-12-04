/** VFX checker board (lens distortion grid). The grid is anchored on the image centre (a square corner sits exactly there);
 *  squares are whole pixels, and square in the desqueezed picture. */
import { CAMERAS } from "@/lib/framing/cameras";
import { SQUEEZES, stripCtl, type Rect } from "@/lib/framing/frame";
import { chartFileName, versionLabel } from "@/lib/naming/naming";

export const COLORS = [{ id: "bw", label: "Hitam / putih" }, { id: "green", label: "Hijau / hitam" }, { id: "blue", label: "Biru / hitam" }];
export const CONTRASTS = ["100", "75", "50", "25"];
export const LAYERS = { x: "Silang tengah", o: "Lingkaran", m: "Penanda sudut", k: "Koordinat kotak", i: "Strip info" } as const;
export const DEFAULTS = { cam: CAMERAS[0].id, mode: "", cw: "3840", ch: "2160", sq: "1", out: "desqueezed", by: "count", count: "12", px: "200", edge: "fill", color: "bw", contrast: "100", layers: "xomi", project: "", lens: "", focal: "", board: "", cell: "50", ver: "1" };
export type CState = typeof DEFAULTS;

export function parseChecker(q: Record<string, string | string[] | undefined>, project = ""): CState {
  const s: CState = { ...DEFAULTS, project };
  for (const k of Object.keys(s) as (keyof CState)[]) { const v = q[k], x = Array.isArray(v) ? v[0] : v; if (typeof x === "string") s[k] = stripCtl(x.slice(0, 120)); }
  return s;
}
export function serializeChecker(s: CState, project = "") {
  const p = new URLSearchParams();
  for (const k of Object.keys(s) as (keyof CState)[]) if (s[k] !== DEFAULTS[k] && !(k === "project" && s[k] === project)) p.set(k, s[k]);
  return p.toString();
}

const clamp = (v: string, lo: number, hi: number, d: number) => (Number.isFinite(+v) && v.trim() ? Math.min(hi, Math.max(lo, Math.round(+v))) : d);
const even = (n: number) => Math.round(n / 2) * 2;
export const MIN_SQUARE = 32;
export const fileNameOf = (c: { project: string; ver: string; W: number; H: number; sx: number; sy: number }, today: string) => chartFileName(c.project, "CHECKER", [`${c.W}x${c.H}`, `${c.sx}x${c.sy}px`], c.ver, today);

/** Whole-pixel square. When the output stays squeezed the pixel cell is sx:sy = 1:squeeze, snapped to the exact integer ratio. */
export function squarePx(want: number, squeeze: number) {
  if (squeeze === 1) { const s = Math.max(MIN_SQUARE, Math.floor(want)); return { sx: s, sy: s }; }
  const t = Math.round(squeeze * 10), gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a), g = gcd(t, 10);
  const a = 10 / g, b = t / g, k = Math.max(Math.ceil(MIN_SQUARE / a), Math.floor(want / b));
  return { sx: k * a, sy: k * b };
}

/** Grid lines from the centre outward. fill = squares run to the edges (cut off there); whole = complete squares only, even margins. */
export function axis(len: number, centre: number, step: number, from: number, to: number, whole: boolean) {
  const lo = whole ? centre - Math.floor((centre - from) / step) * step : from;
  const hi = whole ? centre + Math.floor((to - centre) / step) * step : to;
  const first = centre - Math.ceil((centre - lo) / step) * step, cells: { a: number; b: number; n: number }[] = [];
  for (let p = first; p < hi; p += step) {
    const a = Math.max(lo, p), b = Math.min(hi, p + step);
    if (b > a) cells.push({ a, b, n: Math.round((p - centre) / step) });
  }
  return cells;
}

export function buildChecker(s: CState) {
  const custom = s.cam === "custom";
  const cam = CAMERAS.find((c) => c.id === s.cam) ?? CAMERAS[0], mode = cam.modes.find((m) => m.id === s.mode) ?? cam.modes[0];
  const sensorW = custom ? clamp(s.cw, 320, 16384, 3840) : mode.px[0], H = custom ? clamp(s.ch, 240, 16384, 2160) : mode.px[1];
  const squeeze = SQUEEZES.includes(+s.sq) ? +s.sq : 1, desq = squeeze !== 1 && s.out !== "squeezed";
  const W = desq ? even(sensorW * squeeze) : sensorW;
  // the info strip gets its own band; an equal blank band on top keeps the grid centred on the image centre
  const bar = s.layers.includes("i") ? Math.round(H * 0.04) : 0;
  const count = clamp(s.count, 2, 80, 12);
  const { sx, sy } = squarePx(s.by === "px" ? clamp(s.px, MIN_SQUARE, 4000, 200) : (H - 2 * bar) / count, desq ? 1 : squeeze);
  const cx = Math.floor(W / 2), cy = Math.floor(H / 2), whole = s.edge === "whole";
  const cols = axis(W, cx, sx, 0, W, whole), rows = axis(H, cy, sy, bar, H - bar, whole);
  const grid: Rect = cols.length && rows.length ? { x: cols[0].a, y: rows[0].a, w: cols[cols.length - 1].b - cols[0].a, h: rows[rows.length - 1].b - rows[0].a } : { x: 0, y: 0, w: 0, h: 0 };
  /** Physical print size, measured across the desqueezed picture. A board width wins; otherwise the wanted square size (default 50 mm) sets it. */
  const across = desq || squeeze === 1 ? W : W * squeeze;
  const given = +s.board > 0 && +s.board <= 100000 ? +s.board : 0;
  const mm = given ? (sy * given) / across : +s.cell > 0 && +s.cell <= 2000 ? +s.cell : 50;
  const board = given || (mm * across) / sy, boardH = (mm * H) / sy;
  const size = `${+mm.toFixed(1)} mm (${+(mm / 10).toFixed(2)} cm)`;
  const camera = custom ? "Custom" : `${cam.brand} ${cam.name} · ${mode.label}`;
  const k = (CONTRASTS.includes(s.contrast) ? +s.contrast : 100) / 100;
  const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(127.5 + (v - 127.5) * k).toString(16).padStart(2, "0")).join("");
  const light = s.color === "green" ? hex(0, 255, 0) : s.color === "blue" ? hex(0, 110, 255) : hex(255, 255, 255), dark = hex(0, 0, 0);
  return { W, H, sensorW, squeeze, desq, bar, sx, sy, cx, cy, cols, rows, grid, mm, board, boardH, size, camera, light, dark, layers: s.layers, project: s.project, lens: s.lens, focal: s.focal, ver: versionLabel(s.ver) };
}
export type Checker = ReturnType<typeof buildChecker>;
/** A, B, ... Z, AA, AB ... */
export const colName = (i: number): string => (i < 26 ? "" : colName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
