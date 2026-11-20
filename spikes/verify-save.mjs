/**
 * Saving does not lose work — the end-to-end check of phase 12, slice 4.
 *
 * The cases a review of 1.3.0 found by reading and then ran (2026-11-20):
 * a tab restored from the last session saved over a file that had changed
 * while battuta was closed, without a question; one stored document that
 * no longer parsed took the whole session with it; a session the storage
 * refused was not recovered and nothing said so; the same file could be
 * open in two tabs; and an edit that landed while a save was in flight was
 * marked saved.
 *
 * It drives the BUILT editor (`npm run build -w @battuta/editor` first —
 * a dev build restores a session only when it holds unsaved work) in a
 * throwaway browser, with the shell's file commands replaced by an
 * in-memory stand-in: a disk that is a Map, a confirm dialog that answers
 * from a script. Nothing here touches a real file or the user's session.
 *
 *  1. control — the file changes while the tab is OPEN: the save asks
 *  2. the session keeps each tab's file time
 *  3. the file changed while battuta was closed, the tab has nothing
 *     unsaved: it comes back with the file's content, unasked
 *  4. …and the tab has unsaved changes: the user is asked AT RESTORE —
 *     kept, the save still asks before overwriting; loaded, the tab is the
 *     file and clean
 *  5. the file is gone: the tab comes back as the only copy, unsaved
 *  6. one stored document does not parse: the others come back, and it is said
 *  7. the storage refuses the session: it is said
 *  8. a file already open is focused, not opened twice — by a launch
 *     argument and by the open dialog
 *  9. an edit made while a save is in flight leaves the tab unsaved
 * 10. a restored tab edited before the shell has answered about its file
 *     is not replaced under the edit: it asks
 * 11. a path the shell does not hold as granted (slice 5) is not a failed
 *     save: the save-as dialog names the file, and the tab follows
 * 12. a restored tab whose path the shell does not hold as granted — every
 *     tab of a session 1.3.0 stored, until its file or folder is opened
 *     again — cannot be checked against its file: it is said, not passed
 *     over in silence, and the tab is neither replaced nor asked about
 *
 * The stand-in refuses an ungranted path in `file_mtime`, `read_score` and
 * `save_score` alike, as the desktop shell does.
 *
 * Run from the repo root:  node spikes/verify-save.mjs
 */
import { preview } from "vite";
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME ?? "bundled";
if (!existsSync(`${ROOT}/apps/editor/dist/index.html`)) {
  console.error("apps/editor/dist is missing — run: npm run build -w @battuta/editor");
  process.exit(1);
}

let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok || !detail ? "" : `  — ${detail}`}`);
  if (!ok) failures++;
};

const P = "/disk/a.mei";
const score = (second = "d") => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
<meiHead><fileDesc><titleStmt><title>a</title></titleStmt><pubStmt/></fileDesc></meiHead>
<music><body><mdiv><score>
<scoreDef><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2" meter.count="4" meter.unit="4"/></staffGrp></scoreDef>
<section>
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="n1" dur="1" pname="c" oct="4"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="n2" dur="1" pname="${second}" oct="4"/></layer></staff></measure>
</section></score></mdiv></body></music></mei>`;
const EXTERNAL = 'pname="a"'; // what another program wrote into measure 2
const MINE = 'accid="s"'; // what this tab's edit writes onto n1

// A page of the editor's origin where the editor does NOT run (one of its
// own script files, shown as text): the place to put a session in storage
// for the next start — on the editor's page, leaving it stores the tabs it
// has over whatever a test just wrote.
const BESIDE = `assets/${readdirSync(`${ROOT}/apps/editor/dist/assets`).find((f) => f.endsWith(".js"))}`;

const server = await preview({ root: `${ROOT}/apps/editor`, configFile: false, preview: { port: 0 }, logLevel: "warn" });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ ...(CHROME === "bundled" ? {} : { executablePath: CHROME }), headless: true });

/** One "installation": a browser profile (its storage survives a reload — the
 * next launch) and a stand-in shell with its own disk. */
async function installation({ launchWith = [P, score()], saveDelay = 0 } = {}) {
  const disk = new Map([[P, { text: score(), mtime: 1000 }]]);
  const shell = { calls: [], asked: [], answers: [], launch: launchWith, pick: null, slowMtime: 0, ungranted: false, savedAs: [] };
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.exposeFunction("__shell", async (cmd, args) => {
    shell.calls.push(cmd);
    if (cmd === "initial_score") {
      const r = shell.launch;
      shell.launch = null;
      return r;
    }
    // The desktop shell answers only for a granted path (slice 5): the three file commands alike.
    const NOT_GRANTED = { __reject: `not granted: ${args?.path} was not opened, saved or picked in battuta` };
    if (shell.ungranted && (cmd === "file_mtime" || cmd === "read_score")) return NOT_GRANTED;
    if (cmd === "file_mtime") {
      if (shell.slowMtime) await new Promise((r) => setTimeout(r, shell.slowMtime));
      return disk.get(args.path)?.mtime ?? null;
    }
    if (cmd === "read_score") {
      const f = disk.get(args.path);
      return f ? f.text : { __reject: "No such file or directory" };
    }
    if (cmd === "save_score" && shell.ungranted) return NOT_GRANTED;
    if (cmd === "save_score_as") {
      const path = "/disk/named-again.mei";
      disk.set(path, { text: args.contents, mtime: 1 });
      shell.savedAs.push(path);
      return path;
    }
    if (cmd === "save_score") {
      if (saveDelay) await new Promise((r) => setTimeout(r, saveDelay));
      disk.set(args.path, { text: args.contents, mtime: (disk.get(args.path)?.mtime ?? 0) + 1 });
      return null;
    }
    if (cmd === "open_score") return shell.pick;
    if (cmd === "confirm_dialog") {
      shell.asked.push(args.message);
      return shell.answers.length ? shell.answers.shift() : false;
    }
    return { __reject: `no ${cmd} in the stand-in` };
  });
  await ctx.addInitScript(() => {
    // A DEBUG shell: the page hangs its test handles (window.__SESSION__) on those only.
    window.__BATTUTA_SHELL__ = { platform: "stand-in", mobile: false, debug: true };
    window.__TAURI__ = {
      core: {
        invoke: async (cmd, args) => {
          const r = await window.__shell(cmd, args ?? {});
          if (r && r.__reject) throw new Error(r.__reject);
          return r;
        },
      },
      event: { listen: async () => () => {} },
    };
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("[pageerror]", e.message));
  const here = {
    page,
    disk,
    shell,
    ready: () => page.waitForFunction(() => document.querySelector('.tile g[id="n1"]'), null, { timeout: 60000 }),
    launch: async () => {
      await page.goto(url);
      await here.ready();
    },
    /** Close and start again: the storage stays, the page does not. */
    relaunch: async (launchWith = null) => {
      await page.waitForTimeout(1500); // the session is stored a second after a change
      shell.launch = launchWith;
      shell.calls.length = 0;
      await page.reload();
      await here.ready();
      await page.waitForTimeout(700); // the restore's questions to the shell
    },
    edit: async () => {
      await page.locator('.tile g[id="n1"] use').first().click({ force: true });
      await page.keyboard.press("s");
      await page.waitForTimeout(300);
    },
    save: async () => {
      shell.calls.length = 0;
      await page.keyboard.press("Control+s");
      await page.waitForTimeout(800 + saveDelay);
      return [...shell.calls];
    },
    /** Another program rewrites the file. */
    external: () => disk.set(P, { text: score("a"), mtime: disk.get(P).mtime + 50 }),
    doc: () => page.evaluate(() => window.__SESSION__.saveDocument()),
    stored: async () => {
      await page.waitForTimeout(1500);
      return page.evaluate(() => JSON.parse(localStorage.getItem("battuta.session.v1") ?? "null"));
    },
    text: () => page.evaluate(() => document.body.innerText),
    close: () => ctx.close(),
  };
  return here;
}

try {
  // --- 1. control: the file changes while the tab is open ---
  {
    const a = await installation();
    await a.launch();
    await a.edit();
    a.external();
    const calls = await a.save();
    check("1. a file changed while its tab is open: the save asks", a.shell.asked.length === 1 && !calls.includes("save_score"), calls.join(","));
    check("1. …and, refused, writes nothing", a.disk.get(P).text.includes(EXTERNAL) && !a.disk.get(P).text.includes(MINE));
    await a.close();
  }

  // --- 2 + 3. a clean tab, the file changed while battuta was closed ---
  {
    const a = await installation();
    await a.launch();
    const stored = await a.stored();
    check("2. the stored session keeps the tab's file time", stored?.docs?.[0]?.mtime === 1000, JSON.stringify(stored?.docs?.map((d) => d.mtime)));
    a.external();
    await a.relaunch();
    check("3. a tab with nothing unsaved comes back with the file's new content", (await a.doc()).includes(EXTERNAL));
    check("3. …without a question", a.shell.asked.length === 0, a.shell.asked.join(" | "));
    await a.edit();
    const calls = await a.save();
    check("3. …and then saves without one: the file has the other program's change AND this edit", calls.includes("save_score") && a.shell.asked.length === 0 && a.disk.get(P).text.includes(EXTERNAL) && a.disk.get(P).text.includes(MINE), calls.join(","));
    await a.close();
  }

  // --- 4. a tab with unsaved changes, the file changed while closed ---
  {
    const a = await installation();
    await a.launch();
    await a.edit();
    a.external();
    a.shell.answers = [false]; // keep my version
    await a.relaunch();
    check("4. a tab with unsaved changes asks at restore", a.shell.asked.length === 1 && /changed on disk/i.test(a.shell.asked[0] ?? ""), a.shell.asked.join(" | "));
    const mine = await a.doc();
    check("4. kept: the tab still has the unsaved edit, not the file's content", mine.includes(MINE) && !mine.includes(EXTERNAL));
    a.shell.asked.length = 0;
    const calls = await a.save();
    check("4. …and saving still asks before overwriting the file", a.shell.asked.length === 1 && !calls.includes("save_score") && a.disk.get(P).text.includes(EXTERNAL), calls.join(","));
    await a.close();

    const b = await installation();
    await b.launch();
    await b.edit();
    b.external();
    b.shell.answers = [true]; // load the file
    await b.relaunch();
    const loaded = await b.doc();
    check("4. loaded: the tab is the file", loaded.includes(EXTERNAL) && !loaded.includes(MINE));
    check("4. …and has nothing unsaved", (await b.stored())?.docs?.[0]?.dirty === false);
    await b.close();
  }

  // --- 5. the file is gone ---
  {
    const a = await installation();
    await a.launch();
    await a.page.waitForTimeout(1500);
    a.disk.delete(P);
    await a.relaunch();
    const s = await a.stored();
    check("5. a file that is gone: the tab comes back, marked unsaved (it is the only copy)", s?.docs?.length === 1 && s.docs[0].dirty === true && (await a.doc()).includes('pname="d"'), JSON.stringify(s?.docs?.map((d) => d.dirty)));
    check("5. …and it is said", /no longer on disk/i.test(await a.text()));
    await a.close();
  }

  // --- 6. one stored document does not parse (plain browser build) ---
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    page.on("dialog", (d) => void d.dismiss()); // "save its text to a file?" — not here
    await page.goto(url + BESIDE);
    await page.evaluate(
      ([good, bad]) =>
        localStorage.setItem("battuta.session.v1", JSON.stringify({ active: 0, docs: [{ name: "good-unsaved", xml: good, dirty: true }, { name: "broken", xml: bad, dirty: false }, { name: "good-too", xml: good, dirty: true }] })),
      [score(), score().replace("</mei>", "")],
    );
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('.tile g[id="n1"]'), null, { timeout: 15000 }).catch(() => undefined);
    await page.waitForTimeout(1800);
    const names = await page.evaluate(() => JSON.parse(localStorage.getItem("battuta.session.v1") ?? "null")?.docs?.map((d) => d.name));
    check("6. one stored document that does not parse: the others come back", JSON.stringify(names) === JSON.stringify(["good-unsaved", "good-too"]), JSON.stringify(names));
    check("6. …and it is said, by name", /could not restore "broken"/.test(await page.evaluate(() => document.body.innerText)));
    await ctx.close();
  }

  // --- 7. the storage refuses the session ---
  {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForSelector('input[type="file"]', { state: "attached" });
    await page.evaluate(() => {
      localStorage.clear();
      for (let n = 5.3e6; ; n -= 2000) {
        try {
          localStorage.setItem("filler", "x".repeat(n));
          break;
        } catch {
          /* smaller */
        }
      }
    });
    await page.setInputFiles('input[type="file"]', { name: "a.mei", mimeType: "application/xml", buffer: Buffer.from(score()) });
    await page.waitForFunction(() => document.querySelector('.tile g[id="n1"]'), null, { timeout: 60000 });
    await page.locator('.tile g[id="n1"] use').first().click({ force: true });
    await page.keyboard.press("s");
    await page.waitForTimeout(2000);
    check("7. a session the storage refuses: it is said", /will not be restored|not be recovered/i.test(await page.evaluate(() => document.body.innerText)));
    await ctx.close();
  }

  // --- 8. a file already open is focused, not opened twice ---
  {
    const a = await installation();
    await a.launch();
    await a.edit(); // unsaved, so the tab is restored AND the file arrives as the launch argument
    await a.relaunch([P, score()]);
    const s = await a.stored();
    check("8. a launch argument for a file a restored tab has: one tab, the restored one", s?.docs?.length === 1 && s.docs[0].dirty === true && (await a.doc()).includes(MINE), JSON.stringify(s?.docs?.map((d) => [d.path, d.dirty])));
    a.shell.pick = [P, score()];
    await a.page.keyboard.press("Control+o");
    const s2 = await a.stored();
    check("8. the open dialog on a file already open: still one tab", s2?.docs?.length === 1, String(s2?.docs?.length));
    await a.close();
  }

  // --- 9. an edit made while a save is in flight ---
  {
    const a = await installation({ saveDelay: 700 });
    await a.launch();
    await a.edit();
    await a.page.keyboard.press("Control+s");
    await a.page.waitForTimeout(200);
    await a.page.keyboard.press("Alt+ArrowUp"); // lands while the write is out
    await a.page.waitForTimeout(1200);
    const s = await a.stored();
    const onDisk = a.disk.get(P).text;
    const inTab = await a.doc();
    check("9. an edit made during a save: the file has the state that was saved", onDisk.includes(MINE) && onDisk !== inTab);
    check("9. …and the tab stays unsaved", s?.docs?.[0]?.dirty === true, String(s?.docs?.[0]?.dirty));
    await a.close();
  }

  // --- 10. a restored tab edited while the restore check is still out ---
  {
    const a = await installation();
    await a.launch();
    await a.page.waitForTimeout(1500);
    a.external();
    a.shell.slowMtime = 1500; // a slow disk: the shell answers late
    a.shell.launch = null;
    await a.page.reload();
    await a.ready();
    await a.edit(); // the tab was clean when restored; it is not any more
    await a.page.waitForTimeout(2500);
    const tab = await a.doc();
    check("10. a restored tab edited before its file was checked keeps the edit", tab.includes(MINE) && !tab.includes(EXTERNAL));
    check("10. …and is asked, not replaced", a.shell.asked.length === 1, String(a.shell.asked.length));
    await a.close();
  }

  // --- 11. a path the shell refuses as not granted ---
  {
    const a = await installation();
    await a.launch();
    await a.edit();
    a.shell.ungranted = true;
    const calls = await a.save();
    const s = await a.stored();
    check("11. a save the shell refuses as not granted goes to the save-as dialog", calls.includes("save_score_as") && a.shell.savedAs.length === 1 && a.disk.get("/disk/named-again.mei")?.text.includes(MINE), calls.join(","));
    check("11. …and the tab follows the file named there, saved", s?.docs?.[0]?.path === "/disk/named-again.mei" && s.docs[0].dirty === false, JSON.stringify(s?.docs?.map((d) => [d.path, d.dirty])));
    await a.close();
  }

  // --- 12. a restored tab whose path is not granted ---
  {
    const a = await installation();
    await a.launch();
    await a.page.waitForTimeout(1500);
    a.external(); // the file changed while battuta was closed…
    a.shell.ungranted = true; // …and the shell will not look at it
    await a.relaunch();
    const text = await a.text();
    check("12. a restored tab the shell will not check against its file: it is said", /could not check/i.test(text) && text.includes("a.mei"), text.slice(0, 300));
    check("12. …and the tab is kept as it was, not replaced", (await a.doc()).includes('pname="d"') && !(await a.doc()).includes(EXTERNAL));
    check("12. …without a question", a.shell.asked.length === 0 && !a.shell.calls.includes("read_score"), a.shell.calls.join(","));
    await a.close();
  }
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : "\nALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
