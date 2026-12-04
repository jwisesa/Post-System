// Pure file-naming logic, shared by the generator, the service, print and CSV.
export const TOKEN_LABELS = {
  project: "Kode project", type: "Jenis", episode: "Episode / reel", scene: "Scene", shot: "Shot", dept: "Departemen / vendor",
  status: "Status", version: "Versi", date: "Tanggal", res: "Resolusi", cs: "Color space", fps: "FPS", initials: "Inisial", text: "Teks bebas",
} as const;
export type TokenType = keyof typeof TOKEN_LABELS;
export const TOKEN_TYPES = Object.keys(TOKEN_LABELS) as TokenType[];
export const TOKEN_OPTIONS: Partial<Record<TokenType, string[]>> = {
  type: ["OFFLINE", "VFX", "GRADE", "ONLINE", "MIX", "STILL", "POSTER", "TRAILER"],
  episode: ["EP01", "R01"], scene: ["SC001"], shot: ["SH0010"],
  dept: ["EDIT", "VFX", "SOUND", "COLOR"],
  status: ["WIP", "REVIEW", "APPROVED", "FINAL", "LOCK"],
  res: ["HD", "UHD", "2K", "4K"], cs: ["Rec709", "P3D65", "ACEScct", "LogC4", "PQ"], fps: ["23.976", "24", "25", "29.97"],
};
export const SEPARATORS = ["_", "-", "."] as const;
export const MAX_NAME = 100;
export const MAX_VALUE = 40;

export type Token = { type: TokenType; on: boolean; value: string };
export type Scheme = { tokens: Token[]; sep: (typeof SEPARATORS)[number]; pad: number };

/** Filesystem-safe: ASCII letters and digits, plus . _ - except the separator. Everything else becomes one "-" ("_" when "-" separates). */
export function sanitize(value: string, sep: string): string {
  const inner = sep === "-" ? "_" : "-";
  return value
    .normalize("NFKD").replace(/\p{M}/gu, "")
    .split(sep).join(inner)
    .replace(/[^A-Za-z0-9._-]+/g, inner)
    .replace(/([._-])\1+/g, "$1")
    .replace(/^[._-]+|[._-]+$/g, "");
}

/** `today` is YYYY-MM-DD (WIB); an empty date token uses it. */
export function renderToken(t: Token, s: Scheme, today: string): string {
  if (t.type === "version") {
    const n = t.value.replace(/\D/g, "").slice(0, 6) || "1";
    return `v${String(Number(n)).padStart(s.pad, "0")}`;
  }
  if (t.type === "date") return (t.value || today).replace(/\D/g, "").slice(0, 8);
  return sanitize(t.value, s.sep);
}

/** Enabled tokens in order; empty ones are skipped so separators never double up. */
export const buildName = (s: Scheme, today: string) => s.tokens.filter((t) => t.on).map((t) => renderToken(t, s, today)).filter(Boolean).join(s.sep);

/** The convention itself: fixed project code and type stay literal, the rest are placeholders. */
export function pattern(s: Scheme): string {
  return s.tokens.filter((t) => t.on).map((t) => {
    if (t.type === "version") return `v${"#".repeat(s.pad)}`;
    if (t.type === "date") return "YYYYMMDD";
    const fixed = t.type === "project" || t.type === "type" || t.type === "text" ? sanitize(t.value, s.sep) : "";
    return fixed || `[${TOKEN_LABELS[t.type]}]`;
  }).join(s.sep);
}

/** The enabled tokens in the given order, then every other token switched off. */
function make(on: (TokenType | [TokenType, string])[]): Scheme {
  const first: Token[] = on.map((x) => (Array.isArray(x) ? { type: x[0], on: true, value: x[1] } : { type: x, on: true, value: "" }));
  const rest = TOKEN_TYPES.filter((type) => !first.some((t) => t.type === type)).map((type) => ({ type, on: false, value: "" }));
  return { tokens: [...first, ...rest], sep: "_", pad: 3 };
}
export const PRESETS: { name: string; make: () => Scheme }[] = [
  { name: "Offline cut", make: () => make(["project", ["type", "OFFLINE"], "episode", ["status", "WIP"], "version", "date"]) },
  { name: "VFX shot", make: () => make(["project", "scene", "shot", ["dept", "VFX"], "version", "date"]) },
  { name: "Online / Grade deliverable", make: () => make(["project", ["type", "GRADE"], "episode", "res", "cs", "fps", "version", "date"]) },
  { name: "Audio mix", make: () => make(["project", ["type", "MIX"], "episode", "text", "fps", ["status", "WIP"], "version", "date"]) },
  { name: "Still / Poster", make: () => make(["project", ["type", "POSTER"], "text", "res", "version", "date", "initials"]) },
];
/** "v001" from whatever was typed; empty means version 1. */
export const versionLabel = (v: string, pad = 3) => `v${String(Number(v.replace(/\D/g, "").slice(0, 6) || "1")).padStart(pad, "0")}`;

/** Export file name of a framing chart or checker board: Project_KIND_details_v001_YYYYMMDD. `today` is YYYY-MM-DD. */
export const chartFileName = (project: string, kind: string, parts: string[], version: string, today: string) =>
  [sanitize(project, "_") || "PROJECT", kind, ...parts.map((x) => sanitize(x, "_")), versionLabel(version), today.replace(/\D/g, "")].filter(Boolean).join("_");

/** Suggested project code: initials of a multi-word name, else its first three letters. */
export function projectCode(name: string): string {
  const words = name.normalize("NFKD").replace(/[^A-Za-z0-9 ]+/g, "").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "").slice(0, 3)).slice(0, 6).toUpperCase();
}
