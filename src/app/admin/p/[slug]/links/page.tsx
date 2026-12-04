import { LinkHub } from "@/components/links/LinkHub";
import { can } from "@/lib/auth/permissions";
import { listLinks } from "@/lib/links/service";
import { loadProject } from "@/lib/project-context";

export default async function Links({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { db, project, role } = await loadProject(slug);
  const links = await listLinks(db, project.id);
  return (
    <div className="page space-y-6" data-w="narrow">
      <div className="page-head"><div>
        <h1 className="page-title">Link penting</h1>
        <p className="page-meta">Post drive, folder admin, Frame.io, dan link tetap lainnya. Untuk file yang punya versi, pakai Aset & dokumen.</p>
      </div></div>
      <LinkHub slug={slug} links={links} canEdit={can(role, "asset.edit")} />
    </div>
  );
}
