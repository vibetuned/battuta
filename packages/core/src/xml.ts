/**
 * Core XML tree. The core never touches the DOM; it consumes any DOM-shaped
 * tree (browser DOMParser output, @xmldom/xmldom in Node) through the
 * structural DomLike* interfaces below and converts it to CoreElement.
 *
 * CoreElement is sufficient for rendering slices and analysis. It is NOT yet
 * a byte-stable round-trip representation (comments and processing
 * instructions are dropped) — save-path serialization is Phase 4 work.
 */

export interface CoreElement {
  tag: string;
  attrs: Record<string, string>;
  children: (CoreElement | string)[];
}

/* Structural stand-ins for the W3C DOM types (no DOM lib in this package). */
export interface DomLikeNode {
  nodeType: number;
  nodeValue: string | null;
}
export interface DomLikeElement extends DomLikeNode {
  localName: string | null;
  nodeName: string;
  /** The element's namespace and prefix, where the tree knows them (the
   * browser's and @xmldom/xmldom's do): a prefixed MEI file is read by them. */
  namespaceURI?: string | null;
  prefix?: string | null;
  attributes: { length: number; item(index: number): { name: string; value: string } | null };
  childNodes: { length: number; item(index: number): DomLikeNode | null };
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const CDATA_SECTION_NODE = 4;
const PI_NODE = 7;
const COMMENT_NODE = 8;

/** Pseudo-tags for non-element nodes preserved through round-trips. */
export const COMMENT_TAG = "#comment";
export const PI_TAG = "#pi";

const MEI_NS = "http://www.music-encoding.org/ns/mei";

/**
 * The music's own structure: elements that hold elements and never text,
 * and whose children the commands address by position (the event after
 * this one, the layer's last child). Whitespace in them is never text —
 * not even a single space on one line, not even under xml:space="preserve".
 */
const STRUCTURE = new Set([
  "mei", "music", "body", "mdiv", "score", "parts", "part", "section", "ending", "scoreDef", "staffGrp", "staffDef", "layerDef",
  "measure", "staff", "layer", "beam", "tuplet", "chord", "bTrem", "fTrem", "graceGrp", "note", "rest", "mRest", "mSpace", "space",
  "beatRpt", "mRpt", "verse", "clef", "keySig", "meterSig", "accid", "artic", "dot",
]);

/** XML's whitespace — space, tab, carriage return, line feed — and nothing
 * else: a no-break space, an ideographic space, a word joiner are TEXT
 * (`String.prototype.trim` strips them too, which is how a syllable that
 * was only a no-break space used to vanish). */
const onlyXmlSpace = (text: string): boolean => /^[ \t\r\n]*$/.test(text);

/**
 * Convert a DOM-shaped element tree into a CoreElement tree. Comments and
 * processing instructions are preserved as pseudo-elements (walkers switch
 * on real tag names, so they pass through untouched); namespace attributes
 * are kept so a full document serializes back valid.
 *
 * What it keeps of what it reads (phase 12, slice 6):
 *
 * WHITESPACE. A text node that is only whitespace is either the file's
 * indentation or a space between two words, and XML does not say which.
 * It is TEXT — kept — when it sits under xml:space="preserve"; when its
 * parent, or any element above it, has text of its own (mixed content:
 * `Sonata <rend>in</rend> <rend>C</rend>` — any whitespace there separates
 * words, a line break too, and all the way down: an address's lines inside
 * a name that has text are words of that name); or when it has no line
 * break (two inline elements on one line: `<forename>Johann</forename>
 * <surname>Bach</surname>`). Otherwise — whitespace with a line break,
 * between elements — it is indentation and goes, as before. And never in
 * the music's own structure (STRUCTURE). All of them used to go: "in C"
 * was saved as "inC".
 *
 * PREFIXES. Tags are plain names (`measure`), which is what every walker
 * matches. A file that writes MEI with a prefix (`<mei:mei
 * xmlns:mei="…">`) used to be read the same way — and saved as `<mei>`
 * with no namespace at all, no longer an MEI file. Its MEI elements still
 * become plain names, and the root now declares MEI as the DEFAULT
 * namespace, so they mean what they meant; an element of another
 * namespace keeps its prefix (`svg:g`), and one of no namespace says so
 * (`xmlns=""`). The file changes its spelling on the first save, not its
 * meaning.
 */
export function fromDom(el: DomLikeElement): CoreElement {
  // A prefixed MEI root: MEI becomes the default namespace of what is read.
  const makeDefault = !!el.prefix && el.namespaceURI === MEI_NS;
  const root = convert(el, false, makeDefault, false);
  if (makeDefault && root.attrs["xmlns"] === undefined) root.attrs = { xmlns: MEI_NS, ...root.attrs };
  return root;
}

function convert(el: DomLikeElement, preserve: boolean, meiIsDefault: boolean, inMixed: boolean): CoreElement {
  const attrs: Record<string, string> = {};
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes.item(i);
    if (a) attrs[a.name] = a.value;
  }
  // An element of MEI is its plain name whatever prefix it wore; one of
  // another namespace keeps its prefix, which its declaration still explains.
  const foreign = !!el.prefix && el.namespaceURI !== MEI_NS;
  const tag = foreign ? el.nodeName : (el.localName ?? el.nodeName);
  // Under a default namespace this reading added, an unprefixed element of
  // NO namespace would silently become MEI: it says what it is.
  if (meiIsDefault && !el.prefix && el.namespaceURI !== undefined && el.namespaceURI !== MEI_NS && attrs["xmlns"] === undefined) attrs["xmlns"] = el.namespaceURI ?? "";
  // xml:space is inherited through every element — a structural one passes
  // it on without keeping any whitespace of its own.
  const space = attrs["xml:space"];
  const preserving = space === "preserve" ? true : space === "default" ? false : preserve;
  const keepAll = preserving && !STRUCTURE.has(tag);

  const nodes: DomLikeNode[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const node = el.childNodes.item(i);
    if (node) nodes.push(node);
  }
  const isText = (n: DomLikeNode): boolean => n.nodeType === TEXT_NODE || n.nodeType === CDATA_SECTION_NODE;
  const hasOwnText = nodes.some((n) => isText(n) && !onlyXmlSpace(n.nodeValue ?? ""));
  const children: (CoreElement | string)[] = [];
  for (const node of nodes) {
    if (node.nodeType === ELEMENT_NODE) {
      children.push(convert(node as DomLikeElement, preserving, meiIsDefault, inMixed || hasOwnText));
    } else if (isText(node)) {
      const text = node.nodeValue ?? "";
      if (text === "") continue;
      if (!onlyXmlSpace(text)) children.push(text);
      else if (!STRUCTURE.has(tag) && (keepAll || hasOwnText || inMixed || !/[\r\n]/.test(text))) children.push(text);
    } else if (node.nodeType === COMMENT_NODE) {
      children.push({ tag: COMMENT_TAG, attrs: {}, children: [node.nodeValue ?? ""] });
    } else if (node.nodeType === PI_NODE) {
      children.push({ tag: PI_TAG, attrs: { target: (node as DomLikeElement).nodeName }, children: [node.nodeValue ?? ""] });
    }
  }
  return { tag, attrs, children };
}

/**
 * Text and attribute values as XML can carry them (phase 12, slice 6).
 *
 * Some characters XML 1.0 cannot carry at all, not even as a reference:
 * the control characters below U+0020 other than tab, line feed and
 * carriage return, U+FFFE and U+FFFF, and half a surrogate pair. Written
 * out as they were — a title pasted from a PDF can hold one — they made a
 * file that no parser would open again, the editor's included: they are
 * not written. Others survive only as references: a carriage return
 * anywhere (a parser turns a raw one into a line feed), and in an
 * attribute a line feed and a tab too (raw, they are read back as spaces).
 *
 * Most strings — ids, numbers, names — hold none of these: one test, and
 * the string itself is returned.
 */
const NEEDS_CARE = /[&<>"\u0000-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/;
const UNCARRIABLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
/** A whole pair stays; a half on its own goes. */
const dropLoneSurrogates = (s: string): string => s.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) => (m.length === 2 ? m : ""));
const carriable = (s: string): string => dropLoneSurrogates(s.replace(UNCARRIABLE, ""));
const escapeText = (s: string): string => (NEEDS_CARE.test(s) ? carriable(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;") : s);
const escapeAttr = (s: string): string =>
  NEEDS_CARE.test(s) ? carriable(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\t/g, "&#9;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;") : s;

/** Serialize a CoreElement subtree to XML (no pretty-printing). */
export function serialize(el: CoreElement): string {
  if (el.tag === COMMENT_TAG) return `<!--${el.children[0] ?? ""}-->`;
  if (el.tag === PI_TAG) return `<?${el.attrs["target"] ?? "pi"} ${el.children[0] ?? ""}?>`;
  const attrs = Object.entries(el.attrs)
    .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
    .join("");
  if (el.children.length === 0) return `<${el.tag}${attrs}/>`;
  const inner = el.children.map((c) => (typeof c === "string" ? escapeText(c) : serialize(c))).join("");
  return `<${el.tag}${attrs}>${inner}</${el.tag}>`;
}

/**
 * Serialize a full document: XML declaration, prologue nodes (xml-model
 * processing instructions, license comments), then the root element.
 */
/**
 * Human-readable serialization: elements indented two spaces per level.
 * Elements with TEXT content serialize compactly on one line (indenting
 * inside mixed content would change it); what this adds between elements
 * is whitespace with a line break, which fromDom reads as indentation and
 * drops, so pretty output reloads to the identical tree (fixpoint).
 */
export function serializePretty(el: CoreElement, depth = 0): string {
  const pad = "  ".repeat(depth);
  if (el.tag === COMMENT_TAG || el.tag === PI_TAG) return pad + serialize(el);
  const hasText = el.children.some((c) => typeof c === "string");
  if (el.children.length === 0 || hasText) return pad + serialize(el);
  const attrs = Object.entries(el.attrs)
    .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
    .join("");
  const inner = el.children.map((c) => serializePretty(c as CoreElement, depth + 1)).join("\n");
  return `${pad}<${el.tag}${attrs}>\n${inner}\n${pad}</${el.tag}>`;
}

export function serializeDocument(root: CoreElement, prologue: CoreElement[] = []): string {
  return [`<?xml version="1.0" encoding="UTF-8"?>`, ...prologue.map(serialize), serializePretty(root)].join("\n") + "\n";
}

export function deepClone(el: CoreElement): CoreElement {
  return {
    tag: el.tag,
    attrs: { ...el.attrs },
    children: el.children.map((c) => (typeof c === "string" ? c : deepClone(c))),
  };
}

/** First descendant (or self) with the given tag, depth-first. */
export function findFirst(el: CoreElement, tag: string): CoreElement | null {
  if (el.tag === tag) return el;
  for (const c of el.children) {
    if (typeof c === "string") continue;
    const hit = findFirst(c, tag);
    if (hit) return hit;
  }
  return null;
}

/** All descendants with the given tag, in document order. */
export function findAll(el: CoreElement, tag: string, out: CoreElement[] = []): CoreElement[] {
  for (const c of el.children) {
    if (typeof c === "string") continue;
    if (c.tag === tag) out.push(c);
    findAll(c, tag, out);
  }
  return out;
}

export function childElements(el: CoreElement): CoreElement[] {
  return el.children.filter((c): c is CoreElement => typeof c !== "string");
}

/** djb2 over a string — cheap, stable content hashing for cache keys. */
export function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Where an event's articulations are written: its own @artic — or, once a
 * side of the staff is written for them (flip.ts, 2026-12-02), its <artic>
 * child, which then holds both the marks and the side.
 */
export const articHome = (el: CoreElement): CoreElement => childElements(el).find((c) => c.tag === "artic") ?? el;
