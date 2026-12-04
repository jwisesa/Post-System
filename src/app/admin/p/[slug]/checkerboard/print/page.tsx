import { CheckerBoard } from "@/components/checker/CheckerBoard";
import { chartFonts } from "@/components/framing/fonts";
import { PrintActions } from "@/components/timeline/PrintActions";
import { buildChecker, fileNameOf, parseChecker } from "@/lib/checker/checker";
import { loadProject } from "@/lib/project-context";
import { today } from "@/lib/schedule/dates";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const load = async ({ params, searchParams }: Props) => {
  const { slug } = await params;
  const { project } = await loadProject(slug);
  return { slug, c: buildChecker(parseChecker(await searchParams, project.name)) };
};
/** The browser names the saved PDF after the document title. */
export async function generateMetadata(props: Props) { return { title: { absolute: fileNameOf((await load(props)).c, today()) } }; }

/** One page exactly the board's pixel size, SVG edge to edge (vector). */
export default async function PrintChecker(props: Props) {
  const { slug, c } = await load(props);
  // true physical size, so printing at 100% gives the stated square size; a squeezed output has non-square pixels and stays in px
  const [pw, ph] = c.squeeze === 1 || c.desq ? [`${c.board.toFixed(2)}mm`, `${c.boardH.toFixed(2)}mm`] : [`${c.W}px`, `${c.H}px`];
  return (
    <>
      <style>{`
        @page { size: ${pw} ${ph}; margin: 0; }
        @media print {
          html, body { margin: 0 !important; padding: 0 !important; background: none !important; width: ${pw}; height: ${ph}; overflow: hidden; }
          body * { visibility: hidden; }
          .fc-sheet, .fc-sheet * { visibility: visible; }
          .fc-sheet { position: fixed; inset: 0; width: ${pw} !important; height: ${ph} !important; max-width: none !important; margin: 0 !important; z-index: 99999; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        }`}</style>
      <div className="mb-3 print:hidden"><PrintActions backHref={`/admin/p/${slug}/checkerboard`} backLabel="Kembali ke checker board" /></div>
      <div className="fc-sheet" style={{ width: "100%", aspectRatio: `${c.W} / ${c.H}` }}><CheckerBoard c={c} fonts={chartFonts} /></div>
    </>
  );
}
