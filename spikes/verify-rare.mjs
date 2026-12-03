/**
 * The BUILT editor and the part of core that loads after startup
 * (`@battuta/core/rare`, apps/editor/src/rare.ts; the user, 2026-11-27:
 * "lazy load please"). The budget check holds that the `core-rare` chunk
 * is not in the initial closure; this holds the other half, which only a
 * running build can show:
 *
 *  1. the page does not preload the chunk — it is not among the scripts
 *     and modulepreloads of index.html;
 *  2. the editor asks for it by itself, after it has started;
 *  3. a key that needs it works: shift+H, a fermata over the barline.
 *
 * And the state no other check of the editor ever sees — the chunk NOT
 * THERE (its request is held, then let go; and, on a page of its own,
 * failed once):
 *
 *  4. held: a score that has an ossia opens and draws, without the small
 *     drawing and without an error; a key that needs the chunk is refused
 *     with a notice and leaves no edit; the measure's own barline (alt+l)
 *     does not wait for it; let go, the small drawing appears and the key
 *     works;
 *  5. failed: the key says the command could not be loaded — not "still
 *     loading" — and to save and reload; it asks for the chunk again, and
 *     where the browser sends that second request the next press works
 *     (Chromium does not: a module that failed stays failed until the
 *     page is reloaded — the check says which it saw); nothing is thrown
 *     at the page, and the rest of the editor goes on working.
 *
 * Run (after `npm run build -w @battuta/editor`): node spikes/verify-rare.mjs
 */
import { preview } from "vite";
import { chromium } from "playwright";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = process.env.BATTUTA_ROOT ?? new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
if (!existsSync(`${ROOT}/apps/editor/dist/index.html`)) {
  console.error("apps/editor/dist is missing — run: npm run build -w @battuta/editor");
  process.exit(1);
}

let failures = 0;
const check = (label, ok) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failures++;
};

const html = readFileSync(`${ROOT}/apps/editor/dist/index.html`, "utf8");
check("index.html names no core-rare chunk: neither a script nor a modulepreload", !/core-rare/.test(html));

const server = await preview({ root: `${ROOT}/apps/editor`, configFile: false, preview: { port: 0 }, logLevel: "warn" });
const browser = await chromium.launch({ ...(CHROME === "bundled" ? {} : { executablePath: CHROME }), headless: true });
const pageErrors = [];
const newPage = async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  p.on("pageerror", (e) => {
    pageErrors.push(e.message);
    console.error("[pageerror]", e.message);
  });
  return p;
};
const notice = (p) => p.evaluate(() => document.querySelector("[data-notice]")?.textContent ?? "");
const says = (p, re) => p.waitForFunction((src) => new RegExp(src).test(document.querySelector("[data-notice]")?.textContent ?? ""), re.source, { timeout: 10000 }).then(() => true).catch(() => false);
const started = (p) => p.waitForFunction(() => document.querySelector("[data-statusbar]"), null, { timeout: 60000 });
/** A score whose first measure has an ossia — in the in-staff form battuta saved until 2026-12-02, which must still open. */
const OSSIA = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title>held</title></titleStmt><pubStmt/></fileDesc></meiHead><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="hm1"><staff n="1"><ossia><oLayer n="1"><note xml:id="ho1" pname="e" oct="5" dur="1"/></oLayer><layer n="1"><note xml:id="hn1" pname="c" oct="5" dur="2"/><note xml:id="hn2" pname="d" oct="5" dur="2"/></layer></ossia></staff></measure>
<measure n="2" xml:id="hm2"><staff n="1"><layer n="1"><note xml:id="hn3" pname="g" oct="4" dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
const dir = mkdtempSync(join(tmpdir(), "battuta-rare-"));
writeFileSync(join(dir, "held-ossia.mei"), OSSIA);
/** Open that score. */
const openScore = async (p) => {
  await p.setInputFiles('input[type="file"]', join(dir, "held-ossia.mei"));
  await p.waitForFunction(() => document.querySelector('.tile svg g[id="hn1"]'), null, { timeout: 60000 });
};
/** The caret on a note of it: `hn1` is the first measure's first note, `hn2` its last. */
const caretOn = async (p, id) => {
  await p.locator(`.tile svg g[id="${id}"]`).click({ force: true });
  await p.waitForFunction((want) => document.querySelector("main")?.dataset.caret === want, id, { timeout: 10000 });
  await p.waitForTimeout(250); // the key rules read the caret of the render after the click
};
const star = (p) => p.evaluate(() => document.querySelector(".tabs .tab.active")?.textContent.includes("*") ?? null);

try {
  // --- 2, 3. the chunk as it comes ---
  {
    const page = await newPage();
    const asked = [];
    let loadedAt = null;
    page.on("request", (r) => {
      if (/core-rare/.test(r.url())) asked.push({ afterLoad: loadedAt !== null });
    });
    page.on("load", () => (loadedAt = Date.now()));
    await page.goto(server.resolvedUrls.local[0]);
    await started(page);
    for (let t = 0; t < 40 && asked.length === 0; t++) await page.waitForTimeout(250);
    check(`the editor asks for the chunk by itself, once (${asked.length} request${asked.length === 1 ? "" : "s"})`, asked.length === 1);
    await openScore(page);
    await caretOn(page, "hn2");
    await page.keyboard.press("Shift+H");
    const said = await says(page, /fermata over the barline/);
    check(`shift+H, a key that needs it, works in the built editor ("${await notice(page)}")`, said);
    await page.close();
  }

  // --- 4. the chunk held: asked for, not there yet ---
  {
    const page = await newPage();
    const held = [];
    await page.route(/core-rare/, (route) => void held.push(route));
    await page.goto(server.resolvedUrls.local[0]);
    await started(page);
    for (let t = 0; t < 40 && held.length === 0; t++) await page.waitForTimeout(250);
    check(`the chunk's request is held (${held.length})`, held.length === 1);

    await openScore(page);
    await page.waitForTimeout(1500); // time enough for a small drawing to be made, were anything making one
    const drawn = await page.evaluate(() => ({ main: !!document.querySelector('.tile svg g[id="hn1"]'), thumb: !!document.querySelector(".tile .ossia"), error: document.querySelector("[data-error]")?.textContent ?? null }));
    check(`a score with an ossia opens and draws its measure; no small drawing yet, and no error (${JSON.stringify(drawn)}, ${pageErrors.length} page error(s))`, drawn.main && !drawn.thumb && !drawn.error && pageErrors.length === 0);

    await caretOn(page, "hn2");
    await page.keyboard.press("Shift+H");
    const refusedHeld = await says(page, /refused: this command is still loading — press it again in a moment/);
    check(`shift+H is refused with a notice, and leaves no edit: the tab is not dirty ("${await notice(page)}", star: ${await star(page)}, ${pageErrors.length} page error(s))`, refusedHeld && (await star(page)) === false && pageErrors.length === 0);

    // k asks the late chunk what the note offers before it does anything (the flip grid, 2026-12-02): refused
    // with the same notice, and nothing thrown at the page
    await page.keyboard.press("k");
    check(`k — the flip key — is refused with a notice too, and throws nothing (\"${await notice(page)}\", ${pageErrors.length} page error(s))`, (await says(page, /flip refused: this command is still loading/)) && (await star(page)) === false && pageErrors.length === 0);
    // the + beside the tempo button: its label is read at every render and must wait for nothing; its WRITE is one of those commands
    const plus = await page.evaluate(() => document.querySelector("[data-tempo-at-button]")?.textContent.trim() ?? null);
    await page.locator("[data-tempo-at-button]").click();
    await page.locator("[data-tempo-at-input]").fill("60");
    await page.keyboard.press("Enter");
    check(`the tempo + is drawn while the chunk is held ("${plus}"), and its write is refused with a notice ("${await notice(page)}", ${pageErrors.length} page error(s))`, plus === "+" && (await says(page, /tempo refused: this command is still loading/)) && (await star(page)) === false && pageErrors.length === 0);
    await caretOn(page, "hn2");
    // alt+c is one of those commands since 2026-12-02 (the short measure moved to the late chunk)
    await page.keyboard.press("Alt+c");
    check(`alt+c — the short measure — is refused with a notice ("${await notice(page)}")`, (await says(page, /short measure refused: this command is still loading/)) && (await star(page)) === false && pageErrors.length === 0);
    // the dynamics grid is drawn without the chunk — the cells that say what the note HAS read the document
    // themselves — and its cells for a hairpin's end inside a note, which write through it, are refused
    await page.keyboard.press("Alt+p");
    await page.waitForFunction(() => document.querySelector("[data-dyn-pick]"), null, { timeout: 5000 }).catch(() => null);
    const cells = await page.evaluate(() => document.querySelectorAll("[data-dyn-pick] [data-dyn]").length);
    await page.locator('[data-dyn-pick] [data-dyn="→½"]').click();
    check(`the dynamics grid opens while the chunk is held (${cells} cells), and its →½ is refused with a notice ("${await notice(page)}", ${pageErrors.length} page error(s))`, cells === 20 && (await says(page, /dynamic refused: this command is still loading/)) && (await star(page)) === false && pageErrors.length === 0);
    await page.keyboard.press("Escape");
    // what moved there on 2026-12-02 and is reached by a TAP, as a tablet reaches it — the staves select's "add
    // staff below", and the title box's dedication (written with the composer and the footnote): refused with a
    // notice, nothing thrown, no edit
    const stavesBefore = await page.evaluate(() => document.querySelectorAll('.tile[data-index="0"] svg g.staff').length);
    await page.locator('select[title^="staves"]').selectOption("add");
    const stavesSaid = await says(page, /staves: this command is still loading/);
    const stavesAfter = await page.evaluate(() => document.querySelectorAll('.tile[data-index="0"] svg g.staff').length);
    check(`the staves select's "add staff below" is refused with a notice while the chunk is held, and adds none ("${await notice(page)}", ${stavesBefore} → ${stavesAfter} staves drawn, ${pageErrors.length} page error(s))`, stavesSaid && stavesBefore === stavesAfter && (await star(page)) === false && pageErrors.length === 0);
    await page.locator("[data-title-button]").click();
    await page.locator("[data-dedication-input]").fill("held");
    await page.keyboard.press("Enter");
    check(`the title box's dedication is refused with a notice too ("${await notice(page)}", ${pageErrors.length} page error(s))`, (await says(page, /title refused: this command is still loading/)) && (await star(page)) === false && pageErrors.length === 0);
    await page.keyboard.press("Escape");
    await caretOn(page, "hn2");
    // the caret is past the measure's first note: the barline key's whole cycle is one of those commands…
    await page.keyboard.press("Alt+l");
    check(`alt+l with the caret past the first note — the cycle that goes on to a barline inside the measure — waits too ("${await notice(page)}")`, (await says(page, /barline refused: this command is still loading/)) && (await star(page)) === false);
    // …on the first note it is the measure's own barline, as before the Album: it never waits
    await caretOn(page, "hn1");
    await page.keyboard.press("Alt+l");
    check(`alt+l with the caret on the measure's first note does not wait for the chunk ("${await notice(page)}")`, (await says(page, /m1 ends with a double barline/)) && (await star(page)) === true);

    for (const route of held) await route.continue();
    const thumb = await page.waitForFunction(() => document.querySelector(".tile .ossia svg"), null, { timeout: 30000 }).then(() => true).catch(() => false);
    check("let go: the small drawing of the ossia appears by itself", thumb);
    await caretOn(page, "hn2");
    await page.keyboard.press("Shift+H");
    check(`and shift+H works ("${await notice(page)}")`, await says(page, /fermata over the barline/));
    await page.close();
  }

  // --- 5. the chunk failed once ---
  {
    const page = await newPage();
    let tries = 0;
    await page.route(/core-rare/, (route) => (++tries === 1 ? route.abort("failed") : route.continue()));
    const before = pageErrors.length;
    await page.goto(server.resolvedUrls.local[0]);
    await started(page);
    for (let t = 0; t < 40 && tries === 0; t++) await page.waitForTimeout(250);
    await openScore(page);
    await caretOn(page, "hn2");
    check(`the first request for the chunk fails, and the editor has started and opened a score all the same (${tries} request, ${pageErrors.length - before} page error(s))`, tries === 1 && pageErrors.length === before);
    await page.keyboard.press("Shift+H");
    const told = await says(page, /refused: this command could not be loaded \(.+\) — press the key once more; if it still fails, save your work and reload the editor/);
    check(`shift+H says the command could not be loaded, and what to do — not "still loading" ("${await notice(page)}")`, told && !/still loading/.test(await notice(page)) && (await star(page)) === false);
    // the refused key asked for the chunk again: a browser that sends that request has it now; one that keeps the
    // failed module for the life of the page (Chromium) does not — and must go on saying so
    for (let t = 0; t < 8 && tries < 2; t++) await page.waitForTimeout(250);
    await page.waitForTimeout(500);
    await page.keyboard.press("Shift+H");
    if (tries >= 2) check(`this browser fetched the chunk again (${tries} requests): the next press works ("${await notice(page)}")`, await says(page, /fermata over the barline/));
    else check(`this browser keeps the failed module (${tries} request): the next press says the same, never "still loading" ("${await notice(page)}")`, (await says(page, /could not be loaded .* save your work and reload the editor/)) && (await star(page)) === false);
    // the rest of the editor does not depend on it
    await caretOn(page, "hn1");
    await page.keyboard.press("Alt+l");
    check(`the measure's own barline still works without the chunk ("${await notice(page)}")`, (await says(page, /m1 ends with a double barline/)) && (await star(page)) === true);
    check(`nothing was thrown at the page by a chunk that failed (${pageErrors.length - before} page error(s))`, pageErrors.length === before);
    await page.close();
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
  await browser.close();
  await server.close?.();
  await new Promise((r) => server.httpServer.close(r)).catch(() => undefined);
}
console.log(failures ? `${failures} CHECK(S) FAILED` : "ALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
