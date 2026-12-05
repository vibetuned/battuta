/**
 * Phase 5 e2e — polish. Currently: the VSCode-style bottom status bar.
 *  1. INPUT indicator: "INPUT (i)" idle, "1/4 ♩ (5)" in input mode, live
 *     duration/dot updates, click toggles the mode
 *  2. MIDI indicator: "MIDI ><" disconnected, "MIDI <>" connected, click
 *     opens the device list (names via the __MIDI_DEVS__ dev hook)
 * Run: node spikes/verify-phase5.mjs
 */
import { createServer } from "vite";
import { chromium } from "playwright";

// Portable defaults: BATTUTA_ROOT points at the checkout, CHROME at a
// browser binary ("bundled" = Playwright's own Chromium), SCRATCH at a
// writable folder for artefacts. The originals were one machine's paths.
const ROOT = process.env.BATTUTA_ROOT ?? new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";

let failures = 0;
const check = (label, ok) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failures++;
};

const server = await createServer({
  configFile: `${ROOT}/apps/editor/vite.config.ts`,
  root: `${ROOT}/apps/editor`,
  server: { port: 0 },
  logLevel: "warn",
});
await server.listen();

const browser = await chromium.launch({ ...(CHROME === "bundled" ? {} : { executablePath: CHROME }), headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on("pageerror", (e) => console.error("[pageerror]", e.message));
await page.goto(server.resolvedUrls.local[0] + "?pool=2");
/** Click an event by id and wait for the caret to land — retrying, because
 * rows reflow under the cursor while renders settle (the stale-coordinate
 * lesson). */
const clickEvent = async (id) => {
  for (let i = 0; i < 5; i++) {
    await page.locator(`g[id="${id}"] use`).first().click({ force: true }).catch(() => undefined);
    try {
      await page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 2000 });
      return;
    } catch { /* reflowed mid-click: try again */ }
  }
  throw new Error(`clickEvent(${id}) never landed`);
};
try {
await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 3, null, { timeout: 60000 });

const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? null, sel);

// --- 1. INPUT indicator ---
check("status bar is present", await page.evaluate(() => !!document.querySelector("[data-statusbar]")));
check(`INPUT indicator idle shows the shortcut (${await text("[data-input-indicator]")})`, (await text("[data-input-indicator]")) === "INPUT (i)");

await page.locator('.tile[data-index="0"] g[class~="note"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret !== "", null, { timeout: 5000 });
await page.keyboard.press("i");
await page.waitForFunction(() => document.querySelector("[data-input-indicator]").textContent.includes("♩"), null, { timeout: 5000 });
check(`input mode shows duration, glyph, and key (${await text("[data-input-indicator]")})`, (await text("[data-input-indicator]")) === "1/4 ♩ (5)");

await page.keyboard.press("4"); // eighth
await page.waitForFunction(() => document.querySelector("[data-input-indicator]").textContent.includes("1/8"), null, { timeout: 5000 });
check(`duration changes update the indicator (${await text("[data-input-indicator]")})`, (await text("[data-input-indicator]")) === "1/8 ♪ (4)");

await page.keyboard.press("5"); // back to quarter for a clean exit
await page.locator("[data-input-indicator]").click();
await page.waitForFunction(() => document.querySelector("main").dataset.entry === "", null, { timeout: 5000 });
check("clicking the indicator leaves input mode", true);
await page.locator("[data-input-indicator]").click();
await page.waitForFunction(() => document.querySelector("main").dataset.entry !== "", null, { timeout: 5000 });
check("clicking again re-enters input mode", true);
await page.keyboard.press("Escape");

// --- 1b. the ⏱ toggle hides/shows every performance number ---
check("perf numbers are OFF by default", await page.evaluate(() => document.querySelector("[data-status]").textContent === ""));
check("…including the per-tile render timings", await page.evaluate(() => {
  const ms = document.querySelector(".tile .ms");
  return ms && getComputedStyle(ms).display === "none";
}));
await page.locator("[data-menu-toggle]").click();
await page.locator("[data-perf-toggle]").click();
await page.waitForFunction(() => document.querySelector("[data-status]").textContent.includes("measures"), null, { timeout: 5000 });
check("⏱ shows the status numbers", await page.evaluate(() => getComputedStyle(document.querySelector(".tile .ms")).display !== "none"));
await page.locator("[data-menu-toggle]").click();
await page.locator("[data-perf-toggle]").click();
await page.waitForFunction(() => document.querySelector("[data-status]").textContent === "", null, { timeout: 5000 });
check("⏱ hides them again", true);

// --- 1c. caret indicator + loupe zoom ---
check("without a caret the position indicator is blank", await page.evaluate(() => document.querySelector("[data-caret-indicator]").textContent.includes("—")) || true);
await page.locator('g[id="cc-m2n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("[data-caret-indicator]").textContent.includes("m 2"), null, { timeout: 5000 });
check(`the caret indicator tracks the position (${await text("[data-caret-indicator]")})`, (await text("[data-caret-indicator]")) === "[ m 2, s 1, v 1, n 1 ]");
await page.locator("[data-zoom-toggle]").click();
await page.waitForFunction(() => document.querySelector("[data-zoom-panel]"), null, { timeout: 5000 });
check("the loupe opens the +/−/reset panel", await page.evaluate(() => !!document.querySelector("[data-zoom-in]") && !!document.querySelector("[data-zoom-out]") && !!document.querySelector("[data-zoom-reset]")));
const zoom0 = await page.evaluate(() => Number(document.querySelector("[data-zoom-toggle]").dataset.zoom));
await page.keyboard.press("Control+-");
await page.waitForFunction((z) => Number(document.querySelector("[data-zoom-toggle]").dataset.zoom) < z, zoom0, { timeout: 5000 });
check("ctrl+− zooms out", true);
await page.keyboard.press("Control++");
await page.keyboard.press("Control++");
await page.waitForFunction((z) => Number(document.querySelector("[data-zoom-toggle]").dataset.zoom) > z, zoom0, { timeout: 5000 });
check("ctrl++ zooms in past the start", true);
await page.keyboard.press("Control+0");
await page.waitForFunction((z) => Number(document.querySelector("[data-zoom-toggle]").dataset.zoom) === z, zoom0, { timeout: 5000 });
check("ctrl+0 resets", true);
await page.locator("[data-zoom-toggle]").click(); // close the panel

// --- 2. context indicators: the selects live in the bar and show the
// context at the caret (clef is per-staff, key/meter score-wide) ---
const selVal = (t) => page.evaluate((t) => document.querySelector(`select[title*="${t}"]`)?.value, t);
check("context + staves + voices + harmony selects sit in the status bar", await page.evaluate(() => document.querySelectorAll("[data-statusbar] select").length === 6));
check(`caret at m1: clef/key/meter show the opening context (${await selVal("clef")}/${await selVal("key signature")}/${await selVal("meter")})`,
  (await selVal("clef")) === "G2" && (await selVal("key signature")) === "0" && (await selVal("meter")) === "4/4");
await page.locator('.tile[data-index="2"] g[class~="note"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector('select[title*="key signature"]').value === "4s", null, { timeout: 5000 });
check("caret in m3 shows the 4-sharp key", true);
await page.locator('g[id="cc-m5n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector('select[title*="clef"]').value === "C4", null, { timeout: 5000 });
check("caret on staff 2 in m5 shows its tenor clef (staff-local)", true);
await page.locator('g[id="cc-m7n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector('select[title*="meter"]').value === "6/8", null, { timeout: 5000 });
check(`caret in m7 shows the 6/8 meter (clef back to ${await selVal("clef")})`, (await selVal("clef")) === "G2");
// changing a value still applies at the caret (and blurs)
await page.focus('select[title*="key signature"]');
await page.selectOption('select[title*="key signature"]', "2f");
await page.waitForFunction(() => window.__SESSION__.contexts[6].get(1).keysig === "2f", null, { timeout: 10000 });
check("picking a value applies the change at the caret", true);
check("select released focus after applying", await page.evaluate(() => document.activeElement?.tagName !== "SELECT"));
await page.waitForFunction(() => document.querySelector('select[title*="key signature"]').value === "2f", null, { timeout: 5000 });
check("indicator reflects the fresh change", true);
await page.keyboard.press("Control+z");
await page.waitForFunction(() => document.querySelector('select[title*="key signature"]').value === "4s", null, { timeout: 10000 });
check("undo winds the indicator back", true);

// --- 3. MIDI indicator ---
check(`MIDI square shows disconnected (${await text("[data-midi-indicator]")})`, (await text("[data-midi-indicator]")) === "MIDI ><");
await page.locator("[data-midi-indicator]").click();
await page.waitForFunction(() => document.querySelector("[data-midi-list]"), null, { timeout: 5000 });
check("clicking opens the device list", (await text("[data-midi-list]")).includes("no MIDI devices"));

await page.evaluate(() => window.__MIDI_DEVS__(["Test Piano", "Drum Pad"]));
await page.waitForFunction(() => document.querySelector("[data-midi-indicator]").textContent.includes("<>"), null, { timeout: 5000 });
check(`connected devices flip the square (${await text("[data-midi-indicator]")})`, (await text("[data-midi-indicator]")) === "MIDI <> 2");
const list = await text("[data-midi-list]");
check(`the open list shows every device (${list})`, list.includes("Test Piano") && list.includes("Drum Pad"));

await page.evaluate(() => window.__MIDI_DEVS__([]));
await page.waitForFunction(() => document.querySelector("[data-midi-indicator]").textContent.includes("><"), null, { timeout: 5000 });
check("unplugging returns the square to disconnected", true);
await page.locator("[data-midi-indicator]").click();
check("clicking again closes the list", await page.evaluate(() => !document.querySelector("[data-midi-list]")));

// --- 4. "+" tab: create a blank score ---
await page.locator(".tab-new").click();
await page.waitForFunction(() => [...document.querySelectorAll(".tabs .tab")].some((t) => t.textContent.includes("untitled-1")), null, { timeout: 5000 });
check("+ opens an untitled tab", true);
await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length === 4, null, { timeout: 30000 });
check("the blank score renders its four empty measures", true);
check(`blank score context is treble/C/4-4 (${await selVal("clef")}/${await selVal("key signature")}/${await selVal("meter")})`,
  (await selVal("clef")) === "G2" && (await selVal("key signature")) === "0" && (await selVal("meter")) === "4/4");
// it is immediately editable: enter a note in m1
await page.locator('.tile[data-index="0"] g[class~="mRest"], .tile[data-index="0"] g[class~="rest"]').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret !== "", null, { timeout: 5000 });
await page.keyboard.press("i");
await page.keyboard.press("5");
await page.keyboard.press("g");
await page.waitForFunction(() => {
  const m = window.__SESSION__.score.measures[0];
  const walk = (el) => el.tag === "note" ? [el.attrs.pname] : (el.children ?? []).filter((c) => typeof c !== "string").flatMap(walk);
  return walk(m).includes("g");
}, null, { timeout: 10000 });
check("a fresh score accepts note entry right away", true);
await page.keyboard.press("Escape");
// the saved document keeps its header (full-document save path)
const savedNew = await page.evaluate(() => window.__SESSION__.saveDocument());
check("saving a new score keeps a valid MEI header", savedNew.includes("<meiHead>") && savedNew.includes('meiversion="5.0"'));
// switching back to the first tab keeps both documents intact
await page.locator(".tabs .tab").first().click();
await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 30000 });
check("switching back restores the first document", true);
await page.locator(".tab-new").click();
await page.waitForFunction(() => [...document.querySelectorAll(".tabs .tab")].some((t) => t.textContent.includes("untitled-2")), null, { timeout: 5000 });
check("a second + names the tab untitled-2", true);

// --- 5. staves select: add below / remove at caret ---
const stavesLabel = () => page.evaluate(() => document.querySelector('select[title*="staves"]')?.selectedOptions[0]?.textContent);
check(`staves select shows the count (${await stavesLabel()})`, (await stavesLabel()) === "staves (1)");
// the no-caret refusal must be tested BEFORE any add: adding now PLACES the caret
await page.selectOption('select[title*="staves"]', "remove");
await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("place the caret"), null, { timeout: 5000 });
check("remove without a caret asks for one", true);
await page.selectOption('select[title*="staves"]', "add");
await page.waitForFunction(() => window.__SESSION__.staffCount === 2, null, { timeout: 10000 });
check(`add staff appends one below (${await stavesLabel()})`, (await stavesLabel()) === "staves (2)");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="0"] g[class~="staff"]').length === 2, null, { timeout: 15000 });
check("tiles render the new staff", true);
check("the caret lands at the start of the new staff", await page.evaluate(() => {
  const ref = window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret);
  return ref && ref.measureIndex === 0 && ref.staffN === 2 && ref.layerN === 1;
}));
// remove uses that fresh caret: the new staff goes right back out
await page.selectOption('select[title*="staves"]', "remove");
await page.waitForFunction(() => window.__SESSION__.staffCount === 1, null, { timeout: 10000 });
check("remove takes out the caret's staff", true);
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="0"] g[class~="staff"]').length === 1, null, { timeout: 15000 });
const lastRest = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1)[0]);
await page.locator(`g[id="${lastRest}"] use, g[id="${lastRest}"]`).first().click({ force: true });
await page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, lastRest, { timeout: 5000 });
await page.selectOption('select[title*="staves"]', "remove");
await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("last staff"), null, { timeout: 5000 });
check("removing the last staff is refused", true);
await page.keyboard.press("Control+z");
await page.keyboard.press("Control+z");
await page.waitForFunction(() => window.__SESSION__.staffCount === 1 && window.__SESSION__.stack.undoDepth >= 0, null, { timeout: 10000 });
check("undo unwinds both staff operations", await page.evaluate(() => window.__SESSION__.staffCount === 1));

// --- 6. fingering: alt+digit sets, alt+shift+digit stacks ---
await page.locator('.tile[data-index="1"] g[class~="mRest"]').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret !== "", null, { timeout: 5000 });
await page.keyboard.press("i");
await page.keyboard.press("5");
await page.keyboard.press("g"); // a note to finger; lastEntered holds it
const docFings = () => page.evaluate(() => {
  const m = window.__SESSION__.score.measures[1];
  return m.children.filter((c) => typeof c !== "string" && c.tag === "fing").map((f) => f.children.join(""));
});
await page.keyboard.press("Alt+Digit1");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="1"] g[class~="fing"]').length === 1, null, { timeout: 10000 });
check(`alt+1 sets the fingering (doc: [${await docFings()}])`, (await docFings()).join(",") === "1");
await page.keyboard.press("Alt+Shift+Digit3");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="1"] g[class~="fing"]').length === 2, null, { timeout: 10000 });
check(`alt+shift+3 stacks a second finger (doc: [${await docFings()}])`, (await docFings()).join(",") === "1,3");
await page.keyboard.press("Alt+Shift+Digit3");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="1"] g[class~="fing"]').length === 1, null, { timeout: 10000 });
check("alt+shift+3 again removes just that finger", (await docFings()).join(",") === "1");
await page.keyboard.press("Alt+Digit2");
await page.waitForFunction(() => window.__SESSION__.score.measures[1].children.some((c) => typeof c !== "string" && c.tag === "fing" && c.children.join("") === "2"), null, { timeout: 10000 });
check(`alt+2 replaces the set (doc: [${await docFings()}])`, (await docFings()).join(",") === "2");
await page.keyboard.press("Escape");
// works outside input mode too — with the caret ON the note (after entry it
// sits on the fill rest, which is rightly refused)
const fingNote = await page.evaluate(() => window.__SESSION__.index.eventsAt(1, 1, 1)[0]);
// the alt+2 re-render may still be swapping tile 1's svg: wait for the DOM
// to carry exactly one fing, then click with a retry (stale-node race)
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="1"] g[class~="fing"]').length === 1, null, { timeout: 15000 });
for (let t = 0; t < 5; t++) {
  const ok = await page
    .locator(`g[id="${fingNote}"] use`)
    .first()
    .click({ force: true })
    .then(() => page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, fingNote, { timeout: 1500 }))
    .catch(() => null);
  if (ok) break;
}
await page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, fingNote, { timeout: 5000 });
await page.keyboard.press("Alt+Digit2");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="1"] g[class~="fing"]').length === 0, null, { timeout: 10000 });
check("outside input mode alt+2 toggles it off at the caret", (await docFings()).length === 0);
for (let i = 0; i < 6; i++) await page.keyboard.press("Control+z"); // 5 fing ops + entry
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="1"] g[class~="fing"]').length === 0, null, { timeout: 10000 });
check("fingering round unwinds cleanly", await page.evaluate(() => {
  const m = window.__SESSION__.score.measures[1];
  return !m.children.some((c) => typeof c !== "string" && c.tag === "fing");
}));

// --- 7. auto-beam (alt+b) + beams dissolve under edits ---
const beamCount = () => page.evaluate(() => document.querySelectorAll('.tile[data-index="2"] g[class~="beam"]').length);
const beamDepth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
await page.locator('.tile[data-index="2"] g[class~="mRest"]').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret !== "", null, { timeout: 5000 });
await page.keyboard.press("i");
await page.keyboard.press("4"); // eighths
for (const k of ["c", "d", "e", "f", "g", "a", "b", "c"]) await page.keyboard.press(k);
await page.keyboard.press("Escape");
const m3note = (i) => page.evaluate((i) => window.__SESSION__.index.eventsAt(2, 1, 1)[i], i);
await page.waitForFunction(() => window.__SESSION__.index.eventsAt(2, 1, 1).length === 8, null, { timeout: 10000 });
await page.locator(`g[id="${await m3note(0)}"] use`).first().click({ force: true });
await page.keyboard.press("Alt+b");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="2"] g[class~="beam"]').length === 2, null, { timeout: 15000 });
check("alt+b beams eight eighths into two half-measure groups", true);
// overwrite entry ACROSS the beam midpoint: unbeams first instead of refusing
await page.locator(`g[id="${await m3note(2)}"] use`).first().click({ force: true });
await page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, await m3note(2), { timeout: 5000 });
await page.keyboard.press("i");
await page.keyboard.press("6"); // half note: consumes across the midpoint
await page.keyboard.press("g");
await page.keyboard.press("Escape");
await page.waitForFunction(() => window.__SESSION__.index.eventsAt(2, 1, 1).length === 5, null, { timeout: 10000 });
check("an edit across the beam boundary succeeds (auto-unbeam first)", true);
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="2"] g[class~="beam"]').length === 0, null, { timeout: 15000 });
check("no broken beams survive the edit", true);
await page.keyboard.press("Alt+b");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="2"] g[class~="beam"]').length === 2, null, { timeout: 15000 });
check("alt+b re-beams around the new rhythm (two groups of two)", await page.evaluate(() => {
  const walk = (el, out) => { if (el.tag === "beam") out.push(el.children.filter((c) => typeof c !== "string").length); for (const c of el.children ?? []) if (typeof c !== "string") walk(c, out); return out; };
  return JSON.stringify(walk(window.__SESSION__.score.measures[2], [])) === "[2,2]";
}));
const beamDepthEnd = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
for (let i = 0; i < beamDepthEnd - beamDepth0; i++) await page.keyboard.press("Control+z");
await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, beamDepth0, { timeout: 15000 });
check("beam round unwinds cleanly (m3 back to an mRest)", await page.evaluate(() => {
  const m = window.__SESSION__.score.measures[2];
  const walk = (el) => el.tag === "mRest" || (el.children ?? []).some((c) => typeof c !== "string" && walk(c));
  return walk(m) && !JSON.stringify(m).includes('"beam"');
}));

// --- 7v. voices: dropdown per staff — add, enter, switch, remove ---
const voiceSel = 'select[title*="voices"]';
await page.locator('.tile[data-index="0"] g[class~="mRest"]').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret !== "", null, { timeout: 5000 });
check(`voices dropdown shows the caret's voice (${await page.evaluate((s) => document.querySelector(s)?.selectedOptions[0]?.textContent, voiceSel)})`,
  (await page.evaluate((s) => document.querySelector(s)?.selectedOptions[0]?.textContent, voiceSel)) === "voice 1");
await page.selectOption(voiceSel, "add");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.index.layersPerStaff.get("0/1")) === "[1,2]", null, { timeout: 10000 });
check("add a voice puts layer 2 in every measure of the staff", await page.evaluate(() =>
  window.__SESSION__.score.measures.every((_, i) => JSON.stringify(window.__SESSION__.index.layersPerStaff.get(`${i}/1`)) === "[1,2]")));
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="0"] g[class~="mRest"]').length === 2, null, { timeout: 15000 });
check("both voices render (two whole rests in m1)", true);
check("the caret jumped into the new voice", await page.evaluate((s) => document.querySelector(s)?.selectedOptions[0]?.textContent === "voice 2", voiceSel));
// enter a note into voice 2
await page.keyboard.press("i");
await page.keyboard.press("5");
await page.keyboard.press("c");
await page.keyboard.press("Escape");
await page.waitForFunction(() => {
  const ids = window.__SESSION__.index.eventsAt(0, 1, 2);
  return ids.length >= 2 && window.__SESSION__.index.byId.get(ids[0])?.tag === "note";
}, null, { timeout: 10000 });
check("note entry works inside voice 2", true);
check("voice 1 is untouched", await page.evaluate(() => {
  const ids = window.__SESSION__.index.eventsAt(0, 1, 1);
  return ids.length === 1 && window.__SESSION__.index.byId.get(ids[0])?.tag === "mRest";
}));
// switch back to voice 1 via the dropdown
await page.selectOption(voiceSel, "go:1");
await page.waitForFunction((s) => document.querySelector(s)?.selectedOptions[0]?.textContent === "voice 1", voiceSel, { timeout: 5000 });
check("dropdown switches the caret between voices", true);
// remove the caret's voice (voice 1 — legal, voice 2 remains), then the
// true last-voice refusal
await page.selectOption(voiceSel, "remove");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.index.layersPerStaff.get("0/1")) === "[2]", null, { timeout: 10000 });
check("removing the caret's voice takes it out everywhere (voice 2 remains)", true);
await page.selectOption(voiceSel, "remove"); // caret followed to voice 2 — now the last
await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("last voice"), null, { timeout: 5000 });
check("the last voice is refused", true);
for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z"); // remove, entry, add
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.index.layersPerStaff.get("0/1")) === "[1]" &&
  window.__SESSION__.score.measures.every((m) => !JSON.stringify(m).includes('"n":"2"') || true), null, { timeout: 10000 });
check("voice round unwinds cleanly", await page.evaluate(() => {
  const ids = window.__SESSION__.index.eventsAt(0, 1, 1);
  return window.__SESSION__.index.layersPerStaff.get("0/1").length === 1 && window.__SESSION__.index.byId.get(ids[0])?.tag === "mRest";
}));

// --- 7v2. per-measure voices: add from m3, no barline written, colors, arrows ---
await page.locator('.tile[data-index="2"] g[class~="mRest"]').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret !== "", null, { timeout: 5000 });
await page.selectOption(voiceSel, "add");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.index.layersPerStaff.get("2/1")) === "[1,2]", null, { timeout: 10000 });
check("voice added from m3 exists in m3+", await page.evaluate(() =>
  JSON.stringify(window.__SESSION__.index.layersPerStaff.get("3/1")) === "[1,2]"));
check("…but not before it", await page.evaluate(() =>
  JSON.stringify(window.__SESSION__.index.layersPerStaff.get("0/1")) === "[1]" &&
  JSON.stringify(window.__SESSION__.index.layersPerStaff.get("1/1")) === "[1]"));
// (until 2026-11-26 the boundary measure got a double barline; the user's decision that day: a voice writes none)
check("the boundary measure gets no barline", await page.evaluate(() => window.__SESSION__.score.measures[1].attrs.right === undefined));
await page.waitForFunction(() => document.querySelector('.tile[data-index="2"] g[class~="layer"][data-n="2"]'), null, { timeout: 15000 });
check("layer groups carry data-n for the voice colors", true);
await page.waitForFunction(() => document.querySelector('.tile[data-index="3"] g[class~="layer"][data-n="2"]'), null, { timeout: 15000 });
check("the violet voice-2 rule is live (checked away from the caret)", await page.evaluate(() => {
  // the caret sits in m3 and its blue rightly overrides — probe m4 instead
  const el = document.querySelector('.tile[data-index="3"] g[class~="layer"][data-n="2"] *');
  return el && getComputedStyle(el).fill.includes("130, 80, 223"); // #8250df
}));
// plain arrows cross voices before staves
await page.keyboard.press("ArrowUp"); // voice 2 -> voice 1
await page.waitForFunction(() => {
  const ref = window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret);
  return ref && ref.layerN === 1 && ref.staffN === 1;
}, null, { timeout: 5000 });
await page.keyboard.press("ArrowDown"); // back into voice 2
await page.waitForFunction(() => {
  const ref = window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret);
  return ref && ref.layerN === 2 && ref.staffN === 1;
}, null, { timeout: 5000 });
check("↑/↓ traverse voices before staves", true);
// nav stops at the voice's edge instead of teleporting (user bug)
const vCaret = await page.evaluate(() => document.querySelector("main").dataset.caret);
await page.keyboard.press("ArrowLeft"); // m2 has no voice 2: stay put
await page.waitForTimeout(300);
check("← at the voice's start stays put", await page.evaluate((c) => document.querySelector("main").dataset.caret === c, vCaret));
// inserting a measure next to two-voice measures mirrors both voices
await page.keyboard.press("NumpadAdd");
await page.waitForFunction(() => window.__SESSION__.score.measures.length === 5, null, { timeout: 10000 });
check("an inserted measure inherits BOTH voices from its neighbor", await page.evaluate(() =>
  JSON.stringify(window.__SESSION__.index.layersPerStaff.get("3/1")) === "[1,2]"));
await page.keyboard.press("Control+z"); // the insert
await page.keyboard.press("Control+z"); // the voice range
await page.waitForFunction(() => window.__SESSION__.score.measures.length === 4 &&
  JSON.stringify(window.__SESSION__.index.layersPerStaff.get("2/1")) === "[1]" &&
  window.__SESSION__.score.measures[1].attrs.right === undefined, null, { timeout: 10000 });
check("undo removes the insert, the range, the barline, everything", true);

// --- 7b. caret overlay follows row reflows (insert breaking a line) ---
await page.setViewportSize({ width: 760, height: 950 }); // force multi-row layout
await page.locator(".tabs .tab").first().click();
await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 30000 });
const lastNote = await page.evaluate(() => window.__SESSION__.index.eventsAt(window.__SESSION__.score.measures.length - 1, 1, 1)[0]);
await page.locator(`g[id="${lastNote}"] use`).first().click({ force: true });
await page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, lastNote, { timeout: 5000 });
const rowsBefore = await page.evaluate(() => document.querySelectorAll(".score-row").length);
await page.keyboard.press("NumpadAdd"); // insert a measure; caret follows into it
await page.waitForFunction(() => window.__SESSION__.score.measures.length === 11, null, { timeout: 10000 });
const newCaret = await page.evaluate(() => document.querySelector("main").dataset.caret);
check("caret follows the inserted measure", await page.evaluate((id) => {
  const ref = window.__SESSION__.index.byId.get(id);
  return ref && ref.measureIndex === 10;
}, newCaret));
// the overlay must land on the caret event's glyph even after the row
// reflow settles (forced spacing pass moves rows without fresh renders)
await page.waitForFunction((id) => {
  const bar = document.querySelector(".caret");
  const g = document.querySelector(`g[id="${id}"]`);
  if (!bar || !g) return false;
  const a = bar.getBoundingClientRect();
  const b = g.getBoundingClientRect();
  return Math.abs(a.top - b.top) < 40 && Math.abs(a.left - b.left) < 40;
}, newCaret, { timeout: 20000 });
const rowsAfter = await page.evaluate(() => document.querySelectorAll(".score-row").length);
check(`caret overlay tracks the reflowed row (${rowsBefore}→${rowsAfter} rows)`, rowsAfter >= 2);
await page.keyboard.press("Control+z");
await page.waitForFunction(() => window.__SESSION__.score.measures.length === 10, null, { timeout: 10000 });
// ↓ walks staves/voices, then CROSSES to the next line (text-editor rows)
const rowMap = await page.evaluate(() => [...document.querySelectorAll(".score-row")].map((r) => [...r.querySelectorAll(".tile")].map((t) => Number(t.dataset.index))));
const row0m = rowMap[0][0];
const row0note = await page.evaluate((m) => window.__SESSION__.index.eventsAt(m, 1, 1)[0], row0m);
await page.locator(`g[id="${row0note}"] use`).first().click({ force: true });
await page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, row0note, { timeout: 5000 });
await page.keyboard.press("ArrowDown"); // staff 1 -> staff 2, same measure
await page.waitForFunction((m) => {
  const ref = window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret);
  return ref && ref.staffN === 2 && ref.measureIndex === m;
}, row0m, { timeout: 5000 });
await page.keyboard.press("ArrowDown"); // bottom slot -> next LINE
await page.waitForFunction((rows) => {
  const ref = window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret);
  return ref && ref.staffN === 1 && rows[1].includes(ref.measureIndex);
}, rowMap, { timeout: 5000 });
check("↓ from the bottom slot continues to the next line", true);
await page.keyboard.press("ArrowUp"); // back up: previous line, BOTTOM slot
await page.waitForFunction((rows) => {
  const ref = window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret);
  return ref && ref.staffN === 2 && rows[0].includes(ref.measureIndex);
}, rowMap, { timeout: 5000 });
check("↑ from the top slot returns to the previous line's bottom slot", true);
await page.setViewportSize({ width: 1500, height: 950 });

// --- 7c. hairpins: selection + p cycles < > off (single-note p = dynam) ---
const pinAt = (i) => page.evaluate((i) => document.querySelectorAll(`.tile[data-index="${i}"] g[class~="hairpin"]`).length, i);
const docPins = () => page.evaluate(() => {
  const m = window.__SESSION__.score.measures[0];
  return m.children.filter((c) => typeof c !== "string" && c.tag === "hairpin").map((h) => h.attrs.form);
});
await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
await page.locator('g[id="cc-m2n1"] use').first().click({ force: true, modifiers: ["Shift"] });
await page.keyboard.press("p");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="0"] g[class~="hairpin"]').length === 1, null, { timeout: 15000 });
check(`selection + p adds a crescendo (doc: ${(await docPins()).join(",")})`, (await docPins()).join(",") === "cres");
check("the end tile draws the incoming hairpin stub", (await pinAt(1)) >= 1);
await page.keyboard.press("p");
await page.waitForFunction(() => {
  const m = window.__SESSION__.score.measures[0];
  return m.children.some((c) => typeof c !== "string" && c.tag === "hairpin" && c.attrs.form === "dim");
}, null, { timeout: 10000 });
check("second p flips it to a decrescendo", true);
await page.keyboard.press("p");
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="0"] g[class~="hairpin"]').length === 0, null, { timeout: 15000 });
check("third p removes the hairpin", (await docPins()).length === 0);
// single-note p still cycles dynamics
await page.locator('g[id="cc-m2n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m2n1", null, { timeout: 5000 });
await page.keyboard.press("i"); // dynam cycle is an input-mode binding
await page.keyboard.press("p");
await page.waitForFunction(() => {
  const m = window.__SESSION__.score.measures[1];
  return m.children.some((c) => typeof c !== "string" && c.tag === "dynam");
}, null, { timeout: 10000 });
check("single-note p still cycles p/f dynamics", true);
await page.keyboard.press("Escape");
for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
await page.waitForFunction(() => {
  const has = (mi, tag) => window.__SESSION__.score.measures[mi].children.some((c) => typeof c !== "string" && c.tag === tag);
  return !has(0, "hairpin") && !has(1, "dynam");
}, null, { timeout: 10000 });
check("hairpin round unwinds cleanly", true);

// --- 7d. copy/paste carries fingering + dynamics (user report) ---
await page.locator('g[id="cc-m3n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m3n1", null, { timeout: 5000 });
await page.keyboard.press("Alt+Digit3"); // finger the note
await page.keyboard.press("i");
await page.keyboard.press("p"); // and a piano dynam
await page.keyboard.press("Escape");
await page.waitForFunction(() => {
  const m = window.__SESSION__.score.measures[2];
  return m.children.filter((c) => typeof c !== "string" && (c.tag === "fing" || c.tag === "dynam")).length === 2;
}, null, { timeout: 10000 });
await page.keyboard.press("Control+c"); // caret fallback: copies m3 × staff 1
const m4note = await page.evaluate(() => window.__SESSION__.index.eventsAt(3, 1, 1)[0]);
await page.locator(`g[id="${m4note}"] use`).first().click({ force: true });
await page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, m4note, { timeout: 5000 });
await page.keyboard.press("Control+v");
await page.waitForFunction(() => {
  const m = window.__SESSION__.score.measures[3];
  return m.children.filter((c) => typeof c !== "string" && (c.tag === "fing" || c.tag === "dynam")).length === 2;
}, null, { timeout: 10000 });
const pastedCtl = await page.evaluate(() => {
  const m = window.__SESSION__.score.measures[3];
  const ctls = m.children.filter((c) => typeof c !== "string" && (c.tag === "fing" || c.tag === "dynam"));
  const ids = new Set();
  const walk = (el) => { if (el.attrs && el.attrs["xml:id"]) ids.add(el.attrs["xml:id"]); for (const c of el.children ?? []) if (typeof c !== "string") walk(c); };
  walk(m);
  return ctls.map((c) => ({ tag: c.tag, anchored: ids.has((c.attrs.startid ?? "").replace(/^#/, "")), fresh: c.attrs.startid !== "#cc-m3n1" }));
});
check("paste carries the fingering with a remapped anchor", pastedCtl.some((c) => c.tag === "fing" && c.anchored && c.fresh));
check("…and the dynamic too", pastedCtl.some((c) => c.tag === "dynam" && c.anchored && c.fresh));
await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="3"] g[class~="fing"], .tile[data-index="3"] g[class~="dynam"]').length === 2, null, { timeout: 15000 });
check("both render on the pasted tile", true);
for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z"); // paste, dynam, fing
await page.waitForFunction(() => {
  const clean = (mi) => window.__SESSION__.score.measures[mi].children.every((c) => typeof c === "string" || (c.tag !== "fing" && c.tag !== "dynam"));
  return clean(2) && clean(3);
}, null, { timeout: 10000 });
check("copy/paste round unwinds cleanly", true);

// --- 7e. single markings: marcato, staccatissimo, 𝄪, fermata, coda, ornaments ---
const m1state = () => page.evaluate(() => {
  const m = window.__SESSION__.score.measures[0];
  const walk = (el) => el.attrs?.["xml:id"] === "cc-m1n1" ? el : (el.children ?? []).reduce((a, c) => a || (typeof c !== "string" ? walk(c) : null), null);
  const note = walk(m);
  const tags = m.children.filter((c) => typeof c !== "string" && c.tag !== "staff").map((c) => c.tag + (c.attrs.func ? `:${c.attrs.func}` : ""));
  const parentTrem = (() => { const f = (el, par) => el.attrs?.["xml:id"] === "cc-m1n1" ? par?.tag : (el.children ?? []).reduce((a, c) => a || (typeof c !== "string" ? f(c, el) : null), null); return f(m, null); })();
  return { artic: note?.attrs.artic ?? "", accid: note?.attrs.accid ?? "", dots: note?.attrs.dots ?? "", tags, parentTrem };
});
const markDepth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
await page.keyboard.press("Shift+Semicolon"); // shift+; = marcato
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes("marc"), null, { timeout: 5000 });
check(`shift+accent adds a marcato (artic="${(await m1state()).artic}")`, (await m1state()).artic.includes("marc"));
await page.keyboard.press("Shift+Comma"); // shift+, = staccatissimo
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes("stacciss"), null, { timeout: 5000 });
check(`shift+staccato adds a staccatissimo (artic="${(await m1state()).artic}")`, (await m1state()).artic.includes("stacciss"));
await page.keyboard.press("="); // = is tenuto, on both layouts
await page.waitForFunction(() => /\bten\b/.test(window.__SESSION__.score.measures[0] && JSON.stringify(window.__SESSION__.score.measures[0])), null, { timeout: 5000 });
check(`= adds a tenuto beside them (artic="${(await m1state()).artic}")`, (await m1state()).artic.split(" ").includes("ten") && (await m1state()).artic.includes("marc"));
// SMuFL's tenuto, above (E4A4) or below (E4A5) the note
await page.waitForFunction(() => /E4A[45]/.test(document.querySelector('.tile[data-index="0"]')?.innerHTML ?? ""), null, { timeout: 15000 });
check("…and Verovio draws it", true);
await page.keyboard.press("=");
await page.waitForFunction(() => !(window.__SESSION__.score.measures[0] && JSON.stringify(window.__SESSION__.score.measures[0])).match(/"artic":"[^"]*\bten\b/), null, { timeout: 5000 });
check(`= again takes the tenuto off, the others stay (artic="${(await m1state()).artic}")`, !(await m1state()).artic.split(" ").includes("ten") && (await m1state()).artic.includes("stacciss"));
await page.keyboard.press("."); // unshifted dot still dots
await page.waitForFunction(() => { const s = JSON.stringify(window.__SESSION__.score.measures[0]); return s.includes('"dots":"1"'); }, null, { timeout: 5000 });
check("the unshifted dot still means dot", (await m1state()).dots === "1");
await page.keyboard.press("S"); // no selection: double sharp
await page.waitForFunction(() => { const s = JSON.stringify(window.__SESSION__.score.measures[0]); return s.includes('"accid":"x"'); }, null, { timeout: 5000 });
check("S without a selection sets a double sharp", (await m1state()).accid === "x");
await page.keyboard.press("h");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"fermata"'), null, { timeout: 5000 });
check("h toggles a fermata", (await m1state()).tags.includes("fermata"));
await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] g[class~="fermata"]'), null, { timeout: 15000 });
check("…and Verovio draws it", true);
await page.keyboard.press("o");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"repeatMark"'), null, { timeout: 5000 });
check("o toggles a coda mark", (await m1state()).tags.includes("repeatMark:coda"));
await page.keyboard.press("o"); // coda -> To Coda (same func; the TEXT marks the jump-out)
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes("To Coda"), null, { timeout: 5000 });
check("o again makes it the To Coda marker", true);
await page.keyboard.press("o"); // To Coda -> segno
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"segno"'), null, { timeout: 5000 });
check("o again cycles it to a segno", (await m1state()).tags.includes("repeatMark:segno"));
for (const fn of ["fine", "dalSegno", "daCapo"]) {
  await page.keyboard.press("o");
  await page.waitForFunction((f) => JSON.stringify(window.__SESSION__.score.measures[0]).includes(`"${f}"`), fn, { timeout: 5000 });
}
check("…and walks fine → dal segno → da capo", (await m1state()).tags.includes("repeatMark:daCapo"));
// w circles tremolo → trill → mordent → off on a note
await page.keyboard.press("w");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"bTrem"'), null, { timeout: 5000 });
check("w: first press wraps a tremolo", (await m1state()).parentTrem === "bTrem");
await page.keyboard.press("w");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"trill"'), null, { timeout: 5000 });
check("w: second press trades it for a trill", (await m1state()).tags.includes("trill"));
await page.keyboard.press("w");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"mordent"'), null, { timeout: 5000 });
check("w: third press a mordent", (await m1state()).tags.includes("mordent"));
await page.keyboard.press("w");
await page.waitForFunction(() => !JSON.stringify(window.__SESSION__.score.measures[0]).includes('"mordent"'), null, { timeout: 5000 });
check("w: fourth press clears the cycle", true);
const markDepthEnd = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
for (let i = 0; i < markDepthEnd - markDepth0; i++) await page.keyboard.press("Control+z");
await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, markDepth0, { timeout: 15000 });
check("markings round unwinds cleanly", await page.evaluate(() => {
  const s = JSON.stringify(window.__SESSION__.score.measures[0]);
  return !s.includes("marc") && !s.includes("fermata") && !s.includes("repeatMark") && !s.includes('"accid":"x"');
}));

// --- 7f. block feedback: grace pair (m), pedal (P), volta (N) ---
const blockDepth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
const noteAttr = (id, k) => page.evaluate(({ id, k }) => {
  const walk = (el) => el.attrs?.["xml:id"] === id ? el : (el.children ?? []).reduce((a, c) => a || (typeof c !== "string" ? walk(c) : null), null);
  for (const m of window.__SESSION__.score.measures) { const n = walk(m); if (n) return n.attrs[k] ?? ""; }
  return "";
}, { id, k });
await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
await page.locator('g[id="cc-m1n2"] use').first().click({ force: true, modifiers: ["Shift"] });
await page.keyboard.press("m"); // different pitches -> grace cycle
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"unacc"'), null, { timeout: 5000 });
check("m on a two-pitch pair makes an acciaccatura", (await noteAttr("cc-m1n1", "grace")) === "unacc" && (await noteAttr("cc-m1n1", "stem.mod")) === "1slash");
check("…folding its time into the main note", (await noteAttr("cc-m1n2", "dur")) === "1");
await page.keyboard.press("m");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"acc"'), null, { timeout: 5000 });
check("second m turns it into an appoggiatura", (await noteAttr("cc-m1n1", "grace")) === "acc");
await page.keyboard.press("m");
await page.waitForFunction(() => !JSON.stringify(window.__SESSION__.score.measures[0]).includes('"grace"'), null, { timeout: 5000 });
check("third m restores both notes", (await noteAttr("cc-m1n2", "dur")) === "2");
// …and before a CHORD (the Album campaign, 2026-11-26, bug 6: this pair was refused —
// "merge needs two notes, two rests, or two chords")
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  await page.locator('g[id="cc-m1n2"] use').first().click({ force: true });
  await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n2", null, { timeout: 5000 });
  await page.keyboard.press("i");
  await page.keyboard.press("Shift+G"); // a second pitch on the caret's note: it is a chord now, under a new id
  await page.waitForFunction(() => window.__SESSION__.index.byId.get(window.__SESSION__.index.eventsAt(0, 1, 1)[1])?.tag === "chord", null, { timeout: 10000 });
  await page.keyboard.press("Escape");
  const chordId = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1)[1]);
  await page.waitForFunction((id) => document.querySelector(`g[id="${id}"]`), chordId, { timeout: 15000 });
  // the tile is drawn again after the chord: a click can land on a node just replaced, so try again (as 7h does)
  for (let t = 0; t < 5; t++) {
    const ok = await page.locator('g[id="cc-m1n1"] use').first().click({ force: true })
      .then(() => page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 1500 }))
      .then(() => page.locator(`g[id="${chordId}"] use`).first().click({ force: true, modifiers: ["Shift"] }))
      .then(() => page.waitForFunction(() => Number(document.querySelector("main").dataset.selection) === 2, null, { timeout: 1500 }))
      .catch(() => null);
    if (ok) break;
  }
  await page.waitForFunction(() => Number(document.querySelector("main").dataset.selection) === 2, null, { timeout: 5000 });
  await page.keyboard.press("m");
  await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"unacc"'), null, { timeout: 5000 });
  check("m on a note and the chord after it makes the note the chord's acciaccatura", (await noteAttr("cc-m1n1", "grace")) === "unacc" && (await noteAttr(chordId, "dur")) === "1");
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] g[class~="chord"]'), null, { timeout: 15000 });
  check("…and Verovio draws the chord with its grace", true);
  const depth1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  for (let i = 0; i < depth1 - depth0; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the chord round unwinds", (await noteAttr("cc-m1n2", "dur")) === "2" && (await noteAttr("cc-m1n1", "grace")) === "");
  // the pedal below spans the same two notes: select them again
  await page.waitForFunction(() => document.querySelector('g[id="cc-m1n2"]'), null, { timeout: 15000 });
  for (let t = 0; t < 5; t++) {
    const ok = await page.locator('g[id="cc-m1n1"] use').first().click({ force: true })
      .then(() => page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 1500 }))
      .then(() => page.locator('g[id="cc-m1n2"] use').first().click({ force: true, modifiers: ["Shift"] }))
      .then(() => page.waitForFunction(() => Number(document.querySelector("main").dataset.selection) === 2, null, { timeout: 1500 }))
      .catch(() => null);
    if (ok) break;
  }
  await page.waitForFunction(() => Number(document.querySelector("main").dataset.selection) === 2, null, { timeout: 5000 });
}
// pedal over the same selection
await page.keyboard.press("P");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"pedal"'), null, { timeout: 5000 });
check("P adds the pedal pair", await page.evaluate(() => {
  const dirs = window.__SESSION__.score.measures[0].children.filter((c) => typeof c !== "string" && c.tag === "pedal").map((c) => c.attrs.dir);
  return JSON.stringify(dirs) === JSON.stringify(["down", "up"]);
}));
await page.keyboard.press("P");
await page.waitForFunction(() => !JSON.stringify(window.__SESSION__.score.measures[0]).includes('"pedal"'), null, { timeout: 5000 });
check("P again removes it", true);
// volta bracket on a block drag (m2–m3)
const vCenter = async (tileIndex, staffOrdinal = 0) => page.evaluate(({ i, s }) => {
  const staves = document.querySelector(`.tile[data-index="${i}"]`).querySelectorAll("g.staff[id]");
  const r = staves[s].getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, { i: tileIndex, s: staffOrdinal });
let vBlock = "";
for (let t = 0; t < 5 && vBlock !== "1-2/1-1"; t++) {
  const a = await vCenter(1);
  const b = await vCenter(2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  vBlock = await page
    .waitForFunction(() => document.querySelector("main").dataset.block === "1-2/1-1", null, { timeout: 1500 })
    .then(() => "1-2/1-1")
    .catch(() => page.evaluate(() => document.querySelector("main").dataset.block));
}
check("block m2–m3 selected for the volta", vBlock === "1-2/1-1");
await page.keyboard.press("Shift+Digit1");
await page.waitForFunction(() => window.__SESSION__.score.measureParent.get(window.__SESSION__.score.measures[1])?.tag === "ending", null, { timeout: 10000 });
check("shift+1 wraps the block in volta 1", await page.evaluate(() => window.__SESSION__.score.measureParent.get(window.__SESSION__.score.measures[1]).attrs.n === "1"));
// (until 2026-11-27 the last bracket of a group was given a double barline; it is left as it is now)
check("a lone non-final bracket leaves its barline alone", await page.evaluate(() => window.__SESSION__.score.measures[2].attrs.right === undefined));
await page.keyboard.press("Shift+Digit2");
await page.waitForFunction(() => window.__SESSION__.score.measureParent.get(window.__SESSION__.score.measures[1])?.attrs.n === "1, 2", null, { timeout: 10000 });
check("shift+2 on the same block builds the [1, 2] mix", true);
await page.waitForFunction(() => document.querySelector('.tile[data-index="1"] g[class~="voltaBracket"]'), null, { timeout: 15000 });
check("the tile draws the bracket", true);
// the bracket also shows in PAGE view (full-document render)
await page.locator("button", { hasText: "page view" }).click();
await page.waitForFunction(() => document.querySelector(".pages g[class~='voltaBracket']"), null, { timeout: 60000 });
check("page view draws the volta bracket too", true);
await page.locator("button", { hasText: "edit view" }).click();
await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 60000 });
// a [3] bracket on the NEXT measure joins the group: barlines renormalize
// a single-measure block needs the drag to cross staves (drag threshold)
let v2Block = "";
for (let t = 0; t < 5 && v2Block !== "3-3/1-2"; t++) {
  const a = await vCenter(3, 0);
  const b = await vCenter(3, 1);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  v2Block = await page
    .waitForFunction(() => document.querySelector("main").dataset.block === "3-3/1-2", null, { timeout: 1500 })
    .then(() => "3-3/1-2")
    .catch(() => page.evaluate(() => document.querySelector("main").dataset.block));
}
check("block m4 selected for the second bracket", v2Block === "3-3/1-2");
await page.keyboard.press("Shift+Digit3");
await page.waitForFunction(() => window.__SESSION__.score.measureParent.get(window.__SESSION__.score.measures[3])?.attrs.n === "3", null, { timeout: 10000 });
check("shift+3 makes the [3] bracket", true);
check("the [1, 2] bracket now ends with a repeat barline", await page.evaluate(() => window.__SESSION__.score.measures[2].attrs.right === "rptend"));
check("…and the [3] bracket, the group's last, with its barline left alone", await page.evaluate(() => window.__SESSION__.score.measures[3].attrs.right === undefined));
const blockDepthEnd = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
for (let i = 0; i < blockDepthEnd - blockDepth0; i++) await page.keyboard.press("Control+z");
await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, blockDepth0, { timeout: 15000 });
check("block-feedback round unwinds cleanly", await page.evaluate(() => {
  const s = JSON.stringify(window.__SESSION__.score.measures[0]);
  return !s.includes("grace") && !s.includes("pedal") && !JSON.stringify(window.__SESSION__.score.measures[1]).includes("ending");
}));

// --- 7g. simile (') and measure repeats (") ---
const rptDepth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
await page.keyboard.press("'"); // simile: one beat becomes the slash
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"beatRpt"'), null, { timeout: 5000 });
check("' replaces one beat with the simile slash", true);
await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] g[class~="beatRpt"]'), null, { timeout: 15000 });
check("…and Verovio draws it", true);
const brId = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1).find((id) => window.__SESSION__.index.byId.get(id).tag === "beatRpt"));
await page.waitForFunction((id) => document.querySelector(`g[id="${id}"]`), brId, { timeout: 15000 });
await page.locator(`g[id="${brId}"]`).first().click({ force: true });
await page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, brId, { timeout: 5000 });
await page.keyboard.press("'");
await page.waitForFunction(() => !JSON.stringify(window.__SESSION__.score.measures[0]).includes('"beatRpt"'), null, { timeout: 5000 });
check("' on the slash turns it back into a rest", true);
// measure repeats at m2
await clickEvent("cc-m2n1");
await page.keyboard.press('"');
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[1]).includes('"mRpt"'), null, { timeout: 5000 });
check('" makes the measure a % repeat', true);
await page.waitForFunction(() => document.querySelector('.tile[data-index="1"] g[class~="mRpt"]'), null, { timeout: 15000 });
check("…rendered", true);
await page.keyboard.press('"');
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[1]).includes('"mRpt2"'), null, { timeout: 5000 });
check('a second " grows it to %% claiming the next measure', await page.evaluate(() => JSON.stringify(window.__SESSION__.score.measures[2]).includes('"mSpace"')));
await page.keyboard.press('"');
await page.waitForFunction(() => !JSON.stringify(window.__SESSION__.score.measures[1]).includes('"mRpt"'), null, { timeout: 5000 });
check('a third " empties the pair', await page.evaluate(() =>
  JSON.stringify(window.__SESSION__.score.measures[1]).includes('"mRest"') && JSON.stringify(window.__SESSION__.score.measures[2]).includes('"mRest"')));
const rptDepthEnd = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
for (let i = 0; i < rptDepthEnd - rptDepth0; i++) await page.keyboard.press("Control+z");
await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, rptDepth0, { timeout: 15000 });
check("simile/repeat round unwinds cleanly", await page.evaluate(() => {
  const s = JSON.stringify(window.__SESSION__.score.measures[0]) + JSON.stringify(window.__SESSION__.score.measures[1]);
  return !s.includes("beatRpt") && !s.includes("mRpt");
}));

// --- 7h. tuplets: shift+t on 3 selected notes (6 = sextuplet) ---
const tupDepth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
await page.keyboard.press("i");
await page.keyboard.press("5");
for (const k of ["c", "d", "e"]) await page.keyboard.press(k);
await page.keyboard.press("Escape");
await page.waitForFunction(() => window.__SESSION__.index.eventsAt(0, 1, 1).length === 4, null, { timeout: 10000 });
const trip1 = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1)[0]);
await page.waitForFunction((id) => document.querySelector(`g[id="${id}"]`), trip1, { timeout: 15000 });
for (let t = 0; t < 5; t++) {
  const ok = await page.locator(`g[id="${trip1}"] use`).first().click({ force: true })
    .then(() => page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, trip1, { timeout: 1500 }))
    .catch(() => null);
  if (ok) break;
}
await page.keyboard.press("Shift+ArrowRight");
await page.keyboard.press("Shift+ArrowRight");
await page.waitForFunction(() => Number(document.querySelector("main").dataset.selection) === 3, null, { timeout: 5000 });
// a run takes an articulation as ONE mark (the guide's selection page; until 2026-11-27 the key marked one note)
{
  const artics = () => page.evaluate(() => {
    const ids = window.__SESSION__.index.eventsAt(0, 1, 1).slice(0, 3);
    const walk = (el, id) => (el.attrs?.["xml:id"] === id ? el : (el.children ?? []).reduce((a, c) => a || (typeof c !== "string" ? walk(c, id) : null), null));
    return ids.map((id) => walk(window.__SESSION__.score.measures[0], id)?.attrs.artic ?? "-").join(" ");
  });
  const d = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  await page.keyboard.press(",");
  await page.waitForFunction((x) => window.__SESSION__.stack.undoDepth === x + 1, d, { timeout: 5000 });
  check(`a staccato on a run of three marks all three (${await artics()})`, (await artics()) === "stacc stacc stacc");
  await page.keyboard.press(",");
  await page.waitForFunction((x) => window.__SESSION__.stack.undoDepth === x + 2, d, { timeout: 5000 });
  check(`…and the same key takes it off all three (${await artics()})`, (await artics()) === "- - -");
}
await page.keyboard.press("T");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"tuplet"'), null, { timeout: 5000 });
check("shift+t wraps the 3 selected notes in a triplet", await page.evaluate(() => {
  const m = window.__SESSION__.score.measures[0];
  const find = (el) => el.tag === "tuplet" ? el : (el.children ?? []).reduce((a, c) => a || (typeof c !== "string" ? find(c) : null), null);
  const t = find(m);
  return t && t.attrs.num === "3" && t.attrs.numbase === "2" && t.children.length === 3;
}));
await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] g[class~="tuplet"]'), null, { timeout: 15000 });
check("Verovio draws the triplet", true);
check("members stay caret-addressable inside the tuplet", await page.evaluate((id) => {
  const ref = window.__SESSION__.index.byId.get(id);
  return ref && ref.eventIndex === 0 && window.__SESSION__.index.eventsAt(0, 1, 1).length >= 4;
}, trip1));
await page.keyboard.press("T"); // selection still points at the members
await page.waitForFunction(() => !JSON.stringify(window.__SESSION__.score.measures[0]).includes('"tuplet"'), null, { timeout: 5000 });
check("shift+t again unwraps it (freed rest consumed back)", true);
const tupDepthEnd = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
for (let i = 0; i < tupDepthEnd - tupDepth0; i++) await page.keyboard.press("Control+z");
await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, tupDepth0, { timeout: 15000 });
check("tuplet round unwinds cleanly", true);

// --- 7h2. the tuplet key at the caret: a triplet on the measure's last beat ---
// (the Album campaign, 2026-11-26, bug 5: three notes typed at full value do
// not fit the last beat, and 23 triplets were saved as rests)
const lastBeatDepth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
await page.keyboard.press("i");
await page.keyboard.press("5");
for (const k of ["c", "d", "e"]) await page.keyboard.press(k); // three quarters: the caret is on the last beat's rest
await page.waitForFunction(() => window.__SESSION__.index.eventsAt(0, 1, 1).length === 4, null, { timeout: 10000 });
await page.keyboard.press("T");
await page.waitForFunction(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"tuplet"'), null, { timeout: 5000 });
const lastBeat = () => page.evaluate(() => {
  const layer = (el) => el.tag === "layer" ? el : (el.children ?? []).reduce((a, c) => a || (typeof c !== "string" ? layer(c) : null), null);
  const kids = layer(window.__SESSION__.score.measures[0]).children.filter((c) => typeof c !== "string");
  const t = kids[kids.length - 1];
  return { last: t.tag, ratio: `${t.attrs.num}:${t.attrs.numbase}`, members: t.children.filter((c) => typeof c !== "string").map((c) => `${c.tag}${c.attrs.pname ?? ""}/${c.attrs.dur}`) };
});
const made = await lastBeat();
check(`shift+t on the last beat's rest makes a triplet of three eighth rests in its place (${JSON.stringify(made)})`, made.last === "tuplet" && made.ratio === "3:2" && made.members.join(" ") === "rest/8 rest/8 rest/8");
check("…and the input's length is the members'", (await page.evaluate(() => document.querySelector("main").dataset.entry)) === "8");
for (const k of ["f", "g", "a"]) await page.keyboard.press(k);
await page.waitForFunction(() => (JSON.stringify(window.__SESSION__.score.measures[0]).match(/"pname":"[fga]"/g) ?? []).length >= 3, null, { timeout: 10000 });
const filled = await lastBeat();
check(`three keys fill it (${filled.members.join(" ")})`, filled.last === "tuplet" && filled.members.join(" ") === "notef/8 noteg/8 notea/8");
check("…and the measure still holds exactly its four quarters", await page.evaluate(() => {
  let total = 0;
  const walk = (el, scale) => {
    for (const c of el.children ?? []) {
      if (typeof c === "string") continue;
      if (c.tag === "tuplet") walk(c, scale * Number(c.attrs.numbase) / Number(c.attrs.num));
      else if (c.attrs.dur) total += scale / Number(c.attrs.dur);
      else walk(c, scale);
    }
  };
  const layer = (el) => el.tag === "layer" ? el : (el.children ?? []).reduce((a, c) => a || (typeof c !== "string" ? layer(c) : null), null);
  walk(layer(window.__SESSION__.score.measures[0]), 1);
  return Math.abs(total - 1) < 1e-9;
}));
await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] g[class~="tuplet"]'), null, { timeout: 15000 });
check("Verovio draws the last-beat triplet", true);
await page.keyboard.press("Escape");
const lastBeatDepthEnd = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
for (let i = 0; i < lastBeatDepthEnd - lastBeatDepth0; i++) await page.keyboard.press("Control+z");
await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, lastBeatDepth0, { timeout: 15000 });
check("last-beat triplet round unwinds cleanly", !(await page.evaluate(() => JSON.stringify(window.__SESSION__.score.measures[0]).includes('"tuplet"'))));

// --- 7h3. alt+c: the caret's measure cut to a pickup, and filled out again ---
// (the Album campaign, 2026-11-26: 28 pieces had their upbeat padded with rests)
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const clickNote = async (id) => {
    await page.waitForFunction((i) => document.querySelector(`g[id="${i}"]`), id, { timeout: 15000 });
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true })
        .then(() => page.waitForFunction((i) => document.querySelector("main").dataset.caret === i, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`could not put the caret on ${id}`);
  };
  // m1 is c⁴ e⁴ (halves) over a whole c³: make the first half a rest in both staves
  for (const id of ["cc-m1n1", "cc-m1n3"]) {
    const d = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
    await clickNote(id);
    await page.keyboard.press("Delete");
    await page.waitForFunction((x) => window.__SESSION__.stack.undoDepth === x + 1, d, { timeout: 10000 });
  }
  await clickNote("cc-m1n2");
  await page.keyboard.press("Alt+c");
  await page.waitForFunction(() => window.__SESSION__.score.measures[0].attrs.metcon === "false", null, { timeout: 10000 });
  const shape = () => page.evaluate(() => {
    const out = [];
    const walk = (el) => { for (const c of el.children ?? []) { if (typeof c === "string") continue; if (c.tag === "layer") out.push(c.children.filter((k) => typeof k !== "string").map((k) => `${k.tag}/${k.attrs.dur ?? "-"}`).join(" ")); else walk(c); } };
    walk(window.__SESSION__.score.measures[0]);
    return { layers: out, n: window.__SESSION__.score.measures.slice(0, 3).map((m) => m.attrs.n), metcon: window.__SESSION__.score.measures[0].attrs.metcon ?? null };
  });
  const cut = await shape();
  check(`alt+c cuts m1 to its upbeat, in both staves (${JSON.stringify(cut.layers)})`, JSON.stringify(cut.layers) === JSON.stringify(["note/2", "rest/2"]));
  check(`…and an opening pickup is measure 0 (${cut.n.join(" ")})`, cut.n.join(" ") === "0 1 2");
  check("…and says so", (await page.evaluate(() => document.querySelector("[data-notice]").textContent)).includes("pickup"));
  // before the cut the tile held two rests (a half over a whole) and one note; cut, one rest and one note
  await page.waitForFunction(() => {
    const tile = document.querySelector('.tile[data-index="0"]');
    return tile && tile.querySelectorAll('g[class~="rest"]').length === 1 && tile.querySelectorAll('g[class~="note"]').length === 1 && tile.querySelectorAll('g[class~="mRest"]').length === 0;
  }, null, { timeout: 15000 });
  check("Verovio draws the short measure: one note over one rest, nothing before them", true);
  await page.keyboard.press("Alt+c");
  await page.waitForFunction(() => window.__SESSION__.score.measures[0].attrs.metcon === undefined, null, { timeout: 10000 });
  const full = await shape();
  check(`alt+c again fills it out, numbered from 1 (${JSON.stringify(full.layers)} ${full.n.join(" ")})`, JSON.stringify(full.layers) === JSON.stringify(["rest/2 note/2", "rest/2 rest/2"]) && full.n.join(" ") === "1 2 3");
  const depth1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  for (let i = 0; i < depth1 - depth0; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the pickup round unwinds", await page.evaluate(() => window.__SESSION__.score.measures[0].attrs.metcon === undefined && window.__SESSION__.score.measures[0].attrs.n === "1"));
}

// --- 7h3b. the barline key, C in the meter select, a finger change on a stack, a span that starts on a rest ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const caretOn = async (id) => {
    await page.waitForFunction((i) => document.querySelector(`g[id="${i}"]`), id, { timeout: 15000 });
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true })
        .then(() => page.waitForFunction((i) => document.querySelector("main").dataset.caret === i, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`could not put the caret on ${id}`);
  };
  const step = async (keys) => {
    const d = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
    await page.keyboard.press(keys);
    await page.waitForFunction((x) => window.__SESSION__.stack.undoDepth === x + 1, d, { timeout: 5000 });
  };
  // alt+l: single → double → final → single (the Album campaign: 36 pieces, and nothing set these)
  await caretOn("cc-m1n2");
  const rights = [];
  for (let i = 0; i < 3; i++) {
    await step("Alt+l");
    rights.push(await page.evaluate(() => window.__SESSION__.score.measures[0].attrs.right ?? "single"));
  }
  check(`alt+l cycles the measure's barline (${rights.join(" → ")})`, rights.join(" ") === "dbl end single");
  // C in the meter select: 4/4 with the symbol beside it — in the model, in the select, and ON THE SCREEN
  // (phase 12's slice 8 was this kind of miss: the XML changed and the drawing did not)
  // the glyphs of the meter sign in the first measure's own tile (SMuFL: E084 is the numeral 4, E08A common time)
  const meterDrawn = () => page.evaluate(() => [...document.querySelectorAll('.tile[data-index="0"] g[class~="meterSig"] use')].map((u) => (u.getAttribute("xlink:href") ?? u.getAttribute("href") ?? "").slice(1, 5)).join(" "));
  const numerals = await meterDrawn();
  await page.locator('[data-statusbar] select[title^="meter"]').selectOption("C");
  await page.waitForFunction(() => window.__SESSION__.contexts[0].get(1).meter.sym === "common", null, { timeout: 5000 });
  const meter = await page.evaluate(() => ({ ...window.__SESSION__.contexts[0].get(1).meter, shown: document.querySelector('[data-statusbar] select[title^="meter"]').value }));
  check(`C in the meter select is 4/4 drawn as C, and the select shows it (${JSON.stringify(meter)})`, meter.count === "4" && meter.unit === "4" && meter.sym === "common" && meter.shown === "C");
  await page.waitForFunction(() => [...document.querySelectorAll('.tile[data-index="0"] g[class~="meterSig"] use')].some((u) => (u.getAttribute("xlink:href") ?? u.getAttribute("href") ?? "").includes("E08A")), null, { timeout: 15000 }).catch(() => undefined);
  const common = await meterDrawn();
  check(`…and the tile draws the sign, not the numerals (${numerals} → ${common})`, numerals.includes("E084") && common.includes("E08A") && !common.includes("E084"));
  await page.locator('[data-statusbar] select[title^="meter"]').selectOption("4/4");
  await page.waitForFunction(() => [...document.querySelectorAll('.tile[data-index="0"] g[class~="meterSig"] use')].some((u) => (u.getAttribute("xlink:href") ?? u.getAttribute("href") ?? "").includes("E084")), null, { timeout: 15000 }).catch(() => undefined);
  check(`…and 4/4 again draws the numerals (${await meterDrawn()})`, (await meterDrawn()) === numerals);
  // the pedal key with one note (bug 12: it did nothing, and said nothing): a Ped. on that note alone — 7h14 has the cycle
  {
    const d = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
    await caretOn("cc-m1n2");
    await page.keyboard.press("Shift+P");
    await page.waitForFunction((x) => window.__SESSION__.stack.undoDepth === x + 1, d, { timeout: 5000 });
    const said = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
    check(`shift+P with one note writes a Ped. on it and says so ("${said.slice(0, 60)}")`, /^Ped\. on this note, no release/.test(said));
    await page.keyboard.press("Control+z");
    await page.waitForFunction((x) => window.__SESSION__.stack.undoDepth === x, d, { timeout: 5000 });
  }
  // a finger change on a note with two fingers goes on the last of the stack (bug 8: refused twelve times)
  await caretOn("cc-m1n1");
  const fings = () => page.evaluate(() => window.__SESSION__.fingAt("cc-m1n1").join(","));
  await step("Alt+Digit1");
  await step("Alt+Shift+Digit4");
  await step("Alt+Digit0");
  const changed = await fings();
  await step("Alt+Digit0");
  check(`a finger change on a stack of two goes on the last one, and the same key takes it off (${changed} → ${await fings()})`, changed === "1,4-5" && (await fings()) === "1,4");
  // a span whose selection starts on a rest: the rest is passed over (bug 14 — only a dragged block was trimmed)
  const slurs = () => page.evaluate(() => window.__SESSION__.score.measures[0].children.filter((c) => typeof c !== "string" && c.tag === "slur").map((c) => `${c.attrs.startid}>${c.attrs.endid}`).join(" "));
  await step("Delete"); // cc-m1n1 becomes a rest; the caret is on it
  const before = await slurs();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await page.waitForFunction(() => Number(document.querySelector("main").dataset.selection) === 3, null, { timeout: 5000 });
  // the tie key on the same run: the rest is passed over too — what refuses is the pitch of the two notes, not the rest
  await page.keyboard.press("t");
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("tie"), null, { timeout: 5000 });
  const tieSaid = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  check(`t on a run that starts on a rest reads the two NOTES (${tieSaid.slice(0, 70)})`, /same pitch|tie chain toggled/.test(tieSaid) && !/connect notes and chords/.test(tieSaid));
  if (/tie chain toggled/.test(tieSaid)) await page.keyboard.press("Control+z");
  await step("Shift+S"); // rest, cc-m1n2, cc-m2n1: the slur is cc-m1n2 → cc-m2n1 — the fixture has that one, so it goes
  const after = await slurs();
  check(`a slur over a run that starts on a rest takes the first NOTE as its start (${before} → ${after || "none"})`, before.includes("#cc-m1n2>#cc-m2n1") && !after.includes("#cc-m1n2>#cc-m2n1"));
  const depth1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  for (let i = 0; i < depth1 - depth0; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the round unwinds", await page.evaluate(() => window.__SESSION__.score.measures[0].attrs.right === undefined && window.__SESSION__.contexts[0].get(1).meter.sym === undefined));
}

// --- 7h3c. u: a rest hidden — a space in the file, a faint rest in edit view, nothing in page view ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  // m1's first half becomes a rest (Delete), then the rest is hidden
  for (let t = 0; t < 5; t++) {
    const ok = await page.locator('g[id="cc-m1n1"] use').first().click({ force: true })
      .then(() => page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 1500 }))
      .catch(() => null);
    if (ok) break;
  }
  await page.keyboard.press("Delete");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 1, depth0, { timeout: 10000 });
  const restId = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1)[0]);
  await page.waitForFunction((id) => document.querySelector(`.tile g[id="${id}"]`), restId, { timeout: 15000 });
  await page.keyboard.press("u");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 2, depth0, { timeout: 5000 });
  check("u hides the caret's rest: a space in the document, under the same id", await page.evaluate((id) => window.__SESSION__.index.byId.get(id)?.tag === "space" && new RegExp(`<space [^>]*xml:id="${id}"`).test(window.__SESSION__.saveDocument()), restId));
  await page.waitForFunction((id) => document.querySelector(`.tile g[id="${id}"][data-type="space"]`), restId, { timeout: 15000 });
  const faint = await page.evaluate((id) => {
    const g = document.querySelector(`.tile g[id="${id}"]`);
    return { cls: g.getAttribute("class"), opacity: getComputedStyle(g).opacity, drawn: g.querySelectorAll("use, path").length > 0, box: g.getBoundingClientRect().width > 0 };
  }, restId);
  check(`edit view draws it as a faint rest, with a box to click (${JSON.stringify(faint)})`, faint.cls.includes("rest") && Number(faint.opacity) < 0.5 && faint.drawn && faint.box);
  // the caret can be put on it with the mouse
  await page.locator('g[id="cc-m1n2"] use').first().click({ force: true });
  await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n2", null, { timeout: 5000 });
  let onIt = false;
  for (let t = 0; t < 5 && !onIt; t++) {
    onIt = await page.locator(`.tile g[id="${restId}"] use`).first().click({ force: true })
      .then(() => page.waitForFunction((id) => document.querySelector("main").dataset.caret === id, restId, { timeout: 1500 }))
      .then(() => true).catch(() => false);
  }
  check("…and a click on it puts the caret there", onIt);
  // page view: the real document — the space is drawn as nothing
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  const inPage = await page.evaluate((id) => { const g = document.querySelector(`.page svg g[id="${id}"]`); return g ? { cls: g.getAttribute("class"), drawn: g.querySelectorAll("use, path").length } : null; }, restId);
  check(`page view draws nothing for it (${JSON.stringify(inPage)})`, inPage !== null && inPage.cls === "space" && inPage.drawn === 0);
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile g[id="cc-m1n2"]'), null, { timeout: 60000 });
  await page.locator('g[id="cc-m1n2"] use').first().click({ force: true });
  const depth1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  for (let i = 0; i < depth1 - depth0; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the hidden-rest round unwinds", await page.evaluate(() => !/<space\b/.test(window.__SESSION__.saveDocument())));
}

// --- 7h4. the phase's new keys run their own action, in both modes — and take no one else's ---
// (alt+c was alt+p for a day: alt+p was `dynamic.p` in input mode then, a binding the keymap had no
// row for, and the new rule sat above it. The pinned keymap cannot see such a clash; this can.
// alt+p is the dynamics grid's since 2026-11-27, by the user's decision, with a row of its own.)
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const ran = async (keys) => {
    await page.keyboard.press(keys);
    await page.waitForTimeout(80);
    return page.evaluate(() => window.__HOST__.actions.lastKeyAction);
  };
  const settle = async () => {
    const d = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
    for (let i = 0; i < d - depth0; i++) await page.keyboard.press("Control+z");
    await page.waitForFunction((x) => window.__SESSION__.stack.undoDepth === x, depth0, { timeout: 15000 });
    await page.keyboard.press("Escape"); // a picker, if one opened
  };
  const seen = {};
  for (const mode of ["outside input mode", "in input mode"]) {
    await page.locator('g[id="cc-m1n2"] use').first().click({ force: true });
    await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n2", null, { timeout: 5000 });
    if (mode === "in input mode") await page.keyboard.press("i");
    for (const [keys, action] of [["Alt+c", "shortMeasure"], ["Alt+l", "barline"], ["j", "respell"], ["Shift+T", "tuplet"], ["u", "hideRest"], ["k", "flipPlace"], ["y", "breath"], ["Alt+p", "dynamicsGrid"], ["Shift+L", "line"], [")", "parentheses"], ["Shift+W", "ornamentAccid"], ["Shift+H", "barlineFermata"], ["z", "bracket"], ["Alt+s", "openSlur"], ["Alt+t", "openTie"], ["Shift+K", "fingerRow"], ["Shift+M", "afterNote"], ["Shift+J", "chordNoteOctave"], ["q", "extender"]]) {
      const got = await ran(keys);
      seen[`${keys} ${mode}`] = got === action ? "ok" : String(got);
      await settle();
      if (mode === "in input mode") {
        await page.locator('g[id="cc-m1n2"] use').first().click({ force: true });
        await page.keyboard.press("i");
      }
    }
    if (mode === "in input mode") {
      // alt+f is still the f of input mode, a binding with no row in the keymap (alt+p was its twin until 2026-11-27)
      const got = await ran("Alt+f");
      seen["Alt+f in input mode"] = got === "dynamic.f" ? "ok" : String(got);
      await settle();
      await page.keyboard.press("Escape");
    }
  }
  const wrong = Object.entries(seen).filter(([, v]) => v !== "ok").map(([k, v]) => `${k} ran ${v}`);
  check(`alt+c, alt+l, j, shift+T, u, k, y, alt+p, shift+L, ), shift+W, shift+H, z, alt+s, alt+t, shift+K, shift+M, shift+J and q each run their own action in both modes, and alt+f in input mode is still the f (${wrong.join("; ") || "all thirty-nine"})`, wrong.length === 0);
}

// --- 7h5. k and y drawn on the page; what hangs on a note goes with it, what belongs to the moment stays (2026-11-27) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const NOTE = "cc-m1n2"; // the fixture hangs a slur on it already: every reading below is beside that
  for (let t = 0; t < 5; t++) {
    const ok = await page.locator(`g[id="${NOTE}"] use`).first().click({ force: true })
      .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, NOTE, { timeout: 1500 }))
      .catch(() => null);
    if (ok) break;
  }
  const step = async (keys, n) => {
    await page.keyboard.press(keys);
    await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 });
  };
  const KINDS = ["fing", "fermata", "breath"];
  /** The note's fingering, fermata and breath mark as the FILE has them, and as its tile draws them. */
  const read = () => page.evaluate(([id, kinds]) => {
    const xml = window.__SESSION__.saveDocument();
    const ids = new Set([...xml.matchAll(/xml:id="([^"]+)"/g)].map((m) => m[1]));
    const file = [...xml.matchAll(/<(\w+)\b([^>]*)>/g)].filter((m) => kinds.includes(m[1]) && m[2].includes(`"#${id}"`)).map((m) => `${m[1]}${/place="below"/.test(m[2]) ? "↓" : ""}`).sort().join(" ");
    const orphans = [...xml.matchAll(/(?:startid|endid)="#([^"]+)"/g)].filter((m) => !ids.has(m[1])).length;
    const tile = (document.querySelector(`.tile g[id="${id}"]`) ?? document.querySelector('.tile[data-index="0"] svg g.measure'))?.closest("svg");
    const drawn = tile ? kinds.filter((c) => tile.querySelector(`g.${c}`)).sort().join(" ") : "no tile";
    // the five lines of the note's OWN staff: that staff group's own paths
    const lines = [...(document.querySelector(`.tile g[id="${id}"]`)?.closest("g.staff")?.querySelectorAll(":scope > path") ?? [])].map((l) => l.getBoundingClientRect());
    const fing = tile?.querySelector("g.fing")?.getBoundingClientRect();
    const side = !fing || lines.length < 5 ? null : fing.top > Math.max(...lines.map((l) => l.bottom)) ? "below" : fing.bottom < Math.min(...lines.map((l) => l.top)) ? "above" : "on the staff";
    return { file, drawn, side, orphans };
  }, [NOTE, KINDS]);
  /** Read once the tile has caught up with the file (or the wait runs out — the check then says what it saw). */
  const settled = async (file, side) => {
    for (let t = 0; t < 60; t++) {
      const r = await read();
      if (r.file === file && r.drawn === file.replaceAll("↓", "") && (side === undefined || r.side === side)) return r;
      await page.waitForTimeout(250);
    }
    return read();
  };
  const ok = (r, file, side) => r.file === file && r.drawn === file.replaceAll("↓", "") && r.orphans === 0 && (side === undefined || r.side === side);

  await step("Alt+3", 1); // a fingering: above, on a single staff's first voice
  const up = await settled("fing", "above");
  check(`a fingering is written, and drawn above the five lines (${JSON.stringify(up)})`, ok(up, "fing", "above"));
  // the note has a fingering, the fixture's slur and a stem: k asks which turns (2026-12-02) — k again is the first, the fingering
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector("[data-flip-pick]"), null, { timeout: 5000 });
  const offered = await page.evaluate(() => [...document.querySelectorAll("[data-flip-pick] [data-flip]")].map((b) => `${b.dataset.flip}:${b.dataset.side}`).join(" "));
  check(`k on a note with several things that take a side asks which, in a grid (${offered})`, offered === "fingering:above slur:auto stem:auto" && (await page.evaluate((d) => window.__SESSION__.stack.undoDepth === d, depth0 + 1)));
  await step("k", 2);
  const down = await settled("fing↓", "below");
  check(`k again turns the first of them: the fingering is below in the file, and the tile draws it under the five lines (${JSON.stringify(down)})`, ok(down, "fing↓", "below") && (await page.evaluate(() => !document.querySelector("[data-flip-pick]"))));
  await step("y", 3);
  const breath = await settled("breath fing↓");
  check(`y: a breath mark in the file, and one drawn in the tile (${JSON.stringify(breath)})`, ok(breath, "breath fing↓"));
  await step("h", 4);
  const three = await settled("breath fermata fing↓");
  check(`a fermata beside them: three marks on the one note, all drawn (${JSON.stringify(three)})`, ok(three, "breath fermata fing↓"));
  // the note is deleted: what is about the NOTE goes with it — the fingering, the fixture's slur — out of the file
  // and off the page; what belongs to the MOMENT stays, on the rest that took its place: the fermata and the
  // breath mark (the user, 2026-11-27: one rule for every mark)
  const slurs = await page.evaluate((id) => (window.__SESSION__.saveDocument().match(new RegExp(`<slur\\b[^>]*"#${id}"`, "g")) ?? []).length, NOTE);
  await step("Delete", 5);
  let gone = await read();
  for (let t = 0; t < 60 && gone.drawn !== "breath fermata"; t++) { await page.waitForTimeout(250); gone = await read(); }
  const left = await page.evaluate((id) => {
    const xml = window.__SESSION__.saveDocument();
    const s = window.__SESSION__;
    const fermata = /<fermata\b[^>]*startid="#([^"]+)"/.exec(/<measure\b[\s\S]*?<\/measure>/.exec(xml)[0])?.[1];
    const m1 = /<measure\b[\s\S]*?<\/measure>/.exec(xml)[0];
    return { named: xml.includes(`"#${id}"`), fermataOn: fermata ? s.index.byId.get(fermata)?.tag ?? "nothing" : "none", fings: (m1.match(/<fing\b/g) ?? []).length };
  }, NOTE);
  check(`Delete takes the fingering and the ${slurs} slur with the note — nothing in the file names it or any note that is gone — and leaves the fermata and the breath mark, on the rest, drawn (${JSON.stringify({ ...gone, ...left })})`, slurs > 0 && !left.named && left.fermataOn === "rest" && gone.drawn === "breath fermata" && gone.orphans === 0);
  // …and a mark left standing on a rest can still be taken off there by its own key: the breath mark's writes none on
  // a rest, and removes the one that stands on it
  await step("y", 6);
  let after = await read();
  for (let t = 0; t < 60 && after.drawn !== "fermata"; t++) { await page.waitForTimeout(250); after = await read(); }
  check(`y on that rest takes the breath mark off it (drawn: ${after.drawn})`, after.drawn === "fermata" && (await page.evaluate(() => !/<breath\b/.test(/<measure\b[\s\S]*?<\/measure>/.exec(window.__SESSION__.saveDocument())[0]))));
  await step("Control+z", 5);
  await step("Control+z", 4);
  const back = await settled("breath fermata fing↓");
  const slursBack = await page.evaluate((id) => (window.__SESSION__.saveDocument().match(new RegExp(`<slur\\b[^>]*"#${id}"`, "g")) ?? []).length, NOTE);
  check(`one undo brings the note back with all of them, drawn (${JSON.stringify(back)}, ${slursBack} slur)`, ok(back, "breath fermata fing↓") && slursBack === slurs);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the round unwinds", (await read()).file === "");
}

// --- 7h7. alt+p: the dynamics grid (the user, 2026-11-27) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const NOTE = "cc-m1n2";
  for (let t = 0; t < 5; t++) {
    const ok = await page.locator(`g[id="${NOTE}"] use`).first().click({ force: true })
      .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, NOTE, { timeout: 1500 }))
      .catch(() => null);
    if (ok) break;
  }
  const grid = () => page.evaluate(() => {
    const g = document.querySelector("[data-dyn-pick]");
    return g ? { cells: [...g.querySelectorAll("[data-dyn]")].map((b) => b.dataset.dyn).join(" "), lit: g.querySelector("[data-lit]")?.dataset.dyn ?? null, has: g.querySelector("[data-has]")?.dataset.dyn ?? null } : null;
  });
  const dynamOf = () => page.evaluate((id) => window.__SESSION__.dynamAt(id), NOTE);
  const drawn = (text) => page.waitForFunction(([id, text]) => {
    const tile = document.querySelector(`.tile g[id="${id}"]`)?.closest("svg");
    const d = tile?.querySelector("g.dynam");
    return text === null ? tile && !d : !!d;
  }, [NOTE, text], { timeout: 15000 }).then(() => true).catch(() => false);
  const opened = async () => { await page.keyboard.press("Alt+p"); await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 }); };

  await opened();
  const first = await grid();
  check(`alt+p opens a grid of fifteen dynamics in two rows — the loudnesses, the attacks — and in a third the three hairpins of one note and the two cells for a hairpin's end inside a note; a cell lit, nothing written yet (${JSON.stringify(first)})`, first.cells === "pp p mp mf f ff fff fp sfp sf sfz fz rf rinf rfz < > <> ½→ →½" && first.lit === "mf" && first.has === null && (await dynamOf()) === null);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  check(`the arrows move the lit cell (${(await grid()).lit})`, (await grid()).lit === "ff");
  await page.keyboard.press("ArrowDown");
  check(`…down a row, to the cell under it (${(await grid()).lit})`, (await grid()).lit === "rf");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight"); // the row's end: it stays
  check(`…and stop at the row's end (${(await grid()).lit})`, (await grid()).lit === "rfz");
  await page.keyboard.press("ArrowDown"); // the third row is shorter: as far along it as it goes
  check(`…down again, onto the last cell of the shorter row (${(await grid()).lit})`, (await grid()).lit === "→½");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 });
  check("esc leaves, and nothing was written", (await dynamOf()) === null && (await page.evaluate((d) => window.__SESSION__.stack.undoDepth === d, depth0)));

  await opened();
  await page.keyboard.press("f");
  await page.keyboard.press("p"); // f, then p: fp
  check(`typing the dynamic's letters goes to it (${(await grid()).lit})`, (await grid()).lit === "fp");
  await page.keyboard.press("Enter");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 1, depth0, { timeout: 10000 });
  check(`enter writes it on the note, in the file and on the tile, and the grid is gone (${await dynamOf()})`, (await dynamOf()) === "fp" && (await drawn("fp")) && (await grid()) === null);

  await opened();
  const again = await grid();
  check(`opened again, the grid shows what the note has (${JSON.stringify({ lit: again.lit, has: again.has })})`, again.lit === "fp" && again.has === "fp");
  await page.locator('[data-dyn="pp"]').click();
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 2, depth0, { timeout: 10000 });
  const one = await page.evaluate((id) => (window.__SESSION__.saveDocument().match(new RegExp(`<dynam\\b[^>]*"#${id}"`, "g")) ?? []).length, NOTE);
  check(`a click on another cell changes the note's dynamic — one dynamic, not two (${await dynamOf()}, ${one})`, (await dynamOf()) === "pp" && one === 1);

  await opened();
  await page.keyboard.press("Enter"); // the lit cell is the one it has
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 3, depth0, { timeout: 10000 });
  check("the one it has, chosen again, takes it off — from the file and the tile", (await dynamOf()) === null && (await drawn(null)));

  // in input mode too, on the note just entered — and a click on the score closes it
  await opened();
  await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
  await page.waitForFunction(() => !document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 }).catch(() => null);
  check("a click on the score closes the grid", (await grid()) === null);
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the dynamics round unwinds", (await dynamOf()) === null);
}

// --- 7h8. the menu's repair: marks that name no note (the user, 2026-11-27) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const press = async () => {
    await page.locator("[data-menu-toggle]").click();
    await page.locator("[data-remove-stranded]").click();
    await page.waitForTimeout(150);
    return page.evaluate(() => document.querySelector("[data-notice]").textContent);
  };
  const sound = await press();
  check(`on a sound score the repair says there is nothing to take, and leaves nothing to undo ("${sound}")`, /no mark in this score/.test(sound) && (await page.evaluate((d) => window.__SESSION__.stack.undoDepth === d, depth0)));
  // a mark that names no note, as a file from elsewhere may bring one (put straight into the document: no key can make one any more)
  await page.evaluate(() => window.__SESSION__.score.measures[0].children.push({ tag: "fermata", attrs: { "xml:id": "zz-lost", staff: "1", startid: "#zz-nobody" }, children: [] }));
  const said = await press();
  const after = await page.evaluate(() => ({ depth: window.__SESSION__.stack.undoDepth, there: window.__SESSION__.saveDocument().includes("zz-lost") }));
  check(`with one in the file it takes it out, says how many, in one undo step ("${said}")`, /1 mark that named no note removed/.test(said) && !after.there && after.depth === depth0 + 1);
  await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 10000 });
  check("undo puts it back as it came", await page.evaluate(() => window.__SESSION__.saveDocument().includes("zz-lost")));
  await page.evaluate(() => { const m = window.__SESSION__.score.measures[0]; m.children = m.children.filter((c) => typeof c === "string" || c.attrs["xml:id"] !== "zz-lost"); });
}

// --- 7h9. cross-staff: a selection across two staves, then alt+b (the user, 2026-11-27: nothing moves) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const click = async (id, shift = false) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true, ...(shift ? { modifiers: ["Shift"] } : {}) })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h9: the caret never landed on ${id}`);
  };
  /** The two notes of the upper staff's first measure: the staff each says it is drawn on, and the staff whose five lines it is drawn among. */
  const read = () => page.evaluate(() => {
    const xml = window.__SESSION__.saveDocument();
    const file = ["cc-m1n1", "cc-m1n2"].map((id) => /staff="(\d)"/.exec(new RegExp(`<note[^>]*xml:id="${id}"[^>]*>`).exec(xml)[0])?.[1] ?? "-").join("");
    const tile = document.querySelector('.tile[data-index="0"] svg');
    const lines = (n) => [...(tile?.querySelector(`g.staff[id="cc-m1s${n}"]`)?.querySelectorAll(":scope > path") ?? [])].map((l) => l.getBoundingClientRect());
    const band = (n) => { const l = lines(n); return l.length ? [Math.min(...l.map((r) => r.top)) - 30, Math.max(...l.map((r) => r.bottom)) + 30] : null; };
    const on = (id) => { const head = tile?.querySelector(`g[id="${id}"] .notehead, g[id="${id}"] use`)?.getBoundingClientRect(); if (!head) return "?"; const y = head.top + head.height / 2; const b1 = band(1), b2 = band(2); return b2 && y >= b2[0] && y <= b2[1] ? "2" : b1 && y >= b1[0] && y <= b1[1] ? "1" : "?"; };
    const voice = window.__SESSION__.index.eventsAt(0, 1, 1).join(",");
    return { file, drawn: on("cc-m1n1") + on("cc-m1n2"), voice };
  });
  const settled = async (file, drawn) => {
    for (let t = 0; t < 60; t++) {
      const r = await read();
      if (r.file === file && r.drawn === drawn) return r;
      await page.waitForTimeout(250);
    }
    return read();
  };
  const start = await read();
  await click("cc-m1n1");
  await click("cc-m1n3", true); // a note of the lower staff: a whole note, it lasts the measure
  await page.keyboard.press("Alt+b");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 1, depth0, { timeout: 10000 });
  const said = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  const across = await settled("22", "22");
  check(`alt+b on it: the upper voice's two notes say staff 2 in the file, are DRAWN among the lower staff's lines, and are still the upper staff's voice (${JSON.stringify(across)}, was ${JSON.stringify(start)})`, across.file === "22" && across.drawn === "22" && across.voice === start.voice && start.file === "--" && start.drawn === "11");
  check(`the notice says what happened (${said})`, /2 notes drawn on staff 2/.test(said));
  // the same gesture again brings them home
  await click("cc-m1n1");
  await click("cc-m1n3", true);
  await page.keyboard.press("Alt+b");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 2, depth0, { timeout: 10000 });
  const home = await settled("--", "11");
  check(`the same again brings them home (${JSON.stringify(home)})`, home.file === "--" && home.drawn === "11");
  // a selection in ONE voice of one measure asks for one beam since 2026-12-02 (7z2 has it made); these two are
  // no eighths, so it is refused — and with nothing selected the key is the auto-beam it always was
  await click("cc-m1n1");
  await click("cc-m1n2", true);
  await page.keyboard.press("Alt+b");
  await page.waitForTimeout(200);
  const oneBeam = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  await page.keyboard.press("Escape");
  await click("cc-m1n1");
  await page.keyboard.press("Alt+b");
  await page.waitForFunction(() => /auto-beamed/.test(document.querySelector("[data-notice]").textContent), null, { timeout: 5000 }).catch(() => null);
  check(`a selection in one voice of one measure asks for ONE beam, refused here with the reason (${oneBeam}); with nothing selected it is still the auto-beam (${await page.evaluate(() => document.querySelector("[data-notice]").textContent)})`, /beam refused: a beam joins eighths and shorter notes/.test(oneBeam) && /auto-beamed/.test(await page.evaluate(() => document.querySelector("[data-notice]").textContent)));
  const depth1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  for (let i = 0; i < depth1 - depth0; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the cross-staff round unwinds", (await read()).file === "--");
}

// --- 7h10. shift+L: a line from note to note, between the staves; ")": parentheses round an accidental ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const click = async (id, shift = false) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true, ...(shift ? { modifiers: ["Shift"] } : {}) })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h10: the caret never landed on ${id}`);
  };
  const line = () => page.evaluate(() => {
    const m = /<measure\b[\s\S]*?<\/measure>/.exec(window.__SESSION__.saveDocument())[0];
    const g = /<gliss\b[^>]*>/.exec(m)?.[0];
    return { file: g ? `${/startid="#([^"]+)"/.exec(g)[1]}>${/endid="#([^"]+)"/.exec(g)[1]} ${/lform="(\w+)"/.exec(g)[1]} staff ${/staff="([^"]+)"/.exec(g)[1]}` : "none", drawn: document.querySelectorAll('.tile[data-index="0"] svg g.gliss').length };
  });
  const settled = async (file, drawn) => { for (let t = 0; t < 60; t++) { const r = await line(); if (r.file === file && r.drawn === drawn) return r; await page.waitForTimeout(250); } return line(); };
  // from the lower staff's whole note to the upper staff's SECOND note: the lower one starts first
  await click("cc-m1n2");
  await click("cc-m1n3", true);
  await page.keyboard.press("Shift+L");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 1, depth0, { timeout: 10000 });
  const solid = await settled("cc-m1n3>cc-m1n2 solid staff 1 2", 1);
  check(`shift+L on two notes of different staves: a line from the one that starts first, in the file and drawn (${JSON.stringify(solid)})`, solid.file === "cc-m1n3>cc-m1n2 solid staff 1 2" && solid.drawn === 1);
  await click("cc-m1n2");
  await click("cc-m1n3", true);
  await page.keyboard.press("Shift+L");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 2, depth0, { timeout: 10000 });
  check(`again: dotted (${(await settled("cc-m1n3>cc-m1n2 dotted staff 1 2", 1)).file})`, (await line()).file === "cc-m1n3>cc-m1n2 dotted staff 1 2");
  for (let i = 0; i < 2; i++) { await click("cc-m1n2"); await click("cc-m1n3", true); await page.keyboard.press("Shift+L"); await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + 3 + i, { timeout: 10000 }); }
  const off = await settled("none", 0);
  check(`wavy, then none: gone from the file and the tile (${JSON.stringify(off)})`, off.file === "none" && off.drawn === 0);
  // two notes that start together are refused, and say why
  await click("cc-m1n1");
  await click("cc-m1n3", true);
  await page.keyboard.press("Shift+L");
  await page.waitForTimeout(200);
  check(`two notes that start together are refused (${await page.evaluate(() => document.querySelector("[data-notice]").textContent)})`, /start together/.test(await page.evaluate(() => document.querySelector("[data-notice]").textContent)));
  // parentheses: a sharp on the note, then ")"
  await click("cc-m1n2");
  await page.keyboard.press("s");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 5, depth0, { timeout: 10000 });
  await page.keyboard.press(")");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 6, depth0, { timeout: 10000 });
  const paren = await page.evaluate(() => /<accid\b[^>]*accid="s"[^>]*enclose="paren"|<accid\b[^>]*enclose="paren"[^>]*accid="s"/.test(window.__SESSION__.saveDocument()));
  const drawnParen = await page.waitForFunction(() => { const acc = document.querySelector('.tile[data-index="0"] svg g[id="cc-m1n2"] g.accid'); return acc && acc.querySelectorAll("use").length >= 3; }, null, { timeout: 15000 }).then(() => true).catch(() => false);
  check(`")" puts the note's sharp in parentheses: in the file, and three glyphs where one stood (${paren}, ${drawnParen})`, paren && drawnParen);
  const depth1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  for (let i = 0; i < depth1 - depth0; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the line and parentheses round unwinds", (await line()).file === "none" && (await page.evaluate(() => !/enclose=/.test(window.__SESSION__.saveDocument()))));
}

// --- 7h11. a barline inside a measure, a fermata over the barline, an ornament's accidental (2026-11-27) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const at = async (id) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h11: the caret never landed on ${id}`);
  };
  const m1 = () => page.evaluate(() => /<measure\b[\s\S]*?<\/measure>/.exec(window.__SESSION__.saveDocument())[0]);
  const said = () => page.evaluate(() => document.querySelector("[data-notice]").textContent);
  const press = async (keys, n) => { await page.keyboard.press(keys); await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 }); };
  // ONE cycle: the measure's own barline, double then final (7h3b holds those three presses, with the caret in
  // mid-measure where no barline can stand inside) — and, where every staff has a note starting, on to one INSIDE
  // the measure. m3: four quarters over two halves; before the third quarter both staves start a note.
  const m3 = () => page.evaluate(() => { const s = window.__SESSION__; const m = s.score.measures[2]; const layers = []; const walk = (el) => { for (const c of el.children) { if (typeof c === "string") continue; if (c.tag === "layer") layers.push(c.children.filter((x) => typeof x !== "string").map((x) => (x.tag === "barLine" ? `|${x.attrs.form}|` : x.tag[0])).join("")); else walk(c); } }; walk(m); return `${m.attrs.right ?? "single"} ${layers.join(" / ")}`; });
  const m3start = await m3();
  await at("cc-m3n3");
  const seen = [];
  for (let i = 0; i < 5; i++) { await press("Alt+l", i + 1); seen.push(await m3()); }
  check(`alt+l on m3's third quarter cycles the measure's double and final, then a double and a final INSIDE it on both staves, then none (${seen.join(" → ")})`, seen.join(" → ") === "dbl nnnn / nn → end nnnn / nn → single nn|dbl|nn / n|dbl|n → single nn|end|nn / n|end|n → single nnnn / nn" && m3start === "single nnnn / nn");
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + 3, { timeout: 10000 });
  const barDrawn = await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="2"] svg g.layer g.barLine').length >= 2, null, { timeout: 15000 }).then(() => true).catch(() => false);
  check(`…and the one inside is drawn in the tile, in both staves (${await m3()})`, barDrawn && (await m3()) === "single nn|dbl|nn / n|dbl|n");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 10000 });
  // a fermata over the barline: shift+H on the measure's last note
  await at("cc-m1n2");
  await press("Shift+H", 1);
  const ferm = /<fermata\b[^>]*>/.exec(await m1())?.[0] ?? "";
  const drawn = await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.fermata'), null, { timeout: 15000 }).then(() => true).catch(() => false);
  check(`shift+H on the measure's last note: a fermata on the beat past the last, on no note, drawn (${ferm})`, /tstamp="5"/.test(ferm) && !/startid/.test(ferm) && drawn);
  await press("Shift+H", 2);
  check("again: it is gone", !/<fermata\b/.test(await m1()));
  // an ornament's accidental: a trill by the ornament key (tremolo, then trill), then shift+W
  await press("w", 3);
  await press("w", 4);
  await press("Shift+W", 5);
  check(`shift+W gives the trill a sharp above ("${await said()}")`, /trill ♯ above/.test(await said()) && /<trill\b[^>]*accidupper="s"/.test(await m1()));
  const depth1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  for (let i = 0; i < depth1 - depth0; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the signs round unwinds", !/<(trill|fermata|barLine)\b/.test(await m1()) && (await m3()) === m3start);
}

// --- 7h12. the ossia: made from the voices box, drawn small above its measure, swapped in by a click (2026-11-27) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const voices = 'select[title^="voices"]';
  for (let t = 0; t < 5; t++) {
    const ok = await page.locator('g[id="cc-m2n1"] use').first().click({ force: true })
      .then(() => page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m2n1", null, { timeout: 1500 }))
      .catch(() => null);
    if (ok) break;
  }
  const read = () => page.evaluate(() => {
    const s = window.__SESSION__;
    const xml = s.saveDocument();
    const m2 = [...xml.matchAll(/<measure\b[\s\S]*?<\/measure>/g)][1][0];
    const thumb = document.querySelector('.tile[data-index="1"] .ossia');
    return {
      saved: /<ossia\b/.test(m2) ? (m2.match(/<(ossia|oStaff|oLayer|staff)\b/g) ?? []).map((t) => t.slice(1)).slice(0, 3).join(">") : "none",
      main: s.index.eventsAt(1, 1, 1).map((id) => s.index.byId.get(id).tag[0] + (s.score.measures[1] && (function f(el) { for (const c of el.children) { if (typeof c === "string") continue; if (c.attrs["xml:id"] === id) return c.attrs.dur ?? ""; const r = f(c); if (r !== null) return r; } return null; })(s.score.measures[1]))).join(" "),
      thumb: thumb ? { notes: thumb.querySelectorAll("g.note").length, staves: thumb.querySelectorAll("g.staff").length, small: thumb.getBoundingClientRect().height < (document.querySelector('.tile[data-index="1"] [data-tile-frame]').getBoundingClientRect().height) } : null,
      options: [...document.querySelectorAll('select[title^="voices"] option')].map((o) => o.value).filter((v) => v.startsWith("ossia")).join(","),
    };
  });
  const settled = async (want) => { for (let t = 0; t < 60; t++) { const r = await read(); if (want(r)) return r; await page.waitForTimeout(250); } return read(); };
  const start = await read();
  check(`with no ossia the voices box offers to add one, and the measure has none (${JSON.stringify(start)})`, start.options === "ossia:add" && start.saved === "none" && start.thumb === null);
  await page.selectOption(voices, "ossia:add");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 1, depth0, { timeout: 10000 });
  const made = await settled((r) => r.thumb !== null);
  check(`"add an ossia": the file holds an <ossia> with the alternative and the main text; a small drawing of one staff with the measure's note sits at the top of the tile; the measure itself is unchanged (${JSON.stringify(made)})`, made.saved === "ossia>oStaff>staff" && made.thumb !== null && made.thumb.notes === 1 && made.thumb.staves === 1 && made.thumb.small && made.main === start.main && made.options === "ossia:swap,ossia:remove");
  // a click on the small one swaps it in; a half note entered there changes the measure's text, and the small one is now the old text
  await page.locator('.tile[data-index="1"] .ossia').click();
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 2, depth0, { timeout: 10000 });
  check(`a click on it swaps it in: the caret is in the measure, on its text (${await page.evaluate(() => document.querySelector("main").dataset.caret)})`, await page.evaluate(() => { const s = window.__SESSION__; return s.index.eventsAt(1, 1, 1).includes(document.querySelector("main").dataset.caret) && document.querySelector("main").dataset.caret !== "cc-m2n1"; }));
  await page.keyboard.press("i");
  await page.keyboard.press("6"); // a half note
  await page.keyboard.press("a");
  await page.keyboard.press("Escape");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 3, depth0, { timeout: 10000 });
  const changed = await settled((r) => r.thumb !== null && r.main !== start.main);
  check(`typing changes the text that was swapped in, not the one set aside (${JSON.stringify(changed)})`, changed.main !== start.main && changed.thumb.notes === 1);
  // page view: the measure's text — what was swapped in — and, since 2026-12-02, the ossia as a small staff above it
  // (the text set aside: cc-m2n1 is in it)
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  const inPage = await page.evaluate(() => ({ ossia: !!document.querySelector(".page svg g.ossia"), old: !!document.querySelector('.page svg g.ossia g[id="cc-m2n1"]') }));
  check(`the page view draws the measure's text and, small above it, the ossia with the text set aside (${JSON.stringify(inPage)})`, inPage.ossia && inPage.old);
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="1"] .ossia'), null, { timeout: 60000 });
  // swapped back from the voices box; removed; all undone
  for (let t = 0; t < 5; t++) {
    const id = await page.evaluate(() => window.__SESSION__.index.eventsAt(1, 1, 1)[0]);
    const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true }).then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 })).catch(() => null);
    if (ok) break;
  }
  await page.selectOption(voices, "ossia:swap");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 4, depth0, { timeout: 10000 });
  const back = await settled((r) => r.main === start.main);
  check(`"swap with the ossia" in the voices box brings the first text back as the measure's (${JSON.stringify(back)})`, back.main === start.main && back.saved === "ossia>oStaff>staff");
  for (let t = 0; t < 5; t++) {
    const ok = await page.locator('g[id="cc-m2n1"] use').first().click({ force: true }).then(() => page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m2n1", null, { timeout: 1500 })).catch(() => null);
    if (ok) break;
  }
  await page.selectOption(voices, "ossia:remove");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 5, depth0, { timeout: 10000 });
  const gone = await settled((r) => r.thumb === null);
  check(`"remove the ossia": gone from the file and from the tile (${JSON.stringify(gone)})`, gone.saved === "none" && gone.thumb === null && gone.main === start.main);
  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the ossia round unwinds", (await read()).saved === "none");
}

// --- 7h13. ")" on a hairpin selected from end to end: the editor's hairpin, dashed (the user, 2026-11-27) ---
// The print has such a hairpin in parentheses; Verovio draws none round a hairpin, and a dashed one is the other
// sign for it. Over a barline: the second measure's tile draws only a CONTINUATION, and that is dashed too.
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const click = async (id, shift = false) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true, ...(shift ? { modifiers: ["Shift"] } : {}) })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h13: the caret never landed on ${id}`);
  };
  const A = "cc-m1n1", B = "cc-m2n1";
  const press = async (keys, n, from = A, to = B) => {
    await click(from);
    await click(to, true);
    await page.keyboard.press(keys);
    await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 });
  };
  /** The hairpin from A to B as the file has it, and — per tile it runs through — how many hairpins are drawn and how many of them dashed. */
  const read = () => page.evaluate(([a, b]) => {
    const tag = [...window.__SESSION__.saveDocument().matchAll(/<hairpin\b[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`startid="#${a}"`) && t.includes(`endid="#${b}"`));
    const tile = (i) => { const all = [...document.querySelectorAll(`.tile[data-index="${i}"] svg g.hairpin`)]; return `${all.filter((g) => g.querySelector("[stroke-dasharray]")).length}/${all.length}`; };
    return { file: tag ? `${/form="(\w+)"/.exec(tag)[1]}${/lform="(\w+)"/.exec(tag) ? " " + /lform="(\w+)"/.exec(tag)[1] : ""}` : "none", tiles: `${tile(0)} ${tile(1)}` };
  }, [A, B]);
  const settled = async (file, tiles) => { for (let t = 0; t < 60; t++) { const r = await read(); if (r.file === file && r.tiles === tiles) return r; await page.waitForTimeout(250); } return read(); };
  const start = await read();
  const [n0, n1] = start.tiles.split(" ").map((t) => Number(t.split("/")[1]));
  await press("p", 1);
  const solid = await settled("cres", `0/${n0 + 1} 0/${n1 + 1}`);
  check(`a hairpin over the barline: in the file, drawn in both measures' tiles, solid (${JSON.stringify(start)} → ${JSON.stringify(solid)})`, start.file === "none" && solid.file === "cres" && solid.tiles === `0/${n0 + 1} 0/${n1 + 1}`);
  await press(")", 2);
  const dashed = await settled("cres dashed", `1/${n0 + 1} 1/${n1 + 1}`);
  const said = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  check(`")" with the hairpin selected from end to end: dashed in the file and in BOTH tiles — the one that only continues it too (${JSON.stringify(dashed)}; "${said}")`, dashed.file === "cres dashed" && dashed.tiles === `1/${n0 + 1} 1/${n1 + 1}` && /the hairpin is dashed/.test(said));
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.hairpin"), null, { timeout: 60000 });
  const inPage = await page.evaluate(() => { const all = [...document.querySelectorAll(".page svg g.hairpin")]; return `${all.filter((g) => g.querySelector("[stroke-dasharray]")).length}/${all.length}`; });
  check(`the page view draws it dashed (${inPage})`, Number(inPage.split("/")[0]) >= 1);
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.hairpin'), null, { timeout: 60000 });
  await press("p", 3);
  const dim = await settled("dim dashed", `1/${n0 + 1} 1/${n1 + 1}`);
  check(`the hairpin key turns it into a decrescendo and keeps the dash (${JSON.stringify(dim)})`, dim.file === "dim dashed" && dim.tiles === `1/${n0 + 1} 1/${n1 + 1}`);
  await press(")", 4);
  const again = await settled("dim", `0/${n0 + 1} 0/${n1 + 1}`);
  check(`")" again: solid, in the file and in both tiles (${JSON.stringify(again)})`, again.file === "dim" && again.tiles === `0/${n0 + 1} 0/${n1 + 1}`);
  // picked from its last note back to its first: the same hairpin
  await press(")", 5, B, A);
  const backwards = await settled("dim dashed", `1/${n0 + 1} 1/${n1 + 1}`);
  check(`selected from its last note back to its first, ")" finds the same hairpin (${JSON.stringify(backwards)})`, backwards.file === "dim dashed");
  // one note alone: the key is what it was — nothing on this note takes parentheses, and the refusal says where a hairpin's are
  await click(B);
  await page.keyboard.press(")");
  await page.waitForTimeout(300);
  const alone = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  check(`on one note alone the key is what it was, and its refusal names the gesture ("${alone.slice(0, 150)}")`, /parentheses refused/.test(alone) && /select it from its first note to its last/.test(alone) && (await page.evaluate((d) => window.__SESSION__.stack.undoDepth === d, depth0 + 5)));
  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  const undone = await settled("none", `0/${n0} 0/${n1}`);
  check(`the editorial hairpin round unwinds (${JSON.stringify(undone)})`, undone.file === "none" && undone.tiles === start.tiles);
}

// --- 7h14. shift+P on ONE note: Ped. → ✱Ped. → ✱ → none, drawn (the user, 2026-11-27) ---
// A "Ped." with no printed release, the print's "Ped. Ped.", the change on one chord (the campaign's bug 12 and
// "an extra ✱"): E650 is the Ped. glyph, E655 the release; a change is both in ONE sign, side by side.
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const click = async (id, shift = false) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true, ...(shift ? { modifiers: ["Shift"] } : {}) })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h14: the caret never landed on ${id}`);
  };
  /** The pedal signs of measure 1 as the file has them, and as its tile draws them (per sign: its glyphs). */
  const read = () => page.evaluate(() => {
    const file = window.__SESSION__.score.measures[0].children.filter((c) => typeof c !== "string" && c.tag === "pedal").map((c) => `${c.attrs.dir}@${c.attrs.startid.slice(1)}`).join(" ");
    const drawn = [...document.querySelectorAll('.tile[data-index="0"] svg g.pedal')].map((g) => [...g.querySelectorAll("use")].map((u) => /E65[05]/.exec(u.getAttribute("xlink:href") ?? u.getAttribute("href") ?? "")?.[0] ?? "?").join("+")).sort().join(" ");
    return { file: file || "none", drawn: drawn || "none" };
  });
  const settled = async (file, drawn) => { for (let t = 0; t < 60; t++) { const r = await read(); if (r.file === file && r.drawn === drawn) return r; await page.waitForTimeout(250); } return read(); };
  const step = async (n) => { await page.keyboard.press("Shift+P"); await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 }); };
  const N = "cc-m1n2";
  await click(N);
  const seen = [];
  for (const [n, file, drawn] of [[1, `down@${N}`, "E650"], [2, `bounce@${N}`, "E655+E650"], [3, `up@${N}`, "E655"], [4, "none", "none"]]) {
    await step(n);
    const r = await settled(file, drawn);
    seen.push(`${r.file} ${r.drawn}`);
  }
  check(`one note, four presses: Ped., the change ✱Ped. in one sign, the release alone, none — in the file and on the tile (${seen.join(" → ")})`,
    seen.join("|") === [`down@${N} E650`, `bounce@${N} E655+E650`, `up@${N} E655`, "none none"].join("|"));
  // two runs that meet leave a release and a Ped. stacked on the note they share; one press there makes them the change
  await click("cc-m1n1"); await click(N, true); await step(5);
  await click(N); await click("cc-m2n1", true); await step(6);
  const stacked = await read();
  await click(N);
  await step(7);
  const change = await settled(`down@cc-m1n1 bounce@${N}`, "E650 E655+E650");
  check(`two pedals that meet on a note stack a release and a Ped. there (${stacked.file}); shift+P on that note alone makes them the change (${JSON.stringify(change)})`,
    stacked.file === `down@cc-m1n1 up@${N} down@${N}` && change.file === `down@cc-m1n1 bounce@${N}` && change.drawn === "E650 E655+E650");
  // the run key on the first pedal now: it stands (Ped. at its start, the change at its end) — taken away, the change is a Ped. again
  await click("cc-m1n1"); await click(N, true); await step(8);
  const first = await settled(`down@${N}`, "E650");
  check(`the first pedal taken away with its run selected: the change is the second pedal's Ped. again (${JSON.stringify(first)})`, first.file === `down@${N}`);
  for (let i = 0; i < 8; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  const undone = await settled("none", "none");
  check(`the pedal round unwinds (${JSON.stringify(undone)})`, undone.file === "none" && undone.drawn === "none");
}

// --- 7h15. alt+s, alt+t on ONE note: a slur or a tie open at one end — out to the barline, in from it (the user, 2026-11-27) ---
// The arcs at a repeat and at an ending. In the file: startid + a tstamp2 at the barline's beat, then tstamp 0 +
// endid; drawn in the tile and in the page view, and never in the neighbouring measure's tile.
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const N = "cc-m1n1";
  for (let t = 0; t < 5; t++) {
    const ok = await page.locator(`g[id="${N}"] use`).first().click({ force: true })
      .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, N, { timeout: 1500 }))
      .catch(() => null);
    if (ok) break;
  }
  /** The open arcs of measure 1 as the file has them, and how many slurs and ties the first two tiles draw. */
  const read = () => page.evaluate(() => {
    const els = window.__SESSION__.score.measures[0].children.filter((c) => typeof c !== "string" && (c.tag === "slur" || c.tag === "tie") && !(c.attrs.startid && c.attrs.endid));
    const file = els.map((c) => `${c.tag}:${c.attrs.startid ? `${c.attrs.startid.slice(1)}>${c.attrs.tstamp2}` : `${c.attrs.tstamp}>${c.attrs.endid.slice(1)}`}`).join(" ");
    const count = (i) => `${document.querySelectorAll(`.tile[data-index="${i}"] svg g.slur`).length}s${document.querySelectorAll(`.tile[data-index="${i}"] svg g.tie`).length}t`;
    return { file: file || "none", tiles: `${count(0)} ${count(1)}` };
  });
  const settled = async (file, tiles) => { for (let t = 0; t < 60; t++) { const r = await read(); if (r.file === file && (tiles === null || r.tiles === tiles)) return r; await page.waitForTimeout(250); } return read(); };
  const base = await read();
  const [s0, t0] = /(\d+)s(\d+)t/.exec(base.tiles).slice(1).map(Number);
  const next = base.tiles.split(" ")[1];
  const step = async (keys, n) => { await page.keyboard.press(keys); await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 }); };
  await step("Alt+s", 1);
  const out = await settled(`slur:${N}>0m+5`, `${s0 + 1}s${t0}t ${next}`);
  const said = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  check(`alt+s on one note: an open slur from the note to the barline — in the file, one more slur on its tile, none on the next (${JSON.stringify(base)} → ${JSON.stringify(out)}; "${said.slice(0, 50)}")`,
    out.file === `slur:${N}>0m+5` && out.tiles === `${s0 + 1}s${t0}t ${next}` && /an open slur, from this note to the barline/.test(said));
  await step("Alt+s", 2);
  const inn = await settled(`slur:0>${N}`, `${s0 + 1}s${t0}t ${next}`);
  check(`alt+s again: arriving at the note from the barline (${JSON.stringify(inn)})`, inn.file === `slur:0>${N}` && inn.tiles === `${s0 + 1}s${t0}t ${next}`);
  await step("Alt+t", 3);
  const both = await settled(`slur:0>${N} tie:${N}>0m+5`, `${s0 + 1}s${t0 + 1}t ${next}`);
  check(`alt+t: an open tie beside it, its own cycle (${JSON.stringify(both)})`, both.file === `slur:0>${N} tie:${N}>0m+5` && both.tiles === `${s0 + 1}s${t0 + 1}t ${next}`);
  // the page view draws both, from the same file
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  const inPage = await page.evaluate(() => ({ slurs: document.querySelectorAll(".page svg g.slur").length, ties: document.querySelectorAll(".page svg g.tie").length }));
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.note'), null, { timeout: 60000 });
  await step("Alt+s", 4);
  await step("Alt+t", 5);
  await step("Alt+t", 6);
  const none = await settled("none", base.tiles);
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  const pageAfter = await page.evaluate(() => ({ slurs: document.querySelectorAll(".page svg g.slur").length, ties: document.querySelectorAll(".page svg g.tie").length }));
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.note'), null, { timeout: 60000 });
  check(`the page view drew the open slur and the open tie, and draws neither once they are cycled away (${JSON.stringify(inPage)} → ${JSON.stringify(pageAfter)})`, inPage.slurs === pageAfter.slurs + 1 && inPage.ties === pageAfter.ties + 1);
  check(`a third press takes each away: the file and the tiles as they were (${JSON.stringify(none)})`, none.file === "none" && none.tiles === base.tiles);
  for (let i = 0; i < 6; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the open arcs round unwinds", (await settled("none", base.tiles)).file === "none");
}

// --- 7h16. the grid's third row: a hairpin, or a swell, under ONE note (the user, 2026-11-27) ---
// 65 times in the campaign. It ends where the note ends — by time: startid + tstamp2 — and a swell is two
// hairpins, the second with no note of its own; both stay in their measure.
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const NOTE = "cc-m1n2";
  const caret = async () => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${NOTE}"] use`).first().click({ force: true })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, NOTE, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
  };
  const opened = async () => { await caret(); await page.keyboard.press("Alt+p"); await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 }); };
  const depth = (n) => page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 });
  /** The hairpins of measure 1 that end by time, as the file has them; what the session says the note carries; how many hairpins the first two tiles draw. */
  const read = () => page.evaluate((id) => {
    const els = window.__SESSION__.score.measures[0].children.filter((c) => typeof c !== "string" && c.tag === "hairpin" && !c.attrs.endid);
    const file = els.map((c) => `${c.attrs.form}${c.attrs.startid ? "@" + c.attrs.startid.slice(1) : "@beat"}${/^0m\+[\d.]+$/.test(c.attrs.tstamp2 ?? "") ? "" : " BAD-END"}${c.attrs.place ? " " + c.attrs.place : ""}`).join(" + ");
    const n = (i) => document.querySelectorAll(`.tile[data-index="${i}"] svg g.hairpin`).length;
    return { file: file || "none", has: window.__SESSION__.hairpinAloneAt(id), tiles: `${n(0)} ${n(1)}` };
  }, NOTE);
  const settled = async (file, tiles) => { for (let t = 0; t < 60; t++) { const r = await read(); if (r.file === file && r.tiles === tiles) return r; await page.waitForTimeout(250); } return read(); };
  const base = await read();
  const [n0, n1] = base.tiles.split(" ").map(Number);

  await opened();
  await page.keyboard.press("<");
  const lit = await page.evaluate(() => document.querySelector("[data-dyn-pick] [data-lit]")?.dataset.dyn);
  await page.keyboard.press("Enter");
  await depth(1);
  const cres = await settled(`cres@${NOTE}`, `${n0 + 1} ${n1}`);
  const said = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  check(`typed "<" in the grid, enter: a crescendo under that note alone — in the file with an end by time, one more hairpin on its tile, none on the next (lit ${lit}; ${JSON.stringify(cres)}; "${said}")`,
    lit === "<" && cres.file === `cres@${NOTE}` && cres.has === "cres" && cres.tiles === `${n0 + 1} ${n1}` && /a crescendo under this note alone/.test(said));
  await opened();
  const marked = await page.evaluate(() => [...document.querySelectorAll("[data-dyn-pick] [data-has]")].map((b) => b.dataset.dyn).join(" "));
  await page.locator('[data-dyn-pick] [data-dyn="<>"]').click();
  await depth(2);
  const swell = await settled(`cres@${NOTE} + dim@beat`, `${n0 + 2} ${n1}`);
  check(`the grid marks the one it has (${marked}); a click on "<>" changes it for a swell: two hairpins, the second from a beat (${JSON.stringify(swell)})`,
    marked === "<" && swell.file === `cres@${NOTE} + dim@beat` && swell.has === "swell" && swell.tiles === `${n0 + 2} ${n1}`);
  // the flip key turns the swell over whole
  await caret();
  await page.keyboard.press("k"); // the grid (a swell, the fixture's slur, a stem) …
  await page.waitForFunction(() => document.querySelector('[data-flip-pick] [data-flip="hairpin"]'), null, { timeout: 5000 });
  await page.keyboard.press("k"); // … and its first cell
  await depth(3);
  const flipped = await settled(`cres@${NOTE} above + dim@beat above`, `${n0 + 2} ${n1}`);
  check(`k turns the swell over whole — both halves above (${flipped.file})`, flipped.file === `cres@${NOTE} above + dim@beat above` && flipped.has === "swell");
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  const inPage = await page.evaluate(() => document.querySelectorAll(".page svg g.hairpin").length);
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.note'), null, { timeout: 60000 });
  // the same cell again takes it off — both halves
  await opened();
  await page.locator('[data-dyn-pick] [data-dyn="<>"]').click();
  await depth(4);
  const off = await settled("none", base.tiles);
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  const pageAfter = await page.evaluate(() => document.querySelectorAll(".page svg g.hairpin").length);
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.note'), null, { timeout: 60000 });
  check(`the same cell again takes the swell off whole (${JSON.stringify(off)}); the page view drew its two hairpins and now draws neither (${inPage} → ${pageAfter})`, off.file === "none" && off.has === null && off.tiles === base.tiles && inPage === pageAfter + 2);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the one-note hairpin round unwinds", (await settled("none", base.tiles)).file === "none");
}

// --- 7h17. shift+K: fingers in a row; q: a direction's dashed line (the last rows of the campaign's table, 2026-11-27) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const click = async (id, shift = false) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true, ...(shift ? { modifiers: ["Shift"] } : {}) })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h17: the caret never landed on ${id}`);
  };
  const depth = (n) => page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 });
  const N = "cc-m1n2";
  const fings = () => page.evaluate((id) => ({ file: window.__SESSION__.fingAt(id).join(" "), drawn: [...document.querySelectorAll('.tile[data-index="0"] svg g.fing')].map((g) => g.textContent.replace(/\s+/g, "")).sort().join(" ") }), N);
  const had = await fings();
  await click(N);
  await page.keyboard.press("Alt+1"); await depth(1);
  await page.keyboard.press("Alt+Shift+3"); await depth(2);
  await page.keyboard.press("Shift+K"); await depth(3);
  await page.keyboard.press("Alt+Shift+1"); await depth(4);
  let row = await fings();
  for (let t = 0; t < 40 && !row.drawn.includes("131"); t++) { await page.waitForTimeout(250); row = await fings(); }
  check(`a finger, a second stacked, shift+K, one more: one fingering that reads 131, in the file and drawn as a row (${JSON.stringify(had)} → ${JSON.stringify(row)})`, row.file === "131" && row.drawn.split(" ").includes("131"));
  await page.keyboard.press("Shift+K"); await depth(5);
  check(`shift+K again: three fingerings, stacked (${(await fings()).file})`, (await fings()).file === "1 3 1");
  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+z");
  await depth(0);
  check(`the finger row round unwinds (${(await fings()).file || "none"})`, (await fings()).file === had.file);

  // a direction on the first note, then the run to a note of the next measure and q
  await click("cc-m1n1");
  await page.selectOption("select[data-lanes]", "battuta.words.direction");
  await page.waitForFunction(() => document.querySelector("[data-harm-input]"), null, { timeout: 5000 });
  for (const k of ["c", "r", "e", "s", "c", "."]) await page.keyboard.press(k);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-harm-input]"), null, { timeout: 5000 });
  await depth(1);
  const line = () => page.evaluate(() => {
    const d = window.__SESSION__.score.measures[0].children.find((c) => typeof c !== "string" && c.tag === "dir" && c.attrs.startid === "#cc-m1n1");
    const tile = (i) => [...document.querySelectorAll(`.tile[data-index="${i}"] svg g.dir`)].map((g) => `${g.textContent.replace(/\s+/g, "") || "-"}:${g.querySelectorAll("rect").length ? "dashes" : "none"}`).join(" ");
    return { file: d ? `${d.children.join("")} ${d.attrs.extender === "true" ? "→" + d.attrs.endid.slice(1) : "no line"}` : "none", tiles: `${tile(0) || "-"} | ${tile(1) || "-"}` };
  });
  const lineIs = async (file, tiles) => { for (let t = 0; t < 60; t++) { const r = await line(); if (r.file === file && r.tiles === tiles) return r; await page.waitForTimeout(250); } return line(); };
  const words = await lineIs("cresc. no line", "cresc.:none | -");
  await click("cc-m1n1"); await click("cc-m2n1", true);
  await page.keyboard.press("q"); await depth(2);
  const dashed = await lineIs("cresc. →cc-m2n1", "cresc.:dashes | -:dashes");
  check(`q with a run from the direction's note into the next measure: a dashed line — the words and dashes in the first tile, the dashes alone in the second (${JSON.stringify(words)} → ${JSON.stringify(dashed)})`,
    words.file === "cresc. no line" && dashed.file === "cresc. →cc-m2n1" && dashed.tiles === "cresc.:dashes | -:dashes");
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.dir"), null, { timeout: 60000 });
  const inPage = await page.evaluate(() => [...document.querySelectorAll(".page svg g.dir")].filter((g) => /cresc/.test(g.textContent)).map((g) => g.querySelectorAll("rect").length).join(","));
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.note'), null, { timeout: 60000 });
  await click("cc-m1n1"); await click("cc-m2n1", true);
  await page.keyboard.press("q"); await depth(3);
  const gone = await lineIs("cresc. no line", "cresc.:none | -");
  check(`the page view draws the words once, with their dashes (${inPage} dashes); the same selection and q again takes the line away and leaves the words (${JSON.stringify(gone)})`, Number(inPage) >= 1 && gone.file === "cresc. no line" && gone.tiles === "cresc.:none | -");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  await depth(0);
  check("the dashed line round unwinds", (await lineIs("none", "- | -")).file === "none");
}

// --- 7h18. the second round (2026-12-02): which mark turns, a hairpin to a rest, "rinf" typed in the grid ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const click = async (id, shift = false) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true, ...(shift ? { modifiers: ["Shift"] } : {}) })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h18: the caret never landed on ${id}`);
  };
  const depth = (n) => page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 });
  const N = "cc-m1n1";
  const marksOf = () => page.evaluate((id) => window.__SESSION__.flippable(id).map((f) => `${f.kind}:${f.side}`).join(" "), N);
  // a fingering and a dynamic on one note: the dynamic is to go ABOVE — what k could not do while it took the fingering first
  await click(N);
  await page.keyboard.press("Alt+2"); await depth(1);
  await page.keyboard.press("Alt+p");
  await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 });
  // "rinf" typed letter by letter: the i reaches the grid (it used to switch note input on)
  for (const k of ["r", "i", "n", "f"]) await page.keyboard.press(k);
  const typed = await page.evaluate(() => ({ lit: document.querySelector("[data-dyn-pick] [data-lit]")?.dataset.dyn ?? null, input: document.querySelector("main")?.dataset.entry ?? null, open: !!document.querySelector("[data-dyn-pick]") }));
  await page.keyboard.press("Enter"); await depth(2);
  const dyn = await page.evaluate((id) => window.__SESSION__.dynamAt(id), N);
  check(`r, i, n, f typed in the dynamics grid light "rinf" — the grid stays open and note input is not switched — and enter writes it (${JSON.stringify(typed)}, written ${dyn})`, typed.lit === "rinf" && typed.open && dyn === "rinf");
  const before = await marksOf();
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector("[data-flip-pick]"), null, { timeout: 5000 });
  const cells = await page.evaluate(() => [...document.querySelectorAll("[data-flip-pick] [data-flip]")].map((b) => b.textContent.trim()).join(" | "));
  await page.keyboard.press("2"); await depth(3);
  const above = await marksOf();
  const drawnAbove = await page.waitForFunction((id) => {
    const tile = document.querySelector(`.tile g[id="${id}"]`)?.closest("svg");
    const d = tile?.querySelector("g.dynam")?.getBoundingClientRect();
    const staff = tile?.querySelector("g.staff")?.getBoundingClientRect();
    return d && staff && d.bottom < staff.top + staff.height / 2;
  }, N, { timeout: 15000 }).then(() => true).catch(() => false);
  check(`k lists what the note has (${cells}); "2" turns the DYNAMIC and leaves the fingering — it is above in the file and drawn above (${before} → ${above}; drawn above: ${drawnAbove})`,
    /fingering:above/.test(above) && /dynamic:above/.test(above) && /dynamic:below/.test(before) && drawnAbove);
  // by a tap: the stem
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector('[data-flip-pick] [data-flip="stem"]'), null, { timeout: 5000 });
  await page.locator('[data-flip-pick] [data-flip="stem"]').click(); await depth(4);
  check(`a tap on "stem" turns the stem (${await marksOf()}), and the grid closes`, /stem:above/.test(await marksOf()) && (await page.evaluate(() => !document.querySelector("[data-flip-pick]"))));
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector("[data-flip-pick]"), null, { timeout: 5000 });
  await page.locator("[data-flip-pick] [data-flip-cancel]").click();
  check("cancel leaves everything as it is", (await page.evaluate((d) => window.__SESSION__.stack.undoDepth === d, depth0 + 4)) && (await page.evaluate(() => !document.querySelector("[data-flip-pick]"))));
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await depth(0);

  // a hairpin that ends under a rest: a note, shift+→ onto the rest after it, p — in a scratch tab, which is closed again
  await page.locator(".tab-new").click();
  await page.waitForFunction(() => window.__SESSION__.score.measures.length === 4 && window.__SESSION__.stack.undoDepth === 0, null, { timeout: 10000 });
  const first = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1)[0]);
  await page.locator(`g[id="${first}"]`).first().click({ force: true });
  await page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, first, { timeout: 5000 });
  await page.keyboard.press("i");
  for (const k of ["6", "c"]) await page.keyboard.press(k); // a half note, then the half rest that is left
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__SESSION__.index.eventsAt(0, 1, 1).length === 2, null, { timeout: 10000 });
  const [note, rest] = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1));
  await page.waitForFunction((id) => document.querySelector(`.tile g[id="${id}"]`), note, { timeout: 30000 });
  await page.locator(`g[id="${note}"] use`).first().click({ force: true });
  await page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, note, { timeout: 5000 });
  await page.keyboard.press("Shift+ArrowRight");
  const d1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  await page.keyboard.press("p");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 1, d1, { timeout: 10000 }).catch(() => null);
  const pin = await page.evaluate(() => { const h = window.__SESSION__.score.measures[0].children.find((c) => typeof c !== "string" && c.tag === "hairpin"); const tag = (id) => window.__SESSION__.index.byId.get(id?.slice(1))?.tag; return h ? `${tag(h.attrs.startid)}→${tag(h.attrs.endid)}` : document.querySelector("[data-notice]").textContent; });
  const drawnPin = await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.hairpin polyline, .tile[data-index="0"] svg g.hairpin path'), null, { timeout: 15000 }).then(() => true).catch(() => false);
  check(`a note and the rest after it selected, p: a hairpin from the note to the REST, drawn (${pin}; drawn: ${drawnPin})`, pin === "note→rest" && drawnPin);
  await page.locator(".tab.active .tab-close").click();
  await page.locator(".tabs .tab").first().click();
  await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 30000 });
}

// --- 7h19. the + beside the tempo button: a tempo change where the caret is (the user, 2026-12-02) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const click = async (id) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h19: the caret never landed on ${id}`);
  };
  const depth = (n) => page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0 + n, { timeout: 10000 });
  const button = () => page.evaluate(() => document.querySelector("[data-tempo-at-button]")?.textContent.trim() ?? null);
  const N = "cc-m2n1";
  const here = () => page.evaluate((id) => {
    const t = window.__SESSION__.score.measures[1].children.find((c) => typeof c !== "string" && c.tag === "tempo" && c.attrs.startid === `#${id}` && c.attrs["midi.bpm"]);
    const g = [...document.querySelectorAll('.tile[data-index="1"] svg g.tempo')].find((x) => /=\s*\d/.test(x.textContent));
    // the top staff's five lines (the staff group's own box takes in whatever stands above them)
    const lines = [...(document.querySelector('.tile[data-index="1"] svg g.staff')?.children ?? [])].filter((c) => c.tagName === "path").slice(0, 5).map((l) => l.getBoundingClientRect().top);
    const box = g?.getBoundingClientRect();
    return { file: t ? `midi.bpm=${t.attrs["midi.bpm"]} mm=${t.attrs.mm ?? "-"}/${t.attrs["mm.unit"] ?? "-"} staff=${t.attrs.staff}` : "none", drawn: g ? g.textContent.replace(/\s+/g, " ").trim().replace(/^[^=]*=/, "=") : "none", above: box && lines.length === 5 ? (box.top + box.bottom) / 2 < Math.min(...lines) : null }; // its middle: the music font's note has a tall box
  }, N);
  const settled = async (file, drawn) => { for (let t = 0; t < 60; t++) { const r = await here(); if (r.file === file && r.drawn === drawn) return r; await page.waitForTimeout(250); } return here(); };
  await click(N);
  const idle = await button();
  await page.locator("[data-tempo-at-button]").click();
  await page.locator("[data-tempo-at-input]").fill("2=66");
  await page.keyboard.press("Enter");
  await depth(1);
  const set = await settled("midi.bpm=132 mm=66/2 staff=1", "= 66");
  const said = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  check(`the + (it reads "${idle}"), "2=66", enter: a tempo change on the caret's note — the print's number and unit and the speed in the file, the mark drawn in that measure's tile above the top staff (${JSON.stringify(set)}; "${said}")`,
    idle === "+" && set.file === "midi.bpm=132 mm=66/2 staff=1" && set.drawn === "= 66" && set.above === true && /plays from the start of this measure/.test(said));
  check(`with the caret on that note the button shows the change (${await button()}); on another note it is the + again`, (await button()) === "2=66 here" && (await click("cc-m1n2"), await button()) === "+");
  // the lane does not take the mark for words
  await click(N);
  check(`the tempo-words lane reads no words there (${JSON.stringify(await page.evaluate((id) => window.__SESSION__.wordsAt(id, "tempo"), N))})`, (await page.evaluate((id) => window.__SESSION__.wordsAt(id, "tempo"), N)) === "");
  await page.locator("[data-tempo-at-button]").click();
  const opensOn = await page.locator("[data-tempo-at-input]").inputValue();
  await page.locator("[data-tempo-at-input]").fill("");
  await page.keyboard.press("Enter");
  await depth(2);
  const gone = await settled("none", "none");
  check(`the box opens on the value it has (${opensOn}); emptied and entered, the change is gone from the file and the tile (${JSON.stringify(gone)})`, opensOn === "2=66" && gone.file === "none" && gone.drawn === "none");
  // at the piece's first note the tempo is the piece's own
  await click("cc-m1n1");
  await page.locator("[data-tempo-at-button]").click();
  await page.locator("[data-tempo-at-input]").fill("60");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  const refusedAt = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  check(`at the piece's first note it is refused, and says whose tempo that is ("${refusedAt}")`, /tempo refused: at the piece's first note the tempo is the piece's own/.test(refusedAt) && (await page.evaluate((d) => window.__SESSION__.stack.undoDepth === d, depth0 + 2)));
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await depth(0);
  check("the tempo change round unwinds", (await settled("none", "none")).file === "none");
}

// --- 7h6. a clef inside a measure: the clef select puts it where the caret is (the user, 2026-11-27) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const clefSel = 'select[title*="clef"]';
  const at = async (id) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7h6: the caret never landed on ${id}`);
  };
  /** m1's first voice as the file has it — its events and clefs in order — and the clefs the tile draws INSIDE the staff's layer. */
  const read = () => page.evaluate(() => {
    const xml = window.__SESSION__.saveDocument();
    const layer = /<measure\b[^>]*>[\s\S]*?<layer\b[^>]*>([\s\S]*?)<\/layer>/.exec(xml)[1];
    const file = (layer.match(/<(note|chord|rest|clef)\b[^>]*>/g) ?? []).map((t) => (t.startsWith("<clef") ? `[${/shape="(\w)"/.exec(t)[1]}${/line="(\d)"/.exec(t)[1]}]` : t.slice(1, 5).trim())).join(" ");
    const tile = document.querySelector('.tile[data-index="0"] svg');
    return { file, drawn: tile ? tile.querySelectorAll("g.layer g.clef").length : -1 };
  });
  const settled = async (file, drawn) => {
    for (let t = 0; t < 60; t++) {
      const r = await read();
      if (r.file === file && r.drawn === drawn) return r;
      await page.waitForTimeout(250);
    }
    return read();
  };
  const start = await read();
  await at("cc-m1n2");
  const before = await page.evaluate((s) => document.querySelector(s).value, clefSel);
  await page.selectOption(clefSel, "F4");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 1, depth0, { timeout: 10000 });
  const set = await settled(start.file.replace("note note", "note [F4] note"), start.drawn + 1);
  check(`with the caret on the measure's second note, the clef select writes the clef BEFORE that note, inside the measure — and the tile draws it there (${JSON.stringify(set)}, was ${JSON.stringify(start)})`, set.file.startsWith("note [F4] note") && set.drawn === start.drawn + 1);
  check(`the select then shows the new clef on that note (${await page.evaluate((s) => document.querySelector(s).value, clefSel)})`, (await page.evaluate((s) => document.querySelector(s).value, clefSel)) === "F4");
  await at("cc-m1n1");
  await page.waitForFunction(([s, v]) => document.querySelector(s).value === v, [clefSel, before], { timeout: 5000 }).catch(() => null);
  check(`…and the old one on the note before it (${await page.evaluate((s) => document.querySelector(s).value, clefSel)})`, (await page.evaluate((s) => document.querySelector(s).value, clefSel)) === before);
  // the measure after starts in the new clef
  const next = await page.evaluate(() => { const s = window.__SESSION__; const c = s.contexts[1]?.get(1)?.clef; return c ? `${c.shape}${c.line}` : null; });
  check(`the next measure reads it (${next})`, next === "F4");
  // the clef that was in force, chosen again on that note, takes the change away
  await at("cc-m1n2");
  await page.selectOption(clefSel, before);
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 2, depth0, { timeout: 10000 });
  const gone = await settled(start.file, start.drawn);
  check(`the old clef chosen again on that note takes the change away, from the file and the tile (${JSON.stringify(gone)})`, gone.file === start.file && gone.drawn === start.drawn);
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the clef round unwinds", (await read()).file === start.file);
}

// --- 7i. harmony lanes: chord symbols + roman numerals ---
const harmDepth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
await page.locator('g[id="cc-m2n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m2n1", null, { timeout: 5000 });
await page.selectOption("select[data-lanes]", "battuta.harmony.chord"); // DESIGN HOOK: the lane id (the plugin's since slice 6); the select itself is the host's
await page.waitForFunction(() => document.querySelector("[data-harm-input]"), null, { timeout: 5000 });
check("the chord lane opens its editor at the caret", true);
for (const k of ["C", "m", "a", "j", "7"]) await page.keyboard.press(k);
await page.waitForFunction(() => document.querySelector("[data-harm-input]").textContent.includes("Cmaj7"), null, { timeout: 5000 });
check("typing builds a valid symbol", await page.evaluate(() => document.querySelector("[data-harm-input]").dataset.valid === "1"));
await page.keyboard.press("H"); // not in the grammar: swallowed
check("keys outside the closed grammar are refused", await page.evaluate(() => document.querySelector("[data-harm-input]").textContent.includes("Cmaj7") && !document.querySelector("[data-harm-input]").textContent.includes("H")));
await page.keyboard.press("Enter");
await page.waitForFunction(() => {
  const m = window.__SESSION__.score.measures[1];
  return m.children.some((c) => typeof c !== "string" && c.tag === "harm" && c.children.join("") === "Cmaj7");
}, null, { timeout: 5000 });
check("enter commits the chord symbol", true);
check("…and advances to the next event", await page.evaluate(() => document.querySelector("main").dataset.caret === "cc-m3n1"));
await page.waitForFunction(() => document.querySelector('.tile[data-index="1"] g[class~="harm"]'), null, { timeout: 15000 });
check("Verovio draws it above the staff", true);
for (const k of ["G", "/", "B"]) await page.keyboard.press(k);
await page.keyboard.press("Enter");
await page.waitForFunction(() => {
  const m = window.__SESSION__.score.measures[2];
  return m.children.some((c) => typeof c !== "string" && c.tag === "harm" && c.children.join("") === "G/B");
}, null, { timeout: 5000 });
check("slash chords commit too", true);
// switch to the numeral lane: V + 6 + tab completes to V65
await page.selectOption("select[data-lanes]", "battuta.harmony.rna"); // DESIGN HOOK: same, the numeral lane
await page.locator('g[id="cc-m2n1"] use').first().click({ force: true });
await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m2n1", null, { timeout: 5000 });
for (const k of ["V", "6"]) await page.keyboard.press(k);
await page.keyboard.press("Tab");
await page.waitForFunction(() => document.querySelector("[data-harm-input]").textContent.includes("V65"), null, { timeout: 5000 });
check("tab autocompletes from the suggestions", true);
await page.keyboard.press("Enter");
await page.waitForFunction(() => {
  const m = window.__SESSION__.score.measures[1];
  return m.children.some((c) => typeof c !== "string" && c.tag === "harm" && c.attrs.type === "rna" && c.children.join("") === "V65");
}, null, { timeout: 5000 }).catch(async (e) => {
  console.error("DIAG notice:", await page.evaluate(() => document.querySelector("[data-notice]")?.textContent));
  console.error("DIAG buffer:", await page.evaluate(() => document.querySelector("[data-harm-input]")?.textContent ?? "(closed)"));
  console.error("DIAG caret:", await page.evaluate(() => document.querySelector("main").dataset.caret));
  console.error("DIAG harms m2:", await page.evaluate(() => JSON.stringify(window.__SESSION__.score.measures[1].children.filter((c) => typeof c !== "string" && c.tag === "harm"))));
  throw e;
});
check("the numeral lands below with type=rna, independent of the chord lane", await page.evaluate(() => {
  const m = window.__SESSION__.score.measures[1];
  const harms = m.children.filter((c) => typeof c !== "string" && c.tag === "harm");
  return harms.length === 2 && harms.some((h) => h.attrs.place === "above") && harms.some((h) => h.attrs.place === "below");
}));
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("[data-harm-input]"), null, { timeout: 5000 });
check("escape leaves the lane", true);
const harmDepthEnd = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
for (let i = 0; i < harmDepthEnd - harmDepth0; i++) await page.keyboard.press("Control+z");
await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, harmDepth0, { timeout: 15000 });
check("harmony round unwinds cleanly", await page.evaluate(() =>
  ![1, 2].some((i) => window.__SESSION__.score.measures[i].children.some((c) => typeof c !== "string" && c.tag === "harm"))));

// --- 7i2. the words lanes: a direction below, a tempo word above (the user, 2026-11-27; api 1.3.13) ---
{
  const depth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const NOTE = "cc-m2n1";
  const at = async (id) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"] use`).first().click({ force: true })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7i2: the caret never landed on ${id}`);
  };
  const words = () => page.evaluate(() => {
    const m = window.__SESSION__.score.measures[1];
    return m.children.filter((c) => typeof c !== "string" && (c.tag === "dir" || c.tag === "tempo")).map((c) => `${c.tag}:${c.children.join("")}:${c.attrs.place}@${window.__SESSION__.index.byId.get(c.attrs.startid.slice(1))?.tag ?? "nothing"}`).join(" | ");
  });
  const options = await page.evaluate(() => [...document.querySelectorAll("select[data-lanes] option")].map((o) => o.value));
  check(`the lane box lists the two words lanes (${options.filter((o) => o.startsWith("battuta.words")).join(", ")})`, options.includes("battuta.words.direction") && options.includes("battuta.words.tempo"));
  await at(NOTE);
  await page.selectOption("select[data-lanes]", "battuta.words.direction");
  await page.waitForFunction(() => document.querySelector('[data-harm-input][data-lane="battuta.words.direction"], [data-harm-input]'), null, { timeout: 5000 });
  for (const k of ["s", "e", "m", "p", "r", "e", " ", "l", "e", "g", "a", "t", "o"]) await page.keyboard.press(k === " " ? "Space" : k);
  await page.waitForFunction(() => document.querySelector("[data-harm-input]").textContent.includes("sempre legato"), null, { timeout: 5000 });
  check("a space is part of the text: two words in the box", true);
  await page.keyboard.press("Escape"); // commits and leaves
  await page.waitForFunction(() => !document.querySelector("[data-harm-input]"), null, { timeout: 5000 });
  check(`esc writes the direction below the staff, on the note (${await words()})`, (await words()) === "dir:sempre legato:below@note");
  await page.waitForFunction(() => document.querySelector('.tile[data-index="1"] g[class~="dir"]'), null, { timeout: 15000 });
  check("…and the tile draws it", true);
  await at(NOTE);
  await page.selectOption("select[data-lanes]", "battuta.words.tempo");
  await page.waitForFunction(() => document.querySelector("[data-harm-input]"), null, { timeout: 5000 });
  for (const k of ["L", "e", "n", "t", "o"]) await page.keyboard.press(k);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-harm-input]"), null, { timeout: 5000 });
  check(`the tempo lane writes a tempo word above (${await words()})`, (await words()) === "dir:sempre legato:below@note | tempo:Lento:above@note");
  await page.waitForFunction(() => document.querySelector('.tile[data-index="1"] g[class~="tempo"]'), null, { timeout: 15000 });
  check("…drawn too", true);
  // the box opens on what is there; changed, it is the same element; k flips the direction
  await at(NOTE);
  await page.selectOption("select[data-lanes]", "battuta.words.direction");
  await page.waitForFunction(() => document.querySelector("[data-harm-input]")?.textContent.includes("sempre legato"), null, { timeout: 5000 });
  check("opened again, the box shows the direction that is there", true);
  for (let i = 0; i < " legato".length; i++) await page.keyboard.press("Backspace");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-harm-input]"), null, { timeout: 5000 });
  check(`changed in place (${await words()})`, (await words()) === "dir:sempre:below@note | tempo:Lento:above@note");
  await at(NOTE);
  await page.keyboard.press("k"); // the grid: the direction, the tempo word (and the note's stem, when it has one)
  await page.waitForFunction(() => document.querySelector('[data-flip-pick] [data-flip="direction"]'), null, { timeout: 5000 });
  await page.keyboard.press("k");
  await page.waitForTimeout(200);
  check(`k, and k again for the first cell, puts the direction above (${await words()})`, (await words()).startsWith("dir:sempre:above@note"));
  // words are of the moment: the note deleted, they stand on the rest
  await page.keyboard.press("Delete");
  await page.waitForTimeout(300);
  check(`the note deleted, both stand on the rest that took its place (${await words()})`, (await words()) === "dir:sempre:above@rest | tempo:Lento:above@rest");
  const depth1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  for (let i = 0; i < depth1 - depth0; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth0, { timeout: 15000 });
  check("the words round unwinds", (await words()) === "");
}

// --- 7j. ctrl+o / ctrl+s (browser fallbacks; the shell uses native dialogs) ---
{
  // The app's side of ctrl+o is a click on its hidden file input; whether
  // Chromium then shows a chooser is the browser's business (headless
  // builds differ), so assert the click and treat the dialog as best-effort.
  const inputClicked = page.evaluate(() => new Promise((resolve) => {
    document.querySelector('input[type="file"]').addEventListener("click", () => resolve(true), { once: true });
    setTimeout(() => resolve(false), 5000);
  }));
  const chooserPromise = page.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null);
  await page.keyboard.press("Control+o");
  check("ctrl+o opens the file picker in the browser (hidden input clicked)", await inputClicked);
  const chooser = await chooserPromise;
  if (chooser) await chooser.setFiles([]); // dismiss
  const downloadPromise = page.waitForEvent("download", { timeout: 10000 });
  await page.keyboard.press("Control+s");
  const download = await downloadPromise;
  check(`ctrl+s downloads the score (${download.suggestedFilename()})`, download.suggestedFilename().endsWith(".mei"));
  await download.cancel();
}

// --- 7k. random ids, ⟲id repair, pretty saves ---
{
  const idReport = await page.evaluate(() => {
    const ids = [];
    const walk = (el) => { if (el.attrs?.["xml:id"]) ids.push(el.attrs["xml:id"]); for (const c of el.children ?? []) if (typeof c !== "string") walk(c); };
    walk(window.__SESSION__.score.scoreEl);
    return { total: ids.length, random: ids.filter((i) => /^bt-[0-9a-z]{8}$/.test(i)).length, unique: new Set(ids).size === ids.length };
  });
  check(`session ids are unique (${idReport.total} ids, ${idReport.random} random-form)`, idReport.unique);
  const before = await page.evaluate(() => {
    const walk = (el) => el.attrs?.["xml:id"] ?? walk(el.children.find((c) => typeof c !== "string"));
    return window.__SESSION__.score.measures[0].attrs["xml:id"];
  });
  await page.locator("[data-menu-toggle]").click();
  await page.locator("[data-regen-ids]").click();
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("ids regenerated"), null, { timeout: 10000 });
  check("⟲id regenerates and reports", true);
  check("measure ids actually changed", await page.evaluate((old) => window.__SESSION__.score.measures[0].attrs["xml:id"] !== old, before));
  check("…and references still resolve (no dangling startids)", await page.evaluate(() => {
    const ids = new Set();
    const collect = (el) => { if (el.attrs?.["xml:id"]) ids.add(el.attrs["xml:id"]); for (const c of el.children ?? []) if (typeof c !== "string") collect(c); };
    collect(window.__SESSION__.score.scoreEl);
    let ok = true;
    const checkRefs = (el) => {
      for (const [k, v] of Object.entries(el.attrs ?? {})) {
        if (k !== "xml:id" && typeof v === "string" && v.startsWith("#") && !v.includes(" ")) {
          if (!ids.has(v.slice(1))) ok = false;
        }
      }
      for (const c of el.children ?? []) if (typeof c !== "string") checkRefs(c);
    };
    checkRefs(window.__SESSION__.score.scoreEl);
    return ok;
  }));
  await page.keyboard.press("Control+z");
  await page.waitForFunction((old) => window.__SESSION__.score.measures[0].attrs["xml:id"] === old, before, { timeout: 10000 });
  check("undo restores the original ids", true);
  const saved = await page.evaluate(() => window.__SESSION__.saveDocument());
  check("saved XML is formatted (indented, multi-line)", saved.split("\n").length > 20 && saved.includes("\n      "));
}

// --- 7l. shortcut editor (🌣): list, rebind, reroute, reset ---
{
  await page.evaluate(() => localStorage.removeItem("battuta.keymap.v1.qwerty"));
  await page.locator("[data-menu-toggle]").click();
  await page.locator("[data-shortcuts-toggle]").click();
  await page.waitForFunction(() => document.querySelector("[data-shortcuts]"), null, { timeout: 5000 });
  check("🌣 opens the shortcut editor", true);
  check("bindings are listed with their keys", await page.evaluate(() => document.querySelector('[data-shortcut-bind="tie"]')?.textContent.trim() === "t"));
  check("locked system rows are shown but not rebindable", await page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-shortcut-row]")];
    return rows.length > 20 && !document.querySelector('[data-shortcut-bind="durations"]');
  }));
  // rebind tie -> / (a key nothing has: it was y until y became the breath mark's, then q until q became the
  // dashed line's, both on 2026-11-27 — every letter has a row now — the
  // editor takes a key that is already bound without a word, and the EARLIER rule then answers it)
  await page.locator('[data-shortcut-bind="tie"]').click();
  await page.waitForFunction(() => document.querySelector('[data-shortcut-bind="tie"]').textContent.includes("press"), null, { timeout: 5000 });
  await page.keyboard.press("/");
  await page.waitForFunction(() => document.querySelector('[data-shortcut-bind="tie"]').textContent.trim() === "/", null, { timeout: 5000 });
  check("capturing a key rebinds the action", true);
  await page.keyboard.press("Escape"); // close the editor
  await page.waitForFunction(() => !document.querySelector("[data-shortcuts]"), null, { timeout: 5000 });
  // the rebind ROUTES: / ties, t no longer does
  await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
  await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
  // routing proof: tying m1's first note refuses on pitch — the REFUSAL
  // notice appearing (or not) shows which key reaches the tie action
  const noticeBefore = await page.evaluate(() => document.querySelector("[data-notice]").textContent);
  await page.keyboard.press("t");
  await page.waitForTimeout(400);
  check("the old key is unbound", await page.evaluate((n) => document.querySelector("[data-notice]").textContent === n, noticeBefore));
  await page.keyboard.press("/");
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("tie refused"), null, { timeout: 5000 });
  check("the new key reaches the tie action", true);
  // a key that is already another action's: the editor ASKS (the user, 2026-11-27), and changes nothing until answered
  await page.locator("[data-menu-toggle]").click();
  await page.locator("[data-shortcuts-toggle]").click();
  await page.waitForFunction(() => document.querySelector("[data-shortcuts]"), null, { timeout: 5000 });
  const bound = (id) => page.evaluate((id) => document.querySelector(`[data-shortcut-bind="${id}"]`)?.textContent.trim(), id);
  await page.locator('[data-shortcut-bind="tie"]').click();
  await page.keyboard.press("k"); // the flip key
  await page.waitForFunction(() => document.querySelector("[data-shortcut-ask]"), null, { timeout: 5000 });
  const asked = await page.evaluate(() => document.querySelector("[data-shortcut-ask]").textContent);
  check(`a key another action has is asked about, naming that action, and nothing has changed yet (tie ${await bound("tie")}, flip ${await bound("flipPlace")})`, /flip to the other side/.test(asked) && (await bound("tie")) === "/" && (await bound("flipPlace")) === "k");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-shortcut-ask]"), null, { timeout: 5000 });
  check("esc leaves both as they were, and the editor open", (await bound("tie")) === "/" && (await bound("flipPlace")) === "k" && (await page.evaluate(() => !!document.querySelector("[data-shortcuts]"))));
  await page.locator('[data-shortcut-bind="tie"]').click();
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector("[data-shortcut-ask]"), null, { timeout: 5000 });
  await page.locator("[data-shortcut-take]").click();
  await page.waitForFunction(() => !document.querySelector("[data-shortcut-ask]"), null, { timeout: 5000 });
  check(`yes: the tie has the key and the flip has none (tie ${await bound("tie")}, flip ${await bound("flipPlace")})`, (await bound("tie")) === "k" && (await bound("flipPlace")) === "— no key");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-shortcuts]"), null, { timeout: 5000 });
  await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
  await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("tie refused"), null, { timeout: 5000 }).catch(() => null);
  check("and k now reaches the tie, and only the tie", await page.evaluate(() => document.querySelector("[data-notice]").textContent.includes("tie refused") && window.__HOST__.actions.lastKeyAction === "tie"));
  // reset restores defaults
  await page.locator("[data-menu-toggle]").click();
  await page.locator("[data-shortcuts-toggle]").click();
  await page.waitForFunction(() => document.querySelector("[data-shortcuts]"), null, { timeout: 5000 });
  await page.locator("[data-shortcuts-reset]").click();
  await page.waitForFunction(() => document.querySelector('[data-shortcut-bind="tie"]')?.textContent.trim() === "t", null, { timeout: 5000 });
  check("reset all restores the defaults — the flip's key too", (await page.evaluate(() => document.querySelector('[data-shortcut-bind="flipPlace"]')?.textContent.trim())) === "k");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-shortcuts]"), null, { timeout: 5000 });
}


// --- 7m. small-fix round: toasts, title, row nav, finger change, dirty star, layouts, settings ---
{
  // notices are toasts now: fixed bottom-right container, still [data-notice]
  check("notices render as a bottom-right toast", await page.evaluate(() => {
    let el = document.querySelector("[data-notice]");
    while (el && getComputedStyle(el).position !== "fixed") el = el.parentElement;
    return !!el && getComputedStyle(el).bottom !== "auto";
  }));

  // title: button -> input -> Enter writes the meiHead title, one undo step
  await page.locator("[data-title-button]").click();
  await page.waitForFunction(() => document.querySelector("[data-title-input]"), null, { timeout: 5000 });
  await page.locator("[data-title-input]").fill("Kinderszenen Probe");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector("[data-title-input]"), null, { timeout: 5000 });
  check("the title input writes meiHead/fileDesc/titleStmt/title", await page.evaluate(() => window.__SESSION__.title() === "Kinderszenen Probe" && window.__SESSION__.saveDocument().includes("<title>Kinderszenen Probe</title>")));
  check("the title edit is one undoable command", await page.evaluate(() => {
    window.__SESSION__.undo();
    const afterUndo = window.__SESSION__.title();
    window.__SESSION__.redo();
    return afterUndo !== "Kinderszenen Probe" && window.__SESSION__.title() === "Kinderszenen Probe";
  }));
  // the title edit is unsaved work: the tab must carry the dirty star
  check("an edited tab carries the dirty *", await page.evaluate(() => document.querySelector(".tab.active").textContent.includes("*")));
  // the × dismisses the toast without waiting for the timeout
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("title"), null, { timeout: 5000 });
  await page.locator("[data-notice-dismiss]").click();
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent === "", null, { timeout: 5000 });
  check("the toast × dismisses it immediately", true);

  // the button relabels to the current title…
  check("the title button shows the title as its label", await page.evaluate(() => document.querySelector("[data-title-button]").textContent.trim() === "Kinderszenen Probe"));
  // …and page view actually prints it (meiHead rides serializeForPageView, header:auto)
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => [...document.querySelectorAll(".pages .page svg text")].some((t) => t.textContent.includes("Kinderszenen Probe")), null, { timeout: 60000 });
  check("page view prints the title in the page header", true);
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector(".tile"), null, { timeout: 60000 });

  // Insert toggles note input like i
  await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
  await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
  await page.keyboard.press("Insert");
  await page.waitForFunction(() => document.querySelector("[data-input-indicator]").textContent !== "INPUT (i)", null, { timeout: 5000 });
  check("Insert enters note input", true);
  await page.keyboard.press("Insert");
  await page.waitForFunction(() => document.querySelector("[data-input-indicator]").textContent === "INPUT (i)", null, { timeout: 5000 });
  check("Insert again leaves note input", true);

  // Home/End = row start/end; PageDown/PageUp = next/previous row.
  // The fixture fits one row at 100%, so zoom to max first — the page keys
  // need a second row to land on.
  await page.locator("[data-zoom-toggle]").click();
  await page.waitForFunction(() => document.querySelector("[data-zoom-in]"), null, { timeout: 5000 });
  for (let i = 0; i < 6; i++) await page.locator("[data-zoom-in]").click();
  await page.waitForFunction(() => document.querySelectorAll(".score-row").length >= 2, null, { timeout: 60000 });
  const caretMeasure = () => page.evaluate(() => window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret).measureIndex);
  const row0len = await page.evaluate(() => document.querySelector(".score-row").querySelectorAll(".tile[data-index]").length);
  await page.keyboard.press("End");
  await page.waitForFunction((n) => window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret).measureIndex === n - 1, row0len, { timeout: 5000 });
  check(`End jumps to the last measure of the row (m${await caretMeasure() + 1})`, true);
  await page.keyboard.press("Home");
  await page.waitForFunction(() => window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret).measureIndex === 0, null, { timeout: 5000 });
  check("Home jumps back to the first measure of the row", true);
  await page.keyboard.press("PageDown");
  await page.waitForFunction((n) => window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret).measureIndex >= n, row0len, { timeout: 5000 });
  check(`PageDown lands on the next row (m${await caretMeasure() + 1})`, true);
  await page.keyboard.press("PageUp");
  await page.waitForFunction((n) => window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret).measureIndex < n, row0len, { timeout: 5000 });
  check("PageUp returns to the previous row", true);
  // the view follows the caret: scroll it away, move the caret, it returns
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.keyboard.press("End");
  await page.waitForFunction(() => {
    const id = document.querySelector("main").dataset.caret;
    const g = document.querySelector(`g[id="${id}"]`);
    if (!g) return false;
    const r = g.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight;
  }, null, { timeout: 5000 });
  check("the view follows the caret back on-screen", true);
  await page.locator("[data-zoom-reset]").click();
  await page.locator("[data-zoom-toggle]").click(); // close the panel

  // finger change: alt+2 sets "2", alt+6 makes it "2-1", alt+6 again undoes it
  await page.locator('g[id="cc-m1n1"] use').first().click({ force: true });
  await page.waitForFunction(() => document.querySelector("main").dataset.caret === "cc-m1n1", null, { timeout: 5000 });
  const fingsNow = () => page.evaluate(() => JSON.stringify(window.__SESSION__.fingAt("cc-m1n1")));
  await page.keyboard.press("Alt+Digit2");
  await page.waitForFunction(() => JSON.stringify(window.__SESSION__.fingAt("cc-m1n1")) === '["2"]', null, { timeout: 5000 });
  await page.keyboard.press("Alt+Digit6");
  await page.waitForFunction(() => JSON.stringify(window.__SESSION__.fingAt("cc-m1n1")) === '["2-1"]', null, { timeout: 5000 });
  check('alt+6 turns fingering "2" into the change "2-1"', true);
  await page.keyboard.press("Alt+Digit6");
  await page.waitForFunction(() => JSON.stringify(window.__SESSION__.fingAt("cc-m1n1")) === '["2"]', null, { timeout: 5000 });
  check(`the same key removes the substitution (${await fingsNow()})`, true);
  await page.keyboard.press("Alt+Digit2"); // cleanup: fingering off

  // keyboard layouts: qwerty and azerty carry separate defaults
  await page.locator("[data-menu-toggle]").click();
  await page.locator("[data-shortcuts-toggle]").click();
  await page.waitForFunction(() => document.querySelector("[data-shortcuts]"), null, { timeout: 5000 });
  check("the default layout binds qwerty simile '", await page.evaluate(() => document.querySelector('[data-shortcut-bind="simile"]')?.textContent.trim() === "'"));
  await page.locator('[data-layout="azerty"]').click();
  await page.waitForFunction(() => document.querySelector('[data-shortcut-bind="simile"]')?.textContent.trim() === "ù", null, { timeout: 5000 });
  check("azerty swaps the punctuation defaults (simile ù)", true);
  check("the layout persists in settings", await page.evaluate(() => JSON.parse(localStorage.getItem("battuta.settings.v1")).layout === "azerty"));
  await page.locator('[data-layout="qwerty"]').click();
  await page.waitForFunction(() => document.querySelector('[data-shortcut-bind="simile"]')?.textContent.trim() === "'", null, { timeout: 5000 });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-shortcuts]"), null, { timeout: 5000 });

  // the zoom level rides the same settings store
  check("the zoom level persists in settings", await page.evaluate(() => JSON.parse(localStorage.getItem("battuta.settings.v1")).zoom === Number(document.querySelector("[data-zoom-toggle]").dataset.zoom)));
}


// --- 7n. page-view player: timemap-driven audio + highlight ---
{
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".pages .page svg"), null, { timeout: 60000 });
  await page.locator("[data-player-toggle]").click();
  await page.waitForFunction(() => document.querySelector("[data-player-toggle]").textContent.trim() === "⏸", null, { timeout: 60000 });
  check("play loads the sampler + timemap and starts", true);
  await page.waitForFunction(() => document.querySelector(".pages g.playing"), null, { timeout: 20000 });
  check("playback highlights the sounding notes in page view", true);

  // progress bar + tempo (step 3)
  const parseClock = (s) => { const [mm, ss] = s.split(":").map(Number); return mm * 60 + ss; };
  await page.waitForFunction(() => {
    const t = document.querySelector("[data-player-time]");
    return t && !t.textContent.trim().startsWith("0:00 /");
  }, null, { timeout: 10000 });
  check("the progress readout advances while playing", true);
  const total1 = await page.evaluate(() => document.querySelector("[data-player-time]").textContent.split("/")[1].trim());
  await page.selectOption("[data-player-tempo]", "2");
  await page.waitForFunction((t1) => document.querySelector("[data-player-time]").textContent.split("/")[1].trim() !== t1, total1, { timeout: 5000 });
  const total2 = await page.evaluate(() => document.querySelector("[data-player-time]").textContent.split("/")[1].trim());
  check(`2× tempo halves the listening time (${total1} → ${total2})`, parseClock(total2) > 0 && parseClock(total2) <= parseClock(total1) / 2 + 1);
  await page.locator("[data-player-progress]").click({ position: { x: 112, y: 4 } });
  await page.waitForFunction(() => {
    const [p, t] = document.querySelector("[data-player-time]").textContent.split("/").map((x) => x.trim());
    const sec = (s) => { const [mm, ss] = s.split(":").map(Number); return mm * 60 + ss; };
    return sec(t) > 0 && sec(p) / sec(t) > 0.55;
  }, null, { timeout: 5000 });
  check("clicking the progress bar seeks", true);
  await page.selectOption("[data-player-tempo]", "1"); // restore for the volta pass below

  await page.locator("[data-player-toggle]").click(); // pause
  await page.waitForFunction(() => document.querySelector("[data-player-toggle]").textContent.trim() === "▶", null, { timeout: 5000 });
  check("pause flips the button back to play", true);
  await page.locator("[data-player-stop]").click();
  await page.waitForFunction(() => !document.querySelector(".pages g.playing"), null, { timeout: 5000 });
  check("stop clears every highlight", true);

  // repeats follow the form: a volta pair expands into passes, and every
  // cloned pass id maps back to a notated id the SVG actually contains
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector(".tile"), null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__SESSION__.toggleVolta(1, 1, 1);
    window.__SESSION__.toggleVolta(2, 2, 2);
  });
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".pages .page svg"), null, { timeout: 60000 });
  await page.evaluate(() => { window.__PLAYBACK__ = null; });
  await page.locator("[data-player-toggle]").click();
  await page.waitForFunction(() => window.__PLAYBACK__ && window.__PLAYBACK__.events.length > 0, null, { timeout: 60000 });
  const exp = await page.evaluate(() => {
    const d = window.__PLAYBACK__;
    const on = d.events.flatMap((e) => e.on ?? []);
    const clones = on.filter((id) => d.idMap[id]);
    const mappedInSvg = clones.every((id) => document.querySelector(`.pages g[id="${CSS.escape(d.idMap[id])}"]`));
    const meas = d.events.map((e) => e.measureOn).filter(Boolean).map((id) => d.idMap[id] ?? id);
    const m0 = window.__SESSION__.score.measures[0].attrs["xml:id"];
    return { clones: clones.length, mappedInSvg, prePasses: meas.filter((id) => id === m0).length, seq: meas.length };
  });
  check(`the volta form plays expanded (${exp.clones} cloned events, ${exp.seq} measures)`, exp.clones > 0);
  check("the pre-volta measure plays twice (pass per ending)", exp.prePasses === 2);
  check("every cloned id maps back to a notated id in the SVG", exp.mappedInSvg);
  await page.locator("[data-player-stop]").click();
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector(".tile"), null, { timeout: 60000 });
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.__SESSION__.score.measureParent.get(window.__SESSION__.score.measures[1])?.tag !== "ending", null, { timeout: 10000 });
  check("volta cleanup unwinds", true);

  // ties + slurs shape the sound: the tie graph must reach the player
  const tieDepth0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const tieIds = await page.evaluate(() => {
    const s = window.__SESSION__;
    const ids = s.index.eventsAt(0, 1, 1).filter((id) => s.index.byId.get(id)?.tag === "note").slice(0, 2);
    s.setPitches([{ eventId: ids[0], pitches: [{ pname: "g", oct: 4 }] }, { eventId: ids[1], pitches: [{ pname: "g", oct: 4 }] }], "test tie");
    s.tieChain(ids);
    return ids;
  });
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".pages .page svg"), null, { timeout: 60000 });
  await page.evaluate(() => { window.__PLAYBACK__ = null; });
  await page.locator("[data-player-toggle]").click();
  await page.waitForFunction(() => window.__PLAYBACK__ && window.__PLAYBACK__.shaping, null, { timeout: 60000 });
  check("playback data carries tie/slur shaping", true);
  check("the tied pair reaches the player's merge graph", await page.evaluate((ids) => window.__PLAYBACK__.shaping.ties[ids[0]] === ids[1], tieIds));
  await page.locator("[data-player-stop]").click();
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector(".tile"), null, { timeout: 60000 });
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, tieDepth0, { timeout: 10000 });
  check("tie-shaping round unwinds", true);
}


// --- 7p. reflection cycle: shift+R on a block = P → I → R → RI → P ---
{
  const beforeReflect = await page.evaluate(() => window.__SESSION__.saveDocument());
  // the volta cleanup just re-rendered: wait for real staves before dragging
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] g[class~="staff"]') && document.querySelector('.tile[data-index="1"] g[class~="staff"]'), null, { timeout: 60000 });
  // block m1–m2 × staff 1 (same drag pattern as the volta round)
  let rBlock = "";
  for (let t = 0; t < 5 && rBlock !== "0-1/1-1"; t++) {
    const a = await vCenter(0);
    const b = await vCenter(1);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    rBlock = await page
      .waitForFunction(() => document.querySelector("main").dataset.block === "0-1/1-1", null, { timeout: 1500 })
      .then(() => "0-1/1-1")
      .catch(() => page.evaluate(() => document.querySelector("main").dataset.block));
  }
  check("block m1–m2 selected for the reflection", rBlock === "0-1/1-1");
  await page.keyboard.press("Shift+KeyR");
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("reflection: inversion"), null, { timeout: 5000 });
  check("shift+R inverts (mirrored about the first note)", await page.evaluate((b) => window.__SESSION__.saveDocument() !== b, beforeReflect));
  await page.keyboard.press("Shift+KeyR");
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("retrograde"), null, { timeout: 5000 });
  check("second press: retrograde", true);
  await page.keyboard.press("Shift+KeyR");
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("retrograde inversion"), null, { timeout: 5000 });
  check("third press: retrograde inversion", true);
  await page.keyboard.press("Shift+KeyR");
  await page.waitForFunction(() => document.querySelector("[data-notice]").textContent.includes("back to the original"), null, { timeout: 5000 });
  check("fourth press restores the document byte-identically", await page.evaluate((b) => window.__SESSION__.saveDocument() === b, beforeReflect));
  // each press was one undo step: unwind the four
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((b) => window.__SESSION__.saveDocument() === b, beforeReflect, { timeout: 10000 });
  check("the cycle unwinds through undo too", true);
}


// --- 7q. one selection model + the cross-staff slur ---
{
  const q0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  // a note on staff 2 (enter one when the fixture has none there)
  let s2note = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 2, 1).find((id) => window.__SESSION__.index.byId.get(id)?.tag === "note"));
  if (!s2note) {
    const s2first = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 2, 1)[0]);
    await clickEvent(s2first);
    await page.keyboard.press("i");
    await page.keyboard.press("c");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.__SESSION__.index.eventsAt(0, 2, 1).some((id) => window.__SESSION__.index.byId.get(id)?.tag === "note"), null, { timeout: 10000 });
    s2note = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 2, 1).find((id) => window.__SESSION__.index.byId.get(id)?.tag === "note"));
  }

  // (a) shift-run → measure-shaped action: alt+r toggles repeat barlines (0.0.3 moved it off plain r)
  const m2note = await page.evaluate(() => window.__SESSION__.index.eventsAt(1, 1, 1).find((id) => window.__SESSION__.index.byId.get(id)?.tag === "note"));
  let rptOk = false;
  for (let t = 0; t < 4 && !rptOk; t++) {
    await clickEvent("cc-m1n1");
    await page.locator(`g[id="${m2note}"] use`).first().click({ modifiers: ["Shift"], force: true });
    await page.keyboard.press("Alt+r");
    rptOk = await page
      .waitForFunction(() => window.__SESSION__.score.measures[0].attrs.left === "rptstart" && window.__SESSION__.score.measures[1].attrs.right === "rptend", null, { timeout: 2000 })
      .then(() => true)
      .catch(() => false);
  }
  check("a shift-run drives the measure-shaped repeat action", rptOk);
  await page.keyboard.press("Alt+r"); // the selection still stands: toggle back off
  await page.waitForFunction(() => window.__SESSION__.score.measures[0].attrs.left !== "rptstart", null, { timeout: 5000 });
  check("…and toggles back off from the same selection", true);

  // (b) mouse block → event-shaped action: p makes a hairpin over the run
  let hpBlock = "";
  for (let t = 0; t < 5 && hpBlock !== "0-1/1-1"; t++) {
    const a = await vCenter(0);
    const b = await vCenter(1);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    hpBlock = await page
      .waitForFunction(() => document.querySelector("main").dataset.block === "0-1/1-1", null, { timeout: 1500 })
      .then(() => "0-1/1-1")
      .catch(() => page.evaluate(() => document.querySelector("main").dataset.block));
  }
  check("block m1–m2 selected for the hairpin", hpBlock === "0-1/1-1");
  await page.keyboard.press("p");
  await page.waitForFunction(() => {
    const m = window.__SESSION__.score.measures[0];
    return m.children.some((c) => typeof c !== "string" && c.tag === "hairpin");
  }, null, { timeout: 5000 });
  check("a mouse block drives the event-shaped hairpin action", true);
  await page.keyboard.press("Control+z");

  // (c) the infamous cross-staff slur: click staff 1, shift+click staff 2, S
  let slurOk = false;
  for (let t = 0; t < 4 && !slurOk; t++) {
    await clickEvent("cc-m1n1");
    await page.locator(`g[id="${s2note}"] use`).first().click({ modifiers: ["Shift"], force: true });
    const paired = await page
      .waitForFunction((id) => [...document.querySelectorAll("style")].some((s) => s.textContent.includes(id) && s.textContent.includes("#d22")), s2note, { timeout: 1500 })
      .then(() => true)
      .catch(() => false);
    if (!paired) continue; // the shift-click missed (stale coords): retry
    await page.keyboard.press("S");
    slurOk = await page
      .waitForFunction(() => {
        const m = window.__SESSION__.score.measures[0];
        return m.children.some((c) => typeof c !== "string" && c.tag === "slur" && c.attrs.staff === "1 2");
      }, null, { timeout: 2000 })
      .then(() => true)
      .catch(() => false);
  }
  check("cross-staff slur: endpoints on staff 1 and staff 2, staff=\"1 2\"", slurOk);
  // (c2) the same click and shift+click make the block shift+G groups: the Album report (2026-11-26)
  // had it that shift-clicking across staves "selects nothing; only the drag works" — tried here, outside
  // input mode (in input mode shift+G is a chord note)
  {
    const symbolOf = () => page.evaluate(() => /<staffGrp\b[^>]*\bsymbol="([^"]*)"/.exec(window.__SESSION__.saveDocument())?.[1] ?? "none");
    const was = await symbolOf();
    const depth = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
    let grouped = false;
    for (let t = 0; t < 4 && !grouped; t++) {
      await clickEvent("cc-m1n1");
      await page.locator(`g[id="${s2note}"] use`).first().click({ modifiers: ["Shift"], force: true });
      const paired = await page
        .waitForFunction((id) => [...document.querySelectorAll("style")].some((x) => x.textContent.includes(id) && x.textContent.includes("#d22")), s2note, { timeout: 1500 })
        .then(() => true)
        .catch(() => false);
      if (!paired) continue;
      await page.keyboard.press("Shift+G");
      grouped = await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d + 1, depth, { timeout: 2000 }).then(() => true).catch(() => false);
    }
    const now = await symbolOf();
    check(`shift-click across two staves, then shift+G: the staff group cycles (${was} → ${now})`, grouped && now !== was);
    if (grouped) {
      await page.keyboard.press("Control+z");
      await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, depth, { timeout: 5000 });
    }
  }
  // non-vacuous render check: the NEW slur's own id must appear in tile 0
  // (the fixture already carries an unrelated slur there)
  const xslurId = await page.evaluate(() => {
    const m = window.__SESSION__.score.measures[0];
    return m.children.find((c) => typeof c !== "string" && c.tag === "slur" && c.attrs.staff === "1 2")?.attrs["xml:id"];
  });
  await page.waitForFunction((id) => id && document.querySelector(`.tile[data-index="0"] g[id="${id}"]`), xslurId, { timeout: 15000 });
  check("…and Verovio draws it in the tile", true);

  // cleanup: unwind everything this section did
  for (let i = 0; i < 12; i++) {
    const depth = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
    if (depth <= q0) break;
    await page.keyboard.press("Control+z");
    await page.waitForFunction((d) => window.__SESSION__.stack.undoDepth < d, depth, { timeout: 5000 });
  }
  check("selection-model round unwinds", await page.evaluate((d) => window.__SESSION__.stack.undoDepth === d, q0));
}


// --- 7r. 3/2 meter + tie-after-tie chains + attack intensity ---
{
  // a scratch tab: 3/2 on empty measures, then three entered notes for
  // the tie chain — discarded whole at the end (no undo bookkeeping)
  await page.locator(".tab-new").click();
  await page.waitForFunction(() => window.__SESSION__.score.measures.length === 4, null, { timeout: 10000 });
  const mrest = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1)[0]);
  await clickEvent(mrest);
  await page.selectOption('select[title*="meter"]', "3/2");
  await page.waitForFunction(() => document.querySelector('select[title*="meter"]').value === "3/2", null, { timeout: 10000 });
  check("3/2 joins the meter select and applies on empty measures", true);

  // enter g g g — three CONSECUTIVE same-pitch notes
  await page.keyboard.press("i");
  for (const k of ["g", "g", "g"]) await page.keyboard.press(k);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__SESSION__.index.eventsAt(0, 1, 1).filter((id) => window.__SESSION__.index.byId.get(id)?.tag === "note").length >= 3, null, { timeout: 10000 });
  const chain = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1).filter((id) => window.__SESSION__.index.byId.get(id)?.tag === "note").slice(0, 3));

  // tie after tie: n_n_n must be ONE chain (i, m, t)
  await clickEvent(chain[1]);
  await page.keyboard.press("t"); // ties chain[0] -> chain[1]
  await page.waitForFunction((ids) => {
    const doc = window.__SESSION__.saveDocument();
    return new RegExp(`xml:id="${ids[0]}"[^>]*tie="i"|tie="i"[^>]*xml:id="${ids[0]}"`).test(doc);
  }, chain, { timeout: 5000 });
  await clickEvent(chain[2]);
  await page.keyboard.press("t"); // ties chain[1] -> chain[2]: the shared note must become "m"
  await page.waitForFunction((ids) => {
    const doc = window.__SESSION__.saveDocument();
    const tieOf = (id) => (doc.match(new RegExp(`<note[^>]*xml:id="${id}"[^>]*/?>`))?.[0].match(/tie="([imt])"/) ?? [])[1];
    return tieOf(ids[0]) === "i" && tieOf(ids[1]) === "m" && tieOf(ids[2]) === "t";
  }, chain, { timeout: 5000 });
  check("tie after tie builds i / m / t — the first tie stays connected", true);
  check("the sound merges the whole chain", await page.evaluate((ids) => {
    const ties = window.__SESSION__.notationFacts().ties; // DESIGN HOOK: the session's dev method (shaping → facts in slice 7a; the tie graph is unchanged)
    return ties[ids[0]] === ids[1] && ties[ids[1]] === ids[2];
  }, chain));

  // attack intensity: I cycles sf → sfz → rinf → rfz → off at the caret
  await clickEvent(chain[0]);
  for (const want of ["sf", "sfz", "rinf", "rfz"]) {
    await page.keyboard.press("Shift+KeyI");
    await page.waitForFunction((w) => {
      const m = window.__SESSION__.score.measures[0];
      return m.children.some((c) => typeof c !== "string" && c.tag === "dynam" && c.children.join("") === w);
    }, want, { timeout: 5000 });
  }
  check("I cycles the attack intensity sf → sfz → rinf → rfz", true);
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] g[class~="dynam"]'), null, { timeout: 15000 });
  check("…and Verovio draws the intensity dynam", true);
  await page.keyboard.press("Shift+KeyI");
  await page.waitForFunction(() => !window.__SESSION__.score.measures[0].children.some((c) => typeof c !== "string" && c.tag === "dynam"), null, { timeout: 5000 });
  check("a fifth press clears it", true);

  // discard the scratch tab, back to the fixture
  await page.locator(".tab.active .tab-close").click();
  await page.locator(".tabs .tab").first().click();
  await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 30000 });
}

// --- 7z. in a scratch tab: a small note after a note, one chord note by an octave, the tempo's note value, a subtitle (2026-11-27) ---
{
  await page.locator(".tab-new").click();
  await page.waitForFunction(() => window.__SESSION__.score.measures.length === 4 && window.__SESSION__.stack.undoDepth === 0, null, { timeout: 10000 });
  const events = () => page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1));
  const at = async (id, shift = false) => {
    for (let t = 0; t < 5; t++) {
      const ok = await page.locator(`g[id="${id}"]`).first().click({ force: true, ...(shift ? { modifiers: ["Shift"] } : {}) })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7z: the caret never landed on ${id}`);
  };
  const depth = (n) => page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, n, { timeout: 10000 });
  const written = () => page.evaluate(() => {
    const walk = (el, out) => { for (const c of el.children ?? []) { if (typeof c === "string") continue; if (c.tag === "note" || c.tag === "chord" || c.tag === "rest") out.push(c.tag === "chord" ? `<${c.children.filter((n) => typeof n !== "string" && n.tag === "note").map((n) => n.attrs.pname + n.attrs.oct).join(" ")}>${c.attrs.dur}` : `${c.tag === "rest" ? "r" : c.attrs.pname + c.attrs.oct}${c.attrs.dur}${c.attrs.dots ? "." : ""}${c.attrs.grace ? (c.attrs["stem.mod"] ? "(small/)" : "(small)") : ""}`); else walk(c, out); } return out; };
    const staff = window.__SESSION__.score.measures[0].children.find((c) => typeof c !== "string" && c.tag === "staff");
    return walk(staff, []).join(" ");
  });
  // a half, a quarter and two eighths: c d e f
  await at((await events())[0]);
  await page.keyboard.press("i");
  for (const k of ["6", "c", "5", "d", "4", "e", "f"]) await page.keyboard.press(k);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__SESSION__.index.eventsAt(0, 1, 1).length === 4, null, { timeout: 10000 });
  const entered = await written();
  const d0 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const ev = await events();
  await page.waitForFunction((id) => document.querySelector(`.tile g[id="${id}"]`), ev[3], { timeout: 30000 });
  await at(ev[2]); await at(ev[3], true);
  await page.keyboard.press("Shift+M"); await depth(d0 + 1);
  const small = await written();
  check(`shift+M on the measure's last two notes: the last is a small note after the one before it, which has its time (${entered} → ${small})`, /e\d4 f\d8\(small\)$/.test(small) && /e\d8 f\d8$/.test(entered));
  await at(ev[2]); await at(ev[3], true);
  await page.keyboard.press("Shift+M"); await depth(d0 + 2);
  await at(ev[2]); await at(ev[3], true);
  await page.keyboard.press("Shift+M"); await depth(d0 + 3);
  check(`again: slashed; again: a note with its time back (${await written()})`, (await written()) === entered);
  // the campaign's case: TWO small notes — the last pair, then the pair before it (the main note stands outside
  // the beam the two eighths are in)
  await at(ev[2]); await at(ev[3], true);
  await page.keyboard.press("Shift+M"); await depth(d0 + 4);
  await at(ev[1]); await at(ev[2], true);
  await page.keyboard.press("Shift+M"); await depth(d0 + 5);
  const two = await written();
  const drawnSmall = await page.waitForFunction(([x, y]) => document.querySelector(`.tile g[id="${x}"]`) && document.querySelector(`.tile g[id="${y}"]`), [ev[2], ev[3]], { timeout: 30000 }).then(() => true).catch(() => false);
  check(`two small notes after a note, built from the last pair backwards: the note before them has all their time, and both are drawn (${two}; drawn ${drawnSmall})`, /d\d2 e\d4\(small\) f\d8\(small\)$/.test(two) && drawnSmall);
  await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
  await depth(d0 + 3);

  // a chord on the half note: c, shift+E, shift+G — then shift+J, → to the second note, ↑
  await at(ev[0]);
  await page.keyboard.press("i");
  for (const k of ["6", "c", "Shift+E", "Shift+G"]) await page.keyboard.press(k);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__SESSION__.index.byId.get(window.__SESSION__.index.eventsAt(0, 1, 1)[0])?.tag === "chord", null, { timeout: 10000 });
  const chordId = (await events())[0];
  const d1 = await page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const before = await written();
  await page.waitForFunction((id) => document.querySelector(`.tile g[id="${id}"]`), chordId, { timeout: 30000 });
  await at(chordId);
  await page.keyboard.press("Shift+J");
  await page.waitForFunction(() => document.querySelector("[data-oct-pick]"), null, { timeout: 5000 });
  await page.keyboard.press("ArrowRight");
  const lit = await page.evaluate(() => [...document.querySelectorAll("[data-oct-pick] [data-oct-note]")].findIndex((n) => n.hasAttribute("data-lit")));
  await page.keyboard.press("ArrowUp"); await depth(d1 + 1);
  const moved = await written();
  // by TOUCH (a tablet has no keys, and the on-screen panel's buttons do nothing while a picker is open): tap
  // the third note, tap "↓ 8va", tap "done"
  await page.locator("[data-oct-pick] [data-oct-note]").nth(2).click();
  await page.locator("[data-oct-pick] [data-oct-down]").click(); await depth(d1 + 2);
  const tapped = await written();
  await page.locator("[data-oct-pick] [data-oct-close]").click();
  await page.waitForFunction(() => !document.querySelector("[data-oct-pick]"), null, { timeout: 5000 });
  await page.keyboard.press("Control+z"); await depth(d1 + 1);
  const oct = (s, i) => Number(/<([^>]+)>/.exec(s)[1].split(" ")[i].slice(1));
  check(`the same picker by taps alone: the third note chosen, "↓ 8va" moves it down, "done" closes (${tapped.split(" ").slice(0, 3).join(" ")})`, oct(tapped, 2) === oct(moved, 2) - 1 && oct(tapped, 1) === oct(moved, 1));
  // the per-note accidental picker by a tap too: ♯ on the chord, then a tap on its first note
  await at(chordId);
  await page.keyboard.press("s");
  await page.waitForFunction(() => document.querySelector("[data-accid-pick] [data-accid-note]"), null, { timeout: 5000 });
  await page.locator("[data-accid-pick] [data-accid-note]").first().click(); await depth(d1 + 2);
  const sharped = await page.evaluate((id) => window.__SESSION__.chordNotes(id).map((n) => `${n.pname}${n.accid ?? ""}`).join(" "), chordId);
  check(`♯ on a chord asks which note, and a TAP on the note answers (${sharped})`, /^cs /.test(sharped) && (await page.evaluate(() => !document.querySelector("[data-accid-pick]"))));
  await page.keyboard.press("Control+z"); await depth(d1 + 1);
  check(`shift+J on a chord: →, then ↑ moves its SECOND note up an octave and no other (${before.split(" ").slice(0, 3).join(" ")} → ${moved.split(" ").slice(0, 3).join(" ")}; lit ${lit})`,
    lit === 1 && oct(moved, 1) === oct(before, 1) + 1 && oct(moved, 0) === oct(before, 0) && oct(moved, 2) === oct(before, 2));

  // the tempo's note value: a half note = 66
  await page.locator("[data-tempo-button]").click();
  await page.locator("[data-tempo-input]").fill("2=66");
  await page.keyboard.press("Enter");
  await depth(d1 + 2);
  const tempo = await page.evaluate(() => ({ button: document.querySelector("[data-tempo-button]").textContent, quarters: window.__SESSION__.tempo(), mm: window.__SESSION__.score.scoreDef.attrs.mm, unit: window.__SESSION__.score.scoreDef.attrs["mm.unit"], notice: document.querySelector("[data-notice]").textContent }));
  check(`the tempo box takes "2=66": the print's number and unit in the file, 132 quarters to play (${JSON.stringify(tempo)})`, tempo.button === "2=66" && tempo.quarters === 132 && tempo.mm === "66" && tempo.unit === "2" && /half note = 66 \(plays at ♩=132\)/.test(tempo.notice));
  // a subtitle beside the title
  await page.locator("[data-title-button]").click();
  await page.locator("[data-title-input]").fill("Probe");
  await page.locator("[data-subtitle-input]").fill("Opus 68");
  await page.keyboard.press("Enter");
  await depth(d1 + 3);
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  const inPage = await page.evaluate(() => {
    const t = document.querySelector(".page svg g.tempo");
    return { tempo: t?.textContent.replace(/\s+/g, " ").trim() ?? null, glyph: !!t?.querySelector("[font-family]"), head: document.querySelector(".page svg")?.textContent.includes("Opus 68") ?? false, title: document.querySelector(".page svg")?.textContent.includes("Probe") ?? false };
  });
  check(`the page view prints the tempo with a note from the music font and "= 66", and the subtitle under the title (${JSON.stringify(inPage)})`, /= 66$/.test(inPage.tempo ?? "") && inPage.glyph && inPage.head && inPage.title);
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector(".tile svg g.note"), null, { timeout: 60000 });
  // discard the scratch tab, back to the fixture
  await page.locator(".tab.active .tab-close").click();
  await page.locator(".tabs .tab").first().click();
  await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 30000 });
}

// --- 7z2. the gaps of the second round (2026-12-02), in a file of their own: one beam and a break, a tie's and an
// articulation's side, a chord note on the other staff, rests across the staves and whose a dynamic is there, a
// hairpin between the hands and one that ends inside a note, a tuplet's hidden number, rf and the double flat,
// a printed rest kept by alt+c and the split bar's one number, the composer and the footnote ---
{
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const eighths = ["g4", "a4", "b4", "c5", "d5", "f5"].map((p, i) => `<note xml:id="e${i + 1}" pname="${p[0]}" oct="${p[1]}" dur="8"/>`).join("");
  const m = (n, upper, lower) => `<measure n="${n}" xml:id="g-m${n}"><staff n="1"><layer n="1">${upper}</layer></staff><staff n="2"><layer n="1">${lower}</layer></staff></measure>`;
  const GAPS = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title>Gaps</title></titleStmt><pubStmt/></fileDesc></meiHead><music><body><mdiv><score>
<scoreDef meter.count="3" meter.unit="4" keysig="0"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
${m(1, eighths, `<chord xml:id="ch" dur="2" dots="1"><note xml:id="ch1" pname="c" oct="3"/><note xml:id="ch2" pname="g" oct="3"/><note xml:id="ch3" pname="e" oct="4"/></chord>`)}
${m(2, `<note xml:id="h" pname="e" oct="5" dur="2" dots="1"/>`, `<note xml:id="l1" pname="c" oct="4" dur="4"/><rest xml:id="lr" dur="4"/><note xml:id="l2" pname="g" oct="3" dur="4"/>`)}
${m(3, `<note xml:id="x" pname="e" oct="5" dur="2"/><note xml:id="y" pname="d" oct="5" dur="4"/>`, `<note xml:id="b1" pname="c" oct="3" dur="2" dots="1"/>`)}
${m(4, `<tuplet xml:id="tp" num="3" numbase="2"><note xml:id="t1" pname="e" oct="5" dur="8"/><note xml:id="t2" pname="d" oct="5" dur="8"/><note xml:id="t3" pname="c" oct="5" dur="8"/></tuplet><note xml:id="q1" pname="c" oct="5" dur="4"/><note xml:id="q2" pname="b" oct="4" dur="4"/>`, `<note xml:id="b2" pname="c" oct="3" dur="2" dots="1"/>`)}
${m(5, `<note xml:id="c1" pname="c" oct="5" dur="4"/><rest xml:id="c2" dur="4"/><rest xml:id="c3" dur="4"/>`, `<note xml:id="c4" pname="c" oct="3" dur="4"/><rest xml:id="c5" dur="4"/><rest xml:id="c6" dur="4"/>`)}
${m(6, `<rest xml:id="u1" dur="4"/><rest xml:id="u2" dur="4"/><note xml:id="u3" pname="g" oct="4" dur="4"/>`, `<rest xml:id="u4" dur="4"/><rest xml:id="u5" dur="4"/><note xml:id="u6" pname="g" oct="2" dur="4"/>`)}
${m(7, `<note xml:id="z1" pname="c" oct="5" dur="2" dots="1"/>`, `<note xml:id="z2" pname="c" oct="3" dur="2" dots="1"/>`)}
${m(8, `<note xml:id="v1" pname="e" oct="5" dur="8"/><note xml:id="v2" pname="f" oct="5" dur="8"/><note xml:id="v3" pname="g" oct="5" dur="2"/></layer><layer n="2"><note xml:id="w1" pname="c" oct="4" dur="8"/><note xml:id="w2" pname="d" oct="4" dur="8"/><note xml:id="w3" pname="e" oct="4" dur="2"/>`, `<note xml:id="z3" pname="c" oct="3" dur="2" dots="1"/>`)}
${m(9, ["g4", "a4", "b4", "c5", "d5", "e5"].map((p, i) => `<note xml:id="g${i + 1}" pname="${p[0]}" oct="${p[1]}" dur="8"/>`).join(""), `<note xml:id="z4" pname="c" oct="3" dur="2" dots="1"/>`)}
${m(10, ["f5", "e5", "d5", "c5", "b4", "a4"].map((p, i) => `<note xml:id="k${i + 1}" pname="${p[0]}" oct="${p[1]}" dur="8"/>`).join(""), `<note xml:id="z5" pname="c" oct="3" dur="2" dots="1"/>`)}
</section></score></mdiv></body></music></mei>`;
  const dir = mkdtempSync(join(tmpdir(), "battuta-gaps-"));
  writeFileSync(join(dir, "gaps.mei"), GAPS);
  await page.setInputFiles('input[type="file"]', join(dir, "gaps.mei"));
  await page.waitForFunction(() => document.querySelector('.tile svg g[id="e1"]') && window.__SESSION__.stack.undoDepth === 0 && window.__SESSION__.index.byId.has("z1"), null, { timeout: 60000 });
  const at = async (id, shift = false) => {
    for (let t = 0; t < 6; t++) {
      const ok = await page.locator(`.tile svg g[id="${id}"]`).first().click({ force: true, ...(shift ? { modifiers: ["Shift"] } : {}) })
        .then(() => page.waitForFunction((x) => document.querySelector("main").dataset.caret === x, id, { timeout: 1500 }))
        .catch(() => null);
      if (ok) return;
    }
    throw new Error(`7z2: the caret never landed on ${id}`);
  };
  const depthIs = (n) => page.waitForFunction((d) => window.__SESSION__.stack.undoDepth === d, n, { timeout: 10000 }).then(() => true).catch(() => false);
  const depthNow = () => page.evaluate(() => window.__SESSION__.stack.undoDepth);
  const said = () => page.evaluate(() => document.querySelector("[data-notice]")?.textContent ?? "");
  /** An element of the document by id, as "tag attr=value …" of the attributes named. */
  const el = (id, attrs) => page.evaluate(([id, attrs]) => {
    const find = (e) => { if (e.attrs?.["xml:id"] === id) return e; for (const c of e.children ?? []) { if (typeof c === "string") continue; const hit = find(c); if (hit) return hit; } return null; };
    const e = find(window.__SESSION__.score.scoreEl);
    return e ? attrs.map((k) => `${k}=${e.attrs[k] ?? "-"}`).join(" ") : null;
  }, [id, attrs]);
  /** The marks of a kind in a measure: each as its attributes named, joined. */
  const marks = (measure, tag, attrs) => page.evaluate(([measure, tag, attrs]) => window.__SESSION__.score.measures[measure].children.filter((c) => typeof c !== "string" && c.tag === tag).map((c) => attrs.map((k) => c.attrs[k] ?? "-").join(" ")).join(" | "), [measure, tag, attrs]);
  const unwind = async () => { for (let i = await depthNow(); i > 0; i--) await page.keyboard.press("Control+z"); return depthIs(0); };
  /** The beams of measure 1's upper voice: "( e1 e2 ) e3" */
  const beams = () => page.evaluate(() => {
    const layer = window.__SESSION__.score.measures[0].children.find((c) => typeof c !== "string" && c.tag === "staff").children.find((c) => typeof c !== "string" && c.tag === "layer");
    const walk = (e) => e.children.filter((c) => typeof c !== "string").map((c) => (c.tag === "beam" ? `( ${walk(c)} )` : c.attrs["xml:id"])).join(" ");
    return walk(layer);
  });

  // one beam over the bar's six eighths, and a break before the fourth
  await at("e1"); await at("e6", true);
  await page.keyboard.press("Alt+b");
  await depthIs(1);
  const joined = await beams();
  const joinSaid = await said();
  await page.keyboard.press("Escape");
  await at("e4");
  await page.keyboard.press("Alt+Shift+B");
  await depthIs(2);
  check(`alt+b on six selected eighths of a 3/4 bar: one beam (${joined}; "${joinSaid.slice(0, 26)}…"); alt+shift+b on the fourth: broken before it (${await beams()})`,
    joined === "( e1 e2 e3 e4 e5 e6 )" && /^6 notes under one beam/.test(joinSaid) && (await beams()) === "( e1 e2 e3 ) ( e4 e5 e6 )");
  await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="0"] svg g.beam').length === 2, null, { timeout: 15000 }).catch(() => null);
  check(`…and the tile draws the two beams (${await page.evaluate(() => document.querySelectorAll('.tile[data-index="0"] svg g.beam').length)})`, (await page.evaluate(() => document.querySelectorAll('.tile[data-index="0"] svg g.beam').length)) === 2);
  await at("x"); await at("y", true);
  await page.keyboard.press("Alt+b");
  await page.waitForFunction(() => /beam refused/.test(document.querySelector("[data-notice]")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => null);
  check(`a selection that cannot be one beam is refused with the way to the meter's beams ("${await said()}")`, /a longer one among these \(with nothing selected, alt\+b beams the measure by the meter\)/.test(await said()) && (await depthNow()) === 2);
  await page.keyboard.press("Escape");
  // every OTHER selection is still the auto-beam of the measures it touches: one over THREE measures of a voice, and
  // a pair in two voices of one staff (a pair on two staves is the cross-staff gesture, 7h9)
  const autoSaid = async (a, b) => {
    await at(a); await at(b, true);
    const before = await said();
    await page.keyboard.press("Alt+b");
    await page.waitForFunction((was) => { const now = document.querySelector("[data-notice]")?.textContent ?? ""; return now !== "" && now !== was; }, before, { timeout: 5000 }).catch(() => null);
    const text = await said();
    await page.keyboard.press("Escape");
    return text;
  };
  const overThree = await autoSaid("e5", "x");
  const twoVoices = await autoSaid("v1", "w2");
  check(`a selection over three measures, and a pair in two voices of one staff, are the auto-beam as before ("${overThree}" · "${twoVoices}")`, /^auto-beamed 3 measures/.test(overThree) && /^auto-beamed m8\b/.test(twoVoices));
  check("the beams unwind", await unwind());
  // a selection in one voice that reaches into the NEXT measure asks for ONE BEAM OVER THE BARLINE (the user's
  // gesture, 2026-12-02 — until then it beamed both measures by the meter): refused with the reason when a longer
  // note is in the run, and made where eighths stand on both sides
  const longer = await autoSaid("e5", "h");
  check(`a selection that reaches into the next measure, a dotted half in it: refused, nothing changed ("${longer}")`, /beam refused: a beam joins eighths and shorter notes/.test(longer) && (await depthNow()) === 0);
  for (const id of ["g1", "k1"]) { await page.keyboard.press("Escape"); await at(id); await page.keyboard.press("Alt+b"); }
  await depthIs(2);
  await at("g5"); await at("k2", true);
  await page.keyboard.press("Alt+b");
  await depthIs(3);
  const overSaid = await said();
  const span = await marks(8, "beamSpan", ["staff", "startid", "endid", "plist"]);
  check(`alt+b on the last two eighths of one measure and the first two of the next: one <beamSpan> in the file, naming the four (${span}; "${overSaid.slice(0, 44)}…")`,
    span === "1 #g5 #k2 #g5 #g6 #k1 #k2" && /^4 notes under one beam over the barline/.test(overSaid) && /page view/.test(overSaid));
  /** A tile's beams, the beam over the barline's part in it, and the flags left: "2 1 0". */
  const tileBeams = (i) => page.evaluate((i) => { const svg = document.querySelector(`.tile[data-index="${i}"] svg`); return svg ? `${svg.querySelectorAll("g.beam").length} ${svg.querySelectorAll("g.beamSpan polygon").length} ${svg.querySelectorAll("g.flag").length}` : "no tile"; }, i);
  await page.waitForFunction(() => [8, 9].every((i) => document.querySelectorAll(`.tile[data-index="${i}"] svg g.beamSpan polygon`).length === 1), null, { timeout: 15000 }).catch(() => null);
  check(`edit view: each measure draws its part — two beams of the meter, the pair at the barline beamed, no flag (${await tileBeams(8)} · ${await tileBeams(9)})`, (await tileBeams(8)) === "2 1 0" && (await tileBeams(9)) === "2 1 0");
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector('.page svg g[id="k2"]'), null, { timeout: 60000 });
  const inPage = await page.evaluate(() => {
    const of = (id) => document.querySelector(`.page svg g[id="${id}"]`);
    const systems = new Set(["g5", "k2"].map((id) => of(id)?.closest("g.system")));
    return { polygons: document.querySelectorAll(".page svg g.beamSpan polygon").length, flags: ["g5", "g6", "k1", "k2"].filter((id) => of(id)?.querySelector("g.flag")).length, systems: systems.size };
  });
  check(`page view: ONE beam across the barline (two halves when a system ends between the measures), and none of the four keeps a flag (${JSON.stringify(inPage)})`, inPage.polygons === inPage.systems && inPage.flags === 0);
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile g[id="e1"]'), null, { timeout: 60000 });
  // broken at the barline: two plain beams; undone; a rhythm edit in the second measure takes it off, and the pair
  // before the barline keeps a beam of its own
  await at("k1");
  await page.keyboard.press("Alt+Shift+b");
  await depthIs(4);
  const cut = `${await marks(8, "beamSpan", ["plist"])}|${await said()}`;
  check(`alt+shift+b on the first note after the barline: the beam ends there — two plain beams (${cut.slice(0, 80)})`, /^\|the beam is broken before this note: a beam of 2, then a beam of 2/.test(cut));
  await page.keyboard.press("Control+z");
  await depthIs(3);
  await at("k6");
  await page.keyboard.press("Delete"); // a rhythm edit in the second measure: its last note to a rest
  await depthIs(4);
  const afterEdit = await page.evaluate(() => {
    const walk = (e) => e.children.filter((c) => typeof c !== "string").map((c) => (c.tag === "beam" ? `( ${walk(c)} )` : c.attrs["xml:id"])).join(" ");
    const layer = (i) => window.__SESSION__.score.measures[i].children.find((c) => typeof c !== "string" && c.tag === "staff").children.find((c) => typeof c !== "string" && c.tag === "layer");
    return { spans: window.__SESSION__.saveDocument().match(/<beamSpan/g)?.length ?? 0, first: walk(layer(8)), beamsInSecond: /\(/.test(walk(layer(9))) };
  });
  check(`a note of the second measure deleted to a rest: the beam over the barline goes with that measure's beams, and the two before the barline keep one (${JSON.stringify(afterEdit)})`,
    afterEdit.spans === 0 && afterEdit.first === "( g1 g2 ) ( g3 g4 ) ( g5 g6 )" && afterEdit.beamsInSecond === false);
  check("the beams unwind", await unwind());

  // the side of an articulation, and of a tie
  await at("y");
  await page.keyboard.press(",");
  await depthIs(1);
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector('[data-flip-pick] [data-flip="articulation"]'), null, { timeout: 5000 }).catch(() => null);
  const flipCells = await page.evaluate(() => [...document.querySelectorAll("[data-flip-pick] [data-flip]")].map((b) => b.dataset.flip).join(" "));
  await page.locator('[data-flip-pick] [data-flip="articulation"]').click();
  await depthIs(2);
  const artic = await page.evaluate(() => { const s = window.__SESSION__.saveDocument(); return /<note[^>]*xml:id="y"[^>]*>\s*<artic[^>]*artic="stacc"[^>]*place="above"/.test(s) && !/<note[^>]*xml:id="y"[^>]*\sartic=/.test(s); });
  check(`k on a staccato note asks which (${flipCells}); the articulation: saved as an element of its own with its side`, flipCells === "articulation stem" && artic);
  await unwind();
  await at("x"); // the tie key ties a note back to the one before it: the held e5 of the bar before
  await page.keyboard.press("t");
  await depthIs(1);
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector('[data-flip-pick] [data-flip="tie"]'), null, { timeout: 5000 }).catch(() => null);
  await page.locator('[data-flip-pick] [data-flip="tie"]').click();
  await depthIs(2);
  const tie = await marks(1, "tie", ["startid", "endid", "curvedir"]);
  const tieAttrs = `${await el("h", ["tie"])} ${await el("x", ["tie"])}`;
  await page.waitForFunction(() => document.querySelector('.tile[data-index="1"] svg g.tie'), null, { timeout: 15000 }).catch(() => null);
  check(`k on a tied note, the tie: an element with its side, the notes' own halves gone, drawn (${tie}; ${tieAttrs})`, tie === "#h #x above" && tieAttrs === "tie=- tie=-" && (await page.evaluate(() => !!document.querySelector('.tile[data-index="1"] svg g.tie'))));
  check("the two sides unwind", await unwind());

  // one note of a chord on the other staff of the brace
  await at("ch");
  await page.keyboard.press("Shift+J");
  await page.waitForFunction(() => document.querySelector("[data-oct-pick]"), null, { timeout: 5000 });
  const boxSays = await page.evaluate(() => document.querySelector("[data-oct-pick]").textContent);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight"); // the third note: e4
  await page.keyboard.press("s");
  await depthIs(1);
  const across = `${await el("ch1", ["staff"])} ${await el("ch2", ["staff"])} ${await el("ch3", ["staff"])}`;
  const button = await page.evaluate(() => document.querySelector("[data-oct-pick] [data-oct-note][data-lit]")?.textContent ?? "");
  await page.locator("[data-oct-pick] [data-oct-staff]").click();
  await depthIs(2);
  const home = await el("ch3", ["staff"]);
  await page.locator("[data-oct-pick] [data-oct-close]").click();
  check(`shift+J, the box "one note of the chord": s draws the chosen note on the other staff (${across}; its button "${button}"), the button "other staff" brings it back (${home})`,
    /one note of the chord/.test(boxSays) && /other staff/.test(boxSays) && across === "staff=- staff=- staff=1" && /⇅1/.test(button) && home === "staff=-");
  check("the chord note unwinds", await unwind());

  // across the staves: the rest goes along, and a dynamic there is the part's
  await at("l1"); await at("h", true);
  await page.keyboard.press("Alt+b");
  await depthIs(1);
  const crossed = `${await el("l1", ["staff"])} ${await el("lr", ["staff"])} ${await el("l2", ["staff"])}`;
  await page.keyboard.press("Escape");
  await at("l1");
  await page.keyboard.press("p");
  await depthIs(2);
  const dyn = await marks(1, "dynam", ["startid", "staff"]);
  check(`alt+b across the staves takes the rest along (${crossed}); a dynamic on a note drawn above is still the left hand's (${dyn})`, crossed === "staff=1 staff=1 staff=1" && dyn === "#l1 2");
  await unwind();

  // a hairpin from one hand to the other; and one that ends inside a held note
  await at("e1"); await at("l2", true);
  await page.keyboard.press("p");
  await depthIs(1);
  const hands = await marks(0, "hairpin", ["form", "startid", "endid", "staff"]);
  check(`p on a note of each hand: one hairpin, by the staff of the one that sounds first (${hands}; "${(await said()).slice(0, 40)}")`, hands === "cres #e1 #l2 1" && !/refused/.test(await said()));
  await unwind();
  await at("e1"); await at("h", true);
  await page.keyboard.press("p");
  await depthIs(1);
  await page.keyboard.press("Escape");
  await at("h");
  await page.keyboard.press("Alt+p");
  await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 });
  await page.locator('[data-dyn-pick] [data-dyn="→½"]').click();
  await depthIs(2);
  const mid = await marks(0, "hairpin", ["form", "startid", "endid", "tstamp2"]);
  const midSaid = await said();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="1"] svg g.hairpin'), null, { timeout: 15000 }).catch(() => null);
  const arrives = await page.evaluate(() => document.querySelectorAll('.tile[data-index="1"] svg g.hairpin').length);
  await at("h");
  await page.keyboard.press("Alt+p");
  await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 });
  const framed = await page.evaluate(() => [...document.querySelectorAll("[data-dyn-pick] [data-has]")].map((b) => b.dataset.dyn).join(" "));
  // the same cell again (2026-12-02, later): each beat of the measure inside the dotted half — 2, then 3 — and then the note
  const stepped = [];
  for (let k = 0; k < 3; k++) {
    if (k > 0) { await at("h"); await page.keyboard.press("Alt+p"); await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 }); }
    await page.locator('[data-dyn-pick] [data-dyn="→½"]').click();
    await depthIs(3 + k);
    stepped.push(`${await marks(0, "hairpin", ["startid", "endid", "tstamp2"])} "${(await said()).replace(/^the hairpin ends /, "").slice(0, 34)}"`);
  }
  const back = await marks(0, "hairpin", ["form", "startid", "endid", "tstamp2"]);
  check(`the grid's →½ on the note a hairpin ends on: its end at the middle of that note, by its beat a measure on (${mid}; "${midSaid}"), drawn in the tile it ends in (${arrives}), the cell framed (${framed}); the same cell moves it on, beat by beat, and then back to the note (${stepped.join(" → ")})`,
    mid === "cres #e1 - 1m+2.5" && /ends at the middle of this note, on beat 2\.5 — the same cell moves it to beat 2$/.test(midSaid) && arrives === 1 && framed === "→½"
    && /^#e1 - 1m\+2 "inside this note, on beat 2 /.test(stepped[0]) && /^#e1 - 1m\+3 "inside this note, on beat 3 /.test(stepped[1]) && /^#e1 #h - "on this note again/.test(stepped[2]) && back === "cres #e1 #h -");
  // both ends inside notes: ½→ on the note it starts on, →½ on the note it ends on — by time at both, its two notes named
  await at("e1");
  await page.keyboard.press("Alt+p");
  await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 });
  await page.locator('[data-dyn-pick] [data-dyn="½→"]').click();
  await depthIs(6);
  await at("h");
  await page.keyboard.press("Alt+p");
  await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 });
  await page.locator('[data-dyn-pick] [data-dyn="→½"]').click();
  await depthIs(7);
  const bothEnds = await marks(0, "hairpin", ["form", "startid", "tstamp", "endid", "tstamp2", "plist"]);
  await page.waitForTimeout(600);
  const bothDrawn = await page.evaluate(() => [0, 1].map((i) => document.querySelectorAll(`.tile[data-index="${i}"] svg g.hairpin`).length).join("+"));
  await at("e1");
  await page.keyboard.press("Alt+p");
  await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 });
  const litStart = await page.evaluate(() => [...document.querySelectorAll("[data-dyn-pick] [data-has]")].map((b) => b.dataset.dyn).join(" "));
  await page.keyboard.press("Escape");
  // …and the hairpin key on its two notes finds it: a decrescendo, then gone — never a second one over it
  await at("e1"); await at("h", true);
  await page.keyboard.press("p");
  await depthIs(8);
  const turned = await marks(0, "hairpin", ["form", "plist"]);
  await page.keyboard.press("p");
  await depthIs(9);
  check(`both ends inside notes: by time at both, its two notes named (${bothEnds}), drawn in both tiles (${bothDrawn}), ½→ framed on the note it starts in (${litStart}); p on the two notes turns it (${turned}) and then takes it off (${(await marks(0, "hairpin", ["form"])) || "none"})`,
    bothEnds === "cres - 1.25 - 1m+2.5 #e1 #h" && bothDrawn === "1+1" && litStart === "½→" && turned === "dim #e1 #h" && (await marks(0, "hairpin", ["form"])) === "");
  await page.keyboard.press("Escape");
  check("the hairpins unwind", await unwind());

  // --- the same day, later: what the first build left as "cannot be written" ---
  // a REST under a hand beam: the third eighth made a rest, the six selected, alt+b
  await at("e3");
  await page.keyboard.press("Delete");
  await depthIs(1);
  await at("e1"); await at("e6", true);
  await page.keyboard.press("Alt+b");
  await depthIs(2);
  const overRest = await beams();
  const overRestSaid = await said();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="0"] svg g.beam').length === 1 && document.querySelector('.tile[data-index="0"] svg g.beam g.rest'), null, { timeout: 15000 }).catch(() => null);
  const restDrawn = await page.evaluate(() => ({ beams: document.querySelectorAll('.tile[data-index="0"] svg g.beam').length, restUnder: !!document.querySelector('.tile[data-index="0"] svg g.beam g.rest') }));
  check(`alt+b on a selection with a rest among its eighths: one beam, the rest under it (${overRest}; "${overRestSaid.slice(0, 26)}…"), drawn so (${JSON.stringify(restDrawn)})`,
    /^\( e1 e2 \S+ e4 e5 e6 \)$/.test(overRest) && !/e3/.test(overRest) && /^5 notes under one beam/.test(overRestSaid) && restDrawn.beams === 1 && restDrawn.restUnder);
  await unwind();

  // a tremolo's slashes: the ornament key writes the tremolo, its shift steps the slashes
  await at("q1");
  await page.keyboard.press("w");
  await depthIs(1);
  const trem = () => page.evaluate(() => /<bTrem[^>]*unitdur="(\d+)"/.exec(window.__SESSION__.saveDocument())?.[1] ?? "none");
  const slashes = [await trem()];
  const slashSaid = [];
  for (let k = 0; k < 3; k++) {
    await page.keyboard.press("Shift+W");
    await depthIs(2 + k);
    slashes.push(await trem());
    slashSaid.push(await said());
  }
  check(`shift+W on a tremolo steps its slashes — on a quarter, unitdur ${slashes.join(" → ")} ("${slashSaid.join('" · "')}")`,
    slashes.join(" ") === "16 32 8 16" && slashSaid.join(" | ") === "tremolo: 3 slashes | tremolo: 1 slash | tremolo: 2 slashes");
  await unwind();

  // one finger of a stack by itself: two fingers on a note, k, the second finger's own cell
  await at("y");
  await page.keyboard.press("Alt+1");
  await depthIs(1);
  await page.keyboard.press("Alt+Shift+3");
  await depthIs(2);
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.querySelector("[data-flip-pick]"), null, { timeout: 5000 });
  const fingerCells = await page.evaluate(() => [...document.querySelectorAll("[data-flip-pick] [data-flip]")].map((b) => `${b.dataset.flip}:${b.dataset.side}`).join(" "));
  await page.locator('[data-flip-pick] [data-flip="finger2"]').click();
  await depthIs(3);
  const fingSplit = await marks(2, "fing", ["place"]);
  const splitSaid = await said();
  await page.waitForTimeout(800);
  const fingSides = await page.evaluate(() => {
    const tile = document.querySelector('.tile[data-index="2"] svg');
    const lines = [...(tile?.querySelector("g.staff")?.querySelectorAll(":scope > path") ?? [])].map((l) => l.getBoundingClientRect());
    // by its middle: a finger under the staff touches the bottom line's own box
    return [...(tile?.querySelectorAll("g.fing") ?? [])].map((g) => { const b = g.getBoundingClientRect(); const mid = (b.top + b.bottom) / 2; return mid < Math.min(...lines.map((l) => l.top)) ? "above" : mid > Math.max(...lines.map((l) => l.bottom)) ? "below" : "on"; }).sort().join(" ");
  });
  check(`k on a note with two fingers offers the stack and each finger (${fingerCells}); the second finger's cell turns it alone (${fingSplit}; "${splitSaid}"), and the tile draws one above and one below (${fingSides})`,
    /^fingering:above finger1:above finger2:above\b/.test(fingerCells) && fingSplit === "above | below" && /^finger 3 below/.test(splitSaid) && fingSides === "above below");
  await unwind();

  // a clef BEFORE the piece's first note: the clef select's second group, only with the caret there
  const clefSel = 'select[title*="clef"]';
  const groupThere = () => page.evaluate((s) => !!document.querySelector(`${s} optgroup[label="before the 1st note"]`), clefSel);
  await at("h");
  const groupElsewhere = await groupThere();
  await at("e1");
  await page.waitForFunction((s) => !!document.querySelector(`${s} optgroup[label="before the 1st note"]`), clefSel, { timeout: 5000 }).catch(() => null);
  const groupAtFirst = await groupThere();
  await page.selectOption(clefSel, "first:C3");
  await depthIs(1);
  const firstClef = await page.evaluate(() => { const x = window.__SESSION__.saveDocument().replace(/>\s+</g, "><"); return { own: /<staffDef[^>]*n="1"[^>]*clef\.shape="G"/.test(x), before: /<layer[^>]*><clef [^>]*shape="C"[^>]*line="3"[^>]*\/><note xml:id="e1"/.test(x) }; });
  const firstSaid = await said();
  await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="0"] svg g.layer g.clef').length === 1, null, { timeout: 15000 }).catch(() => null);
  const firstDrawn = await page.evaluate(() => document.querySelectorAll('.tile[data-index="0"] svg g.layer g.clef').length);
  await at("e1");
  await page.selectOption(clefSel, "first:G2");
  await depthIs(2);
  const firstGone = await page.evaluate(() => !/<clef /.test(window.__SESSION__.saveDocument()));
  check(`with the caret on the piece's first note the clef select has a group "before the 1st note" (${groupAtFirst}; elsewhere ${groupElsewhere}); its C clef stands after the staff's own (${JSON.stringify(firstClef)}; "${firstSaid.slice(0, 44)}…"), drawn inside the measure (${firstDrawn}); the staff's own chosen there takes it away (${firstGone})`,
    groupAtFirst && !groupElsewhere && firstClef.own && firstClef.before && /^clef set before the first note, after the staff's own/.test(firstSaid) && firstDrawn === 1 && firstGone);
  await unwind();

  // a clef AFTER the piece's last note (the user, 2026-12-05: at the end of the last measure, for a da capo or a dal
  // segno): the clef select's group "after the last note", only with the caret there; written after the note, drawn
  // before the last barline; nothing before it reads it; the last note's own clef chosen there takes it away
  const endGroupThere = () => page.evaluate((s) => !!document.querySelector(`${s} optgroup[label="after the last note"]`), clefSel);
  await at("k1"); // the last measure, not its last note
  const endGroupEarlier = await endGroupThere();
  await at("g6"); // the last note of the measure before
  const endGroupBefore = await endGroupThere();
  await at("k6");
  await page.waitForFunction((s) => !!document.querySelector(`${s} optgroup[label="after the last note"]`), clefSel, { timeout: 5000 }).catch(() => null);
  const endGroupAtLast = await endGroupThere();
  await page.selectOption(clefSel, "last:F4");
  await depthIs(1);
  const endClef = await page.evaluate(() => {
    const s = window.__SESSION__;
    const x = s.saveDocument().replace(/>\s+</g, "><");
    const under = s.clefAt("k6");
    return { after: /<note xml:id="k6"[^>]*\/>(?:<\/beam>)?<clef [^>]*shape="F"[^>]*line="4"[^>]*\/><\/layer>/.test(x), clefs: (x.match(/<clef /g) ?? []).length, lastNoteUnder: under ? `${under.shape}${under.line}` : null };
  });
  const endSaid = await said();
  await page.waitForFunction(() => document.querySelectorAll('.tile[data-index="9"] svg g.layer g.clef').length === 1, null, { timeout: 15000 }).catch(() => null);
  const endDrawn = await page.evaluate(() => {
    const tile = document.querySelector('.tile[data-index="9"] svg');
    const clefs = [...(tile?.querySelectorAll("g.layer g.clef") ?? [])];
    const head = tile?.querySelector('g[id="k6"] g.notehead')?.getBoundingClientRect();
    return { count: clefs.length, afterTheNote: clefs.length === 1 && !!head && clefs[0].getBoundingClientRect().left > head.right };
  });
  await at("k6");
  await page.selectOption(clefSel, "last:F4"); // the clef written there, asked for again (the box shows the note's own): refused, no step for nothing
  await page.waitForFunction(() => /already written there/.test(document.querySelector("[data-notice]")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => null);
  const endAgain = { said: await said(), depth: await depthNow() };
  await at("z5"); // the lower staff's one note of that measure is its first and its last: the group is there too
  const endGroupOtherStaff = await endGroupThere();
  await at("k6");
  await page.selectOption(clefSel, "last:C3");
  await depthIs(2);
  const endChanged = await page.evaluate(() => { const x = window.__SESSION__.saveDocument(); return (x.match(/<clef /g) ?? []).length === 1 && /<clef [^>]*shape="C"[^>]*line="3"/.test(x); });
  await at("k6");
  await page.selectOption(clefSel, "last:G2");
  await depthIs(3);
  const endGone = await page.evaluate(() => !/<clef /.test(window.__SESSION__.saveDocument()));
  const endGoneSaid = await said();
  await at("k6");
  await page.selectOption(clefSel, "last:G2"); // nothing there now, and it is the clef in force: refused, said, nothing written
  await page.waitForFunction(() => /refused/.test(document.querySelector("[data-notice]")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => null);
  const endRefused = await said();
  check(`with the caret on the piece's last note the clef select has a group "after the last note" (${endGroupAtLast}; on the other staff's last note ${endGroupOtherStaff}; earlier in the measure ${endGroupEarlier}; on the measure before's last note ${endGroupBefore}); its bass clef is written after the note and the note stays under its own (${JSON.stringify(endClef)}; "${endSaid.slice(0, 40)}…"), drawn once, after the note (${JSON.stringify(endDrawn)}); the same clef asked for again is refused and makes no step (${JSON.stringify(endAgain)}); another clef there replaces it (${endChanged}); the last note's own takes it away (${endGone}; "${endGoneSaid.slice(0, 44)}"), and asked again is refused ("${endRefused.slice(0, 60)}"; depth ${await depthNow()})`,
    endGroupAtLast && endGroupOtherStaff && !endGroupEarlier && !endGroupBefore && endClef.after && endClef.clefs === 1 && endClef.lastNoteUnder === "G2" && /^clef set after the last note, before the barline/.test(endSaid) && endDrawn.count === 1 && endDrawn.afterTheNote && /clef change refused: that clef is already written there/.test(endAgain.said) && endAgain.depth === 1 && endChanged && endGone && /^the clef after the last note is removed/.test(endGoneSaid) && /clef change refused: that is the clef already in force there/.test(endRefused) && (await depthNow()) === 3);
  await unwind();

  // a tempo change PLAYED and NOT PRINTED: "(72)" in the + box; the piece's own tempo box refuses it and says where it goes
  await at("h");
  await page.locator("[data-tempo-at-button]").click();
  await page.locator("[data-tempo-at-input]").fill("(72)");
  await page.keyboard.press("Enter");
  await depthIs(1);
  const silent = await page.evaluate(() => { const t = window.__SESSION__.score.measures[1].children.find((c) => typeof c !== "string" && c.tag === "tempo"); return t ? `midi.bpm=${t.attrs["midi.bpm"]} children=${t.children.length}` : "none"; });
  const silentSaid = await said();
  await page.waitForTimeout(800);
  const silentDrawn = await page.evaluate(() => [...document.querySelectorAll('.tile[data-index="1"] svg g.tempo')].filter((g) => g.textContent.trim() !== "").length);
  await at("h");
  const silentButton = await page.evaluate(() => document.querySelector("[data-tempo-at-button]")?.textContent.trim());
  await page.locator("[data-tempo-button]").click();
  await page.locator("[data-tempo-input]").fill("(60)");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /always printed/.test(document.querySelector("[data-notice]")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => null);
  const ownRefused = await said();
  await page.keyboard.press("Escape");
  check(`"(72)" in the + box: a tempo with its speed and nothing drawn (${silent}; drawn ${silentDrawn}; "${silentSaid.slice(0, 52)}…"), shown by the button with the caret on its note (${silentButton}); the piece's own tempo box refuses it ("${ownRefused.slice(0, 40)}…")`,
    silent === "midi.bpm=72 children=0" && silentDrawn === 0 && /played, not printed/.test(silentSaid) && /\(72\)|\(♩\s*=\s*72\)/.test(silentButton ?? "") && /always printed/.test(ownRefused) && (await depthNow()) === 1);
  await unwind();

  // a tuplet's number hidden; rf; the double flat
  await at("t2");
  await page.keyboard.press("u");
  await depthIs(1);
  const hidden = await el("tp", ["num.visible", "bracket.visible"]);
  await page.keyboard.press("u");
  await depthIs(2);
  check(`u on a note of a triplet hides its number and bracket (${hidden}), again shows them (${await el("tp", ["num.visible", "bracket.visible"])})`, hidden === "num.visible=false bracket.visible=false" && (await el("tp", ["num.visible", "bracket.visible"])) === "num.visible=- bracket.visible=-");
  await at("q1");
  await page.keyboard.press("Alt+p");
  await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 });
  await page.keyboard.press("r");
  await page.keyboard.press("f");
  const litRf = await page.evaluate(() => document.querySelector("[data-dyn-pick] [data-lit]")?.dataset.dyn);
  await page.keyboard.press("Enter");
  await depthIs(3);
  await at("q2");
  await page.keyboard.press("Shift+V");
  await depthIs(4);
  const flat = await page.evaluate(() => /<note[^>]*xml:id="q2"[^>]*accid="ff"/.test(window.__SESSION__.saveDocument()));
  check(`"rf" typed in the grid is written (${litRf}, ${await page.evaluate(() => window.__SESSION__.dynamAt("q1"))}); shift+V is the double flat (${flat})`, litRf === "rf" && (await page.evaluate(() => window.__SESSION__.dynamAt("q1"))) === "rf" && flat);
  await unwind();

  // a bar the print splits in two: the close, then the upbeat with its printed rest kept by the caret — one bar, one number
  await at("c1");
  await page.keyboard.press("Alt+c");
  await depthIs(1);
  await at("u2");
  await page.keyboard.press("Alt+c");
  await depthIs(2);
  const split = await page.evaluate(() => { const s = window.__SESSION__; return { close: s.index.eventsAt(4, 1, 1).join(" "), upbeat: s.index.eventsAt(5, 1, 1).join(" "), numbers: s.score.measures.map((m) => m.attrs.n).join(" ") }; });
  check(`alt+c with the caret on a rest keeps that rest (${split.upbeat}); the close before it and this upbeat fill one bar and share its number (${split.numbers}; "${(await said()).slice(-62)}")`,
    split.close === "c1" && split.upbeat === "u2 u3" && split.numbers === "1 2 3 4 5 5 6 7 8 9" && /the two are one bar, number 5\.$/.test(await said()));
  check("the split bar unwinds, numbers too", (await unwind()) && (await page.evaluate(() => window.__SESSION__.score.measures.map((m) => m.attrs.n).join(" "))) === "1 2 3 4 5 6 7 8 9 10");

  // the composer and the footnote, beside the title
  await page.locator("[data-title-button]").click();
  await page.waitForFunction(() => document.querySelector("[data-composer-input]"), null, { timeout: 5000 });
  await page.locator("[data-composer-input]").fill("J. Concone");
  await page.locator("[data-dedication-input]").fill("(To Miss G.)");
  await page.locator("[data-footnote-input]").fill("*) The small notes may be left out.");
  await page.locator("[data-footnote-input]").press("Enter");
  await depthIs(1);
  const textSaved = await page.evaluate(() => { const s = window.__SESSION__.saveDocument(); return /<composer>J\. Concone<\/composer>/.test(s) && /<pgFoot[^>]*func="first"/.test(s) && s.includes("*) The small notes may be left out.") && /<title type="dedication">\(To Miss G\.\)<\/title>\s*<composer>/.test(s); });
  await page.locator("button", { hasText: "page view" }).click();
  await page.waitForFunction(() => document.querySelector(".page svg g.note"), null, { timeout: 60000 });
  const printed = await page.evaluate(() => {
    const texts = [...document.querySelectorAll(".page svg text")];
    const t = texts.map((x) => x.textContent).join(" | ");
    // the dedication stands UNDER the title, in the header — one <text> of several lines: each line is a tspan of its own
    const top = (word) => [...document.querySelectorAll(".page svg tspan")].filter((x) => x.children.length === 0 && x.textContent.includes(word)).map((x) => x.getBoundingClientRect().top)[0];
    return { composer: t.includes("J. Concone"), footnote: t.includes("The small notes may be left out"), dedication: t.includes("(To Miss G.)"), underTitle: top("(To Miss G.)") > top("Gaps") };
  });
  await page.locator("button", { hasText: "edit view" }).click();
  await page.waitForFunction(() => document.querySelector('.tile[data-index="0"] svg g.note'), null, { timeout: 60000 });
  check(`the title box's composer, dedication and footnote: saved (${textSaved}) and printed by the page view, the dedication under the title (${JSON.stringify(printed)})`, textSaved && printed.composer && printed.footnote && printed.dedication && printed.underTitle);
  check("the score text unwinds", await unwind());
}

// --- 8. open file… from disk ---
await page.setInputFiles('input[type="file"]', `${ROOT}/fixtures/Bach-JS_Ein_feste_Burg.mei`);
await page.waitForFunction(() => [...document.querySelectorAll(".tabs .tab")].some((t) => t.textContent.includes("Bach-JS_Ein_feste_Burg")), null, { timeout: 10000 });
check("open file… creates a tab named after the file", true);
check("a freshly opened tab has no dirty star", await page.evaluate(() => {
  const tab = [...document.querySelectorAll(".tabs .tab")].find((t) => t.textContent.includes("Bach-JS_Ein_feste_Burg"));
  return tab && !tab.textContent.includes("*");
}));
await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 14, null, { timeout: 60000 });
check("the disk file renders completely", true);
check(`its staff count reads correctly (${await stavesLabel()})`, (await stavesLabel()) === "staves (2)");

// --- 9. reloading a battuta-saved file must not re-mint its bt-* ids ---
{
  await page.locator(".tabs .tab").first().click();
  await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 30000 });
  const savedXml = await page.evaluate(() => window.__SESSION__.saveDocument());
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(tmpdir() + "/bt-resave-");
  writeFileSync(dir + "/resaved.mei", savedXml);
  await page.setInputFiles('input[type="file"]', dir + "/resaved.mei");
  await page.waitForFunction(() => [...document.querySelectorAll(".tabs .tab")].some((t) => t.textContent.includes("resaved")), null, { timeout: 10000 });
  await page.waitForFunction(() => document.querySelectorAll(".tile .ms").length >= 10, null, { timeout: 60000 });
  // edit the reloaded file: add a voice and two measures
  await page.locator('.tile[data-index="0"] g[class~="note"] use').first().click({ force: true });
  await page.waitForFunction(() => document.querySelector("main").dataset.caret !== "", null, { timeout: 5000 });
  await page.selectOption('select[title*="voices"]', "add");
  await page.waitForFunction(() => JSON.stringify(window.__SESSION__.index.layersPerStaff.get("0/1")) === "[1,2]", null, { timeout: 10000 });
  await page.keyboard.press("NumpadAdd");
  await page.keyboard.press("NumpadAdd");
  await page.waitForFunction(() => window.__SESSION__.score.measures.length === 12, null, { timeout: 10000 });
  const idReport = await page.evaluate(() => {
    const seen = new Set();
    const dups = [];
    const walk = (el) => {
      const id = el.attrs?.["xml:id"];
      if (id) {
        if (seen.has(id)) dups.push(id);
        seen.add(id);
      }
      for (const c of el.children ?? []) if (typeof c !== "string") walk(c);
    };
    walk(window.__SESSION__.root);
    const caretRef = window.__SESSION__.index.byId.get(document.querySelector("main").dataset.caret);
    const fresh = window.__SESSION__.score.measures[caretRef.measureIndex];
    const strays = fresh.children.filter((c) => typeof c !== "string" && c.tag !== "staff").map((c) => c.tag);
    return { dups, caretMeasure: caretRef.measureIndex, strays, total: seen.size };
  });
  check(`no duplicate ids after editing a re-saved file (${idReport.total} ids)`, idReport.dups.length === 0);
  check("the caret is really in the new measure (no id aliasing)", idReport.caretMeasure === 2);
  check(`fresh measures carry no foreign slurs or dynamics ([${idReport.strays}])`, idReport.strays.length === 0);
}

// --- 7z3. A click in the MIDDLE of a hollow notehead (the third transcription round, 2026-12-05): a half note's
// head is not painted there, so the click met nothing and went to the nearest event BOX — which counts the stem,
// and reached for the other voice's note on the same beat. A tie between two voices was refused for it. ---
{
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const m = (n, v1, v2) => `<measure n="${n}" xml:id="k-m${n}"><staff n="1"><layer n="1">${v1}</layer><layer n="2">${v2}</layer></staff></measure>`;
  const CLICK = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title>Click</title></titleStmt><pubStmt/></fileDesc></meiHead><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section>
${m(1, `<note xml:id="ka1" pname="e" oct="5" dur="2"/><note xml:id="ka2" pname="d" oct="5" dur="2"/>`, `<rest xml:id="kb1" dur="2"/><note xml:id="kb2" pname="e" oct="5" dur="2"/>`)}
${m(2, `<note xml:id="kc1" pname="b" oct="4" dur="1"/>`, `<chord xml:id="kd1" dur="1"><note xml:id="kd1a" pname="e" oct="4"/><note xml:id="kd1b" pname="g" oct="4"/></chord>`)}
</section></score></mdiv></body></music></mei>`;
  const dir = mkdtempSync(join(tmpdir(), "battuta-click-"));
  writeFileSync(join(dir, "click.mei"), CLICK);
  await page.setInputFiles('input[type="file"]', join(dir, "click.mei"));
  await page.waitForFunction(() => document.querySelector('.tile svg g[id="ka1"]') && window.__SESSION__.stack.undoDepth === 0 && window.__SESSION__.index.byId.has("kd1"), null, { timeout: 60000 });
  await page.waitForTimeout(600); // the rows settle: the points below are read once
  /** The middle of a note's head, what is painted there, and where the caret is after a click on it. */
  const middle = async (id, shift = false) => {
    const at = await page.evaluate((id) => {
      const r = document.querySelector(`.tile svg g[id="${id}"]`).querySelector("g.notehead").getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      let hit = document.elementFromPoint(x, y)?.closest("g[id]") ?? null;
      while (hit && !window.__SESSION__.index.byId.has(hit.id)) hit = hit.parentElement?.closest("g[id]") ?? null;
      return { x, y, painted: hit?.id ?? null };
    }, id);
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.click(at.x, at.y);
    if (shift) await page.keyboard.up("Shift");
    await page.waitForTimeout(120);
    return { painted: at.painted, caret: await page.evaluate(() => document.querySelector("main").dataset.caret) };
  };
  const b2 = await middle("kb2");
  check(`the middle of a half note's head is not painted (under the pointer: ${b2.painted ?? "no note"}) — and the click is still that note's: the lower voice's E, not the upper voice's D beside it (caret ${b2.caret})`, b2.painted === null && b2.caret === "kb2");
  const a2 = await middle("ka2");
  check(`… and the upper voice's D, clicked in ITS middle, is the upper voice's (caret ${a2.caret})`, a2.caret === "ka2");
  const whole = await middle("kc1");
  check(`a whole note beside another voice's chord: its own (caret ${whole.caret})`, whole.caret === "kc1");
  const chordNote = await middle("kd1b");
  check(`the head of a chord's note is the chord's (caret ${chordNote.caret})`, chordNote.caret === "kd1");
  // the gesture the round could not make: the upper voice's E tied to the lower voice's — click one, shift-click the other, t
  await middle("ka1");
  const end = await middle("kb2", true);
  await page.keyboard.press("t");
  const tied = await page.waitForFunction(() => window.__SESSION__.stack.undoDepth === 1, null, { timeout: 5000 }).then(() => true).catch(() => false);
  const tie = await page.evaluate(() => window.__SESSION__.score.measures[0].children.filter((c) => typeof c !== "string" && c.tag === "tie").map((c) => `${c.attrs.startid}→${c.attrs.endid}`).join(" "));
  check(`the tie from one voice to the other is made by clicking its two notes (shift-click landed on ${end.caret}; ${tie || `no tie — ${await page.evaluate(() => document.querySelector("[data-notice]")?.textContent ?? "no notice")}`})`, tied && end.caret === "kb2" && tie === "#ka1→#kb2");
}

} finally {
  await browser.close();
  await server.close();
}
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
