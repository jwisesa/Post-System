import { PrintActions } from "@/components/timeline/PrintActions";
import { ProjectSummary } from "@/components/views";
import { HANDOVER_STATUS, progress } from "@/lib/handover/catalog";
import { loadProject } from "@/lib/project-context";
import { fmtDate, today } from "@/lib/schedule/dates";
import { techExport } from "@/lib/tech-spec/export";

const cell = "py-1 pe-3 text-left align-top break-words";

export default async function PrintTechnical({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { db, project } = await loadProject(slug);
  const d = await techExport(db, project.id);
  return (
    <div className="space-y-5">
      <style>{`@page { size: A4 portrait; margin: 14mm; } .print-sheet tr { break-inside: avoid; } .print-sheet h2 { break-after: avoid; } .print-sheet thead { display: table-header-group; } @media print { body * { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }`}</style>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1>{project.name}</h1>
          <p className="text-sm">Technical Page · Dicetak {fmtDate(today())}</p>
          <ProjectSummary project={project} />
        </div>
        <PrintActions backHref={`/admin/p/${slug}/technical`} backLabel="Kembali ke Technical Page" />
      </div>
      <div className="print-sheet space-y-5">
        {d.sections.map((s) => (
          <section key={s.title}>
            <h2 className="border-b border-line pb-1">{s.title}</h2>
            <table className="w-full table-fixed text-sm">
              <tbody className="divide-y divide-line">
                {s.rows.map((r, i) => <tr key={i}><th className={`${cell} w-1/3 !font-normal`}>{r.label}</th><td className={`${cell} whitespace-pre-wrap font-medium`}>{r.value}</td></tr>)}
              </tbody>
            </table>
          </section>
        ))}
        {d.handover.length > 0 && (
          <section>
            <h2 className="border-b border-line pb-1">Dokumen ke editor offline · {progress(d.handover).label}</h2>
            <table className="w-full table-fixed text-sm">
              <thead><tr><th className={`${cell} w-2/5`}>Dokumen</th><th className={`${cell} w-1/6`}>Status</th><th className={`${cell} w-1/6`}>PIC</th><th className={cell}>Catatan / link</th></tr></thead>
              <tbody className="divide-y divide-line">
                {d.handover.map((h) => <tr key={h.id}><td className={cell}>{h.name}</td><td className={cell}>{HANDOVER_STATUS[h.status]}</td><td className={cell}>{h.pic}</td><td className={`${cell} break-all`}>{h.note}{h.url && <div><a href={h.url}>{h.url}</a></div>}</td></tr>)}
              </tbody>
            </table>
          </section>
        )}
        {d.schemes.length > 0 && (
          <section>
            <h2 className="border-b border-line pb-1">Penamaan file</h2>
            <table className="w-full table-fixed text-sm">
              <tbody className="divide-y divide-line">
                {d.schemes.map((s) => <tr key={s.name}><th className={`${cell} w-1/3 !font-normal`}>{s.name}</th><td className={`${cell} font-mono !break-all`}>{s.pattern}<div className="muted">Contoh: {s.example}</div></td></tr>)}
              </tbody>
            </table>
          </section>
        )}
        {!d.sections.length && !d.handover.length && !d.schemes.length && <p className="muted text-sm">Belum ada isian.</p>}
      </div>
    </div>
  );
}
