"use client";

import { useEffect, useMemo, useState } from "react";
import { saveShots } from "@/app/admin/shot-actions";
import { Icon } from "@/components/ui/icons";
import { pullListRows, shotInputs, toEdl, shotName, tcToFrames, vfxBreakdownRows, type Edl } from "@/lib/edl/edl";
import { readSession, scopeOf, type Marker, type Session } from "@/lib/edl/session";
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

export function EdlTool({ slug, techFps, canSave }: { slug: string; techFps: string; canSave: boolean }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState("");
  const [edl, setEdl] = useState<Edl | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [fps, setFps] = useState(techFps || "24");
  const [handles, setHandles] = useState(8);
  const [pattern, setPattern] = useState("");
  const [start, setStart] = useState(10);
  const [step, setStep] = useState(10);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [startTc, setStartTc] = useState("");
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [page, setPage] = useState(0);

  function restore(s: Session) {
    let next: Edl;
    try { next = parseTimeline(s.text); } catch { setError("File sesi tidak bisa dibaca."); return false; }
    setError(""); setEdl(next); setText(s.text); setFile(s.file); setFps(s.fps); setHandles(s.handles); setPattern(s.pattern);
    setStart(s.start); setStep(s.step); setStartTc(s.startTc); setPicked(new Set(s.picked)); setNotes(s.notes); setMarkers(s.markers);
    return true;
  }

  const storeKey = `edl-session:${slug || "shared"}`;
  useEffect(() => {
    let saved: Session | null = null;
    try { saved = readSession(localStorage.getItem(storeKey)); } catch { /* storage blocked */ }
    if (saved) restore(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKey]);

  const session: Session | null = useMemo(() => (edl && text ? { v: 1, file, text, fps, handles, pattern, start, step, startTc, picked: [...picked], notes, markers } : null), [edl, text, file, fps, handles, pattern, start, step, startTc, picked, notes, markers]);
  useEffect(() => {
    if (!session) return;
    // ponytail: one autosaved session per project and device, in localStorage (~5 MB); IndexedDB if big XMLs need it
    const write = () => { try { localStorage.setItem(storeKey, JSON.stringify(session)); } catch { /* full or blocked: the session file still works */ } };
    const t = setTimeout(write, 400); // not on every keystroke: the session holds the whole EDL text
    window.addEventListener("pagehide", write);
    return () => { clearTimeout(t); window.removeEventListener("pagehide", write); };
  }, [session, storeKey]);

  async function load(f: File | undefined) {
    if (!f) return;
    const raw = await f.text();
    const handed = readSession(raw);
    const working = Object.values(notes).some(Boolean) || markers.length > 0;
    if (edl && working && raw !== text && !window.confirm("Notes dan marker yang sekarang akan diganti. Simpan sesi dulu kalau masih diperlukan. Lanjut?")) return;
    if (handed) { if (restore(handed)) video.close(); return; }
    if (edl && raw === text) return;
    let next: Edl;
    try { next = parseTimeline(raw); setError(""); }
    catch (e) { setEdl(null); setError(e instanceof Error ? e.message : "File tidak bisa dibaca."); return; }
    if (next.fps) setFps(next.fps);
    setFile(f.name.replace(/\.[^.]+$/, ""));
    setText(raw);
    setEdl(next);
    setNotes({});
    setMarkers([]);
    setStartTc("");
    // Start with the events that carry a marker (the usual VFX flag); all of them if none do.
    const marked = next.events.flatMap((e, i) => (e.locator ? [i] : []));
    setPicked(new Set(marked.length ? marked : next.events.map((_, i) => i)));
  }

  const rate = Number(fps) || 24;
  const video = useVideoRef(edl?.events ?? NONE, rate, startTc);
  const events = useMemo(() => (edl ? edl.events.flatMap((e, i) => (picked.has(i) ? [{ ...e, scope: scopeOf(e, notes[i], markers, rate) }] : [])) : []), [edl, picked, notes, markers, rate]);
  const opts = { fps: rate, handles, pattern, start, step };
  const order = new Map([...picked].sort((a, b) => a - b).map((i, n) => [i, n]));
  const toggle = (i: number) => setPicked((p) => { const n = new Set(p); if (!n.delete(i)) n.add(i); return n; });
  // writing a note on a shot also marks it, otherwise the note would be left out of the exports
  const note = (i: number, v: string) => { setNotes((n) => ({ ...n, [i]: v })); if (v) setPicked((p) => (p.has(i) ? p : new Set(p).add(i))); };
  const all = edl ? edl.events.map((_, i) => i) : [];

  function pdf() {
    const idx = [...picked].sort((a, b) => a - b);
    const missing = url ? idx.filter((i) => video.thumbs[i] === undefined) : [];
    if (missing.length) {
      setWanted(idx);
      return toast({ message: `Menyiapkan ${missing.length} thumbnail. Tekan VFX PDF lagi setelah gambarnya lengkap.` });
    }
    if (!printBreakdown(`VFX Breakdown ${file}`, vfxBreakdownRows(events, opts), idx.map((i) => video.thumbs[i] ?? ""))) toast({ message: "Browser memblokir tab baru. Izinkan pop-up untuk situs ini, lalu coba lagi.", tone: "error" });
  }
  const q = query.trim().toLowerCase();
  const shotOf = (i: number) => (picked.has(i) && pattern.includes("#") ? shotName(pattern, order.get(i) ?? 0, start, step) : edl!.events[i].locator);
  const rows = all.filter((i) => (!onlyPicked || picked.has(i)) && (!q || [edl!.events[i].num, shotOf(i), edl!.events[i].reel, edl!.events[i].clipName, edl!.events[i].locator, notes[i] ?? ""].join(" ").toLowerCase().includes(q)));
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
    setSaving(true);
    const r = await saveShots(slug, shotInputs(events, opts));
    setSaving(false);
    if (!r.ok) return toast({ message: r.error, tone: "error" });
    toast({ message: `Shot tracker: ${r.added} baru, ${r.updated} diperbarui${r.unnamed ? `, ${r.unnamed} tanpa nama dilewati` : ""}.` });
  }

  return (
    <div className="space-y-6">
      <div
        className="flex max-w-xl flex-wrap items-center gap-3 rounded-lg border border-dashed border-line-strong bg-raised p-4"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files?.[0]); }}
      >
        <label className="btn-secondary cursor-pointer has-[:focus-visible]:outline-2">
          <input type="file" className="sr-only" onChange={(e) => load(e.target.files?.[0])} />
          Pilih file EDL atau sesi
        </label>
        <span className="text-[13px] text-ink-2">atau seret file ke sini: EDL (CMX3600), FCP7 XML, FCPXML, atau file sesi. Dibaca di browser, tidak diunggah, dan tersimpan otomatis di device ini.</span>
      </div>

      {error && <p className="tag tag-danger">{error}</p>}
      {edl && edl.events.length === 0 && <p className="tag tag-warn">Tidak ada event video yang terbaca dari file ini.</p>}

      {edl && edl.events.length > 0 && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="field w-24"><span className="field-label">Frame rate</span><input value={fps} inputMode="decimal" onChange={(e) => setFps(e.target.value)} /></label>
            <label className="field w-24"><span className="field-label">Handles (fr)</span><input type="number" min={0} value={handles} onChange={(e) => setHandles(Math.max(0, Number(e.target.value)))} /></label>
            <label className="field w-56"><span className="field-label">Pola nama shot</span><input value={pattern} placeholder="PRJ_SC012_SH####" onChange={(e) => setPattern(e.target.value)} /></label>
            <label className="field w-20"><span className="field-label">Mulai</span><input type="number" value={start} onChange={(e) => setStart(Number(e.target.value))} /></label>
            <label className="field w-20"><span className="field-label">Langkah</span><input type="number" min={1} value={step} onChange={(e) => setStep(Number(e.target.value))} /></label>
          </div>
          <p className="field-hint">Tanpa pola (#### = nomor urut), nama shot diambil dari marker/locator tiap event.</p>

          {edl.maxFrame >= Math.round(rate) && <p className="tag tag-warn">EDL berisi frame :{edl.maxFrame}, tidak mungkin di {fps} fps. Periksa frame rate.</p>}
          {techFps && techFps !== fps && <p className="tag tag-warn">Frame rate berbeda dari Technical Page ({techFps}).</p>}
          {edl.dropFrame && <p className="tag tag-warn">EDL ini drop-frame; Pull In/Out dan durasi dihitung non-drop dan bisa meleset.</p>}

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm"><b>{events.length}</b> dari {edl.events.length} event dipilih{edl.title && <span className="muted"> · {edl.title}</span>}</span>
            <button type="button" className="btn-ghost" onClick={() => setPicked(new Set(all))}>Semua</button>
            <button type="button" className="btn-ghost" onClick={() => setPicked(new Set(all.filter((i) => edl.events[i].locator)))}>Hanya bermarker</button>
            <button type="button" className="btn-ghost" onClick={() => setPicked(new Set())}>Kosongkan</button>
            <span className="grow" />
            <button type="button" className="btn" disabled={!events.length} onClick={() => csv(`${file}_PullList.csv`, pullListRows(events, opts))}><Icon name="download" />Pull List CSV</button>
            <button type="button" className="btn-secondary" disabled={!events.length} onClick={() => csv(`${file}_VFXBreakdown.csv`, vfxBreakdownRows(events, opts))}><Icon name="download" />VFX Breakdown CSV</button>
            <button type="button" className="btn-secondary" disabled={!events.length} title={handles ? "Source diperlebar handles; record disusun berurutan dari 01:00:00:00" : "Record timecode dipertahankan"} onClick={() => download(`${file}_${handles ? "Pull" : "Shots"}.edl`, toEdl(edl.title || file, events, { ...opts, dropFrame: edl.dropFrame }))}><Icon name="download" />EDL</button>
            <button type="button" className="btn-secondary" disabled={!events.length} onClick={pdf}><Icon name="print" />VFX PDF</button>
            <button type="button" className="btn-secondary" disabled={!session} title="Satu file berisi EDL, shot yang ditandai, notes, dan marker. Kirim ke rekan, lalu buka lewat tombol Pilih file." onClick={() => session && download(`${file}_sesi.json`, JSON.stringify(session), "application/json")}><Icon name="download" />Simpan sesi</button>
            {canSave && <button type="button" className="btn-secondary" disabled={!events.length || saving} onClick={save}><Icon name="plus" />Simpan ke shot tracker</button>}
          </div>

          <VideoPanel {...video} startTc={startTc || video.firstHour} setStartTc={setStartTc} markers={markers} setMarkers={setMarkers} events={edl.events} fps={rate} picked={picked} scope={notes[video.active] ?? ""} onScope={(v) => note(video.active, v)} onToggle={() => toggle(video.active)} />

          <div className="flex flex-wrap items-center gap-3">
            <input type="search" className="w-64 max-w-full" value={query} placeholder="Cari shot, reel, clip, notes" aria-label="Cari event" onChange={(e) => setQuery(e.target.value)} />
            <label className="check"><input type="checkbox" checked={onlyPicked} onChange={(e) => setOnlyPicked(e.target.checked)} /> Hanya yang ditandai</label>
          </div>

          <div className="overflow-x-auto">
            <table className="table text-sm tabular-nums">
              <thead><tr className="text-xs">{["", ...(video.url ? ["Frame"] : []), "#", "Shot", "VFX notes", "Reel", "Clip", "Trk", "Src In", "Src Out", "Rec In", "Rec Out", "Dur", "Retime", "Marker"].map((h, i) => <th key={i} className="px-2 py-1 text-start font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
              <tbody>
                {shown.map((i) => {
                  const e = edl.events[i];
                  const on = picked.has(i);
                  const shot = shotOf(i);
                  return (
                    <tr key={i} className={`hoverable ${on ? "" : "muted"} ${i === video.active ? "bg-raised outline outline-2 -outline-offset-2 outline-current" : ""} ${video.url ? "cursor-pointer" : ""}`} onClick={video.url ? (ev) => { if (!(ev.target as HTMLElement).closest("input, td[data-note]")) video.seek(i); } : undefined}>
                      <td className="px-2 py-1"><input type="checkbox" checked={on} onChange={() => toggle(i)} aria-label={`Pilih event ${e.num}`} /></td>
                      {video.url && <td className="px-2 py-1"><button type="button" className="block w-24 overflow-hidden rounded bg-raised" aria-label={`Lihat event ${e.num} di video`}>{video.thumbs[i] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={video.thumbs[i]} alt="" className="block w-full" /> : <span className="block aspect-video" />}</button></td>}
                      {[e.num, shot].map((v, c) => <td key={`a${c}`} className="px-2 py-1 whitespace-nowrap">{v}</td>)}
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
