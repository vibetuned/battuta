/**
 * The allow-list every engraving passes before it reaches the page
 * (phase 12, slice 5).
 *
 * Verovio's SVG is put on the page as markup. Almost all of it is
 * Verovio's own drawing — but a score can carry markup of its own that
 * Verovio copies into its output as it stands (an `<svg>` in a page
 * header's `<fig>`), and whatever that markup contains then became part of
 * the editor's page. So the engraving is filtered, once, where the render
 * pool receives it: what is on the list stays, everything else goes, and
 * nothing here tries to recognise what is bad.
 *
 * The list is what Verovio 6.2 was SEEN to emit — over the committed
 * corpus, the guide's excerpts and a score with every mark the editor
 * writes, in tile and in page options — plus the plain shapes and
 * presentation attributes of the same kind. Shapes and text only: no
 * image, no link, no script, no foreign content, no animation, and no
 * attribute that is not named below (so no `on…` handler and no `style`).
 * A reference (`href`, `url(…)`) may only point inside the drawing.
 *
 * It works on a parsed document, not on the string, through the small DOM
 * interface below — the browser's parser and serializer in the editor,
 * @xmldom/xmldom in the tests. `dropped` is told what was removed, so a
 * legitimate attribute missing from the list shows up instead of silently
 * thinning the drawing.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

/** Elements of an engraving. `style` and `desc` only as children of the
 * root (where Verovio puts its own), `title` with text only. */
const ELEMENTS = new Set(["svg", "g", "defs", "symbol", "use", "path", "polygon", "polyline", "rect", "ellipse", "circle", "line", "text", "tspan", "title", "desc", "style"]);
const ROOT_ONLY = new Set(["style", "desc"]);

const ATTRIBUTES = new Set([
  // structure and identity (ids are how the editor hit-tests)
  "id", "class", "version", "viewBox", "overflow", "type", "preserveAspectRatio", "xml:space",
  // geometry
  "d", "points", "transform", "x", "y", "dx", "dy", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height",
  // paint
  "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-miterlimit", "opacity", "color", "display", "visibility",
  // text
  "font-family", "font-size", "font-style", "font-weight", "font-variant", "font-stretch", "text-anchor", "letter-spacing", "text-decoration", "dominant-baseline",
]);

/** The DOM this needs — the browser's and @xmldom/xmldom's both fit. */
export interface SvgNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly localName?: string | null;
  readonly namespaceURI?: string | null;
  readonly firstChild: SvgNode | null;
  readonly nextSibling: SvgNode | null;
  readonly attributes?: { readonly length: number; item(i: number): { readonly name: string; readonly value: string } | null } | null;
  removeChild(child: SvgNode): unknown;
  removeAttribute?(name: string): void;
}
export interface SvgDom {
  /** Parse as XML; the root element, or null when the text is not well-formed. */
  parse(svg: string): SvgNode | null;
  serialize(root: SvgNode): string;
}

const ELEMENT = 1;
const TEXT = 3;
const CDATA = 4;

/** A reference may only point inside the drawing. */
const localRef = (value: string): boolean => value.trim().startsWith("#");
/** `url(…)` in a paint or clip value: inside the drawing, or not at all. */
const onlyLocalUrls = (value: string): boolean => {
  const urls = value.match(/url\s*\(/gi)?.length ?? 0;
  const local = value.match(/url\s*\(\s*["']?#/gi)?.length ?? 0;
  return urls === local;
};

function keepAttribute(name: string, value: string): boolean {
  if (name === "xmlns") return value === SVG_NS;
  if (name === "xmlns:xlink") return value === XLINK_NS;
  if (name === "href" || name === "xlink:href") return localRef(value);
  if (name.startsWith("data-")) return /^data-[a-z0-9-]+$/.test(name);
  return ATTRIBUTES.has(name) && onlyLocalUrls(value);
}

function clean(el: SvgNode, isRoot: boolean, dropped: ((what: string) => void) | undefined): void {
  const attrs = el.attributes;
  if (attrs && el.removeAttribute) {
    const remove: string[] = [];
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs.item(i);
      if (a && !keepAttribute(a.name, a.value)) remove.push(a.name);
    }
    for (const name of remove) {
      el.removeAttribute(name);
      dropped?.(`@${name} on <${el.nodeName}>`);
    }
  }
  const name = el.localName ?? el.nodeName;
  for (let c = el.firstChild; c; ) {
    const next = c.nextSibling;
    if (c.nodeType === ELEMENT) {
      const child = c.localName ?? c.nodeName;
      const allowed = c.namespaceURI === SVG_NS && ELEMENTS.has(child) && (!ROOT_ONLY.has(child) || isRoot) && name !== "title" && name !== "desc" && name !== "style";
      if (allowed) clean(c, false, dropped);
      else {
        el.removeChild(c);
        dropped?.(`<${c.nodeName}> in <${el.nodeName}>`);
      }
    } else if (c.nodeType !== TEXT && c.nodeType !== CDATA) {
      el.removeChild(c); // comments, processing instructions
    }
    c = next;
  }
}

/**
 * The engraving with everything off the list removed — or "" when the text
 * is not a well-formed SVG document (nothing is put on the page then).
 */
export function sanitizeSvg(svg: string, dom: SvgDom, dropped?: (what: string) => void): string {
  if (svg === "") return "";
  const root = dom.parse(svg);
  if (!root || root.namespaceURI !== SVG_NS || (root.localName ?? root.nodeName) !== "svg") {
    dropped?.("the whole drawing: not an SVG document");
    return "";
  }
  clean(root, true, dropped);
  return dom.serialize(root);
}

/** The browser's parser and serializer (the render pool's). */
export const browserSvgDom = (): SvgDom => {
  const parser = new DOMParser();
  const serializer = new XMLSerializer();
  return {
    parse: (svg) => {
      const doc = parser.parseFromString(svg, "image/svg+xml");
      // A parse error comes back as a document whose root is <parsererror>:
      // the namespace check above refuses it.
      return doc.documentElement as unknown as SvgNode;
    },
    serialize: (root) => serializer.serializeToString(root as unknown as Node),
  };
};
