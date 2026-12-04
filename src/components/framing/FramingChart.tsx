import { lineWidth, placeGuideLabels, textW, type Spec } from "@/lib/framing/frame";
import { chartLayout, chartSizes, MONO_EM } from "@/lib/framing/layout";
import { Patch24, ColorBars } from "./ColorChart";

type Pal = { out: string; band: string; bandInk: string; paper: string; ink: string; mark: string; grid: string; gridMajor: string };
const PAL: Record<string, Pal> = {
  minimal: { out: "#2b2b2b", band: "#707070", bandInk: "#ffffff", paper: "#c4c4c4", ink: "#111111", mark: "#a31c1c", grid: "", gridMajor: "" },
  blueprint: { out: "#0d1b2a", band: "#3d5a73", bandInk: "#ffffff", paper: "#dce7ef", ink: "#0b2a44", mark: "#d9480f", grid: "#c4d4e0", gridMajor: "#9db6c8" },
  slate: { out: "#161616", band: "#595959", bandInk: "#ffffff", paper: "#e7e2d6", ink: "#141414", mark: "#141414", grid: "", gridMajor: "" },
};
const R = Math.round;

function star(cx: number, cy: number, r: number, n = 24) {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a0 = (i * 2 * Math.PI) / n, a1 = a0 + Math.PI / n, f = (v: number) => +v.toFixed(2);
    d += `M${f(cx)} ${f(cy)}L${f(cx + r * Math.cos(a0))} ${f(cy + r * Math.sin(a0))}L${f(cx + r * Math.cos(a1))} ${f(cy + r * Math.sin(a1))}Z`;
  }
  return d;
}
/** Triangle with its base on (x,y) pointing in direction (dx,dy), size t. */
function tri(x: number, y: number, dx: number, dy: number, t: number) {
  const px = -dy, py = dx;
  return `${x + px * t},${y + py * t} ${x - px * t},${y - py * t} ${x + dx * t * 1.5},${y + dy * t * 1.5}`;
}

/** Pure SVG; viewBox = output canvas pixels (sensor, or desqueezed width), so rasterising at width W gives exactly the canvas size.
 *  Line weights and type scale with the framing diagonal; orthogonal geometry is crispEdges on whole pixels. */
export function FramingChart({ spec, fonts, svgRef, fill }: { spec: Spec; fonts: { text: string; mono: string }; svgRef?: React.Ref<SVGSVGElement>; fill?: boolean }) {
  const { W, H, layers: L } = spec, on = (k: string) => L.includes(k);
  const P = PAL[spec.style] ?? PAL.blueprint, bp = spec.style === "blueprint", sl = spec.style === "slate";
  const lay = chartLayout(spec), { d, c, crop, sq, sr, inset, small, res, type } = lay;
  const u = Math.sqrt(d.w * d.h) / 3456; // 1 unit = 1px on a 4608x2592 frame
  const fs = (n: number) => R(n * u), sw = lineWidth(u, spec.lw), hair = Math.max(1, R(u * 1.5)), thin = lineWidth(u / 2, spec.lw);
  const cx = W / 2, cy = H / 2, t = fs(40), T = P.ink;
  const mono = fonts.mono, text = fonts.text;

  // chip: solid backing instead of text halos (crisp edges, no soft outline)
  const chip = (x: number, y: number, s: string, o: { anchor?: "start" | "middle" | "end"; size?: number; fill?: string; ink?: string; stroke?: string; font?: string; weight?: number } = {}) => {
    const size = o.size ?? small, f = o.font ?? mono, w = R(textW(s, size, f === mono ? MONO_EM : 0.52) + size * 0.9), h = R(size * 1.6), a = o.anchor ?? "start";
    const x0 = a === "start" ? x : a === "end" ? x - w : x - w / 2;
    return (
      <g key={s + x + y}>
        <rect x={R(x0)} y={R(y - h * 0.72)} width={w} height={h} fill={o.fill ?? P.paper} stroke={o.stroke ?? "none"} strokeWidth={hair} shapeRendering="crispEdges" />
        <text x={R(x0 + w / 2)} y={y} fontSize={size} textAnchor="middle" fill={o.ink ?? T} fontFamily={f} fontWeight={o.weight} textRendering="geometricPrecision">{s}</text>
      </g>
    );
  };
  const lab = (x: number, y: number, s: string, anchor: "start" | "middle" | "end" = "start") => sl
    ? chip(x, y, s, { anchor, fill: T, ink: "#fff" })
    : <text key={s + x + y} x={x} y={y} fontSize={small} textAnchor={anchor} fill={T} fontFamily={mono} textRendering="geometricPrecision">{s}</text>;

  // ---- line tags in the free centre strip ----
  const tagTop = lay.zone.y, tagLh = R(small * 1.6);
  const placed = placeGuideLabels(lay.tags.map((g) => Math.max(g.top, tagTop)), tagLh, 6);
  const dashed = new Set(lay.guides.map((_, i) => i).filter((i) => !placed.some((p) => p.i === i)));
  const hMark = [0.1, 0.5, 0.9];
  const stars = [[c.x + inset, c.y + inset], [c.x + c.w - inset, c.y + inset], [c.x + inset, c.y + c.h - inset], [c.x + c.w - inset, c.y + c.h - inset]] as const;
  const lx0 = c.x + inset + sr + fs(26), lx1 = c.x + c.w - inset - sr - fs(26), ty = R(c.y + inset + small * 0.35), by = R(c.y + c.h - inset + small * 0.35);

  const dimLine = (x1: number, y1: number, x2: number, y2: number, label: string) => {
    const vert = x1 === x2, a = fs(26), size = small, len = vert ? y2 - y1 : x2 - x1, gap = textW(label, size, MONO_EM) + size, mid = (vert ? y1 : x1) + len / 2;
    const seg = (s: number, e: number) => (vert ? `M${x1} ${s}V${e}` : `M${s} ${y1}H${e}`);
    const s0 = vert ? y1 : x1, e0 = vert ? y2 : x2, arrow = (p: number, dir: 1 | -1) => (vert ? `${x1 - a / 2},${p + dir * a} ${x1 + a / 2},${p + dir * a} ${x1},${p}` : `${p + dir * a},${y1 - a / 2} ${p + dir * a},${y1 + a / 2} ${p},${y1}`);
    return (
      <g key={label}>
        <path d={seg(s0, mid - gap / 2) + seg(mid + gap / 2, e0)} stroke={T} strokeWidth={hair} fill="none" shapeRendering="crispEdges" />
        <polygon points={arrow(s0, 1)} fill={T} /><polygon points={arrow(e0, -1)} fill={T} />
        <text x={vert ? x1 : mid} y={vert ? mid : y1 + size * 0.35} fontSize={size} textAnchor="middle" fill={T} fontFamily={mono} textRendering="geometricPrecision" transform={vert ? `rotate(-90 ${x1} ${mid}) translate(0 ${size * 0.35})` : undefined}>{label}</text>
      </g>
    );
  };

  let gridD = "", gridMD = "";
  if (bp) {
    const g = Math.max(8, R(Math.min(c.w, c.h) / 24));
    for (let i = 1, x = c.x + g; x < c.x + c.w; x += g, i++) { const seg = `M${x} ${c.y}v${c.h}`; if (i % 4 === 0) gridMD += seg; else gridD += seg; }
    for (let i = 1, y = c.y + g; y < c.y + c.h; y += g, i++) { const seg = `M${c.x} ${y}h${c.w}`; if (i % 4 === 0) gridMD += seg; else gridD += seg; }
  }

  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Framing chart ${spec.camera} ${spec.mode}, ${spec.arLabel}`}
      style={fill ? { display: "block", width: "100%", height: "100%" } : { display: "block", width: "100%", height: "auto" }} textRendering="geometricPrecision">
      <rect width={W} height={H} fill={P.out} shapeRendering="crispEdges" />
      <rect x={d.x} y={d.y} width={d.w} height={d.h} fill={crop ? P.band : P.paper} shapeRendering="crispEdges" />
      {crop > 0 && <rect x={c.x} y={c.y} width={c.w} height={c.h} fill={P.paper} shapeRendering="crispEdges" />}
      {bp && <g shapeRendering="crispEdges" fill="none"><path d={gridD} stroke={P.grid} strokeWidth={hair} /><path d={gridMD} stroke={P.gridMajor} strokeWidth={hair} /></g>}
      {on("t") && <path shapeRendering="crispEdges" d={`M${R(c.x + c.w / 3)} ${c.y}v${c.h}M${R(c.x + (2 * c.w) / 3)} ${c.y}v${c.h}M${c.x} ${R(c.y + c.h / 3)}h${c.w}M${c.x} ${R(c.y + (2 * c.h) / 3)}h${c.w}`} stroke={T} strokeOpacity=".35" strokeWidth={thin} />}
      {on("g") && lay.guides.map((g, i) => <rect key={g.label + i} x={g.r.x} y={g.r.y} width={g.r.w} height={g.r.h} fill="none" stroke={g.col} strokeWidth={sw} strokeDasharray={dashed.has(i) ? `${fs(30)} ${fs(14)}` : undefined} shapeRendering="crispEdges" />)}
      {on("f") && crop > 0 && (
        <g>
          <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="none" stroke={T} strokeWidth={thin} strokeDasharray={`${fs(24)} ${fs(14)}`} shapeRendering="crispEdges" />
          {(() => { const bh = c.y - d.y, size = Math.min(small, R(bh * 0.75)); return size >= small * 0.75 ? <text x={d.x + fs(30)} y={R(d.y + bh / 2 + size * 0.35)} fontSize={size} fill={P.bandInk} fontFamily={text} fontWeight={600} textRendering="geometricPrecision">Safety Crop – {crop}%</text> : null; })()}
        </g>
      )}
      {on("d") && lay.dels.map((g) => <rect key={g.id} x={g.rect.x} y={g.rect.y} width={g.rect.w} height={g.rect.h} fill="none" stroke={g.col} strokeWidth={sw} strokeDasharray={`${fs(44)} ${fs(20)}`} shapeRendering="crispEdges" />)}
      {placed.map((p) => {
        const g = lay.tags[p.i], x = R(p.side ? cx + small * 0.8 : cx - small * 0.8), y = R(p.y + small * 1.3);
        return (
          <g key={"tag" + p.i}>
            {y - small * 1.3 > g.top + 1 && <line x1={x} y1={g.top} x2={x} y2={R(y - small)} stroke={g.col} strokeWidth={thin} shapeRendering="crispEdges" />}
            {chip(x, y, g.label, { anchor: p.side ? "start" : "end", ink: g.col, stroke: g.col, weight: 600 })}
          </g>
        );
      })}
      <rect x={d.x} y={d.y} width={d.w} height={d.h} fill="none" stroke="#ffffff" strokeWidth={sw} shapeRendering="crispEdges" />
      {on("c") && <g fill="none" stroke={P.mark} strokeWidth={sw}><path shapeRendering="crispEdges" d={`M${R(cx - fs(70))} ${R(cy)}h${fs(140)}M${R(cx)} ${R(cy - fs(70))}v${fs(140)}`} /><circle cx={cx} cy={cy} r={fs(36)} /></g>}
      {on("s") && stars.map(([x, y], i) => (
        <g key={i}>
          {sl && <rect x={R(x - sr * 1.12)} y={R(y - sr * 1.12)} width={R(sr * 2.24)} height={R(sr * 2.24)} fill="none" stroke={T} strokeWidth={sw} shapeRendering="crispEdges" />}
          <circle cx={x} cy={y} r={sr} fill="#fff" />
          <path d={star(x, y, sr, sl ? 36 : 24)} fill="#111" shapeRendering="geometricPrecision" />
          <circle cx={x} cy={y} r={sr * 0.08} fill="#fff" />
          {bp && <path shapeRendering="crispEdges" d={`M${R(x - sr * 1.35)} ${R(y)}h${R(sr * 0.2)}M${R(x + sr * 1.15)} ${R(y)}h${R(sr * 0.2)}M${R(x)} ${R(y - sr * 1.35)}v${R(sr * 0.2)}M${R(x)} ${R(y + sr * 1.15)}v${R(sr * 0.2)}`} stroke={P.mark} strokeWidth={sw} />}
        </g>
      ))}
      {on("m") && (
        <g>
          {d.y > 0 && hMark.map((k) => <polygon key={"wt" + k} points={tri(R(d.x + d.w * k), 0, 0, 1, t)} fill="#fff" />)}
          {d.y > 0 && hMark.map((k) => <polygon key={"wb" + k} points={tri(R(d.x + d.w * k), H, 0, -1, t)} fill="#fff" />)}
          {d.x > 0 && hMark.map((k) => <polygon key={"wl" + k} points={tri(0, R(d.y + d.h * k), 1, 0, t)} fill="#fff" />)}
          {d.x > 0 && hMark.map((k) => <polygon key={"wr" + k} points={tri(W, R(d.y + d.h * k), -1, 0, t)} fill="#fff" />)}
          {hMark.map((k) => <polygon key={"rt" + k} points={tri(R(c.x + c.w * k), c.y, 0, 1, t)} fill={P.mark} />)}
          {hMark.map((k) => <polygon key={"rb" + k} points={tri(R(c.x + c.w * k), c.y + c.h, 0, -1, t)} fill={P.mark} />)}
          {hMark.map((k) => <polygon key={"rl" + k} points={tri(c.x, R(c.y + c.h * k), 1, 0, t)} fill={P.mark} />)}
          {hMark.map((k) => <polygon key={"rr" + k} points={tri(c.x + c.w, R(c.y + c.h * k), -1, 0, t)} fill={P.mark} />)}
        </g>
      )}
      {on("l") && (bp ? (
        <g>
          {dimLine(R(lx0), R(c.y + inset), R(lx1), R(c.y + inset), `ACTIVE ${res.active.split(" × ")[0]} px`)}
          {dimLine(R(lx0), R(c.y + c.h - inset), R(lx1), R(c.y + c.h - inset), `CANVAS ${W} × ${H}`)}
          {dimLine(R(c.x + inset), R(c.y + inset + sr + fs(30)), R(c.x + inset), R(c.y + c.h - inset - sr - fs(30)), `${d.h} px`)}
          {dimLine(R(c.x + c.w - inset), R(c.y + inset + sr + fs(30)), R(c.x + c.w - inset), R(c.y + c.h - inset - sr - fs(30)), `${spec.mm[0]} × ${spec.mm[1]} mm`)}
        </g>
      ) : (
        <g>
          {lab(lx0, ty, `Canvas ${W} × ${H}`)}
          {lab(lx1, ty, `Active ${res.active}`, "end")}
          {lab(lx0, by, `Anchor ${Math.round(d.x)}, ${Math.round(d.y)}`)}
          {lab(lx1, by, `${spec.mm[0]} × ${spec.mm[1]} mm`, "end")}
        </g>
      ))}
      {lay.blocks.map((b) => {
        const x = b.x + b.pad;
        return (
          <g key={b.id} fontFamily={mono} fill={T}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} fill={P.paper} fillOpacity={0.92} stroke={bp || sl ? T : "none"} strokeWidth={hair} shapeRendering="crispEdges" />
            {sl && b.id === "title" && <rect x={b.x} y={b.y} width={b.w} height={R(b.pad * 0.6)} fill="#f2b705" shapeRendering="crispEdges" />}
            {b.head && <>
              {sl && <rect x={b.x} y={b.y} width={b.w} height={R(b.pad + type * 1.1)} fill={T} shapeRendering="crispEdges" />}
              <text x={x} y={R(b.y + b.pad + type * 0.75)} fontSize={R(type * 0.85)} fontWeight={600} letterSpacing={type * 0.08} fill={sl ? "#fff" : P.mark}>{b.head}</text>
            </>}
            {b.chart === "bars" && <ColorBars x={x} y={b.y + b.pad} w={b.w - 2 * b.pad} rh={b.cell} font={chartSizes("bars", type, 0).font} mono={mono} ink={T} />}
            {b.chart === "24" && <Patch24 x={x} y={b.y + b.pad} cell={b.cell} mono={mono} ink={T} font={chartSizes("24", type, b.w - 2 * b.pad).font} maxW={b.w - 2 * b.pad} />}
            {b.lines.map((l, i) => {
              const tx = l.swatch ? x + R(type * 2.2) : x, y = b.y + l.y, sc = l.swatch?.color;
              const indent = !l.swatch && b.id === "legend" ? R(type * 2.2) : 0;
              return (
                <g key={i}>
                  {sc && <path d={`M${x} ${R(y - l.size * 0.35)}h${R(type * 1.6)}`} stroke={sc === "ink" ? T : sc === "#ffffff" ? "#777777" : sc} strokeWidth={Math.max(3, sw)} strokeDasharray={l.swatch!.dash ? `${R(type * 0.45)} ${R(type * 0.2)}` : undefined} shapeRendering="crispEdges" />}
                  <text x={tx + indent} y={y} fontSize={l.size} fontFamily={l.title ? text : mono} fontWeight={600} fill={l.warn ? "#a31c1c" : T} textRendering="geometricPrecision">
                    {l.key ? <><tspan fontWeight={400} fillOpacity={0.75}>{l.text.slice(0, l.key)}</tspan><tspan>{l.text.slice(l.key)}</tspan></> : l.text}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
