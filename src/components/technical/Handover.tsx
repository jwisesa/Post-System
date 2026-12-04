"use client";

import { useState } from "react";
import * as actions from "@/app/admin/link-actions";
import { useAct } from "@/components/assets/AttachmentList";
import { Icon } from "@/components/ui/icons";
import { HANDOVER_DEFAULTS, HANDOVER_STATUS, progress } from "@/lib/handover/catalog";
import type { HandoverItem } from "@/lib/handover/service";

export function Handover({ slug, items, contacts, canEdit }: { slug: string; items: HandoverItem[]; contacts: string[]; canEdit: boolean }) {
  const { act, busy } = useAct();
  const [name, setName] = useState("");
  const have = new Set(items.map((i) => i.name.toLowerCase()));
  const missingDefaults = HANDOVER_DEFAULTS.some((d) => !have.has(d.toLowerCase()));
  const p = progress(items);
  return (
    <section id="handover" className="card scroll-mt-4">
      <div className="section-band"><h2>Dokumen ke editor offline</h2>{items.length > 0 && <span className="section-count">{p.label}</span>}</div>
      <datalist id="handover-pic">{contacts.map((c) => <option key={c} value={c} />)}</datalist>
      {items.length === 0 && <p className="muted text-sm">Belum ada daftar dokumen.</p>}
      <ul className="rows">
        {items.map((i) => (
          <li key={i.id} className="space-y-1.5 py-2.5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-48 break-words">
                <span className="font-medium">{i.name}</span>
                {(i.pic || i.note) && <p className="muted text-xs">{[i.pic && `PIC: ${i.pic}`, i.note].filter(Boolean).join(" · ")}</p>}
              </div>
              {i.url && <a href={i.url} target="_blank" rel="noreferrer" className="btn-secondary">Buka <Icon name="external" /></a>}
              {canEdit ? (
                <select aria-label={`Status ${i.name}`} className="!w-36" disabled={busy} value={i.status} onChange={(e) => { const status = e.target.value; act(() => actions.updateHandoverAction(slug, i.id, { status }), "Status disimpan."); }}>
                  {Object.entries(HANDOVER_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              ) : <span className="tag">{HANDOVER_STATUS[i.status]}</span>}
            </div>
            {canEdit && (
              <details>
                <summary className="muted text-xs underline">PIC, catatan, link</summary>
                <form
                  key={`${i.pic}|${i.note}|${i.url}`}
                  className="mt-2 grid gap-2 md:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const s = (k: string) => String(f.get(k) ?? "");
                    act(() => actions.updateHandoverAction(slug, i.id, { pic: s("pic"), note: s("note"), url: s("url") }), "Disimpan.");
                  }}
                >
                  <label>PIC<input name="pic" list="handover-pic" maxLength={100} defaultValue={i.pic} placeholder="Pilih dari tim atau ketik" /></label>
                  <label>Link (opsional)<input name="url" type="url" maxLength={2000} defaultValue={i.url} placeholder="https://…" /></label>
                  <label className="md:col-span-2">Catatan<input name="note" maxLength={500} defaultValue={i.note} /></label>
                  <div className="flex gap-2 md:col-span-2">
                    <button className="btn-secondary" disabled={busy}>Simpan</button>
                    <button type="button" className="btn-danger" disabled={busy} onClick={() => { if (window.confirm(`Hapus "${i.name}" dari daftar?`)) act(() => actions.deleteHandoverAction(slug, i.id), "Dihapus."); }}>Hapus</button>
                  </div>
                </form>
              </details>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="mt-3 flex flex-wrap gap-2">
          {missingDefaults && <button type="button" className={items.length ? "btn-secondary" : "btn"} disabled={busy} onClick={() => act(() => actions.addDefaultHandoverAction(slug), "Daftar bawaan ditambahkan.")}>Tambah daftar bawaan</button>}
          <form className="flex min-w-0 flex-1 basis-64 gap-2" onSubmit={(e) => { e.preventDefault(); act(() => actions.addHandoverAction(slug, name), "Dokumen ditambahkan.", () => setName("")); }}>
            <input aria-label="Nama dokumen lain" placeholder="Dokumen lain…" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn-secondary" disabled={busy}><Icon name="plus" />Tambah</button>
          </form>
        </div>
      )}
    </section>
  );
}
