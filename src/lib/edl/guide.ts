/** Parser for the markdown subset used by docs/TOOL-EDL.md (headings, paragraphs, lists, tables, fences, images, rules). */
export type GuideBlock =
  | { t: "h"; level: number; text: string; id: string }
  | { t: "p"; text: string }
  | { t: "list"; ordered: boolean; items: string[] }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "code"; text: string }
  | { t: "img"; alt: string; src: string }
  | { t: "hr" };

/** GitHub-style anchor, so the guide's own table of contents links work. */
export const slugify = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");
/** docs/ relative paths are served from public/panduan-edl/. */
export const guideUrl = (u: string) => u.replace(/^tool-edl\//, "/panduan-edl/");

const STARTS = /^(#{1,3} |```|\||!\[|---$|- |\d+\. )/;
const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function parseGuide(md: string): GuideBlock[] {
  const L = md.replace(/\r/g, "").split("\n"), out: GuideBlock[] = [];
  for (let i = 0; i < L.length; ) {
    const l = L[i];
    let m: RegExpExecArray | null;
    if (!l.trim()) i++;
    else if ((m = /^(#{1,3}) (.*)/.exec(l))) { out.push({ t: "h", level: m[1].length, text: m[2], id: slugify(m[2]) }); i++; }
    else if (l.startsWith("```")) { const code: string[] = []; for (i++; i < L.length && !L[i].startsWith("```"); i++) code.push(L[i]); i++; out.push({ t: "code", text: code.join("\n") }); }
    else if (l.startsWith("|")) { const t: string[] = []; while (L[i]?.startsWith("|")) t.push(L[i++]); out.push({ t: "table", head: cells(t[0]), rows: t.slice(2).map(cells) }); }
    else if ((m = /^!\[(.*?)\]\((.*?)\)$/.exec(l))) { out.push({ t: "img", alt: m[1], src: guideUrl(m[2]) }); i++; }
    else if (l === "---") { out.push({ t: "hr" }); i++; }
    else if (/^(- |\d+\. )/.test(l)) {
      const ordered = /^\d/.test(l), items: string[] = [];
      for (; i < L.length; i++) {
        if (ordered ? /^\d+\. /.test(L[i]) : L[i].startsWith("- ")) items.push(L[i].replace(/^(- |\d+\. )/, ""));
        else if (/^\s+\S/.test(L[i])) items[items.length - 1] += " " + L[i].trim();
        else break;
      }
      out.push({ t: "list", ordered, items });
    } else { const p = [l]; for (i++; i < L.length && L[i].trim() && !STARTS.test(L[i]); i++) p.push(L[i]); out.push({ t: "p", text: p.join(" ") }); }
  }
  return out;
}
