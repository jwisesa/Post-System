import Link from "next/link";
import { TechForm, type FieldHistory } from "@/components/tech-form";
import { Handover } from "@/components/technical/Handover";
import { NamingGenerator } from "@/components/technical/NamingGenerator";
import { Icon } from "@/components/ui/icons";
import { ErrorBanner, TechSpecView } from "@/components/views";
import { can } from "@/lib/auth/permissions";
import { listHandover } from "@/lib/handover/service";
import { projectCode } from "@/lib/naming/naming";
import { listSchemes } from "@/lib/naming/service";
import { loadProject } from "@/lib/project-context";
import { today } from "@/lib/schedule/dates";
import { getTeam, getTechSpec, listActivity } from "@/lib/services";

const fmt = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" });

export default async function Technical({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string }> }) {
  const { slug } = await params;
  const { error } = await searchParams;
  const { db, project, role } = await loadProject(slug);
  const [spec, handover, schemes, team] = await Promise.all([getTechSpec(db, project.id), listHandover(db, project.id), listSchemes(db, project.id), getTeam(db, project.id, { includeInternal: true })]);
  const edit = can(role, "tech.edit");
  const base = `/admin/p/${slug}/technical`;

  const history: FieldHistory = {};
  if (edit) for (const { entry, userName } of await listActivity(db, project.id, 500, { entities: ["tech_spec"] })) {
    const before = (entry.before ?? {}) as Record<string, string>;
    for (const [key, to] of Object.entries((entry.after ?? {}) as Record<string, string>)) {
      (history[key] ??= []).push({ who: userName ?? "—", when: fmt.format(entry.createdAt), from: before[key] ?? "", to });
    }
  }

  return (
    // supervisors: room for the fixed save bar below the last section
    <div className={`page space-y-10 ${edit ? "pb-32 md:pb-24" : ""}`} data-w="narrow">
      <div className="page-head"><div>
        <h1 className="page-title">Technical Page</h1>
        <p className="page-meta">Sumber kebenaran teknis project ini. Pilih dari opsi yang tersedia atau ketik nilai sendiri.</p>
      </div></div>
      <nav aria-label="Bagian dan ekspor" className="flex flex-wrap gap-2">
        <a href="#handover" className="btn-secondary">Dokumen ke editor offline</a>
        <a href="#naming" className="btn-secondary">Penamaan file</a>
        <Link href={`${base}/print`} className="btn-ghost"><Icon name="print" />Ekspor PDF</Link>
        <a href={`${base}/export`} className="btn-ghost" download><Icon name="download" />Ekspor CSV</a>
      </nav>
      <ErrorBanner message={error} />
      {edit ? <TechForm key={JSON.stringify(spec)} slug={slug} spec={spec} history={history} /> : (
        <>
          <p className="tag tag-warn">Hanya supervisor yang bisa mengubah Technical Page.</p>
          <TechSpecView spec={spec} />
        </>
      )}
      <Handover slug={slug} items={handover} contacts={[...new Set(team.flatMap((g) => g.contacts.map((c) => c.name)))]} canEdit={can(role, "asset.edit")} />
      <NamingGenerator slug={slug} code={project.code} suggestion={projectCode(project.name)} today={today()} saved={schemes} canEdit={edit} />
    </div>
  );
}
