import { describe, expect, it } from "vitest";
import { buildName, pattern, PRESETS, projectCode, sanitize, type Scheme } from "@/lib/naming/naming";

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
