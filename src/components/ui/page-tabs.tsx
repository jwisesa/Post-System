import Link from "next/link";

/** Sibling pages that share one sidebar entry. */
export function PageTabs({ label, current, tabs }: { label: string; current: string; tabs: [href: string, name: string][] }) {
  return (
    <div className="print:hidden"><nav className="seg" aria-label={label}>
      {tabs.map(([href, name]) => <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>{name}</Link>)}
    </nav></div>
  );
}

export const chartTabs = (base: string): [string, string][] => [[`${base}/framing`, "Framing chart"], [`${base}/checkerboard`, "Checker board"]];
export const assetTabs = (base: string): [string, string][] => [[`${base}/assets`, "Dokumen & versi"], [`${base}/links`, "Link penting"]];
