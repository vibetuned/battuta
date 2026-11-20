/**
 * The engraving's allow-list, in a browser — the end-to-end check of
 * phase 12, slice 5 (apps/editor/src/render/sanitizeSvg.ts; its unit test
 * runs on @xmldom/xmldom, this on the browser's own parser and serializer,
 * which is what the editor uses).
 *
 *  1. Verovio's own drawing passes whole: for pages and tiles of the
 *     committed corpus, engraved here by the toolkit, the filtered drawing
 *     put on a page is the SAME DOM as the unfiltered one
 *  2. what is not an SVG document gives nothing
 *  3. a score whose page header carries a figure with markup of its own,
 *     opened in the editor: neither the edit view nor the page view holds
 *     anything but shapes and text, and the music is drawn. The markers are
 *     inert text — the check looks for constructs on the page, it runs
 *     nothing.
 *  4. what the filter costs, per tile and per page (printed, not judged)
 *
 * Run from the repo root:  node spikes/verify-render.mjs
 */
import { createServer } from "vite";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME ?? "bundled";

let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok || !detail ? "" : `  — ${detail}`}`);
  if (!ok) failures++;
};

// The editor's two option sets (src/render/verovioWorker.ts).
const TILE = { breaks: "none", adjustPageHeight: true, adjustPageWidth: true, header: "none", footer: "none", svgViewBox: true, scale: 40, svgAdditionalAttribute: ["layer@n"] };
const PAGE = { breaks: "auto", header: "auto", footer: "none", svgViewBox: true, scale: 40, pageHeight: 2970, pageWidth: 2100, adjustPageWidth: false, adjustPageHeight: false };
const toolkit = new VerovioToolkit(await createVerovioModule());
const engrave = (mei, options, pages = 2) => {
  toolkit.setOptions(options);
  if (!toolkit.loadData(mei)) throw new Error("verovio refused the score");
  return Array.from({ length: Math.min(pages, toolkit.getPageCount()) }, (_, i) => toolkit.renderToSVG(i + 1));
};
const fixture = (name) => readFileSync(`${ROOT}/fixtures/${name}`, "utf8").replace(/<!--[\s\S]*?-->\s*(?=<mei)/, "");
const CORPUS = ["Bach-JS_Ein_feste_Burg.mei", "synthetic-context-changes.mei", "Beethoven_Hymn_to_joy.mei", "Bach-JS_BrandenburgConcert_No2_I_BWV1047.mei", "Beethoven_StringQuartet_Op18_No1.mei"];

const CARRIES_MARKUP = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
<meiHead><fileDesc><titleStmt><title>t</title></titleStmt><pubStmt/></fileDesc></meiHead>
<music><body><mdiv><score>
<scoreDef>
 <pgHead><fig><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10">
   <rect id="logo" x="0" y="0" width="10" height="10" onclick="MARK-handler"/>
   <image href="MARK-image" onerror="MARK-handler"/>
   <script>MARK-script</script>
   <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">MARK-foreign</div></foreignObject>
   <a xlink:href="MARK-link"><text>MARK-linktext</text></a>
   <set attributeName="href" to="MARK-set"/>
 </svg></fig></pgHead>
 <staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2" meter.count="4" meter.unit="4"/></staffGrp>
</scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="n1" dur="1" pname="c" oct="4"/></layer></staff></measure></section>
</score></mdiv></body></music></mei>`;

const server = await createServer({ configFile: `${ROOT}/apps/editor/vite.config.ts`, root: `${ROOT}/apps/editor`, server: { port: 0 }, logLevel: "warn" });
await server.listen();
const browser = await chromium.launch({ ...(CHROME === "bundled" ? {} : { executablePath: CHROME }), headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on("pageerror", (e) => console.error("[pageerror]", e.message));
const removals = [];
page.on("console", (m) => m.type() === "warning" && /engraving: removed/.test(m.text()) && removals.push(m.text()));

try {
  await page.goto(server.resolvedUrls.local[0] + "?pool=2");
  await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 60000 });

  // --- 1. the browser's parser: the corpus passes whole ---
  /** In the page: filter with the editor's own module, put both on a page, compare the two DOMs. */
  const sameDom = (svgs) =>
    page.evaluate(async (list) => {
      const { sanitizeSvg, browserSvgDom } = await import("/src/render/sanitizeSvg.ts");
      const dom = browserSvgDom();
      const out = [];
      for (const raw of list) {
        const removed = [];
        const t0 = performance.now();
        const clean = sanitizeSvg(raw, dom, (w) => removed.push(w));
        const ms = performance.now() - t0;
        const a = document.createElement("div");
        const b = document.createElement("div");
        a.innerHTML = raw;
        b.innerHTML = clean;
        // The drawing itself (Verovio's XML declaration is not part of it: on
        // a page it parses as a comment), node for node — isEqualNode does
        // not mind the ORDER of attributes, which a serializer is free to
        // change (the browser's writes xmlns first).
        const [x, y] = [a.querySelector("svg"), b.querySelector("svg")];
        const same = !!x && !!y && x.isEqualNode(y);
        out.push({ same, where: same ? "" : `${x?.querySelectorAll("*").length} elements before, ${y?.querySelectorAll("*").length} after`, removed: [...new Set(removed)], ms, chars: raw.length });
      }
      return out;
    }, svgs);
  const costs = { tile: [], page: [] };
  for (const name of CORPUS) {
    const mei = fixture(name);
    for (const [kind, options] of [["tile", TILE], ["page", PAGE]]) {
      const results = await sameDom(engrave(mei, options));
      costs[kind].push(...results.map((r) => ({ ms: r.ms, chars: r.chars })));
      check(`1. ${name}, ${kind} options: the filtered drawing is the same DOM`, results.every((r) => r.same && r.removed.length === 0), results.map((r) => `${r.where} ${r.removed.join(",")}`).join(" | ").slice(0, 400));
    }
  }

  // A tile as the edit view draws it — one measure — from this page's own tiles, for the cost below.
  const tiles = await page.evaluate(async () => {
    const { sanitizeSvg, browserSvgDom } = await import("/src/render/sanitizeSvg.ts");
    const dom = browserSvgDom();
    const out = [];
    for (const svg of document.querySelectorAll(".tile svg:not(svg svg)")) {
      const text = new XMLSerializer().serializeToString(svg);
      const times = [];
      for (let i = 0; i < 20; i++) {
        const t0 = performance.now();
        sanitizeSvg(text, dom);
        times.push(performance.now() - t0);
      }
      out.push({ ms: times.sort((a, b) => a - b)[10], chars: text.length });
    }
    return out;
  });

  // --- 2. not an SVG document ---
  const nothing = await page.evaluate(async () => {
    const { sanitizeSvg, browserSvgDom } = await import("/src/render/sanitizeSvg.ts");
    const dom = browserSvgDom();
    return [`<svg>no namespace</svg>`, `<svg xmlns="http://www.w3.org/2000/svg"><g></svg>`, `<html xmlns="http://www.w3.org/1999/xhtml"/>`, `not xml at all`].map((s) => sanitizeSvg(s, dom));
  });
  check("2. no namespace, not well-formed, another root, not XML: nothing is put on the page", nothing.every((s) => s === ""), JSON.stringify(nothing).slice(0, 160));

  // --- 3. a score that carries markup of its own, in the editor ---
  await page.setInputFiles('input[type="file"]', { name: "carries.mei", mimeType: "application/xml", buffer: Buffer.from(CARRIES_MARKUP) });
  await page.waitForFunction(() => document.querySelector('.tile g[id="n1"]'), null, { timeout: 60000 });
  /** What is on the page under a selector that is not a shape or text. */
  const foreign = (selector) =>
    page.evaluate((sel) => {
      const found = [];
      for (const root of document.querySelectorAll(sel)) {
        for (const el of root.querySelectorAll("*")) {
          if (/^(script|image|img|foreignobject|a|set|animate|iframe|object|embed)$/i.test(el.localName)) found.push(`<${el.localName}>`);
          for (const a of el.attributes) if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !a.value.startsWith("#")) || a.name === "style") found.push(`@${a.name} on <${el.localName}>`);
        }
        if (/MARK-/.test(root.innerHTML)) found.push("a marker string");
      }
      return [...new Set(found)];
    }, selector);
  const inTiles = await foreign(".tile svg");
  check("3. the edit view holds shapes and text only", inTiles.length === 0, inTiles.join(", "));
  await page.getByRole("button", { name: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  const inPages = await foreign(".page svg");
  check("3. the page view holds shapes and text only", inPages.length === 0, inPages.join(", "));
  check("3. …the figure's plain shape and the music are drawn", await page.evaluate(() => !!document.querySelector('.page svg rect[id="logo"]') && !!document.querySelector(".page svg g.note")));
  check("3. …and what was removed is said in the console", removals.some((r) => /<script>|<image>/.test(r)), removals.slice(0, 3).join(" | "));

  // --- 4. the cost ---
  // A page as the page view draws it, from the runs above; a tile as the
  // edit view draws it — one measure — taken from this page's own tiles.
  const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const pages = costs.page;
  console.log(`COST  a page: median ${med(pages.map((x) => x.ms)).toFixed(2)} ms, worst ${Math.max(...pages.map((x) => x.ms)).toFixed(2)} ms over ${pages.length} pages (median ${(med(pages.map((x) => x.chars)) / 1000).toFixed(0)} kB of SVG)`);
  if (tiles.length) console.log(`COST  a tile: median ${med(tiles.map((x) => x.ms)).toFixed(3)} ms, worst ${Math.max(...tiles.map((x) => x.ms)).toFixed(3)} ms over ${tiles.length} tiles (median ${(med(tiles.map((x) => x.chars)) / 1000).toFixed(1)} kB of SVG)`);
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await server.close();
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : "\nALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
