// Read-only roll-ups for the "Hari Ini" dashboard, the view-only tab and the weekly report.
import type { Db } from "@/db/client";
import { listAttachments } from "../assets/service";
import { isDone, deliverableStatus } from "../deliverables/catalog";
import { listDeliverables } from "../deliverables/service";
import { phaseIndex } from "@/components/timeline/shared";
import { addDays, countdown, diffDays } from "../schedule/dates";
import { listSignoffs } from "../review/service";
import { listPoints } from "../feedback/service";
import { hideItems } from "../share/sections";
import { getSchedule } from "../schedule/service";
import { statusLabel } from "../schedule/templates";
import { calOf, isOff, workDays } from "../schedule/workdays";
import { getTeam, listActivity } from "../services";
import { versionStatus } from "../assets/catalog";

export const SOON_DAYS = 7;
export const STALE_DAYS = 3;

export type TodayEntry = {
  kind: "item" | "deliverable";
  id: string;
  name: string;
  /** Track name for schedule items, platform for deliverables. */
  context: string;
  dueDate: string;
  statusLabel: string;
  picName?: string | null;
  hardDeadline?: boolean;
};

const dow = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0

const wibDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });
const byDue = (a: { dueDate: string }, b: { dueDate: string }) => a.dueDate.localeCompare(b.dueDate);

export async function getToday(db: Db, projectId: string, today: string, opts: { includeInternal: boolean; feedback?: boolean; hidden?: Set<string> }) {
  const [schedule0, delivs0, team, attachments0, points] = await Promise.all([
    getSchedule(db, projectId, opts),
    listDeliverables(db, projectId, opts),
    getTeam(db, projectId, opts),
    listAttachments(db, projectId, opts),
    // Feedback can be sensitive: only callers that ask for it (the admin board) get it.
    opts.feedback ? listPoints(db, projectId, opts) : Promise.resolve([]),
  ]);
  // Per-link hidden ids (viewer links): a hidden phase takes its milestones and their links with it.
  const hide = opts.hidden ?? new Set<string>();
  const schedule = hideItems(schedule0, hide);
  const delivs = delivs0.filter((d) => !hide.has(d.id));
  const shown = new Set(schedule.tracks.flatMap((t) => t.items.map((i) => i.id)));
  const allAttachments = hide.size ? attachments0.filter((a) => a.targetType === "project" || shown.has(a.targetId) || delivs.some((d) => d.id === a.targetId)) : attachments0;
  const contacts = new Map(team.flatMap((g) => g.contacts).map((c) => [c.id, c]));

  const items = schedule.tracks.flatMap((t) => t.items.map((i) => ({ ...i, trackName: t.name })));
  const openItems = items.filter((i) => i.status !== "done");
  const delivered = delivs.filter((d) => d.origin === "delivered");
  const openDeliverables = delivered.filter((d) => !isDone(d.status) && d.dueDate);

  const entries: TodayEntry[] = [
    ...openItems.map((i): TodayEntry => ({ kind: "item", id: i.id, name: i.name, context: i.trackName, dueDate: i.dueDate, statusLabel: statusLabel(i.status), picName: i.picName, hardDeadline: i.hardDeadline })),
    ...openDeliverables.map((d): TodayEntry => ({ kind: "deliverable", id: d.id, name: d.name, context: d.platform, dueDate: d.dueDate!, statusLabel: deliverableStatus(d.status).label })),
  ].sort(byDue);
  const horizon = addDays(today, SOON_DAYS);

  const followUp = openItems
    .filter((i) => i.dueDate <= horizon)
    .map((i) => ({ i, days: diffDays(wibDate.format(i.updatedAt), today) }))
    .filter(({ days }) => days > STALE_DAYS)
    .sort((a, b) => byDue(a.i, b.i))
    .map(({ i, days }) => {
      const c = i.picContactId ? contacts.get(i.picContactId) : undefined;
      return {
        id: i.id, name: i.name, track: i.trackName, dueDate: i.dueDate, late: i.dueDate < today, daysSinceUpdate: days,
        picName: c?.name ?? null, picEmail: c?.email || null, picPhone: c?.phone || null,
      };
    });

  // Links on hidden targets stay hidden for viewers, same rule as getViewerData.
  const visible = new Set([...items.map((i) => i.id), ...delivs.map((d) => d.id)]);
  const where = new Map([
    ...items.map((i) => [i.id, `${i.trackName} / ${i.name}`] as const),
    ...delivs.map((d) => [d.id, d.name] as const),
  ]);
  const review = allAttachments
    .filter((a) => (opts.includeInternal || a.targetType === "project" || visible.has(a.targetId)) && a.versions[0] && a.versions[0].status !== "approved")
    .map((a) => ({
      id: a.id, label: a.label, number: a.versions[0].number, status: a.versions[0].status, statusLabel: versionStatus(a.versions[0].status).label,
      url: a.versions[0].url, where: a.targetType === "project" ? "Dokumen project" : (where.get(a.targetId) ?? "—"),
    }));

  const hardDeadlines = openItems
    .filter((i) => i.hardDeadline && i.dueDate >= today)
    .sort(byDue)
    .map((i) => ({ id: i.id, name: i.name, track: i.trackName, dueDate: i.dueDate, daysLeft: diffDays(today, i.dueDate) }));

  // The 7 days of today's week (Monday first): phases overlapping it, milestones inside it. Items come from
  // getSchedule, so view-only callers never see internal ones.
  const weekStart = addDays(today, -dow(today));
  const weekEnd = addDays(weekStart, 6);
  const cal = calOf(schedule.settings);
  const ph = phaseIndex(schedule.tracks);
  const inWeek = items.filter((i) => i.startDate <= weekEnd && i.dueDate >= weekStart);
  const progress = (i: { status: string; startDate: string; dueDate: string }) => {
    if (i.status === "not_started") return 0;
    if (i.status === "done" || i.status === "review") return 1;
    const total = workDays(cal, i.startDate, i.dueDate);
    const gone = today < i.startDate ? 0 : workDays(cal, i.startDate, today < i.dueDate ? today : i.dueDate);
    return Math.min(0.92, Math.max(0.08, gone / Math.max(1, total)));
  };
  const brief = (i: (typeof items)[number]) => ({ id: i.id, name: i.name, track: i.trackName, start: i.startDate, due: i.dueDate, parent: !!i.parentId, status: i.status, ph: ph(i.id) });
  const week = {
    start: weekStart,
    end: weekEnd,
    days: Array.from({ length: 7 }, (_, n) => addDays(weekStart, n)).map((date) => ({ date, off: isOff(cal, date) })),
    phases: inWeek.filter((i) => !i.parentId).map((i) => ({ ...brief(i), p: progress(i) })),
    milestones: inWeek.filter((i) => i.parentId).map(brief),
  };

  // Unfinished phases with their countdown: running (nearest end first), then upcoming (nearest start first), then overdue.
  // Overdue goes last because the "Terlambat" card already lists it; the countdown must not be crowded out.
  const rank = { running: 0, upcoming: 1, late: 2 };
  const phases = items
    .flatMap((i) => { const c = i.parentId ? null : countdown(today, i); return c ? [{ ...brief(i), ...c }] : []; })
    .sort((a, b) => rank[a.state] - rank[b.state] || (a.state === "upcoming" ? a.start.localeCompare(b.start) : a.due.localeCompare(b.due)));

  const feedback = items
    .map((i) => ({ i, open: points.filter((p) => p.itemId === i.id && p.status === "open") }))
    .filter((g) => g.open.length)
    .map(({ i, open }) => ({ id: i.id, name: i.name, track: i.trackName, dueDate: i.dueDate, count: open.length, points: open.slice(0, 5).map((p) => ({ id: p.id, ref: p.ref, body: p.body })) }))
    .sort(byDue);

  // Admin only: viewers get an empty list. Last 7 days, active ones.
  const signoffs = opts.includeInternal
    ? (await listSignoffs(db, projectId))
        .filter((s) => !s.revokedAt && wibDate.format(new Date(s.createdAt)) >= addDays(today, -7))
        .flatMap((s) => {
          const it = items.find((i) => i.id === s.itemId);
          return it ? [{ id: s.id, itemId: it.id, name: it.name, track: it.trackName, signer: s.signerRole || s.signerName, at: s.createdAt }] : [];
        })
    : [];

  return {
    week,
    phases,
    feedback,
    signoffs,
    dueToday: entries.filter((e) => e.dueDate === today),
    late: entries.filter((e) => e.dueDate < today),
    next7: entries.filter((e) => e.dueDate > today && e.dueDate <= horizon),
    followUp,
    review,
    hardDeadlines,
    deliverables: { total: delivered.length, done: delivered.filter((d) => isDone(d.status)).length },
  };
}

export type TodayData = Awaited<ReturnType<typeof getToday>>;

/** Everything on the weekly report page. Internal items included (admin only). */
export async function getWeeklyReport(db: Db, projectId: string, today: string) {
  const [data, schedule, activity] = await Promise.all([
    getToday(db, projectId, today, { includeInternal: true }),
    getSchedule(db, projectId, { includeInternal: true }),
    listActivity(db, projectId, 500, { hideBudget: true }),
  ]);
  const since = addDays(today, -7);
  return {
    today: data,
    tracks: schedule.tracks.map((t) => ({
      id: t.id,
      name: t.name,
      phases: t.items.map((i) => ({
        id: i.id, name: i.name, milestone: !!i.parentId, status: i.status, statusLabel: statusLabel(i.status),
        dueDate: i.dueDate, slip: diffDays(i.baselineDue, i.dueDate), late: i.status !== "done" && i.dueDate < today,
      })),
    })),
    activity: activity.filter(({ entry }) => wibDate.format(entry.createdAt) >= since).map(({ entry, userName }) => ({ id: entry.id, summary: entry.summary, userName: userName ?? "—", createdAt: entry.createdAt.toISOString() })),
  };
}
