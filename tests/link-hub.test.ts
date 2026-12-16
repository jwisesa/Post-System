import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDb, type Db } from "@/db/client";
import { ForbiddenError } from "@/lib/auth/permissions";
import * as h from "@/lib/handover/service";
import { HANDOVER_DEFAULTS, progress } from "@/lib/handover/catalog";
import * as l from "@/lib/links/service";
import * as n from "@/lib/naming/service";
import { PRESETS } from "@/lib/naming/naming";
import * as s from "@/lib/services";
import { DEFAULT_SECTIONS } from "@/lib/share/sections";
import { techCsvRows } from "@/lib/tech-spec/export";
import { cleanUrl } from "@/lib/url";

const link = (p: Partial<l.LinkInput> = {}): l.LinkInput => ({ title: "Drive", url: "https://example.com/a", category: "Post Drive", note: "", pinned: false, shareable: false, ...p });

it("accepts only http and https URLs", () => {
  expect(cleanUrl("  https://example.com/x?y=1 ")).toBe("https://example.com/x?y=1");
  expect(cleanUrl("http://example.com")).toBe("http://example.com");
  for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "​javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "ftp://x", "example.com", ""]) expect(() => cleanUrl(bad), bad).toThrow(s.InputError);
});

describe("link hub, handover, schemes", () => {
  let db: Db, sup: string, asst: string, out: string, P: string;
  beforeAll(async () => {
    db = await createPgliteDb();
    sup = (await s.createUser(db, { name: "Sup", email: "sup@x.id", password: "password1" })).id;
    out = (await s.createUser(db, { name: "Out", email: "out@x.id", password: "password1" })).id;
    P = (await s.createProject(db, sup, { name: "Film", productionType: "feature_theatrical", platforms: [], unitCount: null })).id;
    await s.addMember(db, sup, P, { email: "asst@x.id", role: "assistant", name: "Asst", password: "password1" });
    asst = (await s.listMembers(db, P)).find((m) => m.role === "assistant")!.userId;
  });

  it("view-only links show only flagged links, only with the section; nothing leaks", async () => {
    await l.saveLink(db, sup, P, null, link({ title: "TERTUTUP", url: "https://example.com/SECRET-URL" }));
    await l.saveLink(db, asst, P, null, link({ title: "Terbuka", url: "https://example.com/open", shareable: true }));
    const old = await s.createShareLink(db, sup, P, "lama");
    expect(old.sections).toEqual(DEFAULT_SECTIONS);
    expect(old.sections).not.toContain("links");
    const without = (await s.getViewerData(db, old.token))!;
    expect(without.links).toEqual([]);
    expect(JSON.stringify(without)).not.toContain("example.com");
    const all = await s.createShareLink(db, sup, P, "semua", { sections: [...DEFAULT_SECTIONS, "links", "checks", "feedback"] });
    const v = (await s.getViewerData(db, all.token))!;
    expect(v.links.map((x) => x.title)).toEqual(["Terbuka"]);
    expect(JSON.stringify(v)).not.toContain("SECRET-URL");
    for (const { entry } of await s.listActivity(db, P)) expect(entry.summary).not.toContain("example.com");
  });

  it("orders pinned first, moves, deletes, and forbids outsiders", async () => {
    await l.saveLink(db, sup, P, null, link({ title: "Pin", pinned: true }));
    let list = await l.listLinks(db, P);
    expect(list.map((x) => x.title)).toEqual(["Pin", "TERTUTUP", "Terbuka"]);
    await l.moveLink(db, sup, P, list[2].id, -1);
    await l.moveLink(db, sup, P, list[2].id, -1); // same link, now second: cannot jump above the pinned group
    list = await l.listLinks(db, P);
    expect(list.map((x) => x.title)).toEqual(["Pin", "Terbuka", "TERTUTUP"]);
    await l.deleteLink(db, sup, P, list[0].id);
    await expect(l.saveLink(db, out, P, null, link())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(l.saveLink(db, sup, P, null, link({ url: "javascript:1" }))).rejects.toThrow(/http/);
  });

  it("handover: defaults once, status and url validation, progress", async () => {
    expect(await h.listHandover(db, P)).toEqual([]);
    expect(await h.addDefaultHandover(db, asst, P)).toBe(HANDOVER_DEFAULTS.length);
    expect(await h.addDefaultHandover(db, asst, P)).toBe(0);
    await expect(h.addHandover(db, sup, P, "camera REPORT")).rejects.toThrow(/sudah ada/);
    const [a, b] = await h.listHandover(db, P);
    await h.updateHandover(db, asst, P, a.id, { status: "received", pic: "PIC", url: "https://example.com/r" });
    await h.updateHandover(db, sup, P, b.id, { status: "skipped" });
    await expect(h.updateHandover(db, sup, P, a.id, { url: "data:text/html,x" })).rejects.toThrow(/http/);
    await expect(h.updateHandover(db, sup, P, a.id, { status: "toString" })).rejects.toThrow(/Status/);
    await expect(h.deleteHandover(db, out, P, a.id)).rejects.toBeInstanceOf(ForbiddenError);
    expect(progress(await h.listHandover(db, P)).label).toBe(`1 dari ${HANDOVER_DEFAULTS.length - 1} diterima`);
    const share = await s.createShareLink(db, sup, P, "tech", { sections: ["technical"] });
    expect(JSON.stringify(await s.getViewerData(db, share.token))).not.toContain("example.com/r");
    await h.deleteHandover(db, sup, P, b.id);
  });

  it("schemes: supervisor saves, same name overwrites; CSV guards formulas", async () => {
    await expect(n.saveScheme(db, asst, P, "x", PRESETS[0].make())).rejects.toBeInstanceOf(ForbiddenError);
    await n.saveScheme(db, sup, P, "Offline", PRESETS[0].make());
    await n.saveScheme(db, sup, P, "offline", PRESETS[1].make());
    expect((await n.listSchemes(db, P)).map((x) => x.name)).toEqual(["offline"]);
    await expect(n.saveScheme(db, sup, P, "bad", { tokens: [], sep: "/", pad: 3 })).rejects.toThrow(/tidak valid/);
    await h.addHandover(db, sup, P, "=1+1");
    expect((await techCsvRows(db, P)).some((r) => r[1] === "'=1+1")).toBe(true);
  });
});

describe("project code and episode prefix", () => {
  it("sets a cleaned project code, audited, supervisor only", async () => {
    const db = await createPgliteDb();
    const sup = (await s.createUser(db, { name: "Sup", email: "sup2@x.id", password: "password1" })).id;
    const P = (await s.createProject(db, sup, { name: "Film", productionType: "feature_theatrical", platforms: [], unitCount: null })).id;
    expect((await s.getProjectForUser(db, sup, "film"))!.project.code).toBe("");
    await s.setProjectCode(db, sup, P, " rd-k 01 ");
    expect((await s.getProjectForUser(db, sup, "film"))!.project.code).toBe("RDK01");
    await expect(s.setProjectCode(db, sup, P, "---")).rejects.toThrow(s.InputError);
    await s.updateProject(db, sup, P, { name: "Film", productionType: "feature_theatrical", platforms: [], unitCount: null });
    expect((await s.getProjectForUser(db, sup, "film"))!.project.code).toBe("RDK01"); // undefined keeps it
  });
  it("keeps the R prefix on a saved episode token and drops it elsewhere", () => {
    const def = n.cleanScheme({ sep: "_", pad: 3, tokens: [{ type: "episode", on: true, value: "1", pre: "R" }, { type: "scene", on: true, value: "2", pre: "R" }] });
    expect(def.tokens[0]).toMatchObject({ pre: "R" });
    expect(def.tokens[1]).not.toHaveProperty("pre");
    expect(() => n.cleanScheme({ sep: "_", pad: 3, tokens: [{ type: "episode", on: true, value: "1", pre: "X" }] })).toThrow();
  });
});

describe("naming-only view link", () => {
  it("shows code and saved schemes only when the naming section is shared", async () => {
    const db = await createPgliteDb();
    const sup = (await s.createUser(db, { name: "Sup", email: "sup3@x.id", password: "password1" })).id;
    const P = (await s.createProject(db, sup, { name: "Film", productionType: "feature_theatrical", platforms: [], unitCount: null })).id;
    await s.setProjectCode(db, sup, P, "RDK");
    const only = await s.createShareLink(db, sup, P, "nama", { sections: ["naming"] });
    const none = await s.createShareLink(db, sup, P, "lain", { sections: ["technical"] });
    expect((await s.getViewerData(db, only.token))!.naming.code).toBe("RDK");
    expect((await s.getViewerData(db, none.token))!.naming).toEqual({ code: "", schemes: [] });
    await s.updateTechSpec(db, sup, P, { frameRate: "25" });
    const edl = await s.createShareLink(db, sup, P, "edl", { sections: ["edl"] });
    expect((await s.getViewerData(db, edl.token))!.edlFps).toBe("25");
    expect((await s.getViewerData(db, none.token))!.edlFps).toBe("");
  });
});
