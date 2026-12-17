import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildChecker, colName, DEFAULTS as CD, parseChecker, serializeChecker, squarePx } from "@/lib/checker/checker";
import { parseGuide } from "@/lib/edl/guide";
import { buildSpec, DEFAULTS, lineWidth, parseState, resLabel, serialize } from "@/lib/framing/frame";
import { chartLayout, MIN_TYPE, MONO_EM, TITLE_EM } from "@/lib/framing/layout";

const all = { ...DEFAULTS, layers: "gtsmlcxfid", guides: "239,235,185,133", dsf: "uhd,dci4k,2k,hd", cc: "both", sq: "1", title: "Camera Test Hari Pertama", project: "Film Uji", dop: "Nama DoP", director: "Nama Sutradara", production: "Rumah Produksi", notes: "Catatan panjang ".repeat(7), lens: "Cooke Anamorphic/i", focal: "50", tstop: "T2.3", unit: "A" };
const cases: [string, Record<string, string>][] = [
  ["16:9", { cam: "arri-alexa-35", mode: "169", ar: "178" }],
  ["2.39 wide", { cam: "arri-mini-lf", mode: "239", ar: "239" }],
  ["open gate 4:3", { cam: "arri-alexa-35", mode: "og", ar: "133" }],
  ["squeezed anamorphic", { cam: "arri-alexa-35", mode: "og", ar: "239", sq: "2", out: "squeezed" }],
  ["desqueezed", { cam: "arri-alexa-35", mode: "og", ar: "239", sq: "2" }],
  ["1:1 in 8:9", { cam: "arri-alexa-35", mode: "27", ar: "100" }],
  ["small HD film", { kind: "film", scan: "2048", ar: "185", body: "ARRICAM LT", stock: "5219", glass: "1.85" }],
];

describe("framing information layout", () => {
  for (const [name, p] of cases) for (const style of ["blueprint", "slate"]) it(`${name} ${style}: legible, inside the zone, no overlaps`, () => {
    const spec = buildSpec({ ...DEFAULTS, ...all, style, ...p }), l = chartLayout(spec);
    expect(l.fits).toBe(true);
    expect(l.type).toBeGreaterThanOrEqual(spec.H * MIN_TYPE);
    expect(l.blocks.map((b) => b.id)).toContain("title");
    for (const b of l.blocks) {
      expect(b.x).toBeGreaterThanOrEqual(l.zone.x - 1); expect(b.x + b.w).toBeLessThanOrEqual(l.zone.x + l.zone.w + 1);
      expect(b.y).toBeGreaterThanOrEqual(l.zone.y - 1); expect(b.y + b.h).toBeLessThanOrEqual(l.zone.y + l.zone.h + 1);
      expect(b.x + b.w <= spec.W / 2 || b.x >= spec.W / 2).toBe(true); // centre stays free
      for (const o of l.blocks) if (o !== b) expect(b.x + b.w <= o.x || o.x + o.w <= b.x || b.y + b.h <= o.y + 1 || o.y + o.h <= b.y + 1).toBe(true);
      for (const t of b.lines) { expect(t.size).toBeGreaterThanOrEqual(l.type); expect(t.text.length * t.size * (t.title ? TITLE_EM : MONO_EM)).toBeLessThanOrEqual(b.w); }
    }
  });
  it("short content keeps the preferred size; overflow is reported, not shrunk", () => {
    const spec = buildSpec(DEFAULTS), l = chartLayout(spec);
    expect(l.omitted).toEqual([]); expect(l.type).toBe(Math.round(spec.H * 0.022));
    const tight = chartLayout(buildSpec({ ...DEFAULTS, ...all, cam: "arri-alexa-35", mode: "s16", ar: "239", crop: "30" }));
    expect(tight.type).toBeGreaterThanOrEqual(buildSpec({ ...DEFAULTS, cam: "arri-alexa-35", mode: "s16" }).H * MIN_TYPE);
  });
});

describe("new framing fields", () => {
  it("line weight", () => { expect([lineWidth(1, "thin"), lineWidth(1, "normal"), lineWidth(1, "bold")]).toEqual([2, 3, 6]); expect(lineWidth(0.1, "thin")).toBe(1); });
  it("resolution label", () => expect(resLabel(4448, 3096)).toBe("4448 × 3096 · 1.44:1"));
  it("round-trips lens and film fields, strips control chars, old states load", () => {
    const s = { ...DEFAULTS, kind: "film", lw: "bold", lens: "Zeiss", focal: "35", tstop: "T1.9", body: "416", stock: "7219", glass: "S16", speed: "48" };
    expect(parseState(Object.fromEntries(new URLSearchParams(serialize(s))))).toEqual(s);
    expect(buildSpec(s).cine.speed).toBe(48);
    expect(parseState({ lens: "a\u0000b\u0008" }).lens).toBe("a b ");
    const old = parseState({ cam: "arri-mini-lf", title: "Lama" }); expect(old.lw).toBe("normal"); expect(old.lens).toBe("");
  });
});

describe("checker board", () => {
  it("computes whole squares from paper size and square size", () => {
    const c = buildChecker({ ...CD, by: "paper", paper: "a4", cell: "25", margin: "10" });
    expect([c.cols.length, c.rows.length, c.board, c.boardH]).toEqual([11, 7, 297, 210]);
    expect(c.W / c.sx * 25).toBeCloseTo(297, 0);
    const p = buildChecker({ ...CD, by: "paper", paper: "a3", orient: "portrait", cell: "50", margin: "0", layers: "" });
    expect([p.cols.length, p.rows.length]).toEqual([5, 8]);
    expect(buildChecker({ ...CD, by: "paper", paper: "a4", cell: "400" }).cols).toHaveLength(0);
  });
  it("squares are integer and truly square after desqueeze", () => {
    expect(squarePx(180, 1)).toEqual({ sx: 180, sy: 180 });
    for (const sq of [1.3, 1.5, 1.8, 2]) { const { sx, sy } = squarePx(200, sq); expect(Number.isInteger(sx) && Number.isInteger(sy)).toBe(true); expect(sx * sq).toBeCloseTo(sy, 9); }
  });
  for (const edge of ["fill", "whole"]) for (const [sq, out] of [["1", "desqueezed"], ["2", "squeezed"], ["1.3", "desqueezed"]]) it(`centred ${edge} ${sq} ${out}`, () => {
    const c = buildChecker({ ...CD, sq, out, edge });
    expect(c.cols.some((q) => q.a === c.cx)).toBe(true); expect(c.rows.some((r) => r.a === c.cy)).toBe(true);
    expect(c.grid.x * 2 + c.grid.w).toBe(c.W); expect(c.grid.y * 2 + c.grid.h).toBe(c.H);
    expect(c.grid.y).toBeGreaterThanOrEqual(c.bar);
    if (edge === "fill") { expect(c.grid.w).toBe(c.W); expect(c.grid.h).toBe(c.H - 2 * c.bar); }
    else for (const q of c.cols) expect(q.b - q.a).toBe(c.sx);
  });
  it("strip off fills the canvas; board mm; custom limits; URL round trip", () => {
    const c = buildChecker({ ...CD, cam: "custom", cw: "4000", ch: "2000", by: "px", px: "200", layers: "", board: "1000" });
    expect(c.bar).toBe(0); expect(c.grid).toEqual({ x: 0, y: 0, w: 4000, h: 2000 }); expect(c.mm).toBe(50);
    expect(buildChecker({ ...CD, cam: "custom", cw: "9999999", ch: "x" }).W).toBe(16384);
    const s = { ...CD, color: "green", lens: "A" }; expect(parseChecker(Object.fromEntries(new URLSearchParams(serializeChecker(s))))).toEqual(s);
    expect([colName(0), colName(25), colName(26)]).toEqual(["A", "Z", "AA"]);
  });
});

describe("EDL guide", () => {
  const md = readFileSync("docs/TOOL-EDL.md", "utf8"), blocks = parseGuide(md);
  it("parses every table-of-contents anchor and image", () => {
    const ids = new Set(blocks.flatMap((b) => (b.t === "h" ? [b.id] : [])));
    for (const [, id] of md.matchAll(/\]\(#([^)]+)\)/g)) expect(ids).toContain(id);
    expect(blocks.filter((b) => b.t === "img")).toHaveLength(5);
  });
  it("public copies match docs/", () => {
    for (const f of readdirSync("docs/tool-edl")) expect(readFileSync(`public/panduan-edl/${f}`).equals(readFileSync(`docs/tool-edl/${f}`))).toBe(true);
    expect(readFileSync("public/panduan-edl/Panduan-Tool-EDL.pdf").equals(readFileSync("docs/Panduan-Tool-EDL.pdf"))).toBe(true);
  });
});
