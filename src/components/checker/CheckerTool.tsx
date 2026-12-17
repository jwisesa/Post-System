"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { downloadPng } from "@/components/framing/export";
import { chartFonts } from "@/components/framing/fonts";
import { buildChecker, fileNameOf, COLORS, CONTRASTS, LAYERS, MIN_SQUARE, PAPERS, parseChecker, serializeChecker, type CState } from "@/lib/checker/checker";
import { CAMERAS } from "@/lib/framing/cameras";
import { today } from "@/lib/schedule/dates";
import { resLabel, SQUEEZES, toggleLayer } from "@/lib/framing/frame";
import { CheckerBoard } from "./CheckerBoard";

const lbl = "block space-y-1 text-sm";

export function CheckerTool({ slug, project, initial }: { slug: string; project: string; initial: Record<string, string> }) {
  const [s, setS] = useState(() => parseChecker(initial, project));
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const ref = useRef<SVGSVGElement>(null);
  const c = useMemo(() => buildChecker(s), [s]);
  const q = serializeChecker(s, project);
  useEffect(() => { history.replaceState(null, "", q ? `?${q}` : location.pathname); }, [q]);
  const set = (p: Partial<CState>) => setS((v) => ({ ...v, ...p }));
  const cam = CAMERAS.find((x) => x.id === s.cam) ?? CAMERAS[0];
  const field = (k: keyof CState, label: string, ph = "", numeric = false) => (
    <label className={lbl}><span className="muted">{label}</span><input className="w-full" value={s[k]} placeholder={ph} maxLength={120} inputMode={numeric ? "decimal" : undefined} onChange={(e) => set({ [k]: e.target.value })} /></label>
  );
  const select = (k: keyof CState, label: string, options: [string, string][], value = s[k]) => (
    <label className={lbl}><span className="muted">{label}</span><select className="w-full" value={value} onChange={(e) => set({ [k]: e.target.value })}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  );
  async function png() {
    if (!ref.current) return; setBusy(true); setErr("");
    try { await downloadPng(ref.current, c.W, c.H, fileNameOf(c, today())); }
    catch (e) { setErr(`Gagal membuat PNG: ${e instanceof Error ? e.message : "tidak diketahui"}`); } finally { setBusy(false); }
  }
  return (
    <div className="cb-wrap">
      <div className="cb-preview">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" disabled={busy} onClick={png}>{busy ? "Membuat…" : `Unduh PNG ${c.W} × ${c.H}`}</button>
          <Link className="btn-secondary" href={`/admin/p/${slug}/checkerboard/print?${q}`} target="_blank">PDF</Link>
          <button type="button" className="btn-ghost" onClick={() => setS(parseChecker({}, project))}>Reset</button>
        </div>
        <p role="status" className="text-sm text-danger empty:hidden">{err}</p>
        <div className="cb-stage" style={{ aspectRatio: `${c.W} / ${c.H}` }}><CheckerBoard c={c} fonts={chartFonts} svgRef={ref} /></div>
        <p className="text-sm tabular-nums"><b>Tiap kotak {c.size}</b> · ukuran cetak {Math.round(c.board)} × {Math.round(c.boardH)} mm</p>
        <p className="muted text-sm tabular-nums">Kanvas {resLabel(c.W, c.H)} · kotak {c.sx} × {c.sy} px</p>
        <p className="muted text-xs [overflow-wrap:anywhere]">Nama file: <span className="num">{fileNameOf(c, today())}</span></p>
      </div>
      <div className="cb-controls space-y-3">
        {select("by", "Cara menentukan kotak", [["paper", "Ukuran kertas (untuk dicetak)"], ["count", "Resolusi kamera · jumlah kotak vertikal"], ["px", "Resolusi kamera · ukuran kotak (px)"]])}
        {s.by === "paper" && <>
          {select("paper", "Kertas", [...PAPERS.map((x): [string, string] => [x.id, `${x.label} · ${x.mm[0]} × ${x.mm[1]} mm`]), ["custom", "Custom (isi sendiri)"]])}
          {s.paper === "custom" && <div className="grid grid-cols-2 gap-2">{field("pw", "Sisi 1 (mm)", "500", true)}{field("ph", "Sisi 2 (mm)", "700", true)}</div>}
          {select("orient", "Orientasi", [["landscape", "Landscape"], ["portrait", "Portrait"]])}
          <div className="grid grid-cols-2 gap-2">{field("cell", "Ukuran tiap kotak (mm)", "50", true)}{field("margin", "Margin kertas (mm)", "10", true)}</div>
          {c.cols.length
            ? <p className="text-sm tabular-nums"><b>{c.cols.length} kotak horizontal × {c.rows.length} kotak vertikal</b><span className="muted"> · area {+(c.cols.length * c.mm).toFixed(1)} × {+(c.rows.length * c.mm).toFixed(1)} mm</span></p>
            : <p className="tag tag-warn">Kotaknya tidak muat di kertas ini. Kecilkan kotak atau margin, atau pilih kertas yang lebih besar.</p>}
        </>}
        {s.by !== "paper" && <>
        {select("cam", "Kamera", [...CAMERAS.map((x): [string, string] => [x.id, `${x.brand} ${x.name}`]), ["custom", "Custom (isi sendiri)"]])}
        {s.cam === "custom"
          ? <div className="grid grid-cols-2 gap-2">{field("cw", "Lebar (px)", "3840", true)}{field("ch", "Tinggi (px)", "2160", true)}</div>
          : select("mode", "Mode / resolusi", cam.modes.map((m): [string, string] => [m.id, `${m.label} · ${resLabel(m.px[0], m.px[1])}`]), s.mode || cam.modes[0].id)}
        {select("sq", "Lens squeeze", SQUEEZES.map((x): [string, string] => [String(x), x === 1 ? "1.0 (spherical)" : `${x}x`]))}
        {s.sq !== "1" && select("out", "Tampilan hasil", [["desqueezed", "Desqueezed (untuk papan cetak)"], ["squeezed", "Squeezed (piksel sensor)"]])}
        {s.by === "px" ? field("px", `Ukuran kotak, tinggi (px, min ${MIN_SQUARE})`, "200", true) : field("count", "Jumlah kotak vertikal (2–80)", "12", true)}
        {select("edge", "Tepi", [["fill", "Penuhi sampai tepi"], ["whole", "Hanya kotak utuh (margin abu-abu)"]])}
        </>}
        <div className="grid grid-cols-2 gap-2">{select("color", "Warna", COLORS.map((x): [string, string] => [x.id, x.label]))}{select("contrast", "Kontras", CONTRASTS.map((x): [string, string] => [x, `${x}%`]))}</div>
        <fieldset><legend className="muted text-sm">Elemen</legend>
          <div className="grid grid-cols-2 gap-x-3">{Object.entries(LAYERS).map(([k, v]) => <label key={k} className="cb-check"><input type="checkbox" checked={s.layers.includes(k)} onChange={() => set({ layers: toggleLayer(s.layers, k) })} />{v}</label>)}</div>
          <p className="muted text-xs">Koordinat hanya tampil bila kotak cukup besar. Strip info memakai pita tersendiri di bawah (diimbangi pita kosong di atas), grid tidak tertutup.</p>
        </fieldset>
        {field("project", "Proyek")}{field("ver", "Versi", "1", true)}{field("lens", "Lensa", "mis. Cooke S7/i")}{field("focal", "Focal length (mm)", "mis. 35", true)}
        {s.by !== "paper" && <>
        {!s.board.trim() && field("cell", "Ukuran tiap kotak saat dicetak (mm)", "50", true)}
        {field("board", "Atau tentukan lebar papan (mm, opsional)", "kosong = ikut ukuran kotak", true)}
        </>}
        <p className="muted text-xs">Untuk foto di lokasi: cetak versi desqueezed tanpa skala otomatis, ukur satu kotak dengan penggaris, dan pastikan sama dengan angka mm di atas. Papan harus rata, tegak lurus sumbu lensa, dan tengahnya tepat di tengah bingkai.</p>
      </div>
    </div>
  );
}
