"use client";

import { useState } from "react";
import * as actions from "@/app/admin/link-actions";
import { useAct } from "@/components/assets/AttachmentList";
import { CopyButton } from "@/components/ui/controls";
import { buildName, MAX_NAME, MAX_VALUE, pattern, PRESETS, SEPARATORS, TOKEN_LABELS, TOKEN_OPTIONS, type Scheme, type Token } from "@/lib/naming/naming";

const SEP_LABEL = { _: "Garis bawah ( _ )", "-": "Strip ( - )", ".": "Titik ( . )" };

export function NamingGenerator({ slug, code, today, saved, canEdit }: { slug: string; code: string; today: string; saved: { id: string; name: string; def: Scheme }[]; canEdit: boolean }) {
  const withCode = (s: Scheme): Scheme => ({ ...s, tokens: s.tokens.map((t) => (t.type === "project" && !t.value ? { ...t, value: code } : t)) });
  const [scheme, setScheme] = useState<Scheme>(() => withCode(saved[0]?.def ?? PRESETS[0].make()));
  const [name, setName] = useState(saved[0]?.name ?? "");
  const { act, busy } = useAct();
  const result = buildName(scheme, today);
  const patch = (i: number, p: Partial<Token>) => setScheme((s) => ({ ...s, tokens: s.tokens.map((t, j) => (j === i ? { ...t, ...p } : t)) }));
  const move = (i: number, d: -1 | 1) => setScheme((s) => {
    const tokens = [...s.tokens];
    [tokens[i], tokens[i + d]] = [tokens[i + d], tokens[i]];
    return { ...s, tokens };
  });
  const load = (def: Scheme, label: string) => { setScheme(withCode(def)); setName(label); };
  const use = (key: "fileNaming" | "shotNaming", label: string) => {
    if (window.confirm(`Isi "${label}" dengan "${result}"? Perubahan Technical Page yang belum disimpan akan hilang.`)) act(() => actions.useAsConventionAction(slug, key, result), `${label} diisi.`);
  };
  return (
    <section id="naming" className="card scroll-mt-4 space-y-4 text-sm">
      <div className="section-band"><h2>Penamaan file</h2></div>
      {saved.length > 0 && (
        <ul className="rows">
          {saved.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1 basis-48"><span className="font-medium">{s.name}</span><p className="muted break-all font-mono text-xs">{pattern(s.def)}</p></div>
              <button type="button" className="btn-secondary" onClick={() => load(s.def, s.name)}>Pakai</button>
              <CopyButton text={buildName(s.def, today)} label="Salin nama" />
              {canEdit && <button type="button" className="btn-danger" disabled={busy} onClick={() => { if (window.confirm(`Hapus skema "${s.name}"?`)) act(() => actions.deleteSchemeAction(slug, s.id), "Skema dihapus."); }}>Hapus</button>}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Preset">
        {PRESETS.map((p) => <button key={p.name} type="button" className="btn-secondary" onClick={() => load(p.make(), p.name)}>{p.name}</button>)}
      </div>
      <div className="space-y-2 rounded-lg bg-raised p-3">
        <output className="block break-all font-mono text-base font-semibold">{result || "—"}</output>
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton text={result} label="Salin nama" className="btn" />
          <span className={result.length > MAX_NAME ? "tag tag-warn" : "muted text-xs"}>{result.length} karakter{result.length > MAX_NAME && `: lebih dari ${MAX_NAME}, bisa bermasalah di sebagian sistem`}</span>
          {canEdit && <>
            <button type="button" className="btn-ghost" disabled={busy || !result} onClick={() => use("fileNaming", "Konvensi nama file")}>Pakai sebagai konvensi nama file</button>
            <button type="button" className="btn-ghost" disabled={busy || !result} onClick={() => use("shotNaming", "Konvensi nama shot")}>Pakai sebagai konvensi nama shot</button>
          </>}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="w-48">Pemisah<select value={scheme.sep} onChange={(e) => setScheme({ ...scheme, sep: e.target.value as Scheme["sep"] })}>{SEPARATORS.map((x) => <option key={x} value={x}>{SEP_LABEL[x]}</option>)}</select></label>
        <label className="w-32">Digit versi<select value={scheme.pad} onChange={(e) => setScheme({ ...scheme, pad: Number(e.target.value) })}>{[1, 2, 3, 4].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
      </div>
      <ol className="rows">
        {scheme.tokens.map((t, i) => {
          const label = TOKEN_LABELS[t.type];
          return (
            <li key={t.type} className="flex flex-wrap items-center gap-2 py-1.5">
              <label className="check w-44"><input type="checkbox" checked={t.on} onChange={(e) => patch(i, { on: e.target.checked })} /> {label}</label>
              <div className="min-w-0 flex-1 basis-32">
                <input aria-label={label} disabled={!t.on} maxLength={MAX_VALUE} list={`nm-${t.type}`} type={t.type === "date" ? "date" : "text"} inputMode={t.type === "version" ? "numeric" : undefined}
                  value={t.type === "date" ? t.value || today : t.value} placeholder={t.type === "version" ? "1" : undefined} onChange={(e) => patch(i, { value: e.target.value })} />
                {TOKEN_OPTIONS[t.type] && <datalist id={`nm-${t.type}`}>{TOKEN_OPTIONS[t.type]!.map((o) => <option key={o} value={o} />)}</datalist>}
              </div>
              <button type="button" className="btn-ghost btn-icon" aria-label={`Naikkan ${label}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="btn-ghost btn-icon" aria-label={`Turunkan ${label}`} disabled={i === scheme.tokens.length - 1} onClick={() => move(i, 1)}>↓</button>
            </li>
          );
        })}
      </ol>
      {canEdit ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act(() => actions.saveSchemeAction(slug, name, scheme), "Skema disimpan."); }}>
          <label className="min-w-0 flex-1 basis-48">Nama skema (nama yang sama akan ditimpa)<input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <button className="btn-secondary" disabled={busy}>Simpan skema</button>
        </form>
      ) : <p className="muted text-xs">Anda bisa membuat dan menyalin nama. Hanya supervisor yang menyimpan skema.</p>}
    </section>
  );
}
