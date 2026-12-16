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
    player, url, thumbs, startTc: startTc || firstHour, setStartTc, setTime,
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

export function VideoPanel({ url, player, startTc, setStartTc, setTime, close, open, event, picked, onToggle }: Omit<State, "player"> & { player: RefObject<HTMLVideoElement | null>; event?: EdlEvent; picked: boolean; onToggle: () => void }) {
  const [error, setError] = useState(false);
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
      <video ref={player} src={url} controls playsInline muted={false} onError={() => setError(true)} className="max-h-[40vh] w-full rounded-md bg-black" />
      {error && <p className="tag tag-danger">Video ini tidak bisa diputar di browser. Export ulang sebagai MP4 H.264.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="field w-36"><span className="field-label">Video mulai di TC</span><input value={startTc} onChange={(e) => setStartTc(e.target.value)} /></label>
        <button type="button" className={picked ? "btn-secondary" : "btn"} disabled={!event} onClick={onToggle}>
          {!event ? "Tidak ada event di posisi ini" : picked ? `Batal tandai #${event.num}` : `Tandai shot ini #${event.num}`}
        </button>
        <span className="grow" />
        <button type="button" className="btn-ghost" onClick={close}>Tutup video</button>
      </div>
    </div>
  );
}
