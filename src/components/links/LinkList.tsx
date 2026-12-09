// Read-only link rows (view-only pages) and the quick-access row on Hari Ini.
import Link from "next/link";
import { CopyButton } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icons";

type Row = { id: string; title: string; url: string; category: string; note: string };

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** One link as a tile: title, category and tags, note, site, Buka and Salin. `actions` is the editor row (LinkHub only). */
export function LinkTile({ link: l, tags, actions }: { link: Row; tags?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-lg border border-[var(--line)] p-3 text-sm" data-link={l.title}>
      <div className="min-w-0 flex-1 space-y-1">
        <a href={l.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-start gap-1 font-semibold underline-offset-2 hover:underline">
          <span className="line-clamp-2 break-words">{l.title}</span><Icon name="external" />
        </a>
        <div className="flex flex-wrap gap-1"><span className="tag">{l.category}</span>{tags}</div>
        {l.note && <p className="muted line-clamp-2 break-words text-xs">{l.note}</p>}
        <p className="muted truncate text-xs" title={l.url}>{host(l.url)}</p>
      </div>
      <div className="flex gap-1">
        <a href={l.url} target="_blank" rel="noreferrer" className="btn-secondary flex-1">Buka <Icon name="external" /></a>
        <CopyButton text={l.url} label="Salin" className="btn-secondary" />
      </div>
      {actions}
    </li>
  );
}

export const linkGrid = "grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(15rem,1fr))]";

export function LinkList({ links }: { links: Row[] }) {
  return <ul className={linkGrid}>{links.map((l) => <LinkTile key={l.id} link={l} />)}</ul>;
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
