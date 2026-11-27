/**
 * The host's guarantees, without a browser:
 *
 *  - registration validates (manifest, API range, capabilities, duplicate
 *    commands) and a failed plugin is listed but contributes nothing;
 *  - contributed keybindings appear in the keymap store at registration,
 *    a keypress activates the owner lazily (a real dynamic import resolves
 *    to a module NAMESPACE — unwrapped) and runs the handler;
 *  - off = deactivate + every disposable fires (bindings, slot items,
 *    panels gone) with no reload, and the user's rebind survives;
 *  - commands are DATA: execute takes a message, the host maps it to the
 *    core command, an unknown message is refused, and without a document
 *    nothing runs; the query facade answers from the bound adapter;
 *  - the --no-plugins property: with plugins on or off, nothing reaches
 *    the document except through execute, and ?plugins=off registers
 *    nothing at all.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { API_VERSION, definePlugin, type CommandMessage, type Mark, type PluginContext, type PluginEntry, type PluginManifest, type DocumentInfo } from "@battuta/api";
import { SetHarmCommand, SetWordsCommand, SetPitchesCommand, SetSylCommand, buildEventIndex, buildScore, findAll, resolveContexts, type CoreElement } from "@battuta/core";
import { createHost, memorySettings, toCommand, writtenBy, HostAudioService, type SessionAdapter } from "../src/host";
import { memoryStorage } from "../src/host/services";
import { dimsDeclared } from "../src/host/slots";

// keymap.ts persists overrides in localStorage; give node one.
const shim = memoryStorage();
(globalThis as unknown as { localStorage: unknown }).localStorage = { ...shim, clear: () => undefined };

const flush = () => new Promise((r) => setTimeout(r, 0));

const manifest = (patch: Partial<PluginManifest> = {}): PluginManifest => ({
  id: "test.echo",
  name: "Echo",
  version: "1.0.0",
  engines: { battuta: `^${API_VERSION}` },
  activationEvents: ["onCommand:test.echo.say"],
  contributes: {
    commands: [{ id: "test.echo.say", title: "Say" }],
    keybindings: [{ command: "test.echo.say", keys: ["Q"], label: "say hello", group: "rhythm", when: "always" }],
  },
  ...patch,
});

/** A plugin that records what happened to it and contributes one of everything. Loads as a module NAMESPACE, like a real import(). */
function echoPlugin(): { entry: PluginEntry; state: { log: string[]; loads: number } } {
  const state = { log: [] as string[], loads: 0 };
  const entry: PluginEntry = {
    manifest: manifest(),
    load: async () => {
      state.loads++;
      return {
        default: definePlugin({
          activate(ctx: PluginContext) {
            state.log.push("activate");
            ctx.registerCommand("test.echo.say", () => {
              state.log.push(`say:${ctx.editor.get().caret ? "caret" : "no caret"}`);
              ctx.notice("hello");
            });
            ctx.slots.add("header", { id: "echo-btn", render: () => null });
            ctx.panels.open({ id: "echo-panel", side: "bottom", title: "Echo", render: () => null });
            ctx.overlays.add({ id: "echo-overlay", render: () => null });
            ctx.subscriptions.add({ dispose: () => state.log.push("disposed") });
            ctx.storage.set("count", (ctx.storage.get<number>("count") ?? 0) + 1);
            ctx.settings.set("greeting", "hi");
          },
          deactivate() {
            state.log.push("deactivate");
          },
        }),
      };
    },
  };
  return { entry, state };
}

const fakeAdapter = (execute = vi.fn()): SessionAdapter & { execute: ReturnType<typeof vi.fn> } => ({
  lyricAt: (id) => (id === "n1" ? { text: "hel", wordpos: "i", con: "d" } : null),
  harmAt: (id, kind) => (id === "n1" && kind === "chord" ? "Cmaj7" : ""),
  wordsAt: (id, kind) => (id === "n1" && kind === "tempo" ? "Lento" : ""),
  timemap: async () => ({ events: [{ tstamp: 0, on: ["n1"] }, { tstamp: 500, off: ["n1"] }], notes: { n1: { pitch: 60, duration: 500 } }, idMap: {} }),
  notation: () => ({ ties: { n1: "n2" }, marks: { n1: ["slur"] } }),
  eventIdAt: () => null,
  measureIds: () => [],
  mei: () => '<mei meiversion="5.0"><music/></mei>',
  execute,
  pitchEventsIn: (block) => [[{ eventId: `e-${block.measureFrom}`, pitches: [{ pname: "c", oct: 4 }] }]],
  blockOf: (ids) => (ids.length ? { measureFrom: 0, measureTo: ids.length - 1, staffFrom: 1, staffTo: 1 } : null),
});

const makeHost = (plugins: PluginEntry[], opts: { noPlugins?: boolean; settings?: ReturnType<typeof memorySettings>; storage?: ReturnType<typeof memoryStorage> } = {}) =>
  createHost({ layout: "qwerty", plugins, settings: opts.settings ?? memorySettings(), storage: opts.storage ?? memoryStorage(), confirm: async () => true, ...(opts.noPlugins !== undefined ? { noPlugins: opts.noPlugins } : {}) });

beforeEach(() => {
  shim.removeItem("battuta.keymap.v1.qwerty");
  shim.removeItem("battuta.keymap.v1.azerty");
});

describe("registration", () => {
  it("lists a valid plugin as ready and contributes its binding and command at once", () => {
    const { entry } = echoPlugin();
    const host = makeHost([entry]);
    expect(host.registry.get().map((p) => [p.id, p.state, p.enabled])).toEqual([["test.echo", "registered", true]]);
    expect(host.keymap.get()["test.echo.say"]).toMatchObject({ keys: ["Q"], label: "say hello", group: "rhythm", plugin: "test.echo" });
    expect(host.commands.ownerOf("test.echo.say")).toBe("test.echo");
  });

  it("keeps a broken manifest on the list, failed, with the reason and no contributions", () => {
    const { entry } = echoPlugin();
    const bad: PluginEntry = { ...entry, manifest: manifest({ id: "Bad Id" }) };
    const host = makeHost([bad]);
    const [p] = host.registry.get();
    expect(p?.state).toBe("failed");
    expect(p?.error).toMatch(/id must be/);
    expect(host.keymap.get()["test.echo.say"]).toBeUndefined();
  });

  it("refuses an API range the host does not satisfy, and a capability it lacks", () => {
    const { entry } = echoPlugin();
    // Every real capability is offered since 9a, so the refusal is exercised on a host that offers midi alone.
    const host = createHost({
      layout: "qwerty",
      settings: memorySettings(),
      storage: memoryStorage(),
      confirm: async () => true,
      capabilities: ["midi"],
      plugins: [
        { ...entry, manifest: manifest({ id: "test.future", engines: { battuta: "^9.0.0" } }) },
        { ...entry, manifest: manifest({ id: "test.needy", capabilities: ["workspace"], contributes: {} }) },
        { ...entry, manifest: manifest({ id: "test.midi", capabilities: ["midi"], contributes: {} }) },
      ],
    });
    const [future, needy, midi] = host.registry.get();
    expect(future?.error).toContain(`needs @battuta/api ^9.0.0, this host has ${API_VERSION}`);
    expect(needy?.error).toContain('no "workspace" capability');
    expect(midi?.state).toBe("registered"); // midi is offered since slice 3
  });

  it("a second plugin declaring the same command fails; the first keeps it", () => {
    const { entry } = echoPlugin();
    const host = makeHost([entry, { ...entry, manifest: manifest({ id: "test.copycat" }) }]);
    const [first, second] = host.registry.get();
    expect(first?.state).toBe("registered");
    expect(second?.state).toBe("failed");
    expect(second?.error).toContain("already declared by test.echo");
    expect(host.commands.ownerOf("test.echo.say")).toBe("test.echo");
  });

  it("a core action id is never shadowed by a plugin binding", () => {
    const { entry } = echoPlugin();
    const shadow: PluginEntry = {
      ...entry,
      manifest: manifest({ contributes: { commands: [{ id: "rest", title: "steal rest" }], keybindings: [{ command: "rest", keys: ["r"], label: "stolen", group: "entry" }] } }),
    };
    const host = makeHost([shadow]);
    expect(host.keymap.get()["rest"]?.plugin).toBeUndefined();
    expect(host.keymap.get()["rest"]?.label).toBe("enter a rest (also numpad 0)");
  });
});

describe("activation and commands", () => {
  it("loads the code only when the binding is pressed, unwraps the module namespace, runs the handler and notices", async () => {
    const plugin = echoPlugin();
    const host = makeHost([plugin.entry]);
    const notices: string[] = [];
    host.notices.subscribe((n) => n && notices.push(n.text));
    expect(plugin.state.loads).toBe(0);
    // shift+Q = "Q"
    expect(host.dispatchKey({ key: "Q", shiftKey: true, altKey: false })).toBe(true);
    await flush();
    expect(plugin.state.loads).toBe(1);
    expect(plugin.state.log).toEqual(["activate", "say:no caret"]);
    expect(notices).toEqual(["hello"]);
    expect(host.registry.info("test.echo")?.state).toBe("active");
    // second press: no reload, handler again
    host.dispatchKey({ key: "Q", shiftKey: true, altKey: false });
    await flush();
    expect(plugin.state.loads).toBe(1);
    expect(plugin.state.log).toEqual(["activate", "say:no caret", "say:no caret"]);
  });

  it("accepts a module exported directly too, and refuses one without activate()", async () => {
    const direct: PluginEntry = { manifest: manifest({ id: "test.direct", activationEvents: ["onStartup"], contributes: {} }), load: async () => ({ activate: () => undefined }) };
    const broken: PluginEntry = { manifest: manifest({ id: "test.broken", activationEvents: ["onStartup"], contributes: {} }), load: async () => ({ default: {} }) as never };
    const host = makeHost([direct, broken]);
    await host.fire("onStartup");
    expect(host.registry.info("test.direct")?.state).toBe("active");
    expect(host.registry.info("test.broken")?.state).toBe("failed");
    expect(host.registry.info("test.broken")?.error).toMatch(/no activate\(\)/);
  });

  it("ignores keys no plugin bound, and core keys", () => {
    const host = makeHost([echoPlugin().entry]);
    expect(host.dispatchKey({ key: "q", shiftKey: false, altKey: false })).toBe(false);
    expect(host.dispatchKey({ key: "r", shiftKey: false, altKey: false })).toBe(false);
  });

  it("onStartup activates at creation; a plugin whose activate throws is failed with the reason", async () => {
    const boom: PluginEntry = {
      manifest: manifest({ id: "test.boom", activationEvents: ["onStartup"], contributes: {} }),
      load: async () => ({ activate: () => { throw new Error("no such thing"); } }),
    };
    const host = makeHost([boom]);
    const notices: string[] = [];
    host.notices.subscribe((n) => n && notices.push(n.text));
    await host.fire("onStartup");
    expect(host.registry.info("test.boom")?.state).toBe("failed");
    expect(host.registry.info("test.boom")?.error).toBe("activate failed: no such thing");
    expect(notices).toEqual(["plugin test.boom: activate failed: no such thing"]);
  });

  it("a handler registered for a command the manifest did not declare is refused", async () => {
    const sneaky: PluginEntry = {
      manifest: manifest({ id: "test.sneaky", activationEvents: ["onStartup"], contributes: {} }),
      load: async () => ({ activate: (ctx) => { ctx.registerCommand("core.save", () => undefined); } }),
    };
    const host = makeHost([sneaky]);
    await host.fire("onStartup");
    expect(host.registry.info("test.sneaky")?.error).toMatch(/did not declare command core.save/);
  });
});

describe("off and on again", () => {
  it("deactivates, fires every disposable, withdraws bindings/slots/panels/overlays, persists the switch", async () => {
    const plugin = echoPlugin();
    const settings = memorySettings();
    const host = makeHost([plugin.entry], { settings });
    host.dispatchKey({ key: "Q", shiftKey: true, altKey: false });
    await flush();
    expect(host.slots.items.get().header.map((i) => i.id)).toEqual(["test.echo:echo-btn"]); // keyed by plugin, like a declared item
    expect(host.panels.panels.get().map((p) => p.id)).toEqual(["echo-panel"]);
    expect(host.overlays.specs.get().map((o) => `${o.pluginId}:${o.id}`)).toEqual(["test.echo:echo-overlay"]);

    await host.registry.setEnabled("test.echo", false);
    expect(plugin.state.log.slice(-2)).toEqual(["deactivate", "disposed"]);
    expect(host.slots.items.get().header).toEqual([]);
    expect(host.panels.panels.get()).toEqual([]);
    expect(host.overlays.specs.get()).toEqual([]);
    expect(host.keymap.get()["test.echo.say"]).toBeUndefined();
    expect(host.commands.ownerOf("test.echo.say")).toBeUndefined();
    expect(host.registry.info("test.echo")).toMatchObject({ state: "disabled", enabled: false });
    expect(settings.load().plugins?.["test.echo"]?.enabled).toBe(false);
    expect(host.dispatchKey({ key: "Q", shiftKey: true, altKey: false })).toBe(false);

    await host.registry.setEnabled("test.echo", true);
    expect(host.registry.info("test.echo")).toMatchObject({ state: "registered", enabled: true });
    expect(host.keymap.get()["test.echo.say"]?.keys).toEqual(["Q"]);
  });

  it("a rebind of a plugin key survives off/on, and the switch is read back at the next start", async () => {
    const settings = memorySettings();
    const host = makeHost([echoPlugin().entry], { settings });
    host.keymap.rebind("test.echo.say", { keys: ["W"] });
    expect(host.keymap.get()["test.echo.say"]?.keys).toEqual(["W"]);
    await host.registry.setEnabled("test.echo", false);
    await host.registry.setEnabled("test.echo", true);
    expect(host.keymap.get()["test.echo.say"]?.keys).toEqual(["W"]);
    await host.registry.setEnabled("test.echo", false);
    const next = makeHost([echoPlugin().entry], { settings: memorySettings(settings.load()) });
    expect(next.registry.info("test.echo")).toMatchObject({ state: "disabled", enabled: false });
    expect(next.keymap.get()["test.echo.say"]).toBeUndefined();
    expect(next.dispatchKey({ key: "W", shiftKey: true, altKey: false })).toBe(false);
  });

  it("reset-all clears plugin overrides too, and the layout switch keeps contributions", async () => {
    const host = makeHost([echoPlugin().entry]);
    host.keymap.rebind("test.echo.say", { keys: ["W"] });
    host.keymap.setLayout("azerty");
    expect(host.keymap.get()["test.echo.say"]?.keys).toEqual(["Q"]); // overrides are per layout
    host.keymap.setLayout("qwerty");
    expect(host.keymap.get()["test.echo.say"]?.keys).toEqual(["W"]);
    host.keymap.resetOverrides();
    expect(host.keymap.get()["test.echo.say"]?.keys).toEqual(["Q"]);
  });
});

describe("commands as data", () => {
  it("maps core.setSyl to SetSylCommand, copying only the string fields of the value", () => {
    const cmd = toCommand({ type: "core.setSyl", eventId: "n1", value: { text: "hel", wordpos: "i", con: "d", extra: 1 } as never });
    expect(cmd).toBeInstanceOf(SetSylCommand);
    expect(cmd.label).toBe('lyric "hel"');
    expect(toCommand({ type: "core.setSyl", eventId: "n1", value: { text: "" } }).label).toBe("lyric removed");
    expect(() => toCommand({ type: "core.setSyl", eventId: "n1", value: { wordpos: "i" } } as never)).toThrow(/value.text must be a string/);
  });

  it("maps core.setWords (1.3.13) to SetWordsCommand and refuses an unknown kind or a non-string text at the door", () => {
    const cmd = toCommand({ type: "core.setWords", eventId: "n1", kind: "direction", text: "dolce" });
    expect(cmd).toBeInstanceOf(SetWordsCommand);
    expect(cmd.label).toBe('direction "dolce"');
    expect(toCommand({ type: "core.setWords", eventId: "n1", kind: "tempo", text: "" }).label).toBe('tempo ""');
    expect(() => toCommand({ type: "core.setWords", eventId: "n1", kind: "lyric", text: "x" } as never)).toThrow(/kind must be direction or tempo/);
    expect(() => toCommand({ type: "core.setWords", eventId: "n1", kind: "tempo", text: 60 } as never)).toThrow(/text must be a string/);
  });

  it("maps core.setHarm to SetHarmCommand and refuses an unknown kind or a non-string text at the door", () => {
    const cmd = toCommand({ type: "core.setHarm", eventId: "n1", kind: "rna", text: "V65" });
    expect(cmd).toBeInstanceOf(SetHarmCommand);
    expect(cmd.label).toBe('numeral "V65"');
    expect(toCommand({ type: "core.setHarm", eventId: "n1", kind: "chord", text: "" }).label).toBe('chord ""');
    expect(() => toCommand({ type: "core.setHarm", eventId: "n1", kind: "figured-bass", text: "6" } as never)).toThrow(/kind must be chord or rna/);
    expect(() => toCommand({ type: "core.setHarm", eventId: "n1", kind: "chord", text: 7 } as never)).toThrow(/text must be a string/);
  });

  it("maps core.setPitches to the core command, copying the plugin's data", () => {
    const targets = [{ eventId: "n1", pitches: [{ pname: "e", oct: 4, accid: "s" }] }];
    const cmd = toCommand({ type: "core.setPitches", targets, label: "inversion" });
    expect(cmd).toBeInstanceOf(SetPitchesCommand);
    expect((cmd as SetPitchesCommand).label).toBe("inversion");
    targets[0]!.pitches[0]!.pname = "z"; // a plugin mutating its message afterwards changes nothing inside the command
    expect(JSON.stringify(cmd)).not.toContain('"z"');
  });

  it("maps core.enterNote to the keyboard's overwrite entry, reading the measure's capacity off the document, and undoes it whole", () => {
    // One staff in 3/4; a measure rest, entered over by a half note: a quarter rest is left.
    const el = (tag: string, attrs: Record<string, string> = {}, ...children: CoreElement[]): CoreElement => ({ tag, attrs, children });
    const root = el("music", {}, el("body", {}, el("mdiv", {}, el("score", {}, el("scoreDef", { "meter.count": "3", "meter.unit": "4" }, el("staffGrp", {}, el("staffDef", { n: "1", lines: "5", "clef.shape": "G", "clef.line": "2" }))), el("section", {}, el("measure", { n: "1", "xml:id": "m1" }, el("staff", { n: "1" }, el("layer", { n: "1" }, el("mRest", { "xml:id": "mr1" })))))))));
    const score = buildScore(root);
    const ctx = () => ({ score, index: buildEventIndex(score) });
    const events = () => findAll(score.measures[0]!, "layer")[0]!.children.map((c) => (typeof c === "string" ? c : `${c.tag}${c.attrs["pname"] ?? ""}${c.attrs["oct"] ?? ""}:${c.attrs["dur"] ?? ""}`));
    const cmd = toCommand({ type: "core.enterNote", eventId: "mr1", pname: "g", oct: 4, dur: "2" });
    expect(cmd.label).toBe("enter note g2");
    expect(writtenBy(cmd)).toBeNull(); // not run yet
    cmd.apply(ctx());
    expect(events()).toEqual(["noteg4:2", "rest:4"]);
    // The caret goes to the note it wrote.
    const entered = findAll(score.measures[0]!, "note")[0]!;
    expect(writtenBy(cmd)).toBe(entered.attrs["xml:id"]);
    cmd.revert(ctx());
    expect(events()).toEqual(["mRest:"]);
    cmd.apply(ctx()); // redo
    expect(events()).toEqual(["noteg4:2", "rest:4"]);
    expect(() => toCommand({ type: "core.enterNote", eventId: "nope", pname: "g", oct: 4, dur: "4" }).apply(ctx())).toThrow(/no event "nope"/);
  });

  it("refuses a core.enterNote that is not a note it can write, and labels a dotted one", () => {
    expect(() => toCommand({ type: "core.enterNote", eventId: "r1", pname: "h", oct: 4, dur: "4" })).toThrow(/pname must be a letter a–g/);
    expect(() => toCommand({ type: "core.enterNote", eventId: "r1", pname: "g", oct: 4.5, dur: "4" })).toThrow(/oct must be an integer 0–9/);
    expect(() => toCommand({ type: "core.enterNote", eventId: "r1", pname: "g", oct: 4, dur: "3" })).toThrow(/dur must be one of 1, 2, 4, 8, 16, 32, 64/);
    expect(() => toCommand({ type: "core.enterNote", eventId: "r1", pname: "g", oct: 4, dur: "4", dots: 3 })).toThrow(/dots must be 0, 1 or 2/);
    expect(toCommand({ type: "core.enterNote", eventId: "r1", pname: "g", oct: 4, dur: "4", dots: 1 }).label).toBe("enter note g4.");
  });

  it("maps core.mark to the keyboard's marks on an event — accidental, articulation, fermata, dynamic, fingering, pedal, dot, clef, rest — each undone whole, the caret going to the event", () => {
    // 2/4: a quarter note and a quarter rest.
    const el = (tag: string, attrs: Record<string, string> = {}, ...children: CoreElement[]): CoreElement => ({ tag, attrs, children });
    const root = el("music", {}, el("body", {}, el("mdiv", {}, el("score", {}, el("scoreDef", { "meter.count": "2", "meter.unit": "4" }, el("staffGrp", {}, el("staffDef", { n: "1", lines: "5", "clef.shape": "G", "clef.line": "2" }))), el("section", {}, el("measure", { n: "1", "xml:id": "m1" }, el("staff", { n: "1" }, el("layer", { n: "1" }, el("note", { "xml:id": "n1", pname: "c", oct: "4", dur: "4" }), el("rest", { "xml:id": "r1", dur: "4" })))))))));
    const score = buildScore(root);
    const ctx = () => ({ score, index: buildEventIndex(score) });
    const events = () => findAll(score.measures[0]!, "layer")[0]!.children.map((c) => (typeof c === "string" ? c : `${c.tag}${c.attrs["pname"] ?? ""}${c.attrs["oct"] ?? ""}:${c.attrs["dur"] ?? ""}`));
    const note = () => findAll(score.measures[0]!, "note")[0]!;
    const measure = () => JSON.stringify(score.measures[0]);
    const run = (mark: Mark) => {
      const cmd = toCommand({ type: "core.mark", eventId: "n1", mark });
      cmd.apply(ctx());
      return cmd;
    };
    // Attributes on the note: the accidental and the articulation.
    let cmd = run({ kind: "accidental", accid: "s" });
    expect(cmd.label).toBe("sharp");
    expect(note().attrs["accid"]).toBe("s");
    expect(writtenBy(cmd)).toBe("n1");
    cmd.revert(ctx());
    expect(note().attrs["accid"]).toBeUndefined();
    cmd = run({ kind: "articulation", artic: "stacc" });
    expect(cmd.label).toBe("staccato");
    expect(note().attrs["artic"]).toBe("stacc");
    cmd.revert(ctx());
    expect(note().attrs["artic"]).toBeUndefined();
    // Marks that live beside the note in the measure.
    const beside: [Mark, string, string][] = [
      [{ kind: "fermata" }, "fermata", "fermata"],
      [{ kind: "dynamic", value: "p" }, "dynam", "dynamic p"],
      [{ kind: "fingering", finger: "3" }, "fing", "fingering 3"],
      [{ kind: "pedal", endId: "r1" }, "pedal", "pedal"],
    ];
    for (const [mark, tag, label] of beside) {
      expect(measure()).not.toContain(`"${tag}"`);
      cmd = run(mark);
      expect(cmd.label).toBe(label);
      expect(measure()).toContain(`"${tag}"`);
      expect(writtenBy(cmd)).toBe("n1");
      cmd.revert(ctx());
      expect(measure()).not.toContain(`"${tag}"`);
    }
    // The ornament by name (1.3.7): beside the note, and gone again on revert; the arpeggio needs a chord.
    cmd = run({ kind: "ornament", ornament: "trill" });
    expect(cmd.label).toBe("trill");
    expect(measure()).toContain('"trill"');
    cmd.revert(ctx());
    expect(measure()).not.toContain('"trill"');
    expect(() => run({ kind: "ornament", ornament: "arpeg" })).toThrow(/an arpeggio needs a chord/);
    // A repeat mark by name (1.3.8): the segno beside the note, gone again on revert.
    cmd = run({ kind: "repeatMark", mark: "segno" });
    expect(cmd.label).toBe("segno");
    expect(measure()).toContain('"func":"segno"');
    cmd.revert(ctx());
    expect(measure()).not.toContain('"repeatMark"');
    // The dot: the note re-entered in place, the rest after it giving up an eighth.
    cmd = run({ kind: "dot" });
    expect(cmd.label).toBe("dot");
    expect(note().attrs["dots"]).toBe("1");
    expect(events()).toEqual(["notec4:4", "rest:8"]);
    cmd.revert(ctx());
    expect(note().attrs["dots"]).toBeUndefined();
    expect(events()).toEqual(["notec4:4", "rest:4"]);
    // The clef: at the event's measure, on its staff.
    cmd = run({ kind: "clef", shape: "F" });
    expect(cmd.label).toBe("clef F");
    expect(resolveContexts(score)[0]!.get(1)!.clef).toMatchObject({ shape: "F", line: 4 });
    cmd.revert(ctx());
    expect(resolveContexts(score)[0]!.get(1)!.clef).toMatchObject({ shape: "G", line: 2 });
    // The rest: entered over the note as core.enterNote enters a note; the caret goes to it.
    cmd = run({ kind: "rest", dur: "8" });
    expect(cmd.label).toBe("enter rest 8");
    expect(events()).toEqual(["rest:8", "rest:8", "rest:4"]);
    expect(writtenBy(cmd)).toBe(findAll(score.measures[0]!, "rest")[0]!.attrs["xml:id"]);
    cmd.revert(ctx());
    expect(events()).toEqual(["notec4:4", "rest:4"]);
    // An event that is not there, found when it runs.
    expect(() => toCommand({ type: "core.mark", eventId: "nope", mark: { kind: "dot" } }).apply(ctx())).toThrow(/no event "nope"/);
  });

  it("maps core.erase (1.3.7) to the Delete key's rests for a note or a chord — a chord's note naming its chord — and removes a mark that stands on its own by its id; a rest, an unknown id are refused", () => {
    // 2/4: a quarter note and a quarter chord.
    const el = (tag: string, attrs: Record<string, string> = {}, ...children: CoreElement[]): CoreElement => ({ tag, attrs, children });
    const root = el("music", {}, el("body", {}, el("mdiv", {}, el("score", {}, el("scoreDef", { "meter.count": "2", "meter.unit": "4" }, el("staffGrp", {}, el("staffDef", { n: "1", lines: "5", "clef.shape": "G", "clef.line": "2" }))), el("section", {}, el("measure", { n: "1", "xml:id": "m1" }, el("staff", { n: "1" }, el("layer", { n: "1" }, el("note", { "xml:id": "n1", pname: "c", oct: "4", dur: "4" }), el("chord", { "xml:id": "c1", dur: "4" }, el("note", { "xml:id": "c1a", pname: "e", oct: "4" }), el("note", { "xml:id": "c1b", pname: "g", oct: "4" }))))))))));
    const score = buildScore(root);
    const ctx = () => ({ score, index: buildEventIndex(score) });
    const events = () => findAll(score.measures[0]!, "layer")[0]!.children.map((c) => (typeof c === "string" ? c : `${c.tag}:${c.attrs["dur"] ?? ""}`));
    const measure = () => JSON.stringify(score.measures[0]);
    const erase = (id: string) => {
      const cmd = toCommand({ type: "core.erase", id });
      cmd.apply(ctx());
      return cmd;
    };
    // A note: a rest of its length takes its place, and the caret goes to it.
    let cmd = erase("n1");
    expect(cmd.label).toBe("erase");
    expect(events()).toEqual(["rest:4", "chord:4"]);
    const rest = findAll(score.measures[0]!, "rest")[0]!.attrs["xml:id"]!;
    expect(writtenBy(cmd)).toBe(rest);
    // That rest is nothing to erase.
    expect(() => erase(rest)).toThrow(/a rest is nothing to erase/);
    cmd.revert(ctx());
    expect(events()).toEqual(["note:4", "chord:4"]);
    // A chord's note names its chord — the pen's nearestNote names them — and the chord goes.
    cmd = erase("c1b");
    expect(events()).toEqual(["note:4", "rest:4"]);
    cmd.revert(ctx());
    expect(events()).toEqual(["note:4", "chord:4"]);
    // A mark that stands on its own: a fingering put on the chord's note goes on the chord, and is erased by its id.
    const fing = toCommand({ type: "core.mark", eventId: "c1a", mark: { kind: "fingering", finger: "2" } });
    fing.apply(ctx());
    expect(writtenBy(fing)).toBe("c1");
    const f = findAll(score.measures[0]!, "fing")[0]!;
    expect(f.attrs["startid"]).toBe("#c1");
    cmd = erase(f.attrs["xml:id"]!);
    expect(measure()).not.toContain('"fing"');
    expect(writtenBy(cmd)).toBe("c1");
    cmd.revert(ctx());
    expect(measure()).toContain('"fing"');
    // An accidental on a chord's note stays that note's.
    toCommand({ type: "core.mark", eventId: "c1b", mark: { kind: "accidental", accid: "s" } }).apply(ctx());
    expect(findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === "c1b")?.attrs["accid"]).toBe("s");
    expect(() => erase("nope")).toThrow(/no mark "nope"/);
  });

  it("maps core.mark's tie and slur (1.3.9) to the keys' commands, either way round — neighbours tied, a run chained, a slur spanned — and refuses what they refuse", () => {
    // 4/4: c4, c4, d4, c4 quarters.
    const el = (tag: string, attrs: Record<string, string> = {}, ...children: CoreElement[]): CoreElement => ({ tag, attrs, children });
    const note = (id: string, pname: string) => el("note", { "xml:id": id, pname, oct: "4", dur: "4" });
    const root = el("music", {}, el("body", {}, el("mdiv", {}, el("score", {}, el("scoreDef", { "meter.count": "4", "meter.unit": "4" }, el("staffGrp", {}, el("staffDef", { n: "1", lines: "5", "clef.shape": "G", "clef.line": "2" }))), el("section", {}, el("measure", { n: "1", "xml:id": "m1" }, el("staff", { n: "1" }, el("layer", { n: "1" }, note("n1", "c"), note("n2", "c"), note("n3", "d"), note("n4", "c")))))))));
    const score = buildScore(root);
    const ctx = () => ({ score, index: buildEventIndex(score) });
    const ties = () => findAll(score.measures[0]!, "note").map((n) => n.attrs["tie"] ?? "-").join(" ");
    const slurs = () => findAll(score.measures[0]!, "slur").map((s) => `${s.attrs["startid"]}>${s.attrs["endid"]}`);
    const run = (eventId: string, mark: Mark) => {
      const cmd = toCommand({ type: "core.mark", eventId, mark });
      cmd.apply(ctx());
      return cmd;
    };
    // Neighbours of the same pitch, drawn backwards: tied; the caret goes to the first.
    let cmd = run("n2", { kind: "tie", endId: "n1" });
    expect(cmd.label).toBe("tie");
    expect(ties()).toBe("i t - -");
    expect(writtenBy(cmd)).toBe("n1");
    cmd.revert(ctx());
    expect(ties()).toBe("- - - -");
    // The same again unties.
    run("n1", { kind: "tie", endId: "n2" });
    run("n1", { kind: "tie", endId: "n2" });
    expect(ties()).toBe("- - - -");
    // Different pitches, or a run with one in it: the core refuses.
    expect(() => run("n2", { kind: "tie", endId: "n3" })).toThrow(/same pitch/);
    expect(() => run("n1", { kind: "tie", endId: "n4" })).toThrow(/same pitch/);
    expect(() => run("n1", { kind: "tie", endId: "n1" })).toThrow(/from one event to another/);
    // A slur, drawn backwards: from the earlier to the later.
    cmd = run("n3", { kind: "slur", endId: "n1" });
    expect(cmd.label).toBe("slur");
    expect(slurs()).toEqual(["#n1>#n3"]);
    expect(writtenBy(cmd)).toBe("n1");
    const off = run("n1", { kind: "slur", endId: "n3" }); // the same again removes it
    expect(slurs()).toEqual([]);
    off.revert(ctx());
    expect(slurs()).toEqual(["#n1>#n3"]);
    expect(() => run("n1", { kind: "slur", endId: "nope" })).toThrow(/no event "nope"/);
  });

  it("refuses a core.mark it cannot read at the door", () => {
    const mark = (m: unknown) => toCommand({ type: "core.mark", eventId: "n1", mark: m as Mark });
    expect(() => mark({ kind: "hairpin" })).toThrow(/unknown mark kind "hairpin"/);
    expect(() => mark({ kind: "accidental", accid: "ff" })).toThrow(/accid must be one of s, f, n, x/);
    expect(() => mark({ kind: "articulation", artic: "staccato" })).toThrow(/artic must be one of stacc, ten, acc, stacciss, marc/);
    expect(() => mark({ kind: "dynamic", value: "P!" })).toThrow(/one to four letters/);
    expect(() => mark({ kind: "fingering", finger: "6" })).toThrow(/finger must be one of 1, 2, 3, 4, 5/);
    expect(() => mark({ kind: "pedal" })).toThrow(/a pedal needs endId/);
    expect(() => mark({ kind: "clef", shape: "B" })).toThrow(/shape must be one of G, F, C/);
    expect(() => mark({ kind: "ornament", ornament: "tremolo" })).toThrow(/ornament must be one of arpeg, trill, mordent, turn/);
    expect(() => mark({ kind: "repeatMark", mark: "ds" })).toThrow(/mark must be one of coda, toCoda, segno, fine, dalSegno, daCapo/);
    expect(() => mark({ kind: "tie" })).toThrow(/a tie needs endId/);
    expect(() => mark({ kind: "slur", endId: "" })).toThrow(/a slur needs endId/);
    expect(() => toCommand({ type: "core.erase" } as unknown as CommandMessage)).toThrow(/id must name a note, a chord or a mark/);
    expect(() => mark({ kind: "rest", dur: "3" })).toThrow(/dur must be one of 1, 2, 4, 8, 16, 32, 64/);
    expect(mark({ kind: "rest", dur: "4", dots: 1 }).label).toBe("enter rest 4.");
  });

  it("maps core.addChordNote to the keyboard's chord command: a note becomes a chord, a rest is refused; and refuses a pitch it cannot write", () => {
    const el = (tag: string, attrs: Record<string, string> = {}, ...children: CoreElement[]): CoreElement => ({ tag, attrs, children });
    const root = el("music", {}, el("body", {}, el("mdiv", {}, el("score", {}, el("scoreDef", { "meter.count": "2", "meter.unit": "4" }, el("staffGrp", {}, el("staffDef", { n: "1", lines: "5", "clef.shape": "G", "clef.line": "2" }))), el("section", {}, el("measure", { n: "1", "xml:id": "m1" }, el("staff", { n: "1" }, el("layer", { n: "1" }, el("note", { "xml:id": "n1", pname: "c", oct: "4", dur: "4" }), el("rest", { "xml:id": "r1", dur: "4" })))))))));
    const score = buildScore(root);
    const ctx = () => ({ score, index: buildEventIndex(score) });
    const cmd = toCommand({ type: "core.addChordNote", eventId: "n1", pname: "e", oct: 4 });
    expect(cmd.label).toBe("chord +e4");
    cmd.apply(ctx());
    const chord = findAll(score.measures[0]!, "chord")[0]!;
    expect(chord.attrs["dur"]).toBe("4");
    expect(writtenBy(cmd)).toBe(chord.attrs["xml:id"]); // the caret goes to the chord
    expect(writtenBy(toCommand({ type: "core.setHarm", eventId: "n1", kind: "chord", text: "C" }))).toBeNull();
    expect(findAll(chord, "note").map((n) => `${n.attrs["pname"]}${n.attrs["oct"]}`)).toEqual(["c4", "e4"]);
    cmd.revert(ctx());
    expect(findAll(score.measures[0]!, "chord")).toEqual([]);
    expect(() => toCommand({ type: "core.addChordNote", eventId: "r1", pname: "e", oct: 4 }).apply(ctx())).toThrow(/only build chords on notes/);
    expect(() => toCommand({ type: "core.addChordNote", eventId: "n1", pname: "x", oct: 4 })).toThrow(/pname must be a letter a–g/);
    expect(() => toCommand({ type: "core.addChordNote", eventId: "n1", pname: "e", oct: -1 })).toThrow(/oct must be an integer 0–9/);
  });

  it("a plugin whose manifest says enabledByDefault: false starts off and wakes once turned on; ctx.keys hears every press; a float panel opens (1.3.4)", async () => {
    const pressed: string[] = [];
    let woke = false;
    const host = makeHost([
      {
        manifest: { id: "t.cast", name: "t", version: "1.0.0", engines: { battuta: "^1.3.4" }, activationEvents: ["onStartup"], enabledByDefault: false },
        load: async () =>
          definePlugin({
            activate: (c) => {
              woke = true;
              c.keys.on((p) => pressed.push(`${p.ctrl ? "ctrl+" : ""}${p.key}:${p.action}`));
              c.panels.open({ id: "cast", side: "float", title: "t", render: () => null });
            },
          }),
      },
    ]);
    expect(host.registry.get().find((i) => i.id === "t.cast")?.enabled).toBe(false);
    await host.fireStartupEvents({ coarsePointer: false });
    expect(woke).toBe(false);
    await host.registry.setEnabled("t.cast", true);
    expect(woke).toBe(true);
    host.keyPressed({ key: "z", code: "KeyZ", ctrl: true, alt: false, shift: false, meta: false, action: "undo" });
    expect(pressed).toEqual(["ctrl+z:undo"]);
    expect(host.panels.panels.get().map((p) => [p.id, p.side])).toEqual([["cast", "float"]]);
  });

  it("ctx.setEntryLength reaches the App's input length, checked at the door; the mirror starts at a plain quarter", () => {
    const host = makeHost([]);
    expect(host.editor.get()).toMatchObject({ entryDur: "4", entryDots: 0 });
    let ctx: PluginContext | null = null;
    host.registry.register({ manifest: { id: "t.len", name: "t", version: "1.0.0", engines: { battuta: "^1.3.1" }, activationEvents: ["onStartup"] }, load: async () => definePlugin({ activate: (c) => void (ctx = c) }) });
    return host.fire("onStartup").then(() => {
      const set: string[] = [];
      ctx!.setEntryLength("8", 1); // nothing bound yet: no effect, no error
      host.bindEntryLength((dur, dots) => set.push(`${dur}/${dots}`));
      ctx!.setEntryLength("2");
      ctx!.setEntryLength("16", 2);
      expect(set).toEqual(["2/0", "16/2"]);
      expect(() => ctx!.setEntryLength("3")).toThrow(/dur must be one of/);
      expect(() => ctx!.setEntryLength("4", 3)).toThrow(/dots must be 0, 1 or 2/);
    });
  });

  it("refuses a message type the host has not published", () => {
    expect(() => toCommand({ type: "core.deleteEverything" } as never)).toThrow(/unknown command message type "core.deleteEverything"/);
    expect(() => toCommand({ type: "core.setPitches", targets: "nope", label: "" } as never)).toThrow(/targets must be an array/);
  });

  it("execute reaches the bound session as a core command, and throws without a document", () => {
    const host = makeHost([]);
    const adapter = fakeAdapter();
    host.bindSession(adapter);
    host.execute({ type: "core.setPitches", targets: [], label: "t" });
    expect(adapter.execute).toHaveBeenCalledTimes(1);
    expect(adapter.execute.mock.calls[0]![0]).toBeInstanceOf(SetPitchesCommand);
    host.bindSession(null);
    expect(() => host.execute({ type: "core.setPitches", targets: [], label: "t" })).toThrow("no document is open");
  });

  it("the query facade answers from the adapter, and empty without one", () => {
    const host = makeHost([]);
    expect(host.query.pitchEventsIn({ measureFrom: 0, measureTo: 1, staffFrom: 1, staffTo: 1 })).toEqual([]);
    expect(host.query.blockOf(["a"])).toBeNull();
    host.bindSession(fakeAdapter());
    expect(host.query.pitchEventsIn({ measureFrom: 2, measureTo: 3, staffFrom: 1, staffTo: 2 })).toEqual([[{ eventId: "e-2", pitches: [{ pname: "c", oct: 4 }] }]]);
    expect(host.query.blockOf(["a", "b"])).toEqual({ measureFrom: 0, measureTo: 1, staffFrom: 1, staffTo: 1 });
    expect(host.query.blockOf([])).toBeNull();
  });
});

describe("the --no-plugins property", () => {
  it("?plugins=off registers nothing", () => {
    const host = makeHost([echoPlugin().entry], { noPlugins: true });
    expect(host.noPlugins).toBe(true);
    expect(host.registry.get()).toEqual([]);
    expect(host.keymap.get()["test.echo.say"]).toBeUndefined();
  });

  it("registering, activating and disabling a plugin never touches the document: only execute does", async () => {
    const doc: DocumentInfo = { id: "doc-1", name: "score", dirty: false, version: 7, measureCount: 10, staffCount: 2, title: "Synthetic", tempo: null };
    const before = JSON.stringify(doc);
    const adapter = fakeAdapter();
    const plugin = echoPlugin();
    const host = makeHost([plugin.entry]);
    host.document.set(doc);
    host.bindSession(adapter);
    host.dispatchKey({ key: "Q", shiftKey: true, altKey: false });
    await flush();
    await host.registry.setEnabled("test.echo", false);
    await host.registry.setEnabled("test.echo", true);
    expect(adapter.execute).not.toHaveBeenCalled();
    expect(JSON.stringify(doc)).toBe(before);
    expect(host.document.get()).toEqual(doc);
  });
});

describe("manifest-declared slot items", () => {
  const withToggle = (): { entry: PluginEntry; state: { log: string[]; loads: number } } => {
    const plugin = echoPlugin();
    plugin.entry.manifest.contributes!.slotItems = [{ id: "toggle", slot: "header", label: "🎹", title: "open it", command: "test.echo.say", order: 5 }];
    return plugin;
  };

  it("appear at registration, before any code loads, keyed by plugin", () => {
    const plugin = withToggle();
    const host = makeHost([plugin.entry]);
    const header = host.slots.items.get().header;
    expect(header.map((i) => i.id)).toEqual(["test.echo:toggle"]);
    expect(header[0]).toMatchObject({ declared: true, command: "test.echo.say", label: "🎹", pluginId: "test.echo" });
    expect(host.slots.items.get().docHeader).toEqual([]);
    expect(plugin.state.loads).toBe(0);
  });

  it("carry dimUntilActive, and it is drawn only while the owner is not active", () => {
    const plugin = withToggle();
    plugin.entry.manifest.contributes!.slotItems![0]!.dimUntilActive = true;
    const host = makeHost([plugin.entry]);
    const item = host.slots.items.get().header[0] as { dimUntilActive?: boolean; pluginId: string };
    expect(item.dimUntilActive).toBe(true);
    // Before the plugin runs, its entry point is drawn de-emphasised: for a
    // button that opens something, "not active" means "not showing".
    expect(dimsDeclared(item, [{ id: "test.echo", state: "registered" } as never])).toBe(true);
    expect(dimsDeclared(item, [{ id: "test.echo", state: "active" } as never])).toBe(false);
    // …and never for a declared item that did not ask: a menu entry is not
    // disabled while its plugin waits to be loaded.
    expect(dimsDeclared({ pluginId: "test.echo" }, [{ id: "test.echo", state: "registered" } as never])).toBe(false);
  });

  it("clicking one runs its command — which loads the plugin", async () => {
    const plugin = withToggle();
    const host = makeHost([plugin.entry]);
    const item = host.slots.items.get().header[0]!;
    expect(item.declared).toBe(true);
    await host.registry.runCommand((item as { command: string }).command);
    expect(plugin.state.loads).toBe(1);
    expect(plugin.state.log).toEqual(["activate", "say:no caret"]);
  });

  it("leave with the plugin's contributions when it is turned off, and come back on", async () => {
    const plugin = withToggle();
    const host = makeHost([plugin.entry]);
    await host.registry.setEnabled("test.echo", false);
    expect(host.slots.items.get().header).toEqual([]);
    await host.registry.setEnabled("test.echo", true);
    expect(host.slots.items.get().header.map((i) => i.id)).toEqual(["test.echo:toggle"]);
  });

  it("must name the plugin's own command and a real slot", () => {
    const bad = echoPlugin();
    bad.entry.manifest.contributes!.slotItems = [{ id: "x", slot: "sidebar" as never, label: "x", command: "core.save" }];
    const host = makeHost([bad.entry]);
    const info = host.registry.info("test.echo")!;
    expect(info.state).toBe("failed");
    expect(info.error).toContain("slot item x needs a slot of header, docHeader, statusBar, menu");
    expect(info.error).toContain("slot item x must name one of the plugin's own commands");
    expect(host.slots.items.get().header).toEqual([]);
  });

  it("runtime items and declared items share a slot, ordered together", async () => {
    const plugin = withToggle();
    const host = makeHost([plugin.entry]);
    host.slots.add("header", { id: "runtime", order: 1, render: () => null });
    expect(host.slots.items.get().header.map((i) => i.id)).toEqual(["runtime", "test.echo:toggle"]);
  });
});

describe("actions on the context: reactive ids and plugin commands through run", () => {
  it("ids is a store: a plugin's commands appear when it is on and vanish when it is off, and the core rules join when the App installs them", async () => {
    const plugin = echoPlugin();
    const ctxIds: (readonly string[])[] = [];
    const watcher: PluginEntry = {
      manifest: manifest({ id: "test.watcher", activationEvents: ["onStartup"], contributes: {} }),
      load: async () => ({
        activate: (ctx) => {
          ctxIds.push(ctx.actions.ids.get());
          ctx.subscriptions.add(ctx.actions.ids.subscribe((v) => ctxIds.push(v)));
        },
      }),
    };
    const host = makeHost([plugin.entry, watcher]);
    await host.fire("onStartup");
    expect(ctxIds[0]).toContain("test.echo.say");
    await host.registry.setEnabled("test.echo", false);
    expect(ctxIds.at(-1)).not.toContain("test.echo.say");
    await host.registry.setEnabled("test.echo", true);
    expect(ctxIds.at(-1)).toContain("test.echo.say");
    host.actions.install([{ kind: "rule", id: "tie", key: () => false, run: () => "handled", preventDefault: true }]);
    expect(ctxIds.at(-1)).toEqual(["tie", "test.echo.say"]);
  });

  it("run(pluginCommandId) activates the owner and runs the handler; an unknown id is false", async () => {
    const plugin = echoPlugin();
    const host = makeHost([plugin.entry]);
    host.bindSession(fakeAdapter());
    // the App would install its table; an empty one has no core rules and no gates
    host.actions.install([]);
    expect(host.actions.run("test.echo.say")).toBe(true);
    await flush();
    expect(plugin.state.log).toEqual(["activate", "say:no caret"]);
    expect(host.actions.run("test.nobody.home")).toBe(false);
  });
});

describe("activatedBy", () => {
  const recorder = (id: string, events: PluginManifest["activationEvents"], seen: (string | null)[]): PluginEntry => ({
    manifest: manifest({ id, activationEvents: events, contributes: { commands: [{ id: `${id}.go`, title: "go" }], keybindings: [{ command: `${id}.go`, keys: ["Q"], label: "go", group: "system" }] } }),
    load: async () => ({ activate: (ctx) => { seen.push(ctx.activatedBy); ctx.registerCommand(`${id}.go`, () => undefined); } }),
  });

  it("names the event that woke the plugin: onStartup, onPointer:coarse, onCommand:<id>, onSettings:<key>, or null from the tab", async () => {
    const seen: (string | null)[] = [];
    const settings = memorySettings({ plugins: { "test.saved": { values: { open: true } } } });
    const host = makeHost(
      [
        recorder("test.startup", ["onStartup"], seen),
        recorder("test.touch", ["onPointer:coarse"], seen),
        recorder("test.key", ["onCommand:test.key.go"], seen),
        recorder("test.saved", ["onSettings:open"], seen),
        recorder("test.tab", [], seen),
      ],
      { settings },
    );
    await host.fireStartupEvents({ coarsePointer: true });
    await host.registry.runCommand("test.key.go"); // what a declared slot item's click or a key does
    await host.registry.setEnabled("test.tab", false);
    await host.registry.setEnabled("test.tab", true);
    await host.registry.activate("test.tab"); // the Plugins tab / a test: no event
    expect(seen).toEqual(["onStartup", "onPointer:coarse", "onSettings:open", "onCommand:test.key.go", null]);
  });

  it("onSettings wakes only a plugin whose OWN setting is truthy, and never on a fine pointer for onPointer:coarse", async () => {
    const seen: (string | null)[] = [];
    const settings = memorySettings({ plugins: { "test.other": { values: { open: true } } } });
    const host = makeHost([recorder("test.saved", ["onSettings:open"], seen), recorder("test.touch", ["onPointer:coarse"], seen)], { settings });
    await host.fireStartupEvents({ coarsePointer: false });
    expect(seen).toEqual([]);
  });
});

describe("a runtime slot item replaces the plugin's declared face while it lives", () => {
  it("declared until active, live while the runtime item exists, declared again after dispose", async () => {
    const plugin = echoPlugin();
    plugin.entry.manifest.contributes!.slotItems = [{ id: "toggle", slot: "header", label: "🎹", command: "test.echo.say" }];
    const host = makeHost([plugin.entry]);
    const face = () => host.slots.items.get().header.map((i) => ("declared" in i && i.declared ? `declared:${i.id}` : `live:${i.id}`));
    expect(face()).toEqual(["declared:test.echo:toggle"]);
    const live = host.slots.add("header", { id: "toggle", render: () => null }, "test.echo");
    expect(face()).toEqual(["live:test.echo:toggle"]);
    live.dispose();
    expect(face()).toEqual(["declared:test.echo:toggle"]);
    // another plugin's "toggle" is a different item
    host.slots.add("header", { id: "toggle", render: () => null }, "test.other");
    expect(face()).toEqual(["declared:test.echo:toggle", "live:test.other:toggle"]);
  });
});

describe("the render, view and audio services (slice 7a)", () => {
  it("query.timemap() and query.notation() come from the bound adapter; null and empty without a document", async () => {
    const host = makeHost([]);
    expect(await host.query.timemap()).toBeNull();
    expect(host.query.notation()).toEqual({ ties: {}, marks: {} });
    host.bindSession(fakeAdapter());
    expect((await host.query.timemap())?.events).toHaveLength(2);
    expect(host.query.notation().ties).toEqual({ n1: "n2" });
    host.bindSession({ ...fakeAdapter(), timemap: async () => { throw new Error("render failed"); } });
    await expect(host.query.timemap()).rejects.toThrow("render failed");
  });

  it("query.mei() is the document as MEI text from the adapter — what an export producer converts; null without a document", () => {
    const host = makeHost([]);
    expect(host.query.mei()).toBeNull();
    host.bindSession(fakeAdapter());
    expect(host.query.mei()).toContain("<mei");
  });

  it("view.highlight and clearHighlight reach the bound view adapter, and are no-ops without one", () => {
    const host = makeHost([]);
    host.view.highlight({ on: ["n1"], off: [] }); // nothing bound: nothing thrown
    const seen: string[] = [];
    host.bindView({ highlight: (cue) => seen.push(`on:${cue.on.join(",")} off:${cue.off.join(",")}${cue.measureOn ? ` m:${cue.measureOn}` : ""}`), clearHighlight: () => seen.push("clear") });
    host.view.highlight({ on: ["n1"], off: ["n0"], measureOn: "m2" });
    host.view.clearHighlight();
    host.bindView(null);
    host.view.highlight({ on: ["n9"], off: [] });
    expect(seen).toEqual(["on:n1 off:n0 m:m2", "clear"]);
  });

  it("onView:<mode> fires on every change of the editor mirror's view, and once for the first view published", async () => {
    const seen: (string | null)[] = [];
    const entry: PluginEntry = {
      manifest: manifest({ id: "test.viewer", activationEvents: ["onView:pages"], contributes: {} }),
      load: async () => ({ activate: (ctx) => { seen.push(ctx.activatedBy); } }),
    };
    const host = makeHost([entry]);
    host.editor.set({ ...host.editor.get(), view: "tiles" });
    await flush();
    expect(seen).toEqual([]); // tiles: not this plugin's event
    host.editor.set({ ...host.editor.get(), view: "pages" });
    await flush();
    expect(seen).toEqual(["onView:pages"]);
    host.editor.set({ ...host.editor.get(), caret: { measureIndex: 1, staffN: 1, layerN: 1, eventIndex: 0 } }); // same view: no second firing
    await flush();
    expect(host.registry.info("test.viewer")?.state).toBe("active");
  });

  it("ctx.audio is the host's audio service, offered as the capability \"audio\"", async () => {
    let unlocked = false;
    const entry: PluginEntry = {
      manifest: manifest({ id: "test.sound", activationEvents: ["onStartup"], capabilities: ["audio"], contributes: {} }),
      load: async () => ({ activate: async (ctx) => { await ctx.audio.unlock(); unlocked = ctx.audio.context() === null; } }),
    };
    const host = createHost({ layout: "qwerty", plugins: [entry], settings: memorySettings(), storage: memoryStorage(), confirm: async () => true, audio: new HostAudioService(() => null) });
    await host.fire("onStartup");
    expect(unlocked).toBe(true); // no Web Audio here: unlock resolves, context() is null
  });
});

describe("the workspace and the open documents (slice 9a)", () => {
  it("ctx.documents lists every open tab with path and dirty; ctx.document is the active one; capability workspace is offered", async () => {
    let seen: { count: number; dirty: boolean[]; paths: (string | undefined)[]; available: boolean } | null = null;
    const entry: PluginEntry = {
      manifest: manifest({ id: "test.folder", activationEvents: ["onStartup"], capabilities: ["workspace"], contributes: {} }),
      load: async () => ({
        activate: (ctx) => {
          ctx.documents.subscribe((docs) => {
            seen = { count: docs.length, dirty: docs.map((d) => d.dirty), paths: docs.map((d) => d.path), available: ctx.workspace.available };
          });
        },
      }),
    };
    const host = makeHost([entry]);
    await host.fire("onStartup");
    expect(host.registry.info("test.folder")?.state).toBe("active");
    const a: DocumentInfo = { id: "doc-1", name: "a", path: "/scores/a.mei", dirty: false, version: 1, measureCount: 2, staffCount: 1, title: "", tempo: null };
    const b: DocumentInfo = { id: "doc-2", name: "b", dirty: true, version: 3, measureCount: 1, staffCount: 1, title: "", tempo: null };
    host.documents.set([a, b]);
    host.document.set(b);
    expect(seen).toEqual({ count: 2, dirty: [false, true], paths: ["/scores/a.mei", undefined], available: false }); // no shell in node
    expect(host.document.get()?.id).toBe("doc-2");
  });

  it("ctx.workspace is the host's service: unavailable here, so a plugin is told to stop; openDocument goes through the App's binding", async () => {
    const host = makeHost([]);
    expect(host.workspace.available).toBe(false);
    expect(await host.workspace.pickFolder()).toBeNull();
    const opened: string[] = [];
    host.bindWorkspace({ openDocument: async (p) => void opened.push(p), renamed: () => undefined });
    await host.workspace.openDocument("/scores/a.mei");
    expect(opened).toEqual(["/scores/a.mei"]);
  });
});

describe("imports on the context (the formats point, import half)", () => {
  const importEntry = (activate: (ctx: PluginContext) => void): PluginEntry => ({
    manifest: manifest({
      id: "test.import",
      activationEvents: ["onFormat:test.import.abc"],
      contributes: { imports: [{ id: "test.import.abc", label: "ABC", exts: ["abc"] }, { id: "test.import.mxl", label: "zipped", exts: ["mxl"], binary: true }] },
    }),
    load: async () => ({ activate }),
  });

  it("a declared import widens the accept list before the plugin loads; importFile wakes it with onFormat: and returns its MEI", async () => {
    const seen: (string | null)[] = [];
    const host = makeHost([
      importEntry((ctx) => {
        seen.push(ctx.activatedBy);
        expect(() => ctx.formats.registerImport("test.import.other", async () => "")).toThrow(/did not declare import test.import.other/);
        ctx.formats.registerImport("test.import.abc", async (file) => `<mei from="${file.name}">${file.text}</mei>`);
      }),
    ]);
    expect(host.formats.openExtensions.get()).toEqual(["mei", "abc", "mxl"]);
    expect(host.formats.imports.get().map((i) => i.id)).toEqual(["test.import.abc", "test.import.mxl"]);
    expect(host.formats.readAs("test.import.abc")).toBe("text");
    expect(host.formats.readAs("test.import.mxl")).toBe("bytes");
    expect(host.registry.info("test.import")?.state).toBe("registered");
    const mei = await host.formats.importFile("test.import.abc", { name: "tune.abc", text: "X:1" });
    expect(seen).toEqual(["onFormat:test.import.abc"]);
    expect(mei).toBe('<mei from="tune.abc">X:1</mei>');
    await expect(host.formats.importFile("test.import.mxl", { name: "a.mxl", bytes: new ArrayBuffer(0) })).rejects.toThrow(/its plugin registered no converter/);
    await host.registry.setEnabled("test.import", false);
    expect(host.formats.openExtensions.get()).toEqual(["mei"]);
    await expect(host.formats.importFile("test.import.abc", { name: "x.abc", text: "" })).rejects.toThrow(/unknown import/);
  });

  it("detect: .mei is native, a claimed extension is its import, .xml is MEI unless a root claims it, nothing claiming it is unsupported", () => {
    const host = makeHost([]);
    host.formats.registerImport({ id: "musicxml", label: "MusicXML", exts: ["musicxml", "xml"], roots: ["score-partwise", "score-timewise"] }, async () => "");
    host.formats.registerImport({ id: "humdrum", label: "Humdrum", exts: ["krn", "kern"] }, async () => "");
    expect(host.formats.detect("song.mei")).toBe("mei");
    expect(host.formats.detect("SONG.MusicXML")).toBe("musicxml");
    expect(host.formats.detect("song.krn")).toBe("humdrum");
    expect(host.formats.detect("song.kern")).toBe("humdrum");
    expect(host.formats.detect("song.pdf")).toBeNull();
    expect(host.formats.detect("song.xml", '<?xml version="1.0"?><score-partwise version="4.0"><part/></score-partwise>')).toBe("musicxml");
    expect(host.formats.detect("song.xml", '<?xml version="1.0"?><mei xmlns="x"/>')).toBe("mei");
    expect(host.formats.detect("song.xml")).toBe("mei"); // no content: the historical default
    expect(host.formats.openExtensions.get()).toEqual(["mei", "musicxml", "xml", "krn", "kern"]);
  });

  it("two plugins declaring one import id: the second fails registration; the host's own id is taken too", () => {
    const x = { id: "test.shared.abc", label: "x", exts: ["abc"] };
    const a: PluginEntry = { manifest: manifest({ id: "test.a", activationEvents: [], contributes: { imports: [x] } }), load: async () => ({ activate: () => undefined }) };
    const b: PluginEntry = { manifest: manifest({ id: "test.b", activationEvents: [], contributes: { imports: [x] } }), load: async () => ({ activate: () => undefined }) };
    const host = makeHost([a, b]);
    expect(host.registry.info("test.a")?.state).toBe("registered");
    expect(host.registry.info("test.b")?.error).toMatch(/already declared by test.a/);
    expect(() => host.formats.registerImport({ id: "test.shared.abc", label: "mine", exts: ["abc"] }, async () => "")).toThrow(/already declared by test.a/);
  });
});

describe("exports on the context (the formats point, export half)", () => {
  const exportEntry = (activate: (ctx: PluginContext) => void): PluginEntry => ({
    manifest: manifest({ id: "test.export", activationEvents: ["onFormat:test.export.midi"], contributes: { exports: [{ id: "test.export.midi", label: "test MIDI", ext: "mid", mime: "audio/midi" }] } }),
    load: async () => ({ activate }),
  });

  it("a declared export is listed before the plugin loads; producing it fires onFormat:<id>, the plugin registers, the payload comes back", async () => {
    const seen: (string | null)[] = [];
    const host = makeHost([
      exportEntry((ctx) => {
        seen.push(ctx.activatedBy);
        expect(() => ctx.formats.registerExport("test.export.other", async () => ({ bytes: "" }))).toThrow(/did not declare export test.export.other/);
        ctx.formats.registerExport("test.export.midi", async () => ({ bytes: new Uint8Array([1, 2, 3]), filename: "x.mid" }));
      }),
    ]);
    expect(host.formats.exports.get()).toEqual([{ id: "test.export.midi", label: "test MIDI", ext: "mid", mime: "audio/midi" }]);
    expect(host.registry.info("test.export")?.state).toBe("registered");
    const payload = await host.formats.produce("test.export.midi");
    expect(seen).toEqual(["onFormat:test.export.midi"]);
    expect(payload).toEqual({ bytes: new Uint8Array([1, 2, 3]), filename: "x.mid" });
    await host.registry.setEnabled("test.export", false);
    expect(host.formats.exports.get()).toEqual([]);
    await expect(host.formats.produce("test.export.midi")).rejects.toThrow(/unknown export/);
  });

  it("a plugin that registers nothing on wake-up is reported; the host's own exports list first and produce directly", async () => {
    const host = makeHost([exportEntry(() => undefined)]);
    host.formats.register({ id: "internal", label: "internal thing", ext: "txt", mime: "text/plain" }, async () => ({ bytes: "hi" }));
    host.formats.register({ id: "pages", label: "pages", ext: "svg", mime: "image/svg+xml" }, async () => ({ files: [{ bytes: "<svg 1/>", filename: "a-p1.svg" }, { bytes: "<svg 2/>", filename: "a-p2.svg" }] }));
    expect(host.formats.exports.get().map((e) => e.id)).toEqual(["internal", "pages", "test.export.midi"]);
    expect(await host.formats.produce("internal")).toEqual({ bytes: "hi" });
    expect(await host.formats.produce("pages")).toEqual({ files: [{ bytes: "<svg 1/>", filename: "a-p1.svg" }, { bytes: "<svg 2/>", filename: "a-p2.svg" }] }); // a multi-file export, as SVG pages are
    await expect(host.formats.produce("test.export.midi")).rejects.toThrow(/its plugin registered no export/);
    expect(host.formats.infoOf("internal")?.ext).toBe("txt");
  });

  it("two plugins declaring one export id: the second fails registration", () => {
    const x = { id: "test.shared.x", label: "x", ext: "x", mime: "text/plain" };
    const a: PluginEntry = { manifest: manifest({ id: "test.a", activationEvents: [], contributes: { exports: [x] } }), load: async () => ({ activate: () => undefined }) };
    const b: PluginEntry = { manifest: manifest({ id: "test.b", activationEvents: [], contributes: { exports: [x] } }), load: async () => ({ activate: () => undefined }) };
    const host = makeHost([a, b]);
    expect(host.registry.info("test.a")?.state).toBe("registered");
    expect(host.registry.info("test.b")?.error).toMatch(/already declared by test.a/);
  });
});

describe("lanes on the context", () => {
  it("query.lyricAt / harmAt are answered by the bound adapter; empty answers without a document; harmValid is core's grammar and needs none", () => {
    const host = makeHost([]);
    expect(host.query.harmValid("chord", "Cmaj7")).toBe(true);
    expect(host.query.harmValid("chord", "H7")).toBe(false);
    expect(host.query.harmValid("rna", "V65")).toBe(true);
    expect(host.query.harmValid("rna", "Cmaj7")).toBe(false);
    expect(host.query.lyricAt("n1")).toBeNull();
    expect(host.query.harmAt("n1", "chord")).toBe("");
    host.bindSession(fakeAdapter());
    expect(host.query.lyricAt("n1")).toEqual({ text: "hel", wordpos: "i", con: "d" });
    expect(host.query.lyricAt("n2")).toBeNull();
    expect(host.query.harmAt("n1", "chord")).toBe("Cmaj7");
    expect(host.query.harmAt("n1", "rna")).toBe("");
    expect([host.query.wordsAt("n1", "tempo"), host.query.wordsAt("n1", "direction")]).toEqual(["Lento", ""]);
  });

  it("a declared lane is listed before the plugin loads; picking it fires onLane:<id>, the plugin registers, the lane opens; register() demands a declaration", async () => {
    const seen: (string | null)[] = [];
    const entry: PluginEntry = {
      manifest: manifest({ id: "test.lyrics", activationEvents: ["onLane:test.lyrics.verse1"], contributes: { lanes: [{ id: "test.lyrics.verse1", label: "lyrics (plugin)", name: "lyrics", glyph: "♪", place: "below" }] } }),
      load: async () => ({
        activate: (ctx) => {
          seen.push(ctx.activatedBy);
          expect(() => ctx.lanes.register({ id: "test.lyrics.other", label: "x", name: "x", place: "below", attachesTo: "note", advance: "note", advanceOn: ["Enter"], read: () => "", commit: () => null })).toThrow(/did not declare lane test.lyrics.other/);
          ctx.lanes.register({ id: "test.lyrics.verse1", label: "lyrics (plugin)", name: "lyrics", glyph: "♪", place: "below", attachesTo: "note", advance: "note", advanceOn: ["Enter"], read: () => "", commit: () => null });
        },
      }),
    };
    const host = makeHost([entry]);
    expect(host.lanes.options.get()).toEqual([{ id: "test.lyrics.verse1", label: "lyrics (plugin)" }]);
    expect(host.registry.info("test.lyrics")?.state).toBe("registered");
    const caret = { measureIndex: 0, staffN: 1, layerN: 1, eventIndex: 0 };
    host.lanes.bind({ caret: () => caret, eventAt: () => ({ id: "n1", kind: "note" }), step: () => null, setCaret: () => undefined, leaveEntryMode: () => undefined });
    expect(host.lanes.open("test.lyrics.verse1")).toBe(true);
    await flush();
    expect(seen).toEqual(["onLane:test.lyrics.verse1"]);
    expect(host.lanes.state.get()?.id).toBe("test.lyrics.verse1");
    await host.registry.setEnabled("test.lyrics", false);
    expect(host.lanes.state.get()).toBeNull();
    expect(host.lanes.options.get()).toEqual([]);
  });

  it("two plugins declaring the same lane id: the second fails registration", () => {
    const lane = { id: "test.shared.lane", label: "l", name: "l", place: "below" as const };
    const a: PluginEntry = { manifest: manifest({ id: "test.a", activationEvents: [], contributes: { lanes: [lane] } }), load: async () => ({ activate: () => undefined }) };
    const b: PluginEntry = { manifest: manifest({ id: "test.b", activationEvents: [], contributes: { lanes: [lane] } }), load: async () => ({ activate: () => undefined }) };
    const host = makeHost([a, b]);
    expect(host.registry.info("test.a")?.state).toBe("registered");
    expect(host.registry.info("test.b")?.state).toBe("failed");
    expect(host.registry.info("test.b")?.error).toMatch(/already declared by test.a/);
  });
});

describe("the MIDI service on the context", () => {
  it("is the host's own service: a plugin's virtual input reaches the host's note stream and its device list", async () => {
    const seen: string[] = [];
    const entry: PluginEntry = {
      manifest: manifest({ id: "test.pad", activationEvents: ["onStartup"], capabilities: ["midi"], contributes: {} }),
      load: async () => ({
        activate: (ctx) => {
          const pad = ctx.registerCommand ? ctx.midi.registerInput("chord pad") : null;
          ctx.subscriptions.add(pad!);
          pad!.noteOn(60);
          ctx.subscriptions.add(ctx.midi.onNote((e) => seen.push(`plugin:${e.source}`)));
        },
      }),
    };
    const host = makeHost([entry]);
    host.midi.onNote((e) => seen.push(`host:${e.source}:${e.note}:${e.on}`));
    await host.fire("onStartup");
    expect(seen).toEqual(["host:chord pad:60:true"]);
    expect(host.midi.inputs.get()).toEqual([{ name: "chord pad", virtual: true }]);
    // off: the plugin's input disappears with its disposables
    await host.registry.setEnabled("test.pad", false);
    expect(host.midi.inputs.get()).toEqual([]);
  });
});

describe("storage and settings namespaces", () => {
  it("are keyed per plugin: storage in its own web-storage entry, settings inside the editor's blob", async () => {
    const plugin = echoPlugin();
    const storage = memoryStorage();
    const settings = memorySettings();
    const host = makeHost([plugin.entry], { settings, storage });
    await host.registry.activate("test.echo");
    await host.registry.deactivate("test.echo");
    await host.registry.activate("test.echo");
    expect(plugin.state.log.filter((l) => l === "activate")).toHaveLength(2);
    expect(JSON.parse(storage.getItem("battuta.plugin.test.echo.v1")!)).toEqual({ count: 2 });
    expect(storage.getItem("battuta.plugin.other.v1")).toBeNull();
    expect(settings.load().plugins?.["test.echo"]).toEqual({ values: { greeting: "hi" } });
  });
});

describe("core.appendMeasure (1.3.12)", () => {
  it("maps to a measure after the last, empty like its neighbour; the caret goes to its rest; a revert takes it back", () => {
    const el = (tag: string, attrs: Record<string, string> = {}, ...children: CoreElement[]): CoreElement => ({ tag, attrs, children });
    const root = el("music", {}, el("body", {}, el("mdiv", {}, el("score", {}, el("scoreDef", { "meter.count": "3", "meter.unit": "4" }, el("staffGrp", {}, el("staffDef", { n: "1", lines: "5", "clef.shape": "G", "clef.line": "2" }))), el("section", {}, el("measure", { n: "1", "xml:id": "m1" }, el("staff", { n: "1" }, el("layer", { n: "1" }, el("mRest", { "xml:id": "mr1" })))))))));
    const score = buildScore(root);
    const ctx = () => ({ score, index: buildEventIndex(score) });
    const cmd = toCommand({ type: "core.appendMeasure" });
    expect(cmd.label).toBe("append a measure");
    cmd.apply(ctx());
    expect(score.measures).toHaveLength(2);
    const rest = findAll(score.measures[1]!, "mRest")[0]!;
    expect(rest.attrs["xml:id"]).toBeTruthy();
    expect(writtenBy(cmd)).toBe(rest.attrs["xml:id"]);
    expect(buildEventIndex(score).byId.has(rest.attrs["xml:id"]!)).toBe(true);
    cmd.revert(ctx());
    expect(score.measures).toHaveLength(1);
  });
});

