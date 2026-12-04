/** Information layout of the framing chart: two columns of panels (corners + middle), free centre strip for the cross and line tags.
 *  Type never goes below MIN_TYPE x canvas height: text re-wraps first, then the least important rows are left out (reported in `omitted`). */
import { framing, ratio, resolutions, safeRect, deliveryRect, wrapText, type Rect, type Spec } from "./frame";

export const PREF_TYPE = 0.022, MIN_TYPE = 0.015;
export const MONO_EM = 0.62, TITLE_EM = 0.58;
export const GUIDE = ["#c25e00", "#0a6fa8", "#237a3b", "#c2255c", "#6741d9", "#8a6d00"];
export const DEL = ["#0b6e99", "#b4540a", "#2f7d32", "#8e2f7a"];

export type Row = { k?: string; v: string; scale?: number; swatch?: { color: string; dash: boolean }; warn?: boolean; /** 0 = never left out; higher goes first */ drop: number };
export type Block = { id: string; col: 0 | 1; head?: string; rows?: Row[]; chart?: "bars" | "24"; drop?: number };
export type Line = { text: string; size: number; y: number; title: boolean; key: number; swatch?: Row["swatch"]; warn?: boolean };
export type Placed = Rect & { id: string; head?: string; chart?: "bars" | "24"; lines: Line[]; pad: number; cell: number };
export type Packed = { type: number; blocks: Placed[]; omitted: string[]; gap: number; fits: boolean };

/** Height of the colour bars block for row height rh and label font (mirrors ColorChart). */
export const colorBarsHeight = (rh: number, font: number) => rh * 4 + Math.round(rh * 0.2) * 3 + Math.round(font * 1.7);
export const chartSizes = (kind: "bars" | "24", type: number, innerW: number) => {
  if (kind === "bars") { const rh = Math.round(type * 1.35), font = Math.round(type * 0.7); return { cell: rh, font, w: innerW, h: colorBarsHeight(rh, font) }; }
  const cell = Math.floor(Math.min(type * 2, innerW / 6.36)), font = Math.round(type * 0.7), gap = Math.max(2, Math.round(cell * 0.06));
  return { cell, font, w: innerW, h: 4 * (cell + gap) + Math.round(font * 1.6) };
};

function measure(b: Block, type: number, colW: number): Omit<Placed, "x" | "y"> {
  const pad = Math.round(type * 0.6), inner = colW - 2 * pad;
  if (b.chart) { const c = chartSizes(b.chart, type, inner); const w = b.chart === "24" ? Math.min(colW, Math.ceil(Math.max(c.cell * 6.36, type * 12)) + 2 * pad) : colW; return { id: b.id, chart: b.chart, lines: [], pad, cell: c.cell, w, h: c.h + 2 * pad }; }
  let y = pad, w = 0;
  const lines: Line[] = [];
  if (b.head) { y += type * 1.35; w = b.head.length * type * 0.85 * (MONO_EM + 0.1); }
  b.rows!.forEach((r) => {
    const title = !!r.scale && r.scale > 1.2, size = Math.round(type * (r.scale ?? 1)), em = title ? TITLE_EM : MONO_EM, sw = r.swatch ? type * 2.2 : 0;
    const full = r.k ? `${r.k}: ${r.v}` : r.v;
    let parts = wrapText(full, (inner - sw) / (em * size));
    const max = title ? 3 : 4;
    if (parts.length > max) parts = [...parts.slice(0, max - 1), parts[max - 1].slice(0, -1) + "…"];
    let key = r.k ? r.k.length + 2 : 0; // characters of the label still to be dimmed
    parts.forEach((text, i) => {
      lines.push({ text, size, title, y: Math.round(y + size), key: Math.min(key, text.length), swatch: i === 0 ? r.swatch : undefined, warn: r.warn });
      key = Math.max(0, key - text.length - 1);
      w = Math.max(w, text.length * em * size + sw);
      y += size * 1.35;
    });
  });
  return { id: b.id, head: b.head, lines, pad, cell: 0, w: Math.min(colW, Math.ceil(w) + 2 * pad), h: Math.ceil(y + pad * 0.8) };
}

/** First block of a column hugs the top, last one the bottom, the rest share the free space. */
export function pack(blocks: Block[], zone: Rect, h: number, minGap = 0): Packed {
  const min = Math.ceil(h * MIN_TYPE), pref = Math.max(min, Math.round(h * PREF_TYPE));
  let work = blocks.map((b) => ({ ...b, rows: b.rows && [...b.rows] }));
  const omitted: string[] = [];
  const attempt = (type: number, frac: number) => {
    const gap = Math.max(zone.w * frac, minGap), colW = Math.floor((zone.w - gap) / 2), vg = Math.round(type * 0.6);
    let fits = true;
    const out: Placed[] = [];
    for (const col of [0, 1] as const) {
      const m = work.filter((b) => b.col === col && (b.chart || b.rows!.length)).map((b) => ({ src: b, ...measure(b, type, colW) }));
      const used = m.reduce((a, b) => a + b.h, 0), free = zone.h - used;
      if (free < vg * Math.max(0, m.length - 1) || m.some((b) => b.chart && b.cell < type * 0.9)) fits = false;
      const space = m.length > 1 ? Math.max(vg, free / (m.length - 1)) : 0;
      let y = zone.y;
      m.forEach(({ src, ...b }, i) => {
        const bottom = i === m.length - 1 && (i > 0 || src.id === "legend" || src.id === "image");
        out.push({ ...b, x: Math.round(col ? zone.x + zone.w - b.w : zone.x), y: Math.round(bottom ? Math.max(y, zone.y + zone.h - b.h) : y) });
        y += b.h + space;
      });
    }
    return { type, blocks: out, omitted, gap, fits };
  };
  for (const frac of [0.22, 0.1]) for (let t = pref; ; t = Math.max(min, Math.floor(t * 0.94))) {
    const r = attempt(t, frac); if (r.fits) return r; if (t === min) break;
  }
  for (;;) {
    const r = attempt(min, 0.1); if (r.fits) return r;
    let worst: { b: number; r: number; drop: number } | null = null;
    work.forEach((b, i) => {
      if (b.chart && (b.drop ?? 0) >= (worst?.drop ?? 1)) worst = { b: i, r: -1, drop: b.drop! };
      b.rows?.forEach((row, j) => { if (row.drop > 0 && row.drop >= (worst?.drop ?? 1)) worst = { b: i, r: j, drop: row.drop }; });
    });
    if (!worst) return r;
    const w = worst as { b: number; r: number };
    if (w.r < 0) { omitted.push(work[w.b].chart === "24" ? "24-patch" : "Color bars"); work = work.filter((_, i) => i !== w.b); }
    else { const [row] = work[w.b].rows!.splice(w.r, 1); omitted.push(row.k ?? row.v); }
  }
}

/** Everything positional about the chart text, derived from the spec only (so the UI can warn about omitted rows). */
export function chartLayout(spec: Spec) {
  const { W, H, layers: L, info, lens, cine } = spec, on = (k: string) => L.includes(k);
  const sq = spec.desq ? 1 : spec.squeeze, d = framing(W, H, spec.ar, sq);
  const crop = on("f") ? spec.crop : 0, c = safeRect(d, crop);
  // wide canvases are viewed fit-to-width, so type follows the 16:9 height of the width when that is larger
  const ref = Math.max(H, Math.round(Math.min((W * 9) / 16, H * 1.35))), small = Math.ceil(ref * MIN_TYPE), sr = Math.round(Math.min(c.w, c.h) * 0.06), inset = Math.round(sr * 1.35);
  const mx = on("s") ? inset + sr + Math.round(small * 0.6) : inset + small, my = on("l") ? inset + small : Math.round(small * 1.2);
  const zone = { x: c.x + mx, y: c.y + my, w: c.w - 2 * mx, h: c.h - 2 * my };
  const res = resolutions(spec, d);
  const guides = spec.guides.map((g, i) => ({ ...g, r: framing(W, H, g.ar, sq), col: GUIDE[i % GUIDE.length] }));
  const dels = spec.delivery.map((g, i) => ({ ...g, ...deliveryRect(d, g.w, g.h, sq), col: DEL[i % DEL.length] }));
  const rows = (list: (Row | false)[]) => list.filter((r): r is Row => !!r && !!r.v);
  const r = (k: string, v: string, drop: number): Row => ({ k, v, drop });
  const x = on("x"), i = on("i");
  const [aw, ah] = res.active.split(" × ").map(Number);

  const blocks: Block[] = [];
  if (x) blocks.push({ id: "title", col: 0, rows: rows([
    !!info.title && !!info.project && { v: info.project.toUpperCase(), drop: 3 },
    { v: info.title || info.project || "Framing chart", scale: 1.9, drop: 0 },
    { v: spec.camera + (info.unit ? ` · ${info.unit}` : "") + ` · ${info.ver}`, scale: 1.15, drop: 0 },
  ]) });
  if (spec.cc === "bars" || spec.cc === "both") blocks.push({ id: "bars", col: 0, chart: "bars", drop: 8 });
  if (x || i) blocks.push({ id: "image", col: 0, head: "IMAGE", rows: rows([
    r("Recorded", `${res.recorded} · ${ratio(spec.sensorW, spec.sensorH)}`, 0),
    r("Active", `${res.active} · ${ratio(aw, ah)}`, 0),
    spec.desq && r("Desqueezed", res.activeDesq, 1),
    spec.desq && r("Canvas", res.canvas, 1),
    x && r("Mode", spec.mode + (spec.codec ? ` · ${spec.codec}` : ""), 3),
    x && r("Aspect", spec.arLabel + (spec.squeeze !== 1 ? ` · ${spec.squeeze}x squeeze${spec.desq ? " (desqueezed)" : ""}` : ""), 2),
    r("Sensor", `${spec.mm[0]} × ${spec.mm[1]} mm`, 3),
    i && r("Safe area", crop ? `${c.w} × ${c.h} · crop ${crop}%` : "100% of active", 3),
  ]) });
  if (x) blocks.push({ id: "camera", col: 1, head: "CAMERA / LENS", rows: rows([
    spec.film && r("Body", cine.body, 2),
    spec.film && r("Stock", cine.stock, 2),
    spec.film && r("Format", spec.camera, 3),
    spec.film && r("Speed", `${cine.speed} fps`, 2),
    spec.film && r("Ground glass", cine.glass, 4),
    r("Lens", lens.make, 2),
    r("Focal", lens.focal && (/^[\d.\s–-]+$/.test(lens.focal) ? `${lens.focal} mm` : lens.focal), 2),
    r("T-stop", lens.tstop, 2),
    r("Squeeze", spec.squeeze !== 1 ? `${spec.squeeze}x` : "", 3),
    r("Project rate", `${spec.fps} fps`, 4),
    r("DoP", info.dop, 5), r("Director", info.director, 5), r("Production", info.production, 6), r("Notes", info.notes, 7),
  ]) });
  if (spec.cc === "24" || spec.cc === "both") blocks.push({ id: "p24", col: 1, chart: "24", drop: 9 });
  if (x || i) blocks.push({ id: "legend", col: 1, head: "FRAME LINES", rows: [
    { v: `Framing ${spec.arLabel}`, swatch: { color: "#ffffff", dash: false }, drop: 1 },
    ...(crop ? [{ v: `Safety crop ${crop}%`, swatch: { color: "ink", dash: true }, drop: 2 }] : []),
    ...(on("g") ? guides.map((g) => ({ v: `${g.label} · ${g.r.w} × ${g.r.h}`, swatch: { color: g.col, dash: false }, drop: 1 })) : []),
    ...(on("d") ? dels.map((g) => ({ v: `${g.label} ${g.w} × ${g.h} · ${g.upscale ? "UPSCALE " : ""}${g.scale.toFixed(2)}x of ${Math.round(g.srcW)} px`, swatch: { color: g.col, dash: true }, warn: g.upscale, drop: 1 })) : []),
  ] });

  // tags on the lines themselves sit in the free centre strip, which must be wide enough for one on each side of the cross
  const tags = [...(on("g") ? guides.map((g) => ({ label: g.label, top: g.r.y, col: g.col })) : []), ...(on("d") ? dels.map((g) => ({ label: g.label, top: g.rect.y, col: g.col })) : [])];
  const tagW = tags.length ? Math.max(...tags.map((t) => t.label.length)) * MONO_EM * small + small * 0.9 : 0;
  const packed = pack(blocks, zone, ref, tags.length ? 2 * (tagW + small) : 0);
  return { d, c, crop, sq, sr, inset, small, zone, res, guides, dels, tags, ...packed };
}
