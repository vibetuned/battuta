/**
 * The figures that are scores made IN the editor.
 *
 * build-figures.mjs engraves two kinds of snippet: the ones written out in
 * that file, and — for what 1.4.0 added — scores as battuta SAVED them.
 * This script makes the second kind. Each recipe below is a few typed
 * notes and then the editor's own commands on them: the methods of
 * `DocumentSession` (apps/editor/src/session.ts), the ones the keys call.
 * The session saves, and the `<scoreDef>` and `<section>` of that file —
 * the ids nothing points at taken out — go to editor-figures.json, which
 * build-figures.mjs reads. So such a figure cannot show a form the editor
 * does not write.
 *
 * The session is TypeScript and reads `@battuta/core`: esbuild bundles
 * both, the core from its SOURCE (packages/core/src), not from a built
 * `dist` that could be behind it.
 *
 * Like the shots, this is NOT part of `npm run assets`: its output is
 * committed, and building the site needs neither the editor nor the core.
 * Run it after changing a recipe, or when a command writes another form:
 *
 *   npm run figures:editor     then     npm run figures
 *
 * Every run of the same recipes on the same code writes the same file.
 */
import { build } from "esbuild";
import { rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "../..");
const outFile = join(here, "editor-figures.json");

/**
 * The editor's session, the commands it loads after startup and an XML
 * parser, as ONE module: the session asks `src/rare.ts` for the late
 * commands, so a second copy of that module would leave every one of them
 * "still loading".
 */
async function loadEditor() {
  const tmp = join(here, ".editor-session.generated.mjs");
  await build({
    stdin: {
      contents: [
        'export { DocumentSession } from "./src/session";',
        'export { installRare } from "./src/rare";',
        'export * as rareCommands from "@battuta/core/rare";',
        'export { SetWordsCommand } from "@battuta/core";',
        'export { DOMParser } from "@xmldom/xmldom";',
      ].join("\n"),
      resolveDir: join(repo, "apps/editor"),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    outfile: tmp,
    logLevel: "warning",
    plugins: [
      {
        name: "core-from-source",
        setup(b) {
          b.onResolve({ filter: /^@battuta\/core(\/rare)?$/ }, (a) => ({
            path: join(repo, "packages/core/src", a.path.endsWith("/rare") ? "rare.ts" : "index.ts"),
          }));
        },
      },
    ],
  });
  try {
    return await import(pathToFileURL(tmp).href);
  } finally {
    rmSync(tmp, { force: true });
  }
}

const { DocumentSession, installRare, rareCommands, SetWordsCommand, DOMParser: XmlDomParser } = await loadEditor();
installRare(rareCommands);
// The session parses with the browser's DOMParser and asks the document
// for a <parsererror>; xmldom throws instead, so there is none to find.
globalThis.DOMParser = class {
  parseFromString(xml, type) {
    const doc = new XmlDomParser().parseFromString(xml, type);
    doc.querySelector = () => null;
    return doc;
  }
};

// ---------------------------------------------------------------------------
// What is typed before the commands run
// ---------------------------------------------------------------------------

const pitch = (p) => {
  const m = /^([a-g])(s|f|n)?(\d)$/.exec(p);
  return `pname="${m[1]}" oct="${m[3]}"${m[2] ? ` accid="${m[2]}"` : ""}`;
};

/** "a:c5/4 b:d5/8. r1:r/4" → notes and rests, each with its id: id:pitch/duration, a dot per dot. */
const ev = (specs) =>
  specs
    .trim()
    .split(/\s+/)
    .map((s) => {
      const [id, rest] = s.split(":");
      const [p, durDots] = rest.split("/");
      const dots = (durDots.match(/\./g) ?? []).length;
      const dur = durDots.replace(/\./g, "");
      const d = dots ? ` dots="${dots}"` : "";
      if (p === "r") return `<rest xml:id="${id}" dur="${dur}"${d}/>`;
      const m = /^([a-g])(s|f|n)?(\d)$/.exec(p);
      return `<note xml:id="${id}" pname="${m[1]}" oct="${m[3]}" dur="${dur}"${d}${m[2] ? ` accid="${m[2]}"` : ""}/>`;
    })
    .join("");

/** A chord: its id, its duration, and "n1:c4 n2:e4" for its notes. */
const chord = (id, dur, notes) =>
  `<chord xml:id="${id}" dur="${dur}">${notes
    .trim()
    .split(/\s+/)
    .map((n) => {
      const [nid, p] = n.split(":");
      return `<note xml:id="${nid}" ${pitch(p)}/>`;
    })
    .join("")}</chord>`;

/** A score: `measures` is a list of measures, each a list of staves, each one voice or a list of voices. */
const doc = ({ meter = "4/4", keysig = "0", clefs = ["G2"], measures }) => {
  const [count, unit] = meter.split("/");
  const defs = clefs.map((c, i) => `<staffDef n="${i + 1}" lines="5" clef.shape="${c[0]}" clef.line="${c[1]}"/>`).join("");
  const grp = clefs.length > 1 ? `<staffGrp symbol="brace" bar.thru="true">${defs}</staffGrp>` : `<staffGrp>${defs}</staffGrp>`;
  const ms = measures
    .map(
      (staves, i) =>
        `<measure n="${i + 1}">${staves
          .map((layers, s) => `<staff n="${s + 1}">${(Array.isArray(layers) ? layers : [layers]).map((l, k) => `<layer n="${k + 1}">${l}</layer>`).join("")}</staff>`)
          .join("")}</measure>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title/></titleStmt><pubStmt/></fileDesc></meiHead><music><body><mdiv><score><scoreDef meter.count="${count}" meter.unit="${unit}" keysig="${keysig}">${grp}</scoreDef><section>${ms}</section></score></mdiv></body></music></mei>`;
};

const open = (o) => new DocumentSession(doc(o));
const G = { shape: "G", line: 2 };
const F = { shape: "F", line: 4 };

/** Press a cycling key until it gives what is wanted — and fail when it never does. */
const until = (press, want, max = 8) => {
  let r = press();
  for (let i = 0; i < max && !want(r); i++) r = press();
  if (!want(r)) throw new Error(`never reached: ${JSON.stringify(r)}`);
  return r;
};
/** The ornament key, pressed until the saved file has what is wanted. */
const ornament = (s, id, has) =>
  until(
    () => {
      s.cycleOrnament(id);
      return s.saveDocument();
    },
    has,
  );

// ---------------------------------------------------------------------------
// The figures, in the order the guide's pages have them. `make` returns the
// session to save; `alt` is the picture's text, as in build-figures.mjs.
// ---------------------------------------------------------------------------

const FIGURES = [
  // structure
  {
    name: "pickup",
    alt: "A measure holding one quarter note before the first full measure of a piece in three-four",
    make() {
      const s = open({ meter: "3/4", measures: [[ev("r1:r/4 r2:r/4 a:g4/4")], [ev("b:c5/2 c:e5/4")], [ev("d:d5/2.")]] });
      s.toggleShortMeasure(0);
      return s;
    },
  },
  {
    name: "barlines",
    alt: "A double barline after the first measure, a double barline inside the second measure before its third note, and a final barline",
    make() {
      const s = open({ measures: [[ev("a:c5/2 b:e5/2")], [ev("c:g5/4 d:f5/4 e:e5/4 f:d5/4")], [ev("g:c5/1")]] });
      s.cycleBarlines(0, null);
      until(() => s.cycleBarlines(1, "e"), (r) => r.where === "inside" && r.form === "dbl");
      until(() => s.cycleBarlines(2, null), (r) => r.form === "end");
      return s;
    },
  },
  {
    name: "hidden-rests",
    alt: "Two voices on one staff: the lower voice enters on the third beat of the first measure and stops after the second beat of the next, with no rest drawn where it is silent",
    make() {
      const s = open({ measures: [[[ev("a:e5/2 b:d5/2"), ev("r1:r/2 c:g4/4 d:f4/4")]], [[ev("e:c5/1"), ev("f:e4/2 r2:r/2")]]] });
      s.toggleSpace(["r1"]);
      s.toggleSpace(["r2"]);
      return s;
    },
  },
  {
    name: "ossia",
    alt: "A small staff above the second measure with an easier version of it: two quarters and a half where the main text has four eighths and a half",
    make() {
      const s = open({ measures: [[ev("a:c5/4 b:e5/4 c:g5/2")], [ev("d:f5/8 e:e5/8 f:d5/8 g:c5/8 h:b4/2")], [ev("i:c5/1")]] });
      s.autoBeam([1]);
      s.makeOssia(1, 1);
      // swapped in, the ossia is what note entry works on; then swapped back
      s.swapOssia(1, 1);
      s.enterEvent(s.index.eventsAt(1, 1, 1)[0], { kind: "note", pname: "f", oct: 5, dur: "4" });
      s.enterEvent(s.index.eventsAt(1, 1, 1)[1], { kind: "note", pname: "d", oct: 5, dur: "4" });
      s.swapOssia(1, 1);
      return s;
    },
  },
  {
    name: "meter-symbols",
    alt: "The common-time sign at the first measure and the cut-time sign at the second",
    make() {
      const s = open({ measures: [[ev("a:c5/2 b:e5/2")], [ev("c:g5/2 d:e5/2")]] });
      s.changeContext(0, { meter: { count: "4", unit: "4", sym: "common" } });
      s.changeContext(1, { meter: { count: "2", unit: "2", sym: "cut" } });
      return s;
    },
  },
  {
    name: "clef-inside",
    alt: "A bass clef inside a measure, before its third note",
    make() {
      const s = open({ measures: [[ev("a:c5/4 b:g4/4 c:c4/4 d:g3/4")], [ev("e:c3/1")]] });
      s.clefFrom("c", F);
      return s;
    },
  },
  {
    name: "clef-first-note",
    alt: "A piano brace whose lower staff begins with its own bass clef and then a treble clef before the first note; the bass clef returns at the barline",
    marginLeft: 60,
    make() {
      const s = open({ clefs: ["G2", "F4"], measures: [[ev("a:e5/2 b:d5/2"), ev("c:c5/2 d:b4/2")], [ev("e:c5/1"), ev("f:c3/1")]] });
      s.clefFrom("c", G);
      s.changeContext(1, { clef: F, staffN: 2 });
      return s;
    },
  },
  {
    name: "score-texts",
    alt: "The head of a first page: the title Melodie, a subtitle and a dedication under it, the composer at the right, and a footnote at the foot of the page",
    // the first page, as the page view lays it out: its header and its footer drawn
    options: { breaks: "auto", header: "auto", footer: "auto", adjustPageWidth: false, adjustPageHeight: false, pageWidth: 1500, pageHeight: 640, pageMarginLeft: 60, pageMarginRight: 60, pageMarginTop: 50, pageMarginBottom: 50 },
    make() {
      const s = open({ meter: "3/4", measures: [[ev("a:e5/4 b:d5/4 c:c5/4")], [ev("d:g5/2.")], [ev("e:f5/4 f:e5/4 g:d5/4")], [ev("h:c5/2.")]] });
      s.setScoreText("Robert Schumann", "*) The small notes may be left out.", { text: "Melodie", subtitle: "from the Album for the Young" }, "(To my children.)");
      s.cycleBarlines(3, null);
      s.cycleBarlines(3, null);
      return s;
    },
  },
  // rhythm
  {
    name: "tuplet-number",
    alt: "Two triplets with their 3, then two triplets without it",
    make() {
      const s = open({ meter: "2/4", measures: [[ev("a:c5/4 b:e5/4")], [ev("c:g5/4 d:e5/4")]] });
      // a triplet where the quarter stands, then its two other notes typed onto the rests it leaves
      const triplet = (m, id, pitches) => {
        s.toggleTuplet([id]);
        const at = s.index.eventsAt(m, 1, 1).indexOf(id);
        pitches.forEach(([pname, oct], i) => s.enterEvent(s.index.eventsAt(m, 1, 1)[at + 1 + i], { kind: "note", pname, oct, dur: "8" }));
      };
      triplet(0, "a", [["e", 5], ["g", 5]]);
      triplet(0, "b", [["g", 5], ["c", 6]]);
      triplet(1, "c", [["e", 5], ["c", 5]]);
      triplet(1, "d", [["c", 5], ["g", 4]]);
      s.autoBeam([0, 1]);
      s.tupletNumber(["c", "d"]);
      return s;
    },
  },
  {
    name: "beam-hand",
    alt: "Eighth notes: a note, a rest and two notes under one beam; in the next measure a beam of four broken into two and two",
    make() {
      const s = open({ measures: [[ev("a:c5/8 r1:r/8 b:e5/8 c:g5/8 d:f5/8 e:e5/8 f:d5/8 g:c5/8")], [ev("h:e5/8 i:f5/8 j:g5/8 k:a5/8 l:g5/8 m:f5/8 n:e5/8 o:d5/8")]] });
      s.autoBeam([0, 1]);
      s.joinBeam(["a", "r1", "b", "c"]);
      s.breakBeam("j");
      return s;
    },
  },
  {
    name: "beam-barline",
    alt: "Two eighth notes at the end of a measure and two at the start of the next under one beam that crosses the barline",
    make() {
      const s = open({ meter: "2/4", measures: [[ev("a:c5/4 b:d5/8 c:e5/8")], [ev("d:f5/8 e:g5/8 f:e5/4")]] });
      s.joinBeam(["b", "c", "d", "e"]);
      return s;
    },
  },
  {
    name: "cross-staff",
    alt: "A left-hand run of eighth notes that climbs onto the upper staff from its third note, the first beam drawn between the two staves; then a chord of the lower staff, and the same chord with its top note drawn on the upper staff, joined by the stem",
    marginLeft: 60,
    make() {
      const s = open({
        clefs: ["G2", "F4"],
        measures: [
          [ev("u1:r/4 u2:r/2."), ev("a:c3/8 b:g3/8 c:e4/8 d:g4/8 e:c5/8 f:e5/8 g:g5/8 h:e5/8")],
          [ev("u3:r/2 u4:r/2"), chord("ch", "2", "n1:c3 n2:g3 n3:e4 n4:c5") + chord("ci", "2", "o1:c3 o2:g3 o3:e4 o4:c5")],
        ],
      });
      s.autoBeam([0]);
      s.crossStaff("c", "u2");
      s.toggleSpace(["u2"]); // the right hand's rest under the run is not printed
      s.chordNoteStaff("ci", "o4");
      s.toggleSpace(["u3"]);
      s.toggleSpace(["u4"]);
      return s;
    },
  },
  {
    name: "grace-more",
    alt: "Two small notes in a group before a note, a small chord before a note, and two small notes after a trilled whole note",
    make() {
      const s = open({ measures: [[ev("a:d5/16 b:e5/16 c:f5/8 d:e5/4 e:d5/2")], [`${chord("g1", "8", "x1:c5 x2:e5")}${ev("h:d5/8 i:c5/4 j:b4/2")}`], [ev("k:d5/2. l:c5/8 m:d5/8")], [ev("n:e5/1")]] });
      // twice each: slashed, then the plain small note
      s.toggleGrace("b", "c");
      s.toggleGrace("b", "c");
      s.toggleGrace("a", "b");
      s.toggleGrace("a", "b");
      s.toggleGrace("g1", "h");
      ornament(s, "k", (x) => /<trill /.test(x));
      s.afterGrace("l", "m");
      s.afterGrace("k", "l");
      return s;
    },
  },
  // note entry
  {
    name: "double-flat",
    alt: "A B with a double flat before it",
    make() {
      const s = open({ measures: [[ev("a:b4/2 b:a4/2")]] });
      s.toggleAccidental(["a"], "ff");
      return s;
    },
  },
  {
    name: "other-name",
    alt: "A G sharp, then the same key written as A flat",
    make() {
      const s = open({ measures: [[ev("a:gs4/2 b:gs4/2")]] });
      s.respell("b");
      return s;
    },
  },
  {
    name: "chord-octave",
    alt: "A C major triad, then the same chord with its top note an octave higher",
    make() {
      const s = open({ measures: [[chord("c1", "2", "n1:c4 n2:e4 n3:g4") + chord("c2", "2", "m1:c4 m2:e4 m3:g4")]] });
      s.chordNoteOctave("c2", "m3", 1);
      return s;
    },
  },
  {
    name: "third-dot",
    alt: "A quarter note with three dots",
    make() {
      const s = open({ measures: [[ev("a:c5/4 r1:r/4 b:e5/4 r2:r/4")]] });
      s.toggleDot("a");
      s.toggleDot(s.index.eventsAt(0, 1, 1)[0]);
      s.toggleDot(s.index.eventsAt(0, 1, 1)[0]);
      return s;
    },
  },
  // marks
  {
    name: "tie-voices",
    alt: "A quarter note of the lower voice tied to a half note of the same pitch in the upper voice",
    make() {
      const s = open({ measures: [[[ev("a:e5/4 b:d5/4 c:g4/2"), ev("d:c4/4 e:g4/4 f:c4/2")]], [[ev("g:c5/1"), ev("h:e4/1")]]] });
      s.toggleVoiceTie("e", "c");
      return s;
    },
  },
  {
    name: "open-arcs",
    alt: "A tie that runs from a note out to a repeat barline, and a slur that comes in from the barline to the next measure's first note",
    make() {
      const s = open({ measures: [[ev("a:c5/2 b:e5/2")], [ev("c:g5/2 d:e5/2")], [ev("e:c5/1")]] });
      s.openArc("b", "tie");
      until(() => s.openArc("c", "slur"), (r) => r === "in");
      s.toggleEndRepeat(0);
      return s;
    },
  },
  {
    name: "other-side",
    alt: "A fingering, a slur and a staccato dot above their notes and a stem up; then the same four on the other side",
    make() {
      const s = open({ measures: [[ev("a:c5/4 b:d5/4 c:e5/4 d:a4/4")], [ev("e:c5/4 f:d5/4 g:e5/4 h:a4/4")]] });
      for (const [x, y, z] of [
        ["a", "b", "c"],
        ["e", "f", "g"],
      ]) {
        s.toggleFing(x, "1", false);
        s.toggleSlur(x, y);
        s.toggleArtic([z], "stacc");
      }
      // the second measure's four, each turned until it is on the other side
      s.flipPlace("e", "fingering");
      until(() => s.flipPlace("e", "slur"), (r) => /below/.test(r));
      until(() => s.flipPlace("g", "articulation"), (r) => /below/.test(r));
      until(() => s.flipPlace("h", "stem"), (r) => /down/.test(r));
      return s;
    },
  },
  {
    name: "breath",
    alt: "A breath mark after a note, and a caesura before a barline",
    make() {
      const s = open({ measures: [[ev("a:c5/4 b:e5/4 c:g5/4 d:e5/4")], [ev("e:c5/1")]] });
      s.cycleBreath("b");
      until(() => s.cycleBreath("d"), (r) => r === "caesura");
      return s;
    },
  },
  {
    name: "ornament-accidental",
    alt: "A trill with a sharp above it, a mordent with a sharp below it, and tremolo strokes: two, three and one",
    make() {
      const s = open({ measures: [[ev("a:d5/2 b:c5/2")], [ev("c:e5/4 d:e5/4 g:e5/2")]] });
      ornament(s, "a", (x) => /<trill /.test(x));
      s.cycleOrnamentAccid("a");
      ornament(s, "b", (x) => /<mordent /.test(x));
      until(() => s.cycleOrnamentAccid("b"), (r) => /below/.test(r));
      const tremolo = (id) => ornament(s, id, (x) => new RegExp(`xml:id="${id}"[^>]*stem.mod`).test(x) || new RegExp(`<bTrem[^>]*>\\s*<note[^>]*xml:id="${id}"`).test(x));
      tremolo("c");
      tremolo("d");
      tremolo("g");
      // the same key steps a tremolo's slashes: two as written, three, and round to one
      s.cycleOrnamentAccid("d");
      s.cycleOrnamentAccid("g");
      s.cycleOrnamentAccid("g");
      return s;
    },
  },
  {
    name: "fermata-barline",
    alt: "A fermata over a barline",
    make() {
      const s = open({ measures: [[ev("a:c5/2 b:e5/2")], [ev("c:g5/1")]] });
      s.barlineFermata("b");
      return s;
    },
  },
  {
    name: "bracket-chord",
    alt: "A square bracket beside a three-note chord",
    make() {
      const s = open({ measures: [[chord("c1", "2", "n1:e4 n2:g4 n3:c5") + chord("c2", "2", "m1:d4 m2:g4 m3:b4")]] });
      s.cycleBracket("c1");
      return s;
    },
  },
  {
    name: "editorial",
    alt: "A sharp in parentheses, a piano mark in parentheses, and a dashed hairpin",
    make() {
      const s = open({ measures: [[ev("a:fs4/4 b:g4/4 c:a4/4 d:b4/4")], [ev("e:c5/4 f:b4/4 g:a4/4 h:g4/4")]] });
      s.toggleEnclose("a");
      s.setDynam("c", "p");
      s.toggleEnclose("c");
      s.cycleHairpin("e", "h");
      s.editorialHairpin("e", "h");
      return s;
    },
  },
  {
    name: "line-notes",
    alt: "Three lines from one note to the next: solid, dotted and wavy",
    make() {
      const s = open({ measures: [[ev("a:c4/2 b:c5/2")], [ev("c:e5/2 d:e4/2")], [ev("e:g4/2 f:g5/2")]] });
      s.cycleLine("a", "b");
      until(() => s.cycleLine("c", "d"), (r) => r === "dotted");
      until(() => s.cycleLine("e", "f"), (r) => r === "wavy");
      return s;
    },
  },
  {
    name: "dynamics-all",
    alt: "The fifteen dynamics of the grid under fifteen notes: pp, p, mp, mf, f, ff, fff, fp, sfp, sf, sfz, fz, rf, rinf, rfz",
    make() {
      const all = ["pp", "p", "mp", "mf", "f", "ff", "fff", "fp", "sfp", "sf", "sfz", "fz", "rf", "rinf", "rfz"];
      const ids = all.map((_, i) => `d${i}`);
      const five = (from) => ev(ids.slice(from, from + 5).map((id) => `${id}:c5/4`).join(" "));
      const s = open({ meter: "5/4", measures: [[five(0)], [five(5)], [five(10)]] });
      all.forEach((d, i) => s.setDynam(ids[i], d));
      return s;
    },
  },
  {
    name: "hairpin-one-note",
    alt: "A crescendo, a diminuendo and a swell, each under a single whole note",
    make() {
      const s = open({ measures: [[ev("a:c5/1")], [ev("b:e5/1")], [ev("c:g5/1")]] });
      s.hairpinAlone("a", "cres");
      s.hairpinAlone("b", "dim");
      s.hairpinAlone("c", "swell");
      return s;
    },
  },
  {
    name: "hairpin-inside",
    alt: "A crescendo that begins on the first note and ends at the middle of a whole note in the next measure",
    make() {
      const s = open({ measures: [[ev("a:c5/4 b:d5/4 c:e5/2")], [ev("d:g5/1")]] });
      s.cycleHairpin("a", "d");
      s.hairpinMid("d", "to");
      return s;
    },
  },
  {
    name: "pedal-signs",
    alt: "Ped. under the first note, a release sign and Ped. under the third, and a release sign under the last",
    make() {
      const s = open({ clefs: ["F4"], measures: [[ev("a:c3/4 b:g3/4 c:c3/4 d:g3/4")], [ev("e:c3/1")]] });
      s.pedalSign("a");
      until(() => s.pedalSign("c"), (r) => r === "bounce");
      until(() => s.pedalSign("e"), (r) => r === "up");
      return s;
    },
  },
  {
    name: "fingers-row",
    alt: "Three fingerings stacked over one note, and the same three in a row over the next",
    make() {
      const s = open({ measures: [[ev("a:d5/2 b:c5/2")]] });
      for (const id of ["a", "b"]) {
        s.toggleFing(id, "1", false);
        s.toggleFing(id, "3", true);
        s.toggleFing(id, "2", true);
      }
      s.fingerRow("b");
      return s;
    },
  },
  {
    name: "words",
    alt: "The tempo word Lento above the staff, dolce below it, and cresc. followed by a dashed line",
    make() {
      const s = open({ meter: "3/4", measures: [[ev("a:e5/4 b:d5/4 c:c5/4")], [ev("d:d5/4 e:e5/4 f:f5/4")], [ev("g:g5/4 h:a5/4 i:b5/4")], [ev("j:c6/2.")]] });
      // the two lanes write through this command (the Words plugin sends it as core.setWords)
      s.execute(new SetWordsCommand("a", "Lento", "tempo"));
      s.execute(new SetWordsCommand("a", "dolce", "direction"));
      s.execute(new SetWordsCommand("d", "cresc.", "direction"));
      s.dirExtender("d", "j");
      return s;
    },
  },
  // playback
  {
    name: "tempo-change",
    alt: "A metronome mark, quarter note equals 60, over the first note of the second measure",
    make() {
      const s = open({ measures: [[ev("a:g5/4 b:f5/4 c:e5/4 d:d5/4")], [ev("e:c5/2 f:e5/2")], [ev("g:c5/1")]] });
      s.setTempo(120);
      s.setTempoAt("e", { value: 60, unit: { dur: "4", dots: 0 } });
      return s;
    },
  },
];

// ---------------------------------------------------------------------------
// Save each, and keep of the file what a figure needs
// ---------------------------------------------------------------------------

const figures = FIGURES.map(({ make, ...fig }) => {
  let file;
  try {
    file = make().saveDocument();
  } catch (e) {
    throw new Error(`figure "${fig.name}": ${e instanceof Error ? e.message : e}`);
  }
  // an id is kept only where something of the file points at it
  const used = new Set([...file.matchAll(/#([A-Za-z0-9_-]+)/g)].map((m) => m[1]));
  const score = /<score>([\s\S]*)<\/score>/
    .exec(file)[1]
    .replace(/>\s+</g, "><")
    .replace(/ xml:id="([^"]+)"/g, (all, id) => (used.has(id) ? all : ""))
    .trim();
  // the title statement, for the one figure that is a page with its header
  const titleStmt = /<titleStmt>([\s\S]*?)<\/titleStmt>/
    .exec(file)[1]
    .replace(/>\s+</g, "><")
    .replace(/ xml:id="[^"]+"/g, "")
    .trim();
  return { ...fig, score, ...(titleStmt === "<title/>" ? {} : { titleStmt }) };
});

writeFileSync(
  outFile,
  JSON.stringify(
    {
      about: "Scores as battuta saved them, made by scripts/make-editor-figures.mjs with the editor's own commands. Do not edit: change the recipe there and run `npm run figures:editor`.",
      figures,
    },
    null,
    2,
  ) + "\n",
);
console.log(`editor figures: ${figures.length} scores saved by the editor → scripts/editor-figures.json`);
