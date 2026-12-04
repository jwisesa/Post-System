import { chartTabs, PageTabs } from "@/components/ui/page-tabs";
import { CheckerTool } from "@/components/checker/CheckerTool";
import { loadProject } from "@/lib/project-context";

export default async function CheckerPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const { project } = await loadProject(slug);
  const initial = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v ?? ""]));
  return (
    <div className="page space-y-6" data-w="full">
      <div className="page-head"><div>
        <h1 className="page-title">Chart</h1>
        <p className="page-meta">Grid distorsi lensa untuk VFX. Unduh PNG pada resolusi persis atau simpan PDF satu halaman. Pengaturan tersimpan di alamat halaman, jadi bisa dibagikan.</p>
      </div></div>
      <PageTabs label="Chart" current={`/admin/p/${slug}/checkerboard`} tabs={chartTabs(`/admin/p/${slug}`)} />
      <CheckerTool slug={slug} project={project.name} initial={initial} />
    </div>
  );
}
