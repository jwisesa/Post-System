import { describe, expect, it } from "vitest";
import { createPgliteDb } from "@/db/client";
import { countdown } from "@/lib/schedule/dates";
import * as sc from "@/lib/script/service";
import * as s from "@/lib/services";

describe("phase countdown", () => {
  const phase = { startDate: "2027-01-10", dueDate: "2027-01-19", status: "in_progress" };
  it("counts to start, to end and past end", () => {
    expect(countdown("2027-01-07", phase)).toMatchObject({ state: "upcoming", label: "mulai 3 hari lagi", p: 0 });
    expect(countdown("2027-01-10", phase)).toMatchObject({ state: "running", label: "sisa 9 hari", p: 0.1 });
    expect(countdown("2027-01-19", phase)).toMatchObject({ state: "running", label: "berakhir hari ini", p: 1 });
    expect(countdown("2027-01-21", phase)).toMatchObject({ state: "late", label: "lewat 2 hari" });
    expect(countdown("2027-01-21", { ...phase, status: "done" })).toBeNull();
  });
});

describe("changeTagKind", () => {
  it("moves a tag to another kind keeping excerpt and keyword", async () => {
    const db = await createPgliteDb();
    const sup = (await s.createUser(db, { name: "Sup", email: "sup@x.id", password: "password1" })).id;
    const projectId = (await s.createProject(db, sup, { name: "Film", productionType: "feature_theatrical", platforms: [], unitCount: null })).id;
    await sc.importScript(db, sup, projectId, {
      title: "Contoh", sourceName: "contoh.pdf", pages: 1,
      scenes: [{ number: "1", heading: "INT. RUANG", intExt: "INT", location: "RUANG", timeOfDay: "", pageStart: 1, pageEnd: 1, lines: 1, estSeconds: 10, characters: [], postTags: [{ kind: "sound", keyword: "HUJAN", excerpt: "Hujan turun." }] }],
    });
    const scene = async () => (await db.query.scriptScenes.findMany())[0];
    const { id } = await scene();
    await sc.changeTagKind(db, sup, projectId, id, "sound", { kind: "vfx", note: "cek", itemId: null });
    expect((await scene()).postTags).toEqual([{ kind: "vfx", note: "cek", auto: false, itemId: null, keyword: "HUJAN", excerpt: "Hujan turun." }]);
  });
});
