"use client";
// Reference video for the EDL tool. The file is played from an object URL: it never leaves the device.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { eventRanges, framesToTc, tcToFrames, type EdlEvent } from "@/lib/edl/edl";
import { KINDS, kindOf, markersIn, toggleTerm, type Kind, type Marker } from "@/lib/edl/session";

const SCOPES = ["Cleanup", "Wire removal", "Comp", "Sky replacement", "Screen insert", "Set extension"];

const onceEvent = (v: HTMLVideoElement, name: string, ms = 5000) =>
  new Promise<boolean>((resolve) => {
    const done = (ok: boolean) => { clearTimeout(t); v.removeEventListener(name, yes); resolve(ok); };
    const yes = () => done(true);
    const t = setTimeout(() => done(false), ms);
    v.addEventListener(name, yes);
  });

/** Frames are counted at the integer base but 23.976 / 29.97 play at base * 1000/1001. */
const realRate = (fps: number) => (Number.isInteger(fps) ? fps : (Math.round(fps) * 1000) / 1001);

export function useVideoRef(events: EdlEvent[], fps: number, startTc: string) {
  const player = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState("");
  const [time, setTime] = useState(0);
  const [loop, setLoop] = useState<number | null>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  // Thumbnails are made only for the events asked for: a feature has thousands, the table shows 100.
  const [wanted, setWanted] = useState<number[]>([]);
  const cache = useRef({ url: "", ranges: null as unknown, out: [] as string[] });
  // The offline cut is exported from the same timeline, so its first frame is the EDL's first event (leader included).
  const firstTc = useMemo(() => events.map((e) => e.recIn).sort()[0] ?? "00:00:00:00", [events]);
  const start = /^\d{2}:\d{2}:\d{2}:\d{2}$/.test(startTc) ? startTc : firstTc;
  const ranges = useMemo(() => eventRanges(events, fps, start), [events, fps, start]);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  useEffect(() => {
    if (cache.current.url !== url || cache.current.ranges !== ranges) { cache.current = { url, ranges, out: [] }; setThumbs([]); }
    const out = cache.current.out;
    const todo = wanted.filter((i) => out[i] === undefined && ranges[i]);
    if (!url || !todo.length) return;
    let stop = false;
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto";
    // iOS does not decode frames for a detached video
    v.style.cssText = "position:fixed;left:-9999px;width:2px;height:2px";
    document.body.append(v);
    (async () => {
      const ready = onceEvent(v, "loadeddata", 15000);
      v.src = url; v.load();
      if (!(await ready) || !v.videoWidth) return;
      const c = document.createElement("canvas");
      c.width = 320; c.height = Math.round((320 * v.videoHeight) / v.videoWidth);
      for (const [n, i] of todo.entries()) {
        if (stop) return;
        const t = (ranges[i][0] + ranges[i][1]) / 2;
        if (t < 0 || t > v.duration) { out[i] = ""; continue; }
        const seeked = onceEvent(v, "seeked");
        v.currentTime = t;
        const ok = await seeked;
        if (stop) return;
        out[i] = "";
        if (ok) { c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height); out[i] = c.toDataURL("image/jpeg", 0.7); }
        if (n % 8 === 7 || n === todo.length - 1) setThumbs([...out]);
      }
    })().finally(() => v.remove());
    return () => { stop = true; v.remove(); };
  }, [url, ranges, wanted]);

  const active = url ? ranges.findIndex(([a, b]) => time >= a && time < b) : -1;
  const go = useCallback((t: number) => {
    const v = player.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.max(0, t);
    setTime(v.currentTime);
  }, []);
  const seek = (i: number) => {
    if (!url || !ranges[i]) return;
    if (loop !== null) setLoop(i);
    // half a frame in, so rounding never lands on the previous shot
    go(ranges[i][0] + 0.5 / fps);
  };

  return {
    player, url, thumbs, setWanted, time, ranges, start, firstTc, active, loop, setLoop, setTime, go, seek,
    open: (f: File | undefined) => { if (f) { setTime(0); setLoop(null); setUrl(URL.createObjectURL(f)); } },
    close: () => setUrl(""),
    frame: (d: number) => go((Math.floor((player.current?.currentTime ?? 0) * realRate(fps)) + d + 0.5) / realRate(fps)),
    shot: (d: number) => {
      const now = player.current?.currentTime ?? 0;
      const order = ranges.map((r, i) => [r[0], i]).sort((a, b) => a[0] - b[0]);
      const at = order.filter(([a]) => a <= now).length - 1;
      seek(order[Math.min(Math.max(at + d, 0), order.length - 1)]?.[1] ?? 0);
    },
  };
}

type State = ReturnType<typeof useVideoRef>;

type PanelProps = Omit<State, "player"> & {
  player: RefObject<HTMLVideoElement | null>; events: EdlEvent[]; fps: number; picked: Set<number>;
  startTc: string; setStartTc: (v: string) => void;
  onToggle: () => void; scope: string; onScope: (v: string) => void;
  markers: Marker[]; setMarkers: (m: Marker[]) => void; onAddMarker: (m: Marker) => void;
};

/** Every cut of the EDL over the video's duration: a block per event, dots on top for EDL markers, below for added ones. */
function CutStrip({ events, ranges, fps, start, time, duration, picked, player, setTime, markers }: PanelProps & { duration: number }) {
  const pct = (t: number) => `${(Math.min(Math.max(t, 0), duration) / duration) * 100}%`;
  const dot = "absolute size-2.5 -translate-x-1/2 rounded-full ring-1 ring-white";
  const blocks = useMemo(() => events.map((e, i) => {
    const [a, b] = ranges[i] ?? [0, 0];
    const [m] = e.locator ? eventRanges([{ ...e, recIn: e.locatorTc ?? e.recIn }], fps, start)[0] : [-1];
    return (
      <span key={i}>
        <span className={`absolute inset-y-0 border-s border-current ${picked.has(i) ? "bg-emerald-600/30" : ""}`} style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} />
        {e.locator && <span className={`${dot} top-1 bg-red-600`} style={{ left: pct(m >= a && m < b ? m : a) }} title={e.locator} />}
      </span>
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [events, ranges, fps, start, duration, picked]);
  return (
    <div
      className="relative h-9 cursor-pointer touch-none overflow-hidden rounded-md border border-line-strong"
      title="Cut point dan marker. Klik untuk lompat."
      onPointerDown={(ev) => {
        if (!player.current) return;
        const r = ev.currentTarget.getBoundingClientRect();
        player.current.currentTime = ((ev.clientX - r.left) / r.width) * duration;
        setTime(player.current.currentTime);
      }}
    >
      {blocks}
      {markers.map((m, i) => <span key={`m${i}`} className={`${dot} bottom-1 ${kindOf(m.kind).dot}`} style={{ left: pct((m.f - tcToFrames(start, fps)) / realRate(fps)) }} title={m.note} />)}
      <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-amber-500" style={{ left: pct(time) }} />
    </div>
  );
}

export function VideoPanel(props: PanelProps) {
  const { url, player, time, fps, start, open, setTime, go, loop, ranges, events, active, markers, onToggle, onAddMarker } = props;
  const event = events[active];
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(0);
  /** A marker being written: its frame is fixed when the key or button is pressed. */
  const [draft, setDraft] = useState<(Marker & { resume: boolean }) | null>(null);
  const lastKind = useRef<Kind>("vfx");

  useEffect(() => {
    if (!url) return;
    let id = 0;
    const tick = () => {
      const v = player.current;
      if (v) {
        const r = loop === null ? undefined : ranges[loop];
        if (r && (v.ended || (!v.paused && v.currentTime >= r[1]))) { v.currentTime = Math.max(0, r[0]); void v.play(); }
        setTime(v.currentTime);
      }
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [url, player, setTime, loop, ranges]);

  const frameAt = (t: number) => tcToFrames(start, fps) + Math.floor(t * realRate(fps));
  const goFrame = (f: number) => go((f - tcToFrames(start, fps) + 0.5) / realRate(fps));
  const begin = (kind: Kind) => {
    const v = player.current;
    if (!v) return;
    lastKind.current = kind;
    const resume = !v.paused;
    v.pause();
    setDraft((d) => (d ? { ...d, kind } : { f: frameAt(v.currentTime), kind, note: "", resume }));
  };
  const finish = (save: boolean) => {
    if (!draft) return;
    if (save) onAddMarker({ f: draft.f, kind: draft.kind, note: draft.note.trim() });
    if (draft.resume) void player.current?.play();
    setDraft(null);
  };
  const markerStep = (d: number) => {
    const now = frameAt(player.current?.currentTime ?? 0);
    const fs = [...new Set(markers.map((m) => m.f))].sort((a, b) => a - b);
    const f = d > 0 ? fs.find((x) => x > now) : fs.findLast((x) => x < now);
    if (f !== undefined) goFrame(f);
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const v = player.current;
    if (!v || !v.offsetParent || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.target as HTMLElement;
    if (el.closest?.("input, textarea, select, [contenteditable]")) return;
    if (e.key === " " && el.closest?.("button, video, [role=tab]")) return;
    const digit = /^[1-5]$/.test(e.key) ? KINDS[Number(e.key) - 1].key : null;
    const acts: Record<string, () => void> = {
      " ": () => void (v.paused ? v.play() : v.pause()),
      ArrowLeft: () => props.frame(-1), ArrowRight: () => props.frame(1),
      ArrowUp: () => (e.shiftKey ? markerStep(-1) : props.shot(-1)), ArrowDown: () => (e.shiftKey ? markerStep(1) : props.shot(1)),
      m: () => begin(lastKind.current), M: () => begin(lastKind.current),
    };
    const act = digit ? () => begin(digit) : acts[e.key];
    if (act) { e.preventDefault(); act(); }
  };
  useEffect(() => {
    if (!url) return;
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [url]);

  if (!url) return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong bg-raised px-6 py-10 text-center" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setError(false); open(e.dataTransfer.files?.[0]); }}>
      <label className="btn !min-h-12 cursor-pointer !px-6 !text-base has-[:focus-visible]:outline-2">
        <input type="file" className="sr-only" onChange={(e) => { setError(false); open(e.target.files?.[0]); }} />
        Buka video referensi
      </label>
      <span className="text-[13px] text-ink-2">Offline cut (MP4 atau MOV H.264) untuk menandai shot langsung dari gambar. Diputar di device ini, tidak diunggah.</span>
    </div>
  );

  const { startTc, setStartTc, frame, shot, setLoop, close, picked, scope, onScope, setMarkers } = props;
  const nowFrame = frameAt(time);
  const here = event ? markersIn(event, markers, fps) : [];
  const isVfx = here.some((m) => m.kind === "vfx");
  const terms = scope.toLowerCase().split(",").map((t) => t.trim());
  return (
    <div className="sticky top-0 z-10 max-h-[92dvh] space-y-2 overflow-y-auto rounded-lg border border-line-strong bg-raised p-2">
      <video ref={player} src={url} controls playsInline muted={false} onError={() => setError(true)} onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)} className="max-h-[36vh] w-full rounded-md bg-black" />
      {error && <p className="tag tag-danger">Video ini tidak bisa diputar di browser. Export ulang sebagai MP4 H.264.</p>}
      {duration > 0 && Number.isFinite(duration) && <CutStrip {...props} duration={duration} />}
      <div className="flex flex-wrap items-center gap-2">
        <output className="font-mono text-2xl font-medium tabular-nums" aria-label="Timecode">{framesToTc(nowFrame, fps)}</output>
        <span className="grow" />
        <button type="button" className="btn-secondary" onClick={() => shot(-1)}>Shot sebelumnya</button>
        <button type="button" className="btn-secondary" onClick={() => frame(-1)} aria-label="Mundur 1 frame">−1 fr</button>
        <button type="button" className="btn-secondary" onClick={() => frame(1)} aria-label="Maju 1 frame">+1 fr</button>
        <button type="button" className="btn-secondary" onClick={() => shot(1)}>Shot berikutnya</button>
        <button type="button" className={loop === null ? "btn-secondary" : "btn"} aria-pressed={loop !== null} disabled={loop === null && active < 0} onClick={() => { if (loop !== null) return setLoop(null); setLoop(active); void player.current?.play(); }}>Loop shot</button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Jenis marker">
        <span className="text-[13px] text-ink-2">{draft ? `Marker di ${framesToTc(draft.f, fps)}` : "Tambah marker"}</span>
        {KINDS.map((k, n) => (
          <button key={k.key} type="button" className="btn-secondary aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-[var(--accent)]" aria-pressed={draft?.kind === k.key} onClick={() => begin(k.key)}>
            <span className={`inline-block size-3 rounded-full ${k.dot}`} />{k.label}<span className="hidden text-xs opacity-60 [@media(hover:hover)]:inline">{n + 1}</span>
          </button>
        ))}
      </div>
      {draft && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); finish(true); }}>
          <label className="field min-w-48 flex-1"><span className="field-label">Catatan {kindOf(draft.kind).label} (boleh kosong)</span>
            <input autoFocus value={draft.note} placeholder="mis. boom masuk frame" onChange={(e) => setDraft({ ...draft, note: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") finish(false); }} />
          </label>
          <button type="submit" className="btn">Simpan marker</button>
          <button type="button" className="btn-ghost" onClick={() => finish(false)}>Batal</button>
        </form>
      )}
      {here.length > 0 && (
        <ul className="space-y-1 text-sm">
          {here.map((m, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className={`size-3 shrink-0 rounded-full ${kindOf(m.kind).dot}`} />
              <button type="button" className="btn-ghost font-mono tabular-nums" onClick={() => goFrame(m.f)}>{framesToTc(m.f, fps)}</button>
              <span className="min-w-0 flex-1 break-words">{kindOf(m.kind).label}{m.note && `: ${m.note}`}</span>
              <button type="button" className="btn-ghost" aria-label={`Hapus marker ${framesToTc(m.f, fps)}`} onClick={() => setMarkers(markers.filter((x) => x !== m))}>Hapus</button>
            </li>
          ))}
        </ul>
      )}
      {event && isVfx && (
        <div className="space-y-2">
          <label className="field"><span className="field-label">Scope VFX #{event.num}</span>
            <input value={scope} placeholder="Pilih di bawah atau ketik sendiri" onFocus={() => player.current?.pause()} onChange={(e) => onScope(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {SCOPES.map((x) => <button key={x} type="button" className={terms.includes(x.toLowerCase()) ? "btn" : "btn-secondary"} aria-pressed={terms.includes(x.toLowerCase())} onClick={() => onScope(toggleTerm(scope, x))}>{x}</button>)}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="field w-36"><span className="field-label">Video mulai di TC</span><input value={startTc} onChange={(e) => setStartTc(e.target.value)} /></label>
        <button type="button" className={picked.has(active) ? "btn-secondary" : "btn"} disabled={!event} onClick={onToggle}>
          {!event ? "Tidak ada event di posisi ini" : picked.has(active) ? `Batal tandai #${event.num}` : `Tandai shot ini #${event.num}`}
        </button>
        <span className="grow" />
        <button type="button" className="btn-ghost" onClick={close}>Tutup video</button>
      </div>
      <p className="field-hint hidden [@media(hover:hover)]:block">Keyboard: spasi play · M marker · 1–5 marker per jenis · Enter simpan · Esc batal · ← → per frame · ↑ ↓ per shot · Shift + ↑ ↓ per marker</p>
    </div>
  );
}
