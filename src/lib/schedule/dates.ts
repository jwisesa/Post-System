// Calendar dates as "YYYY-MM-DD" strings; arithmetic in UTC so there is no DST drift.
const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);

export const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(ms(d));
export const addDays = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
/** Whole days from a to b (positive when b is later). */
export const diffDays = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);

/** Today for the production team (WIB). */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

const short = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const fmtDate = (d: string) => short.format(ms(d));
export const fmtRange = (start: string, due: string) => (start === due ? fmtDate(start) : `${fmtDate(start)} – ${fmtDate(due)}`);

/** Countdown of a phase (a span from start to due). `p` is the elapsed share of its calendar days, 0..1. Null once done. */
export function countdown(now: string, i: { startDate: string; dueDate: string; status: string }) {
  if (i.status === "done") return null;
  if (now > i.dueDate) { const n = diffDays(i.dueDate, now); return { state: "late" as const, days: n, label: `lewat ${n} hari`, p: 1 }; }
  if (now < i.startDate) { const n = diffDays(now, i.startDate); return { state: "upcoming" as const, days: n, label: `mulai ${n} hari lagi`, p: 0 }; }
  const n = diffDays(now, i.dueDate);
  return { state: "running" as const, days: n, label: n ? `sisa ${n} hari` : "berakhir hari ini", p: (diffDays(i.startDate, now) + 1) / (diffDays(i.startDate, i.dueDate) + 1) };
}
