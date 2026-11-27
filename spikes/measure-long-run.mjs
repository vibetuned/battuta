/**
 * A long session, measured (phase 14, slice 10; the Album campaign's bug 13:
 * the renderer died — "Target crashed" — in five runs of 17 to 40 minutes,
 * near 1.2 GB, and where the step was known it was a whole-piece shift+→
 * selection or a volta edit; not reproduced on a reopened file).
 *
 * This is a MEASUREMENT, not a check: it judges nothing. It opens the
 * corpus's largest score, repeats the steps the report names, and prints
 * the page's JS heap after a forced collection, its DOM node count and the
 * number of tiles in the page after each round — so a growth that does not
 * come back down can be seen, and where.
 *
 *   node spikes/measure-long-run.mjs                       # 6 rounds, 600 presses a selection
 *   ROUNDS=40 PRESSES=5000 node spikes/measure-long-run.mjs  # a longer run, whole-piece selections
 */
import { createServer } from "vite";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME ?? "bundled";
const ROUNDS = Number(process.env.ROUNDS ?? 6);
const SCORE = process.env.SCORE ?? "Beethoven_StringQuartet_Op18_No1.mei";
const PRESSES = Number(process.env.PRESSES ?? 600);

const server = await createServer({ configFile: `${ROOT}/apps/editor/vite.config.ts`, root: `${ROOT}/apps/editor`, server: { port: 0 }, logLevel: "warn" });
await server.listen();
const browser = await chromium.launch({ ...(CHROME === "bundled" ? {} : { executablePath: CHROME }), headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on("crash", () => console.log("CRASH  the page crashed"));
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
await cdp.send("HeapProfiler.enable");
const browserCdp = await browser.newBrowserCDPSession();
/** Resident memory of the browser's renderer processes, in MB — the page's own JS heap is only part of it
 * (the style engine, the layout tree and the SVG are not in it). The Verovio workers live in there too. */
const rendererMb = async () => {
  try {
    const { processInfo } = await browserCdp.send("SystemInfo.getProcessInfo");
    const pids = processInfo.filter((p) => p.type === "renderer").map((p) => p.id);
    const { execFileSync } = await import("node:child_process");
    const kb = pids.map((pid) => Number(execFileSync("ps", ["-o", "rss=", "-p", String(pid)]).toString().trim() || 0)).reduce((a, b) => a + b, 0);
    return (kb / 1024).toFixed(0);
  } catch {
    return "?";
  }
};

const measure = async (label) => {
  await cdp.send("HeapProfiler.collectGarbage");
  await page.waitForTimeout(300);
  await cdp.send("HeapProfiler.collectGarbage");
  const metrics = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const dom = await page.evaluate(() => ({ nodes: document.getElementsByTagName("*").length, tiles: document.querySelectorAll(".tile").length, drawn: document.querySelectorAll(".tile svg").length, undo: window.__SESSION__.stack.undoDepth }));
  const styleMs = (metrics.RecalcStyleDuration * 1000).toFixed(0);
  console.log(`${label.padEnd(34)} renderer ${String(await rendererMb()).padStart(5)} MB   style ${String(styleMs).padStart(6)} ms so far   heap ${(metrics.JSHeapUsedSize / 1048576).toFixed(1).padStart(7)} MB   nodes ${String(dom.nodes).padStart(7)}   listeners ${String(metrics.JSEventListeners).padStart(6)}   tiles ${dom.tiles} (${dom.drawn} drawn)   undo depth ${dom.undo}`);
  return metrics.JSHeapUsedSize;
};

try {
  await page.goto(server.resolvedUrls.local[0]);
  await page.setInputFiles('input[type="file"]', { name: SCORE, mimeType: "application/xml", buffer: readFileSync(`${ROOT}/fixtures/${SCORE}`) });
  await page.waitForFunction(() => document.querySelectorAll(".tile svg").length >= 6, null, { timeout: 120000 });
  const measures = await page.evaluate(() => window.__SESSION__.score.measures.length);
  console.log(`${SCORE}: ${measures} measures; ${ROUNDS} rounds of each step\n`);
  const first = await page.evaluate(() => window.__SESSION__.index.eventsAt(0, 1, 1)[0]);
  const start = await measure("opened");

  // 1. a whole-piece shift+→ selection, then let go of it
  for (let r = 1; r <= ROUNDS; r++) {
    await page.locator(`g[id="${first}"]`).first().click({ force: true });
    const events = await page.evaluate(() => { let n = 0; for (let m = 0; m < window.__SESSION__.score.measures.length; m++) n += window.__SESSION__.index.eventsAt(m, 1, 1).length; return n; });
    // the whole piece is `events` presses; PRESSES caps them, and the time a press takes is printed for
    // the first and the last fifty — a selection that slows as it grows shows here before it shows as heap
    const presses = Math.min(events, PRESSES);
    const times = [];
    for (let i = 0; i < presses; i++) {
      const t0 = Date.now();
      await page.keyboard.press("Shift+ArrowRight");
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
      times.push(Date.now() - t0);
    }
    const mean = (xs) => (xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)).toFixed(0);
    const selected = await page.evaluate(() => Number(document.querySelector("main").dataset.selection));
    const held = await measure(`selection round ${r}, held (${selected} of ${events})`);
    console.log(`${"".padEnd(34)} a press: ${mean(times.slice(0, 50))} ms for the first fifty, ${mean(times.slice(-50))} ms for the last fifty`);
    void held;
    await page.keyboard.press("Home");
    await page.locator(`g[id="${first}"]`).first().click({ force: true });
    await measure(`selection round ${r}, let go`);
  }

  // 2. volta edits: a bracket put on a measure and taken off, by the session the keys call
  for (let r = 1; r <= ROUNDS; r++) {
    for (let k = 0; k < 25; k++) {
      await page.evaluate((m) => { window.__SESSION__.toggleVolta(m, m, 1); window.__SESSION__.toggleVolta(m, m, 1); }, 2 + (k % 20));
    }
    await page.locator(`g[id="${first}"]`).first().click({ force: true });
    await page.waitForTimeout(400);
    await measure(`volta round ${r} (50 edits)`);
  }

  // 3. plain entry and undo, for comparison
  for (let r = 1; r <= ROUNDS; r++) {
    await page.locator(`g[id="${first}"]`).first().click({ force: true });
    await page.keyboard.press("i");
    for (let k = 0; k < 25; k++) { await page.keyboard.press("c"); await page.keyboard.press("Control+z"); }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    await measure(`entry round ${r} (25 notes, undone)`);
  }
  const end = await measure("at the end");
  console.log(`\nfrom ${(start / 1048576).toFixed(1)} MB to ${(end / 1048576).toFixed(1)} MB over the run`);
} catch (e) {
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}
