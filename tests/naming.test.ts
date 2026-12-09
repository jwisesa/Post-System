import { describe, expect, it } from "vitest";
import { buildName, pattern, placeToken, PRESETS, projectCode, sanitize, type Scheme } from "@/lib/naming/naming";

const scheme = (p: Partial<Scheme> = {}): Scheme => ({
  sep: "_", pad: 3,
  tokens: [{ type: "project", on: true, value: "RDK" }, { type: "type", on: true, value: "Offline Cut" }, { type: "scene", on: false, value: "SC1" }, { type: "text", on: true, value: "" }, { type: "version", on: true, value: "v7" }, { type: "date", on: true, value: "" }],
  ...p,
});

it("builds in order, skipping disabled and empty tokens", () => {
  expect(buildName(scheme(), "2026-12-04")).toBe("RDK_Offline-Cut_v007_20261204");
  expect(buildName(scheme({ sep: "-", pad: 2 }), "2026-12-04")).toBe("RDK-Offline_Cut-v07-20261204");
  expect(pattern(scheme())).toBe("RDK_Offline-Cut_[Teks bebas]_v###_YYYYMMDD");
});

it("sanitises to filesystem-safe characters", () => {
  expect(sanitize("  a/b\\c: d*?  é_f ", "_")).toBe("a-b-c-d-e-f");
  expect(sanitize("../..", "_")).toBe("");
  expect(sanitize("23.976", "_")).toBe("23.976");
  expect(sanitize("23.976", ".")).toBe("23-976");
});

it("presets are complete and usable; project code suggestion", () => {
  for (const p of PRESETS) expect(buildName(p.make(), "2026-12-04")).toContain("v001_20261204");
  expect(projectCode("Rumah di Kota")).toBe("RDK");
  expect(projectCode("Film")).toBe("FIL");
});

describe("chart file names", () => {
  it("carries project, version and date", async () => {
    const { chartFileName } = await import("@/lib/naming/naming");
    expect(chartFileName("Film Uji", "FRAMING", ["ARRI ALEXA 35", "4608x3164"], "2", "2026-12-04")).toBe("Film-Uji_FRAMING_ARRI-ALEXA-35_4608x3164_v002_20261204");
    expect(chartFileName("", "CHECKER", [], "", "2026-12-04")).toBe("PROJECT_CHECKER_v001_20261204");
  });
});

describe("placeToken", () => {
  const mk = () => PRESETS[0].make().tokens; // project, type, episode, status, version, date on
  const line = (tk: ReturnType<typeof mk>) => tk.filter((x) => x.on).map((x) => x.type);
  it("moves within the line, adding the index shift for items already on it", () => {
    expect(line(placeToken(mk(), "version", 0))).toEqual(["version", "project", "type", "episode", "status", "date"]);
    expect(line(placeToken(mk(), "project", 3))).toEqual(["type", "episode", "project", "status", "version", "date"]);
    expect(line(placeToken(mk(), "episode", 6))).toEqual(["project", "type", "status", "version", "date", "episode"]);
  });
  it("adds from the tray and removes to the tray, keeping typed values", () => {
    const added = placeToken(mk(), "res", 2);
    expect(line(added)).toEqual(["project", "type", "res", "episode", "status", "version", "date"]);
    const typed = added.map((x) => (x.type === "res" ? { ...x, value: "4K" } : x));
    const removed = placeToken(typed, "res", null);
    expect(line(removed)).not.toContain("res");
    expect(removed.find((x) => x.type === "res")).toMatchObject({ on: false, value: "4K" });
    expect(removed.map((x) => x.type).sort()).toEqual(mk().map((x) => x.type).sort());
  });
});

describe("numbered tokens", () => {
  const num = (type: "scene" | "shot" | "episode", value: string, pre?: string): Scheme => ({ sep: "_", pad: 3, tokens: [{ type, on: true, value, ...(pre ? { pre } : {}) }] });
  it("adds SC, SH and EP automatically and pads the number", () => {
    expect(buildName(num("scene", "12"), "2026-12-04")).toBe("SC012");
    expect(buildName(num("shot", "10"), "2026-12-04")).toBe("SH0010");
    expect(buildName(num("episode", "3"), "2026-12-04")).toBe("EP03");
    expect(buildName(num("episode", "3", "R"), "2026-12-04")).toBe("R03");
  });
  it("does not double a typed prefix, keeps suffix letters, and skips an empty number", () => {
    expect(buildName(num("scene", "SC12"), "2026-12-04")).toBe("SC012");
    expect(buildName(num("episode", "R5", "EP"), "2026-12-04")).toBe("EP05");
    expect(buildName(num("shot", "12A"), "2026-12-04")).toBe("SH12A");
    expect(buildName(num("scene", ""), "2026-12-04")).toBe("");
  });
  it("shows the prefix in the saved pattern", () => {
    expect(pattern(num("scene", ""))).toBe("SC###");
    expect(pattern(num("episode", "", "R"))).toBe("R###".replace("###", "##"));
  });
});
