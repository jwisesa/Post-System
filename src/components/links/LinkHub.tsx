"use client";

import { useState } from "react";
import * as actions from "@/app/admin/link-actions";
import { useAct } from "@/components/assets/AttachmentList";
import { Combobox, CopyButton, Drawer } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icons";
import { LINK_CATEGORIES } from "@/lib/links/catalog";
import type { ProjectLink } from "@/lib/links/service";

export function LinkHub({ slug, links, canEdit }: { slug: string; links: ProjectLink[]; canEdit: boolean }) {
  const [open, setOpen] = useState<"new" | (typeof links)[number] | null>(null);
  const { act, busy } = useAct();
  const cur = open === "new" ? null : open;
  return (
    <>
      {canEdit && <button type="button" className="btn" onClick={() => setOpen("new")}><Icon name="plus" />Tambah link</button>}
      {links.length === 0 && <p className="empty muted">Belum ada link. Simpan post drive, folder admin, project Frame.io, dan link serupa di sini.</p>}
      <ul className="rows">
        {links.map((l, i) => (
          <li key={l.id} className="space-y-1.5 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-56 break-words">
                <span className="font-medium">{l.title}</span> <span className="tag">{l.category}</span>
                {l.pinned && <span className="tag tag-accent">Disematkan</span>}
                {l.shareable && <span className="tag tag-warn">Boleh dibagikan</span>}
                {l.note && <p className="muted text-xs">{l.note}</p>}
                <p className="muted truncate text-xs">{l.url}</p>
              </div>
              <CopyButton text={l.url} label="Salin link" />
              <a href={l.url} target="_blank" rel="noreferrer" className="btn-secondary">Buka <Icon name="external" /></a>
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-1">
                <button type="button" className="btn-ghost" onClick={() => setOpen(l)}>Ubah</button>
                <button type="button" className="btn-ghost" disabled={busy || links[i - 1]?.pinned !== l.pinned} onClick={() => act(() => actions.moveLinkAction(slug, l.id, -1), "Urutan diubah.")}>Naik</button>
                <button type="button" className="btn-ghost" disabled={busy || links[i + 1]?.pinned !== l.pinned} onClick={() => act(() => actions.moveLinkAction(slug, l.id, 1), "Urutan diubah.")}>Turun</button>
                <button type="button" className="btn-danger" disabled={busy} onClick={() => { if (window.confirm(`Hapus link "${l.title}"?`)) act(() => actions.deleteLinkAction(slug, l.id), "Link dihapus."); }}>Hapus</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {open && (
        <Drawer title={cur ? "Ubah link" : "Tambah link"} crumb="Link penting" onClose={() => setOpen(null)}>
          <form
            key={cur?.id ?? "new"}
            className="space-y-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const s = (k: string) => String(f.get(k) ?? "");
              act(() => actions.saveLinkAction(slug, cur?.id ?? null, { title: s("title"), url: s("url"), category: s("category"), note: s("note"), pinned: f.has("pinned"), shareable: f.has("shareable") }), "Link disimpan.", () => setOpen(null));
            }}
          >
            <label className="grid gap-1">Judul<input name="title" required maxLength={100} defaultValue={cur?.title} placeholder="mis. Post Drive" /></label>
            <label className="grid gap-1">Alamat (URL)<input name="url" type="url" required maxLength={2000} defaultValue={cur?.url} placeholder="https://…" /></label>
            <div className="grid gap-1"><span>Kategori</span><Combobox name="category" options={LINK_CATEGORIES} defaultValue={cur?.category ?? ""} /></div>
            <label className="grid gap-1">Catatan singkat<input name="note" maxLength={300} defaultValue={cur?.note} /></label>
            <label className="check"><input type="checkbox" name="pinned" defaultChecked={cur?.pinned} /> Sematkan di atas</label>
            <label className="check"><input type="checkbox" name="shareable" defaultChecked={cur?.shareable} /> Boleh dibagikan</label>
            <p className="muted text-xs">Hanya link yang dicentang ini yang tampil di link view-only, itu pun bila link view-only memilih bagian &quot;Link penting&quot;.</p>
            <button className="btn" disabled={busy}>{busy ? "Menyimpan…" : "Simpan link"}</button>
          </form>
        </Drawer>
      )}
    </>
  );
}
