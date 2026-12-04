export const HANDOVER_DEFAULTS = [
  "Camera report", "Sound report", "Script / continuity report", "Laporan DIT: data & checksum",
  "Naskah final", "Daftar take OK (circled takes)", "LUT / CDL", "Daftar sync / ALE",
];
export const HANDOVER_STATUS = { missing: "Belum", requested: "Diminta", received: "Diterima", skipped: "Tidak perlu" } as const;
export type HandoverStatus = keyof typeof HANDOVER_STATUS;
/** "Tidak perlu" items do not count. */
export function progress(items: { status: string }[]) {
  const need = items.filter((i) => i.status !== "skipped");
  const got = need.filter((i) => i.status === "received").length;
  return { got, total: need.length, label: `${got} dari ${need.length} diterima` };
}
