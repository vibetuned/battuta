/// <reference lib="webworker" />
/**
 * Web Worker hosting one Verovio toolkit instance.
 * Protocol:
 *   {type:"init"}                      -> {type:"ready", version}
 *   {type:"render", id, xml}           -> {type:"tile", id, svg, renderMs}
 *   {type:"renderPages", id, xml, optionsJson?} -> {type:"page", id, index, svg}…
 *                                         then {type:"pagesDone", id, pageCount}
 * Renders are serialized per worker; parallelism comes from the pool.
 */
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";
import { renderModes, type RenderModes } from "./verovioOptions";

let toolkit: VerovioToolkit | null = null;
// The option sets, and which of them the toolkit holds: ./verovioOptions.ts.
let modes: RenderModes | null = null;
const ready = (): RenderModes => {
  if (!toolkit || !modes) throw new Error("message before init");
  return modes;
};

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === "init") {
    const mod = await createVerovioModule();
    toolkit = new VerovioToolkit(mod);
    modes = renderModes(toolkit); // applies the tile set
    // Warm the font/glyph caches so the first real tile isn't 2-4x slower.
    toolkit.loadData(
      `<?xml version="1.0"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score><scoreDef><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef><section><measure n="1"><staff n="1"><layer n="1"><note pname="c" oct="4" dur="4"/></layer></staff></measure></section></score></mdiv></body></music></mei>`,
    );
    toolkit.renderToSVG(1);
    self.postMessage({ type: "ready", version: toolkit.getVersion() });
  } else if (msg.type === "render") {
    try {
      ready().tile(msg.optionsJson ?? "{}");
      const t0 = performance.now();
      if (!toolkit!.loadData(msg.xml)) throw new Error("verovio rejected slice");
      const svg = toolkit!.renderToSVG(1);
      self.postMessage({ type: "tile", id: msg.id, svg, renderMs: performance.now() - t0 });
    } catch (err) {
      self.postMessage({ type: "tile", id: msg.id, error: String(err), svg: "", renderMs: 0 });
    }
  } else if (msg.type === "renderPages") {
    ready().page(String(msg.xml), msg.optionsJson ?? "{}");
    toolkit!.loadData(msg.xml);
    const pageCount = toolkit!.getPageCount();
    for (let p = 1; p <= pageCount; p++) {
      self.postMessage({ type: "page", id: msg.id, index: p, svg: toolkit!.renderToSVG(p) });
    }
    self.postMessage({ type: "pagesDone", id: msg.id, pageCount });
  } else if (msg.type === "timemap") {
    // Playback data for the page view: the timemap (one authoritative
    // timeline for audio AND highlight) plus per-note MIDI values. Verovio
    // sounds only what a note itself carries (@accid / @accid.ges — not the
    // key signature or the measure's earlier accidentals, probed with
    // 6.2.0); the document carries every @accid.ges (core's
    // accidentals.ts keeps them in step with each edit). With an <expansion>
    // (repeats/voltas/jumps), repeated passes play as `<id>-rendN` clones:
    // idMap sends every clone back to its notated id for the highlight.
    try {
      ready().timemap(msg.expand);
      toolkit!.loadData(msg.xml);
      const events = toolkit!.renderToTimemap({ includeMeasures: true, includeRests: true }) as {
        tstamp: number;
        on?: string[];
        off?: string[];
        measureOn?: string;
      }[];
      const notes: Record<string, { pitch: number; duration: number }> = {};
      for (const ev of events) {
        for (const id of ev.on ?? []) {
          if (notes[id]) continue;
          const v = toolkit!.getMIDIValuesForElement(id);
          if (v && v.pitch > 0) notes[id] = { pitch: v.pitch, duration: v.duration };
        }
      }
      // expansionMap: id -> [notatedId, clones...]; keep non-identity only.
      const idMap: Record<string, string> = {};
      try {
        const em = toolkit!.renderToExpansionMap() as Record<string, string[]>;
        for (const [id, related] of Object.entries(em)) {
          const notated = related[0];
          if (notated && notated !== id) idMap[id] = notated;
        }
      } catch {
        /* no expansion loaded: identity map */
      }
      self.postMessage({ type: "timemapDone", id: msg.id, events, notes, idMap });
    } catch (err) {
      self.postMessage({ type: "timemapDone", id: msg.id, events: [], notes: {}, idMap: {}, error: String(err) });
    }
  }
};
