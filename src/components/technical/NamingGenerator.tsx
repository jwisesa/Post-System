"use client";

import { useState } from "react";
import * as actions from "@/app/admin/link-actions";
import { useAct } from "@/components/assets/AttachmentList";
import { CopyButton } from "@/components/ui/controls";
import { buildName, EPISODE_PREFIXES, isNumbered, MAX_NAME, MAX_VALUE, NUMBERED, pattern, placeToken, prefixOf, PRESETS, SEPARATORS, TOKEN_LABELS, TOKEN_OPTIONS, versionLabel, type Scheme, type Token, type TokenType } from "@/lib/naming/naming";

const SEP_LABEL = { _: "Garis bawah ( _ )", "-": "Strip ( - )", ".": "Titik ( . )" };

const SELECTS: TokenType[] = ["type", "status", "dept", "res", "cs", "fps"];
const VERSIONS = Array.from({ length: 30 }, (_, i) => String(i + 1));

/** The right input for each kind of part: fixed code, dropdown, number with an automatic prefix, date or free text. */
function ValueField({ t, label, today, pad, code, onChange }: { t: Token; label: string; today: string; pad: number; code: string; onChange: (p: Partial<Token>) => void }) {
  if (t.type === "project")
    return <output className="flex min-h-9 items-center rounded-md bg-raised px-2 font-mono text-sm" title="Dari Pengaturan project">{code || <span className="muted text-xs">belum diisi</span>}</output>;
  if (t.type === "version") {
    const cur = String(Number(t.value.replace(/\D/g, "")) || 1);
    return (
      <select aria-label={label} value={cur} onChange={(e) => onChange({ value: e.target.value })}>
        {[...new Set([...VERSIONS, cur])].map((n) => <option key={n} value={n}>{versionLabel(n, pad)}</option>)}
      </select>
    );
  }
  if (t.type === "date") return <input aria-label={label} type="date" value={t.value || today} onChange={(e) => onChange({ value: e.target.value })} />;
  if (isNumbered(t.type))
    return (
      <div className="flex gap-1">
        {t.type === "episode"
          ? <select aria-label="Awalan episode" className="w-16 flex-none" value={prefixOf(t)} onChange={(e) => onChange({ pre: e.target.value })}>{EPISODE_PREFIXES.map((x) => <option key={x}>{x}</option>)}</select>
          : <span className="flex min-h-9 flex-none items-center rounded-md bg-raised px-2 font-mono text-sm" aria-hidden>{prefixOf(t)}</span>}
        <input aria-label={`${label}, nomor`} className="min-w-0 flex-1" inputMode="numeric" maxLength={MAX_VALUE} placeholder={"0".repeat(NUMBERED[t.type].pad)} value={t.value.replace(/^(SC|SH|EP|R)(?=\d)/i, "")} onChange={(e) => onChange({ value: e.target.value })} />
      </div>
    );
  if (SELECTS.includes(t.type)) {
    const options = TOKEN_OPTIONS[t.type] ?? [];
    return (
      <select aria-label={label} value={t.value} onChange={(e) => onChange({ value: e.target.value })}>
        <option value="">(kosong)</option>
        {[...new Set([...options, ...(t.value && !options.includes(t.value) ? [t.value] : [])])].map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  }
  return <input aria-label={label} maxLength={MAX_VALUE} value={t.value} onChange={(e) => onChange({ value: e.target.value })} />;
}

export function NamingGenerator({ slug, code, suggestion, today, saved, canEdit }: { slug: string; code: string; suggestion: string; today: string; saved: { id: string; name: string; def: Scheme }[]; canEdit: boolean }) {
  // The project code always comes from Pengaturan project, never from a typed or saved value.
  const withCode = (s: Scheme): Scheme => ({ ...s, tokens: s.tokens.map((t) => (t.type === "project" ? { ...t, value: code } : t)) });
  const [raw, setScheme] = useState<Scheme>(() => saved[0]?.def ?? PRESETS[0].make());
  const scheme = withCode(raw);
  const [newCode, setNewCode] = useState(suggestion);
  const [name, setName] = useState(saved[0]?.name ?? "");
  const { act, busy } = useAct();
  const result = buildName(scheme, today);
  const patch = (type: TokenType, p: Partial<Token>) => setScheme((s) => ({ ...s, tokens: s.tokens.map((t) => (t.type === type ? { ...t, ...p } : t)) }));
  // The name line is the enabled tokens in order; the rest wait in the tray.
  const line = scheme.tokens.filter((t) => t.on);
  const tray = scheme.tokens.filter((t) => !t.on);
  const place = (type: TokenType, index: number | null) => setScheme((s) => ({ ...s, tokens: placeToken(s.tokens, type, index) }));
  const [drag, setDrag] = useState<TokenType | null>(null);
  const [over, setOver] = useState<number | "tray" | null>(null); // insert position in the line, or the tray
  const endDrag = () => { setDrag(null); setOver(null); };
  const dropAt = (index: number | null) => { if (drag) place(drag, index); endDrag(); };
  const start = (type: TokenType) => (e: React.DragEvent) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", type); setDrag(type); };
  const hover = (i: number) => (e: React.DragEvent) => {
    if (!drag) return;
    e.preventDefault(); e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    setOver(e.clientX < r.left + r.width / 2 ? i : i + 1);
  };
  const load = (def: Scheme, label: string) => { setScheme(def); setName(label); };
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
      {!code && (
        <div className="space-y-2 rounded-lg border border-[var(--line-strong)] p-3" role="group" aria-label="Kode project">
          <p className="font-medium">Kode project belum diisi.</p>
          <p className="muted text-xs">Kode ini dipakai di depan nama file. Bisa diubah kapan saja di Pengaturan project.</p>
          {canEdit ? (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act(() => actions.setProjectCodeAction(slug, newCode), "Kode project disimpan."); }}>
              <label className="w-40">Kode project<input required maxLength={8} autoCapitalize="characters" autoComplete="off" pattern="[A-Za-z0-9]+" value={newCode} onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} /></label>
              <button className="btn" disabled={busy || !newCode}>Simpan kode project</button>
            </form>
          ) : <p className="muted text-xs">Minta supervisor mengisinya.</p>}
        </div>
      )}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-ink-2">Susunan nama <span className="font-normal">(urutan dari kiri ke kanan)</span></h3>
        <ol
          aria-label="Susunan nama"
          className="flex min-h-14 flex-wrap items-start gap-2 rounded-lg border border-dashed border-[var(--line-strong)] p-2 data-[over]:border-[var(--accent)] data-[over]:bg-[var(--raised)]"
          data-over={drag && over !== "tray" && over !== null ? "" : undefined}
          onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(line.length); } }}
          onDrop={(e) => { e.preventDefault(); dropAt(typeof over === "number" ? over : line.length); }}
        >
          {line.length === 0 && <li className="muted p-2 text-xs">Kosong. Tarik bagian dari bawah ke sini, atau klik bagiannya.</li>}
          {line.map((t, i) => {
            const label = TOKEN_LABELS[t.type];
            return (
              <li
                key={t.type}
                draggable
                onDragStart={start(t.type)}
                onDragEnd={endDrag}
                onDragOver={hover(i)}
                className={`flex w-full cursor-grab sm:w-44 flex-col gap-1 rounded-lg border border-[var(--line-strong)] bg-bg p-1.5 ${drag === t.type ? "opacity-40" : ""}`}
                style={drag && over === i ? { boxShadow: "-4px 0 0 var(--accent)" } : drag && over === i + 1 && i === line.length - 1 ? { boxShadow: "4px 0 0 var(--accent)" } : undefined}
                data-token={t.type}
              >
                <div className="flex items-center gap-1 text-xs font-medium">
                  <span aria-hidden className="select-none text-ink-2">⠿</span>
                  <span className="min-w-0 flex-1 break-words">{label}</span>
                </div>
                <div className="flex items-center justify-end gap-0.5">
                  <button type="button" className="btn-ghost btn-icon sm:!h-6 sm:!min-h-0 sm:!w-6" aria-label={`Geser ${label} ke kiri`} title="Geser ke kiri" disabled={i === 0} onClick={() => place(t.type, i - 1)}>‹</button>
                  <button type="button" className="btn-ghost btn-icon sm:!h-6 sm:!min-h-0 sm:!w-6" aria-label={`Geser ${label} ke kanan`} title="Geser ke kanan" disabled={i === line.length - 1} onClick={() => place(t.type, i + 2)}>›</button>
                  <button type="button" className="btn-ghost btn-icon sm:!h-6 sm:!min-h-0 sm:!w-6" aria-label={`Lepas ${label} dari nama`} title="Lepas dari nama" disabled={line.length === 1} onClick={() => place(t.type, null)}>×</button>
                </div>
                <ValueField t={t} label={label} today={today} pad={scheme.pad} code={code} onChange={(p) => patch(t.type, p)} />
              </li>
            );
          })}
        </ol>
      </div>
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-ink-2">Bagian tersedia <span className="font-normal">(klik untuk menambah di ujung, atau tarik ke susunan)</span></h3>
        <ul
          aria-label="Bagian tersedia"
          className="flex min-h-11 flex-wrap gap-1.5 rounded-lg p-1 data-[over]:bg-[var(--raised)]"
          data-over={drag && over === "tray" ? "" : undefined}
          onDragOver={(e) => { if (drag) { e.preventDefault(); setOver("tray"); } }}
          onDrop={(e) => { e.preventDefault(); if (line.length > 1 || !line.some((t) => t.type === drag)) dropAt(null); else endDrag(); }}
        >
          {tray.length === 0 && <li className="muted p-1 text-xs">Semua bagian sudah dipakai.</li>}
          {tray.map((t) => (
            <li key={t.type}>
              <button type="button" draggable onDragStart={start(t.type)} onDragEnd={endDrag} className="btn-secondary cursor-grab" onClick={() => place(t.type, line.length)}><span aria-hidden>+</span> {TOKEN_LABELS[t.type]}</button>
            </li>
          ))}
        </ul>
        <p className="muted text-xs">Di layar sentuh, klik bagian untuk menambah dan pakai tombol ‹ › untuk menggeser.</p>
      </div>
      {canEdit ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act(() => actions.saveSchemeAction(slug, name, scheme), "Skema disimpan."); }}>
          <label className="min-w-0 flex-1 basis-48">Nama skema (nama yang sama akan ditimpa)<input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <button className="btn-secondary" disabled={busy}>Simpan skema</button>
        </form>
      ) : <p className="muted text-xs">Anda bisa membuat dan menyalin nama. Hanya supervisor yang menyimpan skema.</p>}
    </section>
  );
}
