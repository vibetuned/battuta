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

// The editor's two option sets, in short (src/render/verovioOptions.ts has them whole).
const TILE = { breaks: "none", adjustPageHeight: true, adjustPageWidth: true, header: "none", footer: "none", svgViewBox: true, scale: 40, svgAdditionalAttribute: ["layer@n", "rest@type"] };
const PAGE = { breaks: "auto", header: "auto", footer: "none", svgViewBox: true, scale: 40, pageHeight: 2970, pageWidth: 2100, adjustPageWidth: false, adjustPageHeight: false };
const toolkit = new VerovioToolkit(await createVerovioModule());
const engrave = (mei, options, pages = 2) => {
  toolkit.setOptions(options);
  if (!toolkit.loadData(mei)) throw new Error("verovio refused the score");
  return Array.from({ length: Math.min(pages, toolkit.getPageCount()) }, (_, i) => toolkit.renderToSVG(i + 1));
};
const fixture = (name) => readFileSync(`${ROOT}/fixtures/${name}`, "utf8").replace(/<!--[\s\S]*?-->\s*(?=<mei)/, "");
const CORPUS = ["Bach-JS_Ein_feste_Burg.mei", "synthetic-context-changes.mei", "Beethoven_Hymn_to_joy.mei", "Bach-JS_BrandenburgConcert_No2_I_BWV1047.mei", "Borodin_StringTrio_g-minor.mei"];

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

// What phase 14 (the Album) taught the editor to write — notation it did not
// produce before, so SVG the allow-list was never shown: an opening pickup
// (measure 0, metcon="false") and a short close, a double and a final barline,
// a ¢ set in mid-score beside its 2/2, a triplet on a last beat with
// a quarter and an eighth in it, a hidden rest as the document has it (a space)
// and as a tile shows it (a rest of type "space"), a fingering below the staff and a finger change, a
// fermata under the bass, a breath mark and a caesura, a double dot, a slashed grace note, a grace
// chord, a group of two graces before a chord, and accidentals written to keep
// a pitch (a ♮ under a sharp key, a flat on a held chord's neighbour).
const ALBUM = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
<meiHead><fileDesc><titleStmt><title>what the album phase writes</title></titleStmt><pubStmt/></fileDesc></meiHead>
<music><body><mdiv><score>
<scoreDef meter.count="2" meter.unit="4" keysig="1s"><staffGrp symbol="brace" bar.thru="true"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
<measure n="0" xml:id="al-m0" metcon="false"><staff n="1"><layer n="1"><note xml:id="al-up" pname="d" oct="5" dur="8"/></layer></staff><staff n="2"><layer n="1"><rest xml:id="al-r0" dur="8"/></layer></staff></measure>
<measure n="1" xml:id="al-m1" right="dbl"><staff n="1"><layer n="1"><note xml:id="al-dd" pname="g" oct="4" dur="4" dots="2"/><note xml:id="al-s" pname="f" oct="4" dur="16" accid="n"/></layer><layer n="2"><note xml:id="al-v2" pname="b" oct="3" dur="8"/><space xml:id="al-sp" dur="16"/><rest xml:id="al-gh" dur="16" type="space"/><tuplet xml:id="al-t" num="3" numbase="2"><note xml:id="al-t1" pname="c" oct="4" dur="4"/><note xml:id="al-t2" pname="d" oct="4" dur="8"/></tuplet></layer></staff><staff n="2"><layer n="1"><note xml:id="al-g1" pname="a" oct="3" dur="8" grace="unacc" stem.mod="1slash"/><note xml:id="al-b1" pname="g" oct="3" dur="4"/><clef xml:id="al-cl" shape="G" line="2"/><note xml:id="al-g2" pname="c" oct="4" dur="16" grace="unacc" stem.mod="1slash"/><note xml:id="al-g3" pname="b" oct="3" dur="16" grace="unacc" stem.mod="1slash" accid="f"/><chord xml:id="al-ch" dur="4"><note pname="g" oct="2"/><note pname="d" oct="3"/></chord></layer></staff><slur xml:id="al-sl" staff="2" startid="#al-g1" endid="#al-b1"/><fing xml:id="al-f1" staff="2" startid="#al-b1" place="below">5</fing><fing xml:id="al-f2" staff="1" startid="#al-dd" place="above">4-5</fing><fermata xml:id="al-fe" staff="2" startid="#al-ch" place="below" form="inv"/><breath xml:id="al-br" staff="1" startid="#al-dd"/><caesura xml:id="al-ca" staff="1" startid="#al-s"/><dir xml:id="al-dir" staff="1" startid="#al-dd" place="below">dolce</dir><tempo xml:id="al-tp" staff="1" startid="#al-dd" place="above">Lento</tempo><dynam xml:id="al-dy1" staff="1" startid="#al-dd">fp</dynam><dynam xml:id="al-dy2" staff="2" startid="#al-b1">sfp</dynam><dynam xml:id="al-dy3" staff="1" startid="#al-s">pp</dynam><dynam xml:id="al-dy4" staff="2" startid="#al-ch">fz</dynam></measure>
<scoreDef xml:id="al-cut" meter.count="2" meter.unit="2" meter.sym="cut"/>
<measure n="2" xml:id="al-m2" metcon="false" right="end"><staff n="1"><layer n="1"><chord xml:id="al-gc" dur="8" grace="acc"><note pname="a" oct="4"/><note pname="c" oct="5" accid="s"/></chord><note xml:id="al-l1" pname="b" oct="4" dur="4" dots="1"/></layer></staff><staff n="2"><layer n="1"><rest xml:id="al-r2" dur="4" dots="1"/></layer></staff></measure>
<measure n="3" xml:id="al-m3"><staff n="1"><layer n="1"><note xml:id="al-x0" pname="g" oct="5" dur="1"/></layer></staff><staff n="2"><layer n="1"><beam xml:id="al-xb"><note xml:id="al-x1" pname="g" oct="4" dur="8" staff="1"/><note xml:id="al-x2" pname="f" oct="4" dur="8" staff="1"/><note xml:id="al-x3" pname="d" oct="4" dur="8"/><note xml:id="al-x4" pname="b" oct="3" dur="8"/></beam><rest xml:id="al-xr" dur="2"/></layer></staff></measure>
<measure n="4" xml:id="al-m4"><staff n="1"><layer n="1"><chord xml:id="al-hc" dur="2"><note xml:id="al-h1" pname="e" oct="4"/><note xml:id="al-h2" pname="c" oct="5"><accid xml:id="al-ha" accid="s" enclose="paren"/></note></chord><note xml:id="al-h3" pname="g" oct="4" dur="2"/></layer><layer n="2"><rest xml:id="al-hr" dur="2"/><note xml:id="al-h4" pname="e" oct="4" dur="2"/></layer></staff><staff n="2"><layer n="1"><chord xml:id="al-hl" dur="2"><note xml:id="al-h5" pname="c" oct="3"/><note xml:id="al-h6" pname="g" oct="3"/></chord><note xml:id="al-h7" pname="c" oct="3" dur="2"/></layer></staff><arpeg xml:id="al-arp" staff="1 2" startid="#al-hc" plist="#al-hc #al-hl"/><tie xml:id="al-vt" staff="1" startid="#al-h1" endid="#al-h4"/><gliss xml:id="al-gl" staff="1 2" startid="#al-h6" endid="#al-h3" lform="dotted"/><dynam xml:id="al-pd" staff="2" startid="#al-hl" enclose="paren">f</dynam><arpeg xml:id="al-brk" staff="1" order="nonarp" startid="#al-h1" plist="#al-h1 #al-h2"/><fermata xml:id="al-bf" staff="1" tstamp="5" place="above"/><turn xml:id="al-dt" staff="1" startid="#al-h3" delayed="true" accidupper="s"/><hairpin xml:id="al-eh" staff="2" form="cres" lform="dashed" startid="#al-hl" endid="#al-h7" place="below"/><pedal xml:id="al-pd" staff="2" startid="#al-hl" dir="down"/><pedal xml:id="al-pb" staff="2" startid="#al-h7" dir="bounce"/><slur xml:id="al-os" staff="1" startid="#al-h3" tstamp2="0m+3"/><tie xml:id="al-ot" staff="1" tstamp="0" endid="#al-h1"/><hairpin xml:id="al-s1" staff="1" form="cres" startid="#al-h3" tstamp2="0m+2.5" place="above"/><hairpin xml:id="al-s2" staff="1" form="dim" tstamp="2.5" tstamp2="0m+3" place="above"/><tempo xml:id="al-mm" staff="1" place="above" tstamp="1" midi.bpm="132"><rend fontfam="smufl">\uECA3</rend> = 66</tempo><fing xml:id="al-fr" staff="1" startid="#al-h3" place="above">131</fing><dir xml:id="al-dx" staff="2" place="below" startid="#al-hl" endid="#al-a4" extender="true">cresc.</dir></measure>
<measure n="5" xml:id="al-m5"><staff n="1"><layer n="1"><note xml:id="al-a1" pname="g" oct="4" dur="1"/><note xml:id="al-a2" pname="a" oct="4" dur="16" grace="unacc"/><note xml:id="al-a3" pname="b" oct="4" dur="16" grace="unacc"/></layer></staff><staff n="2"><layer n="1"><note xml:id="al-a4" pname="c" oct="3" dur="1"/></layer></staff><pedal xml:id="al-pl" staff="2" startid="#al-a1" dir="down"/><tempo xml:id="al-tc" staff="1" place="above" startid="#al-a1" midi.bpm="120" mm="80" mm.unit="4" mm.dots="1">Lebhaft. <rend fontfam="smufl" type="metronome">\uECA5\uECB7</rend> = 80</tempo></measure>
</section></score></mdiv></body></music></mei>`;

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

  // …and what phase 14 writes: the same, plus that Verovio drew it at all — the pickup as a measure of
  // its own, the triplet, the graces — and that the timemap starts the first full measure an eighth in.
  for (const [kind, options] of [["tile", TILE], ["page", PAGE]]) {
    const drawn = engrave(ALBUM, options);
    const results = await sameDom(drawn);
    check(`1. what the Album phase writes, ${kind} options: the filtered drawing is the same DOM`, results.every((r) => r.same && r.removed.length === 0), results.map((r) => `${r.where} ${r.removed.join(",")}`).join(" | ").slice(0, 400));
    const svg = drawn.join("");
    const has = (re) => (svg.match(re) ?? []).length;
    // (a grace note is drawn as a note like any other, smaller: the SVG has no class to count them by)
    check(`1. …and Verovio drew it (${kind}): six measures, one tuplet, augmentation dots, a meter sign in mid-score`, has(/class="measure"/g) === 6 && has(/class="tuplet"/g) === 1 && has(/class="dots"/g) >= 1 && has(/class="meterSig"/g) >= 2 && has(/class="space"/g) === 1 && (kind !== "tile" || has(/data-type="space"/g) === 1) && has(/class="fing"/g) === 3 && has(/class="fermata"/g) === 2 && has(/class="breath"/g) === 1 && has(/class="caesura"/g) === 1, `measures ${has(/class="measure"/g)} tuplets ${has(/class="tuplet"/g)} dots ${has(/class="dots"/g)} fing ${has(/class="fing"/g)} fermata ${has(/class="fermata"/g)} breath ${has(/class="breath"/g)} caesura ${has(/class="caesura"/g)}`);
    // the dynamics the grid writes that no key wrote before (fp, sfp, pp, fz): drawn, each one
    check(`1. …and the grid's dynamics are drawn (${kind}: ${has(/class="dynam"/g)})`, has(/class="dynam"/g) >= 4);
    // the Held list (slice 12): a line from note to note, parentheses round an accidental and a dynamic, a tie
    // between two voices, one arpeggio through both staves — each drawn
    check(`1. …and the Held list's four are drawn (${kind}: gliss ${has(/class="gliss"/g)}, arpeg ${has(/class="arpeg"/g)}, tie ${has(/class="tie"/g)}, parentheses ${has(/E26A/g)})`, has(/class="gliss"/g) === 1 && has(/class="arpeg"/g) >= 1 && has(/class="tie"/g) >= 1 && has(/E26A/g) >= 2);
    // …and four more of them: the bracket beside two notes of a chord (an <arpeg order="nonarp">: rects, not the
    // wavy line), a fermata past the last beat, a delayed turn with an accidental above it
    check(`1. …and a bracket, a fermata over the barline and a delayed turn with its accidental are drawn (${kind}: arpeg ${has(/class="arpeg"/g)}, turn ${has(/class="turn"/g)})`, has(/class="arpeg"/g) === 2 && /id="al-brk"[\s\S]*?<rect/.test(svg) && /id="al-bf"/.test(svg) && has(/class="turn"/g) === 1 && /id="al-dt"[\s\S]*?E262/.test(svg));
    // an editorial hairpin (the user, 2026-11-27: lform="dashed" — Verovio draws no parentheses round a hairpin): dashed
    check(`1. …and an editorial hairpin is drawn dashed (${kind})`, /id="al-eh"[^>]*>\s*<polyline[^>]*stroke-dasharray="[^"]+"/.test(svg), (/id="al-eh"[\s\S]{0,200}/.exec(svg) ?? ["not drawn"])[0]);
    // spans on ONE note (alone.ts, 2026-11-27): a Ped. with no release and a change in one sign, a slur that leaves a
    // note for the barline and a tie that arrives at one from it, a swell — two hairpins — under one note
    const drew = (id, re) => new RegExp(`id="${id}"[^>]*>\\s*${re}`).test(svg);
    check(`1. …and the marks on one note are drawn (${kind}): Ped. alone, the change ✱Ped. in one sign, an open slur, an open tie, a swell`,
      drew("al-pd", "<use[^>]*E650") && /id="al-pb"[^>]*>\s*<use[^>]*E655[^>]*>\s*<use[^>]*E650/.test(svg) && drew("al-os", "<path") && drew("al-ot", "<path") && drew("al-s1", "<polyline") && drew("al-s2", "<polyline"),
      ["al-pd", "al-pb", "al-os", "al-ot", "al-s1", "al-s2"].map((id) => `${id}:${new RegExp(`id="${id}"`).test(svg) ? "in" : "MISSING"}`).join(" "));
    // the last rows of the campaign's table (2026-11-27): a tempo with the music font's half note, a fingering that is
    // a row, a direction with its dashed line, two small notes after the measure's last note, and a pedal sign on a
    // right-hand note drawn under the left hand's staff
    {
      const rows = {
        "a metronome half note": /id="al-mm"[\s\S]{0,600}font-family="[^"]+"[^>]*>\uECA3<[\s\S]{0,300}= 66/.test(svg),
        "a finger row": /id="al-fr"[\s\S]{0,600}>131</.test(svg),
        "a dashed line after words": /id="al-dx"[\s\S]{0,600}cresc\.[\s\S]{0,600}<rect/.test(svg),
        "after-notes": /id="al-a2"/.test(svg) && /id="al-a3"/.test(svg),
        "a pedal under the lower staff": /id="al-pl"[^>]*>\s*<use[^>]*E650/.test(svg),
      };
      check(`1. …and the last rows are drawn (${kind}): ${Object.keys(rows).join(", ")}`, Object.values(rows).every(Boolean), Object.entries(rows).filter(([, ok]) => !ok).map(([k]) => `NOT ${k}`).join("; "));
    }
    // a tempo that changes inside the piece (2026-12-02): its words and, on the same line, the mark — the note from the music font
    check(`1. …and a tempo change is drawn with its words and its mark (${kind})`, /id="al-tc"[\s\S]{0,900}Lebhaft\.[\s\S]{0,900}font-family="[^"]+"[^>]*>\uECA5\uECB7<[\s\S]{0,400}= 80/.test(svg), (/id="al-tc"[\s\S]{0,500}/.exec(svg) ?? ["not drawn"])[0].replace(/\s+/g, " ").slice(0, 300));
    // cross-staff (slice 9): two eighths of the lower voice drawn on the upper staff, beamed with two at home
    check(`1. …and a beam across the staves is drawn (${kind})`, /id="al-xb"/.test(svg) && /id="al-x1"/.test(svg) && has(/class="beam"/g) >= 1);
    // words as core writes them (words.ts; the lane itself waits for its API message): a direction below, a tempo word above
    check(`1. …and a direction and a tempo word are drawn (${kind}: ${has(/class="dir"/g)} + ${has(/class="tempo"/g)})`, has(/class="dir"/g) === 2 && has(/class="tempo"/g) === 3 && /dolce/.test(svg) && /Lento/.test(svg));
    // a clef inside a measure (slice 6): the two the system opens with, and the one before the bass's second beat
    check(`1. …and the clef written inside a measure is drawn (${kind}: ${has(/class="clef"/g)} clefs)`, has(/class="clef"/g) >= 3 && /class="layer"[\s\S]*class="clef"/.test(svg));
  }
  {
    toolkit.setOptions(PAGE);
    toolkit.loadData(ALBUM);
    const timemap = toolkit.renderToTimemap({ includeMeasures: true });
    const starts = Object.fromEntries(timemap.filter((e) => e.measureOn).map((e) => [e.measureOn, e.qstamp]));
    // …and the tempo change in its last measure is what plays there: the timemap's tempo goes to 120 quarters at that measure
    const tempi = timemap.filter((e) => e.tempo !== undefined).map((e) => e.tempo);
    check(`1. …and the tempo written inside the piece plays: the timemap changes tempo there (${JSON.stringify(tempi)})`, tempi.length >= 2 && tempi[tempi.length - 1] === 120);
    check(`1. …and its timemap counts the pickup as an eighth: the first full measure starts half a quarter in (${JSON.stringify(starts)})`, starts["al-m0"] === 0 && starts["al-m1"] === 0.5 && starts["al-m2"] === 2.5);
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
