import { chartFonts } from "./fonts";

/** Collect the page's @font-face rules (latin only) for the chart families as base64, so an SVG-as-image can render them. */
async function fontCss(): Promise<string> {
  const fams = [chartFonts.text, chartFonts.mono].map((f) => f.split(",")[0].replace(/['"]/g, "").trim());
  let css = "";
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList; try { rules = sheet.cssRules; } catch { continue; }
    for (const r of Array.from(rules)) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const fam = r.style.getPropertyValue("font-family").replace(/['"]/g, "").trim();
      if (!fams.includes(fam)) continue;
      const range = r.style.getPropertyValue("unicode-range");
      if (range && !/U\+0(-|,|$)/i.test(range.replace(/\s/g, ""))) continue; // latin subset starts at U+0 (browsers print "U+0-FF")
      const url = /url\(["']?([^"')]+)["']?\)/.exec(r.style.getPropertyValue("src"))?.[1]; if (!url) continue;
      const buf = new Uint8Array(await (await fetch(new URL(url, sheet.href ?? location.href))).arrayBuffer());
      let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      css += `@font-face{font-family:'${fam}';font-weight:${r.style.getPropertyValue("font-weight") || 400};src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2');}`;
    }
  }
  return css;
}
export async function svgString(svg: SVGSVGElement) {
  const c = svg.cloneNode(true) as SVGSVGElement;
  const st = document.createElementNS("http://www.w3.org/2000/svg", "style"); st.textContent = await fontCss(); c.prepend(st);
  c.setAttribute("width", svg.viewBox.baseVal.width + ""); c.setAttribute("height", svg.viewBox.baseVal.height + ""); c.removeAttribute("style");
  return new XMLSerializer().serializeToString(c);
}
function save(href: string, name: string) { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); }

/** Rasterises the chart SVG 1:1 at exactly W x H and downloads it. */
export async function downloadPng(svg: SVGSVGElement, W: number, H: number, name: string) {
  const url = URL.createObjectURL(new Blob([await svgString(svg)], { type: "image/svg+xml" }));
  await document.fonts.ready; const img = new Image(); img.src = url; await img.decode();
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const cx = cv.getContext("2d")!; cx.imageSmoothingEnabled = false; cx.drawImage(img, 0, 0, W, H); // 1:1, no resampling
  URL.revokeObjectURL(url);
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
  if (!blob) throw new Error("kanvas terlalu besar");
  const u = URL.createObjectURL(blob); save(u, `${name}.png`); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
