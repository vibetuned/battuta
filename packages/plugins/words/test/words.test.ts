/**
 * The plugin against a REAL host (`createHost` with memory-backed settings
 * and storage) and a fake score of four events, one of them a rest — words
 * hang on any of them, as a chord symbol does.
 *
 * What is NOT here: the key protocol (the buffer, Backspace, the advance),
 * which is the host's and is tested in `apps/editor/test/lanes.test.ts`;
 * and what a direction or a tempo word IS in the file, which is core's
 * (`packages/core/test/words.test.ts`). This suite proves the two lanes
 * and what a commit writes.
 */
import { describe, it, expect } from "vitest";
import type { CaretPosition, LaneSpec, PluginEntry } from "@battuta/api";
import { createHost, memorySettings, type Host, type LaneAdapter, type SessionAdapter } from "../../../../apps/editor/src/host";
import { memoryStorage } from "../../../../apps/editor/src/host/services";
import { manifest, LANE_DIRECTION, LANE_TEMPO } from "../src/manifest";
import plugin from "../src/index";

const PLUGIN_ID = manifest.id;
const flush = () => new Promise((r) => setTimeout(r, 0));

/** note, rest, note, note. */
const EVENTS = [
  { id: "e1", kind: "note" as const },
  { id: "e2", kind: "rest" as const },
  { id: "e3", kind: "note" as const },
  { id: "e4", kind: "note" as const },
];
const at = (eventIndex: number): CaretPosition => ({ measureIndex: 0, staffN: 1, layerN: 1, eventIndex });

function fixture() {
  let loads = 0;
  const written: string[] = [];
  /** `${eventId}:${kind}` → text. */
  const words = new Map<string, string>();
  const caret: { pos: CaretPosition | null } = { pos: at(0) };
  const entry: PluginEntry = { manifest, load: async () => (loads++, { default: plugin }) };
  const host: Host = createHost({ layout: "qwerty", plugins: [entry], settings: memorySettings(), storage: memoryStorage(), confirm: async () => true });
  const session: SessionAdapter = {
    // The core command the host built from the message; its label is all a
    // plugin package may read of it (applying it would need core).
    execute: (cmd) => void written.push((cmd as { label: string }).label),
    pitchEventsIn: () => [],
    blockOf: () => null,
    lyricAt: () => null,
    harmAt: () => "",
    wordsAt: (eventId, kind) => words.get(`${eventId}:${kind}`) ?? "",
  } as SessionAdapter;
  host.bindSession(session);
  const adapter: LaneAdapter = {
    caret: () => caret.pos,
    eventAt: (pos) => {
      const e = EVENTS[pos.eventIndex];
      return e ? { id: e.id, kind: e.kind } : null;
    },
    step: (pos, dir) => {
      const next = pos.eventIndex + dir;
      return next >= 0 && next < EVENTS.length ? at(next) : null;
    },
    setCaret: (pos) => {
      caret.pos = pos;
    },
    leaveEntryMode: () => host.editor.set({ ...host.editor.get(), entryMode: false }),
  };
  host.lanes.bind(adapter);
  host.document.set({ id: "doc-1", name: "score", dirty: false, version: 1, measureCount: 1, staffCount: 1, title: "", tempo: null });
  host.editor.set({ ...host.editor.get(), caret: caret.pos });
  const press = (key: string) => host.lanes.handleKey({ key, code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: () => undefined });
  return {
    host, words, caret, press,
    loads: () => loads,
    written: () => written,
    spec: (laneId: string): LaneSpec => host.lanes.specOf(laneId)!,
    type: (text: string) => { for (const ch of text) press(ch); },
    laneOptions: () => host.lanes.options.get().map((o) => o.id),
    laneOpen: () => host.lanes.state.get()?.id ?? null,
    buffer: () => host.lanes.state.get()?.buffer ?? "",
    open: async (laneId: string) => { host.lanes.open(laneId); await flush(); },
  };
}

describe("before any code loads", () => {
  it("both lanes are in the status bar, from the manifest — and no key is contributed", () => {
    const f = fixture();
    expect(f.laneOptions()).toEqual([LANE_DIRECTION, LANE_TEMPO]);
    expect(f.loads()).toBe(0);
    expect(manifest.contributes?.keybindings).toBeUndefined();
    expect(manifest.contributes?.commands).toBeUndefined();
    expect(f.host.keymapView.get().some((e) => e.plugin === PLUGIN_ID)).toBe(false);
  });

  it("picking either lane wakes the plugin, which registers BOTH", async () => {
    const f = fixture();
    await f.open(LANE_TEMPO);
    expect(f.loads()).toBe(1);
    expect(f.laneOpen()).toBe(LANE_TEMPO);
    expect(f.host.lanes.specOf(LANE_DIRECTION)).toBeDefined();
  });
});

describe("the two lanes", () => {
  it("directions sit below the staff, tempo words above; both hang on any event and advance on Enter alone", async () => {
    const f = fixture();
    await f.open(LANE_DIRECTION);
    expect([f.spec(LANE_DIRECTION).place, f.spec(LANE_TEMPO).place]).toEqual(["below", "above"]);
    for (const id of [LANE_DIRECTION, LANE_TEMPO]) {
      expect([f.spec(id).attachesTo, f.spec(id).advance, f.spec(id).advanceOn]).toEqual(["event", "event", ["Enter"]]);
      // free text: nothing filters, rewrites, judges or suggests
      expect([f.spec(id).accepts, f.spec(id).transform, f.spec(id).complete, f.spec(id).suggest]).toEqual([undefined, undefined, undefined, undefined]);
    }
  });
});

describe("typing words", () => {
  it("a space is a character of the text; Enter commits and advances one event", async () => {
    const f = fixture();
    await f.open(LANE_DIRECTION);
    f.type("sempre legato");
    expect(f.buffer()).toBe("sempre legato");
    f.press("Enter");
    expect(f.written()).toEqual(['direction "sempre legato"']);
    expect(f.caret.pos?.eventIndex).toBe(1);
  });

  it("each lane writes its own kind — and a rest takes words", async () => {
    const f = fixture();
    f.caret.pos = at(1); // the rest
    f.host.editor.set({ ...f.host.editor.get(), caret: f.caret.pos });
    await f.open(LANE_TEMPO);
    f.type("Lento");
    f.press("Enter");
    expect(f.written()).toEqual(['tempo "Lento"']);
  });

  it("the box shows what stands at the caret; unchanged, Enter writes nothing; emptied, it takes the words off", async () => {
    const f = fixture();
    f.words.set("e1:direction", "dolce");
    f.words.set("e2:direction", "cresc.");
    await f.open(LANE_DIRECTION);
    expect(f.buffer()).toBe("dolce");
    f.press("Enter"); // as it stands: no command, no undo step
    expect(f.written()).toEqual([]);
    expect(f.buffer()).toBe("cresc."); // the next event's
    for (let i = 0; i < "cresc.".length; i++) f.press("Backspace");
    f.press("Enter");
    expect(f.written()).toEqual(['direction ""']);
  });

  it("spaces around the text are not words: only spaces typed on an event with none writes nothing", async () => {
    const f = fixture();
    await f.open(LANE_DIRECTION);
    f.type("  ");
    f.press("Enter");
    f.type(" rit. ");
    f.press("Escape");
    expect(f.written()).toEqual(['direction "rit."']);
    expect(f.laneOpen()).toBeNull();
  });
});
