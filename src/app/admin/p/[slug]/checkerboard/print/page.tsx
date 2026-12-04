import { CheckerBoard } from "@/components/checker/CheckerBoard";
import { chartFonts } from "@/components/framing/fonts";
import { PrintActions } from "@/components/timeline/PrintActions";
import { buildChecker, parseChecker } from "@/lib/checker/checker";
import { loadProject } from "@/lib/project-context";

/** One page exactly the board's pixel size, SVG edge to edge (vector). */
export default async function PrintChecker({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const { project } = await loadProject(slug);
  const c = buildChecker(parseChecker(await searchParams, project.name));
  return (
    <>
      <style>{`
        @page { size: ${c.W}px ${c.H}px; margin: 0; }
        @media print {
          html, body { margin: 0 !important; padding: 0 !important; background: none !important; width: ${c.W}px; height: ${c.H}px; overflow: hidden; }
          body * { visibility: hidden; }
          .fc-sheet, .fc-sheet * { visibility: visible; }
          .fc-sheet { position: fixed; inset: 0; width: ${c.W}px !important; height: ${c.H}px !important; max-width: none !important; margin: 0 !important; z-index: 99999; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        }`}</style>
      <div className="mb-3 print:hidden"><PrintActions backHref={`/admin/p/${slug}/checkerboard`} backLabel="Kembali ke checker board" /></div>
      <div className="fc-sheet" style={{ width: "100%", aspectRatio: `${c.W} / ${c.H}` }}><CheckerBoard c={c} fonts={chartFonts} /></div>
    </>
  );
}
