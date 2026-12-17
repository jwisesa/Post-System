"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { saveShots } from "@/app/admin/shot-actions";
import { Icon } from "@/components/ui/icons";
import { pullListRows, shotInputs, toEdl, shotName, tcToFrames, vfxBreakdownRows, type Edl, type EdlEvent } from "@/lib/edl/edl";
import { KINDS, buildShotName, detectReel, kindOf, markersIn, namingFor, nextShotNum, premiereMarkerXml, readSession, resolveMarkerEdl, scopeOf, usesScene, type Kind, type Marker, type Session, type ShotNames } from "@/lib/edl/session";
import { parseTimeline } from "@/lib/edl/xml";
import { toCsv } from "@/lib/schedule/csv";
import { useToast } from "../ui/toast";
import { VideoPanel, useVideoRef } from "./VideoRef";

const NONE: Edl["events"] = [];

export function download(name: string, text: string, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** VFX breakdown as a printable page (the browser's print dialog saves it as PDF). */
function printBreakdown(title: string, rows: string[][], thumbs: string[]) {
  const w = window.open("", "_blank");
  if (!w) return false;
  const body = rows.slice(1).map(([shot, reel, clip, recIn, recOut, dur, scope, , , , num], i) => `<tr><td>${thumbs[i] ? `<img src="${thumbs[i]}">` : ""}</td><td><b>${esc(shot || `#${num}`)}</b><br>${esc(clip || reel)}</td><td>${esc(recIn)}<br>${esc(recOut)}<br>${esc(dur)} fr</td><td>${esc(scope)}</td></tr>`).join("");
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:12px system-ui;color:#111;margin:16px}h1{font-size:16px}table{width:100%;border-collapse:collapse}th,td{border-top:1px solid #ccc;padding:6px;text-align:left;vertical-align:top}tr{break-inside:avoid}img{width:180px;display:block}td:last-child{width:40%}</style><h1>${esc(title)}</h1><table><thead><tr><th>Frame</th><th>Shot</th><th>Rec TC</th><th>Scope of work</th></tr></thead><tbody>${body}</tbody></table>`);
  w.document.close();
  setTimeout(() => { w.focus(); w.print(); }, 400);
  return true;
}

export const csv = (name: string, rows: string[][]) => download(name, "\uFEFF" + toCsv(rows), "text/csv");

type Naming = { code: string; convention: string };
type Doc = { id: string; session: Session };

/** The events of a session with their exported name and scope of work filled in. */
function enrich(events: EdlEvent[], s: Pick<Session, "notes" | "markers" | "shots" | "reel" | "reelPos" | "convention">, naming: Naming, fps: number) {
  return events.map((e, i) => {
    const shot = s.shots[i];
    const vfx = markersIn(e, s.markers, fps).some((m) => m.kind === "vfx");
    return { ...e, scope: scopeOf(e, s.notes[i], s.markers, fps), name: vfx && shot ? shot.name.trim() || buildShotName({ ...namingFor(s, naming), ...shot }) : undefined, vfx };
  });
}

function newSession(file: string, text: string, edl: Edl, fps: string, prev?: Session): Session {
  return {
    v: 1, file, text, fps: edl.fps || fps, handles: 8, pattern: "", start: 10, step: 10, startTc: "", notes: {}, markers: [], scene: "", shots: {}, convention: "",
    // only events the editor already marked start out ticked; the rest is marked here, against the picture
    picked: edl.events.flatMap((e, i) => (e.locator ? [i] : [])),
    ...detectReel(file, edl.title), reelPos: prev?.reelPos ?? "mid",
  };
}

/** Toggle chip: selected shows as a ring, so only real actions are filled with the accent colour. */
const chip = "btn-secondary aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-[var(--accent)]";
const closeMenu = (e: React.MouseEvent<HTMLElement>) => { if ((e.target as HTMLElement).closest("button")) e.currentTarget.closest("details")!.open = false; };

const tabLabel = (s: Session) => [s.reel, s.version].filter(Boolean).join(" ") || s.file;

export function EdlTool({ slug, techFps, naming, canSave }: { slug: string; techFps: string; naming: Naming; canSave: boolean }) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [activeId, setActiveId] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [unsaved, setUnsaved] = useState(false);
  const storeKey = `edl-docs:${slug || "shared"}`;

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(storeKey) ?? "null") as { docs?: { id: string; session: unknown }[]; active?: string } | null;
      let found = (raw?.docs ?? []).flatMap((d) => { const session = readSession(JSON.stringify(d.session)); return session ? [{ id: String(d.id), session }] : []; });
      const old = found.length ? null : readSession(localStorage.getItem(`edl-session:${slug || "shared"}`));
      if (old) found = [{ id: crypto.randomUUID(), session: old }];
      setDocs(found);
      setActiveId(found.find((d) => d.id === raw?.active)?.id ?? found[0]?.id ?? "");
    } catch { /* storage blocked */ }
    setReady(true);
  }, [storeKey, slug]);

  useEffect(() => {
    if (!ready) return;
    // ponytail: all open reels in one localStorage key (~5 MB); IndexedDB if that fills up
    const write = () => {
      try { localStorage.setItem(storeKey, JSON.stringify({ docs, active: activeId })); setUnsaved(false); } catch { setUnsaved(true); }
    };
    const t = setTimeout(write, 400); // not on every keystroke: a session holds the whole EDL text
    window.addEventListener("pagehide", write);
    return () => { clearTimeout(t); window.removeEventListener("pagehide", write); };
  }, [docs, activeId, ready, storeKey]);

  async function load(f: File | undefined) {
    if (!f) return;
    setError("");
    const raw = await f.text();
    let session = readSession(raw);
    if (!session) {
      const same = docs.find((d) => d.session.text === raw);
      if (same) return setActiveId(same.id);
      try { session = newSession(f.name.replace(/\.[^.]+$/, ""), raw, parseTimeline(raw), techFps || "24", docs.find((d) => d.id === activeId)?.session); }
      catch (e) { return setError(e instanceof Error ? e.message : "File tidak bisa dibaca."); }
    }
    const id = crypto.randomUUID();
    setDocs([...docs, { id, session }]);
    setActiveId(id);
  }

  const doc = docs.find((d) => d.id === activeId) ?? docs[0];
  const remove = (d: Doc) => {
    if (!window.confirm(`Tutup "${tabLabel(d.session)}"? Marker dan notes-nya dihapus dari device ini. Simpan sesi dulu kalau masih diperlukan.`)) return;
    const rest = docs.filter((x) => x.id !== d.id);
    setDocs(rest);
    setActiveId(rest[0]?.id ?? "");
  };

  function allReelsCsv() {
    const rows = docs.flatMap((d) => {
      let edl: Edl;
      try { edl = parseTimeline(d.session.text); } catch { return []; }
      const fps = Number(d.session.fps) || 24;
      const vfx = enrich(edl.events, d.session, naming, fps).filter((e) => e.vfx);
      return vfxBreakdownRows(vfx, { fps, handles: d.session.handles }).slice(1).map((r) => [tabLabel(d.session), ...r]);
    });
    csv("VFXBreakdown_semua_reel.csv", [["Reel / versi", ...vfxBreakdownRows([], { fps: 24, handles: 0 })[0]], ...rows]);
  }

  const drop = {
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); load(e.dataTransfer.files?.[0]); },
  };
  const picker = <input type="file" className="sr-only" onChange={(e) => { load(e.target.files?.[0]); e.target.value = ""; }} />;

  return (
    <div className="space-y-6">
      {docs.length === 0 ? (
        <div className="flex max-w-xl flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong bg-raised px-6 py-10 text-center" {...drop}>
          <label className="btn !min-h-12 cursor-pointer !px-6 !text-base has-[:focus-visible]:outline-2">{picker}Pilih file EDL atau sesi</label>
          <span className="text-[13px] text-ink-2">atau seret file ke sini: EDL (CMX3600), FCP7 XML, FCPXML, atau file sesi. Tersimpan otomatis di device ini.</span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 border-b border-line-strong pb-3" {...drop}>
          {docs.map((d) => (
            <span key={d.id} className="inline-flex items-center">
              <button type="button" className={d.id === doc?.id ? chip : "btn-ghost"} aria-pressed={d.id === doc?.id} title={d.session.file} onClick={() => setActiveId(d.id)}>{tabLabel(d.session)}</button>
              <button type="button" className="btn-ghost btn-icon" aria-label={`Tutup ${tabLabel(d.session)}`} onClick={() => remove(d)}><Icon name="close" /></button>
            </span>
          ))}
          <label className="btn-ghost cursor-pointer has-[:focus-visible]:outline-2">{picker}<Icon name="plus" />Tambah EDL atau sesi</label>
          {docs.length > 1 && <><span className="grow" /><button type="button" className="btn-ghost" onClick={allReelsCsv}><Icon name="download" />VFX CSV semua tab</button></>}
        </div>
      )}

      {error && <p className="tag tag-danger">{error}</p>}
      {unsaved && <p className="tag tag-danger">Autosave gagal (penyimpanan browser penuh atau diblokir). Pakai Simpan sesi supaya kerjaan tidak hilang.</p>}

      {doc && <EdlDoc key={doc.id} initial={doc.session} onChange={(session) => setDocs((all) => all.map((x) => (x.id === doc.id ? { ...x, session } : x)))} slug={slug} techFps={techFps} naming={naming} canSave={canSave} />}
    </div>
  );
}

function EdlDoc({ initial, onChange, slug, techFps, naming, canSave }: { initial: Session; onChange: (s: Session) => void; slug: string; techFps: string; naming: Naming; canSave: boolean }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const { file, text } = initial;
  const edl = useMemo(() => { try { return parseTimeline(text); } catch { return null; } }, [text]);
  const [picked, setPicked] = useState(() => new Set(initial.picked));
  const [fps, setFps] = useState(initial.fps);
  const [handles, setHandles] = useState(initial.handles);
  const [pattern, setPattern] = useState(initial.pattern);
  const [start, setStart] = useState(initial.start);
  const [step, setStep] = useState(initial.step);
  const [notes, setNotes] = useState(initial.notes);
  const [markers, setMarkers] = useState<Marker[]>(initial.markers);
  const [startTc, setStartTc] = useState(initial.startTc);
  const [reel, setReel] = useState(initial.reel);
  const [version, setVersion] = useState(initial.version);
  const [reelPos, setReelPos] = useState(initial.reelPos);
  const [scene, setScene] = useState(initial.scene);
  const [convention, setConvention] = useState(initial.convention);
  const [shots, setShots] = useState<ShotNames>(initial.shots);
  const [query, setQuery] = useState("");
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [page, setPage] = useState(0);

  const session: Session = useMemo(() => ({ v: 1, file, text, fps, handles, pattern, start, step, startTc, picked: [...picked], notes, markers, reel, version, reelPos, convention, scene, shots }), [file, text, fps, handles, pattern, start, step, startTc, picked, notes, markers, reel, version, reelPos, convention, scene, shots]);
  const push = useRef(onChange);
  push.current = onChange;
  useEffect(() => { if (session.text) push.current(session); }, [session]);

  const rate = Number(fps) || 24;
  const video = useVideoRef(edl?.events ?? NONE, rate, startTc);
  const enriched = useMemo(() => (edl ? enrich(edl.events, { notes, markers, shots, reel, reelPos, convention }, naming, rate) : []), [edl, notes, markers, shots, reel, reelPos, convention, naming, rate]);
  const kindsOf = useMemo(() => (edl ? edl.events.map((e) => markersIn(e, markers, rate)) : []), [edl, markers, rate]);
  const events = useMemo(() => enriched.filter((_, i) => picked.has(i) && (!kind || kindsOf[i].some((m) => m.kind === kind))), [enriched, picked, kind, kindsOf]);
  const vfxEvents = events.filter((e) => e.vfx);
  const names = enriched.flatMap((e) => (e.vfx && e.name ? [e.name] : []));
  const dupes = new Set(names.filter((n, i) => names.indexOf(n) !== i));
  const unnamed = enriched.filter((e) => e.vfx && !e.name).length;
  const opts = { fps: rate, handles, pattern, start, step };
  const order = new Map([...picked].sort((a, b) => a - b).map((i, n) => [i, n]));
  const toggle = (i: number) => setPicked((p) => { const n = new Set(p); if (!n.delete(i)) n.add(i); return n; });
  // writing a note on a shot also marks it, otherwise the note would be left out of the exports
  const note = (i: number, v: string) => { setNotes((n) => ({ ...n, [i]: v })); if (v) setPicked((p) => (p.has(i) ? p : new Set(p).add(i))); };
  const all = edl ? edl.events.map((_, i) => i) : [];
  const withScene = usesScene(convention.trim() || naming.convention);
  const numGroup = (v: string) => (withScene ? v : null);
  function renumber() {
    if (!window.confirm("Nomori ulang semua shot VFX di tab ini sesuai urutan timeline? Nama yang diketik manual ikut diganti.")) return;
    const next: ShotNames = {};
    enriched.forEach((e, i) => {
      if (!e.vfx) return;
      const sc = shots[i]?.scene ?? scene;
      next[i] = { scene: sc, num: nextShotNum(next, numGroup(sc)), name: "" };
    });
    setShots(next);
  }
  function addMarker(m: Marker) {
    setMarkers((all) => [...all, m]);
    const i = edl?.events.findIndex((e) => m.f >= tcToFrames(e.recIn, rate) && m.f < tcToFrames(e.recOut, rate)) ?? -1;
    if (i < 0) return;
    setPicked((p) => (p.has(i) ? p : new Set(p).add(i)));
    // a VFX marker makes the event a VFX shot; its number is fixed now so later marks do not shift it
    if (m.kind === "vfx") setShots((s) => (s[i] ? s : { ...s, [i]: { scene, num: nextShotNum(s, numGroup(scene)), name: "" } }));
  }
  function sceneFor(i: number, v: string) {
    const value = v.replace(/[^\dA-Za-z]/g, "").slice(0, 6);
    setScene(value);
    setShots((s) => { const { [i]: _old, ...rest } = s; return { ...rest, [i]: { name: s[i]?.name ?? "", scene: value, num: nextShotNum(rest, numGroup(value)) } }; });
  }
  function exportMarkers(target: "resolve" | "premiere") {
    const items = markers.filter((m) => !kind || m.kind === kind).sort((a, b) => a.f - b.f).map((m) => {
      const e = enriched.find((x) => m.f >= tcToFrames(x.recIn, rate) && m.f < tcToFrames(x.recOut, rate));
      const i = e ? enriched.indexOf(e) : -1;
      const scope = m.kind === "vfx" ? notes[i]?.trim() : "";
      return { f: m.f, kind: m.kind, text: [`[${kindOf(m.kind).label}]`, m.kind === "vfx" && e?.name, scope, m.note].filter(Boolean).join(" ") };
    });
    const base = `${file}${kind ? `_${kindOf(kind).label}` : ""}`;
    if (target === "resolve") download(`${base}_markers_Resolve.edl`, resolveMarkerEdl(base, items, rate));
    else download(`${base}_markers_Premiere.xml`, premiereMarkerXml(base, items, rate, tcToFrames(video.start, rate)), "application/xml");
  }

  function pdf() {
    const idx = enriched.flatMap((e, i) => (events.includes(e) ? [i] : []));
    const missing = url ? idx.filter((i) => video.thumbs[i] === undefined) : [];
    if (missing.length) {
      setWanted(idx);
      return toast({ message: `Menyiapkan ${missing.length} thumbnail. Tekan VFX PDF lagi setelah gambarnya lengkap.` });
    }
    if (!printBreakdown(`VFX Breakdown ${file}`, vfxBreakdownRows(events, opts), idx.map((i) => video.thumbs[i] ?? ""))) toast({ message: "Browser memblokir tab baru. Izinkan pop-up untuk situs ini, lalu coba lagi.", tone: "error" });
  }
  const q = query.trim().toLowerCase();
  const shotOf = (i: number) => enriched[i].name || (picked.has(i) && pattern.includes("#") ? shotName(pattern, order.get(i) ?? 0, start, step) : edl!.events[i].locator);
  const rows = all.filter((i) => (!onlyPicked || picked.has(i)) && (!kind || kindsOf[i].some((m) => m.kind === kind)) && (!q || [edl!.events[i].num, shotOf(i), edl!.events[i].reel, edl!.events[i].clipName, edl!.events[i].locator, notes[i] ?? ""].join(" ").toLowerCase().includes(q)));
  // ponytail: 100 rows per page instead of a virtualised table; a feature-length EDL has thousands of events
  const PAGE = 100;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages - 1);
  const shown = rows.slice(at * PAGE, at * PAGE + PAGE);
  const shownKey = shown.join();
  const { setWanted, active, url } = video;
  useEffect(() => { setWanted(shownKey ? shownKey.split(",").map(Number) : []); }, [shownKey, setWanted]);
  // follow the playhead to the page that holds the current shot
  useEffect(() => { const n = rows.indexOf(active); if (n >= 0) setPage(Math.floor(n / PAGE));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  async function save() {
    // with VFX markers in this reel, only those shots go to the tracker, and only once they are named
    const usesMarkers = enriched.some((e) => e.vfx);
    if (usesMarkers && unnamed) return toast({ message: `${unnamed} shot VFX belum bernama.`, tone: "error" });
    setSaving(true);
    const r = await saveShots(slug, shotInputs(usesMarkers ? vfxEvents : events, opts));
    setSaving(false);
    if (!r.ok) return toast({ message: r.error, tone: "error" });
    toast({ message: `Shot tracker: ${r.added} baru, ${r.updated} diperbarui${r.unnamed ? `, ${r.unnamed} tanpa nama dilewati` : ""}.` });
  }

  return (
    <div className="space-y-6">
      {edl && edl.events.length === 0 && <p className="tag tag-warn">Tidak ada event video yang terbaca dari file ini.</p>}

      {edl && edl.events.length > 0 && (
        <>
          <div className="flex flex-wrap items-start gap-2">
            <details className="min-w-64 flex-1 rounded-lg border border-line-strong bg-raised">
              <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 px-3 text-sm">
                <b>Nama shot &amp; pengaturan</b>
                <code className="text-ink-2">{buildShotName({ ...namingFor(session, naming), scene: scene || "12", num: 10 }) || "isi scene"}</code>
              </summary>
              <div className="space-y-4 border-t border-line-strong p-3">
                <label className="field max-w-md"><span className="field-label">Konvensi nama shot untuk tab ini</span>
                  <input value={convention} placeholder={naming.convention || "PRJ_SC###_SH####"} onChange={(e) => setConvention(e.target.value)} />
                  <span className="field-hint">{convention.trim() ? "Dipakai persis seperti ditulis. Kosongkan untuk kembali ke Technical Page." : "Kosong = ikut Technical Page. Isi kalau tab ini beda, mis. RDK_TESTCAM_SH0010."}</span>
                </label>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="field w-20"><span className="field-label">Reel</span><input value={reel} placeholder="R1" onChange={(e) => setReel(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))} /></label>
                  <label className="field w-20"><span className="field-label">Versi</span><input value={version} placeholder="v3" onChange={(e) => setVersion(e.target.value.slice(0, 12))} /></label>
                  {!convention.trim() && (
                    <label className="field w-48"><span className="field-label">Reel di nama shot</span>
                      <select value={reelPos} onChange={(e) => setReelPos(e.target.value as Session["reelPos"])}>
                        <option value="mid">Sesuai konvensi</option>
                        <option value="front">Paling depan</option>
                        <option value="none">Tanpa reel</option>
                      </select>
                    </label>
                  )}
                  <label className="field w-24"><span className="field-label">Frame rate</span><input value={fps} inputMode="decimal" onChange={(e) => setFps(e.target.value)} /></label>
                  <label className="field w-24"><span className="field-label">Handles (fr)</span><input type="number" min={0} value={handles} onChange={(e) => setHandles(Math.max(0, Number(e.target.value)))} /></label>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="field w-56"><span className="field-label">Pola nama shot tanpa marker VFX</span><input value={pattern} placeholder="PRJ_SC012_SH####" onChange={(e) => setPattern(e.target.value)} /></label>
                  <label className="field w-20"><span className="field-label">Mulai</span><input type="number" value={start} onChange={(e) => setStart(Number(e.target.value))} /></label>
                  <label className="field w-20"><span className="field-label">Langkah</span><input type="number" min={1} value={step} onChange={(e) => setStep(Number(e.target.value))} /></label>
                </div>
              </div>
            </details>
            <details className="relative">
              <summary className="btn-secondary !min-h-11 list-none [&::-webkit-details-marker]:hidden"><Icon name="download" />Export</summary>
              <div className="absolute start-0 sm:start-auto sm:end-0 z-20 mt-1 flex w-60 flex-col items-stretch gap-0.5 rounded-lg border border-line-strong bg-raised p-2 shadow-lg [&_button]:!justify-start" onClick={closeMenu}>
                <span className="px-2 text-xs text-ink-2">Shot yang dicentang ({events.length})</span>
                <button type="button" className="btn-ghost" disabled={!events.length} onClick={() => csv(`${file}_VFXBreakdown.csv`, vfxBreakdownRows(events, opts))}>VFX Breakdown CSV</button>
                <button type="button" className="btn-ghost" disabled={!events.length} onClick={pdf}>VFX PDF</button>
                <button type="button" className="btn-ghost" disabled={!events.length} onClick={() => csv(`${file}_PullList.csv`, pullListRows(events, opts))}>Pull List CSV</button>
                <button type="button" className="btn-ghost" disabled={!events.length} title={handles ? "Source diperlebar handles; record disusun berurutan dari 01:00:00:00" : "Record timecode dipertahankan"} onClick={() => download(`${file}_${handles ? "Pull" : "Shots"}.edl`, toEdl(edl.title || file, events, { ...opts, dropFrame: edl.dropFrame }))}>EDL</button>
                <span className="mt-2 px-2 text-xs text-ink-2">Marker</span>
                <button type="button" className="btn-ghost" disabled={!markers.some((m) => !kind || m.kind === kind)} title="Di Resolve: Timelines > Import > Timeline Markers from EDL" onClick={() => exportMarkers("resolve")}>Marker Resolve</button>
                <button type="button" className="btn-ghost" disabled={!markers.some((m) => !kind || m.kind === kind)} title="FCP7 XML berisi satu sequence dengan marker" onClick={() => exportMarkers("premiere")}>Marker Premiere</button>
                <span className="mt-2 px-2 text-xs text-ink-2">Kerjaan ini</span>
                <button type="button" className="btn-ghost" title="Satu file berisi EDL, shot yang ditandai, notes, dan marker" onClick={() => download(`${file}_sesi.json`, JSON.stringify(session), "application/json")}>Simpan sesi (.json)</button>
              </div>
            </details>
            {canSave && <button type="button" className={`${url ? "btn" : "btn-secondary"} !min-h-11`} disabled={!events.length || saving} onClick={save}><Icon name="plus" />Simpan ke shot tracker</button>}
          </div>

          {edl.maxFrame >= Math.round(rate) && <p className="tag tag-warn">EDL berisi frame :{edl.maxFrame}, tidak mungkin di {fps} fps. Periksa frame rate.</p>}
          {techFps && techFps !== fps && <p className="tag tag-warn">Frame rate berbeda dari Technical Page ({techFps}).</p>}
          {edl.dropFrame && <p className="tag tag-warn">EDL ini drop-frame; Pull In/Out dan durasi dihitung non-drop dan bisa meleset.</p>}

          <VideoPanel {...video} startTc={startTc || video.firstTc} setStartTc={setStartTc} markers={markers} setMarkers={setMarkers} onAddMarker={addMarker} events={edl.events} fps={rate} picked={picked} scope={notes[video.active] ?? ""} onScope={(v) => note(video.active, v)} onToggle={() => toggle(video.active)} />

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter jenis marker">
              <button type="button" className={chip} aria-pressed={!kind} onClick={() => setKind(null)}>Semua jenis</button>
              {KINDS.map((k) => (
                <button key={k.key} type="button" className={chip} aria-pressed={kind === k.key} onClick={() => setKind(kind === k.key ? null : k.key)}>
                  <span className={`inline-block size-3 rounded-full ${k.dot}`} />{k.label} {markers.filter((m) => m.kind === k.key).length || ""}
                </button>
              ))}
              <span className="grow" />
              <input type="search" className="w-64 max-w-full" value={query} placeholder="Cari shot, reel, clip, notes" aria-label="Cari event" onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm"><b>{events.length}</b> dari {edl.events.length} event dicentang{edl.title && <span className="muted"> · {edl.title}</span>}</span>
              <button type="button" className="btn-ghost" onClick={() => setPicked(new Set(all))}>Semua</button>
              <button type="button" className="btn-ghost" onClick={() => setPicked(new Set(all.filter((i) => edl.events[i].locator || kindsOf[i].length)))}>Hanya bermarker</button>
              <button type="button" className="btn-ghost" onClick={() => setPicked(new Set())}>Kosongkan</button>
              <label className="check"><input type="checkbox" checked={onlyPicked} onChange={(e) => setOnlyPicked(e.target.checked)} /> Hanya yang dicentang</label>
              <span className="grow" />
              {enriched.some((e) => e.vfx) && <button type="button" className="btn-ghost" onClick={renumber}>Urutkan nomor shot</button>}
            </div>
          </div>
          {kind && <p className="field-hint">Export CSV, PDF, dan marker hanya memuat {kindOf(kind).label}.</p>}
          {unnamed > 0 && <p className="tag tag-warn">{unnamed} shot VFX belum bernama. {withScene ? "Isi nomor scene di barisnya, atau klik" : "Klik"} Urutkan nomor shot.</p>}
          {dupes.size > 0 && <p className="tag tag-danger">Nama shot dobel: {[...dupes].join(", ")}</p>}

          <div className="overflow-x-auto">
            <table className="table text-sm tabular-nums">
              <thead><tr className="text-xs">{["", ...(video.url ? ["Frame"] : []), "#", "Marker", "Shot", "VFX notes", "Reel", "Clip", "Trk", "Src In", "Src Out", "Rec In", "Rec Out", "Dur", "Retime", "Marker EDL"].map((h, i) => <th key={i} className="px-2 py-1 text-start font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
              <tbody>
                {shown.map((i) => {
                  const e = edl.events[i];
                  const on = picked.has(i);
                  const shot = shotOf(i);
                  return (
                    <tr key={i} className={`hoverable ${on ? "" : "muted"} ${i === video.active ? "bg-raised outline outline-2 -outline-offset-2 outline-current" : ""} ${video.url ? "cursor-pointer" : ""}`} onClick={video.url ? (ev) => { if (!(ev.target as HTMLElement).closest("input, td[data-note]")) video.seek(i); } : undefined}>
                      <td className="px-2 py-1"><input type="checkbox" checked={on} onChange={() => toggle(i)} aria-label={`Pilih event ${e.num}`} /></td>
                      {video.url && <td className="px-2 py-1"><button type="button" className="block w-24 overflow-hidden rounded bg-raised" aria-label={`Lihat event ${e.num} di video`}>{video.thumbs[i] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={video.thumbs[i]} alt="" className="block w-full" /> : <span className="block aspect-video" />}</button></td>}
                      <td className="px-2 py-1 whitespace-nowrap">{e.num}</td>
                      <td className="px-2 py-1">{kindsOf[i].length > 0 && <ul className="min-w-32 space-y-0.5">{kindsOf[i].map((m, n) => <li key={n} className="flex items-center gap-1.5"><span className={`size-3 shrink-0 rounded-full ${kindOf(m.kind).dot}`} /><span className="max-w-48 truncate" title={m.note}>{m.note || kindOf(m.kind).label}</span></li>)}</ul>}</td>
                      <td data-note={enriched[i].vfx || undefined} className="px-2 py-1 whitespace-nowrap">
                        {enriched[i].vfx ? (
                          <span className="flex items-center gap-1.5">
                            {withScene && <input className="!w-16" value={shots[i]?.scene ?? ""} placeholder="Scene" aria-label={`Scene event ${e.num}`} onChange={(ev) => sceneFor(i, ev.target.value)} />}
                            <input className={`!w-52 ${dupes.has(enriched[i].name ?? "") ? "!border-red-600" : ""}`} value={shots[i]?.name || enriched[i].name || ""} placeholder="Nama shot" aria-label={`Nama shot event ${e.num}`} onChange={(ev) => setShots((s) => ({ ...s, [i]: { ...(s[i] ?? { scene, num: nextShotNum(s, numGroup(scene)) }), name: ev.target.value } }))} />
                          </span>
                        ) : shot}
                      </td>
                      <td data-note className="px-2 py-1"><input className="w-48" value={notes[i] ?? ""} placeholder={e.locator} aria-label={`VFX notes event ${e.num}`} onChange={(ev) => note(i, ev.target.value)} /></td>
                      {[e.reel, e.clipName, e.track, e.srcIn, e.srcOut, e.recIn, e.recOut, String(tcToFrames(e.srcOut, rate) - tcToFrames(e.srcIn, rate)), e.retime, e.locatorColor].map((v, c) => <td key={c} className="px-2 py-1 whitespace-nowrap">{v}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary" disabled={at === 0} onClick={() => setPage(at - 1)}>Sebelumnya</button>
              <span className="text-sm tabular-nums">Baris {at * PAGE + 1}–{at * PAGE + shown.length} dari {rows.length}</span>
              <button type="button" className="btn-secondary" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Berikutnya</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
