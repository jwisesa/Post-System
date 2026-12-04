// Read-only link rows (view-only pages) and the quick-access row on Hari Ini.
import Link from "next/link";
import { CopyButton } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icons";

type Row = { id: string; title: string; url: string; category: string; note: string };

export function LinkList({ links }: { links: Row[] }) {
  return (
    <ul className="rows">
      {links.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
          <div className="min-w-0 flex-1 basis-48 break-words">
            <span className="font-medium">{l.title}</span> <span className="tag">{l.category}</span>
            {l.note && <p className="muted text-xs">{l.note}</p>}
          </div>
          <CopyButton text={l.url} label="Salin link" />
          <a href={l.url} target="_blank" rel="noreferrer" className="btn-secondary">Buka <Icon name="external" /></a>
        </li>
      ))}
    </ul>
  );
}

const QUICK = 6;
/** Pinned links first (the list is already sorted that way). One tap opens; "Salin" copies. */
export function QuickLinks({ links, href, canEdit }: { links: Row[]; href: string; canEdit: boolean }) {
  if (!links.length && !canEdit) return null;
  return (
    <section aria-label="Link penting">
      <div className="list-head"><h2>Link penting</h2><Link href={href} className="text-[13px] font-semibold underline underline-offset-2">{links.length > QUICK ? `Semua (${links.length})` : "Kelola"}</Link></div>
      {links.length === 0 ? <p className="text-[13px] text-ink-2">Belum ada link. <Link href={href} className="underline">Tambah post drive, folder admin, atau Frame.io</Link>.</p> : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {links.slice(0, QUICK).map((l) => (
            <li key={l.id} className="flex min-w-0 items-center gap-1">
              <a href={l.url} target="_blank" rel="noreferrer" className="btn-secondary min-h-11 min-w-0 flex-1 !justify-between" title={l.category}><span className="truncate">{l.title}</span><Icon name="external" /></a>
              <CopyButton text={l.url} className="btn-ghost min-h-11" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
