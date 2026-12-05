/**
 * Smoke test: render core-synthesized tiles through Verovio and verify
 * (a) every tile loads, (b) the effective context is visibly applied —
 * a tile after a key change must contain key-signature accidentals.
 * Run: node spikes/verify-core-tiles.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { DOMParser } from "@xmldom/xmldom";
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";
import { fromDom, buildScore, resolveContexts, synthesizeTile, contextHash } from "../packages/core/dist/index.js";
import { TILE_OPTIONS } from "./lib/slice.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const VerovioModule = await createVerovioModule();
const toolkit = new VerovioToolkit(VerovioModule);
toolkit.setOptions(TILE_OPTIONS);

let failures = 0;
const check = (label, ok) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failures++;
};

// --- Synthetic: key change + staff-local clef change ---
const synthetic = `<?xml version="1.0"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
  <music><body><mdiv><score>
    <scoreDef meter.count="4" meter.unit="4" keysig="0">
      <staffGrp symbol="brace"><label>Piano</label>
        <staffDef n="1" lines="5" clef.shape="G" clef.line="2"/>
        <staffDef n="2" lines="5" clef.shape="F" clef.line="4"/>
      </staffGrp>
    </scoreDef>
    <section>
      <measure n="1" xml:id="m1">
        <staff n="1"><layer n="1"><note pname="c" oct="4" dur="1" xml:id="n1"/></layer></staff>
        <staff n="2"><layer n="1"><note pname="c" oct="3" dur="1"/></layer></staff>
      </measure>
      <scoreDef keysig="4s"/>
      <measure n="2" xml:id="m2">
        <staff n="1"><layer n="1"><note pname="e" oct="4" dur="1" xml:id="n2"/></layer></staff>
        <staff n="2"><layer n="1"><note pname="e" oct="3" dur="1"/></layer></staff>
      </measure>
    </section>
  </score></mdiv></body></music></mei>`;

const score = buildScore(fromDom(new DOMParser().parseFromString(synthetic, "application/xml").documentElement));
const contexts = resolveContexts(score);
const t1 = synthesizeTile(score, contexts, 0);
const t2 = synthesizeTile(score, contexts, 1);

toolkit.loadData(t1.xml);
const svg1 = toolkit.renderToSVG(1);
toolkit.loadData(t2.xml);
const svg2 = toolkit.renderToSVG(1);
// keysig=0 yields an empty keySig group; count sharp glyphs (SMuFL E262).
const sharps = (svg) => (svg.match(/E262/g) ?? []).length;
check("tile m1 (C major) shows no sharps", sharps(svg1) === 0);
check("tile m2 (after keysig=4s scoreDef) shows sharps on both staves", sharps(svg2) >= 8);
check("tile m2 keeps source note id", svg2.includes(`"n2"`));
check("cache keys differ across the key change", t1.key.split("-")[0] !== t2.key.split("-")[0]);

const outDir = join(here, "out");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "core-tile-m2.svg"), svg2);

// --- Cross-tile curve segmentation (synthetic fixture has m1->m2 slur+tie) ---
{
  const fx = readFileSync(join(here, "../fixtures/synthetic-context-changes.mei"), "utf8");
  const s = buildScore(fromDom(new DOMParser().parseFromString(fx, "application/xml").documentElement));
  const ctxs = resolveContexts(s);
  const curves = (svg, cls) => (svg.match(new RegExp(`class="${cls}`, "g")) ?? []).length;
  toolkit.loadData(synthesizeTile(s, ctxs, 0).xml);
  const svgA = toolkit.renderToSVG(1);
  toolkit.loadData(synthesizeTile(s, ctxs, 1).xml);
  const svgB = toolkit.renderToSVG(1);
  check("cross-tile slur: outgoing stub drawn in start tile", curves(svgA, "slur") >= 1);
  check("cross-tile tie: outgoing stub drawn in start tile", curves(svgA, "tie") >= 1);
  check("cross-tile slur: incoming stub drawn in end tile", curves(svgB, "slur") >= 1);
  check("cross-tile tie: incoming stub drawn in end tile", curves(svgB, "tie") >= 1);
  toolkit.loadData(synthesizeTile(s, ctxs, 0, 2).xml);
  const svgAB = toolkit.renderToSVG(1);
  check("window containing both anchors draws intact curves, no stubs", curves(svgAB, "slur") === 1 && curves(svgAB, "tie") === 1);
}

// --- Real corpus: every tile of every fixture loads and renders ---
for (const name of ["Bach-JS_Ein_feste_Burg.mei", "Beethoven_Hymn_to_joy.mei", "Bach-JS_BrandenburgConcert_No2_I_BWV1047.mei", "Beethoven_StringQuartet_Op18_No1.mei"]) {
  const xml = readFileSync(join(here, "../fixtures", name), "utf8");
  const s = buildScore(fromDom(new DOMParser().parseFromString(xml, "application/xml").documentElement));
  const ctxs = resolveContexts(s);
  let rendered = 0, failed = 0, contextChanges = 0;
  let prevHash = null;
  for (let i = 0; i < s.measures.length; i++) {
    const h = contextHash(ctxs[i]);
    if (prevHash !== null && h !== prevHash) contextChanges++;
    prevHash = h;
    const tile = synthesizeTile(s, ctxs, i);
    if (toolkit.loadData(tile.xml) && toolkit.renderToSVG(1).includes("<svg")) rendered++;
    else failed++;
  }
  check(`${name}: ${rendered}/${s.measures.length} tiles render (${contextChanges} context changes)`, failed === 0);
}

// --- A clef inside a measure reaches every voice of its staff (2026-12-02; core's clefs.ts) ---
// The file has the clef in ONE voice. Verovio reads a clef for its own layer only, so until then the other
// voice's notes were drawn at the old clef's height for the rest of the measure; a tile now carries a hidden
// copy. The reference is in the same drawing: voice 1's own C3 after its clef.
{
  const two = (v2) => `<?xml version="1.0"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="2" stem.dir="up"/><clef xml:id="k" shape="F" line="4"/><note xml:id="b" pname="c" oct="3" dur="2" stem.dir="up"/></layer><layer n="2">${v2}</layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const headY = (svg, id) => Number(new RegExp(`id="${id}"[\\s\\S]*?<use[^>]*transform="translate\\(\\d+, (\\d+)\\)`).exec(svg)?.[1]);
  for (const [label, v2] of [
    ["at the clef's moment", `<note xml:id="p" pname="c" oct="4" dur="2" stem.dir="down"/><note xml:id="q" pname="c" oct="3" dur="2" stem.dir="down"/>`],
    ["later than the clef", `<note xml:id="p" pname="c" oct="4" dur="2" dots="1" stem.dir="down"/><note xml:id="q" pname="c" oct="3" dur="4" stem.dir="down"/>`],
  ]) {
    const s = buildScore(fromDom(new DOMParser().parseFromString(two(v2), "application/xml").documentElement));
    toolkit.loadData(synthesizeTile(s, resolveContexts(s), 0).xml);
    const svg = toolkit.renderToSVG(1);
    const got = headY(svg, "q");
    const want = headY(svg, "b"); // the same C3, in the voice that carries the clef
    // (the copy is there as an empty group marked hidden: it is read, and nothing of it is drawn)
    const clefsDrawn = [...svg.matchAll(/<g[^>]*class="clef"[^>]*>/g)].filter((m) => !/visibility="hidden"/.test(m[0])).length;
    check(`a clef in one voice, the other voice's note ${label}: its C3 is drawn at the height of the first voice's C3 (y ${got}, ${want}), and one clef change is drawn, not two (${clefsDrawn} clefs with the tile's own)`, Number.isFinite(got) && got === want && clefsDrawn === 2);
  }
}

// --- The gaps of the second round, DRAWN (2026-12-02): each form as its command writes it, in the tiles the editor draws ---
// A hairpin between the hands and one with an end inside a note (stubbed over the barline), a rest and one chord
// note on the other staff, six eighths under one beam, a tie and an articulation with a side.
{
  const core = await import("../packages/core/dist/index.js");
  const { buildEventIndex, crossStaffRun } = core;
  const eighths = ["g4", "a4", "b4", "c5", "d5", "f5"].map((p, i) => `<note xml:id="e${i + 1}" pname="${p[0]}" oct="${p[1]}" dur="8"/>`).join("");
  const m = (n, upper, lower) => `<measure n="${n}" xml:id="g-m${n}"><staff n="1"><layer n="1">${upper}</layer></staff><staff n="2"><layer n="1">${lower}</layer></staff></measure>`;
  const xml = `<?xml version="1.0"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="3" meter.unit="4" keysig="0"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
${m(1, eighths, `<chord xml:id="ch" dur="2" dots="1"><note xml:id="ch1" pname="c" oct="3"/><note xml:id="ch2" pname="g" oct="3"/><note xml:id="ch3" pname="e" oct="4"/></chord>`)}
${m(2, `<note xml:id="h" pname="e" oct="5" dur="2" dots="1"/>`, `<note xml:id="l1" pname="c" oct="4" dur="4"/><rest xml:id="lr" dur="4"/><note xml:id="l2" pname="g" oct="3" dur="4"/>`)}
${m(3, `<note xml:id="x" pname="e" oct="5" dur="2"/><note xml:id="y" pname="d" oct="5" dur="4"/>`, `<note xml:id="b1" pname="c" oct="3" dur="2" dots="1"/>`)}
</section></score></mdiv></body></music></mei>`;
  const fresh = () => {
    const s = buildScore(fromDom(new DOMParser().parseFromString(xml, "application/xml").documentElement));
    const run = (cmd) => { cmd.apply({ score: s, index: buildEventIndex(s) }); return cmd; };
    const draw = (i) => { toolkit.loadData(synthesizeTile(s, resolveContexts(s), i).xml); return toolkit.renderToSVG(1); };
    return { s, run, draw, index: () => buildEventIndex(s) };
  };
  const count = (svg, cls) => (svg.match(new RegExp(`class="${cls}"`, "g")) ?? []).length;
  /** Where a hairpin starts and ends across the tile, and where a note stands. */
  const span = (svg) => { const p = /class="hairpin"[^>]*>\s*<polyline[^>]*points="([^"]+)"/.exec(svg); if (!p) return null; const xs = p[1].trim().split(/\s+/).map((q) => Number(q.split(",")[0])); return [Math.min(...xs), Math.max(...xs)]; };
  const noteX = (svg, id) => Number(new RegExp(`id="${id}"[\\s\\S]*?<use[^>]*transform="translate\\((\\d+),`).exec(svg)?.[1]);

  {
    const d = fresh();
    d.run(new core.CycleHairpinCommand("e1", "l2")); // from the right hand's first eighth to the left hand's last quarter, a bar on
    const [a, b] = [d.draw(0), d.draw(1)];
    check(`a hairpin from one hand to the other is drawn in the tile it starts in and in the one it ends in (${count(a, "hairpin")} + ${count(b, "hairpin")})`, count(a, "hairpin") === 1 && count(b, "hairpin") === 1);
  }
  {
    const d = fresh();
    d.run(new core.CycleHairpinCommand("e1", "h"));
    d.run(new core.HairpinMidCommand("h", "to")); // it ends at the middle of the held note of the next bar: beat 2.5 there
    const [a, b] = [d.draw(0), d.draw(1)];
    const end = span(b);
    const [l1, l2] = [noteX(b, "l1"), noteX(b, "l2")]; // the left hand's beats 1 and 3 of that bar
    check(`a hairpin that ENDS inside a note: drawn to the edge of its own tile, and in the next from the barline to between that bar's beats 1 and 3 (ends at x ${end?.[1]}; the beats at ${l1} and ${l2})`, count(a, "hairpin") === 1 && !!end && end[1] > l1 + 200 && end[1] < l2);
    const e = fresh();
    e.run(new core.CycleHairpinCommand("h", "y"));
    e.run(new core.HairpinMidCommand("h", "from")); // it starts at the middle of the held note
    const [c, f] = [e.draw(1), e.draw(2)];
    const start = span(c);
    check(`a hairpin that STARTS inside a note starts between that bar's beats 1 and 3, and arrives in the next tile (starts at x ${start?.[0]}; the beats at ${noteX(c, "l1")} and ${noteX(c, "l2")}; ${count(f, "hairpin")} there)`, !!start && start[0] > noteX(c, "l1") + 200 && start[0] < noteX(c, "l2") && count(f, "hairpin") === 1);
  }
  {
    const d = fresh();
    const run = crossStaffRun(d.s, d.index(), "l1", "h");
    d.run(new core.CrossStaffCommand(run.ids, run.staffN, run.rests));
    const svg = d.draw(1);
    const restStaff = /<g[^>]*class="staff"[\s\S]*?<g[^>]*class="staff"/.exec(svg);
    check(`rests go across the staves with their notes: the tile is given the rest on the upper staff and draws it (${count(svg, "rest")}; the run: ${run.ids.length} notes, ${run.rests.length} rest)`, count(svg, "rest") === 1 && run.rests.length === 1 && !!restStaff && /staff="1"/.test(synthesizeTile(d.s, resolveContexts(d.s), 1).xml.match(/<rest[^>]*>/)[0]));
  }
  {
    const d = fresh();
    const before = d.draw(0);
    d.run(new core.ChordNoteStaffCommand("ch", "ch3"));
    const svg = d.draw(0);
    const chord = (v) => /<g[^>]*id="ch"[\s\S]*?(?=<g[^>]*class="(?:staff|measure|barLine)")/.exec(v)?.[0] ?? v;
    const headY = (v, id) => Number(new RegExp(`id="${id}"[\\s\\S]*?<use[^>]*transform="translate\\(\\d+, (\\d+)\\)`).exec(v)?.[1]);
    check(`one note of a chord on the other staff: the chord keeps ONE stem (${count(chord(svg), "stem")}), and that note is drawn somewhere else than before (y ${headY(before, "ch3")} → ${headY(svg, "ch3")})`, count(chord(svg), "stem") === 1 && headY(before, "ch3") !== headY(svg, "ch3"));
  }
  {
    const d = fresh();
    const auto = (() => { const a = fresh(); a.run(new core.AutoBeamCommand([0])); return count(a.draw(0), "beam"); })();
    d.run(new core.JoinBeamCommand(["e1", "e6"]));
    check(`six eighths of a 3/4 bar under one beam by hand: one beam drawn (${count(d.draw(0), "beam")}), where the meter's own are three (${auto})`, count(d.draw(0), "beam") === 1 && auto === 3);
  }
  {
    const d = fresh();
    d.run(new core.ToggleTieCommand("h"));
    d.run(new core.FlipPlaceCommand("h", "tie"));
    d.run(new core.ToggleArticCommand(["y"], "stacc"));
    d.run(new core.FlipPlaceCommand("y", "articulation"));
    const [a, b] = [d.draw(1), d.draw(2)];
    check(`a tie with a side is drawn in both tiles it crosses (${count(a, "tie")} + ${count(b, "tie")}), and an articulation with a side is drawn (${count(b, "artic")})`, count(a, "tie") === 1 && count(b, "tie") === 1 && count(b, "artic") === 1);
  }
}

// --- What the album's fixes added, DRAWN (2026-12-02): each form as its command writes it, in the tiles the editor draws ---
// A clef before the piece's first note, a rest under a hand beam, a stack of fingers above and below, the slashes
// of a tremolo, and a hairpin with BOTH ends inside notes (by time at both ends, its notes in @plist).
{
  const core = await import("../packages/core/dist/index.js");
  const { buildEventIndex } = core;
  const m = (n, upper, lower) => `<measure n="${n}" xml:id="a-m${n}"><staff n="1"><layer n="1">${upper}</layer></staff><staff n="2"><layer n="1">${lower}</layer></staff></measure>`;
  const xml = `<?xml version="1.0"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="3" meter.unit="4" keysig="0"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
${m(1, `<note xml:id="e1" pname="g" oct="4" dur="8"/><rest xml:id="er" dur="8"/><note xml:id="e3" pname="b" oct="4" dur="8"/><note xml:id="e4" pname="c" oct="5" dur="8"/><note xml:id="q" pname="d" oct="5" dur="4"/>`, `<note xml:id="lo" pname="c" oct="4" dur="2" dots="1"/>`)}
${m(2, `<note xml:id="h" pname="e" oct="5" dur="2" dots="1"/>`, `<note xml:id="l1" pname="c" oct="4" dur="4"/><rest xml:id="lr" dur="4"/><note xml:id="l2" pname="g" oct="3" dur="4"/>`)}
${m(3, `<note xml:id="x" pname="e" oct="5" dur="2"/><note xml:id="y" pname="d" oct="5" dur="4"/>`, `<note xml:id="b1" pname="c" oct="3" dur="2" dots="1"/>`)}
</section></score></mdiv></body></music></mei>`;
  const s = buildScore(fromDom(new DOMParser().parseFromString(xml, "application/xml").documentElement));
  const run = (cmd) => { cmd.apply({ score: s, index: buildEventIndex(s) }); return cmd; };
  const draw = (i) => { toolkit.loadData(synthesizeTile(s, resolveContexts(s), i).xml); return toolkit.renderToSVG(1); };
  const count = (svg, cls) => (svg.match(new RegExp(`class="${cls}"`, "g")) ?? []).length;
  const noteX = (svg, id) => Number(new RegExp(`id="${id}"[\\s\\S]*?<use[^>]*transform="translate\\((\\d+),`).exec(svg)?.[1]);
  const headY = (svg, id) => Number(new RegExp(`id="${id}"[\\s\\S]*?<use[^>]*transform="translate\\(\\d+, (\\d+)\\)`).exec(svg)?.[1]);

  const plain = count(draw(0), "clef"); // each staff's own
  run(new core.InlineClefCommand("lo", { shape: "G", line: 2 })); // the bass staff changes to the treble before its first note
  run(new core.JoinBeamCommand(["e1", "e3"])); // an eighth, an eighth rest, an eighth
  run(new core.ToggleFingCommand("q", "1"));
  run(new core.ToggleFingCommand("q", "3", true));
  run(new core.FlipPlaceCommand("q", "fingering", [], 1)); // the stack's second finger, by itself, to the other side
  const first = draw(0);
  check(`a clef before the piece's first note: the staff's own clef is drawn and the change after it (${count(first, "clef")} clefs in the tile, ${plain} without it)`, plain === 2 && count(first, "clef") === 3);
  check(`a rest between the notes of a hand beam: one beam drawn, and the rest still drawn under it (${count(first, "beam")} beam, ${count(first, "rest")} rest)`, count(first, "beam") === 1 && count(first, "rest") === 1);
  const fingY = [...first.matchAll(/<g[^>]*class="fing"[^>]*>\s*<text[^>]*y="(\d+)"/g)].map((f) => Number(f[1]));
  const head = headY(first, "q");
  check(`a stack of two fingers, one turned by itself: one is drawn above its note and one below (fingers at y ${fingY.join(" and ")}, the notehead at ${head})`, fingY.length === 2 && Math.min(...fingY) < head && Math.max(...fingY) > head);

  // the slashes of a tremolo: the key steps them, and the drawing has the glyph of each (SMuFL E220 one, E221 two, E222 three)
  run(new core.OrnamentCycleCommand("y", "btrem"));
  const slashes = () => { const g = /class="bTrem">\s*<use xlink:href="#(E22[0-2])/.exec(draw(2))?.[1]; return g ? Number(g.slice(3)) + 1 : 0; };
  const seen = [slashes()];
  for (let i = 0; i < 3; i++) { run(new core.OrnamentAccidCycleCommand("y")); seen.push(slashes()); }
  check(`a tremolo's slashes, stepped on a quarter note: two as it is written, then three, one, two — each drawn (${seen.join(" ")})`, seen.join(" ") === "2 3 1 2");

  // both ends inside notes: from the middle of the held note of bar 2 to the middle of the half note of bar 3
  run(new core.CycleHairpinCommand("h", "x"));
  run(new core.HairpinMidCommand("h", "from"));
  run(new core.HairpinMidCommand("x", "to"));
  const hp = s.measures[1].children.find((c) => typeof c !== "string" && c.tag === "hairpin");
  const xs = (svg) => { const p = /class="hairpin"[^>]*>\s*<polyline[^>]*points="([^"]+)"/.exec(svg); if (!p) return null; const v = p[1].trim().split(/\s+/).map((q) => Number(q.split(",")[0])); return [Math.min(...v), Math.max(...v)]; };
  const [a, b] = [draw(1), draw(2)];
  const [from, to] = [xs(a), xs(b)];
  check(`a hairpin with BOTH ends inside notes is by time at both ends and names its two notes (tstamp ${hp?.attrs.tstamp}, tstamp2 ${hp?.attrs.tstamp2}, plist ${hp?.attrs.plist}; no startid, no endid: ${hp?.attrs.startid === undefined && hp?.attrs.endid === undefined})`, hp?.attrs.tstamp === "2.5" && hp?.attrs.tstamp2 === "1m+2" && hp?.attrs.plist === "#h #x" && hp?.attrs.startid === undefined && hp?.attrs.endid === undefined);
  check(`… and is drawn so: it starts between its bar's beats 1 and 3 (x ${from?.[0]}; the beats at ${noteX(a, "l1")} and ${noteX(a, "l2")}), and in the next tile ends between that bar's beats 1 and 3 (x ${to?.[1]}; the beats at ${noteX(b, "x")} and ${noteX(b, "y")})`, !!from && !!to && from[0] > noteX(a, "l1") + 200 && from[0] < noteX(a, "l2") && to[1] > noteX(b, "x") + 200 && to[1] < noteX(b, "y"));
}

// --- A beam over a barline, DRAWN (2026-12-03): the join's <beamSpan>, one beam in the whole document, each measure's part in its tile ---
{
  const core = await import("../packages/core/dist/index.js");
  const { buildEventIndex, serialize } = core;
  const eighths = (tag, pitches) => pitches.map((p, i) => `<note xml:id="${tag}${i + 1}" pname="${p[0]}" oct="${p[1]}" dur="8"/>`).join("");
  const m = (n, upper, lower) => `<measure n="${n}" xml:id="s-m${n}"><staff n="1"><layer n="1">${upper}</layer></staff><staff n="2"><layer n="1">${lower}</layer></staff></measure>`;
  const xml = `<?xml version="1.0"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="2" meter.unit="4" keysig="0"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
${m(1, eighths("a", ["g4", "a4", "b4", "c5"]), eighths("c", ["c3", "d3", "e3", "f3"]))}
${m(2, eighths("b", ["d5", "c5", "b4", "a4"]), eighths("d", ["g3", "f3", "e3", "d3"]))}
${m(3, `<note xml:id="z" pname="g" oct="4" dur="2"/>`, `<note xml:id="zz" pname="c" oct="3" dur="2"/>`)}
</section></score></mdiv></body></music></mei>`;
  const s = buildScore(fromDom(new DOMParser().parseFromString(xml, "application/xml").documentElement));
  const run = (cmd) => { cmd.apply({ score: s, index: buildEventIndex(s) }); return cmd; };
  const count = (svg, cls) => (svg.match(new RegExp(`class="${cls}"`, "g")) ?? []).length;
  const polygons = (svg) => (svg.match(/<polygon/g) ?? []).length;
  const tile = (i) => { toolkit.setOptions(TILE_OPTIONS); toolkit.loadData(synthesizeTile(s, resolveContexts(s), i).xml); return toolkit.renderToSVG(1); };
  const whole = () => {
    toolkit.setOptions({ pageWidth: 2100, pageHeight: 2970, scale: 40, adjustPageHeight: true, breaks: "auto" });
    toolkit.loadData(`<?xml version="1.0"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv>${serialize(s.scoreEl)}</mdiv></body></music></mei>`);
    const svg = toolkit.renderToSVG(1);
    toolkit.setOptions(TILE_OPTIONS);
    return svg;
  };
  run(new core.AutoBeamCommand([0, 1]));
  const before = whole();
  check(`beamed by the meter, the whole document has a beam per beat and staff, and no flag (${count(before, "beam")} beams, ${count(before, "flag")} flags)`, count(before, "beam") === 8 && count(before, "flag") === 0);
  // the upper staff: the last two eighths of bar 1 and the first two of bar 2; the lower: one note on each side
  run(new core.JoinBeamCommand(["a3", "b2"]));
  run(new core.JoinBeamCommand(["c4", "d1"]));
  const page = whole();
  check(`two beams over the barline, one on each staff: the whole document draws each as ONE beam — the measures' own beams lifted where their notes went under it, and a flag only on the two notes those lifted pairs left alone, c3 and d2 (${count(page, "beamSpan")} beamSpan, ${count(page, "beam")} beams, ${polygons(page)} polygons, ${count(page, "flag")} flags)`,
    count(page, "beamSpan") === 2 && count(page, "beam") === 4 && count(page, "flag") === 2 && polygons(page) === 6);
  const [t0, t1] = [tile(0), tile(1)];
  const part = (svg) => `${count(svg, "beamSpan")} span ${count(svg, "beam")} beam ${count(svg, "flag")} flag`;
  // bar 1: (a1 a2) and the pair a3 a4 as the span's part above; (c1 c2), c3 left alone and c4 — one note of its span here — below
  check(`a tile draws each measure's PART: the upper staff's pair at the barline beamed, the lower staff's one note there with its flag as the note beside it (${part(t0)} · ${part(t1)})`,
    part(t0) === "1 span 2 beam 2 flag" && part(t1) === "1 span 2 beam 2 flag");
  check(`… and Verovio matched every span it was given: no stub names a note outside its tile (${[0, 1].map((i) => (synthesizeTile(s, resolveContexts(s), i).xml.match(/<beamSpan[^>]*>/g) ?? []).map((t) => /plist="([^"]*)"/.exec(t)[1]).join(" | ")).join(" · ")})`,
    [0, 1].every((i) => { const x = synthesizeTile(s, resolveContexts(s), i).xml; return (x.match(/<beamSpan[^>]*>/g) ?? []).every((t) => /plist="([^"]*)"/.exec(t)[1].split(" ").every((ref) => x.includes(`xml:id="${ref.slice(1)}"`))); }));
  // lifted with either measure: the auto-beam of bar 2 takes both, and bar 1's pair keeps a beam of its own
  run(new core.AutoBeamCommand([1]));
  const after = whole();
  check(`alt+b in the second measure takes both off: no beamSpan left, that measure by the meter, and in the first the pair a3 a4 keeps a beam of its own — c3 and c4, each left alone, keep their flags (${count(after, "beamSpan")} beamSpan, ${count(after, "beam")} beams, ${count(after, "flag")} flags)`,
    count(after, "beamSpan") === 0 && count(after, "beam") === 7 && count(after, "flag") === 2);
}

// --- An ossia's marks, DRAWN (2026-12-05; the third round: a dynamic on an ossia note stood under the MAIN staff, a fermata on its rest beside the main rest's) ---
{
  const core = await import("../packages/core/dist/index.js");
  const { serialize, withOssias, buildEventIndex } = core;
  const xml = (marks) => `<?xml version="1.0"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="om1">
<ossia xml:id="oss"><oStaff n="1"><layer n="1"><note xml:id="oo1" pname="e" oct="5" dur="2"/><rest xml:id="oo2" dur="2"/></layer></oStaff>
<staff n="1"><layer n="1"><note xml:id="on1" pname="c" oct="5" dur="2"/><rest xml:id="on2" dur="2"/></layer></staff></ossia>
<staff n="2"><layer n="1"><note xml:id="ob1" pname="c" oct="3" dur="1"/></layer></staff>
${marks}
</measure></section></score></mdiv></body></music></mei>`;
  // as battuta wrote them until now: every mark with the main staff's number
  const OLD = `<dynam xml:id="odm" staff="1" startid="#on1">p</dynam><dynam xml:id="odo" staff="1" startid="#oo1">f</dynam><fermata xml:id="ofm" staff="1" startid="#on2"/><fermata xml:id="ofo" staff="1" startid="#oo2"/>`;
  const ys = (el) => {
    const out = [];
    (function walk(n) {
      if (n.nodeType !== 1) return;
      for (const a of ["d", "points"]) { const v = n.getAttribute(a); if (v) { const nums = v.match(/-?[\d.]+/g).map(Number); for (let i = 1; i < nums.length; i += 2) out.push(nums[i]); } }
      const m = /translate\(\s*-?[\d.]+[ ,]+(-?[\d.]+)/.exec(n.getAttribute("transform") ?? ""); if (m) out.push(Number(m[1]));
      if (n.getAttribute("y")) out.push(Number(n.getAttribute("y")));
      for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
    })(el);
    return out;
  };
  /** Where each mark stands against the two staves: "above the ossia", "under the ossia" (between the two), "under the main staff" … */
  const places = (mei) => {
    toolkit.setOptions({ pageWidth: 2100, pageHeight: 2970, scale: 40, adjustPageHeight: true, breaks: "auto" });
    toolkit.loadData(mei);
    const svg = new DOMParser().parseFromString(toolkit.renderToSVG(1), "image/svg+xml");
    toolkit.setOptions(TILE_OPTIONS);
    const gs = [...svg.getElementsByTagName("g")];
    const lines = (g) => [...g.childNodes].filter((c) => c.nodeName === "path").flatMap(ys);
    const small = lines(gs.find((g) => g.getAttribute("class") === "oStaff"));
    const main = lines(gs.filter((g) => g.getAttribute("class") === "staff")[0]);
    const where = (id) => {
      const g = gs.find((x) => x.getAttribute("id") === id);
      const v = g ? ys(g) : [];
      if (!v.length) return "not drawn";
      const y = (Math.min(...v) + Math.max(...v)) / 2;
      return y < Math.min(...small) ? "above the ossia" : y <= Math.max(...small) ? "in the ossia" : y < Math.min(...main) ? "under the ossia" : y <= Math.max(...main) ? "in the main staff" : "under the main staff";
    };
    return Object.fromEntries(["odm", "odo", "ofm", "ofo"].map((id) => [id, where(id)]));
  };
  const wrap = (scoreXml) => `<?xml version="1.0"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv>${scoreXml}</mdiv></body></music></mei>`;
  const old = places(xml(OLD));
  check(`the file as it was written until now, for the record: the ossia's dynamic stands ${old.odo} and its fermata ${old.ofo} — both by the main staff`, old.odo === "under the main staff" && old.ofo !== "above the ossia");
  const s = buildScore(fromDom(new DOMParser().parseFromString(xml(OLD), "application/xml").documentElement));
  const saved = () => wrap(withOssias(s, () => serialize(s.scoreEl)));
  const now = places(saved());
  check(`read and saved, the same marks name no staff, and each is drawn by the staff its note stands in: the ossia's dynamic ${now.odo}, its fermata ${now.ofo}; the main text's dynamic ${now.odm}, its fermata ${now.ofm}`,
    now.odo === "under the ossia" && now.ofo === "above the ossia" && now.odm === "under the main staff" && now.ofm === "under the ossia");
  // the other way round: swapped, the marks that were the main text's are the ones drawn by the small staff
  new core.SwapOssiaCommand(0, 1).apply({ score: s, index: buildEventIndex(s) });
  const swapped = places(saved());
  check(`swapped, the two texts change staves and each takes its marks along: what was the main text's dynamic stands ${swapped.odm}, what was the ossia's ${swapped.odo}`, swapped.odm === "under the ossia" && swapped.odo === "under the main staff" && swapped.ofm === "above the ossia");
}

process.exit(failures ? 1 : 0);
