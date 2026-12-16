"use client";
// Reference video for the EDL tool. The file is played from an object URL: it never leaves the device.

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { eventRanges, type EdlEvent } from "@/lib/edl/edl";

const onceEvent = (v: HTMLVideoElement, name: string, ms = 5000) =>
  new Promise<boolean>((resolve) => {
    const done = (ok: boolean) => { clearTimeout(t); v.removeEventListener(name, yes); resolve(ok); };
    const yes = () => done(true);
    const t = setTimeout(() => done(false), ms);
    v.addEventListener(name, yes);
  });

export function useVideoRef(events: EdlEvent[], fps: number) {
  const player = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState("");
  const [startTc, setStartTc] = useState("");
  const [time, setTime] = useState(0);
  const [thumbs, setThumbs] = useState<string[]>([]);
  // An EDL usually starts on a full hour (01:00:00:00), and so does the offline cut.
  const firstHour = useMemo(() => `${(events.map((e) => e.recIn).sort()[0] ?? "00").slice(0, 2)}:00:00:00`, [events]);
  const start = /^\d{2}:\d{2}:\d{2}:\d{2}$/.test(startTc) ? startTc : firstHour;
  const ranges = useMemo(() => eventRanges(events, fps, start), [events, fps, start]);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  useEffect(() => {
    setThumbs([]);
    if (!url || !ranges.length) return;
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
      c.width = 160; c.height = Math.round((160 * v.videoHeight) / v.videoWidth);
      const out: string[] = [];
      // ponytail: one seek per event, sequential; make it lazy (visible rows only) if long reels are slow on iPad
      for (const [i, [a, b]] of ranges.entries()) {
        if (stop) return;
        const t = (a + b) / 2;
        if (t < 0 || t > v.duration) { out[i] = ""; continue; }
        const seeked = onceEvent(v, "seeked");
        v.currentTime = t;
        out[i] = "";
        if (await seeked) { c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height); out[i] = c.toDataURL("image/jpeg", 0.6); }
        if (!stop) setThumbs([...out]);
      }
    })().finally(() => v.remove());
    return () => { stop = true; v.remove(); };
  }, [url, ranges]);

  return {
    player, url, thumbs, time, ranges, start, startTc: startTc || firstHour, setStartTc, setTime,
    active: url ? ranges.findIndex(([a, b]) => time >= a && time < b) : -1,
    open: (f: File | undefined) => { if (f) { setTime(0); setUrl(URL.createObjectURL(f)); } },
    close: () => setUrl(""),
    seek: (i: number) => {
      const v = player.current;
      if (!v || !url) return;
      v.pause();
      // half a frame in, so rounding never lands on the previous shot
      v.currentTime = Math.max(0, ranges[i][0] + 0.5 / fps);
      setTime(v.currentTime);
    },
  };
}

type State = ReturnType<typeof useVideoRef>;

type PanelProps = Omit<State, "player"> & {
  player: RefObject<HTMLVideoElement | null>; events: EdlEvent[]; fps: number; picked: Set<number>;
  onToggle: () => void; scope: string; onScope: (v: string) => void;
};

/** Every cut of the EDL over the video's duration: one block per event, a dot per marker. Tap to seek. */
function CutStrip({ events, ranges, fps, start, time, duration, picked, player, setTime }: PanelProps & { duration: number }) {
  const pct = (t: number) => `${(Math.min(Math.max(t, 0), duration) / duration) * 100}%`;
  return (
    <div
      className="relative h-9 cursor-pointer touch-none overflow-hidden rounded-md border border-line-strong"
      title="Cut point dan marker. Tap untuk lompat."
      onPointerDown={(ev) => {
        if (!player.current) return;
        const r = ev.currentTarget.getBoundingClientRect();
        player.current.currentTime = ((ev.clientX - r.left) / r.width) * duration;
        setTime(player.current.currentTime);
      }}
    >
      {events.map((e, i) => {
        const [a, b] = ranges[i] ?? [0, 0];
        const [m] = e.locator ? eventRanges([{ ...e, recIn: e.locatorTc ?? e.recIn }], fps, start)[0] : [-1];
        return (
          <span key={i}>
            <span className={`absolute inset-y-0 border-s border-current ${picked.has(i) ? "bg-emerald-600/30" : ""}`} style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} />
            {e.locator && <span className="absolute top-1 size-2.5 -translate-x-1/2 rounded-full bg-red-600 ring-1 ring-white" style={{ left: pct(m >= a && m < b ? m : a) }} title={e.locator} />}
          </span>
        );
      })}
      <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-amber-500" style={{ left: pct(time) }} />
    </div>
  );
}

export function VideoPanel(props: PanelProps) {
  const { url, player, startTc, setStartTc, setTime, close, open, events, active, picked, onToggle, scope, onScope } = props;
  const event = events[active];
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    if (!url) return;
    let id = 0;
    const tick = () => { if (player.current) setTime(player.current.currentTime); id = requestAnimationFrame(tick); };
    tick();
    return () => cancelAnimationFrame(id);
  }, [url, player, setTime]);

  if (!url) return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="btn-secondary cursor-pointer has-[:focus-visible]:outline-2">
        <input type="file" className="sr-only" onChange={(e) => { setError(false); open(e.target.files?.[0]); }} />
        Buka video referensi
      </label>
      <span className="text-[13px] text-ink-2">Offline cut (MP4 atau MOV H.264). Diputar di device ini, tidak diunggah.</span>
    </div>
  );
  return (
    <div className="sticky top-0 z-10 space-y-2 rounded-lg border border-line-strong bg-raised p-2">
      <video ref={player} src={url} controls playsInline muted={false} onError={() => setError(true)} onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)} className="max-h-[40vh] w-full rounded-md bg-black" />
      {error && <p className="tag tag-danger">Video ini tidak bisa diputar di browser. Export ulang sebagai MP4 H.264.</p>}
      {duration > 0 && Number.isFinite(duration) && <CutStrip {...props} duration={duration} />}
      {event && (
        <label className="field"><span className="field-label">VFX notes / scope #{event.num}{event.locator && ` · ${event.locator}`}</span>
          <input value={scope} placeholder="mis. wire removal, sky replacement" onFocus={() => player.current?.pause()} onChange={(e) => onScope(e.target.value)} />
        </label>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="field w-36"><span className="field-label">Video mulai di TC</span><input value={startTc} onChange={(e) => setStartTc(e.target.value)} /></label>
        <button type="button" className={picked.has(active) ? "btn-secondary" : "btn"} disabled={!event} onClick={onToggle}>
          {!event ? "Tidak ada event di posisi ini" : picked.has(active) ? `Batal tandai #${event.num}` : `Tandai shot ini #${event.num}`}
        </button>
        <span className="grow" />
        <button type="button" className="btn-ghost" onClick={close}>Tutup video</button>
      </div>
    </div>
  );
}
