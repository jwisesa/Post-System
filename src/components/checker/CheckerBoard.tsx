import { colName, type Checker } from "@/lib/checker/checker";

const MARK = "#e8200c";

/** Pure SVG, viewBox = output pixels. Squares are integer rects with crisp edges. */
export function CheckerBoard({ c, fonts, svgRef }: { c: Checker; fonts: { mono: string }; svgRef?: React.Ref<SVGSVGElement> }) {
  const { W, H, sx, sy, cx, cy, cols, rows, grid, bar } = c, on = (k: string) => c.layers.includes(k);
  const kx = sx / sy; // horizontal compression of a squeezed output: circles become ellipses
  const lw = Math.max(2, Math.round(H / 720));
  let dark = "";
  for (const r of rows) for (const q of cols) if ((q.n + r.n) & 1) dark += `M${q.a} ${r.a}H${q.b}V${r.b}H${q.a}Z`;
  const full = <T extends { a: number; b: number }>(list: T[], step: number) => list.filter((x) => x.b - x.a === step); // labels count whole squares only, so the first is A1
  const labels = on("k") && sy >= 48 && cols.length * rows.length <= 3000;
  const fs = Math.floor(Math.min(sy * 0.2, (sx * 0.8) / 3.1));
  const R = Math.min(grid.w / kx, grid.h) / 2, m = Math.round(Math.min(sy, H * 0.08));
  const corners = [[grid.x, grid.y, 1, 1], [grid.x + grid.w, grid.y, -1, 1], [grid.x, grid.y + grid.h, 1, -1], [grid.x + grid.w, grid.y + grid.h, -1, -1]];
  const info = [c.project, c.ver, c.camera, c.lens, c.focal && (/^[\d.\s–-]+$/.test(c.focal) ? `${c.focal} mm` : c.focal), `${c.sensorW} × ${H}${c.squeeze !== 1 ? ` · ${c.squeeze}x ${c.desq ? "desqueezed " + W + " × " + H : "squeezed"}` : ""}`, `kotak ${sx} × ${sy} px = ${c.size}`, `cetak ${Math.round(c.board)} × ${Math.round(c.boardH)} mm`].filter(Boolean).join("  ·  ");
  const infoSize = Math.min(Math.floor(bar * 0.55), Math.floor((W * 0.98) / (info.length * 0.62)));
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Checker board ${W} × ${H}, kotak ${sx} × ${sy} px`} style={{ display: "block", width: "100%", height: "100%" }}>
      <rect width={W} height={H} fill="#808080" shapeRendering="crispEdges" />
      <rect x={grid.x} y={grid.y} width={grid.w} height={grid.h} fill={c.light} shapeRendering="crispEdges" />
      <path d={dark} fill={c.dark} shapeRendering="crispEdges" />
      {labels && fs >= 8 && <g fontFamily={fonts.mono} fontSize={fs} textAnchor="middle">
        {full(rows, sy).map((r, j) => full(cols, sx).map((q, i) => <text key={`${i}.${j}`} x={q.a + sx / 2} y={Math.round(r.a + sy * 0.82)} fill={(q.n + r.n) & 1 ? c.light : c.dark}>{colName(i)}{j + 1}</text>))}
      </g>}
      {on("o") && <g fill="none" stroke={MARK} strokeWidth={lw}>{[0.25, 0.5, 1].map((k) => <ellipse key={k} cx={cx} cy={cy} rx={(R * k - lw) * kx} ry={R * k - lw} />)}</g>}
      {on("m") && <g fill="none" stroke={MARK} strokeWidth={lw * 2}>{corners.map(([x, y, dx, dy], i) => (
        <g key={i}>
          <path d={`M${x + dx * lw} ${y + dy * (m + lw)}V${y + dy * lw}H${x + dx * (Math.round(m * kx) + lw)}`} shapeRendering="crispEdges" />
          <ellipse cx={x + dx * m * kx} cy={y + dy * m} rx={m * 0.4 * kx} ry={m * 0.4} />
        </g>
      ))}</g>}
      {on("x") && <g fill="none" stroke={MARK} strokeWidth={lw}>
        <path d={`M${cx - Math.round(sx * 1.5)} ${cy}h${Math.round(sx * 1.5) * 2}M${cx} ${cy - Math.round(sy * 1.5)}v${Math.round(sy * 1.5) * 2}`} shapeRendering="crispEdges" />
        <ellipse cx={cx} cy={cy} rx={sx * 0.5} ry={sy * 0.5} />
      </g>}
      {bar > 0 && <g>
        <rect y={H - bar} width={W} height={bar} fill="#ffffff" shapeRendering="crispEdges" />
        <rect width={W} height={bar} fill="#ffffff" shapeRendering="crispEdges" />
        <text x={W / 2} y={Math.round(H - bar / 2 + infoSize * 0.35)} fontSize={infoSize} textAnchor="middle" fill="#000" fontFamily={fonts.mono}>{info}</text>
      </g>}
    </svg>
  );
}
