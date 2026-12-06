/**
 * The render worker's option sets and the switch between them — apart from
 * the worker (which needs `self`) so that test/render-options.test.ts can
 * drive this very code with a real toolkit. Only the worker imports it, and
 * every option the worker sets is set here.
 *
 * One toolkit draws tiles, pages and timemaps in turn, and Verovio's
 * setOptions MERGES: an option a call does not name keeps the value an
 * earlier call gave it. THE RULE: an option that ANY call gives a value of
 * its own — a phone's page width, the timemap's expansion, a footnote's
 * footer, whatever the caller of a tile overrides — is named in BOTH sets,
 * so that what a call draws depends on that call alone and never on what
 * the worker drew before it. Where a set has no value of its own to give,
 * it names the one a new toolkit has (NEUTRAL below; the test holds them to
 * the toolkit).
 *
 * (The one override a tile ever had was its row's staff spacing. Since
 * 2026-12-06 rows write that in the tile's text — staffGeometry.ts — and
 * nothing overrides a tile's options; the way in is still there, and the
 * test still holds it to the rule.)
 *
 * What only the tile set names and no call changes (the near-proportional
 * spacing, the extra attributes) reaches the pages too, the same from the
 * worker's first call on. That is as it has always been, and is left so.
 */

/**
 * What a call may change and the sets have no wish about: Verovio's own
 * defaults (6.2.0). Until 2026-12-06 neither set named the staff spacing,
 * and a row's forced spacing stayed in the toolkit: the page view took the
 * gap between its staves from the last tiles drawn (and so, by the same
 * call, did the SVG pages export), and a row of the edit view could grow
 * after an edit in it — the edited tile's "intrinsic" gap was measured
 * with the last forced one still in force.
 */
export const NEUTRAL = {
  spacingStaff: 12,
  expand: "",
};

export const TILE_OPTIONS = {
  ...NEUTRAL,
  breaks: "none",
  adjustPageWidth: true,
  adjustPageHeight: true,
  header: "none",
  footer: "none",
  // Tiles butt against each other horizontally: no side margins; generous
  // top margin absorbs tall elements (fermatas, ottavas) so staves align.
  pageMarginLeft: 0,
  pageMarginRight: 0,
  pageMarginTop: 100,
  pageMarginBottom: 20,
  // Nothing a tile is drawn by, with no breaks and the width adjusted — named
  // because a phone's page view narrows it (the rule above): Verovio's default.
  pageWidth: 2100,
  svgViewBox: true,
  scale: 40,
  // Near-proportional duration spacing: equal durations get equal widths
  // across tiles, so joined measures read like one continuous system.
  spacingLinear: 0.03,
  spacingNonLinear: 1.0,
  // data-n on layer groups drives the per-voice colors in the editor CSS;
  // data-type on a rest marks the one a tile shows in a SPACE's place (a
  // hidden rest: core's tile.ts), which the CSS draws faint.
  svgAdditionalAttribute: ["layer@n", "rest@type"],
};
export const PAGE_OPTIONS = {
  ...NEUTRAL,
  breaks: "auto",
  // "auto" prints the meiHead title/composer as the page header (the
  // serialization must carry meiHead — serializeForPageView does).
  header: "auto",
  footer: "none",
  svgViewBox: true,
  scale: 40,
  pageHeight: 2970,
  pageWidth: 2100,
  // The rule above, where it was first learnt: with the tiles' adjustPage*
  // true and zero side margins left in the toolkit, the page viewBox
  // cropped to the content bbox, which excludes staff-group braces and
  // brackets (they overhang the system's left edge → clipped).
  adjustPageWidth: false,
  adjustPageHeight: false,
  pageMarginLeft: 100,
  pageMarginRight: 100,
  pageMarginTop: 100,
  pageMarginBottom: 100,
};

/** The one toolkit call this module makes. */
export interface OptionsTarget {
  setOptions(options: Record<string, unknown>): void;
}

/**
 * The option state of one toolkit. Applies the tile set at once (the worker
 * starts on tiles); each method then readies the toolkit for one kind of
 * call, to be made before that call's loadData.
 */
export function renderModes(toolkit: OptionsTarget) {
  // "timemap" marks option state dirty (per-document expand), forcing the
  // next ensureMode call to re-apply its option set.
  let mode: "tile" | "page" | "timemap" = "tile";
  let tileExtra = "{}"; // JSON of the current per-document tile option overrides
  let pageExtra = "{}"; // JSON of the page view's overrides (a phone's narrower page)

  const ensureMode = (m: "tile" | "page", extraJson: string) => {
    if (mode !== m || extraJson !== (m === "tile" ? tileExtra : pageExtra)) {
      toolkit.setOptions({ ...(m === "tile" ? TILE_OPTIONS : PAGE_OPTIONS), ...JSON.parse(extraJson) });
      mode = m;
      if (m === "tile") tileExtra = extraJson;
      else pageExtra = extraJson;
    }
  };

  toolkit.setOptions(TILE_OPTIONS);
  return {
    /** One tile; `extraJson` is the caller's overrides (none is passed today: the header's note). */
    tile(extraJson = "{}") {
      ensureMode("tile", extraJson);
    },
    /** The pages of `xml`; `extraJson` is the page view's overrides (a phone's narrower page). */
    page(xml: string, extraJson = "{}") {
      ensureMode("page", extraJson);
      // A footer only where the score brings one — a footnote (core's SetScoreTextCommand, 2026-12-02): with
      // "auto" and no <pgFoot>, Verovio prints a footer of its own on every page.
      toolkit.setOptions({ footer: xml.includes("<pgFoot") ? "auto" : "none" });
    },
    /** The timemap of a playback text; `expand` is the id of its <expansion>, if it has one. */
    timemap(expand?: string | null) {
      toolkit.setOptions({ ...PAGE_OPTIONS, expand: expand ?? "" });
      mode = "timemap"; // option state is per-document now: force re-apply
    },
  };
}
export type RenderModes = ReturnType<typeof renderModes>;
