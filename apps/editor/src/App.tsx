import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { synthesizeTile, synthesizeRowHeader, contextHash, caretLeft, caretRight, caretVertical, eventRange, normalizeBlock, fragmentToText, type CaretPosition, type TileHeader, type BlockSelection, type ClipboardFragment, parseTempoMark, tempoMarkText, quarterBpm, type FlipKind } from "@battuta/core";
import { RenderPool, type TileResult } from "./render/renderPool";
import { parseStaffGeometry, rowTargets as rowTargetsOf, showsWritten, spacingKey, spacingsFor, staffDefCount, writeSpacings } from "./render/staffGeometry";
import { keyMatches, type Keymap, type Layout } from "./keymap";
import { host, useStore, Slot, Panels, SIDE_PANEL_WIDTH, SAFE_TOP, SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, useNarrowScreen, shellPlatform, LaneInput, laneFace, TileOverlays, EndTileOverlays, TileBands, rowBandHeights, confirmDialog, tauriInvoke, onTablet, blockOfEvents, rule, gate, modal, isMod, writtenBy, type ActionStep, type KeyEvent, type Outcome, type OverlayStore, testHooks } from "./host";
import { ShortcutEditor } from "./ShortcutEditor";
// The about box and its notices load when it opens (phase 10, M4).
const About = lazy(() => import("./About").then((m) => ({ default: m.About })));
import { loadSettings, saveSettings, detectLayout } from "./settings";
import { DocumentSession } from "./session";
import { loadRare, onRare, rareReady } from "./rare";
// Musical Unicode (𝅝 𝅗𝅥 𝅘𝅥𝅯 𝄆 𝄇 𝄐 𝄪 …) has NO macOS system font — the UI
// glyphs rendered as tofu there. Bundled Noto Music (35KB, OFL) fills
// exactly those blocks via @font-face unicode-range below.
import notoMusicUrl from "./assets/fonts/NotoMusic-Regular.woff2?url";
import type { DocumentInfo, LaneSpec } from "@battuta/api";
import { saveStoredSession, loadStoredSession, clearStoredSession, restoreCheck, type StoredSession, type StoredDoc } from "./sessionStore";

/** savedMarks sentinel for restored-dirty docs: never equals an editMark,
 * so the tab shows its star until the user actually saves. */
const RESTORED_DIRTY: unknown = { restoredDirty: true };

/** Auto-opened on dev startup (the dev server serves fixtures/ at the root). */
const DEV_FIXTURE = "synthetic-context-changes.mei";

/** Clipboard shared across all open documents (module scope = app scope). */
let sharedClipboard: ClipboardFragment | null = null;

interface OpenDoc {
  id: number;
  name: string;
  session: DocumentSession;
  /** Disk path when opened/saved natively (Tauri shell). */
  path?: string;
}

/** Tauri v2 global invoke (withGlobalTauri), or null in the browser. */
/** Tab name from a native path: both separators (Windows), any case. */
/** The tab's name: the file's base name without its extension. */
const docNameFromPath = (path: string): string => path.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") || "score";
/** A path as a notice shows it: an Android document tree's (`content://…`, phase 10) by its file name — the address means nothing to a reader. */
const shownPath = (path: string): string => (path.startsWith("content://") ? path.slice(path.lastIndexOf("/") + 1) : path);
/** The tablets' document picker, save sheet and folder saves (phase 10, M1) — loaded on first use. */
const tabletFiles = () => import("./tabletFiles");

/** Folder of a native path (either separator); remembered for dialogs. */
const rememberDir = (path: string): void => {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  if (cut > 0) saveSettings({ lastDir: path.slice(0, cut) });
};

// confirmDialog and tauriInvoke are host services (./host/shell): plugins
// reach the same dialogs through ctx.confirm.

interface TileState {
  /** Content key (context + measure + header variant), spacing-agnostic. */
  baseKey: string;
  /** Key of the variant currently displayed (baseKey, or baseKey with its written spacings: staffGeometry.ts, spacingKey). */
  displayKey: string;
  svg: string;
  ms: number;
  cached: boolean;
  /** viewBox dimensions, for uniform-scale display. */
  w: number;
  h: number;
  /** Top staff line offset from the viewBox top (baseline alignment). */
  staffTop: number;
  /** The gaps between one staff and the next in this render, in MEI units (the unwritten render's are the tile's needs). */
  gaps: number[];
}

const parseViewBox = (svg: string): { w: number; h: number } => {
  const m = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : { w: 180, h: 240 };
};

const measureTile = (svg: string, baseKey: string, displayKey: string, r: TileResult): TileState => {
  const { w, h } = parseViewBox(svg);
  const geo = parseStaffGeometry(svg, h);
  return { baseKey, displayKey, svg, ms: r.renderMs, cached: r.cached, w, h, staffTop: geo.staffTop, gaps: geo.gaps };
};

/**
 * Display zoom: Verovio's units-per-staff are constant across documents, so
 * a fixed zoom gives every score the SAME staff size — a big ensemble is
 * simply taller, like a real score. Never derived from tile height (that
 * would shrink orchestral staves to fit). User-adjustable in the header.
 */
/** Blank score for the tabs' "+" button: one treble staff, 4/4, four
 * empty measures — everything else is a context/structural edit away. */
const blankScore = (): string => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
  <meiHead><fileDesc><titleStmt><title>Untitled</title></titleStmt><pubStmt/></fileDesc></meiHead>
  <music><body><mdiv><score>
    <scoreDef meter.count="4" meter.unit="4" keysig="0">
      <staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp>
    </scoreDef>
    <section>
${Array.from({ length: 4 }, (_, i) => `      <measure n="${i + 1}"><staff n="1"><layer n="1"><mRest/></layer></staff></measure>`).join("\n")}
    </section>
  </score></mdiv></body></music></mei>
`;


/** Clefs offered by the status-bar context select. */
/** The dynamics grid (alt+p), two rows: loudness from pp to fff — the pen's range — and the attacks: what the
 * cycle keys write (sf sfz rinf rfz), what the pen reads (fz), and what the Album's print asked for (fp, sfp). */
const DYNAMICS = ["pp", "p", "mp", "mf", "f", "ff", "fff", "fp", "sfp", "sf", "sfz", "fz", "rf", "rinf", "rfz"];
const DYNAMICS_PER_ROW = 8;
/** A button of a chord picker: large enough for a finger (the pickers are answered by touch on a tablet). */
const PICK_BTN: React.CSSProperties = { minWidth: 40, minHeight: 34, padding: "2px 8px", border: "none", borderRadius: 4, background: "#34495e", color: "#fff", font: "inherit", cursor: "pointer" };
/** A tempo mark's note value in words, for the notice (the box takes it as MEI names it: 2, 4., 8). */
const TEMPO_UNIT_NAME: Record<string, string> = { "1": "whole note", "2": "half note", "4": "quarter note", "8": "eighth note", "16": "sixteenth note" };
/**
 * The grid's last row (the user, 2026-11-27): a hairpin under the ONE note the grid is open on — a crescendo, a
 * decrescendo, a swell. `p` on a run writes a hairpin between two notes; under one note there is no second.
 */
const HAIRPINS_ALONE: Record<string, "cres" | "dim" | "swell"> = { "<": "cres", ">": "dim", "<>": "swell" };
/**
 * And two more cells in that row (2026-12-02; Concone, 44 places): the hairpin that STARTS on the grid's note
 * starts at the note's middle (½→), the one that ENDS on it ends at its middle (→½). The same cell puts the end back.
 */
const HAIRPIN_MIDS: Record<string, "from" | "to"> = { "½→": "from", "→½": "to" };
const GRID = [...DYNAMICS, ...Object.keys(HAIRPINS_ALONE), ...Object.keys(HAIRPIN_MIDS)];
/** Where each row of the grid starts in GRID — the loudnesses, the attacks, the hairpins — each on a line of its own
 * (2026-12-02: `rf` made the attacks eight, one more than the loudnesses, and a flat grid would have run them together). */
const GRID_ROWS = [0, 7, DYNAMICS.length];
const gridRow = (at: number): number => GRID_ROWS.reduce((row, start, i) => (start <= at ? i : row), 0);
const gridRowEnd = (row: number): number => (GRID_ROWS[row + 1] ?? GRID.length) - 1;

const CLEFS: Record<string, { shape: string; line: number; dis?: number; disPlace?: "above" | "below" }> = {
  G2: { shape: "G", line: 2 },
  F4: { shape: "F", line: 4 },
  C3: { shape: "C", line: 3 },
  C4: { shape: "C", line: 4 },
  G2v: { shape: "G", line: 2, dis: 8, disPlace: "below" },
};
const CLEF_LABELS: Record<string, string> = { G2: "\u{1D11E} treble", F4: "\u{1D122} bass", C3: "\u{1D121} alto", C4: "\u{1D121} tenor", G2v: "\u{1D11E} octave down" };

/** Status-bar entry indicator: "1/8 ♪ (4)" = duration, glyph, digit key. */
const DUR_GLYPHS: Record<string, string> = { breve: "\u{1D15C}", "1": "\u{1D15D}", "2": "\u{1D15E}", "4": "\u2669", "8": "\u266A", "16": "\u{1D161}", "32": "\u{1D162}", "64": "\u{1D163}", "128": "\u{1D164}" };
const DUR_KEYS: Record<string, string> = { "1": "7", "2": "6", "4": "5", "8": "4", "16": "3", "32": "2", "64": "1" };

/** App-menu entry (the dropdown under the battuta name). */
const MENU_ITEM: React.CSSProperties = { textAlign: "left", background: "none", border: "none", padding: "7px 10px", fontSize: 13, cursor: "pointer", borderRadius: 4, fontFamily: "inherit", color: "#223", whiteSpace: "nowrap" };
const durIndicator = (dur: string, dots: number): string => {
  const dot = ".".repeat(dots); // one or two
  const key = DUR_KEYS[dur];
  return `${dur === "breve" ? "2/1" : `1/${dur}`}${dot} ${DUR_GLYPHS[dur] ?? dur}${dot}${key ? ` (${key})` : ""}`;
};

export const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5] as const;
export const DEFAULT_ZOOM = 1;

/**
 * Virtualized, edit-aware tile grid. Visibility (IntersectionObserver) and
 * content sync are separate: any visible tile whose cache key no longer
 * matches the document re-renders; clean tiles are cache hits. After each
 * sync batch settles, onSettled fires (drives the edit-latency HUD).
 */
/**
 * The ossia of one staff of a measure, drawn small at the top of the tile of the measure it is an alternative for
 * (the user, 2026-11-27: "draw like in little in the top of the measure is replacing and replaced when clicked").
 * It is not part of the tile: the tile is the main text, which is all Verovio is ever given of the measure; this is
 * a second, small render of that one staff with the alternative in its place. A click swaps the two.
 */
function OssiaThumb({ session, version, pool, zoom, measureIndex, staffN, slot, onSwap }: { session: DocumentSession; version: number; pool: RenderPool; zoom: number; measureIndex: number; staffN: number; slot: number; onSwap: (measureIndex: number, staffN: number) => void }) {
  // its drawing is made by a command of the part of core that loads after startup (rare.ts): wait for it
  const [ready, setReady] = useState(rareReady());
  useEffect(() => {
    void loadRare();
    const stop = onRare(() => setReady(true));
    if (rareReady()) setReady(true); // it arrived between the first render and this effect
    return stop;
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` is what changes when the document does
  const tile = useMemo(() => (ready ? session.ossiaTile(measureIndex, staffN) : null), [session, version, measureIndex, staffN, ready]);
  const [shot, setShot] = useState<{ key: string; svg: string; w: number; h: number } | null>(null);
  const key = tile?.key;
  useEffect(() => {
    if (!tile) return;
    let alive = true;
    void pool.render(tile.key, tile.xml).then((r) => {
      if (!alive || r.error) return;
      const { w, h } = parseViewBox(r.svg);
      setShot({ key: tile.key, svg: r.svg, w, h });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key is the tile
  }, [key, pool]);
  if (!tile || !shot || shot.key !== tile.key) return null;
  const scale = 0.5 * zoom;
  return (
    <div
      className="ossia"
      data-ossia={`${measureIndex}/${staffN}`}
      title={`ossia (staff ${staffN}) — click to swap it with the measure's text`}
      onClick={(e) => {
        e.stopPropagation();
        onSwap(measureIndex, staffN);
      }}
      style={{ left: 4 + slot * (shot.w * scale + 6), width: shot.w * scale, height: shot.h * scale }}
      dangerouslySetInnerHTML={{ __html: shot.svg }}
    />
  );
}

function TileGrid({ session, version, pool, zoom, overlays, onRendered, onSettled, onLayout, onOssia }: { session: DocumentSession; version: number; pool: RenderPool; zoom: number; overlays: OverlayStore; onRendered: (r: TileResult) => void; onSettled: () => void; onLayout: () => void; onOssia: (measureIndex: number, staffN: number) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [tiles, setTiles] = useState<ReadonlyMap<number, TileState>>(new Map());
  const [headers, setHeaders] = useState<ReadonlyMap<string, TileState>>(new Map());
  const [visible, setVisible] = useState<ReadonlySet<number>>(new Set());
  const [containerW, setContainerW] = useState(1400);
  /** Bumped whenever a measurement lands (drives the row pass). */
  const [measureTick, setMeasureTick] = useState(0);
  /** Intrinsic inter-staff needs per content key — measured on renders of
   * the tile AS IT IS only (one with spacings written reflects what was
   * written, not the need). */
  const intrinsicGaps = useRef(new Map<string, readonly number[]>());
  /** The gaps of a tile drawn with spacings written, per written key: the
   * row pass sees what writing gave before it shows it (staffGeometry.ts,
   * showsWritten). [] for a drawing that failed. */
  const writtenGaps = useRef(new Map<string, readonly number[]>());
  const writtenAsked = useRef(new Set<string>());
  /** Real ink extent above the top staff line per content key, of the tile
   * as it is. Rows pin to it. (A written spacing adds nothing above the
   * first staff; the spacingStaff option, which rows used until 2026-12-06,
   * did, and the offset in `aligned` cropped it.) */
  const intrinsicTop = useRef(new Map<string, number>());
  const sliceCache = useRef(new Map<number, { key: string; xml: string }>());
  const requestedBase = useRef(new Map<number, string>());
  /** The drawing wanted on show per measure: the tile's key, or its written key. */
  const requestedShown = useRef(new Map<number, string>());
  const requestedHeaders = useRef(new Set<string>());
  /** The gaps a header's staves have between them, per header key (counted in its text, once). */
  const headerGapCounts = useRef(new Map<string, number>());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setContainerW(w);
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  const measureCount = session.score.measures.length;
  const rendered = useMemo(() => [...tiles.values()], [tiles]);

  // Any commit that can move tiles (fresh renders, the row pass,
  // header cells, zoom, container resize) must re-project overlays like the
  // caret — the parent recomputes them from the DOM after this fires.
  // The overlays point's bands (1.2.0): specs that reserve room above the
  // tiles. Re-added specs (a plugin's data changed) re-measure the rows.
  const allOverlays = useStore(overlays.specs);
  const bandSpecs = useMemo(() => allOverlays.filter((s) => s.band), [allOverlays]);
  // The end tile (1.3.12): a plugin's `end` overlay packs after the last measure, as wide as a typical tile.
  const endSpecs = useMemo(() => allOverlays.filter((s) => s.end), [allOverlays]);
  useEffect(() => {
    onLayout();
  }, [tiles, headers, measureTick, zoom, containerW, onLayout, bandSpecs]);
  const estimateW = useMemo(() => {
    const ws = rendered.map((t) => t.w).sort((a, b) => a - b);
    return ws[Math.floor(ws.length / 2)] ?? 150;
  }, [rendered]);
  const headerSlices = useMemo(() => Array.from({ length: measureCount }, (_, i) => synthesizeRowHeader(session.score, session.contexts, i)), [session, measureCount, version]);

  // --- Row layout: greedy fill by real (or estimated) tile widths, each row
  // prefixed by a system-start header cell (clef + keysig for that context).
  const hasEnd = endSpecs.length > 0 && measureCount > 0;
  const rows = useMemo(() => {
    const out: { headerKey: string; indices: number[] }[] = [];
    const headerW = 110 * zoom;
    // The end tile's row keeps the last measure's header.
    const keyOf = (i: number): string => headerSlices[Math.min(i, measureCount - 1)]!.key;
    let cur: number[] = [];
    let acc = 0;
    for (let i = 0; i < measureCount + (hasEnd ? 1 : 0); i++) {
      const wpx = (i < measureCount ? (tiles.get(i)?.w ?? estimateW) : estimateW) * zoom;
      if (cur.length && acc + wpx > containerW - headerW) {
        out.push({ headerKey: keyOf(cur[0]!), indices: cur });
        cur = [i];
        acc = wpx;
      } else {
        cur.push(i);
        acc += wpx;
      }
    }
    if (cur.length) out.push({ headerKey: keyOf(cur[0]!), indices: cur });
    return out;
  }, [measureCount, hasEnd, tiles, estimateW, zoom, containerW, headerSlices]);
  const rowsSig = rows.map((r) => r.indices[0]).join(",");

  /** What each gap of a row comes to: the largest need among its measured tiles, gap by gap (staffGeometry.ts, rowTargets). */
  const rowTargets = (row: { indices: number[] }): number[] => {
    const measured: (readonly number[])[] = [];
    for (const i of row.indices) {
      const base = sliceCache.current.get(i)?.key;
      const g = base !== undefined ? intrinsicGaps.current.get(base) : undefined;
      if (g !== undefined) measured.push(g);
    }
    // The row's staves are its header's. A row that starts with the end tile (1.3.12, its index is measureCount) keeps the last measure's header.
    const hs = headerSlices[Math.min(row.indices[0]!, measureCount - 1)]!;
    let gapCount = headerGapCounts.current.get(hs.key);
    if (gapCount === undefined) headerGapCounts.current.set(hs.key, (gapCount = staffDefCount(hs.xml) - 1));
    return rowTargetsOf(measured, gapCount);
  };

  // Observe placeholders for lazy rendering. Re-runs when the measure count
  // or row structure changes (row reflow recreates the tile elements), so
  // late tiles — inserted measures, reflowed rows — always get observed.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const io = new IntersectionObserver(
      (entries) => {
        const add: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          io.unobserve(entry.target);
          add.push(Number((entry.target as HTMLElement).dataset["index"]));
        }
        if (add.length) setVisible((prev) => new Set([...prev, ...add]));
      },
      { rootMargin: "600px" },
    );
    for (const el of container.querySelectorAll("[data-index]")) io.observe(el);
    return () => io.disconnect();
  }, [session, measureCount, rowsSig]);

  // --- Pass 1: measurement. Render visible tiles AS THEY ARE to learn their
  // intrinsic inter-staff need; display immediately when content is new
  // (fresh content beats spacing consistency; pass 2 replaces it shortly).
  // No cancellation: in-flight renders are superseded by key checks only.
  useEffect(() => {
    // Header policy: the row-start header cells own clef/keysig/brackets, so
    // tiles draw only CHANGES (clef/keysig/meter where they differ from the
    // previous measure) plus the meter at the very start of the piece.
    const headerFor = (index: number): TileHeader => {
      if (index === 0) return { clef: false, keysig: false, meter: true, symbols: false };
      const prev = session.contexts[index - 1]!;
      const cur = session.contexts[index]!;
      let clef = false;
      let keysig = false;
      let meter = false;
      for (const [n, staff] of cur) {
        const before = prev.get(n);
        if (!before) return { clef: true, keysig: true, meter: true, symbols: false }; // staff appeared: reorient
        if (before.clef.shape !== staff.clef.shape || before.clef.line !== staff.clef.line || before.clef.dis !== staff.clef.dis || before.clef.disPlace !== staff.clef.disPlace) clef = true;
        if (before.keysig !== staff.keysig) keysig = true;
        if (before.meter.count !== staff.meter.count || before.meter.unit !== staff.meter.unit || before.meter.sym !== staff.meter.sym) meter = true;
      }
      return { clef, keysig, meter, symbols: false };
    };
    const jobs: Promise<unknown>[] = [];
    for (const index of visible) {
      if (index >= session.score.measures.length) continue; // stale after -m
      const slice = synthesizeTile(session.score, session.contexts, index, 1, headerFor(index));
      sliceCache.current.set(index, { key: slice.key, xml: slice.xml });
      if (requestedBase.current.get(index) === slice.key) continue;
      requestedBase.current.set(index, slice.key);
      jobs.push(
        pool.render(slice.key, slice.xml).then((r) => {
          if (!alive.current) return;
          if (requestedBase.current.get(index) !== slice.key) return; // superseded by an edit
          const state = measureTile(r.svg, slice.key, slice.key, r);
          intrinsicGaps.current.set(slice.key, r.error ? [] : state.gaps);
          intrinsicTop.current.set(slice.key, state.staffTop);
          setTiles((prev) => (prev.get(index)?.baseKey === slice.key ? prev : new Map(prev).set(index, state)));
          setMeasureTick((t) => t + 1);
          onRendered(r);
        }),
      );
    }
    if (jobs.length) {
      void Promise.all(jobs).then(() => {
        if (alive.current) onSettled();
      });
    }
    // onRendered/onSettled are stable sinks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, version, session, pool]);

  // --- Pass 2: consistency. Each gap of a row comes to the largest need of
  // that gap among the row's tiles, and the tiles that have less (and the
  // header) are drawn again with it written in their text, so that the staves
  // of the row stand level — without inflating gap-free rows, and without one
  // gap's need spreading to the others. The rules, and what falls outside
  // them, are render/staffGeometry.ts.
  useEffect(() => {
    for (const row of rows) {
      const targets = rowTargets(row);
      // A row that starts with the end tile (1.3.12, its index is measureCount) keeps the last measure's header.
      const hs = headerSlices[Math.min(row.indices[0]!, measureCount - 1)]!;
      // The header is not measured: it gets every target written (it needs no more than a measure does).
      const headerKey = hs.key + spacingKey(targets);
      if (!requestedHeaders.current.has(headerKey)) {
        requestedHeaders.current.add(headerKey);
        void pool.render(headerKey, (targets.length ? writeSpacings(hs.xml, targets) : null) ?? hs.xml).then((r) => {
          if (!alive.current || r.error) return;
          setHeaders((prev) => new Map(prev).set(headerKey, measureTile(r.svg, hs.key, headerKey, r)));
        });
      }
      for (const index of row.indices) {
        const base = sliceCache.current.get(index);
        if (!base) continue;
        const gaps = intrinsicGaps.current.get(base.key);
        if (gaps === undefined) continue; // not measured yet
        let desired = base.key;
        let xml = base.xml;
        const spacings = spacingsFor(gaps, targets);
        const wrote = spacings && writeSpacings(base.xml, spacings);
        if (spacings && wrote) {
          const writtenKey = base.key + spacingKey(spacings);
          const got = writtenGaps.current.get(writtenKey);
          if (got === undefined) {
            // The pass has to see what writing gives this tile before it
            // shows it: asked once per written key, and the pass runs again
            // on the answer. Until then the tile keeps what it shows.
            if (!writtenAsked.current.has(writtenKey)) {
              writtenAsked.current.add(writtenKey);
              void pool.render(writtenKey, wrote).then((r) => {
                if (!alive.current) return;
                writtenGaps.current.set(writtenKey, r.error ? [] : parseStaffGeometry(r.svg, parseViewBox(r.svg).h).gaps);
                setMeasureTick((t) => t + 1);
              });
            }
            continue;
          }
          if (showsWritten(gaps, got, targets)) {
            desired = writtenKey;
            xml = wrote;
          }
        }
        // A tile shown as first drawn resolves through the pool all the same:
        // a cache hit, which restores the display if it holds a stale written
        // variant.
        if (requestedShown.current.get(index) === desired) continue;
        requestedShown.current.set(index, desired);
        void pool.render(desired, xml).then((r) => {
          if (!alive.current || r.error) return;
          if (sliceCache.current.get(index)?.key !== base.key) return; // superseded
          if (requestedShown.current.get(index) !== desired) return;
          setTiles((prev) => (prev.get(index)?.displayKey === desired ? prev : new Map(prev).set(index, measureTile(r.svg, base.key, desired, r))));
        });
      }
    }
    // rowTargets reads refs; rows/measureTick are the real triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsSig, measureTick, headerSlices, pool]);

  // Pin a tile's staff to the row baseline inside the row-uniform box.
  // rowTop covers all real ink above the line, so no content is ever
  // clipped. (An offset could be negative while rows forced their spacing
  // through an option that also padded above the first staff; overflow:hidden
  // kept that crop. A written spacing pads nothing there.)
  // The overlays point's lookups, stable per session: a tile's layer
  // re-measures on its layout key, not on every grid render.
  const staffNOf = useCallback((id: string) => session.staffRefById.get(id)?.staffN, [session]);
  const contextOf = useCallback((measureIndex: number, n: number) => session.contexts[measureIndex]?.get(n), [session]);
  const aligned = (t: TileState, rowTop: number, rowBoxH: number, index?: number) => (
    <div data-tile-frame style={{ width: t.w * zoom, height: rowBoxH, overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", top: `${(rowTop - t.staffTop) * zoom}px`, width: t.w * zoom, height: t.h * zoom }} dangerouslySetInnerHTML={{ __html: t.svg }} />
      {/* The overlays point (slice 10a): plugins draw over the tile here — above the SVG, below the caret — and nothing is mounted while no overlay is registered. A header cell has no index and no layer. */}
      {index !== undefined && <TileOverlays store={overlays} measureIndex={index} measureId={session.score.measures[index]?.attrs["xml:id"] ?? null} layoutKey={`${t.displayKey}|${zoom}|${rowTop}|${rowBoxH}`} staffNOf={staffNOf} contextOf={contextOf} />}
    </div>
  );

  // The last row's geometry, for a row holding only the end tile (1.3.12).
  let lastGeo: { rowTop: number; rowBottom: number } | null = null;
  return (
    <div ref={containerRef}>
      {rows.map((row) => {
        const header = headers.get(row.headerKey + spacingKey(rowTargets(row)));
        const members = row.indices.map((i) => tiles.get(i)).filter((t): t is TileState => !!t);
        const withHeader = header ? [header, ...members] : members;
        // Compact baseline: real ink above the line, of the tiles as they
        // are. Bottom extents come from what is shown.
        // A row holding only the end tile (1.3.12) takes the row before it, so its staves line up.
        const own = members.length > 0 || !lastGeo;
        const rowTop = own ? members.reduce((m, t) => Math.max(m, intrinsicTop.current.get(t.baseKey) ?? t.staffTop), 60) : lastGeo!.rowTop;
        const rowBottom = own ? withHeader.reduce((m, t) => Math.max(m, t.h - t.staffTop), 140) : lastGeo!.rowBottom;
        lastGeo = { rowTop, rowBottom };
        const rowBoxH = (rowTop + rowBottom) * zoom;
        // Band cells for this row: a placeholder's width is the estimate, so
        // the row does not jump when its tiles arrive. The end tile has no band.
        const cells = row.indices.filter((i) => i < measureCount).map((i) => ({ measureIndex: i, measureId: session.score.measures[i]?.attrs["xml:id"] ?? null, width: (tiles.get(i)?.w ?? estimateW) * zoom }));
        const bandHeights = bandSpecs.length ? rowBandHeights(bandSpecs, cells) : [];
        const bandTotal = bandHeights.reduce((a, b) => a + b, 0);
        return (
          <div className="score-row" key={row.indices[0]}>
            {header && (
              <div className="rowhdr">
                {bandTotal > 0 && <div data-band-spacer style={{ height: bandTotal }} />}
                {aligned(header, rowTop, rowBoxH)}
              </div>
            )}
            {row.indices.map((index, k) => {
              if (index === measureCount) {
                // The end tile (1.3.12): a plugin's `end` overlay after the last measure — the row's height, a typical tile's width, no band of its own.
                return (
                  // Not a `.tile`: it is no measure, and everything that counts or finds tiles means measures (found by the store screenshots, 2026-11-12).
                  <div className="end-tile" data-end-tile key="end">
                    {bandTotal > 0 && <div data-band-spacer style={{ height: bandTotal }} />}
                    <EndTileOverlays store={overlays} measureCount={measureCount} width={estimateW * zoom} height={rowBoxH} layoutKey={`${tiles.get(measureCount - 1)?.displayKey ?? ""}|${zoom}|${rowTop}|${rowBoxH}`} staffNOf={staffNOf} contextOf={contextOf} />
                  </div>
                );
              }
              const tile = tiles.get(index);
              return (
                <div className="tile" data-index={index} key={index}>
                  {bandTotal > 0 && <TileBands specs={bandSpecs} heights={bandHeights} cell={cells[k]!} />}
                  {tile ? (
                    <>
                      <span className="ms">
                        m{index + 1}
                        {tile.cached ? " · cache" : ` · ${tile.ms.toFixed(1)} ms`}
                      </span>
                      {aligned(tile, rowTop, rowBoxH, index)}
                      {session.ossiaStaves(index).map((n, slot) => (
                        <OssiaThumb key={n} session={session} version={version} pool={pool} zoom={zoom} measureIndex={index} staffN={n} slot={slot} onSwap={onOssia} />
                      ))}
                    </>
                  ) : (
                    <div className="placeholder" style={{ width: estimateW * zoom, height: rowBoxH }}>
                      m{index + 1}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The page view on a phone (phase 10, M4): under 768 px an A4 page shrank
 * to a third of its size. There the page is the view's width at the
 * desktop's staff size (Verovio's scale 40 draws 0.4 px per unit), with
 * slimmer side margins and cut to its music, so a system holds a measure
 * or two. Widths step by 10 px, so a resize re-lays out only on a real
 * change. Exports never pass this: they keep the A4 page.
 */
const narrowPageOptions = (viewport: number, width: number): string =>
  viewport >= 768 ? "{}" : JSON.stringify({ pageWidth: Math.round(Math.floor(width / 10) * 10 / 0.4), pageMarginLeft: 50, pageMarginRight: 50, adjustPageHeight: true });

/** Full Verovio paged layout for proofreading; pages stream in as rendered. */
function PageView({ session, pool }: { session: DocumentSession; pool: RenderPool }) {
  const [pages, setPages] = useState<ReadonlyMap<number, string>>(new Map());
  const ref = useRef<HTMLDivElement>(null);
  // null until measured, so a phone never lays the document out twice.
  const [options, setOptions] = useState<string | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setOptions(narrowPageOptions(window.innerWidth, el.clientWidth));
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  useEffect(() => {
    if (options === null) return;
    let cancelled = false;
    setPages(new Map());
    // Serialize the CURRENT document (edits included), not the loaded file.
    pool.renderDocumentPages(
      session.serializeForPageView(true),
      (index, svg) => {
        if (!cancelled) setPages((prev) => new Map(prev).set(index, svg));
      },
      JSON.parse(options) as Record<string, unknown>,
    );
    return () => {
      cancelled = true;
    };
  }, [session, pool, options]);

  return (
    <div ref={ref} className="pages">
      {[...pages.entries()]
        .sort(([a], [b]) => a - b)
        .map(([index, svg]) => (
          <div className="page" key={index} dangerouslySetInnerHTML={{ __html: svg }} />
        ))}
      {pages.size === 0 && <p>laying out pages…</p>}
    </div>
  );
}

let nextDocId = 1;

export default function App() {
  const [pool, setPool] = useState<RenderPool | null>(null);
  const [docs, setDocs] = useState<OpenDoc[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [view, setView] = useState<"tiles" | "pages">("tiles");
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Both render as bottom-right toasts and dismiss themselves (or on click).
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 10000);
    return () => clearTimeout(t);
  }, [error]);
  /** ⏱ toggle: render timings, measure counts, pool stats (off by default;
   * flip it in the battuta menu). */
  const [showPerf, setShowPerf] = useState(false);
  const [layout, setLayoutState] = useState<Layout>(() => host.keymap.getLayout());
  /** The host's reactive keymap: core bindings ∪ what enabled plugins contribute. */
  const keymap: Keymap = useStore(host.keymap);
  const plugins = useStore(host.registry);
  /** A manifest-declared slot item was clicked: running its command is what
   * loads the plugin behind it (the registry fires onCommand:). */
  const runPluginCommand = useCallback((commandId: string) => {
    void host.registry.runCommand(commandId);
  }, []);
  const setLayout = (l: Layout) => {
    setLayoutState(l);
    saveSettings({ layout: l });
    host.keymap.setLayout(l);
  };
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  /** App menu under the battuta name (open/save/tools). */
  const [menuOpen, setMenuOpen] = useState(false);
  /** Title editor buffer — null while closed (the header shows the button). */
  const [titleOpen, setTitleOpen] = useState<string | null>(null);
  const [subtitleOpen, setSubtitleOpen] = useState("");
  // the title box's other three texts (2026-12-02): the composer line, the first page's footnote, and the dedication
  const [scoreText, setScoreText] = useState<[string, string, string]>(["", "", ""]);
  /** Tempo editor buffer — same open/closed convention as the title. */
  const [tempoOpen, setTempoOpen] = useState<string | null>(null);
  /** The "+" beside the tempo button: the box for a tempo change where the caret is (null: closed). */
  const [tempoAtOpen, setTempoAtOpen] = useState<string | null>(null);
  /** The open text lane (harmony, lyrics) is the host's (host/lanes.tsx); the App renders its face and its floating editor. */
  const laneState = useStore(host.lanes.state);
  const laneOptions = useStore(host.lanes.options);

  /** Keyboard navigation of the context bar (F6): while true, a select's
   * onChange must NOT blur — the roving focus stays in the bar. */
  const barNav = useRef(false);
  const onBarKey = useCallback((e: ReactKeyboardEvent<HTMLElement>) => {
    const t = e.target as HTMLElement;
    if (t.tagName !== "SELECT") return;
    const bar = e.currentTarget;
    const sels = [...bar.querySelectorAll<HTMLSelectElement>("select.sbsel")].filter((x) => !x.disabled);
    const i = sels.indexOf(t as HTMLSelectElement);
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      sels[(i + (e.key === "ArrowRight" ? 1 : -1) + sels.length) % sels.length]?.focus();
    } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && t.dataset["cycle"] !== undefined) {
      // Value-holding selects (clef/key/meter): cycle and APPLY — each
      // step is an undoable command, so live stepping is safe.
      e.preventDefault();
      const sel = t as HTMLSelectElement;
      const opts = [...sel.options].filter((o) => o.value !== "");
      if (opts.length === 0) return;
      const cur = opts.findIndex((o) => o.value === sel.value);
      const next = opts[(cur + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length]!;
      barNav.current = true;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, next.value);
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      barNav.current = false;
      requestAnimationFrame(() => sel.focus()); // an apply re-render must not eject the focus
    } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && "showPicker" in t) {
      // Action selects (staves/voices/harmony): open the native picker.
      e.preventDefault();
      try {
        (t as HTMLSelectElement).showPicker();
      } catch {
        /* needs a user gesture or unsupported: native keys still work */
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      t.blur();
    }
  }, []);

  /** Chord accidental picker: which note of the chord gets the accidental. */
  const [accidPick, setAccidPick] = useState<{ accid: "s" | "f" | "n" | "x" | "ff" | "respell"; chordId: string; notes: { id: string; pname: string; oct: string; accid?: string }[]; x: number; y: number } | null>(null);
  // The dynamics grid (alt+p): which event it writes on, where it floats, the lit cell, and what has been typed.
  const [dynPick, setDynPick] = useState<{ targetId: string; x: number; y: number; at: number; typed: string } | null>(null);
  /** k on a note with SEVERAL things that take a side: which of them turns (`at`, in the flip key's order). */
  const [flipPick, setFlipPick] = useState<{ targetId: string; also: string[]; at: number; x: number; y: number } | null>(null);
  /** shift+J on a chord: which of its notes the arrows move by an octave (`at`, in the chord's own order). */
  const [octPick, setOctPick] = useState<{ chordId: string; at: number; x: number; y: number } | null>(null);
  const [caret, setCaret] = useState<CaretPosition | null>(null);
  // Selection state renders highlights; the REFS are what key handlers
  // read — the window listener re-attaches only after effects re-run, so
  // a closure read races a fast click→key sequence (the harmony-buffer
  // lesson: shift-click a slur endpoint and press S immediately).
  const [selection, _setSelection] = useState<string[]>([]);
  const selectionRef = useRef<string[]>([]);
  const setSelection = useCallback((v: string[] | ((prev: string[]) => string[])) => {
    selectionRef.current = typeof v === "function" ? v(selectionRef.current) : v;
    _setSelection(selectionRef.current);
  }, []);
  const [block, _setBlock] = useState<BlockSelection | null>(null);
  const blockRef = useRef<BlockSelection | null>(null);
  const setBlock = useCallback((v: BlockSelection | null | ((prev: BlockSelection | null) => BlockSelection | null)) => {
    blockRef.current = typeof v === "function" ? v(blockRef.current) : v;
    _setBlock(blockRef.current);
  }, []);
  const [clipInfo, setClipInfo] = useState<string | null>(null);
  const anchor = useRef<CaretPosition | null>(null);
  const dragAnchor = useRef<{ measureIndex: number; staffN: number } | null>(null);
  const dragging = useRef(false);
  const [stats, setStats] = useState({ rendered: 0, freshMs: 0, fresh: 0 });
  const [editLatency, setEditLatency] = useState<number | null>(null);
  const pendingEdit = useRef(false);
  const [caretRect, setCaretRect] = useState<{ left: number; top: number; height: number } | null>(null);
  const [layoutTick, setLayoutTick] = useState(0);
  // Zoom persists across sessions: the saved level seeds startup and is
  // the default every newly opened document starts at.
  const [zoom, setZoom] = useState(() => {
    const z = loadSettings().zoom;
    return z !== undefined && (ZOOM_LEVELS as readonly number[]).includes(z) ? z : DEFAULT_ZOOM;
  });
  useEffect(() => {
    saveSettings({ zoom });
  }, [zoom]);
  const zoomByDoc = useRef(new Map<number, number>());
  // Undo-stack top at the last save, per doc: dirty = the top moved. Undoing
  // back to the saved command reads clean again, like a text editor.
  const savedMarks = useRef(new Map<number, unknown>());
  /** The caret id the view last followed — scroll only on real moves. */
  const lastScrolledCaret = useRef<string | undefined>(undefined);
  const mainRef = useRef<HTMLElement>(null);
  // --- note input mode ---
  const [entryMode, setEntryMode] = useState(false);
  const [entryDur, setEntryDur] = useState("4");
  const [entryDots, setEntryDots] = useState(0);
  const lastEntered = useRef<string | null>(null);

  const active = docs.find((d) => d.id === activeId) ?? null;
  const session = active?.session ?? null;
  // The stylus (1.3.0): the lookups it reads the page with — staff ids and contexts of the active score.
  useEffect(() => {
    host.bindStylus(session ? { staffNOf: (id) => session.staffRefById.get(id)?.staffN, contextOf: (mi, n) => session.contexts[mi]?.get(n), clefAt: (id) => session.clefAt(id), pitchOf: (id) => session.pitchOf(id) } : null);
    return () => host.bindStylus(null);
  }, [session]);

  useEffect(() => {
    const p = new RenderPool();
    setPool(p);
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__POOL__ = p;
    return () => p.dispose();
  }, []);

  const resetDocUiState = useCallback(() => {
    setCaret(null);
    setSelection([]);
    setBlock(null);
    anchor.current = null;
    setEditLatency(null);
    setNotice(null);
    setEntryMode(false);
    lastEntered.current = null;
  }, []);

  /** Disk mtime per open path, recorded at open/save — the save path
   * compares against it so an EXTERNAL change is alerted before it
   * would be overwritten (shell only; browsers have no file identity). */
  const diskMtimes = useRef(new Map<string, number>());
  /** Bumped when a time is recorded: the stored session carries each tab's
   * time (phase 12), so it is stored again once the shell has answered. */
  const [diskTick, setDiskTick] = useState(0);
  const recordMtime = useCallback((path: string) => {
    const invoke = tauriInvoke();
    if (!invoke) return;
    invoke("file_mtime", { path })
      .then((m) => {
        if (typeof m !== "number" || diskMtimes.current.get(path) === m) return;
        diskMtimes.current.set(path, m);
        setDiskTick((t) => t + 1);
      })
      .catch(() => undefined);
  }, []);

  /** Open a document from raw MEI text (fixtures and disk files alike). */
  const openXml = useCallback(
    (name: string, xml: string, path?: string) => {
      setError(null);
      try {
        const s = new DocumentSession(xml);
        if (testHooks()) (window as unknown as Record<string, unknown>).__SESSION__ = s;
        const doc: OpenDoc = { id: nextDocId++, name, session: s, ...(path ? { path } : {}) };
        savedMarks.current.set(doc.id, s.editMark);
        if (path) recordMtime(path);
        setDocs((ds) => [...ds, doc]);
        setActiveId(doc.id);
        resetDocUiState();
        setStats({ rendered: 0, freshMs: 0, fresh: 0 });
      } catch (e) {
        setError(String(e));
      }
    },
    [resetDocUiState, recordMtime],
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const openDoc = useCallback(
    (fixture: string) => {
      setError(null);
      fetch("/" + fixture)
        .then((r) => r.text())
        .then((xml) => openXml(fixture.replace(/\.mei$/, ""), xml))
        .catch((e) => setError(String(e)));
    },
    [openXml],
  );

  /** "+" tab: a fresh blank score, named untitled-1, -2, … */
  const newDoc = useCallback(() => {
    try {
      const s = new DocumentSession(blankScore());
      if (testHooks()) (window as unknown as Record<string, unknown>).__SESSION__ = s;
      const id = nextDocId++;
      savedMarks.current.set(id, s.editMark);
      setDocs((ds) => {
        const n = ds.filter((d) => d.name.startsWith("untitled-")).length + 1;
        return [...ds, { id, name: `untitled-${n}`, session: s }];
      });
      setActiveId(id);
      resetDocUiState();
      setStats({ rendered: 0, freshMs: 0, fresh: 0 });
    } catch (e) {
      setError(String(e));
    }
  }, [resetDocUiState]);

  // Open the default document on startup (ref-guarded: StrictMode runs
  // mount effects twice, and two fetches would open two tabs).
  /** Bring back the persisted tabs (crash/close recovery) — document by
   * document (phase 12): one that no longer parses is reported and the
   * others come back; it used to take the whole session with it. Each
   * restored tab knows its file's time as the session stored it, so the
   * save guard holds across a restart; `reconcileRestored` then asks the
   * shell what happened to each file meanwhile. */
  const restoreSession = useCallback((s: StoredSession): { restored: boolean; tabs: { id: number; stored: StoredDoc }[]; failed: { stored: StoredDoc; message: string }[] } => {
    const created: OpenDoc[] = [];
    const tabs: { id: number; stored: StoredDoc }[] = [];
    const failed: { stored: StoredDoc; message: string }[] = [];
    let act: OpenDoc | undefined;
    s.docs.forEach((sd, i) => {
      try {
        const sess = new DocumentSession(sd.xml);
        const id = nextDocId++;
        const doc: OpenDoc = { id, name: sd.name, session: sess, ...(sd.path ? { path: sd.path } : {}) };
        created.push(doc);
        tabs.push({ id, stored: sd });
        savedMarks.current.set(id, sd.dirty ? RESTORED_DIRTY : sess.editMark);
        if (sd.path && sd.mtime !== undefined) diskMtimes.current.set(sd.path, sd.mtime);
        if (i === s.active) act = doc;
      } catch (e) {
        failed.push({ stored: sd, message: e instanceof Error ? e.message : String(e) });
      }
    });
    if (failed.length) setError(`could not restore ${failed.map((f) => `"${f.stored.name}"`).join(", ")} from the last session: ${failed[0]!.message.split("\n")[0]}`);
    if (created.length === 0) return { restored: false, tabs, failed };
    setDocs(created);
    docsRef.current = created; // a launch argument for one of these files must find its tab (the render is yet to come)
    act ??= created[created.length - 1]!;
    setActiveId(act.id);
    if (testHooks()) (window as unknown as Record<string, unknown>).__SESSION__ = act.session;
    setVersion(act.session.version);
    setNotice(`session restored (${created.length} document${created.length > 1 ? "s" : ""})`);
    return { restored: true, tabs, failed };
  }, []);

  /** A restored tab takes a new document (its file's, read again). */
  const replaceDocSession = useCallback(
    (id: number, xml: string) => {
      const sess = new DocumentSession(xml);
      savedMarks.current.set(id, sess.editMark);
      setDocs((ds) => ds.map((d) => (d.id === id ? { ...d, session: sess } : d)));
      if (activeIdRef.current === id) {
        resetDocUiState();
        if (testHooks()) (window as unknown as Record<string, unknown>).__SESSION__ = sess;
        setVersion(sess.version);
      }
    },
    [resetDocUiState],
  );

  /**
   * What happened to each restored tab's file while battuta was closed
   * (phase 12, slice 4 — a restored tab used to save over a newer file
   * without a question). Unchanged: nothing. Changed, and the tab has
   * nothing unsaved: the tab takes the file's content, unasked — there is
   * nothing to lose. Changed, and the tab has unsaved changes: the user is
   * asked here, at restore (the user, 2026-11-20); kept, the tab holds the
   * time it knew, so its save asks again before overwriting. Gone: the tab
   * is the only copy, and says so.
   */
  const reconcileRestored = useCallback(
    async (tabs: { id: number; stored: StoredDoc }[]) => {
      const invoke = tauriInvoke();
      if (!invoke) return;
      /** Tabs the shell would not look at: their paths were not granted (slice 5). */
      const unchecked: string[] = [];
      for (const { id, stored } of tabs) {
        const path = stored.path;
        if (!path) continue;
        let onDisk: number | null;
        try {
          const m = await invoke("file_mtime", { path });
          onDisk = typeof m === "number" ? m : null;
        } catch (e) {
          // Not granted: every tab of a session 1.3.0 stored, until its file
          // or folder is opened in battuta again. It cannot be checked, and
          // that is said rather than passed over (phase 12, the upgrade path).
          if (String(e instanceof Error ? e.message : e).includes("not granted")) unchecked.push(path);
          continue; // the shell cannot say: as before
        }
        // The tab as it is NOW, not as it was stored: the shell answers late
        // (a slow disk, a question on an earlier tab), and a tab edited
        // meanwhile has unsaved changes whatever the session said.
        const unsaved = (): boolean => {
          const tab = docsRef.current.find((d) => d.id === id);
          return tab !== undefined && tab.session.editMark !== (savedMarks.current.get(id) ?? null);
        };
        const open = (): boolean => docsRef.current.some((d) => d.id === id);
        if (!open()) continue; // closed meanwhile
        const check = restoreCheck({ ...stored, dirty: unsaved() }, onDisk);
        if (check === "same") continue;
        if (check === "unknown") {
          // A session 1.3.0 stored, without the time: it cannot tell, and the tab trusts the file as it is now.
          if (onDisk !== null) diskMtimes.current.set(path, onDisk);
          continue;
        }
        if (check === "missing") {
          // A tablet's picked folder answers only once its permission is taken up again: not "gone".
          if (onTablet()) continue;
          savedMarks.current.set(id, RESTORED_DIRTY);
          setDocs((ds) => [...ds]);
          setNotice(`"${shownPath(path)}" is no longer on disk — this tab is the only copy; saving writes the file again`);
          continue;
        }
        const ask = (): Promise<boolean> =>
          confirmDialog(
            `"${shownPath(path)}" changed on disk while battuta was closed, and this tab has unsaved changes.\n\nLoad the file from disk? The unsaved changes in this tab would be lost.\n\n(Cancel keeps the tab as it is: saving it will ask before overwriting the file.)`,
          );
        if (check === "ask" && !(await ask())) continue;
        try {
          const xml = (await invoke("read_score", { path })) as string;
          // Edited while the file was being read, and not asked yet: ask.
          if (check !== "ask" && unsaved() && !(await ask())) continue;
          if (!open()) continue;
          replaceDocSession(id, xml);
          diskMtimes.current.set(path, onDisk!);
          setDiskTick((t) => t + 1);
          setNotice(check === "ask" ? `loaded ${shownPath(path)} from disk` : `"${stored.name}" changed on disk while battuta was closed — reloaded`);
        } catch (e) {
          setNotice(`could not read ${shownPath(path)}: ${e instanceof Error ? e.message : e}`);
        }
      }
      // Only closing the tab and opening the file again gives it the file as
      // it is AND the time a later save compares against: a grant alone (its
      // folder picked, the file opened again while the tab is open) would let
      // the tab save over the file without the changed-on-disk question.
      if (unchecked.length > 0) {
        const one = unchecked.length === 1;
        setNotice(
          `could not check ${unchecked.map(shownPath).join(", ")} against ${one ? "its file" : "their files"} on disk — battuta reads unasked only the files and folders opened in it. If ${one ? "the file" : "one"} may have changed, close the tab and open the file again.`,
        );
      }
    },
    [replaceDocSession],
  );

  /** A stored document that could not be read back, with something to lose
   * (unsaved changes, or no file of its own): its text can be saved as it
   * is, to repair by hand. Otherwise the file on disk is the same text. */
  const offerUnrestored = async (failed: { stored: StoredDoc; message: string }[]) => {
    for (const { stored, message } of failed) {
      if (!stored.dirty && stored.path) continue;
      const save = await confirmDialog(`"${stored.name}" from the last session could not be read (${message.split("\n")[0]}).\n\nSave its text to a file, to repair it by hand?`);
      if (save) await saveExportRef.current(`${stored.name}.mei`, stored.xml, "application/xml").catch((e) => setNotice(`save failed: ${e}`));
    }
  };

  const openedInitial = useRef(false);
  useEffect(() => {
    if (openedInitial.current) return;
    openedInitial.current = true;
    // Crash/close recovery first. DEV restores only when unsaved work is
    // at stake (the fixture is the dev workflow; e2e contexts are fresh).
    const stored = loadStoredSession();
    const outcome = stored !== null && stored.docs.length > 0 && (!import.meta.env.DEV || stored.docs.some((d) => d.dirty)) ? restoreSession(stored) : null;
    const restored = outcome?.restored ?? false;
    if (outcome) void reconcileRestored(outcome.tabs).then(() => offerUnrestored(outcome.failed));
    if (import.meta.env.DEV) {
      if (!restored) openDoc(DEV_FIXTURE);
      return;
    }
    // Shell: a score double-clicked in the file manager arrives as a
    // launch argument; pull it (a Rust-side emit would race this mount).
    const invoke = tauriInvoke();
    if (!invoke) {
      if (!restored) newDoc();
      return;
    }
    invoke("initial_score")
      .then((r) => {
        const pair = r as [string, string] | null;
        if (pair) {
          rememberDir(pair[0]);
          openFile(pair[0], pair[1], pair[0]); // alongside restored tabs
        } else if (!restored) newDoc();
      })
      .catch(() => {
        if (!restored) newDoc();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchDoc = (id: number) => {
    if (id === activeId) return;
    if (activeId !== null) zoomByDoc.current.set(activeId, zoom);
    setActiveId(id);
    setZoom(zoomByDoc.current.get(id) ?? zoom);
    resetDocUiState();
    const s = docs.find((d) => d.id === id)?.session;
    if (s) {
      if (testHooks()) (window as unknown as Record<string, unknown>).__SESSION__ = s;
      setVersion(s.version);
    }
  };

  // --- crash/close recovery: persist the open tabs, debounced after
  // every change, and once more synchronously on beforeunload (covers
  // the app window closing; a hard crash loses at most the debounce).
  const buildStoredSession = useCallback((): StoredSession | null => {
    if (docs.length === 0) return null;
    return {
      docs: docs.map((d) => ({
        name: d.name,
        ...(d.path ? { path: d.path } : {}),
        xml: d.session.saveDocument(),
        dirty: d.session.editMark !== (savedMarks.current.get(d.id) ?? null),
        ...(d.path && diskMtimes.current.has(d.path) ? { mtime: diskMtimes.current.get(d.path)! } : {}),
      })),
      active: Math.max(0, docs.findIndex((d) => d.id === activeId)),
    };
  }, [docs, activeId]);
  const buildStoredRef = useRef(buildStoredSession);
  buildStoredRef.current = buildStoredSession;
  /** True while the storage refuses the session — said once, when it starts
   * (phase 12: it used to be swallowed, and a large score was simply not
   * recovered after a close). */
  const persistRefused = useRef(false);
  const persistSession = useCallback(() => {
    const s = buildStoredRef.current();
    if (!s) {
      clearStoredSession();
      return;
    }
    const ok = saveStoredSession(s);
    if (!ok && !persistRefused.current) setNotice("this session is too large to keep for recovery: unsaved changes will not be restored if battuta closes — save your scores");
    persistRefused.current = !ok;
  }, []);
  useEffect(() => {
    const t = setTimeout(persistSession, 1000);
    return () => clearTimeout(t);
  }, [docs, activeId, version, diskTick, persistSession]);
  useEffect(() => {
    window.addEventListener("beforeunload", persistSession);
    return () => window.removeEventListener("beforeunload", persistSession);
  }, [persistSession]);

  const reallyCloseDoc = (id: number) => {
    const remaining = docs.filter((d) => d.id !== id);
    setDocs(remaining);
    zoomByDoc.current.delete(id);
    if (id === activeId) {
      const next = remaining[remaining.length - 1] ?? null;
      setActiveId(next?.id ?? null);
      if (next) setZoom(zoomByDoc.current.get(next.id) ?? zoom);
      resetDocUiState();
      if (next) {
        if (testHooks()) (window as unknown as Record<string, unknown>).__SESSION__ = next.session;
        setVersion(next.session.version);
      }
    }
  };

  const closeDoc = (id: number) => {
    // A dirty tab asks before its work is discarded (the session store
    // keeps CLOSED-APP work, not individually closed tabs). The ask goes
    // through confirmDialog — a native dialog in the shell.
    const doc = docs.find((d) => d.id === id);
    if (doc && doc.session.editMark !== (savedMarks.current.get(id) ?? null)) {
      void confirmDialog(`"${doc.name}" has unsaved changes — close it anyway?`).then((ok) => {
        if (ok) reallyCloseDoc(id);
      });
      return;
    }
    reallyCloseDoc(id);
  };

  const caretId = session && caret ? session.index.eventIdAt(caret) : undefined;

  // --- one selection model: shift-runs and mouse blocks are two INPUTS;
  // every action derives the granularity it needs from whichever exists ---

  /** Bounding block of an event-id selection (measure span × staff span). */
  const blockFromSelection = useCallback((): BlockSelection | null => {
    const sel = selectionRef.current;
    if (!session || sel.length === 0) return null;
    // One rule, one place: the same function answers plugins' query.blockOf.
    return blockOfEvents(session.index, sel);
  }, [session, selection]);

  /** Event run of a single-staff block: the caret's voice when it sits
   * inside the block, else voice 1. Multi-staff blocks have no run. */
  const runFromBlock = useCallback((): string[] => {
    const b = blockRef.current;
    if (!session || !b || b.staffFrom !== b.staffTo) return [];
    const s = b.staffFrom;
    const inBlock = caret && caret.staffN === s && caret.measureIndex >= b.measureFrom && caret.measureIndex <= b.measureTo;
    const l = inBlock ? caret.layerN : 1;
    const ids: string[] = [];
    for (let m = b.measureFrom; m <= b.measureTo; m++) ids.push(...session.index.eventsAt(m, s, l));
    // A dragged box is coarse: trim rests at the edges so span endpoints
    // (slur/hairpin/pedal) land on real notes; inner rests stay.
    const pitched = (id: string) => {
      const tag = session.index.byId.get(id)?.tag;
      return tag === "note" || tag === "chord";
    };
    let from = 0;
    let to = ids.length - 1;
    while (from <= to && !pitched(ids[from]!)) from++;
    while (to >= from && !pitched(ids[to]!)) to--;
    return ids.slice(from, to + 1);
  }, [session, block, caret]);

  /** ids an edit applies to: the selection, else every event under the
   * mouse block (all staves and voices), else the caret event. */
  const editTargets = useCallback((): string[] => {
    if (selectionRef.current.length) return selectionRef.current;
    const b = blockRef.current;
    if (session && b) {
      const ids: string[] = [];
      for (let m = b.measureFrom; m <= b.measureTo; m++) {
        for (const s of session.index.stavesPerMeasure.get(m) ?? []) {
          if (s < b.staffFrom || s > b.staffTo) continue;
          for (const l of session.index.layersPerStaff.get(`${m}/${s}`) ?? []) ids.push(...session.index.eventsAt(m, s, l));
        }
      }
      if (ids.length) return ids;
    }
    return caretId ? [caretId] : [];
  }, [selection, caretId, session, block]);

  const afterCommand = useCallback(
    (s: DocumentSession) => {
      pendingEdit.current = true;
      setVersion(s.version);
      setSelection((sel) => sel.filter((id) => s.index.byId.has(id)));
      setCaret((c) => {
        if (!c) return c;
        const events = s.index.eventsAt(c.measureIndex, c.staffN, c.layerN);
        return events.length === 0 ? null : { ...c, eventIndex: Math.min(c.eventIndex, events.length - 1) };
      });
    },
    [],
  );

  // The commands few sessions run are a chunk of their own (rare.ts): asked for as soon as the editor has mounted,
  // so they are there long before a hand reaches one of their keys. A key pressed before they arrive is refused
  // with a notice that says so.
  useEffect(() => {
    void loadRare();
  }, []);

  /** The ossia of a staff's measure and its main text change places: the click on the small one, and the voices select's entry. */
  const swapOssia = useCallback(
    (measureIndex: number, staffN: number) => {
      if (!session) return;
      try {
        const lost = session.swapOssia(measureIndex, staffN);
        afterCommand(session);
        const first = session.index.layersPerStaff.get(`${measureIndex}/${staffN}`)?.[0] ?? 1;
        const next = { measureIndex, staffN, layerN: first, eventIndex: 0 };
        caretRef.current = next;
        setCaret(next);
        setSelection([]);
        anchor.current = null;
        lastEntered.current = null;
        // a text that is set aside keeps nothing that crosses its barlines: said, since 2026-12-02 (it went without a word)
        const gone = [lost.ties ? `${lost.ties} tie${lost.ties === 1 ? "" : "s"} across the barline` : "", lost.spans ? `${lost.spans} slur${lost.spans === 1 ? "" : "s"} or other mark${lost.spans === 1 ? "" : "s"} reaching into another measure` : ""].filter(Boolean).join(" and ");
        setNotice(`m${measureIndex + 1}: the ossia is now the measure's text, and what it replaced is the small one above — click it, or the voices box, to swap back${gone ? `. The text set aside could not keep ${gone}: enter ${lost.ties + lost.spans === 1 ? "it" : "them"} again (ctrl+z brings ${lost.ties + lost.spans === 1 ? "it" : "them"} back with the swap)` : ""}`);
      } catch (err) {
        setNotice(`ossia: ${err instanceof Error ? err.message : err}`);
      }
    },
    [session, afterCommand],
  );

  /**
   * The chord pickers, by TOUCH as well as by key (the user, 2026-11-27: "we don't have a real keyboard in the
   * tablet"). While a picker is open the on-screen panel's buttons do nothing — a modal stops every action run
   * by id (host/actions.ts) — so a picker that only listened to keys could not be answered on a tablet at all:
   * which note takes the accidental or the new name, and which note moves by an octave.
   */
  const applyAccidPick = useCallback(
    (noteId: string | null) => {
      const pick = accidPick;
      setAccidPick(null);
      if (!pick || !session || noteId === null) return;
      const what = pick.accid === "respell" ? "respell" : "accidental";
      try {
        const said = pick.accid === "respell" ? session.respell(pick.chordId, noteId) : (session.chordNoteAccidental(pick.chordId, noteId, pick.accid), null);
        afterCommand(session);
        setNotice(said ? `respelled ${said}` : null);
      } catch (err) {
        setNotice(`${what} refused: ${err instanceof Error ? err.message : err}`);
      }
    },
    [accidPick, session, afterCommand],
  );
  /** The flip grid's write: that one thing of the note changes sides. */
  const applyFlipPick = useCallback(
    (cell: { kind: FlipKind; part?: number } | null) => {
      const pick = flipPick;
      setFlipPick(null);
      if (!pick || !session || cell === null) return;
      try {
        const said = session.flipPlace(pick.targetId, cell.kind, pick.also, cell.part);
        afterCommand(session);
        setNotice(said);
      } catch (err) {
        setNotice(`flip refused: ${err instanceof Error ? err.message : err}`);
      }
    },
    [flipPick, session, afterCommand],
  );
  useEffect(() => setFlipPick(null), [activeId]);
  useEffect(() => {
    if (!flipPick) return;
    const away = (e: MouseEvent) => {
      if (!(e.target instanceof Element && e.target.closest("[data-flip-pick]"))) setFlipPick(null);
    };
    window.addEventListener("mousedown", away, true);
    return () => window.removeEventListener("mousedown", away, true);
  }, [flipPick]);
  const moveOctPick = useCallback(
    (octaves: 1 | -1) => {
      if (!octPick || !session) return;
      const notes = session.chordNotes(octPick.chordId);
      const note = notes[Math.min(octPick.at, notes.length - 1)];
      if (!note) return;
      try {
        session.chordNoteOctave(octPick.chordId, note.id, octaves);
        afterCommand(session);
        const now = session.chordNotes(octPick.chordId).find((n) => n.id === note.id);
        setNotice(`${note.pname.toUpperCase()}${note.oct} → ${now ? `${now.pname.toUpperCase()}${now.oct}` : "?"}: that note of the chord alone`);
      } catch (err) {
        setNotice(`octave refused: ${err instanceof Error ? err.message : err}`);
      }
    },
    [octPick, session, afterCommand],
  );
  // the same box: that note drawn on the other staff of the brace, or back with its chord
  const staffOctPick = useCallback(() => {
    if (!octPick || !session) return;
    const notes = session.chordNotes(octPick.chordId);
    const note = notes[Math.min(octPick.at, notes.length - 1)];
    if (!note) return;
    try {
      const { made, staffN } = session.chordNoteStaff(octPick.chordId, note.id);
      afterCommand(session);
      setNotice(made === "across" ? `${note.pname.toUpperCase()}${note.oct} is drawn on staff ${staffN}: that note of the chord alone — the same button brings it back` : `${note.pname.toUpperCase()}${note.oct} is drawn with its chord again`);
    } catch (err) {
      setNotice(`other staff refused: ${err instanceof Error ? err.message : err}`);
    }
  }, [octPick, session, afterCommand]);
  useEffect(() => {
    if (!accidPick) return;
    const away = (e: MouseEvent) => {
      if (!(e.target instanceof Element && e.target.closest("[data-accid-pick]"))) setAccidPick(null);
    };
    window.addEventListener("mousedown", away, true);
    return () => window.removeEventListener("mousedown", away, true);
  }, [accidPick]);

  /** The dynamics grid's write: the event's one dynamic becomes `value`, or goes when it is that already. */
  const writeDynamic = useCallback(
    (targetId: string, value: string) => {
      setDynPick(null);
      if (!session) return;
      try {
        const mid = HAIRPIN_MIDS[value];
        if (mid) {
          const made = session.hairpinMid(targetId, mid);
          afterCommand(session);
          const then = made.next === null ? "puts it back on the note" : `moves it to beat ${made.next}`;
          setNotice(`the hairpin ${mid === "from" ? "starts" : "ends"} ${made.beat === null ? `on this note again — the same cell: ${made.next === null ? "nothing more inside it" : "its middle"}` : `${made.middle ? "at the middle of this note" : "inside this note"}, on beat ${made.beat} — the same cell ${then}`}`);
          return;
        }
        const form = HAIRPINS_ALONE[value];
        if (form) {
          const what = form === "swell" ? "swell" : form === "cres" ? "crescendo" : "decrescendo";
          const made = session.hairpinAlone(targetId, form);
          afterCommand(session);
          setNotice(made === "removed" ? `the ${what} under this note is taken off` : `a ${what} under this note alone, to where it ends`);
          return;
        }
        const made = session.setDynam(targetId, value);
        afterCommand(session);
        setNotice(made === "removed" ? `dynamic ${value} taken off` : `dynamic ${value}`);
      } catch (err) {
        setNotice(`dynamic refused: ${err instanceof Error ? err.message : err}`);
      }
    },
    [session, afterCommand],
  );
  // The grid leaves when the score is clicked, or the document changes under it.
  useEffect(() => {
    if (!dynPick) return;
    const away = (e: MouseEvent) => {
      if (!(e.target instanceof Element && e.target.closest("[data-dyn-pick]"))) setDynPick(null);
    };
    window.addEventListener("mousedown", away, true);
    return () => window.removeEventListener("mousedown", away, true);
  }, [dynPick]);
  useEffect(() => setDynPick(null), [activeId]);
  useEffect(() => setOctPick(null), [activeId]);
  useEffect(() => {
    if (!octPick) return;
    const away = (e: MouseEvent) => {
      if (!(e.target instanceof Element && e.target.closest("[data-oct-pick]"))) setOctPick(null);
    };
    window.addEventListener("mousedown", away, true);
    return () => window.removeEventListener("mousedown", away, true);
  }, [octPick]);

  // --- the notation highlight: the App's view adapter ---
  // The notation on screen is the host's; a player (the playback plugin
  // since 7b) lights it through `ctx.view`, and this is what answers.
  useEffect(() => {
    host.bindView({
      highlight: ({ on, off, measureOn }) => {
        const root = document.querySelector(".pages");
        if (!root) return;
        for (const id of off) root.querySelector(`g[id="${CSS.escape(id)}"]`)?.classList.remove("playing");
        for (const id of on) root.querySelector(`g[id="${CSS.escape(id)}"]`)?.classList.add("playing");
        if (measureOn) {
          const m = root.querySelector(`g[id="${CSS.escape(measureOn)}"]`);
          if (m) {
            const r = m.getBoundingClientRect();
            // Follow the music, but only when it actually leaves the viewport.
            if (r.top < 60 || r.bottom > window.innerHeight - 60) m.scrollIntoView({ block: "center", behavior: "smooth" });
          }
        }
      },
      clearHighlight: () => {
        for (const el of document.querySelectorAll(".pages g.playing")) el.classList.remove("playing");
      },
    });
    return () => host.bindView(null);
  }, []);

  /** Choose the octave that puts pname nearest the previous note (or oct 4). */
  const nearestOctave = useCallback(
    (pname: string, pos: CaretPosition): number => {
      const PN = ["c", "d", "e", "f", "g", "a", "b"];
      const prev = session?.pitchNear(pos);
      if (!prev) return 4;
      const prevAbs = prev.oct * 7 + PN.indexOf(prev.pname);
      let best = 4;
      let bestDist = Infinity;
      for (let oct = prev.oct - 1; oct <= prev.oct + 1; oct++) {
        const dist = Math.abs(oct * 7 + PN.indexOf(pname) - prevAbs);
        if (dist < bestDist) {
          bestDist = dist;
          best = oct;
        }
      }
      return best;
    },
    [session],
  );

  /** Overwrite-mode entry at the caret. Advances the caret unless told not
   * to — MIDI chords enter without advancing and advance on key release. */
  const enterAtCaret = useCallback(
    (spec: { kind: "note" | "rest"; pname?: string; oct?: number; accid?: string }, opts?: { advance?: boolean }) => {
      if (!session || !caret || !caretId) return;
      try {
        const entered = session.enterEvent(caretId, {
          kind: spec.kind,
          ...(spec.pname !== undefined && { pname: spec.pname }),
          ...(spec.oct !== undefined && { oct: spec.oct }),
          ...(spec.accid !== undefined && { accid: spec.accid }),
          dur: entryDur,
          ...(entryDots > 0 && { dots: entryDots }),
        });
        lastEntered.current = entered;
        afterCommand(session);
        if (opts?.advance !== false) {
          // The next event — or, at the end of the score, a new measure to write into (the user, 2026-11-05).
          const { caret: next, grew } = session.advanceAfterEntry(caret);
          if (grew) afterCommand(session);
          setCaret(next);
        }
        setNotice(null);
      } catch (err) {
        setNotice(`entry refused: ${err instanceof Error ? err.message : err}`);
      }
    },
    [session, caret, caretId, entryDur, entryDots, afterCommand],
  );

  /** Apply a clef/key/meter change at the caret's measure (clef: staff). */
  const applyContext = useCallback(
    (kind: "clef" | "key" | "meter", value: string) => {
      if (!session || !value) return;
      if (!caret) {
        setNotice("place the caret first");
        return;
      }
      try {
        if (kind === "key") session.changeContext(caret.measureIndex, { keysig: value });
        else if (kind === "meter") {
          // C and ¢ are 4/4 and 2/2 with the symbol beside them
          const [count, unit] = (value === "C" ? "4/4" : value === "¢" ? "2/2" : value).split("/");
          session.changeContext(caret.measureIndex, { meter: { count: count!, unit: unit!, ...(value === "C" ? { sym: "common" as const } : value === "¢" ? { sym: "cut" as const } : {}) } });
        } else {
          // "first:G2" — the select's second group, at the piece's first note (2026-12-02): a clef BEFORE that note,
          // after the staff's own, which the plain options set there.
          const first = value.startsWith("first:");
          if (first) value = value.slice(6);
          // "last:F4" — the select's group at the piece's last note (the user, 2026-12-05: a change of clef at the end
          // of the last measure, "mainly … when we have a da capo or a da segno"): a clef AFTER that note, before the
          // last barline. In the file it is what a change at a barline is; after the last measure nothing else asks for it.
          const last = value.startsWith("last:");
          if (last) value = value.slice(5);
          if (!CLEFS[value]) return;
          if (last) {
            const made = session.clefAfterLast(caret.measureIndex, caret.staffN, CLEFS[value]!);
            afterCommand(session);
            const where = `m${caret.measureIndex + 1}, staff ${caret.staffN}`;
            setNotice(made === "removed" ? `the clef after the last note is removed (${where})` : `clef ${made === "changed" ? "changed" : "set"} after the last note, before the barline (${where}) — the last note's own clef, chosen there again, takes it away`);
            return;
          }
          // The clef goes where the caret is (the user, 2026-11-27): on the first event of its voice's
          // measure it is the measure's, as it always was; on a later one it is written before that
          // event, inside the measure (until then a clef could only change at a barline).
          if (caretId && (caret.eventIndex > 0 || first)) {
            const made = session.clefFrom(caretId, CLEFS[value]!);
            afterCommand(session);
            const where = `m${caret.measureIndex + 1}, staff ${caret.staffN}`;
            setNotice(first
              ? made === "removed" ? `the clef change before the first note is removed (${where})` : `clef ${made === "changed" ? "changed" : "set"} before the first note, after the staff's own (${where}) — the staff's own clef, chosen there again, takes it away`
              : made === "removed" ? `the clef change before this note is removed (${where})` : `clef ${made === "changed" ? "changed" : "set"} from this note on (${where}) — for the whole measure, put the caret on its first note`);
            return;
          }
          session.changeContext(caret.measureIndex, { clef: CLEFS[value]!, staffN: caret.staffN });
        }
        afterCommand(session);
        setNotice(`${kind} changed at m${caret.measureIndex + 1}${kind === "clef" ? ` (staff ${caret.staffN})` : ""}`);
      } catch (err) {
        setNotice(`${kind} change refused: ${err instanceof Error ? err.message : err}`);
      }
    },
    [session, caret, caretId, afterCommand],
  );

  const structural = useCallback(
    (op: "insert" | "delete" | "duplicate") => {
      if (!session) return;
      const b = block ?? blockFromSelection();
      const at = b ? b.measureFrom : caret?.measureIndex;
      const count = b ? b.measureTo - b.measureFrom + 1 : 1;
      if (at === undefined) {
        setNotice("place the caret or select a block first");
        return;
      }
      const staffWish = b ? b.staffFrom : caret?.staffN ?? 1;
      if (op === "insert") session.insertMeasures(at + count, count);
      else if (op === "delete") session.deleteMeasures(at, count);
      else session.duplicateMeasures(at, count);
      setBlock(null);
      setSelection([]);
      anchor.current = null;
      lastEntered.current = null;
      setNotice(op === "insert" ? `inserted ${count} empty measure(s) after m${at + count}` : op === "delete" ? `deleted m${at + 1}${count > 1 ? `–m${at + count}` : ""}` : `duplicated m${at + 1}${count > 1 ? `–m${at + count}` : ""}`);
      afterCommand(session);
      // Keep the flow going: the caret lands in the first NEW measure after
      // insert/duplicate, and on the PREVIOUS measure after delete — no
      // re-clicking to continue working (applies to buttons and numpad).
      const total = session.score.measures.length;
      let m = op === "delete" ? at - 1 : at + count;
      m = Math.max(0, Math.min(m, total - 1));
      let next: CaretPosition | null = null;
      if (total > 0) {
        const staves = session.index.stavesPerMeasure.get(m) ?? [];
        const s = staves.includes(staffWish) ? staffWish : staves[0] ?? 1;
        const layers = session.index.layersPerStaff.get(`${m}/${s}`) ?? [];
        const l = layers[0] ?? 1;
        if (session.index.eventsAt(m, s, l).length > 0) next = { measureIndex: m, staffN: s, layerN: l, eventIndex: 0 };
      }
      caretRef.current = next; // MIDI path reads this synchronously
      setCaret(next);
    },
    [session, block, caret, afterCommand, blockFromSelection],
  );

  /** Chord accidentals are per-note (an all-notes sharp is rarely meant):
   * for a chord target, open a picker near the glyph instead of applying. */
  const openAccidPicker = useCallback(
    (chordId: string, accid: "s" | "f" | "n" | "x" | "ff" | "respell"): boolean => {
      if (!session || session.index.byId.get(chordId)?.tag !== "chord") return false;
      const notes = session.chordNotes(chordId);
      if (notes.length === 0) return false;
      const r = document.querySelector(`g[id="${CSS.escape(chordId)}"]`)?.getBoundingClientRect();
      setAccidPick({ accid, chordId, notes, x: r ? r.left : window.innerWidth / 2, y: r ? r.bottom + 6 : window.innerHeight / 3 });
      return true;
    },
    [session],
  );

  /**
   * Open any file the registry knows: MEI directly (keeps its path), the
   * rest converted to MEI by the import that claims its extension
   * (host/formats.ts; the converters are @battuta/plugin-formats' since
   * slice 8b, and opening one of its extensions is what wakes it).
   * Converted documents carry NO path — a plain ctrl+s must never
   * overwrite the .musicxml/.abc/.krn source with MEI.
   */
  const openFile = useCallback(
    (filename: string, data: string | ArrayBuffer, path?: string) => {
      const text = typeof data === "string" ? data : undefined;
      const fmt = host.formats.detect(filename, text);
      if (fmt === null) {
        setNotice(`unsupported file type: ${filename}`);
        return;
      }
      if (fmt === "mei") {
        // A file is open ONCE (phase 12): the open dialog and a launch
        // argument focus the tab that has it — two tabs on one path each
        // saved over the other, the guard seeing only the last write.
        const already = path ? docsRef.current.find((d) => d.path === path) : undefined;
        if (already) {
          switchDocRef.current(already.id);
          setNotice(`${already.name} is already open`);
          return;
        }
        openXml(docNameFromPath(filename), text ?? new TextDecoder().decode(data as ArrayBuffer), path);
        return;
      }
      const label = host.formats.importInfo(fmt)?.label ?? fmt;
      setNotice(`converting ${label}…`);
      host.formats
        .importFile(fmt, typeof data === "string" ? { name: filename, text: data } : { name: filename, bytes: data })
        .then((mei) => {
          openXml(docNameFromPath(filename), mei);
          setNotice(`imported ${filename} (${label} → MEI)`);
        })
        .catch((e) => setError(`import failed: ${e instanceof Error ? e.message : e}`));
    },
    [openXml],
  );

  /** ctrl+o: native dialog in the shell, the hidden file input in browsers. */
  const openScore = useCallback(() => {
    if (onTablet()) {
      // The OS document picker. The score opens as a new tab, and its
      // first save puts it in battuta's folder (phase 10, M1).
      void tabletFiles()
        .then((t) => t.pickToImport(host.formats.openExtensions.get(), host.formats.binaryExtensions()))
        .then((picked) => {
          if (picked) openFile(picked.name, picked.contents);
        })
        .catch((e) => setNotice(`open failed: ${e}`));
      return;
    }
    const invoke = tauriInvoke();
    if (!invoke) {
      fileInputRef.current?.click();
      return;
    }
    // The dialog's filter and which files arrive as bytes come from the
    // registry — a plugin's declared import widens both before it loads.
    invoke("open_score", { dir: loadSettings().lastDir ?? null, exts: host.formats.openExtensions.get(), binaryExts: host.formats.binaryExtensions() })
      .then((r) => {
        const pair = r as [string, string] | null;
        if (!pair) return; // cancelled
        const [path, contents] = pair;
        rememberDir(path);
        // The shell base64-encodes a `binary` import's contents — see open_score.
        const fmt = host.formats.detect(path);
        if (fmt !== null && fmt !== "mei" && host.formats.readAs(fmt) === "bytes") {
          const bin = Uint8Array.from(atob(contents), (c) => c.charCodeAt(0));
          openFile(path, bin.buffer);
        } else openFile(path, contents, path);
      })
      .catch((e) => setNotice(`open failed: ${e}`));
  }, [openFile]);

  /** ctrl+s / ctrl+shift+s: silent save to the known path, else save-as
   * dialog (shell); browsers keep the download. */
  const saveActive = useCallback(
    (saveAs = false) => {
      if (!session || !active) return;
      const xml = session.saveDocument();
      // The state this save writes. An edit made while the write is out —
      // a quick key, a note from MIDI, the pen — is NOT in the file: the
      // tab is marked for what was written, so it stays unsaved (phase 12;
      // it was marked for the state at the moment the write returned).
      const written = session.editMark;
      const invoke = tauriInvoke();
      const markSaved = () => {
        savedMarks.current.set(active.id, written);
        setDocs((ds) => [...ds]); // re-render: the tab's dirty star clears
      };
      if (!invoke) {
        const blob = new Blob([xml], { type: "application/xml" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${active.name}.mei`;
        a.click();
        URL.revokeObjectURL(a.href);
        markSaved();
        setNotice(`downloaded ${active.name}.mei`);
        return;
      }
      if (onTablet() && saveAs) {
        // A tablet's save-as is a COPY sent out through the OS save sheet:
        // the tab keeps its file in battuta's folder (phase 10, M1).
        void tabletFiles()
          .then((t) => t.saveWithSheet(`${active.name}.mei`, xml))
          .then((done) => {
            if (done) setNotice(`saved a copy of ${active.name}.mei — this tab keeps its file in battuta's folder`);
          })
          .catch((e) => setNotice(`save failed: ${e}`));
        return;
      }
      if (onTablet() && !active.path) {
        // A first save on a tablet goes into battuta's folder under the
        // tab's name (never over a score already there); the folder view
        // renames it, and the tab follows.
        void tabletFiles()
          .then((t) => t.saveIntoFolder(active.name, xml))
          .then((path) => {
            recordMtime(path);
            const name = docNameFromPath(path);
            markSaved();
            setDocs((ds) => ds.map((d) => (d.id === active.id ? { ...d, path, name } : d)));
            setNotice(`saved ${name}.mei in battuta's folder — rename it there with ✎`);
          })
          .catch((e) => setNotice(`save failed: ${e}`));
        return;
      }
      /** The save-as dialog: the user names the file, which grants it. */
      const saveWithDialog = () =>
        invoke("save_score_as", { contents: xml, suggested: `${active.name}.mei`, dir: loadSettings().lastDir ?? null })
          .then((r) => {
            const path = r as string | null;
            if (!path) return; // cancelled
            rememberDir(path);
            recordMtime(path);
            const name = docNameFromPath(path);
            markSaved();
            setDocs((ds) => ds.map((d) => (d.id === active.id ? { ...d, path, name } : d)));
            setNotice(`saved ${path}`);
          })
          .catch((e) => setNotice(`save failed: ${e}`));
      if (!saveAs && active.path) {
        const path = active.path;
        const write = () =>
          invoke("save_score", { path, contents: xml })
            .then(() => {
              markSaved();
              recordMtime(path);
              setNotice(`saved ${shownPath(path)}`);
            })
            .catch((e) => {
              // The shell saves only where the user opened, saved or picked
              // (phase 12, slice 5): a tab holding another path — one a
              // session stored before the shell kept its record — names
              // its file again, once, in the dialog.
              if (String(e instanceof Error ? e.message : e).includes("not granted")) {
                setNotice(`choose where to save ${active.name}.mei — battuta saves unasked only to files and folders you opened in it`);
                return saveWithDialog();
              }
              setNotice(`save failed: ${e}`);
            });
        // External-change guard: the file may have been edited by another
        // program since it was opened/last saved — alert before clobbering.
        invoke("file_mtime", { path })
          .then((m) => {
            const known = diskMtimes.current.get(path);
            if (typeof m === "number" && known !== undefined && m !== known) {
              void confirmDialog(`"${shownPath(path)}" changed on disk since it was opened here.\n\nOverwrite the external changes?`).then((ok) => {
                if (ok) void write();
                else setNotice("save cancelled — the file changed on disk (save-as keeps both)");
              });
              return;
            }
            void write();
          })
          .catch(() => void write()); // mtime unavailable: save normally
        return;
      }
      void saveWithDialog();
    },
    [session, active, recordMtime],
  );
  const saveDoc = () => saveActive(false);
  /** A tablet's share sheet: the score, as MEI, to AirDrop, Mail, another app (phase 10). */
  const shareActive = () => {
    if (!session || !active) return;
    const name = `${active.name}.mei`;
    void tabletFiles()
      .then((t) => t.shareFile(name, session.saveDocument()))
      .then((sent) => sent && setNotice(`shared ${name}`))
      .catch((e) => setNotice(`share failed: ${e}`));
  };

  /** Write an export: download in browsers, native save dialog in the shell, the OS save sheet on a tablet. */
  const saveExport = useCallback((filename: string, data: string | Uint8Array, mime: string): Promise<void> => {
    if (onTablet()) return tabletFiles().then((t) => t.saveWithSheet(filename, data)).then(() => undefined);
    const invoke = tauriInvoke();
    if (!invoke) {
      const blob = new Blob([data as BlobPart], { type: mime });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
      return Promise.resolve();
    }
    const bytes = typeof data === "string" ? Array.from(new TextEncoder().encode(data)) : Array.from(data);
    return invoke("export_file", { bytes, suggested: filename, dir: loadSettings().lastDir ?? null }).then((r) => {
      const path = r as string | null;
      if (path) rememberDir(path);
    });
  }, []);

  /**
   * The SVG export: the App's ONE remaining internal registration in the
   * host's formats registry. Engraving is a host service — these pages
   * come from the render pool, not from a converter — so it stays here
   * while the five Verovio imports and the three Verovio exports are
   * @battuta/plugin-formats' since slice 8b.
   *
   * It reads the document through `host.query.mei()`, as a plugin must,
   * never through the App's own session: 8b's first attempt stopped on a
   * producer that had no document at all, because this rehearsal had
   * closed over the session and hidden the gap
   * (`packages/plugins/formats/POSTMORTEM-2026-09-16.md` §7.1).
   */
  const poolRef = useRef<RenderPool | null>(null);
  poolRef.current = pool;
  useEffect(() => {
    const registrations = [
      host.formats.register({ id: "svg", label: "SVG (pages)", ext: "svg", mime: "image/svg+xml" }, async () => {
        const mei = host.query.mei();
        if (mei === null) throw new Error("no document is open");
        const p = poolRef.current;
        if (!p) throw new Error("the renderer is not ready");
        const name = host.document.get()?.name || "score";
        // The page-view engraving, one file per page (1-based indices).
        const svgs: string[] = [];
        const count = await p.renderDocumentPages(mei, (i, svg) => {
          svgs[i - 1] = svg;
        });
        return { files: svgs.slice(0, count).map((svg, i) => ({ bytes: svg, filename: count > 1 ? `${name}-p${i + 1}.svg` : `${name}.svg` })) };
      }),
    ];
    return () => {
      for (const d of registrations) d.dispose();
    };
  }, []);

  const exportOptions = useStore(host.formats.exports);
  const openExtensions = useStore(host.formats.openExtensions);
  /** Run one export of the registry — the App owns the SAVE path, the registry who produces. */
  const runExport = useCallback(
    (id: string) => {
      const info = host.formats.infoOf(id);
      if (!info || !active) return;
      setNotice(`exporting ${info.label}…`);
      host.formats
        .produce(id)
        .then(async (payload) => {
          if ("files" in payload) {
            for (const f of payload.files) await saveExport(f.filename ?? `${active.name}.${info.ext}`, f.bytes, info.mime);
            setNotice(`exported ${payload.files.length} ${info.label} file${payload.files.length === 1 ? "" : "s"}`);
            return;
          }
          const name = payload.filename ?? `${active.name}.${info.ext}`;
          await saveExport(name, payload.bytes, info.mime);
          setNotice(`exported ${name}`);
        })
        .catch((e) => setError(`export failed: ${e instanceof Error ? e.message : e}`));
    },
    [active, saveExport],
  );

  /** ctrl+± and the loupe buttons step through the fixed zoom levels. */
  const zoomStep = useCallback(
    (dir: -1 | 1) => {
      setZoom((z) => {
        const at = ZOOM_LEVELS.reduce((best, lv, i) => (Math.abs(lv - z) < Math.abs(ZOOM_LEVELS[best]! - z) ? i : best), 0);
        return ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, at + dir))]!;
      });
    },
    [],
  );

  // --- Host bridges. Plugins see the document and the editor state
  // through read-only stores and mutate only through execute — one undo
  // step, the same afterCommand as every core edit. Their notices land in
  // the same toast.
  useEffect(() => {
    const d = host.notices.subscribe((n) => n && setNotice(n.text || null)); // "" = clear (a lane's successful commit)
    return () => d.dispose();
  }, []);
  useEffect(() => {
    // Snapshots, not the model: plugins get data, never CoreScore. Every
    // open tab in order (path and dirty marker included — a folder view
    // reads them here, never off the DOM), and the active one.
    const infoOf = (d: OpenDoc): DocumentInfo => ({
      id: `doc-${d.id}`,
      name: d.name,
      ...(d.path ? { path: d.path } : {}),
      dirty: d.session.editMark !== (savedMarks.current.get(d.id) ?? null),
      version: d.session.version,
      measureCount: d.session.score.measures.length,
      staffCount: d.session.staffCount,
      title: d.session.title(),
      tempo: d.session.tempo() ?? null,
    });
    host.documents.set(docs.map(infoOf));
    host.document.set(active && session ? infoOf(active) : null);
  }, [docs, session, version, activeId, active]);

  // The side panel area (host/slots.tsx) sits on the left, below the
  // header, and PUSHES the score right rather than covering it: the header's
  // measured height is published as a CSS variable the area's `top` reads,
  // and <main> takes a matching left margin while a side panel is up.
  const headerRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const publish = () => document.documentElement.style.setProperty("--battuta-header-h", `${el.getBoundingClientRect().bottom}px`);
    publish();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(publish) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const sidePanelUp = useStore(host.panels.panels).some((p) => p.side === "side");
  /** A phone: the side panel lies over the score instead of pushing it (host/slots.tsx). */
  const narrowScreen = useNarrowScreen();

  // The context bar (the status bar) publishes its height as the header
  // does — what stands on it (the bottom and side panels, the notices, the
  // page's foot) sits on the bar as it IS — and when its controls do not
  // fit one line (a tablet held upright: they wrapped, the bar grew and
  // covered the keyboard, 2026-10-20) the context controls fold into "⋯".
  // Measured, not a breakpoint: plugin items count, and a wider window
  // unfolds it again.
  const barRef = useRef<HTMLElement>(null);
  const [barFolded, setBarFolded] = useState(false);
  const [barMenu, setBarMenu] = useState(false);
  const barNeeds = useRef(0);
  const fitBar = useRef<() => void>(() => undefined);
  fitBar.current = () => {
    const el = barRef.current;
    if (!el) return;
    document.documentElement.style.setProperty("--battuta-bar-h", `${el.getBoundingClientRect().height}px`);
    if (!barFolded && el.scrollWidth > el.clientWidth + 1) {
      barNeeds.current = el.scrollWidth;
      setBarFolded(true);
    } else if (barFolded && el.clientWidth >= barNeeds.current) {
      setBarFolded(false);
      setBarMenu(false);
    }
  };
  useLayoutEffect(() => fitBar.current()); // every render: a plugin item may have come or gone
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => fitBar.current());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The workspace's opener and the LIVE external-change guard. A path a
  // plugin opens goes through the one open path (an already-open tab is
  // focused, an import converts, the mtime is recorded); a file open here
  // that changes on disk under any watched folder is noticed at once — the
  // save-time guard stays as the last line.
  const docsRef = useRef(docs);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const saveExportRef = useRef(saveExport);
  saveExportRef.current = saveExport;
  docsRef.current = docs;
  const switchDocRef = useRef(switchDoc);
  switchDocRef.current = switchDoc;
  const openFileRef = useRef(openFile);
  openFileRef.current = openFile;
  useEffect(() => {
    host.bindWorkspace({
      openDocument: async (path) => {
        const already = docsRef.current.find((d) => d.path === path);
        if (already) {
          switchDocRef.current(already.id);
          return;
        }
        const invoke = tauriInvoke();
        if (!invoke) throw new Error("the shell is required to open a path");
        const contents = (await invoke("workspace_read_file", { path, binaryExts: host.formats.binaryExtensions() })) as string;
        rememberDir(path);
        const fmt = host.formats.detect(path);
        if (fmt !== null && fmt !== "mei" && host.formats.readAs(fmt) === "bytes") openFileRef.current(path, Uint8Array.from(atob(contents), (c) => c.charCodeAt(0)).buffer);
        else openFileRef.current(path, contents, path);
      },
      // A rename in the workspace (the folder view's): a tab whose file —
      // or whose folder — moved keeps saving to where the file now is, a
      // renamed file's tab takes its new name, and the recorded mtimes
      // move too, so the external-change guard compares the same file.
      renamed: (from, to) => {
        const moved = (p: string): string | null => (p === from ? to : p.startsWith(`${from}/`) || p.startsWith(`${from}\\`) ? to + p.slice(from.length) : null);
        setDocs((ds) =>
          ds.map((d) => {
            const next = d.path ? moved(d.path) : null;
            if (next === null) return d;
            return { ...d, path: next, ...(d.path === from ? { name: docNameFromPath(next) } : {}) };
          }),
        );
        for (const [p, m] of [...diskMtimes.current]) {
          const next = moved(p);
          if (next === null) continue;
          diskMtimes.current.delete(p);
          diskMtimes.current.set(next, m);
        }
      },
    });
    const changes = host.workspace.onChange((e) => {
      // A file that is OPEN here and reports created or modified has
      // changed under us either way — macOS FSEvents keeps a recently
      // created file's "created" flag on every later event (folder-view
      // §7.6); only a removal is not an edit to compare against.
      if (e.kind === "removed") return;
      const doc = docsRef.current.find((d) => d.path === e.path);
      const invoke = tauriInvoke();
      if (!doc || !invoke) return;
      void invoke("file_mtime", { path: e.path })
        .then((m) => {
          const known = diskMtimes.current.get(e.path);
          if (typeof m === "number" && known !== undefined && m !== known) setNotice(`"${doc.name}" changed on disk — saving will ask before overwriting`);
        })
        .catch(() => undefined);
    });
    return () => {
      changes.dispose();
      host.bindWorkspace(null);
    };
  }, []);
  useEffect(() => {
    host.editor.set({ caret, selection, block, view, entryMode, entryDur, entryDots });
  }, [caret, selection, block, view, entryMode, entryDur, entryDots]);
  // ctx.setEntryLength (1.3.0): the input's note length, as a digit sets it.
  useEffect(() => {
    host.bindEntryLength((dur, dots) => {
      setEntryDur(dur);
      setEntryDots(dots);
    });
    return () => host.bindEntryLength(null);
  }, []);
  useEffect(() => {
    if (!session) {
      host.bindSession(null);
      return;
    }
    host.bindSession({
      execute: (cmd) => {
        session.execute(cmd);
        afterCommand(session);
        // A note a plugin wrote takes the caret (1.3.3, the stylus's notes and chords).
        const at = session.index.byId.get(writtenBy(cmd) ?? "");
        if (at) {
          lastEntered.current = null;
          setCaret({ measureIndex: at.measureIndex, staffN: at.staffN, layerN: at.layerN, eventIndex: at.eventIndex });
        }
      },
      pitchEventsIn: (block) => session.blockPitchEvents(block),
      blockOf: (ids) => blockOfEvents(session.index, ids),
      lyricAt: (id) => session.sylAt(id),
      harmAt: (id, kind) => session.harmAt(id, kind),
      wordsAt: (id, kind) => session.wordsAt(id, kind),
      eventIdAt: (caret) => session.index.eventIdAt(caret) ?? null,
      measureIds: () => session.score.measures.map((m) => m.attrs["xml:id"] ?? null),
      timemap: async () => {
        if (!pool) throw new Error("the renderer is not ready");
        const { xml, expand } = session.serializeForPlayback();
        const data = await pool.documentTimemap(xml, expand);
        if (data.error) throw new Error(data.error);
        const { error: _error, ...timemap } = data;
        // The e2e scripts read the timemap and the tie graph off this hook.
        if (testHooks()) (window as unknown as Record<string, unknown>).__PLAYBACK__ = { ...timemap, shaping: session.notationFacts() };
        return timemap;
      },
      notation: () => session.notationFacts(),
      mei: () => session.serializeForPageView(),
    });
    // The lanes' view of this document: the caret path and what sits on it.
    host.lanes.bind({
      caret: () => caretRef.current,
      eventAt: (pos) => {
        const id = session.index.eventIdAt(pos);
        if (!id) return null;
        const tag = session.index.byId.get(id)?.tag;
        return { id, kind: tag === "note" || tag === "chord" ? "note" : tag === "rest" ? "rest" : "other" };
      },
      step: (pos, dir) => (dir === 1 ? caretRight(session.index, session.score, pos) : caretLeft(session.index, session.score, pos)),
      setCaret: (pos) => {
        lastEntered.current = null;
        setCaret(pos);
      },
      leaveEntryMode: () => setEntryMode(false),
    });
    // No internal lanes left: lyrics went to a plugin in slice 5b and
    // harmony in slice 6, so every lane the editor offers is now a
    // manifest-declared one. What the App still owns is the ADAPTER above
    // — the caret path and what sits on it — which is the document's, not
    // any lane's.
    return () => {
      host.lanes.bind(null);
      host.bindSession(null);
    };
  }, [session, afterCommand, pool]);

  // Keyboard: navigation, selection, edits, undo/redo — as an ACTION TABLE.
  // Every branch of the old if-chain is a rule with an id (host/actions.ts),
  // in the old order, because the order is behaviour: a key may match
  // several rules and the first whose state condition holds wins. A
  // physical press walks the table; ctx.actions.run(id) walks the same
  // table without the key, so an input surface (the on-screen keyboard)
  // reaches exactly what a key reaches, under the same conditions.
  useEffect(() => {
    if (!session) {
      host.actions.install([]);
      return;
    }
    const hit = (id: string, e: KeyEvent) => keyMatches(keymap[id], e);
    // Either input serves every action: the run for event-shaped ones
    // (from a single-staff block when there is no shift-run), the block
    // for measure-shaped ones (bounding the shift-run when not dragged).
    const runOf = () => (selectionRef.current.length ? selectionRef.current : runFromBlock());
    const bselOf = () => blockRef.current ?? blockFromSelection();
    /** The event a mark applies to: the just-entered note in input mode, else the caret's. */
    const targetOf = () => (entryMode && lastEntered.current && session.index.byId.has(lastEntered.current) ? lastEntered.current : caretId);
    /**
     * The two ends of a span over a run — a slur, a hairpin, a pedal: its first and its last NOTE. Rests
     * at the edges of the selection are passed over, as the guide says of every span (until 2026-11-27
     * only a dragged block was trimmed, and a shift-run that ended on a pause was refused: the Album
     * campaign's bug 14). Null when the run does not reach from one note to another.
     */
    const spanEnds = (run: string[]): [string, string] | null => {
      const pitched = run.filter((id) => { const tag = session.index.byId.get(id)?.tag; return tag === "note" || tag === "chord"; });
      return pitched.length >= 2 ? [pitched[0]!, pitched[pitched.length - 1]!] : null;
    };
    /** The selection is a pair of ends in two different voices (another layer, or another staff). */
    const voicePair = (): boolean => {
      if (selection.length !== 2) return false;
      const a = session.index.byId.get(selection[0]!);
      const b = session.index.byId.get(selection[1]!);
      return !!a && !!b && (a.staffN !== b.staffN || a.layerN !== b.layerN);
    };
    /**
     * A hairpin's or a pedal's ends for a selected run: the run's own ends when such a span already
     * stands on them — it may start or end on a REST, where the note it was written on was deleted and
     * the span stayed (a mark of the moment), and the key has to reach it there — else the notes' ends.
     */
    const standingEnds = (tag: "hairpin" | "pedal", run: string[]): [string, string] | null => {
      const raw: [string, string] | null = run.length >= 2 ? [run[0]!, run[run.length - 1]!] : null;
      return raw && session.spanStands(tag, raw[0], raw[1]) ? raw : spanEnds(run);
    };
    /**
     * A hairpin's ends: where the selection starts and where it ends, A REST INCLUDED (the user, 2026-12-02, to
     * the second transcription round — 29 hairpins of op. 68 start or end under a rest: "many writer do that …
     * let's follow"). A slur joins notes and keeps to them (`spanEnds`); a hairpin covers time. A dragged box is
     * coarse and comes here trimmed to its notes already (`runFromBlock`): the rest is taken when it is selected
     * on purpose, event by event.
     */
    const hairpinEnds = (run: string[]): [string, string] | null => {
      if (run.length < 2 || run[0] === run[run.length - 1]) return null;
      const own: [string, string] = [run[0]!, run[run.length - 1]!];
      const stands = (e: [string, string]) => session.spanStands("hairpin", e[0], e[1]) || session.spanStands("hairpin", e[1], e[0]);
      if (stands(own)) return own;
      // …unless a hairpin already stands on the selection's NOTES (one written before, or meant to end on the
      // note): the key reaches that one — it is turned or taken away, not doubled by a second one to the rest
      const notes = spanEnds(run);
      return notes && stands(notes) ? notes : own;
    };
    /** The ends of the hairpin that stands on a selected run, whichever end was picked first — null when none does. */
    const hairpinOn = (run: string[]): [string, string] | null => {
      const ends = hairpinEnds(run);
      if (!ends) return null;
      return session.spanStands("hairpin", ends[0], ends[1]) ? ends : session.spanStands("hairpin", ends[1], ends[0]) ? [ends[1], ends[0]] : null;
    };
    /** alt+s, alt+t: the target note's open slur or tie, one step on. */
    const openArc = (kind: "slur" | "tie"): Outcome => {
      const key = kind === "slur" ? "alt+s" : "alt+t";
      try {
        const made = session.openArc(targetOf()!, kind);
        afterCommand(session);
        setNotice(
          made === "out" ? `an open ${kind}, from this note to the barline — ${key} again: arriving at this note from the barline`
          : made === "in" ? `an open ${kind}, arriving at this note from the barline — ${key} again: none`
          : `no open ${kind} on this note`,
        );
      } catch (err) {
        refused(`open ${kind}`, err);
      }
      return "handled";
    };
    const noSpan = (what: string): Outcome => {
      setNotice(`${what}: the selection has to reach from one note to another — this one holds a single note`);
      return "handled";
    };
    /** What an articulation key marks: a selected run of two or more, else the marks' one target. */
    const articTargets = (): string[] => {
      const run = runOf();
      if (run.length >= 2) return run;
      const one = targetOf();
      return one ? [one] : [];
    };
    /** Non-null below the caret gate; the rules above it never read it. */
    const c = caret as CaretPosition;
    const refused = (what: string, err: unknown) => setNotice(`${what} refused: ${err instanceof Error ? err.message : err}`);
    /** Single markings (tester round): try, re-render, clear the notice. */
    const markTry = (fn: () => void, what: string): Outcome => {
      try {
        fn();
        afterCommand(session);
        setNotice(null);
      } catch (err) {
        refused(what, err);
      }
      return "handled";
    };
    const entryNotice = "note input: a–g pitch · shift+A–G chord · 1–7 duration · esc exit · all keys under 🌣";
    const DUR: Record<string, string> = { "7": "1", "6": "2", "5": "4", "4": "8", "3": "16", "2": "32", "1": "64" };
    const PITCHES = ["a", "b", "c", "d", "e", "f", "g"] as const;
    const digitOf = (e: KeyEvent, range: string): string | undefined => new RegExp(`^(?:Digit|Numpad)([${range}])$`).exec(e.code)?.[1];

    // --- row-level navigation (DOM rows = engraved systems) ---
    /** Slots (staff, voice) of a measure, in traversal order. */
    const slotsOf = (mi: number): { staffN: number; layerN: number }[] => {
      const slots: { staffN: number; layerN: number }[] = [];
      for (const staffN of session.index.stavesPerMeasure.get(mi) ?? []) {
        for (const layerN of session.index.layersPerStaff.get(`${mi}/${staffN}`) ?? []) slots.push({ staffN, layerN });
      }
      return slots;
    };
    /** The caret's slot in the target measure, else the edge slot. */
    const nearSlot = (mi: number, edge: 1 | -1): { staffN: number; layerN: number } | undefined => {
      const slots = slotsOf(mi);
      return slots.find((s) => s.staffN === c.staffN && s.layerN === c.layerN) ?? (edge === 1 ? slots[0] : slots[slots.length - 1]);
    };
    const rowOfMeasure = (mi: number): Element | null => mainRef.current?.querySelector(`.tile[data-index="${mi}"]`)?.closest(".score-row") ?? null;
    const rowMeasures = (row: Element): number[] => [...row.querySelectorAll<HTMLElement>(".tile[data-index]")].map((t) => Number(t.dataset["index"]));
    /**
     * Cross to the adjacent engraved row: the measure under the caret's x,
     * nearest event. Slot: "edge" = top slot going down / bottom coming up
     * (the ↓/↑ text-editor continuation); "same" = keep the caret's
     * staff+voice when the target measure has it (PageUp/PageDown).
     */
    const lineJump = (dir: 1 | -1, pick: "edge" | "same"): CaretPosition | null => {
      const main = mainRef.current;
      const caretG = caretId ? main?.querySelector(`g[id="${CSS.escape(caretId)}"]`) : null;
      const anchorEl = caretG ?? main?.querySelector(`.tile[data-index="${c.measureIndex}"]`);
      const row = rowOfMeasure(c.measureIndex);
      const rows = main ? [...main.querySelectorAll(".score-row")] : [];
      const r = row ? rows.indexOf(row) : -1;
      const targetRow = r >= 0 ? rows[r + dir] : undefined;
      if (!targetRow || !anchorEl) return null;
      const x = anchorEl.getBoundingClientRect().left;
      let best: { m: number; d: number } | null = null;
      for (const t of targetRow.querySelectorAll<HTMLElement>(".tile[data-index]")) {
        const tr = t.getBoundingClientRect();
        const d = x >= tr.left && x <= tr.right ? 0 : Math.min(Math.abs(x - tr.left), Math.abs(x - tr.right));
        if (!best || d < best.d) best = { m: Number(t.dataset["index"]), d };
      }
      if (!best) return null;
      const slots = slotsOf(best.m);
      const slot = pick === "same" ? nearSlot(best.m, dir) : dir === 1 ? slots[0] : slots[slots.length - 1];
      if (!slot) return null;
      const events = session.index.eventsAt(best.m, slot.staffN, slot.layerN);
      if (!events.length) return null;
      // nearest event to the caret's x within the target measure
      let ei = 0;
      let bd = Infinity;
      events.forEach((id, i) => {
        const g = main?.querySelector(`g[id="${CSS.escape(id)}"]`);
        if (!g) return;
        const d = Math.abs(g.getBoundingClientRect().left - x);
        if (d < bd) {
          bd = d;
          ei = i;
        }
      });
      return { measureIndex: best.m, staffN: slot.staffN, layerN: slot.layerN, eventIndex: ei };
    };
    const moveCaret = (next: CaretPosition) => {
      anchor.current = null;
      setSelection([]);
      lastEntered.current = null; // caret moved
      setCaret(next);
    };
    /** alt+1..5 SETS fingering (same number again removes); with shift ADDS one more finger (chords, substitutions). */
    const fingerSet = (fing: string, add: boolean): Outcome => {
      const target = targetOf();
      if (!target) return "declined";
      try {
        session.toggleFing(target, fing, add);
        afterCommand(session);
        setNotice(null);
      } catch (err) {
        refused("fingering", err);
      }
      return "handled";
    };
    /** alt+6..0 = CHANGE of finger on the same note ("3-1"); needs a plain fingering to change from. */
    const fingerChange = (finger: string): Outcome => {
      const target = targetOf();
      if (!target) return "declined";
      const texts = session.fingAt(target);
      // On a note with several fingerings the change goes on the LAST of the stack — where the print
      // has it in every one of the twelve cases the Album campaign was refused (its bug 8).
      const last = texts[texts.length - 1];
      const single = last !== undefined ? /^([1-5])(?:-([1-5]))?$/.exec(last) : null;
      if (!single) {
        setNotice(`finger change refused: ${texts.length ? `"${last}" is not a finger a change starts from` : "set a starting finger first (alt+1..5)"}`);
        return "handled";
      }
      const [, from, to] = single;
      try {
        if (from === finger && !to) {
          setNotice("finger change refused: same finger as the start");
          return "handled";
        }
        const next = to === finger ? from! : `${from}-${finger}`; // the same key again: the change comes off
        if (texts.length === 1) session.toggleFing(target, next, false);
        else session.changeFing(target, last!, next);
        afterCommand(session);
      } catch (err) {
        refused("finger change", err);
      }
      return "handled";
    };
    const arrowNav = (dir: 1 | -1, extend: boolean): Outcome => {
      const next = dir === 1 ? caretRight(session.index, session.score, c) : caretLeft(session.index, session.score, c);
      if (!next) return "handled";
      if (extend) {
        if (!anchor.current) anchor.current = c;
        setSelection(eventRange(session.index, session.score, anchor.current, next));
      } else {
        anchor.current = null;
        setSelection([]);
      }
      lastEntered.current = null; // caret moved: post-entry modifiers follow it
      setCaret(next);
      return "handled";
    };
    /** alt+↑/↓ = step, alt+shift+↑/↓ = octave, on the edit targets. dir: musical, up = higher. */
    const transpose = (dir: 1 | -1, octave: boolean): Outcome => {
      // In input mode, with nothing selected, the note just entered — the target every mark key has
      // there (until 2026-11-27 these keys moved the caret's event, which after an entry is the NEXT one).
      const entered = entryMode && !selectionRef.current.length && !blockRef.current && lastEntered.current && session.index.byId.has(lastEntered.current) ? lastEntered.current : null;
      const ids = entered ? [entered] : editTargets();
      if (!ids.length) return "handled";
      octave ? session.transposeOctave(ids, dir) : session.transposeStep(ids, dir);
      afterCommand(session);
      return "handled";
    };
    /** Accidentals outside input mode (or with nothing just entered): on the edit targets, no notice. */
    const accidOnTargets = (accid: "s" | "f" | "n"): Outcome => {
      const ids = editTargets();
      if (!ids.length) return "declined";
      if (ids.length === 1 && openAccidPicker(ids[0]!, accid)) return "handled";
      session.toggleAccidental(ids, accid);
      afterCommand(session);
      return "handled";
    };

    const steps: ActionStep[] = [
      // The shortcut editor owns the keyboard — for plugins' run(id) too; so does the about box.
      gate(() => shortcutsOpen || aboutOpen),
      // --- system chords and numpad structure: no caret needed ---
      rule("undo", (e) => isMod(e) && e.key.toLowerCase() === "z" && !e.shiftKey, () => {
        if (session.stack.canUndo) {
          // A revert that throws leaves the command on its stack (phase 12): say so.
          try {
            session.undo();
            afterCommand(session);
          } catch (err) {
            refused("undo", err);
          }
        }
        return "handled";
      }),
      rule("redo", (e) => isMod(e) && ((e.key.toLowerCase() === "z" && e.shiftKey) || e.key.toLowerCase() === "y"), () => {
        if (session.stack.canRedo) {
          try {
            session.redo();
            afterCommand(session);
          } catch (err) {
            refused("redo", err);
          }
        }
        return "handled";
      }),
      rule("zoom.in", (e) => isMod(e) && (e.key === "+" || e.key === "="), () => (zoomStep(1), "handled")), // never the browser's page zoom
      rule("zoom.out", (e) => isMod(e) && e.key === "-", () => (zoomStep(-1), "handled")),
      rule("zoom.reset", (e) => isMod(e) && e.key === "0", () => (setZoom(DEFAULT_ZOOM), "handled")),
      rule("file.save", (e) => isMod(e) && e.key.toLowerCase() === "s" && !e.shiftKey, () => (saveActive(false), "handled")), // the browser's own save dialog must never win
      rule("file.saveAs", (e) => isMod(e) && e.key.toLowerCase() === "s" && e.shiftKey, () => (saveActive(true), "handled")),
      rule("file.open", (e) => isMod(e) && e.key.toLowerCase() === "o", () => (openScore(), "handled")),
      rule("clipboard.copy", (e) => isMod(e) && e.key.toLowerCase() === "c", () => {
        // Copy the block selection (falls back to the caret's measure×staff).
        const b = bselOf() ?? (caret ? normalizeBlock({ measureIndex: caret.measureIndex, staffN: caret.staffN }, { measureIndex: caret.measureIndex, staffN: caret.staffN }) : null);
        if (!b) return "declined";
        const frag = session.copyBlock(b);
        if (frag) {
          sharedClipboard = frag;
          setClipInfo(`${frag.measureCount}m × ${frag.staves.length}s`);
          setNotice(`copied ${frag.measureCount} measure(s) × ${frag.staves.length} staff/staves`);
          void navigator.clipboard?.writeText(fragmentToText(frag)).catch(() => undefined);
        }
        return "handled";
      }),
      rule("clipboard.paste", (e) => isMod(e) && e.key.toLowerCase() === "v", () => {
        // Replace-measures paste at the block corner or the caret.
        const bsel = bselOf();
        const target = bsel ? { measureIndex: bsel.measureFrom, staffN: bsel.staffFrom } : caret ? { measureIndex: caret.measureIndex, staffN: caret.staffN } : null;
        if (!target || !sharedClipboard) return "declined";
        const plan = session.planPaste(sharedClipboard, target.measureIndex, target.staffN);
        if (!plan.ok) {
          setNotice(`paste refused: ${plan.reason}`);
          return "handled";
        }
        const clip = sharedClipboard;
        const doPaste = () => {
          session.pasteReplace(clip, target.measureIndex, target.staffN);
          afterCommand(session);
          setNotice(plan.warnings.length ? `pasted (${plan.warnings.join("; ")})` : "pasted");
        };
        if (plan.warnings.length) {
          void confirmDialog(`Paste with differences?\n\n${plan.warnings.join("\n")}`).then((ok) => ok && doPaste());
          return "handled";
        }
        doPaste();
        return "handled";
      }),
      rule("contextBar", (e) => hit("contextBar", e), () => {
        const first = () => document.querySelector<HTMLSelectElement>("[data-statusbar] select.sbsel:not(:disabled)");
        // A folded bar keeps its selects behind "⋯": open it, then focus.
        if (!first() && document.querySelector("[data-bar-more]")) {
          document.querySelector<HTMLButtonElement>("[data-bar-more]")?.click();
          requestAnimationFrame(() => first()?.focus());
        } else first()?.focus();
        return "handled";
      }),
      // Numpad +/−/* — physical codes: layout-proof.
      rule("measure.insert", (e) => !isMod(e) && e.code === "NumpadAdd", () => (structural("insert"), "handled")),
      rule("measure.delete", (e) => !isMod(e) && e.code === "NumpadSubtract", () => (structural("delete"), "handled")),
      rule("measure.duplicate", (e) => !isMod(e) && e.code === "NumpadMultiply", () => (structural("duplicate"), "handled")),
      // Everything below needs a caret — plugin bindings included, as before.
      gate(() => !caret),
      // The pickers come FIRST among the caret's rules (2026-12-02): one that is open owns every plain key. They
      // stood below the note-input key, and `i` typed into the dynamics grid — the i of "rinf" — switched note
      // input on instead of reaching the grid (both albums' second round: "rinf can't be typed").
      // The picker owns the keyboard: letter (or number) picks the chord
      // note, anything else cancels.
      // The flip grid (k on a note with several things that take a side): ←/→ move the lit cell, enter or space
      // turns it, a digit turns that cell at once, k again turns the lit one (k k = the first, as k alone did), esc leaves.
      modal(() => !!flipPick, (e) => {
        e.preventDefault();
        const pick = flipPick!;
        const cells = session.flippable(pick.targetId);
        if (e.key === "Escape" || cells.length === 0) return setFlipPick(null);
        if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
          return setFlipPick({ ...pick, at: Math.max(0, Math.min(cells.length - 1, pick.at + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1))) });
        }
        if (/^[1-9]$/.test(e.key) && Number(e.key) <= cells.length) return applyFlipPick(cells[Number(e.key) - 1]!);
        if (e.key === "Enter" || e.key === " " || hit("flipPlace", e)) return applyFlipPick(cells[Math.min(pick.at, cells.length - 1)]!);
      }),
      modal(() => !!accidPick, (e) => {
        e.preventDefault();
        const pick = /^[1-9]$/.test(e.key) ? accidPick!.notes[Number(e.key) - 1] : /^[a-g]$/i.test(e.key) ? accidPick!.notes.find((n) => n.pname === e.key.toLowerCase()) : undefined;
        applyAccidPick(pick?.id ?? null);
      }),
      // One chord note by an octave (shift+J on a chord): the picker owns the keyboard — ←/→, a note's letter or
      // its number choose the note, ↑/↓ move it (each press one undo step), enter or esc leave.
      modal(() => !!octPick, (e) => {
        e.preventDefault();
        const pick = octPick!;
        const notes = session.chordNotes(pick.chordId);
        if (e.key === "Escape" || e.key === "Enter" || notes.length === 0) return setOctPick(null);
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") return setOctPick({ ...pick, at: Math.max(0, Math.min(notes.length - 1, pick.at + (e.key === "ArrowRight" ? 1 : -1))) });
        const named = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : /^[a-g]$/i.test(e.key) ? notes.findIndex((n) => n.pname === e.key.toLowerCase()) : -1;
        if (named >= 0 && named < notes.length) return setOctPick({ ...pick, at: named });
        if (e.key === "ArrowUp" || e.key === "ArrowDown") moveOctPick(e.key === "ArrowUp" ? 1 : -1);
        if (e.key === "s" || e.key === "S") staffOctPick();
      }),
      // The dynamics grid owns the keyboard while it is open: the arrows move the lit cell, enter or
      // space writes it, the dynamic's own letters jump to it (f f → ff), esc leaves.
      modal(() => !!dynPick, (e) => {
        e.preventDefault();
        const pick = dynPick!;
        if (e.key === "Escape") return setDynPick(null);
        if (e.key === "Enter" || e.key === " ") return writeDynamic(pick.targetId, GRID[pick.at]!);
        const side = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        const line = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (side || line) {
          // along its row, and no further than the row's ends; to the row above or below, as far along it as that row goes
          const row = gridRow(pick.at);
          const to = side ? pick.at + side : GRID_ROWS[row + line] === undefined ? pick.at : Math.min(GRID_ROWS[row + line]! + (pick.at - GRID_ROWS[row]!), gridRowEnd(row + line));
          if (to >= GRID_ROWS[side ? row : gridRow(to)]! && to <= gridRowEnd(side ? row : gridRow(to)) && to !== pick.at) setDynPick({ ...pick, at: to, typed: "" });
          return;
        }
        if (/^[a-z<>]$/i.test(e.key) && !e.altKey) {
          // what has been typed so far plus this letter — or this letter alone, when that names nothing
          // (the hairpins are typed as they look: < and > — and < > for the swell)
          const k = e.key.toLowerCase();
          const typed = [pick.typed + k, k].find((t) => GRID.some((d) => d.startsWith(t)));
          if (typed) setDynPick({ ...pick, typed, at: GRID.includes(typed) ? GRID.indexOf(typed) : GRID.findIndex((d) => d.startsWith(typed)) });
        }
      }),

      // --- note input mode: letters enter, digits set duration ---
      // Insert toggles input mode in both directions (i only enters; inside
      // the mode "i" stays available to future bindings). NumLock off makes
      // numpad-0 arrive as key "Insert" (code Numpad0): in input mode that
      // key means REST (below), not mode toggle.
      rule("entry.toggle", (e) => e.key === "Insert" && !isMod(e) && !(entryMode && e.code === "Numpad0"), () => {
        setEntryMode(!entryMode);
        setNotice(entryMode ? null : entryNotice);
        return "handled";
      }),
      rule("inputMode", (e) => hit("inputMode", e) && !isMod(e), () => {
        setEntryMode(true);
        setNotice(entryNotice);
        return "handled";
      }, { when: () => !entryMode }),

      // A text lane (harmony, lyrics) owns the keyboard while it is open —
      // the host's protocol (host/lanes.tsx): Escape and the lane's advance
      // keys commit, arrows commit and step, Backspace, Tab for a
      // suggestion, and the characters the lane admits.
      host.lanes.modalStep(),

      rule("slurDoubleSharp", (e) => hit("slurDoubleSharp", e) && !isMod(e), () => {
        // With a selection: slur between its ends. On a single target:
        // DOUBLE SHARP — shift+s, mirroring plain s (tester ask).
        const run = runOf();
        if (run.length >= 2) {
          const ends = spanEnds(run);
          if (!ends) return noSpan("slur");
          try {
            session.toggleSlur(ends[0], ends[1]);
            afterCommand(session);
            setNotice("slur toggled");
          } catch (err) {
            refused("slur", err);
          }
          return "handled";
        }
        const target = targetOf();
        if (!target) return "handled";
        try {
          if (openAccidPicker(target, "x")) return "handled";
          session.toggleAccidental([target], "x");
          afterCommand(session);
          setNotice(null);
        } catch (err) {
          refused("double sharp", err);
        }
        return "handled";
      }),
      // DOUBLE FLAT — shift+v, as shift+s is the double sharp (the second transcription round, 2026-12-02:
      // Concone prints two, and the app could only reach one by respelling).
      rule("doubleFlat", (e) => hit("doubleFlat", e) && !isMod(e), () => {
        const target = targetOf();
        if (!target) return "handled";
        try {
          if (openAccidPicker(target, "ff")) return "handled";
          session.toggleAccidental([target], "ff");
          afterCommand(session);
          setNotice(null);
        } catch (err) {
          refused("double flat", err);
        }
        return "handled";
      }),
      // Single markings (tester round). Same target rule as the dot.
      // marcato: the accent key SHIFTED · staccatissimo: the staccato key
      // shifted · tenuto: "=" · simile slash: the ù/' key replaces one beat.
      // The five articulations take a RUN when one is selected — the guide's selection page: runs are
      // what an articulation applies to — as one mark for all of it; else the marks' one target.
      ...(
        [
          ["marcato", "marc"],
          ["staccatissimo", "stacciss"],
          ["tenuto", "ten"],
        ] as [string, string][]
      ).map(([id, artic]) => rule(id, (e) => hit(id, e) && !isMod(e) && !e.altKey, () => markTry(() => session.toggleArtic(articTargets(), artic), id), { when: () => articTargets().length > 0 })),
      ...(
        [
          ["fermata", (t: string) => session.toggleMark(t, "fermata"), "fermata"],
          ["coda", (t: string) => session.toggleMark(t, "coda"), "coda"],
          ["simile", (t: string) => session.simile(t), "simile"],
        ] as [string, (t: string) => void, string][]
      ).map(([id, fn, what]) => rule(id, (e) => hit(id, e) && !isMod(e) && !e.altKey, () => markTry(() => fn(targetOf()!), what), { when: () => !!targetOf() })),
      // k: the marks of the target that take a side of the staff change sides — its fingerings, else its
      // fermata, else its dynamic. y: breath mark → caesura → none, after the target.
      // (2026-12-02; the user: "we can add a grid if they are multiple marks".) ONE thing with a side — a bare
      // note's stem, a lone fermata — turns at once. Several open a grid that asks which: until then the key always
      // took the fingering first, and nothing else on a fingered note could be turned. A slur, a tuplet's number
      // and a stem are in it too; the stems of a selected run turn together.
      rule("flipPlace", (e) => hit("flipPlace", e) && !isMod(e) && !e.altKey, () => {
        const target = targetOf()!;
        const also = runOf().filter((id) => id !== target);
        try {
          // (inside the try: what the note offers is asked of the part of core that loads after startup, and
          // a key pressed before it has arrived is refused with a notice like any other)
          const cells = session.flippable(target);
          if (cells.length > 1) {
            const r = document.querySelector(`g[id="${CSS.escape(target)}"]`)?.getBoundingClientRect();
            setFlipPick({ targetId: target, also, at: 0, x: r ? r.left : window.innerWidth / 2, y: r ? r.bottom + 8 : window.innerHeight / 3 });
            setNotice("which one turns? ←/→ and enter, its number, or a click — k again turns the first");
            return "handled";
          }
          const said = session.flipPlace(target, cells[0]?.kind, also);
          afterCommand(session);
          setNotice(said);
        } catch (err) {
          refused("flip", err);
        }
        return "handled";
      }, { when: () => !!targetOf() }),
      rule("breath", (e) => hit("breath", e) && !isMod(e) && !e.altKey, () => {
        try {
          const made = session.cycleBreath(targetOf()!);
          afterCommand(session);
          setNotice(made === "breath" ? "breath mark after the note" : made === "caesura" ? "caesura after the note" : "breath mark removed");
        } catch (err) {
          refused("breath mark", err);
        }
        return "handled";
      }, { when: () => !!targetOf() }),
      // measure repeats: shift on the same key cycles content → % → %% → empty at the caret's voice
      rule("measureRepeat", (e) => hit("measureRepeat", e) && !isMod(e) && !e.altKey, () => markTry(() => session.measureRepeat(c), "measure repeat")),
      // attack intensity (I — plain i toggles note input): a dynam cycling sf → sfz → rinf → rfz → off
      rule("intensity", (e) => hit("intensity", e) && !isMod(e) && !e.altKey, () => markTry(() => session.cycleDynam(targetOf()!, ["sf", "sfz", "rinf", "rfz"]), "intensity"), { when: () => !!targetOf() }),
      // one key circles the five ornaments: arpeggio (chords) → tremolo → trill → mordent → turn → off
      // Two events of DIFFERENT voices selected — a click, a shift-click on another voice or staff — is a pair of
      // ends. On it the ornament key writes ONE arpeggio through both (a chord split between two voices, a sign
      // through both hands), and the tie key a tie from one voice to the other (the Held list, lifted 2026-11-27).
      rule("ornament", (e) => hit("ornament", e) && !isMod(e) && !e.altKey, () => {
        try {
          const made = session.toggleArpegAcross(selection);
          afterCommand(session);
          setNotice(made === "set" ? "one arpeggio through both — the same again takes it away" : "arpeggio removed");
        } catch (err) {
          refused("arpeggio", err);
        }
        return "handled";
      }, { when: () => voicePair() }),
      rule("ornament", (e) => hit("ornament", e) && !isMod(e) && !e.altKey, () => markTry(() => session.cycleOrnament(targetOf()!), "ornament"), { when: () => !!targetOf() }),
      rule("tie", (e) => hit("tie", e) && !isMod(e), () => {
        try {
          const made = session.toggleVoiceTie(selection[0]!, selection[1]!);
          afterCommand(session);
          setNotice(made === "tied" ? "tied from one voice to the other — the same again unties" : "untied");
        } catch (err) {
          refused("tie", err);
        }
        return "handled";
      }, { when: () => voicePair() }),
      // shift+L on a selection: a line from its first note to its last (a <gliss>, which Verovio draws) — solid, then
      // dotted, then wavy, then none. The two may be in different voices or staves.
      rule("line", (e) => hit("line", e) && !isMod(e), () => {
        const ends = spanEnds(runOf());
        if (!ends) {
          setNotice("line: select the two notes it runs between — a click, then a shift-click, in any voices");
          return "handled";
        }
        try {
          const made = session.cycleLine(ends[0], ends[1]);
          afterCommand(session);
          setNotice(made ? `line: ${made} (solid → dotted → wavy → none)` : "line removed");
        } catch (err) {
          refused("line", err);
        }
        return "handled";
      }),
      // shift+W: the accidental of the target's ornament. shift+H: a fermata over the barline, on the measure's last
      // note. z: the bracket beside a chord (one finger, one hand). The Held list, lifted 2026-11-27.
      rule("ornamentAccid", (e) => hit("ornamentAccid", e) && !isMod(e) && !e.altKey, () => {
        try {
          const said = session.cycleOrnamentAccid(targetOf()!);
          afterCommand(session);
          setNotice(said);
        } catch (err) {
          refused("ornament accidental", err);
        }
        return "handled";
      }, { when: () => !!targetOf() }),
      rule("barlineFermata", (e) => hit("barlineFermata", e) && !isMod(e) && !e.altKey, () => {
        try {
          const made = session.barlineFermata(targetOf()!);
          afterCommand(session);
          setNotice(made === "set" ? "fermata over the barline" : "the fermata over the barline is removed");
        } catch (err) {
          refused("fermata", err);
        }
        return "handled";
      }, { when: () => !!targetOf() }),
      rule("bracket", (e) => hit("bracket", e) && !isMod(e) && !e.altKey, () => {
        try {
          const said = session.cycleBracket(targetOf()!);
          afterCommand(session);
          setNotice(said);
        } catch (err) {
          refused("bracket", err);
        }
        return "handled";
      }, { when: () => !!targetOf() }),
      // q with a run selected: the direction on its FIRST event gets a dashed line to its last ("cresc. - - -");
      // the same selection again takes the line away, another end moves it. The words come first (the lane).
      rule("extender", (e) => hit("extender", e) && !isMod(e) && !e.altKey, () => {
        const run = runOf();
        if (run.length < 2) {
          setNotice("dashed line after a direction: select from the note the words stand on to the note where the line ends");
          return "handled";
        }
        try {
          const made = session.dirExtender(run[0]!, run[run.length - 1]!);
          afterCommand(session);
          setNotice(made === "removed" ? "the direction's dashed line is removed (its words stay)" : made === "moved" ? "the direction's dashed line ends on this note now" : "a dashed line from the direction to this note — the same selection and q again removes it");
        } catch (err) {
          refused("dashed line", err);
        }
        return "handled";
      }),
      // shift+J on a chord: ONE of its notes by an octave (the octave keys move the whole chord). Opens the
      // picker above; on a single note it says which keys move that.
      rule("chordNoteOctave", (e) => hit("chordNoteOctave", e) && !isMod(e) && !e.altKey, () => {
        const target = targetOf()!;
        if (session.index.byId.get(target)?.tag !== "chord") {
          setNotice("one note of a chord: this is not a chord — alt+shift+↑/↓ moves a single note by an octave, alt+b draws notes on the other staff");
          return "handled";
        }
        const r = document.querySelector(`g[id="${CSS.escape(target)}"]`)?.getBoundingClientRect();
        setOctPick({ chordId: target, at: 0, x: r ? r.left : window.innerWidth / 2, y: r ? r.bottom + 6 : window.innerHeight / 3 });
        return "handled";
      }, { when: () => !!targetOf() }),
      // shift+K: the target's fingerings in a ROW — "131" over a mordent, one finger for each note of the
      // ornament — or stacked again. In a row, the add key (alt+shift+1…5) writes at its end and may repeat.
      rule("fingerRow", (e) => hit("fingerRow", e) && !isMod(e) && !e.altKey, () => {
        try {
          const made = session.fingerRow(targetOf()!);
          afterCommand(session);
          setNotice(made === "row" ? `fingers in a row: ${session.fingAt(targetOf()!).join("")} — alt+shift+1…5 adds at its end; shift+K again stacks them` : "fingers stacked again, one above the other");
        } catch (err) {
          refused("fingers in a row", err);
        }
        return "handled";
      }, { when: () => !!targetOf() }),
      // ")": the editor's sign on what is selected. A hairpin selected from end to end — the selection that
      // makes one, or takes it off — is drawn DASHED, and solid again (the user, 2026-11-27: "we can use the
      // classical lform=\"dashed\"": the print's parentheses round a hairpin are not drawn by the engraver).
      // Else: parentheses on the target's written accidentals, or on its dynamic.
      rule("parentheses", (e) => hit("parentheses", e) && !isMod(e) && !e.altKey, () => {
        try {
          const hairpin = hairpinOn(runOf());
          if (hairpin) {
            const made = session.editorialHairpin(hairpin[0], hairpin[1]);
            afterCommand(session);
            setNotice(made === "dashed" ? "the hairpin is dashed: the editor's, not the composer's — ) again draws it solid" : "the hairpin is solid again");
          } else {
            const said = session.toggleEnclose(targetOf()!);
            afterCommand(session);
            setNotice(said);
          }
        } catch (err) {
          refused("parentheses", err);
        }
        return "handled";
      }, { when: () => !!targetOf() || !!hairpinOn(runOf()) }),
      // alt+s, alt+t: a slur or a tie OPEN at one end, on the target note (the user, 2026-11-27) — out to its
      // measure's barline, then in from the barline, then none. What print sets where a repeat or an ending
      // cuts the curve: the arc that leaves a first ending, the arc that arrives in a second.
      rule("openSlur", (e) => hit("openSlur", e) && !isMod(e), () => openArc("slur"), { when: () => !!targetOf() }),
      rule("openTie", (e) => hit("openTie", e) && !isMod(e), () => openArc("tie"), { when: () => !!targetOf() }),
      rule("tie", (e) => hit("tie", e) && !isMod(e), () => {
        const run = runOf();
        if (run.length >= 2) {
          // Multi-measure tie: the selected run becomes one tie chain
          // (i/m/t), one undo step; same selection again unties it.
          // rests at the edges of the selection are passed over, as for every span
          const pitched = (id: string) => { const tag = session.index.byId.get(id)?.tag; return tag === "note" || tag === "chord"; };
          let from = 0;
          let to = run.length - 1;
          while (from <= to && !pitched(run[from]!)) from++;
          while (to >= from && !pitched(run[to]!)) to--;
          if (to - from < 1) return noSpan("tie");
          try {
            session.tieChain(run.slice(from, to + 1));
            afterCommand(session);
            setNotice("tie chain toggled");
          } catch (err) {
            refused("tie", err);
          }
          return "handled";
        }
        // Tie the note (or chord) back to its predecessor — ACROSS the
        // barline when it opens the measure (same gesture everywhere); only
        // with no previous note or chord at all (piece start, rest before)
        // does it tie forward. A chord ties every pitch the two share.
        const applyTo = targetOf();
        if (!applyTo) return "declined";
        const ref = session.index.byId.get(applyTo);
        const prevId = ref
          ? ref.eventIndex > 0
            ? session.index.eventsAt(ref.measureIndex, ref.staffN, ref.layerN)[ref.eventIndex - 1]
            : session.index.eventsAt(ref.measureIndex - 1, ref.staffN, ref.layerN).at(-1)
          : undefined;
        try {
          const prevTag = prevId ? session.index.byId.get(prevId)?.tag : undefined;
          session.toggleTie(prevId && (prevTag === "note" || prevTag === "chord") ? prevId : applyTo);
          afterCommand(session);
        } catch (err) {
          refused("tie", err);
        }
        return "handled";
      }),
      // shift+M on two neighbouring notes: the SECOND becomes a small note AFTER the first — the close of a
      // trill, at a measure's end too, where the grace key (m) has no note to lean the first on. Plain →
      // slashed → a note again; its time goes to the note before it and comes back.
      rule("afterNote", (e) => hit("afterNote", e) && !isMod(e) && !e.altKey, () => {
        const run = runOf();
        if (run.length !== 2) {
          setNotice("small note after a note: select the two — the note, and the one after it that is to be small (a click, then shift+→)");
          return "handled";
        }
        try {
          const made = session.afterGrace(run[0]!, run[1]!);
          afterCommand(session);
          setNotice(made === "plain" ? "a small note after the first — its time is the first note's now; shift+M again: slashed" : made === "slashed" ? "the small note is slashed — again: a note of its own length" : "a note again: it has its time back");
        } catch (err) {
          refused("small note after a note", err);
        }
        return "handled";
      }),
      rule("merge", (e) => hit("merge", e) && !isMod(e), () => {
        // Two selected notes: same pitch still merges; DIFFERENT pitches
        // cycle the first into a grace note — acciaccatura → appoggiatura
        // → none — folding its time into the second (tester ask). Either
        // may be a chord (the Album campaign's bug 6: a grace before a
        // chord, a grace chord — pairs this key refused): two chords of the
        // same pitches merge as before, anything else is the grace cycle.
        // A pair with a grace in it is cycled whatever the pitches — a grace
        // moved onto its main note's pitch must not be merged into it, nor a
        // note into the grace of the same pitch it is about to join.
        const run = runOf();
        if (run.length !== 2) return "fallthrough";
        const [aId, bId] = [run[0]!, run[1]!];
        const a = session.index.byId.get(aId);
        const b = session.index.byId.get(bId);
        const pitched = (r: typeof a) => r?.tag === "note" || r?.tag === "chord";
        if (!(a && b && pitched(a) && pitched(b) && a.staffN === b.staffN && a.layerN === b.layerN)) return "fallthrough";
        try {
          const pick = (rid: string) => {
            const m = session.score.measures[session.index.byId.get(rid)!.measureIndex]!;
            const walk = (e2: import("@battuta/core").CoreElement): import("@battuta/core").CoreElement | null => {
              if (e2.attrs["xml:id"] === rid) return e2;
              for (const ch of e2.children) if (typeof ch !== "string") { const r = walk(ch); if (r) return r; }
              return null;
            };
            return walk(m);
          };
          /** The written pitches of a note or a chord, as one comparable string. */
          const pitchesOf = (el: import("@battuta/core").CoreElement | null): string =>
            !el ? "" : (el.tag === "chord" ? el.children.filter((c): c is import("@battuta/core").CoreElement => typeof c !== "string" && c.tag === "note") : [el])
              .map((n) => `${n.attrs["pname"]}${n.attrs["oct"]}`).sort().join(" ");
          const na = pick(aId);
          const nb = pick(bId);
          // (a grace on either side is never merged: two small notes of one pitch are a group of two)
          const samePitch = !!na && !!nb && na.tag === nb.tag && pitchesOf(na) === pitchesOf(nb) && !na.attrs["grace"] && !nb.attrs["grace"];
          if (samePitch) session.mergeWithNext(aId);
          else session.toggleGrace(aId, bId);
          afterCommand(session);
          setNotice(null);
        } catch (err) {
          refused("grace/merge", err);
        }
        return "handled";
      }),
      // shift+t: 3 selected notes -> triplet, 6 -> sextuplet; a selection
      // inside a tuplet unwraps it (freed time <-> rests after). ONE event —
      // selected, or the caret's with nothing selected — becomes a triplet
      // filling its own time, and the input's length its members': the next
      // three keys fill it (the Album campaign's bug 5: a triplet could not
      // be entered on a measure's last beat).
      rule("tuplet", (e) => hit("tuplet", e) && !isMod(e), () => {
        try {
          // a selection or a dragged block's run first (the count decides); the caret's event only with neither
          const run = runOf();
          const made = session.toggleTuplet(run.length ? run : caretId ? [caretId] : []);
          if (made.member && entryMode) {
            setEntryDur(made.member);
            setEntryDots(0);
          }
          afterCommand(session);
          setNotice(null);
        } catch (err) {
          refused("tuplet", err);
        }
        return "handled";
      }, { when: () => runOf().length >= 1 || !!caretId }),
      // Pedal line over the selection: down at the first note, up at the last; the same selection removes it.
      rule("pedal", (e) => hit("pedal", e) && !isMod(e), () => {
        const ends = standingEnds("pedal", runOf());
        if (!ends) return noSpan("pedal");
        try {
          session.togglePedal(ends[0], ends[1]);
          afterCommand(session);
          setNotice("pedal toggled");
        } catch (err) {
          refused("pedal", err);
        }
        return "handled";
      }, { when: () => runOf().length >= 2 }),
      // The pedal key on ONE note (the user, 2026-11-27): the sign on that note alone — Ped. → ✱Ped. → ✱ →
      // none. A "Ped." with no printed release, the print's "Ped. Ped.", the change on one chord. (Until the
      // Album campaign's bug 12 the key did nothing here and said nothing.)
      rule("pedal", (e) => hit("pedal", e) && !isMod(e), () => {
        const target = targetOf();
        if (!target) {
          setNotice("pedal: put the caret on a note for a Ped. on that note alone, or select from the note where it goes down to the note where it comes up");
          return "handled";
        }
        try {
          const made = session.pedalSign(target);
          afterCommand(session);
          setNotice(
            made === "down" ? "Ped. on this note, no release — shift+P again: the pedal change ✱Ped."
            : made === "bounce" ? "✱Ped.: the pedal change on this note — again: the release ✱ alone"
            : made === "up" ? "✱: the release alone on this note — again: none"
            : "no pedal sign on this note",
          );
        } catch (err) {
          refused("pedal", err);
        }
        return "handled";
      }),
      // shift+G on a block spanning staves: group symbol cycle none -> brace -> bracket.
      rule("staffGroup", (e) => e.shiftKey && !isMod(e) && !e.altKey && hit("staffGroup", e), () => {
        const bsel = bselOf()!;
        try {
          const state = session.cycleStaffGroup(bsel.staffFrom, bsel.staffTo);
          afterCommand(session);
          setNotice(`staves ${bsel.staffFrom}–${bsel.staffTo}: ${state === "none" ? "ungrouped" : `grouped with a ${state}`} (page view draws the symbol)`);
        } catch (err) {
          refused("staff group", err);
        }
        return "handled";
      }, { when: () => { const b = bselOf(); return !entryMode && !!b && b.staffTo > b.staffFrom; } }),
      // shift+1..9 toggles that volta number on the block's bracket — mixes
      // like [1, 2][3] build up number by number; removing the last number
      // removes the bracket. Barlines renormalize across the group.
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
        rule(`volta.${n}`, (e) => e.shiftKey && !isMod(e) && !e.altKey && e.code === `Digit${n}`, () => {
          const bsel = bselOf()!;
          try {
            session.toggleVolta(bsel.measureFrom, bsel.measureTo, n);
            afterCommand(session);
            setNotice(`volta ${n} toggled on m${bsel.measureFrom + 1}–m${bsel.measureTo + 1}`);
          } catch (err) {
            refused("volta", err);
          }
          return "handled";
        }, { when: () => !entryMode && !!bselOf() }),
      ),
      // alt+r, INPUT MODE INCLUDED (plain r keeps entering rests): a block
      // selection gets 𝄆 𝄇 around it; without a selection the caret's
      // measure gets an END repeat 𝄇 — playback loops it back to the last
      // 𝄆, or the top of the piece.
      rule("repeatBarlines", (e) => hit("repeatBarlines", e) && !isMod(e), () => {
        const bsel = bselOf();
        try {
          if (bsel) {
            session.toggleRepeat(bsel.measureFrom, bsel.measureTo);
            afterCommand(session);
            const over = session.replacedBarline === "dbl" ? "double" : session.replacedBarline === "end" ? "final" : null;
            setNotice(`repeat toggled around m${bsel.measureFrom + 1}–m${bsel.measureTo + 1} (𝄆 𝄇)${over ? ` — 𝄇 in place of the ${over} barline at m${bsel.measureTo + 1} (undo brings it back)` : ""}`);
          } else {
            const on = session.toggleEndRepeat(c.measureIndex);
            afterCommand(session);
            const took = session.replacedBarline === "dbl" ? "double" : session.replacedBarline === "end" ? "final" : null;
            setNotice(on ? `end repeat 𝄇 at m${c.measureIndex + 1}${took ? ` — in place of the ${took} barline (undo brings it back; alt+r again leaves a single one)` : " — playback loops from the last 𝄆 or the top"}` : `end repeat removed at m${c.measureIndex + 1}`);
          }
        } catch (err) {
          refused("repeat", err);
        }
        return "handled";
      }),
      // alt+l: the right barline of the caret's measure (the block's last, with a block): single →
      // double → final → single. A repeat sign there is alt+r's.
      // alt+l: ONE cycle through every barline the key writes (the user, 2026-11-27: "cycle between the options") —
      // the measure's own, double then final, as it always was; then, with the caret past the measure's first note
      // (and no block), a barline INSIDE the measure before that note, on every staff, double then final; then none.
      rule("barline", (e) => hit("barline", e) && !isMod(e), () => {
        const block = bselOf();
        const at = block?.measureTo ?? c.measureIndex;
        try {
          const made = session.cycleBarlines(at, !block && caretId && c.eventIndex > 0 ? caretId : null);
          afterCommand(session);
          const form = made.form === "dbl" ? "double" : made.form === "end" ? "final" : "single";
          setNotice(
            made.where === "inside"
              ? made.form
                ? `a ${form} barline inside m${at + 1}, before this note, on every staff`
                : `the barline inside m${at + 1} is removed`
              : `m${at + 1} ends with a ${form} barline${made.inside ? ` (no barline inside the measure here: ${made.inside})` : ""}`,
          );
        } catch (err) {
          refused("barline", err);
        }
        return "handled";
      }),
      // alt+c: the caret's measure cut to what is entered in it — a pickup
      // (the rests all voices share at its start) or a short close (those
      // at its end) — or, a short measure, filled out again.
      rule("shortMeasure", (e) => hit("shortMeasure", e) && !isMod(e), () => {
        try {
          const made = session.toggleShortMeasure(c.measureIndex, caretId ?? undefined);
          afterCommand(session);
          // a bar the print splits in two is one bar: say that the two now share a number
          const n = (at: number) => session.score.measures[at]?.attrs["n"];
          const half = made === "full" || n(c.measureIndex) === undefined ? 0 : n(c.measureIndex - 1) === n(c.measureIndex) ? -1 : n(c.measureIndex + 1) === n(c.measureIndex) ? 1 : 0;
          const one = half ? ` With the short measure ${half < 0 ? "before" : "after"} it, it fills one measure: the two are one bar, number ${n(c.measureIndex)}.` : "";
          setNotice(
            made === "pickup" ? `m${c.measureIndex + 1} is a pickup: the rests before it are gone${c.measureIndex === 0 ? ", and it is measure 0" : ""} — alt+c fills it out again.${one}`
            : made === "close" ? `m${c.measureIndex + 1} is a short measure: the rests after it are gone — alt+c fills it out again.${one}`
            : `m${c.measureIndex + 1} is a full measure again`,
          );
        } catch (err) {
          refused("short measure", err);
        }
        return "handled";
      }),
      // With a block of notes selected, "p" cycles a hairpin over it: none
      // -> crescendo -> decrescendo -> none (single-note "p" still cycles
      // p/f dynamics, below).
      rule("dynamics", (e) => hit("dynamics", e) && !isMod(e), () => {
        const ends = hairpinEnds(runOf());
        if (!ends) return noSpan("hairpin");
        try {
          session.cycleHairpin(ends[0], ends[1]);
          afterCommand(session);
          setNotice("hairpin: none → < → > → none");
        } catch (err) {
          refused("hairpin", err);
        }
        return "handled";
      }, { when: () => runOf().length >= 2 }),
      // alt+b on a selection that spans TWO STAVES — a click on a note, a shift-click on a note of the
      // other staff — is the cross-staff gesture (the user, 2026-11-27): the first note's voice, from it
      // as far as the other reaches in time, is drawn on the other staff and beamed across; nothing
      // moves between voices. The same again brings them home. (Until then this gesture auto-beamed the
      // measures; any selection on ONE staff, or the caret alone, still does — for every staff.)
      rule("beam", (e) => hit("beam", e) && !isMod(e), () => {
        try {
          const r = session.crossStaff(selection[0]!, selection[1]!);
          afterCommand(session);
          const what = `${r.count} note${r.count === 1 ? "" : "s"}${r.rests ? ` and ${r.rests} rest${r.rests === 1 ? "" : "s"}` : ""}`;
          setNotice(r.made === "across" ? `${what} drawn on staff ${r.staffN} and beamed across (still in this voice) — the same again brings ${r.count + r.rests === 1 ? "it" : "them"} home` : `${what} back on ${r.count + r.rests === 1 ? "its" : "their"} own staff`);
        } catch (err) {
          refused("cross-staff", err);
        }
        return "handled";
      }, { when: () => selection.length === 2 && session.index.byId.get(selection[0]!) !== undefined && session.index.byId.get(selection[1]!) !== undefined && session.index.byId.get(selection[0]!)!.staffN !== session.index.byId.get(selection[1]!)!.staffN }),
      // alt+b on a selection in ONE voice — in one measure, or reaching over ONE barline into the next
      // (the user's gesture "A", 2026-12-02; until then such a selection beamed both measures by the
      // meter): those notes under one beam, whatever the meter's groups (the second round: 22 lessons
      // beam otherwise). Any other selection, and the caret alone, still beam their measures by the
      // meter — which is also what takes a hand-made beam away again.
      rule("beam", (e) => hit("beam", e) && !isMod(e), () => {
        try {
          const { count, over } = session.joinBeam(selection);
          afterCommand(session);
          setNotice(over
            ? `${count} notes under one beam over the barline — edit view draws each measure's part, page view the one beam; it stays until the rhythm of either measure changes, or alt+b with nothing selected beams a measure by the meter again`
            : `${count} notes under one beam — it stays until the measure's rhythm changes, or alt+b with nothing selected beams the measure by the meter again`);
        } catch (err) {
          refused("beam", err);
        }
        return "handled";
      }, { when: () => { const at = selection.map((id) => session.index.byId.get(id)); const ms = at.map((r) => r?.measureIndex ?? NaN); return at.length >= 2 && at.every((r) => r && r.staffN === at[0]!.staffN && r.layerN === at[0]!.layerN) && Math.max(...ms) - Math.min(...ms) <= 1; } }),
      // alt+shift+b: the beam ends before the caret's note.
      rule("breakBeam", (e) => hit("breakBeam", e) && !isMod(e), () => {
        try {
          const [left, right] = session.breakBeam(caretId!);
          afterCommand(session);
          const side = (n: number) => (n > 1 ? `a beam of ${n}` : "a single note");
          setNotice(`the beam is broken before this note: ${side(left)}, then ${side(right)} — alt+b on a selection joins notes again`);
        } catch (err) {
          refused("break beam", err);
        }
        return "handled";
      }, { when: () => !!caretId }),
      // alt+b: auto-beam the caret's measure (or every measure the
      // selection touches) — the meter's groups (beam.ts).
      rule("beam", (e) => hit("beam", e) && !isMod(e), () => {
        const measures = selection.length
          ? [...new Set(selection.map((id) => session.index.byId.get(id)?.measureIndex).filter((m): m is number => m !== undefined))]
          : [c.measureIndex];
        if (!measures.length) {
          setNotice("place the caret or select notes first");
          return "handled";
        }
        try {
          session.autoBeam(measures);
          afterCommand(session);
          setNotice(`auto-beamed ${measures.length > 1 ? `${measures.length} measures` : `m${measures[0]! + 1}`} by the meter`);
        } catch (err) {
          refused("beam", err);
        }
        return "handled";
      }),
      // Fingering: physical-key match so AZERTY's shifted digit row works identically.
      ...[1, 2, 3, 4, 5].flatMap((n) => [
        rule(`finger.${n}`, (e) => e.altKey && !isMod(e) && !e.shiftKey && digitOf(e, "1-5") === String(n), () => fingerSet(String(n), false)),
        rule(`finger.add.${n}`, (e) => e.altKey && !isMod(e) && e.shiftKey && digitOf(e, "1-5") === String(n), () => fingerSet(String(n), true)),
      ]),
      // alt+6..0 = change of finger: the second half of the digit row maps to the new finger (6→1 … 0→5).
      ...[1, 2, 3, 4, 5].map((n) => rule(`fingerChange.${n}`, (e) => e.altKey && !isMod(e) && digitOf(e, "6-90") === (n === 5 ? "0" : String(n + 5)), () => fingerChange(String(n)))),

      // --- input mode: a fresh duration starts plain; letters enter at the caret ---
      rule("edit.escape", (e) => e.key === "Escape" && !isMod(e), () => {
        setEntryMode(false);
        setNotice(null);
        return "handled";
      }, { when: () => entryMode, preventDefault: false }),
      // Layout-independence: digits are matched by PHYSICAL key (e.code) too
      // — the fallback only unshifted, so QWERTY's shift+1 ("!") stays free.
      ...[1, 2, 3, 4, 5, 6, 7].map((n) =>
        rule(`duration.${n}`, (e) => !isMod(e) && (e.key === String(n) || (!e.shiftKey && digitOf(e, "1-7") === String(n))), () => {
          setEntryDur(DUR[String(n)]!);
          setEntryDots(0); // a fresh duration starts plain: dot it deliberately
          return "handled";
        }, { when: () => entryMode }),
      ),
      ...PITCHES.map((p) =>
        rule(`pitch.${p}`, (e) => !isMod(e) && e.key === p && !e.altKey, () => {
          enterAtCaret({ kind: "note", pname: p, oct: nearestOctave(p, c) });
          return "handled";
        }, { when: () => entryMode }),
      ),
      ...PITCHES.map((p) =>
        rule(`chord.${p}`, (e) => !isMod(e) && e.key === p.toUpperCase(), () => {
          const applyTo = targetOf()!;
          try {
            // above the event's top note: a chord is typed from its bass upward (the pitch near the caret only when there is none to stand on)
            const chordId = session.addChordNote(applyTo, p, session.octaveAbove(applyTo, p) ?? nearestOctave(p, c));
            if (chordId && lastEntered.current) lastEntered.current = chordId;
            afterCommand(session);
          } catch (err) {
            refused("chord", err);
          }
          return "handled";
        }, { when: () => entryMode && !!targetOf() }),
      ),
      // Numpad 0 = rest: the numpad digits already set durations, so 0 completes the row (alt+numpad-0 stays the finger-change key).
      rule("rest", (e) => !isMod(e) && (hit("rest", e) || (e.code === "Numpad0" && !e.shiftKey && !e.altKey)), () => {
        enterAtCaret({ kind: "rest" });
        return "handled";
      }, { when: () => entryMode }),
      ...(["sharp", "flat", "natural"] as const).map((id) =>
        rule(id, (e) => !isMod(e) && hit(id, e), () => {
          const applyTo = targetOf()!;
          const accid: "s" | "f" | "n" = id === "flat" ? "f" : id === "sharp" ? "s" : "n";
          if (openAccidPicker(applyTo, accid)) return "handled";
          session.toggleAccidental([applyTo], accid);
          afterCommand(session);
          return "handled";
        }, { when: () => entryMode && !!targetOf() }),
      ),
      // The target is the marks' one — the note just entered in input mode, else the caret's — in
      // either mode, as the guide says and as marcato, tenuto and the fermata always did (until
      // 2026-11-27 these two and the dynamics cycle answered in input mode only).
      ...(["staccato", "accent"] as const).map((id) =>
        rule(id, (e) => !isMod(e) && hit(id, e), () => markTry(() => session.toggleArtic(articTargets(), id === "staccato" ? "stacc" : "acc"), id), { when: () => articTargets().length > 0 }),
      ),
      // Dynamics: plain "p" cycles none -> p -> f -> none (layout-proof; alt+f/p kept as a secondary).
      rule("dynamics", (e) => hit("dynamics", e) && !isMod(e), () => markTry(() => session.cycleDynam(targetOf()!), "dynamics"), { when: () => !!targetOf() }),
      // alt+p: the dynamics grid, on the marks' target, in either mode (the user, 2026-11-27). It was
      // `dynamic.p` — a p, in input mode only, by a rule with no row in the keymap.
      rule("dynamicsGrid", (e) => hit("dynamicsGrid", e) && !isMod(e), () => {
        const targetId = targetOf()!;
        const r = document.querySelector(`g[id="${CSS.escape(targetId)}"]`)?.getBoundingClientRect();
        const has = session.dynamAt(targetId);
        setDynPick({ targetId, x: r ? r.left : window.innerWidth / 2, y: r ? r.bottom + 8 : window.innerHeight / 3, at: Math.max(0, DYNAMICS.indexOf(has ?? "mf")), typed: "" });
        return "handled";
      }, { when: () => !!targetOf() }),
      ...(["f"] as const).map((d) =>
        rule(`dynamic.${d}`, (e) => !isMod(e) && e.altKey && e.key === d, () => {
          session.setDynam(targetOf()!, d); // one dynamic on a note, the last to come
          afterCommand(session);
          return "handled";
        }, { when: () => entryMode && !!targetOf() }),
      ),

      // Dot: "." (QWERTY) or ":" (AZERTY's dedicated unshifted key). Always
      // applies to a real event — the just-entered note, or the note/rest at
      // the caret. Subsequent entries inherit the resulting dot state.
      rule("dot", (e) => !isMod(e) && (hit("dot", e) || (e.code === "NumpadDecimal" && !e.altKey)), () => {
        const target = targetOf();
        if (!target) return "declined";
        try {
          const result = session.toggleDot(target);
          if (entryMode) {
            lastEntered.current = result.id;
            setEntryDots(result.dots);
          }
          afterCommand(session);
          setNotice(null);
        } catch (err) {
          refused("dot", err);
        }
        return "handled";
      }),
      // merge with next / split in half — same-pitch cleanup for AMT output.
      ...(["merge", "split"] as const).map((id) =>
        rule(id, (e) => hit(id, e) && !isMod(e), () => {
          const target = targetOf();
          if (!target) return "declined";
          try {
            if (id === "merge") session.mergeWithNext(target);
            else session.splitInHalf(target);
            afterCommand(session);
            setNotice(null);
          } catch (err) {
            refused(id, err);
          }
          return "handled";
        }),
      ),
      // alt+←/→ shortens/lengthens the duration — same target rule as the dot.
      ...([["duration.shorter", "ArrowLeft", -1], ["duration.longer", "ArrowRight", 1]] as [string, string, 1 | -1][]).map(([id, key, dir]) =>
        rule(id, (e) => e.key === key && e.altKey, () => {
          const target = targetOf();
          if (!target) return "declined";
          try {
            const r = session.changeDurationStep(target, dir);
            if (entryMode) {
              setEntryDur(r.dur);
              setEntryDots(r.dots);
            }
            afterCommand(session);
            setNotice(null);
          } catch (err) {
            refused("duration", err);
          }
          return "handled";
        }),
      ),

      // --- navigation ---
      // Start / end of the current row, like a text editor line.
      ...([["nav.home", "Home", 1], ["nav.end", "End", -1]] as [string, string, 1 | -1][]).map(([id, key, edge]) =>
        rule(id, (e) => e.key === key && !isMod(e), () => {
          const row = rowOfMeasure(c.measureIndex);
          const list = row ? rowMeasures(row) : [];
          const mi = edge === 1 ? list[0] : list[list.length - 1];
          if (mi === undefined) return "handled";
          const slot = nearSlot(mi, edge);
          if (!slot) return "handled";
          const events = session.index.eventsAt(mi, slot.staffN, slot.layerN);
          if (!events.length) return "handled";
          moveCaret({ measureIndex: mi, staffN: slot.staffN, layerN: slot.layerN, eventIndex: edge === 1 ? 0 : events.length - 1 });
          return "handled";
        }),
      ),
      // Previous / next row, keeping the caret's staff and voice when the landing measure has them.
      ...([["nav.pageUp", "PageUp", -1], ["nav.pageDown", "PageDown", 1]] as [string, string, 1 | -1][]).map(([id, key, dir]) =>
        rule(id, (e) => e.key === key && !isMod(e), () => {
          const next = lineJump(dir, "same");
          if (next) moveCaret(next);
          return "handled";
        }),
      ),
      rule("nav.left", (e) => e.key === "ArrowLeft" && !e.shiftKey, () => arrowNav(-1, false)),
      rule("nav.right", (e) => e.key === "ArrowRight" && !e.shiftKey, () => arrowNav(1, false)),
      rule("select.left", (e) => e.key === "ArrowLeft" && e.shiftKey, () => arrowNav(-1, true)),
      rule("select.right", (e) => e.key === "ArrowRight" && e.shiftKey, () => arrowNav(1, true)),
      // ↑/↓: out of (staff, voice) slots in this measure, continue to the
      // adjacent LINE like a text editor. With alt: transpose (musical direction).
      rule("transpose.up", (e) => e.key === "ArrowUp" && e.altKey && !e.shiftKey, () => transpose(1, false)),
      rule("transpose.down", (e) => e.key === "ArrowDown" && e.altKey && !e.shiftKey, () => transpose(-1, false)),
      rule("transpose.octaveUp", (e) => e.key === "ArrowUp" && e.altKey && e.shiftKey, () => transpose(1, true)),
      rule("transpose.octaveDown", (e) => e.key === "ArrowDown" && e.altKey && e.shiftKey, () => transpose(-1, true)),
      ...([["nav.up", "ArrowUp", -1], ["nav.down", "ArrowDown", 1]] as [string, string, 1 | -1][]).map(([id, key, dir]) =>
        rule(id, (e) => e.key === key && !e.altKey, () => {
          const next = caretVertical(session.index, c, dir) ?? lineJump(dir, "edge");
          if (next) moveCaret(next);
          return "handled";
        }),
      ),
      // Accidentals with nothing just entered: on the edit targets.
      ...(["sharp", "flat", "natural"] as const).map((id) => rule(id, (e) => hit(id, e), () => accidOnTargets(id === "flat" ? "f" : id === "sharp" ? "s" : "n"), { preventDefault: false })),
      // u: hide or show a rest — a <space> in the file, time that passes and is not drawn (a second voice
      // that sings for part of a measure). The rest just entered in input mode, else the caret's; or every
      // rest of a selected run, as one.
      rule("hideRest", (e) => hit("hideRest", e) && !isMod(e), () => {
        const run = runOf();
        const one = targetOf();
        const ids = run.length >= 2 ? run : one ? [one] : [];
        try {
          // no rest among them: the same key hides the NUMBER of the tuplets these notes stand in (2026-12-02)
          if (!ids.some((id) => /^(rest|space|mRest|mSpace)$/.test(session.index.byId.get(id)?.tag ?? ""))) {
            const r = session.tupletNumber(ids);
            afterCommand(session);
            const what = r.count === 1 ? "the tuplet's number" : `the numbers of ${r.count} tuplets`;
            setNotice(r.made === "hidden" ? `${what} hidden (and the bracket with it) — the same key shows it again` : `${what} shown`);
            return "handled";
          }
          const made = session.toggleSpace(ids);
          afterCommand(session);
          setNotice(made === "hidden" ? "rest hidden — it still counts its time; edit view shows it faint, page view and the file do not draw it" : "rest shown");
        } catch (err) {
          refused("hide", err);
        }
        return "handled";
      }, { when: () => runOf().length >= 2 || !!targetOf() }),
      // j: ONE note under its other name, the same key — the note just entered in input mode, else the
      // one selected or the caret's; on a chord the picker asks which note, as for an accidental.
      rule("respell", (e) => hit("respell", e) && !isMod(e), () => {
        const entered = entryMode ? targetOf() : null;
        const ids = entered ? [entered] : editTargets();
        if (ids.length !== 1) {
          setNotice("respell: one note at a time");
          return "handled";
        }
        if (openAccidPicker(ids[0]!, "respell")) return "handled";
        try {
          const said = session.respell(ids[0]!);
          afterCommand(session);
          setNotice(`respelled ${said}`);
        } catch (err) {
          refused("respell", err);
        }
        return "handled";
      }),
      // Backspace erases BACKWARD like a text editor: the previous event
      // becomes a rest and the caret moves onto it. (With a selection it
      // deletes the selection, same as Delete.)
      rule("edit.backspace", (e) => e.key === "Backspace", () => {
        if (selection.length === 0) {
          const prev = caretLeft(session.index, session.score, c);
          if (!prev) return "handled";
          const prevId = session.index.eventIdAt(prev);
          const ref = prevId ? session.index.byId.get(prevId) : undefined;
          if (ref && (ref.tag === "note" || ref.tag === "chord")) {
            session.deleteToRests([prevId!]);
            afterCommand(session);
          }
          anchor.current = null;
          lastEntered.current = null; // caret moved
          setCaret(prev); // steps back even over rests, like a cursor
          return "handled";
        }
        const ids = editTargets();
        if (!ids.length) return "handled";
        session.deleteToRests(ids);
        afterCommand(session);
        return "handled";
      }),
      rule("edit.delete", (e) => e.key === "Delete", () => {
        const ids = editTargets();
        if (!ids.length) return "handled";
        session.deleteToRests(ids);
        afterCommand(session);
        return "handled";
      }),
      rule("edit.escape", (e) => e.key === "Escape", () => {
        anchor.current = null;
        setSelection([]);
        setBlock(null);
        return "handled";
      }, { preventDefault: false }),
    ];
    // Plugin bindings are the last resort for a key, and plugin commands for
    // an id no core rule has — both through the registry, after the same gates.
    host.actions.install(steps);

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      host.actions.dispatchKey(e);
      host.keyPressed({ key: e.key, code: e.code, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey, action: host.actions.lastKeyAction });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session, caret, block, editTargets, afterCommand, entryMode, caretId, enterAtCaret, nearestOctave, structural, selection, accidPick, dynPick, octPick, flipPick, applyFlipPick, applyAccidPick, moveOctPick, staffOctPick, writeDynamic, openAccidPicker, saveActive, openScore, zoomStep, keymap, shortcutsOpen, aboutOpen, runFromBlock, blockFromSelection, activeId]);

  // --- MIDI entry: note-ons enter at the caret while input mode is active;
  // keys held together build a CHORD (like MuseScore). The devices belong
  // to the host's MIDI service (Web MIDI or the shell bridge, deduped,
  // hot-plugged); this is the entry path listening to its note stream.
  // The indicator counts hardware only — virtual inputs (the on-screen
  // piano, the e2e hook) are not "a device connected".
  const midiInputs = useStore(host.midi.inputs);
  const midiDevices = useMemo(() => midiInputs.filter((p) => !p.virtual).map((p) => p.name), [midiInputs]);
  const [midiPanel, setMidiPanel] = useState(false);
  const [zoomPanel, setZoomPanel] = useState(false);
  const heldNotes = useRef(new Set<number>());
  const entryModeRef = useRef(entryMode);
  entryModeRef.current = entryMode;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  // MIDI events arrive faster than React re-renders (real playing sends
  // note-ons milliseconds apart), so the whole MIDI path works off refs and
  // the session's synchronously-updated index — never render-fresh closures.
  const caretRef = useRef(caret);
  caretRef.current = caret;
  const entryDurRef = useRef(entryDur);
  entryDurRef.current = entryDur;
  const entryDotsRef = useRef(entryDots);
  entryDotsRef.current = entryDots;


  const midiNoteOn = useCallback(
    (midiNote: number) => {
      const s = sessionRef.current;
      if (!s) return;
      if (!entryModeRef.current) {
        setNotice("MIDI note received — press i (input mode) to enter notes with your keyboard");
        return;
      }
      const wasHeld = heldNotes.current.size > 0;
      heldNotes.current.add(midiNote);
      // Spelled where it lands: under one flat, B♭ is a plain B and B is B♮.
      if (wasHeld && lastEntered.current && s.index.byId.has(lastEntered.current)) {
        // Another key is still down: stack onto the held note as a chord.
        // Promotion assigns the chord a NEW id — retarget through it, or the
        // third pitch would fall back to a fresh entry at the caret.
        const { pname, oct, accid } = s.spellMidi(midiNote, lastEntered.current, true);
        try {
          const chordId = s.addChordNote(lastEntered.current, pname, oct, accid, true);
          if (chordId) lastEntered.current = chordId;
          afterCommand(s);
        } catch (err) {
          setNotice(`chord refused: ${err instanceof Error ? err.message : err}`);
        }
      } else {
        // Enter WITHOUT advancing: the caret moves when all keys release,
        // so every pitch of the chord lands on the same event. Target is
        // resolved from the session at event time (race-free).
        const pos = caretRef.current;
        const targetId = pos ? s.index.eventIdAt(pos) : undefined;
        if (!targetId) {
          setNotice("nothing at the caret to enter into");
          return;
        }
        const { pname, oct, accid } = s.spellMidi(midiNote, targetId);
        try {
          const entered = s.enterEvent(targetId, {
            kind: "note",
            pname,
            oct,
            ...(accid && { accid }),
            dur: entryDurRef.current,
            ...(entryDotsRef.current > 0 && { dots: entryDotsRef.current }),
          }, true); // the sign is the app's spelling of the key played, not one somebody pressed
          lastEntered.current = entered;
          afterCommand(s);
          midiAdvancePending.current = true;
          setNotice(null);
        } catch (err) {
          setNotice(`entry refused: ${err instanceof Error ? err.message : err}`);
        }
      }
    },
    [afterCommand],
  );
  const midiNoteOnRef = useRef(midiNoteOn);
  midiNoteOnRef.current = midiNoteOn;
  const midiAdvancePending = useRef(false);
  const midiNoteOff = useCallback(
    (midiNote: number) => {
      heldNotes.current.delete(midiNote);
      // Last key released: NOW the caret advances past the finished chord.
      // caretRef updates synchronously so an immediate next note-on already
      // sees the advanced position, before React commits.
      if (heldNotes.current.size === 0 && midiAdvancePending.current) {
        midiAdvancePending.current = false;
        const s = sessionRef.current;
        const pos = caretRef.current;
        if (s && pos) {
          // The next event — or, at the end of the score, a new measure to write into (the user, 2026-11-05).
          const { caret: next, grew } = s.advanceAfterEntry(pos);
          if (grew) afterCommand(s);
          caretRef.current = next;
          setCaret(next);
        }
      }
    },
    [afterCommand],
  );

  useEffect(() => host.midi.start(), []);
  useEffect(() => {
    const d = host.midi.onNote((ev) => (ev.on ? midiNoteOnRef.current(ev.note) : midiNoteOff(ev.note)));
    return () => d.dispose();
  }, [midiNoteOff]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // The e2e scripts: notes through a virtual input (so they take the
    // service's path), the device list through the service's test seam.
    const e2e = host.midi.registerInput("e2e");
    (window as unknown as Record<string, unknown>).__MIDI_NOTE__ = (n: number, on = true) => (on ? e2e.noteOn(n) : e2e.noteOff(n));
    (window as unknown as Record<string, unknown>).__MIDI_DEVS__ = (names: string[]) => host.midi.injectDevices(names);
    return () => e2e.dispose();
  }, []);

  /** Resolve a pointer event to a (measure, staff) position for block drags. */
  const staffPosFromPoint = useCallback(
    (target: globalThis.Element, x: number, y: number): { measureIndex: number; staffN: number } | null => {
      if (!session) return null;
      // 1. an event glyph under the pointer knows its staff
      let g = target.closest("g[id]");
      while (g) {
        const ref = session.index.byId.get(g.id);
        if (ref) return { measureIndex: ref.measureIndex, staffN: ref.staffN };
        const staffRef = session.staffRefById.get(g.id);
        if (staffRef) return staffRef;
        g = g.parentElement?.closest("g[id]") ?? null;
      }
      // 2. otherwise: the tile gives the measure; nearest staff bbox gives n
      const tile = target.closest(".tile") as HTMLElement | null;
      if (!tile) return null;
      const measureIndex = Number(tile.dataset["index"]);
      let best: { staffN: number; d: number } | null = null;
      for (const staffEl of tile.querySelectorAll("g.staff[id]")) {
        const ref = session.staffRefById.get(staffEl.id);
        if (!ref) continue;
        const r = staffEl.getBoundingClientRect();
        const d = Math.abs(y - (r.top + r.height / 2)) + Math.abs(x - Math.max(r.left, Math.min(x, r.right)));
        if (!best || d < best.d) best = { staffN: ref.staffN, d };
      }
      return best ? { measureIndex, staffN: best.staffN } : null;
    },
    [session],
  );

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.shiftKey) return;
    dragAnchor.current = staffPosFromPoint(e.target as globalThis.Element, e.clientX, e.clientY);
    dragging.current = false;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragAnchor.current || e.buttons !== 1) return;
    const pos = staffPosFromPoint(e.target as globalThis.Element, e.clientX, e.clientY);
    if (!pos) return;
    if (!dragging.current && (pos.measureIndex !== dragAnchor.current.measureIndex || pos.staffN !== dragAnchor.current.staffN)) {
      dragging.current = true;
    }
    if (dragging.current) setBlock(normalizeBlock(dragAnchor.current, pos));
  };

  const onPointerUp = () => {
    dragAnchor.current = null;
    // A completed drag suppresses the click-to-caret that follows it.
    setTimeout(() => {
      dragging.current = false;
    }, 0);
  };

  // Click: nearest ancestor g[id] that the event index knows (chords resolve
  // to the chord id even when a child note is hit). If the hit lands on a
  // non-event glyph (slur, barline, staff line), fall back to the closest
  // event bbox in the same tile. Shift-click extends.
  const onClick = (e: React.MouseEvent) => {
    if (!session) return;
    if (dragging.current) return; // block drag, not a caret click
    if (block && !e.shiftKey) setBlock(null);
    let g = (e.target as globalThis.Element).closest("g[id]");
    while (g && !session.index.byId.has(g.id)) g = g.parentElement?.closest("g[id]") ?? null;
    if (!g) {
      const tile = (e.target as globalThis.Element).closest(".tile");
      if (!tile) return;
      let best: { el: globalThis.Element; d: number } | null = null;
      // A half note's head, and a whole note's, is not painted in its middle: a click there meets nothing and comes
      // here. The head whose box holds the point IS the note clicked — asked before the nearest box below, which
      // counts a stem into its distance and so reached for another voice's note on the same beat (the third
      // transcription round, 2026-12-05: a tie between two voices was refused, the click having landed elsewhere).
      for (const head of tile.querySelectorAll("g.notehead")) {
        const r = head.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) continue;
        let owner = head.closest("g[id]");
        while (owner && !session.index.byId.has(owner.id)) owner = owner.parentElement?.closest("g[id]") ?? null;
        const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
        if (owner && (!best || d < best.d)) best = { el: owner, d };
      }
      if (!best) {
        for (const cand of tile.querySelectorAll("g[id]")) {
          if (!session.index.byId.has(cand.id)) continue;
          const r = cand.getBoundingClientRect();
          const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
          if (!best || d < best.d) best = { el: cand, d };
        }
      }
      if (!best || best.d > 60) return;
      g = best.el;
    }
    const ref = session.index.byId.get(g.id)!;
    const pos: CaretPosition = { measureIndex: ref.measureIndex, staffN: ref.staffN, layerN: ref.layerN, eventIndex: ref.eventIndex };
    if (e.shiftKey && anchor.current) {
      const run = eventRange(session.index, session.score, anchor.current, pos);
      if (run.length) setSelection(run);
      else {
        // Cross-staff/voice shift-click: an ENDPOINT PAIR — enough for the
        // spans that legitimately cross staves (slur, hairpin).
        const a = session.index.eventIdAt(anchor.current);
        const b = session.index.eventIdAt(pos);
        setSelection(a && b && a !== b ? [a, b] : []);
      }
    } else {
      anchor.current = pos;
      setSelection([]);
    }
    lastEntered.current = null; // caret moved: post-entry modifiers follow it
    setAccidPick(null);
    setCaret(pos);
  };

  // Caret overlay: project the caret's model position onto its SVG bbox.
  useEffect(() => {
    const main = mainRef.current;
    if (!main || !caretId) {
      setCaretRect(null);
      return;
    }
    const g = main.querySelector(`g[id="${CSS.escape(caretId)}"]`);
    if (!g) {
      setCaretRect(null);
      // The caret landed in a virtualized (unrendered) tile: scroll to its
      // placeholder so the observer renders it — the caret follows on the
      // next layout tick. (lastScrolledCaret stays unset: the g branch
      // finishes the follow once the element exists.)
      if (caret && caretId !== lastScrolledCaret.current) {
        main.querySelector(`.tile[data-index="${caret.measureIndex}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      return;
    }
    const gr = (g as SVGGElement).getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    setCaretRect({ left: gr.left - mr.left - 4, top: gr.top - mr.top - 6, height: gr.height + 12 });
    // Follow the caret when IT moved (keyboard nav, entry advancing past
    // the fold) — never on re-layout/zoom ticks, which would yank the
    // view. Margins clear the sticky header and the status bar.
    if (caretId !== lastScrolledCaret.current) {
      lastScrolledCaret.current = caretId;
      // …and the bottom panel area, whose height the host publishes (a caret behind a panel is as lost as one below the fold).
      // Measured, not assumed: on a tablet both bars grow by the screen's safe-area insets.
      const bottomPanelH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--battuta-bottom-h")) || 0;
      const headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? 75;
      const barTop = document.querySelector("[data-statusbar]")?.getBoundingClientRect().top ?? window.innerHeight - 24;
      if (gr.top < headerBottom - 5 || gr.bottom > barTop - 21 - bottomPanelH) {
        g.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- caret is caretId's source
  }, [caretId, version, layoutTick, view, zoom]);

  const onRendered = useCallback((r: TileResult) => {
    setStats((s) => ({
      rendered: s.rendered + 1,
      freshMs: s.freshMs + (r.cached ? 0 : r.renderMs),
      fresh: s.fresh + (r.cached ? 0 : 1),
    }));
    setLayoutTick((t) => t + 1);
  }, []);

  const onLayout = useCallback(() => setLayoutTick((t) => t + 1), []);

  const onSettled = useCallback(() => {
    setLayoutTick((t) => t + 1);
    if (pendingEdit.current && session) {
      pendingEdit.current = false;
      setEditLatency(performance.now() - session.lastEditStart);
    }
  }, [session]);

  // Current context at the caret (score opening when there is no caret) —
  // the status-bar selects display it and apply changes at the caret.
  const shownCtx = session ? (caret ? session.contexts[caret.measureIndex]?.get(caret.staffN) : undefined) ?? session.contexts[0]?.values().next().value : undefined;
  // the clef in force AT the caret: its measure's, or one written before the caret's event inside the measure
  const clefHere = (session && caretId ? session.clefAt(caretId) : null) ?? shownCtx?.clef;
  const shownClef = clefHere ? `${clefHere.shape}${clefHere.line}${clefHere.dis === 8 && clefHere.disPlace === "below" ? "v" : ""}` : "";
  const shownKeysig = shownCtx?.keysig ?? "";
  const shownMeter = shownCtx?.meter?.sym === "common" ? "C" : shownCtx?.meter?.sym === "cut" ? "¢" : shownCtx?.meter?.count ? `${shownCtx.meter.count}/${shownCtx.meter.unit}` : shownCtx?.meter?.sym ?? "";

  const contextChanges = session ? session.contexts.reduce((n, c, i) => (i > 0 && contextHash(c) !== contextHash(session.contexts[i - 1]!) ? n + 1 : n), 0) : 0;

  const status = error
    ? `error: ${error}`
    : !session || !pool
      ? "loading…"
      : `${session.score.measures.length} measures · ${contextChanges} context changes · ` +
        `${stats.fresh} fresh renders (avg ${stats.fresh ? (stats.freshMs / stats.fresh).toFixed(1) : "–"} ms) · pool ${pool.size}` +
        (editLatency !== null ? ` · last edit → screen ${editLatency.toFixed(0)} ms` : "") +
        ` · undo ${session.stack.undoDepth}` +
        (clipInfo ? ` · clip ${clipInfo}` : "") +
        (block ? ` · block m${block.measureFrom + 1}–${block.measureTo + 1} / staff ${block.staffFrom}–${block.staffTo}` : "") +
        "";




  // The highlights are selectors by ID, in a stylesheet of their own — inside :where(), so they weigh
  // nothing: they win over the voice colours by coming later, and the page view's "playing" colour wins
  // over them, as it did. They were attribute
  // selectors (`g[id="x"] *`) inside the editor's one stylesheet: every shift+→ then had the whole sheet
  // parsed again and every element of the page tested against one selector per selected note, with
  // nothing to reject them early — measured on the quartet that was the longest fixture then (spikes/measure-long-run.mjs, 2026-11-27):
  // a press cost 65 ms with nothing selected and 553 ms with 500 notes, 116 s of style work to select
  // them. The Album campaign's renderer died on whole-piece selections (its bug 13).
  const selectionCss = selection.length
    ? selection.map((id) => `:where(#${CSS.escape(id)}) *`).join(", ") + ` { fill: #d22; stroke: #d22; }`
    : "";
  const caretCss = caretId ? `:where(#${CSS.escape(caretId)}) * { fill: #06c; stroke: #06c; }` : "";
  let blockCss = "";
  if (block && session) {
    const ids: string[] = [];
    for (let m = block.measureFrom; m <= block.measureTo; m++) {
      for (let s = block.staffFrom; s <= block.staffTo; s++) {
        const id = session.staffIdByPos.get(`${m}/${s}`);
        if (id) ids.push(id);
      }
    }
    if (ids.length && ids.length <= 600) {
      blockCss = ids.map((id) => `:where(#${CSS.escape(id)}) *`).join(", ") + ` { fill: #170; stroke: #170; }`;
    }
  }

  // The context bar's context controls: inline, or folded into "⋯" when
  // the bar is too narrow for them (see barFolded).
  const contextControls = (
    <>
    {/* The bar's rule: host controls are anchored, contributions grow into
        the free space to their LEFT. The slot sits right after the spacer,
        so a plugin item appearing or leaving moves no host control; the
        lanes select is the boundary — it exists only while some lane
        (internal or a plugin's) is on offer, and hides without shifting
        anything. Plugin selects use className="sbsel" for the same look
        and join F6 roving focus (and ↑/↓ cycling with data-cycle). */}
    <Slot store={host.slots} name="statusBar" onCommand={runPluginCommand} plugins={host.registry} />
    {laneOptions.length > 0 && (
      <select
        value=""
        data-lanes
        title={`text lanes at the caret: ${laneOptions.map((o) => o.label).join(" · ")}`}
        className="sbsel"
        disabled={!session || !caret}
        onChange={(e) => {
          const id = e.target.value;
          e.target.blur();
          if (id) host.lanes.open(id); // leaves entry mode; a declared plugin lane wakes its plugin first
        }}
      >
        <option value="">{laneState ? laneFace(laneState.spec) : "lanes"}</option>
        {laneOptions.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    )}
    {/* Current context at the caret; picking a value applies the change
        there. Blur on change: a focused select swallows the keyboard. */}
    <select
      value=""
      title="staves (add below / remove the caret's)"
      className="sbsel"
      disabled={!session}
      onChange={(e) => {
        const op = e.target.value;
        e.target.blur();
        if (!session || !op) return;
        try {
          if (op === "add") {
            const n = session.addStaff();
            afterCommand(session);
            // land the caret at the start of the fresh staff, ready
            // to enter notes (its first event is the m1 whole rest)
            anchor.current = null;
            setSelection([]);
            setBlock(null);
            lastEntered.current = null;
            setCaret({ measureIndex: 0, staffN: n, layerN: 1, eventIndex: 0 });
            setNotice(`staff ${n} added below — caret at its start`);
          } else {
            if (!caret) {
              setNotice("place the caret on the staff to remove");
              return;
            }
            const n = caret.staffN;
            session.removeStaff(n);
            setCaret(null);
            setSelection([]);
            setBlock(null);
            anchor.current = null;
            lastEntered.current = null;
            afterCommand(session);
            setNotice(`staff ${n} removed (ctrl+z restores it)`);
          }
        } catch (err) {
          setNotice(`staves: ${err instanceof Error ? err.message : err}`);
        }
      }}
    >
      <option value="">{session ? `staves (${session.staffCount})` : "staves"}</option>
      <option value="add">add staff below</option>
      <option value="remove">remove caret staff</option>
    </select>
    <select
      value=""
      title="voices (caret staff: switch, add, remove)"
      className="sbsel"
      disabled={!session || !caret}
      onChange={(e) => {
        const op = e.target.value;
        e.target.blur();
        if (!session || !caret || !op) return;
        try {
          if (op === "add") {
            const n = session.addVoice(caret.staffN, caret.measureIndex);
            afterCommand(session);
            const next = { measureIndex: caret.measureIndex, staffN: caret.staffN, layerN: n, eventIndex: 0 };
            caretRef.current = next;
            setCaret(next);
            setNotice(`voice ${n} added to staff ${caret.staffN} from m${caret.measureIndex + 1} — caret is in it`);
          } else if (op === "remove") {
            const gone = caret.layerN;
            session.removeVoice(caret.staffN, gone, caret.measureIndex);
            afterCommand(session);
            const layers = session.index.layersPerStaff.get(`${caret.measureIndex}/${caret.staffN}`) ?? [];
            const next = layers.length ? { measureIndex: caret.measureIndex, staffN: caret.staffN, layerN: layers[0]!, eventIndex: 0 } : null;
            caretRef.current = next;
            setCaret(next);
            setSelection([]);
            lastEntered.current = null;
            setNotice(`voice ${gone} removed from staff ${caret.staffN} from m${caret.measureIndex + 1} (ctrl+z restores it)`);
          } else if (op === "ossia:add") {
            session.makeOssia(caret.measureIndex, caret.staffN);
            afterCommand(session);
            setNotice(`m${caret.measureIndex + 1}, staff ${caret.staffN}: an ossia, as a copy of the measure's text — it is the small one above the measure; click it to swap it in and change it`);
          } else if (op === "ossia:remove") {
            session.removeOssia(caret.measureIndex, caret.staffN);
            afterCommand(session);
            setNotice(`m${caret.measureIndex + 1}, staff ${caret.staffN}: the ossia is removed (the small one; ctrl+z restores it)`);
          } else if (op === "ossia:swap") {
            swapOssia(caret.measureIndex, caret.staffN);
          } else if (op.startsWith("go:")) {
            const layerN = Number(op.slice(3));
            const events = session.index.eventsAt(caret.measureIndex, caret.staffN, layerN);
            if (!events.length) return;
            const next = { measureIndex: caret.measureIndex, staffN: caret.staffN, layerN, eventIndex: Math.min(caret.eventIndex, events.length - 1) };
            caretRef.current = next;
            lastEntered.current = null;
            setCaret(next);
          }
        } catch (err) {
          setNotice(`voices: ${err instanceof Error ? err.message : err}`);
        }
      }}
    >
      <option value="">{caret ? `voice ${caret.layerN}` : "voice"}</option>
      {(session && caret ? session.index.layersPerStaff.get(`${caret.measureIndex}/${caret.staffN}`) ?? [] : []).map((l) => (
        <option key={l} value={`go:${l}`}>
          {l === caret?.layerN ? `voice ${l} ✓` : `switch to voice ${l}`}
        </option>
      ))}
      <option value="add">{caret && caret.measureIndex > 0 ? `add a voice (from m${caret.measureIndex + 1})` : "add a voice"}</option>
      <option value="remove">{caret && caret.measureIndex > 0 ? `remove this voice (from m${caret.measureIndex + 1})` : "remove this voice"}</option>
      {/* the ossia of the caret's measure on its staff (the user, 2026-11-27: "add ossia to the voices context select").
          No label here is longer than "remove this voice (from m12)": the box's width is its longest option's, and on a
          narrow screen the folded context bar has to fit (verify-onscreen-keyboard holds that). */}
      {session && caret && !session.ossiaStaves(caret.measureIndex).includes(caret.staffN) && <option value="ossia:add">{`add an ossia (m${caret.measureIndex + 1})`}</option>}
      {session && caret && session.ossiaStaves(caret.measureIndex).includes(caret.staffN) && <option value="ossia:swap">{`swap with the ossia (m${caret.measureIndex + 1})`}</option>}
      {session && caret && session.ossiaStaves(caret.measureIndex).includes(caret.staffN) && <option value="ossia:remove">{`remove the ossia (m${caret.measureIndex + 1})`}</option>}
    </select>
    <select value={shownClef} data-cycle title="clef at caret (staff-local)" className="sbsel" disabled={!session} onChange={(e) => { if (!barNav.current) e.target.blur(); applyContext("clef", e.target.value); }}>
      {shownClef && !CLEFS[shownClef] && <option value={shownClef}>{shownClef}</option>}
      {!shownClef && <option value="">clef</option>}
      {Object.keys(CLEFS).map((k) => (
        <option key={k} value={k}>
          {CLEF_LABELS[k]}
        </option>
      ))}
      {/* at the piece's first note: a change BEFORE it, after the staff's own clef (2026-12-02) */}
      {caret && caret.measureIndex === 0 && caret.eventIndex === 0 && (
        <optgroup label="before the 1st note">
          {Object.keys(CLEFS).map((k) => (
            <option key={k} value={`first:${k}`}>
              {CLEF_LABELS[k]}
            </option>
          ))}
        </optgroup>
      )}
      {/* at the piece's last note: a change AFTER it, before the last barline — what a da capo goes back to (2026-12-05) */}
      {session && caret && caret.measureIndex === session.score.measures.length - 1 && caret.eventIndex === session.index.eventsAt(caret.measureIndex, caret.staffN, caret.layerN).length - 1 && (
        <optgroup label="after the last note">
          {Object.keys(CLEFS).map((k) => (
            <option key={k} value={`last:${k}`}>
              {CLEF_LABELS[k]}
            </option>
          ))}
        </optgroup>
      )}
    </select>
    <select value={shownKeysig} data-cycle title="key signature at caret (score-wide)" className="sbsel" disabled={!session} onChange={(e) => { if (!barNav.current) e.target.blur(); applyContext("key", e.target.value); }}>
      {!shownKeysig && <option value="">key</option>}
      {["7f", "6f", "5f", "4f", "3f", "2f", "1f", "0", "1s", "2s", "3s", "4s", "5s", "6s", "7s"].map((k) => (
        <option key={k} value={k}>
          {k === "0" ? "♮ (0)" : k.endsWith("s") ? `${k[0]}♯` : `${k[0]}♭`}
        </option>
      ))}
    </select>
    <select value={shownMeter} data-cycle title="meter at caret (score-wide; refuses if content no longer fits)" className="sbsel" disabled={!session} onChange={(e) => { if (!barNav.current) e.target.blur(); applyContext("meter", e.target.value); }}>
      {shownMeter && !["4/4", "C", "3/4", "2/4", "2/2", "¢", "3/2", "6/4", "6/8", "9/8", "12/8", "5/4", "7/8", "5/8", "3/8"].includes(shownMeter) && <option value={shownMeter}>{shownMeter}</option>}
      {!shownMeter && <option value="">meter</option>}
      {["4/4", "C", "3/4", "2/4", "2/2", "¢", "3/2", "6/4", "6/8", "9/8", "12/8", "5/4", "7/8", "5/8", "3/8"].map((m) => (
        <option key={m}>{m}</option>
      ))}
    </select>
    </>
  );

  return (
    <div className={showPerf ? undefined : "no-perf"} style={{ fontFamily: `system-ui, "Noto Music", sans-serif`, padding: 12, paddingLeft: `calc(12px + ${SAFE_LEFT})`, paddingRight: `calc(12px + ${SAFE_RIGHT})`, paddingBottom: `calc(var(--battuta-bar-h, calc(24px + ${SAFE_BOTTOM})) + 12px)` }}>
      <header ref={headerRef} style={{ display: "flex", flexDirection: "column", gap: 6, position: "sticky", top: 0, zIndex: 35, background: "#fff", margin: `-12px calc(-12px - ${SAFE_RIGHT}) 4px calc(-12px - ${SAFE_LEFT})`, padding: `calc(12px + ${SAFE_TOP}) calc(12px + ${SAFE_RIGHT}) 6px calc(12px + ${SAFE_LEFT})`, borderBottom: "1px solid #e3e7ec" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
        <span style={{ position: "relative" }}>
          <button data-menu-toggle onClick={() => setMenuOpen((o) => !o)} style={{ fontWeight: 700, fontSize: 14, background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit" }}>
            battuta ▾
          </button>
          {menuOpen && (
            <>
              {/* Transparent backdrop: any click outside closes the menu. */}
              <div data-menu-backdrop onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 38 }} />
              <div data-app-menu style={{ position: "absolute", left: 0, top: "calc(100% + 6px)", zIndex: 40, background: "#fff", border: "1px solid #d6dde5", borderRadius: 6, boxShadow: "0 6px 24px rgba(0,0,0,.15)", padding: 4, display: "flex", flexDirection: "column", minWidth: 210 }}>
                {/* Routes through openScore: the NATIVE dialog in the shell
                    (with the remembered folder); browsers get the hidden
                    file input via openScore's fallback. */}
                <button
                  style={MENU_ITEM}
                  onClick={() => {
                    setMenuOpen(false);
                    openScore();
                  }}
                >
                  open file…
                </button>
                <button
                  style={MENU_ITEM}
                  onClick={() => {
                    setMenuOpen(false);
                    saveDoc();
                  }}
                >
                  save
                </button>
                {/* A tablet has no save-as key without a keyboard, and has a share sheet. */}
                {onTablet() && (
                  <>
                    <button style={MENU_ITEM} onClick={() => (setMenuOpen(false), saveActive(true))}>
                      save a copy…
                    </button>
                    <button data-share style={MENU_ITEM} onClick={() => (setMenuOpen(false), shareActive())}>
                      share…
                    </button>
                  </>
                )}
                {/* The export registry (host/formats.ts): the App's own
                    exports and every export a plugin declares, listed
                    before the plugin's code loads. */}
                {exportOptions.map((o) => (
                  <button
                    key={o.id}
                    data-export={o.id}
                    {...(o.title ? { title: o.title } : {})}
                    style={MENU_ITEM}
                    onClick={() => {
                      setMenuOpen(false);
                      runExport(o.id);
                    }}
                  >
                    export {o.label} (.{o.ext})
                  </button>
                ))}
                <button
                  data-shortcuts-toggle
                  style={MENU_ITEM}
                  onClick={() => {
                    setMenuOpen(false);
                    setShortcutsOpen(true);
                  }}
                >
                  🌣 shortcuts — view and rebind
                </button>
                <button
                  data-perf-toggle
                  title="show/hide performance numbers"
                  style={MENU_ITEM}
                  onClick={() => {
                    setMenuOpen(false);
                    setShowPerf((p) => !p);
                  }}
                >
                  ⏱ performance numbers {showPerf ? "✓" : ""}
                </button>
                <button
                  data-regen-ids
                  title="regenerate all xml:ids — repairs documents that accumulated duplicated ids"
                  style={MENU_ITEM}
                  onClick={() => {
                    setMenuOpen(false);
                    if (!session) return;
                    const n = session.regenerateIds();
                    setCaret(null);
                    setSelection([]);
                    setBlock(null);
                    anchor.current = null;
                    lastEntered.current = null;
                    afterCommand(session);
                    setNotice(`${n} ids regenerated (references follow; ctrl+z restores)`);
                  }}
                >
                  ⟲ regenerate ids
                </button>
                <button
                  data-remove-stranded
                  title="remove the marks that name a note which is not in the file — a slur, a fingering, a dynamic left behind by another program, or by battuta before it took them with the note"
                  style={MENU_ITEM}
                  onClick={() => {
                    setMenuOpen(false);
                    if (!session) return;
                    try {
                      const { removed, mended } = session.removeStrandedMarks();
                      afterCommand(session);
                      const kept = mended ? `${removed ? "; " : ""}${mended} kept on ${mended === 1 ? "its" : "their"} beat, the dead reference taken off` : "";
                      setNotice(`${removed ? `${removed} mark${removed === 1 ? "" : "s"} that named no note removed` : ""}${kept} (ctrl+z restores)`);
                    } catch (err) {
                      setNotice(err instanceof Error ? err.message : String(err));
                    }
                  }}
                >
                  ⌫ remove marks that name no note
                </button>
                <Slot store={host.slots} name="menu" onCommand={runPluginCommand} plugins={host.registry} />
                <button data-about-open style={MENU_ITEM} onClick={() => (setMenuOpen(false), setAboutOpen(true))}>
                  about battuta — credits and licences
                </button>
              </div>
            </>
          )}
        </span>
        <span className="tabs">
          {docs.map((d) => (
            <button key={d.id} className={d.id === activeId ? "tab active" : "tab"} onClick={() => switchDoc(d.id)}>
              {d.name}
              {d.session.editMark !== (savedMarks.current.get(d.id) ?? null) ? " *" : ""}
              <span
                className="tab-close"
                title="close"
                onClick={(e) => {
                  e.stopPropagation();
                  closeDoc(d.id);
                }}
              >
                ×
              </span>
            </button>
          ))}
          <button className="tab tab-new" title="new score" onClick={newDoc}>
            +
          </button>
        </span>
        <input
          ref={fileInputRef}
          type="file"
          accept={openExtensions.map((e) => `.${e}`).join(",")}
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ""; // allow re-opening the same file
            if (!f) return;
            const fmt = host.formats.detect(f.name);
            if (fmt !== null && fmt !== "mei" && host.formats.readAs(fmt) === "bytes") {
              f.arrayBuffer()
                .then((b) => openFile(f.name, b))
                .catch((err) => setError(String(err)));
            } else {
              f.text()
                .then((text) => openFile(f.name, text))
                .catch((err) => setError(String(err)));
            }
          }}
        />
        <button onClick={() => setView(view === "tiles" ? "pages" : "tiles")}>{view === "tiles" ? "page view" : "edit view"}</button>
        <Slot store={host.slots} name="header" onCommand={runPluginCommand} plugins={host.registry} />
        <span style={{ color: "#666", fontSize: 13 }} data-status>
          {showPerf ? status : ""}
        </span>
      </div>
      {/* Second header row: the score's own metadata (title, tempo) and,
          in page view, the player — playback speed sits next to the score
          tempo it multiplies. */}
      <div data-doc-header style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
        {titleOpen === null ? (
          <button
            data-title-button
            title="edit the score's title, subtitle, dedication, composer and footnote (page view prints them)"
            onClick={() => {
              if (!session) return;
              setSubtitleOpen(session.subtitle());
              setScoreText([session.composer(), session.footnote(), session.dedication()]);
              setTitleOpen(session.title());
            }}
          >
            {(() => {
              const t = session?.title() ?? "";
              return t ? (t.length > 24 ? `${t.slice(0, 22)}…` : t) : "title";
            })()}
          </button>
        ) : (
          // The title and, beside it, the subtitle (2026-11-27): Enter in either writes both, as one step; Tab goes
          // from one to the other. The pair closes when the focus leaves BOTH.
          <span
            data-title-edit
            style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}
            onBlur={(e) => {
              if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setTitleOpen(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && session) {
                const title = titleOpen.trim();
                const sub = subtitleOpen.trim();
                // the subtitle is written only when its box was changed: a file's own, which may hold more
                // than the text shown here, is not rewritten by a retitle
                const subtitle = sub === session.subtitle().trim() ? undefined : sub;
                // …and so are the composer, the footnote and the dedication; changed, they are written with the title as one step
                const [by, foot, to] = [scoreText[0].trim(), scoreText[1].trim(), scoreText[2].trim()];
                const more = by !== session.composer().trim() || foot !== session.footnote().trim() || to !== session.dedication().trim();
                try {
                  if (more) session.setScoreText(by, foot, { text: title, subtitle }, to);
                  else session.setTitle(title, subtitle);
                } catch (err) {
                  return setNotice(`title refused: ${err instanceof Error ? err.message : err}`);
                }
                afterCommand(session);
                setTitleOpen(null);
                setNotice(`${title ? `title: ${title}${sub ? ` — subtitle: ${sub}` : ""}` : sub ? `title removed — subtitle: ${sub}` : "title removed"}${more ? ` — dedication: ${to || "none"} — composer: ${by || "none"} — footnote: ${foot || "none"}` : ""}`);
              } else if (e.key === "Escape") setTitleOpen(null);
            }}
          >
            <input data-title-input autoFocus value={titleOpen} placeholder="score title" style={{ fontSize: 13, width: 180 }} onChange={(e) => setTitleOpen(e.target.value)} />
            <input data-subtitle-input value={subtitleOpen} placeholder="subtitle (printed under the title)" title="the subtitle: printed under the title in page view" style={{ fontSize: 13, width: 200 }} onChange={(e) => setSubtitleOpen(e.target.value)} />
            <input data-dedication-input value={scoreText[2]} placeholder="dedication (under them)" title="the dedication: printed under the title and the subtitle in page view" style={{ fontSize: 13, width: 170 }} onChange={(e) => setScoreText([scoreText[0], scoreText[1], e.target.value])} />
            <input data-composer-input value={scoreText[0]} placeholder="composer (at the right)" style={{ fontSize: 13, width: 150 }} onChange={(e) => setScoreText([e.target.value, scoreText[1], scoreText[2]])} />
            <input data-footnote-input value={scoreText[1]} placeholder="footnote (foot of page 1)" style={{ fontSize: 13, width: 200 }} onChange={(e) => setScoreText([scoreText[0], e.target.value, scoreText[2]])} />
          </span>
        )}
        {tempoOpen === null ? (
          <button
            data-tempo-button
            title="edit the score tempo — quarters a minute (120), or the print's note value first: 2=66 a half, 4.=54 a dotted quarter, 8=96 an eighth (page view prints it; playback follows it)"
            onClick={() => session && setTempoOpen(session.tempoMark() ? tempoMarkText(session.tempoMark()!) : "")}
          >
            {(() => {
              const t = session?.tempoMark();
              return t ? (t.unit.dur === "4" && !t.unit.dots ? `♩=${t.value}` : tempoMarkText(t)) : "tempo";
            })()}
          </button>
        ) : (
          <input
            data-tempo-input
            autoFocus
            value={tempoOpen}
            placeholder="120 · 2=66 · 4.=54"
            style={{ fontSize: 13, width: 110 }}
            onChange={(e) => setTempoOpen(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && session) {
                const raw = tempoOpen.trim();
                if (raw === "") {
                  session.setTempo(null);
                  afterCommand(session);
                  setTempoOpen(null);
                  setNotice("tempo removed (plays at the 120 bpm default)");
                  return;
                }
                // a number is quarters a minute; "2=66", "4.=54", "8=96" give the print's own note value
                const mark = parseTempoMark(raw);
                const quarters = mark ? quarterBpm(mark) : NaN;
                if (mark?.hidden) {
                  setNotice("the piece's own tempo is always printed — (72), played and not printed, is for a change inside the piece: the + beside");
                  return;
                }
                if (!mark || quarters < 10 || quarters > 400) {
                  setNotice(mark ? `tempo must come to between 10 and 400 quarters a minute — ${raw} is ${Math.round(quarters * 10) / 10}` : "tempo must be a number between 10 and 400 bpm — or a note value first: 2=66 (a half), 4.=54 (a dotted quarter), 8=96 (an eighth)");
                  return;
                }
                session.setTempo(mark.value, mark.unit);
                afterCommand(session);
                setTempoOpen(null);
                const plain = mark.unit.dur === "4" && !mark.unit.dots;
                setNotice(plain ? `tempo: ♩=${mark.value}` : `tempo: ${mark.unit.dots ? "dotted " : ""}${TEMPO_UNIT_NAME[mark.unit.dur]} = ${mark.value} (plays at ♩=${Math.round(quarters * 10) / 10})`);
              } else if (e.key === "Escape") setTempoOpen(null);
            }}
            onBlur={() => setTempoOpen(null)}
          />
        )}
        {/* A tempo that changes inside the piece (the user, 2026-12-02: "a small + in the side of tempo that will
            add a tempo where the caret is"). The button shows the change the caret's note carries, when it has one. */}
        {tempoAtOpen === null ? (
          <button
            data-tempo-at-button
            disabled={!session || !caretId}
            title="a tempo change where the caret is — printed at that note, and played from the start of its measure. In parentheses, (60), it is played and not printed. Empty the box to take it away."
            onClick={() => {
              if (!session || !caretId) return;
              const here = session.tempoAt(caretId);
              setTempoAtOpen(here ? tempoMarkText(here) : "");
            }}
          >
            {(() => {
              const here = session && caretId ? session.tempoAt(caretId) : null;
              return here ? `${here.unit.dur === "4" && !here.unit.dots ? (here.hidden ? `(♩=${here.value})` : `♩=${here.value}`) : tempoMarkText(here)} here` : "+";
            })()}
          </button>
        ) : (
          <input
            data-tempo-at-input
            autoFocus
            value={tempoAtOpen}
            placeholder="from this note: 60 · 2=66 · (60)"
            style={{ fontSize: 13, width: 150 }}
            onChange={(e) => setTempoAtOpen(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") return setTempoAtOpen(null);
              if (e.key !== "Enter" || !session || !caretId) return;
              const raw = tempoAtOpen.trim();
              const mark = raw === "" ? null : parseTempoMark(raw);
              const quarters = mark ? quarterBpm(mark) : NaN;
              if (raw !== "" && (!mark || quarters < 10 || quarters > 400)) {
                setNotice(mark ? `tempo must come to between 10 and 400 quarters a minute — ${raw} is ${Math.round(quarters * 10) / 10}` : "tempo must be a number between 10 and 400 bpm — or a note value first: 2=66 (a half), 4.=54 (a dotted quarter), 8=96 (an eighth)");
                return;
              }
              setTempoAtOpen(null);
              try {
                const made = session.setTempoAt(caretId, mark);
                afterCommand(session);
                setNotice(made === "removed" ? "the tempo change at this note is removed (its words, if it has any, stay)" : `tempo ${tempoMarkText(mark!)} from this note — ${mark!.hidden ? "played, not printed" : "printed here"}; it plays from the start of this measure`);
              } catch (err) {
                setNotice(`tempo refused: ${err instanceof Error ? err.message : err}`);
              }
            }}
            onBlur={() => setTempoAtOpen(null)}
          />
        )}
        {/* Second-row slot: the playback plugin's transport row lives here
            (slice 7b) — it renders itself only in page view. */}
        <Slot store={host.slots} name="docHeader" onCommand={runPluginCommand} plugins={host.registry} />
      </div>
      </header>
      {/* Toasts, bottom-right above the status bar. The notice element stays
          in the DOM (hidden when empty) — the e2e suites read [data-notice].
          The × dismisses before the timeout; the text itself stays
          selectable (error messages get copied around). */}
      <div style={{ position: "fixed", right: `calc(12px + ${SAFE_RIGHT})`, bottom: `calc(var(--battuta-bar-h, calc(24px + ${SAFE_BOTTOM})) + 10px)`, zIndex: 55, display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end", maxWidth: "46vw" }}>
        {error && (
          <div data-error style={{ display: "flex", alignItems: "baseline", gap: 8, background: "#5b1f24", color: "#fdd", border: "1px solid #a33", borderRadius: 6, padding: "6px 10px", fontSize: 12, boxShadow: "0 4px 16px rgba(0,0,0,.35)", userSelect: "text" }}>
            <button data-error-dismiss title="dismiss" onClick={() => setError(null)} style={{ background: "none", border: "none", color: "#faa", cursor: "pointer", fontSize: 13, padding: 0, lineHeight: 1 }}>
              ×
            </button>
            <span>{error}</span>
          </div>
        )}
        <div
          data-notice-toast
          style={{
            display: notice ? "flex" : "none",
            alignItems: "baseline",
            gap: 8,
            background: "#1f2733",
            border: "1px solid #3a4656",
            borderRadius: 6,
            padding: "6px 10px",
            fontSize: 12,
            boxShadow: "0 4px 16px rgba(0,0,0,.35)",
            userSelect: "text",
          }}
        >
          <button data-notice-dismiss title="dismiss" onClick={() => setNotice(null)} style={{ background: "none", border: "none", color: "#89a", cursor: "pointer", fontSize: 13, padding: 0, lineHeight: 1 }}>
            ×
          </button>
          <span data-notice style={{ color: notice?.includes("refused") || notice?.includes("failed") ? "#f99" : "#9d9" }}>{notice ?? ""}</span>
        </div>
      </div>
      {shortcutsOpen && (
        <ShortcutEditor
          keymap={keymap}
          layout={layout}
          onLayout={(l) => {
            setLayout(l);
            setNotice(`keyboard layout: ${l} (own defaults and overrides)`);
          }}
          onRebind={(id, b) => {
            host.keymap.rebind(id, b);
            setNotice(b.keys.length ? `"${keymap[id]?.label ?? id}" rebound to ${b.keys.join(" ")}` : `"${keymap[id]?.label ?? id}" has no key now`);
          }}
          onReset={() => {
            host.keymap.resetOverrides();
            setNotice(`shortcuts reset to ${layout} defaults`);
          }}
          onClose={() => setShortcutsOpen(false)}
          plugins={plugins}
          settingsOf={(id) => <Slot store={host.slots} name="pluginSettings" pluginId={id} onCommand={runPluginCommand} plugins={host.registry} />}
          noPlugins={host.noPlugins}
          onTogglePlugin={(id, on) => {
            void host.registry.setEnabled(id, on).then(() => {
              const p = host.registry.info(id);
              setNotice(`${p?.manifest.name ?? id}: ${on ? "on" : "off — deactivated, its bindings and panels withdrawn"}`);
            });
          }}
        />
      )}
      {aboutOpen && (
        <Suspense fallback={null}>
          <About onClose={() => setAboutOpen(false)} />
        </Suspense>
      )}
      {dynPick && (
        <div data-dyn-pick style={{ position: "fixed", left: Math.max(8, Math.min(dynPick.x, window.innerWidth - DYNAMICS_PER_ROW * 44 - 24)), top: Math.min(dynPick.y, window.innerHeight - 160), background: "#233", color: "#fff", padding: 6, borderRadius: 6, zIndex: 40, boxShadow: "0 2px 10px rgba(0,0,0,.4)" }} onMouseDown={(e) => e.preventDefault()}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${DYNAMICS_PER_ROW}, 40px)`, gap: 4 }}>
            {GRID.map((d, i) => {
              const hairpin = HAIRPINS_ALONE[d];
              const mid = HAIRPIN_MIDS[d];
              const has = mid ? session?.hairpinMidAt(dynPick.targetId, mid) : hairpin ? session?.hairpinAloneAt(dynPick.targetId) === hairpin : session?.dynamAt(dynPick.targetId) === d;
              return (
                <button
                  key={d}
                  data-dyn={d}
                  data-lit={i === dynPick.at ? "" : undefined}
                  data-has={has ? "" : undefined}
                  title={mid ? `the hairpin that ${mid === "from" ? "starts" : "ends"} on this note: ${mid} the middle of the note — again: ${mid} each beat inside it, then the note` : hairpin ? `a ${hairpin === "swell" ? "swell" : hairpin === "cres" ? "crescendo" : "decrescendo"} under this note alone` : undefined}
                  onClick={() => writeDynamic(dynPick.targetId, d)}
                  style={{ gridColumnStart: GRID_ROWS.includes(i) ? 1 : undefined, height: 28, border: has ? "1px solid #fff" : "1px solid transparent", borderRadius: 4, cursor: "pointer", background: i === dynPick.at ? "#1d6fd6" : "#34495e", color: "#fff", font: hairpin || mid ? "700 15px ui-monospace, Menlo, monospace" : "italic 700 16px Georgia, 'Times New Roman', serif", padding: 0 }}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 11, color: "#9ab", marginTop: 5 }}>arrows · enter writes · type it (ff, sfz, &lt; &gt;…) · the one it has takes it off · esc<br />&lt; &gt; &lt;&gt;: a hairpin under this note alone · ½→ →½: the hairpin that starts / ends on this note, inside it — its middle, then each beat, then the note</div>
        </div>
      )}
      {flipPick && session && (
        <div data-flip-pick style={{ position: "fixed", left: Math.max(8, Math.min(flipPick.x, window.innerWidth - 560)), top: Math.min(flipPick.y, window.innerHeight - 70), background: "#233", color: "#fff", padding: "5px 8px", borderRadius: 4, fontSize: 13, zIndex: 40, boxShadow: "0 2px 8px rgba(0,0,0,.35)", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", maxWidth: "min(560px, calc(100vw - 16px))" }} onMouseDown={(e) => e.preventDefault()}>
          <span style={{ color: "#9ab", marginRight: 4 }}>turn which?</span>
          {session.flippable(flipPick.targetId).map((f, k) => (
            <button key={`${f.kind}${f.part ?? ""}`} data-flip={f.part === undefined ? f.kind : `finger${f.part + 1}`} data-side={f.side} data-lit={k === flipPick.at ? "" : undefined} title={`${k + 1}: ${f.label} — now ${f.side === "auto" ? "where the engraver sets it" : f.side}`} onClick={() => applyFlipPick(f)} style={{ ...PICK_BTN, background: k === flipPick.at ? "#1d6fd6" : "#34495e" }}>
              {`${f.label} ${f.side === "above" ? "↑" : f.side === "below" ? "↓" : "·"}`}
            </button>
          ))}
          <button data-flip-cancel title="none" onClick={() => applyFlipPick(null)} style={{ ...PICK_BTN, marginLeft: 8, background: "transparent" }}>cancel</button>
        </div>
      )}
      {octPick && session && (
        <div data-oct-pick style={{ position: "fixed", left: Math.max(8, Math.min(octPick.x, window.innerWidth - 470)), top: Math.min(octPick.y, window.innerHeight - 70), background: "#233", color: "#fff", padding: "5px 8px", borderRadius: 4, fontSize: 13, zIndex: 40, boxShadow: "0 2px 8px rgba(0,0,0,.35)", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }} onMouseDown={(e) => e.preventDefault()}>
          <span style={{ color: "#9ab", marginRight: 4 }}>one note of the chord</span>
          {session.chordNotes(octPick.chordId).map((n, k) => (
            <button key={n.id} data-oct-note={n.id} data-lit={k === octPick.at ? "" : undefined} title="this note" onClick={() => setOctPick({ ...octPick, at: k })} style={{ ...PICK_BTN, background: k === octPick.at ? "#1d6fd6" : "#34495e" }}>
              {`${n.pname}${n.accid === "s" ? "♯" : n.accid === "f" ? "♭" : n.accid === "n" ? "♮" : ""}${n.oct}${n.staff ? ` ⇅${n.staff}` : ""}`}
            </button>
          ))}
          <button data-oct-up title="that note up an octave" onClick={() => moveOctPick(1)} style={{ ...PICK_BTN, marginLeft: 8 }}>↑ 8va</button>
          <button data-oct-down title="that note down an octave" onClick={() => moveOctPick(-1)} style={PICK_BTN}>↓ 8va</button>
          <button data-oct-staff title="that note drawn on the other staff of the brace — again brings it back (s)" onClick={staffOctPick} style={{ ...PICK_BTN, marginLeft: 8 }}>other staff</button>
          <button data-oct-close title="done" onClick={() => setOctPick(null)} style={{ ...PICK_BTN, marginLeft: 8, background: "transparent" }}>done</button>
        </div>
      )}
      {accidPick && (
        <div data-accid-pick style={{ position: "fixed", left: Math.max(8, Math.min(accidPick.x, window.innerWidth - 360)), top: Math.min(accidPick.y, window.innerHeight - 70), background: "#233", color: "#fff", padding: "5px 8px", borderRadius: 4, fontSize: 13, zIndex: 40, boxShadow: "0 2px 8px rgba(0,0,0,.35)", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }} onMouseDown={(e) => e.preventDefault()}>
          <span style={{ color: "#9ab", marginRight: 4 }}>
            {accidPick.accid === "respell" ? "respell which note?" : `${accidPick.accid === "s" ? "♯" : accidPick.accid === "f" ? "♭" : accidPick.accid === "x" ? "𝄪" : accidPick.accid === "ff" ? "𝄫" : "♮"} on which note?`}
          </span>
          {accidPick.notes.map((n, k) => (
            <button key={n.id} data-accid-note={n.id} title={`${k + 1}, or the letter ${n.pname}`} onClick={() => applyAccidPick(n.id)} style={PICK_BTN}>
              {`${n.pname}${n.accid === "s" ? "♯" : n.accid === "f" ? "♭" : n.accid === "n" ? "♮" : ""}${n.oct}`}
            </button>
          ))}
          <button data-accid-cancel title="none" onClick={() => applyAccidPick(null)} style={{ ...PICK_BTN, marginLeft: 8, background: "transparent" }}>cancel</button>
        </div>
      )}
      {/* body's user-select: the chrome is controls, not text — on a tablet a
          long press or a double tap selected a button's label (the iPad,
          2026-10-29). So nothing selects but what is typed and the texts
          there to be copied: an error, a notice, the about box's addresses.
          (Said here, not in the CSS: the string ships.) */}
      <style>{`
        /* Musical Unicode fallback: macOS has no system font for the SMP
           Musical Symbols block, so 𝅝 𝅗𝅥 𝅘𝅥𝅯 𝄆 𝄇 𝄐 𝄪 rendered as tofu. The
           unicode-range keeps this face out of ordinary text, and form
           controls must INHERIT the stack (buttons default to a system
           font that skips the fallback chain). */
        @font-face {
          font-family: "Noto Music";
          src: url("${notoMusicUrl}") format("woff2");
          unicode-range: U+25CC, U+2669-266F, U+1D100-1D1EA;
          font-display: block;
        }
        button, select, input { font-family: inherit; }
        /* Menu items a plugin contributes (slot "menu") use this class to match the host's own entries. */
        .menu-item { text-align: left; background: none; border: none; padding: 7px 10px; font-size: 13px; cursor: pointer; border-radius: 4px; font-family: inherit; color: #223; white-space: nowrap; }
        .menu-item:hover { background: #f0f3f7; }
        /* Block-selection drags must never paint the native text-selection
           overlay — WebKitGTK needs the prefixed form AND it applied to the
           SVG content itself, not just the container. */
        main, main * { -webkit-user-select: none; user-select: none; }
        body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
        input, textarea, [contenteditable="true"], [data-error], [data-error] *, [data-notice-toast], [data-notice-toast] * { -webkit-user-select: text; user-select: text; }
        .score-row { display: flex; align-items: flex-start; margin: 10px 0; }
        .tile, .rowhdr, .end-tile { position: relative; flex: none; }
        .tile svg, .rowhdr svg { width: 100%; height: 100%; display: block; }
        .tile g.mNum { display: none; } /* every tile is a "system start"; our .ms label already numbers it */
        .tile .ms { position: absolute; top: -4px; right: 2px; font-size: 10px; color: #bbb; z-index: 1; }
        /* an ossia: the alternative text of a staff's measure, small at the top of its tile; a click swaps it in */
        .tile .ossia { position: absolute; top: 2px; z-index: 2; cursor: pointer; background: rgba(255, 253, 244, 0.94); border: 1px solid #d8c98a; border-radius: 3px; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); overflow: hidden; }
        .tile .ossia:hover { border-color: #b8960c; }
        .tile .ossia g.mNum { display: none; }
        .no-perf .tile .ms { display: none; }
        [data-statusbar] { color-scheme: dark; }
        [data-statusbar] select option { background: #1f2733; color: #cdd; }
        /* The status-bar control look, as ONE class so a plugin's own <select className="sbsel"> in the
           statusBar slot matches the host's and joins F6 roving focus. appearance:none +
           color-scheme:dark: WebKitGTK renders native select popups from the GTK side
           (tauri#11755) — this combination is the closest CSS gets; the chevron is the
           background image. */
        .sbsel { appearance: none; -webkit-appearance: none; color-scheme: dark; background-color: #1f2733; color: #cdd; border: 1px solid #3a4656; border-radius: 3px; font-size: 12px; padding: 0 16px 0 4px; background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5'%3E%3Cpath d='M0 0l4 5 4-5z' fill='%23718096'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 4px center; }
        .tile .placeholder { background: #f6f6f6; border-radius: 4px;
          color: #bbb; font-size: 11px; display: flex; align-items: center; justify-content: center; }
        .pages .page { max-width: 900px; margin: 0 auto 16px; box-shadow: 0 1px 4px rgba(0,0,0,.2); }
        .pages .page svg { width: 100%; height: auto; display: block; }
        .pages g.playing * { fill: #c40; stroke: #c40; }
        g[id]:hover { cursor: pointer; }
        /* Voice colors (zero specificity via :where — caret/selection win):
           voice 1 turns blue only where a second voice exists. */
        :where(g.staff:has(g.layer[data-n="2"]) g.layer[data-n="1"]) * { fill: #1f6feb; stroke: #1f6feb; }
        :where(g.layer[data-n="2"]) * { fill: #8250df; stroke: #8250df; }
        :where(g.layer[data-n="3"]) * { fill: #bf8700; stroke: #bf8700; }
        :where(g.layer[data-n="4"]) * { fill: #bf3989; stroke: #bf3989; }
        /* A hidden rest (a <space> in the document): edit view shows it faint, so it can be seen and clicked. */
        g.rest[data-type="space"] { opacity: 0.3; }
        .caret { position: absolute; width: 2px; background: #06c; pointer-events: none; animation: blink 1.1s step-end infinite; }
        @keyframes blink { 50% { opacity: 0.15; } }
        .tabs .tab { border: 1px solid #ccc; background: #f6f6f6; padding: 2px 8px; cursor: pointer; }
        .tabs .tab.active { background: #fff; border-bottom-color: #fff; font-weight: 600; }
        .tabs .tab-close { margin-left: 7px; color: #999; padding: 0 2px; }
        .tabs .tab-close:hover { color: #c22; }
        .tabs .tab-new { font-weight: 700; color: #494; }
      `}</style>
      {/* the highlights, in a sheet of their own: only this is parsed again when the caret or a selection moves */}
      <style data-highlights>{`${caretCss}\n${selectionCss}\n${blockCss}`}</style>
      <main
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        ref={mainRef}
        style={{ position: "relative", userSelect: "none", marginLeft: sidePanelUp && !narrowScreen ? SIDE_PANEL_WIDTH : 0, paddingBottom: "var(--battuta-bottom-h, 0px)" }}
        data-caret={caretId ?? ""}
        data-selection={selection.length}
        data-block={block ? `${block.measureFrom}-${block.measureTo}/${block.staffFrom}-${block.staffTo}` : ""}
        data-entry={entryMode ? `${entryDur}${".".repeat(entryDots)}` : ""}
      >
        {session && pool && view === "tiles" && <TileGrid key={activeId ?? -1} session={session} version={version} pool={pool} zoom={zoom} overlays={host.overlays} onRendered={onRendered} onSettled={onSettled} onLayout={onLayout} onOssia={swapOssia} />}
        {session && pool && view === "pages" && <PageView key={`${activeId}-${version}`} session={session} pool={pool} />}
        {caretRect && view === "tiles" && <div className="caret" style={caretRect} />}
        {view === "tiles" && <LaneInput store={host.lanes} caretRect={caretRect} />}
      </main>
      <Panels store={host.panels} side="bottom" />
      <Panels store={host.panels} side="side" />
      <Panels store={host.panels} side="float" />
      {/* Above the panels (32): the zoom and MIDI popovers open upward,
          over the bottom panel — under it they were hidden (2026-10-19). */}
      <footer ref={barRef} data-statusbar data-folded={barFolded || undefined} onKeyDown={onBarKey} style={{ position: "fixed", left: 0, right: 0, bottom: 0, display: "flex", alignItems: "center", gap: 12, whiteSpace: "nowrap", background: "#1f2733", color: "#aab", fontSize: 12, lineHeight: "20px", padding: `2px calc(10px + ${SAFE_RIGHT}) calc(2px + ${SAFE_BOTTOM}) calc(10px + ${SAFE_LEFT})`, zIndex: 34 }}>
        <button
          data-input-indicator
          title="note input mode (i)"
          onClick={() => { setEntryMode((m) => !m); setNotice(null); }}
          style={{ border: "none", cursor: "pointer", borderRadius: 3, padding: "1px 8px", fontSize: 12, fontFamily: "inherit", background: entryMode ? "#2d7d46" : "transparent", color: entryMode ? "#fff" : "#aab" }}
        >
          {entryMode ? durIndicator(entryDur, entryDots) : "INPUT (i)"}
        </button>
        <span data-caret-indicator style={{ color: caret ? "#cdd" : "#566", fontVariantNumeric: "tabular-nums" }} title="caret: measure, staff, voice, note">
          {caret ? `[ m ${caret.measureIndex + 1}, s ${caret.staffN}, v ${caret.layerN}, n ${caret.eventIndex + 1} ]` : "[ — ]"}
        </span>
        <span style={{ flex: 1 }} />
        {barFolded ? (
          <span style={{ position: "relative" }}>
            {barMenu && (
              <div data-bar-menu style={{ position: "absolute", right: 0, bottom: 26, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", width: "max-content", maxWidth: "calc(100vw - 24px)", whiteSpace: "normal", background: "#233040", color: "#dde", padding: "8px 10px", borderRadius: 4, boxShadow: "0 2px 10px rgba(0,0,0,.4)" }}>
                {contextControls}
              </div>
            )}
            <button
              data-bar-more
              title="staves, voices, clef, key, meter — and what plugins add to the bar"
              onClick={() => setBarMenu((o) => !o)}
              style={{ border: "none", cursor: "pointer", borderRadius: 3, padding: "1px 8px", fontSize: 13, fontFamily: "inherit", background: barMenu ? "#233040" : "transparent", color: "#cdd" }}
            >
              ⋯
            </button>
          </span>
        ) : (
          contextControls
        )}
        <span style={{ position: "relative" }}>
          {zoomPanel && (
            <div data-zoom-panel style={{ position: "absolute", right: 0, bottom: 26, background: "#233040", color: "#dde", padding: "6px 8px", borderRadius: 4, whiteSpace: "nowrap", boxShadow: "0 2px 10px rgba(0,0,0,.4)", display: "flex", gap: 6, alignItems: "center" }}>
              <button data-zoom-out title="zoom out (ctrl −)" onClick={() => zoomStep(-1)} style={{ fontSize: 13, padding: "0 8px" }}>
                −
              </button>
              <span style={{ fontVariantNumeric: "tabular-nums", minWidth: 38, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
              <button data-zoom-in title="zoom in (ctrl +)" onClick={() => zoomStep(1)} style={{ fontSize: 13, padding: "0 8px" }}>
                +
              </button>
              <button data-zoom-reset title="reset zoom (ctrl 0)" onClick={() => setZoom(DEFAULT_ZOOM)} style={{ fontSize: 12, padding: "0 8px" }}>
                reset
              </button>
            </div>
          )}
          <button
            data-zoom-toggle
            data-zoom={zoom}
            title={`zoom ${Math.round(zoom * 100)}% (ctrl +/− · ctrl 0 resets)`}
            onClick={() => setZoomPanel((o) => !o)}
            style={{ border: "none", cursor: "pointer", borderRadius: 3, padding: "1px 8px", fontSize: 12, fontFamily: "inherit", background: "transparent", color: "#aab" }}
          >
            zoom
          </button>
        </span>
        <span style={{ position: "relative" }}>
          {midiPanel && (
            <div data-midi-list style={{ position: "absolute", right: 0, bottom: 26, background: "#233040", color: "#dde", padding: "6px 10px", borderRadius: 4, whiteSpace: "nowrap", boxShadow: "0 2px 10px rgba(0,0,0,.4)" }}>
              {midiDevices.length ? midiDevices.map((n, i) => <div key={`${n}${i}`}>🎹 {n}</div>) : <div>no MIDI devices connected</div>}
              {/* A tablet pairs Bluetooth instruments here (M3): the system's view on an iPad, a scan on Android. */}
              {onTablet() && (
                <button
                  data-midi-bluetooth
                  onClick={() => {
                    setMidiPanel(false);
                    void tauriInvoke()?.("midi_bluetooth").catch((e) => setNotice(`Bluetooth MIDI: ${e}`));
                  }}
                  style={{ marginTop: 6, border: "1px solid #4a5a6e", borderRadius: 3, background: "transparent", color: "#cdd", padding: "2px 8px", fontSize: 12, fontFamily: "inherit", cursor: "pointer" }}
                >
                  Bluetooth MIDI…
                </button>
              )}
            </div>
          )}
          <button
            data-midi-indicator
            title={midiDevices.length ? midiDevices.join(", ") : "no MIDI device connected"}
            onClick={() => setMidiPanel((o) => !o)}
            style={{ border: "none", cursor: "pointer", borderRadius: 3, padding: "1px 8px", fontSize: 12, fontFamily: "inherit", background: "transparent", color: midiDevices.length ? "#6fbf73" : "#778" }}
          >
            MIDI {midiDevices.length ? `<>${midiDevices.length > 1 ? ` ${midiDevices.length}` : ""}` : "><"}
          </button>
        </span>
      </footer>
    </div>
  );
}
