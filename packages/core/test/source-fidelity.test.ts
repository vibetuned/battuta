/**
 * The loader keeps what it reads (phase 12, slice 6).
 *
 * The round-trip sweep compared a saved file with a second parse of ITSELF:
 * what the first parse dropped was dropped from both sides and never seen.
 * Three things were:
 *  - a space between two inline elements (`<rend>in</rend> <rend>C</rend>`
 *    saved as "inC"), and text that is only a no-break space;
 *  - element prefixes (`<mei:mei xmlns:mei="…">` saved as `<mei>` in no
 *    namespace at all — not an MEI file any more);
 *  - characters XML cannot carry, written out as they were (the saved file
 *    no longer parsed), and line breaks and tabs in attributes, written
 *    raw (read back as spaces).
 *
 * Here the saved file is compared with its SOURCE, each read by a parser
 * that is not the core's (`reading` below works on @xmldom/xmldom's tree,
 * and knows none of the loader's rules).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOMParser } from "@xmldom/xmldom";
import { fromDom, serializeDocument, serialize, buildScore, ensureIds, findAll, findFirst, type CoreElement, type DomLikeElement, type DomLikeNode } from "../src/index.js";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
const MEI = "http://www.music-encoding.org/ns/mei";

/** Parse the way the editor does: the prologue's nodes, then the root. */
function load(xml: string): { root: CoreElement; prologue: CoreElement[] } {
  const doc = new DOMParser().parseFromString(xml, "application/xml") as unknown as { childNodes: { length: number; item(i: number): DomLikeNode | null }; documentElement: DomLikeElement };
  const prologue: CoreElement[] = [];
  for (let i = 0; i < doc.childNodes.length; i++) {
    const node = doc.childNodes.item(i);
    if (!node) continue;
    if (node.nodeType === 7 && (node as DomLikeElement).nodeName !== "xml") prologue.push({ tag: "#pi", attrs: { target: (node as DomLikeElement).nodeName }, children: [node.nodeValue ?? ""] });
    else if (node.nodeType === 8) prologue.push({ tag: "#comment", attrs: {}, children: [node.nodeValue ?? ""] });
  }
  return { root: fromDom(doc.documentElement), prologue };
}
const save = (xml: string): string => {
  const { root, prologue } = load(xml);
  return serializeDocument(root, prologue);
};

/* --- an independent reading of a document ------------------------------ */

interface XNode {
  nodeType: number;
  nodeValue: string | null;
  namespaceURI?: string | null;
  localName?: string | null;
  nodeName: string;
  attributes?: { length: number; item(i: number): { name: string; value: string } | null };
  childNodes: { length: number; item(i: number): XNode | null };
}
interface Reading {
  /** `{namespace}local` — what the element IS, whatever prefix it wears. */
  name: string;
  /** Every attribute but the namespace declarations, in order. */
  attrs: [string, string][];
  /** For an element with text of its own: all its text, whitespace runs as one space. */
  text?: string;
  children: Reading[];
}
const kids = (n: XNode): XNode[] => Array.from({ length: n.childNodes.length }, (_, i) => n.childNodes.item(i)!).filter(Boolean);
const XML_SPACE = /[ \t\r\n]+/g;
const allText = (n: XNode): string => kids(n).map((c) => (c.nodeType === 3 || c.nodeType === 4 ? (c.nodeValue ?? "") : c.nodeType === 1 ? allText(c) : "")).join("");
function reading(el: XNode): Reading {
  const attrs: [string, string][] = [];
  for (let i = 0; i < (el.attributes?.length ?? 0); i++) {
    const a = el.attributes!.item(i)!;
    if (a.name !== "xmlns" && !a.name.startsWith("xmlns:")) attrs.push([a.name, a.value]);
  }
  const ownText = kids(el).some((c) => (c.nodeType === 3 || c.nodeType === 4) && (c.nodeValue ?? "").replace(XML_SPACE, "") !== "");
  return {
    name: `{${el.namespaceURI ?? ""}}${el.localName ?? el.nodeName}`,
    attrs,
    ...(ownText ? { text: allText(el).replace(XML_SPACE, " ").trim() } : {}),
    children: kids(el).filter((c) => c.nodeType === 1).map(reading),
  };
}
/** Comments and processing instructions, in document order, wherever they sit. */
function asides(n: XNode, out: string[] = []): string[] {
  for (const c of kids(n)) {
    if (c.nodeType === 8) out.push(`comment:${c.nodeValue}`);
    else if (c.nodeType === 7 && c.nodeName !== "xml") out.push(`pi:${c.nodeName} ${(c.nodeValue ?? "").trim()}`);
    else if (c.nodeType === 1) asides(c, out);
  }
  return out;
}
const read = (xml: string): { tree: Reading; asides: string[] } => {
  const doc = new DOMParser().parseFromString(xml, "application/xml") as unknown as XNode & { documentElement: XNode };
  return { tree: reading(doc.documentElement), asides: asides(doc) };
};

/** The first place two readings part, as a path — or null. */
function difference(a: Reading, b: Reading, path = ""): string | null {
  const here = `${path}/${a.name.replace(/^\{[^}]*\}/, "")}`;
  if (a.name !== b.name) return `${here}: is ${b.name}, was ${a.name}`;
  if (JSON.stringify(a.attrs) !== JSON.stringify(b.attrs)) return `${here}: attributes ${JSON.stringify(b.attrs)}, were ${JSON.stringify(a.attrs)}`;
  if (a.text !== b.text) return `${here}: text ${JSON.stringify(b.text)}, was ${JSON.stringify(a.text)}`;
  if (a.children.length !== b.children.length) return `${here}: ${b.children.length} child elements, were ${a.children.length}`;
  for (let i = 0; i < a.children.length; i++) {
    const d = difference(a.children[i]!, b.children[i]!, here);
    if (d) return d;
  }
  return null;
}
const expectSaved = (source: string): string => {
  const saved = save(source);
  const [was, is] = [read(source), read(saved)];
  expect(difference(was.tree, is.tree)).toBe(null);
  expect(is.asides).toEqual(was.asides);
  expect(save(saved)).toBe(saved); // and saving again changes nothing
  return saved;
};

const doc = (inner: string, rootAttrs = ""): string => `<?xml version="1.0" encoding="UTF-8"?>\n<mei xmlns="${MEI}" meiversion="5.0" ${rootAttrs}>${inner}</mei>`;

/* ----------------------------------------------------------------------- */

describe("the saved file against its source: the corpus", () => {
  const CORPUS = ["Bach-JS_Ein_feste_Burg.mei", "Borodin_StringTrio_g-minor.mei", "Beethoven_Hymn_to_joy.mei", "Bach-JS_BrandenburgConcert_No2_I_BWV1047.mei", "synthetic-context-changes.mei"];
  it.each(CORPUS)("%s: every element, attribute, text, comment and instruction is in the saved file", (name) => {
    expectSaved(readFileSync(join(fixtures, name), "utf8"));
  });
});

// The corpus held a score in four movements until 2026-12-06 (Beethoven's quartet op. 18 no. 1, taken out:
// fixtures/README.md); no file of it has more than one now, so the case is made up here.
describe("a score in several movements", () => {
  const movement = (id: string, pname: string): string =>
    `<mdiv xml:id="${id}"><score xml:id="${id}-score"><scoreDef xml:id="${id}-def"><staffGrp xml:id="${id}-grp"><staffDef xml:id="${id}-staff" n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>` +
    `<section xml:id="${id}-section"><measure n="1" xml:id="${id}-m1"><staff xml:id="${id}-s1" n="1"><layer xml:id="${id}-l1" n="1"><note xml:id="${id}-n1" pname="${pname}" oct="4" dur="1"/></layer></staff></measure></section></score></mdiv>`;
  const source = doc(`<music><body>${movement("first", "c")}${movement("second", "d")}${movement("third", "e")}</body></music>`);

  it("every movement is in the saved file", () => {
    const saved = expectSaved(source);
    expect(saved.match(/<mdiv\b/g)).toHaveLength(3);
  });

  it("…also after the score was built from it: the first movement is the score, the others are kept as they are", () => {
    const { root, prologue } = load(source);
    const score = buildScore(root);
    expect(score.mdivCount).toBe(3);
    expect(score.measures.map((m) => m.attrs["xml:id"])).toEqual(["first-m1"]);
    let minted = ensureIds(score.scoreDef);
    for (const m of score.measures) minted += ensureIds(m);
    expect(minted).toBe(0); // every element came with an id, so the text below is the source's
    const saved = serializeDocument(root, prologue);
    expect(difference(read(source).tree, read(saved).tree)).toBe(null);
    expect(saved).toContain(`<note xml:id="third-n1" pname="e" oct="4" dur="1"/>`);
  });
});

describe("whitespace that is text", () => {
  it("a space between two inline elements stays (\"Sonata in C\", not \"inC\")", () => {
    const saved = expectSaved(doc(`<meiHead><fileDesc><titleStmt><title>Sonata <rend rend="italic">in</rend> <rend>C</rend></title></titleStmt></fileDesc></meiHead>`));
    expect(saved).toContain(`<title>Sonata <rend rend="italic">in</rend> <rend>C</rend></title>`);
  });

  it("…also when the element has no other text of its own: a name's parts on one line", () => {
    const saved = save(doc(`<meiHead><persName><forename>Johann</forename> <surname>Bach</surname></persName></meiHead>`));
    expect(saved).toContain(`<forename>Johann</forename> <surname>Bach</surname>`);
  });

  it("in an element with text of its own, a line break between inline elements is still a word break", () => {
    const saved = expectSaved(doc(`<meiHead><title>Sonata\n      <rend>in</rend>\n      <rend>C</rend>\n    </title></meiHead>`));
    expect(read(saved).tree.children[0]!.children[0]!.text).toBe("Sonata in C");
  });

  it("text that is only a no-break space, an ideographic space or a word joiner is text", () => {
    for (const ch of [" ", "　", "﻿"]) {
      const { root } = load(doc(`<music><syl>${ch}</syl></music>`));
      expect(findFirst(root, "syl")!.children).toEqual([ch]);
    }
  });

  it("xml:space=\"preserve\" keeps what it says, and \"default\" below it ends that", () => {
    const { root } = load(doc(`<meiHead><annot xml:space="preserve">\n  <rend>a</rend>\n  <p xml:space="default">\n    <rend>b</rend>\n  </p></annot></meiHead>`));
    const annot = findFirst(root, "annot")!;
    expect(annot.children.filter((c) => typeof c === "string")).toEqual(["\n  ", "\n  "]);
    expect(findFirst(annot, "p")!.children.every((c) => typeof c !== "string")).toBe(true);
  });

  it("xml:space on the root reaches the header through the structure, which itself keeps none", () => {
    const { root } = load(doc(`\n  <meiHead>\n    <fileDesc/>\n  </meiHead>\n  <music>\n    <body/>\n  </music>\n`, `xml:space="preserve"`));
    expect(root.children.every((c) => typeof c !== "string")).toBe(true); // <mei> is structure
    expect(findFirst(root, "meiHead")!.children.filter((c) => typeof c === "string")).toEqual(["\n    ", "\n  "]);
    expect(findFirst(root, "music")!.children.every((c) => typeof c !== "string")).toBe(true);
  });

  it("indentation is not text: between elements, whitespace with a line break goes", () => {
    const { root } = load(doc(`\n  <meiHead>\n    <fileDesc>\n      <titleStmt/>\n    </fileDesc>\n  </meiHead>\n`));
    expect(root.children.every((c) => typeof c !== "string")).toBe(true);
    expect(findFirst(root, "fileDesc")!.children.every((c) => typeof c !== "string")).toBe(true);
  });

  it("in the music's own structure no whitespace is ever text — the commands count on children being events", () => {
    const { root } = load(doc(`<music><body><mdiv><score><section><measure n="1"> <staff n="1"> <layer n="1"> <note xml:id="a" pname="c" oct="4" dur="2"/> <note xml:id="b" pname="d" oct="4" dur="2"/> </layer> </staff> </measure></section></score></mdiv></body></music>`, `xml:space="preserve"`));
    for (const tag of ["measure", "staff", "layer"]) expect(findFirst(root, tag)!.children.every((c) => typeof c !== "string"), tag).toBe(true);
    expect(findFirst(root, "layer")!.children).toHaveLength(2);
  });
});

describe("prefixes", () => {
  const PREFIXED = `<?xml version="1.0" encoding="UTF-8"?>
<mei:mei xmlns:mei="${MEI}" xmlns:svg="http://www.w3.org/2000/svg" meiversion="5.0">
  <mei:music><mei:body><mei:mdiv><mei:score>
    <mei:scoreDef><mei:staffGrp><mei:staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></mei:staffGrp></mei:scoreDef>
    <mei:section><mei:measure n="1"><mei:staff n="1"><mei:layer n="1"><mei:note xml:id="n1" pname="c" oct="4" dur="1"/></mei:layer></mei:staff>
      <svg:g id="x"><svg:path d="M0 0"/></svg:g><plain/></mei:measure></mei:section>
  </mei:score></mei:mdiv></mei:body></mei:music>
</mei:mei>`;

  it("a prefixed MEI file is still MEI when saved: every element keeps its namespace", () => {
    const saved = expectSaved(PREFIXED);
    expect(read(saved).tree.name).toBe(`{${MEI}}mei`);
  });

  it("…it is read as the editor reads any score (plain tag names), and MEI becomes the default namespace", () => {
    const { root } = load(PREFIXED);
    expect(root.tag).toBe("mei");
    expect(root.attrs["xmlns"]).toBe(MEI);
    const score = buildScore(root);
    expect(score.measures).toHaveLength(1);
    expect(findAll(score.measures[0]!, "note")).toHaveLength(1);
  });

  it("an element of another namespace keeps its prefix; one of none is marked as none", () => {
    const { root } = load(PREFIXED);
    const g = findFirst(root, "svg:g")!;
    expect(g.children.map((c) => (c as CoreElement).tag)).toEqual(["svg:path"]);
    expect(findFirst(root, "plain")!.attrs["xmlns"]).toBe("");
  });

  it("an unprefixed MEI file is left exactly as it was", () => {
    const { root } = load(doc(`<music/>`));
    expect(Object.keys(root.attrs)).toEqual(["xmlns", "meiversion"]);
  });
});

describe("characters", () => {
  const parses = (xml: string): boolean => {
    let ok = true;
    new DOMParser({ onError: (level: string) => { if (level !== "warning") ok = false; } }).parseFromString(xml, "application/xml");
    return ok;
  };
  const el = (tag: string, attrs: Record<string, string>, ...children: (CoreElement | string)[]): CoreElement => ({ tag, attrs, children });

  it("what XML cannot carry is not written: the saved file parses", () => {
    // As a title pasted from a PDF can hold them: control characters, a lone surrogate, U+FFFE.
    const root = el("mei", { xmlns: MEI, label: "a\u0001b\u000Bc" }, el("title", {}, "So\u0001na\u0008ta\u001F \uD800in￾ C \u{1D11E}"));
    const saved = serializeDocument(root);
    expect(parses(saved)).toBe(true);
    const back = load(saved).root;
    expect(back.attrs["label"]).toBe("abc");
    expect(findFirst(back, "title")!.children).toEqual(["Sonata in C \u{1D11E}"]); // the clef, outside the BMP, is kept
  });

  it("a line break, a tab and a carriage return in an attribute come back as they were", () => {
    const value = "line1\nline2\ttab\rend";
    const saved = serializeDocument(el("mei", { xmlns: MEI }, el("annot", { label: value }, "x")));
    expect(load(saved).root.children[0]).toMatchObject({ attrs: { label: value } });
    expect(save(saved)).toBe(saved);
  });

  it("a carriage return in text comes back as one", () => {
    const saved = serializeDocument(el("mei", { xmlns: MEI }, el("annot", {}, "a\rb\r\nc")));
    expect(findFirst(load(saved).root, "annot")!.children).toEqual(["a\rb\r\nc"]);
    expect(save(saved)).toBe(saved);
  });

  it("the usual text passes untouched, and fast (no character of interest: the string itself)", () => {
    expect(serialize(el("note", { "xml:id": "d1e1766", pname: "b", oct: "4", dur: "4" }))).toBe(`<note xml:id="d1e1766" pname="b" oct="4" dur="4"/>`);
    expect(serialize(el("syl", {}, `a < b & "c" > d`))).toBe(`<syl>a &lt; b &amp; "c" &gt; d</syl>`);
    expect(serialize(el("syl", { label: `"q" & <` }))).toBe(`<syl label="&quot;q&quot; &amp; &lt;"/>`);
  });
});

describe("ids", () => {
  it("a comment and a processing instruction are not elements: they get no id, and a reload needs none", () => {
    const { root } = load(doc(`<music><body><mdiv><score><section><measure n="1" xml:id="m"><!-- c --><?page 2?><staff n="1" xml:id="s"><layer n="1" xml:id="l"><note xml:id="n" pname="c" oct="4" dur="1"/></layer></staff></measure></section></score></mdiv></body></music>`));
    const measure = findFirst(root, "measure")!;
    expect(ensureIds(measure)).toBe(0);
    expect(measure.children.filter((c) => typeof c !== "string" && c.tag.startsWith("#")).every((c) => Object.keys((c as CoreElement).attrs).every((k) => k !== "xml:id"))).toBe(true);
  });
});
