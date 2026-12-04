import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import type { ReactNode } from "react";
import { guideUrl, parseGuide, type GuideBlock } from "@/lib/edl/guide";
import { loadProject } from "@/lib/project-context";

/** Inline subset: `code`, **bold**, *italic*, [link](url). Rendered as elements, never as HTML. */
function inline(s: string): ReactNode[] {
  return s.split(/(`[^`]+`|\*\*.+?\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)]+\))/).map((x, i) => {
    if (x.startsWith("`") && x.endsWith("`") && x.length > 1) return <code key={i}>{x.slice(1, -1)}</code>;
    if (x.startsWith("**") && x.length > 4) return <strong key={i}>{inline(x.slice(2, -2))}</strong>;
    if (x.startsWith("*") && x.endsWith("*") && x.length > 2) return <em key={i}>{x.slice(1, -1)}</em>;
    const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(x);
    if (m) return <a key={i} className="text-accent underline" href={guideUrl(m[2])} download={m[2].endsWith(".edl") || undefined}>{inline(m[1])}</a>;
    return x;
  });
}

function block(b: GuideBlock, i: number) {
  switch (b.t) {
    case "h": { const H = b.level === 2 ? "h2" : "h3"; return <H key={i} id={b.id}>{inline(b.text)}</H>; }
    case "p": return <p key={i}>{inline(b.text)}</p>;
    case "list": { const T = b.ordered ? "ol" : "ul"; return <T key={i}>{b.items.map((x, j) => <li key={j}>{inline(x)}</li>)}</T>; }
    case "table": return <div key={i} className="pg-scroll"><table><thead><tr>{b.head.map((x, j) => <th key={j}>{inline(x)}</th>)}</tr></thead><tbody>{b.rows.map((r, k) => <tr key={k}>{r.map((x, j) => <td key={j}>{inline(x)}</td>)}</tr>)}</tbody></table></div>;
    case "code": return <pre key={i} className="pg-scroll" tabIndex={0}><code>{b.text}</code></pre>;
    // eslint-disable-next-line @next/next/no-img-element
    case "img": return <a key={i} href={b.src} target="_blank" rel="noreferrer"><img src={b.src} alt={b.alt} loading="lazy" /></a>;
    case "hr": return null;
  }
}

export default async function PanduanEdl({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await loadProject(slug);
  // docs/TOOL-EDL.md is the single source; next.config.ts ships it with the server functions
  const all = parseGuide(await readFile(path.join(process.cwd(), "docs", "TOOL-EDL.md"), "utf8"));
  const isToc = (b: GuideBlock) => b.t === "h" && b.text === "Daftar isi";
  const toc = all.findIndex(isToc);
  const body = all.filter((b, i) => !(b.t === "h" && b.level === 1) && !(toc >= 0 && (i === toc || i === toc + 1)));
  const chapters = all.filter((b): b is Extract<GuideBlock, { t: "h" }> => b.t === "h" && b.level === 2 && !isToc(b));
  return (
    <div className="page space-y-6">
      <div className="page-head"><div>
        <h1 className="page-title">Panduan Tool EDL</h1>
        <p className="page-meta">Langkah demi langkah, dengan file contoh untuk dicoba.</p>
      </div></div>
      <div className="flex flex-wrap gap-2">
        <Link className="btn" href={`/admin/p/${slug}/edl`}>Buka Tool EDL</Link>
        <a className="btn-secondary" href="/panduan-edl/contoh.edl" download>Unduh contoh.edl</a>
        <a className="btn-secondary" href="/panduan-edl/Panduan-Tool-EDL.pdf" download>Unduh PDF</a>
      </div>
      <nav aria-label="Daftar isi" className="pg-toc">
        <h2>Daftar isi</h2>
        <ul>{chapters.map((h) => <li key={h.id}><a href={`#${h.id}`}>{h.text}</a></li>)}</ul>
      </nav>
      <article className="pg-body">{body.map(block)}</article>
    </div>
  );
}
