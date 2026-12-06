/**
 * The engraving's allow-list (phase 12, slice 5; src/render/sanitizeSvg.ts).
 *
 * Two promises, each against the REAL toolkit:
 *  1. Verovio's own drawing passes whole — over the committed corpus and a
 *     score with every mark the editor writes, the filter removes nothing.
 *     (A legitimate attribute missing from the list would thin the
 *     drawing without a word; here it fails by name.)
 *  2. Markup a score carries of its own does not reach the page: a header
 *     figure's `<svg>` is copied into the output by Verovio as it stands,
 *     and of what it holds only shapes and text survive. The markers below
 *     are inert text — the test looks for the constructs, it runs nothing.
 *
 * Parsed with @xmldom/xmldom here; `spikes/verify-render.mjs` holds the
 * same two promises in a browser, with the browser's own parser.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";
import { sanitizeSvg, type SvgDom, type SvgNode } from "../src/render/sanitizeSvg";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

const dom: SvgDom = {
  parse: (svg) => {
    try {
      return new DOMParser({ onError: () => undefined }).parseFromString(svg, "image/svg+xml").documentElement as unknown as SvgNode;
    } catch {
      return null;
    }
  },
  serialize: (root) => new XMLSerializer().serializeToString(root as never),
};

// The editor's two option sets, in short (src/render/verovioOptions.ts has them whole).
const TILE = { breaks: "none", adjustPageHeight: true, adjustPageWidth: true, header: "none", footer: "none", svgViewBox: true, scale: 40, svgAdditionalAttribute: ["layer@n"] };
const PAGE = { breaks: "auto", header: "auto", footer: "none", svgViewBox: true, scale: 40, pageHeight: 2970, pageWidth: 2100, adjustPageWidth: false, adjustPageHeight: false };

let toolkit: VerovioToolkit;
beforeAll(async () => {
  toolkit = new VerovioToolkit(await createVerovioModule());
}, 60000);

const render = (mei: string, options: Record<string, unknown>, pages = 2): string[] => {
  toolkit.setOptions(options);
  if (!toolkit.loadData(mei)) throw new Error("verovio refused the score");
  return Array.from({ length: Math.min(pages, toolkit.getPageCount()) }, (_, i) => toolkit.renderToSVG(i + 1));
};

/** Every mark the editor writes (the keymap's groups), in one small score. */
const EVERYTHING = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
<meiHead><fileDesc><titleStmt><title>Everything the editor writes</title><composer>Nobody</composer></titleStmt><pubStmt/></fileDesc></meiHead>
<music><body><mdiv><score>
<scoreDef midi.bpm="96" meter.count="4" meter.unit="4" keysig="2s">
  <staffGrp symbol="brace" bar.thru="true"><label>Piano</label><labelAbbr>Pno.</labelAbbr>
    <staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp>
</scoreDef>
<section>
<measure n="1" xml:id="m1" left="rptstart">
  <staff n="1"><layer n="1">
    <chord xml:id="c1" dur="4" artic="stacc"><note pname="c" oct="5" accid="s"/><note pname="e" oct="5"/></chord>
    <note xml:id="n1" pname="g" oct="4" dur="4" dots="1" artic="acc ten" color="red"/><note xml:id="n2" pname="a" oct="4" dur="8" accid="f"/>
    <note xml:id="n3" pname="b" oct="4" dur="4" grace="acc"/><note xml:id="n4" pname="c" oct="5" dur="4" tie="i" artic="marc"><verse n="1"><syl wordpos="i" con="d">glo</syl></verse></note>
  </layer><layer n="2"><rest dur="2"/><note xml:id="v2" pname="e" oct="4" dur="2" artic="stacciss"/></layer></staff>
  <staff n="2"><layer n="1"><beam><note xml:id="b1" pname="c" oct="3" dur="8"/><note xml:id="b2" pname="d" oct="3" dur="8"/></beam>
    <tuplet num="3" numbase="2"><note xml:id="t1" pname="e" oct="3" dur="8"/><note xml:id="t2" pname="f" oct="3" dur="8"/><note xml:id="t3" pname="g" oct="3" dur="8"/></tuplet>
    <bTrem unitdur="16"><note xml:id="tr1" pname="a" oct="3" dur="4"/></bTrem><rest dur="4"/></layer></staff>
  <tempo staff="1" tstamp="1" place="above">Allegro</tempo>
  <dynam staff="1" startid="#n1">mf</dynam><dynam staff="1" startid="#n2">sfz</dynam>
  <hairpin staff="1" form="cres" startid="#n1" endid="#n4"/>
  <slur staff="1" startid="#n1" endid="#n2"/>
  <fing staff="1" startid="#n1" place="above">2</fing><fing staff="1" startid="#n1" place="above">3-1</fing>
  <fermata staff="1" startid="#n4"/><trill staff="1" startid="#n2"/><mordent staff="2" startid="#b1"/><turn staff="2" startid="#b2"/>
  <arpeg staff="1" startid="#c1"/><pedal staff="2" startid="#b1" dir="down"/><pedal staff="2" startid="#t3" dir="up"/>
  <harm staff="1" startid="#n1" place="above" type="chord">Cmaj7</harm><harm staff="2" startid="#b1" place="below" type="rna">vii°7/vi</harm>
  <dir staff="1" tstamp="3" place="below">dolce <rend fontstyle="italic" fontweight="bold">e cantabile</rend></dir>
  <repeatMark staff="1" startid="#n4" func="coda"/><octave staff="1" startid="#n1" endid="#n2" dis="8" dis.place="above"/>
</measure>
<ending n="1"><measure n="2" xml:id="m2" right="rptend">
  <staff n="1"><layer n="1"><note xml:id="n5" pname="c" oct="5" dur="4" tie="t"/><beatRpt/><rest dur="2"/><clef shape="C" line="3"/></layer></staff>
  <staff n="2"><layer n="1"><mRpt/></layer></staff>
  <repeatMark staff="1" startid="#n5" func="segno"/><repeatMark staff="1" tstamp="4" func="fine"/>
</measure></ending>
<scoreDef keysig="3f" meter.count="6" meter.unit="8"/>
<measure n="3" xml:id="m3" right="end">
  <staff n="1"><layer n="1"><mRest/></layer></staff>
  <staff n="2"><layer n="1"><multiRest num="4"/></layer></staff>
</measure>
</section></score></mdiv></body></music></mei>`;

describe("Verovio's own drawing passes whole", () => {
  const scores: [string, () => string][] = [
    ["the chorale", () => readFileSync(join(fixtures, "Bach-JS_Ein_feste_Burg.mei"), "utf8")],
    // Verovio refuses a comment before the root element (the session moves it inside): dropped here.
    ["the context fixture", () => readFileSync(join(fixtures, "synthetic-context-changes.mei"), "utf8").replace(/<!--[\s\S]*?-->\s*(?=<mei)/, "")],
    ["the Hymn to Joy", () => readFileSync(join(fixtures, "Beethoven_Hymn_to_joy.mei"), "utf8")],
    ["the Brandenburg", () => readFileSync(join(fixtures, "Bach-JS_BrandenburgConcert_No2_I_BWV1047.mei"), "utf8")],
    ["every mark the editor writes", () => EVERYTHING],
  ];
  it.each(scores)("%s: nothing is removed, in tile and in page options", (_name, mei) => {
    const xml = mei();
    for (const options of [TILE, PAGE]) {
      for (const svg of render(xml, options)) {
        const removed: string[] = [];
        const out = sanitizeSvg(svg, dom, (what) => removed.push(what));
        expect([...new Set(removed)]).toEqual([]);
        expect(out.length).toBeGreaterThan(svg.length * 0.9); // and it is still the drawing
        expect(out).toContain("<svg");
      }
    }
  }, 120000);
});

/** A score whose page header carries a figure with markup of its own. The
 * MARK-… strings are inert text: what the test looks for afterwards. */
const CARRIES_MARKUP = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
<meiHead><fileDesc><titleStmt><title>t</title></titleStmt><pubStmt/></fileDesc></meiHead>
<music><body><mdiv><score>
<scoreDef>
 <pgHead><fig><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10">
   <rect id="logo" x="0" y="0" width="10" height="10" fill="url(#g)" onclick="MARK-handler"/>
   <image href="MARK-image" onerror="MARK-handler"/>
   <script>MARK-script</script>
   <style>MARK-style</style>
   <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">MARK-foreign</div></foreignObject>
   <a xlink:href="MARK-link"><text>MARK-linktext</text></a>
   <use xlink:href="MARK-elsewhere#x"/>
   <set attributeName="href" to="MARK-set"/>
   <path d="M0 0" style="MARK-inline-style" fill="url(MARK-paint)"/>
 </svg></fig></pgHead>
 <staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2" meter.count="4" meter.unit="4"/></staffGrp>
</scoreDef>
<section><measure n="1"><staff n="1"><layer n="1"><note xml:id="n1" dur="1" pname="c" oct="4"/></layer></staff></measure></section>
</score></mdiv></body></music></mei>`;

describe("markup a score carries of its own does not reach the page", () => {
  it("the toolkit does copy a header figure's markup into the page (what the filter is for)", () => {
    const [page] = render(CARRIES_MARKUP, PAGE);
    expect(page).toContain("MARK-handler");
  });

  it("after the filter: shapes and text only", () => {
    const [page] = render(CARRIES_MARKUP, PAGE);
    const removed: string[] = [];
    const out = sanitizeSvg(page!, dom, (what) => removed.push(what));
    for (const mark of ["MARK-handler", "MARK-image", "MARK-script", "MARK-style", "MARK-foreign", "MARK-link", "MARK-elsewhere", "MARK-set", "MARK-inline-style", "MARK-paint"]) expect(out, mark).not.toContain(mark);
    expect(out).not.toMatch(/<(script|image|foreignObject|a|set|animate|iframe)\b/);
    expect(out).not.toMatch(/\son[a-z]+\s*=/);
    expect(out).toMatch(/<rect id="logo"[^>]*fill="url\(#g\)"/); // the figure's plain shape is still drawn, its paint pointing inside the drawing
    expect(out).toContain('id="n1"'); // and so is the music
    expect(removed.length).toBeGreaterThan(5);
  });
});

describe("the rules, on hand-written drawings", () => {
  const svg = (inner: string, rootAttrs = ""): string => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${rootAttrs}>${inner}</svg>`;
  const run = (text: string): string => sanitizeSvg(text, dom);

  it("a reference stays only when it points inside the drawing", () => {
    expect(run(svg(`<use xlink:href="#E0A4"/>`))).toContain(`xlink:href="#E0A4"`);
    expect(run(svg(`<use xlink:href="other.svg#x"/>`))).not.toContain("other.svg");
    expect(run(svg(`<rect fill="url(#grad)"/>`))).toContain("url(#grad)");
    expect(run(svg(`<rect fill="url(elsewhere)"/>`))).not.toContain("elsewhere");
  });

  it("style and desc only where Verovio puts its own: under the root", () => {
    expect(run(svg(`<style>g{}</style><desc>d</desc>`))).toMatch(/<style>g\{\}<\/style><desc>d<\/desc>/);
    expect(run(svg(`<g><style>g{}</style><desc>d</desc></g>`))).not.toMatch(/style|desc/);
    expect(run(svg(`<svg><style>g{}</style></svg>`))).not.toContain("style"); // a nested drawing is not the root
  });

  it("title, desc and style hold text only", () => {
    expect(run(svg(`<g><title>a<g id="in"/>b</title></g>`))).toMatch(/<title>ab<\/title>/);
  });

  it("an element of another namespace goes, with what it holds", () => {
    expect(run(svg(`<g xmlns="http://www.w3.org/1999/xhtml"><path xmlns="http://www.w3.org/2000/svg" id="p"/></g><path id="kept"/>`))).not.toContain('id="p"');
    expect(run(svg(`<g xmlns="http://www.w3.org/1999/xhtml"/><path id="kept"/>`))).toContain('id="kept"');
  });

  it("data- attributes stay (layer numbers drive the voice colours); comments go", () => {
    expect(run(svg(`<g class="layer" data-n="2"><!-- c --></g>`))).toMatch(/data-n="2"/);
    expect(run(svg(`<g><!-- c --></g>`))).not.toContain("<!--");
  });

  it("what is not an SVG document gives nothing", () => {
    expect(run(`<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>`)).toBe("");
    expect(run(`<g xmlns="http://www.w3.org/2000/svg"/>`)).toBe(""); // SVG, but not a drawing's root
    expect(run("")).toBe("");
    // (`<svg>` with no namespace is refused too — in a browser; xmldom gives it the SVG namespace itself. verify-render.mjs has that case.)
  });
});
