//! The battuta shell — desktop (Windows, macOS, Linux) and mobile (iPadOS,
//! Android tablets) from one crate. `run()` is the entry both use: desktop
//! through `main.rs`, mobile through the generated Xcode / Gradle projects.
//! Desktop-only services — native dialogs (`rfd`), folder watching
//! (`notify`) — are `#[cfg(desktop)]`; tablets go through the OS document
//! picker and battuta's native plugin (phase 10). MIDI (`midir`) is the
//! shell's wherever the WebView has no Web MIDI: desktop and iPadOS.

/// IPC benchmark: echo an SVG-sized string back to the webview.
#[tauri::command]
fn bench_echo(payload: String) -> String {
    payload
}

/// Forward webview console/errors to stderr (headless diagnostics). Debug
/// builds on iOS also append them to `shell.log` in the app's data folder:
/// a network-paired iPad relays no stderr to the Mac, and
/// `xcrun devicectl device copy from` fetches the file (the device smoke).
#[tauri::command]
fn js_log(_app: tauri::AppHandle, msg: String) {
    eprintln!("[js] {msg}");
    #[cfg(all(target_os = "ios", debug_assertions))]
    {
        use std::io::Write;
        use tauri::Manager;
        if let Ok(dir) = _app.path().app_data_dir() {
            let _ = std::fs::create_dir_all(&dir);
            if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("shell.log")) {
                let _ = writeln!(f, "[js] {msg}");
            }
        }
    }
}

/// The stylus probe's page half (1.3.0; debug builds on mobile): the page's
/// own pen pointer events, summarised a line per stroke and per hover. Step 0
/// compared them with the native side's; with capture on it checks that the
/// page gets no pen at all. To logcat through the console on Android, to
/// `shell.log` through `js_log` on iOS.
/// Debug builds: granita's own fixtures (plugins/battuta-mobile/granita,
/// from granita's `scripts/shell_fixtures.py`) run through `stylus_recognize`
/// once the page is up — each symbol's class against PyTorch's, to
/// `shell.log` on iOS and logcat on Android. The native rasteriser is not
/// Pillow, so a confidence differs a little; a class should not.
/// The tablets' probe of phase 12 (debug builds on a tablet or a phone
/// only): what the desktop's smoke and browser checks hold, tried where
/// they cannot reach — this WebView, this file system. A line each to
/// `shell.log` (iOS) and logcat (Android), `probe10:` first:
///   - the content security policy: the page is refused the one harmless
///     thing it forbids (and a debug shell logs every violation as `csp:`);
///   - the files: a score saved twice to a file of the probe's own in the
///     app's TEMPORARY folder — never the user's — the second shorter than
///     the first (the write that replaces), read back with `read_score`,
///     its time asked;
///   - the loader: a prefixed score with a space between two inline
///     elements, opened and saved by this WebView's own parser;
///   - the engraving on the page: shapes and text only.
#[cfg(all(mobile, debug_assertions))]
const PHASE12_PROBE: &str = r#"setTimeout(async () => {
  const T = window.__TAURI__;
  const inv = T && T.core && T.core.invoke;
  if (!inv) return;
  const log = (m) => { console.info('probe10: ' + m); inv('js_log', { msg: 'probe10: ' + m }).catch(() => undefined); };
  try {
    let refused = false;
    try { new Function('return 1')(); } catch (_) { refused = true; }
    log('policy ' + (refused ? 'in force' : 'NOT in force'));
    const dir = await T.path.tempDir();
    const path = dir + (dir.endsWith('/') ? '' : '/') + 'battuta-probe10.mei';
    const long = '<mei>' + 'x'.repeat(4000) + '</mei>';
    const short = '<mei/>';
    await inv('save_score', { path, contents: long });
    const time = await inv('file_mtime', { path });
    await inv('save_score', { path, contents: short });
    const back = await inv('read_score', { path });
    log('files ' + (back === short && typeof time === 'number' ? 'ok (saved twice, the shorter one read back, a time)' : 'WRONG (read ' + String(back).length + ' chars, time ' + typeof time + ')'));
    const Session = window.__SESSION__ && window.__SESSION__.constructor;
    if (!Session) log('loader: no session handle');
    else {
      const MEI = 'http://www.music-encoding.org/ns/mei';
      const s = new Session('<?xml version="1.0"?><mei:mei xmlns:mei="' + MEI + '" meiversion="5.0"><mei:meiHead><mei:fileDesc><mei:titleStmt><mei:title>Sonata <mei:rend>in</mei:rend> <mei:rend>C</mei:rend></mei:title></mei:titleStmt><mei:pubStmt/></mei:fileDesc></mei:meiHead><mei:music><mei:body><mei:mdiv><mei:score><mei:scoreDef><mei:staffGrp><mei:staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></mei:staffGrp></mei:scoreDef><mei:section><mei:measure n="1"><mei:staff n="1"><mei:layer n="1"><mei:note pname="c" oct="4" dur="1"/></mei:layer></mei:staff></mei:measure></mei:section></mei:score></mei:mdiv></mei:body></mei:music></mei:mei>');
      const out = s.saveDocument();
      const ok = s.score.measures.length === 1 && out.includes('</rend> <rend>') && out.includes('<mei xmlns="' + MEI + '"') && new Session(out).saveDocument() === out;
      log('loader ' + (ok ? 'ok (a prefixed score, its inline space kept, saved as MEI)' : 'WRONG'));
    }
    const drawn = document.querySelectorAll('.tile svg').length;
    const odd = [...document.querySelectorAll('.tile svg *')].filter((e) => /^(script|image|foreignobject|a|set|iframe)$/i.test(e.localName) || [...e.attributes].some((a) => /^on/i.test(a.name))).length;
    log('engraving ' + (drawn > 0 && odd === 0 ? 'ok' : 'WRONG') + ' (' + drawn + ' drawings, ' + odd + ' things off the allow-list)');
    log('done');
  } catch (e) {
    log('FAILED ' + ((e && e.message) || e));
  }
}, 7000);"#;

#[cfg(all(mobile, debug_assertions))]
const GRANITA_FIXTURES: &str = include_str!("../plugins/battuta-mobile/granita/fixtures.json");
#[cfg(all(mobile, debug_assertions))]
fn granita_probe() -> String {
    r#"console.info('[granita] probe armed');
setTimeout(async () => {
  const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
  if (!inv) { console.info('[granita] no invoke'); return; }
  // The console reaches logcat on Android; js_log reaches shell.log on iOS.
  const log = (m) => { console.info('[granita] ' + m); inv('js_log', { msg: '[granita] ' + m }).catch(() => undefined); };
  try {
  const fx = FIXTURES;
  let agree = 0, worst = 0, ms = 0;
  for (const f of fx.fixtures) {
    const c = f.context;
    const t0 = performance.now();
    try {
      const top = await inv('stylus_recognize', { strokes: f.strokes, staffSpace: fx.staff.staff_space, context: { yStaff: c.y_staff, xMeasure: c.x_measure, barline: c.barline, noteDx: c.note_dx, noteDy: c.note_dy, noteW: c.note_w, noteH: c.note_h, width: c.width, height: c.height } });
      ms += performance.now() - t0;
      const best = top[0] || { label: '-', confidence: 0 };
      const ok = best.label === f.top.label;
      if (ok) agree++;
      worst = Math.max(worst, Math.abs(best.confidence - f.top.confidence));
      log(`${f.drawn_as}: ${best.label} ${(best.confidence * 100).toFixed(0)} % (reference ${f.top.label} ${(f.top.confidence * 100).toFixed(0)} %)${ok ? '' : ' MISMATCH'}`);
    } catch (e) {
      log(`${f.drawn_as}: FAILED ${e}`);
    }
  }
  log(`${agree} of ${fx.fixtures.length} top-1 agree, max |Δ confidence| ${worst.toFixed(3)}, ${(ms / fx.fixtures.length).toFixed(1)} ms per symbol, the first with the model's loading`);
  } catch (e) {
    log(`probe FAILED ${e}`);
  }
}, 6000);"#
        .replace("FIXTURES", GRANITA_FIXTURES)
}

#[cfg(all(mobile, debug_assertions))]
const STYLUS_PAGE_PROBE: &str = r#"(() => {
  if (window.__STYLUS_PAGE_PROBE__) return;
  window.__STYLUS_PAGE_PROBE__ = true;
  const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
  const log = (m) => {
    const line = '[stylus-page] ' + new Date().toISOString().slice(11, 23) + ' ' + m;
    console.info(line);
    if (inv) inv('js_log', { msg: line }).catch(() => undefined);
  };
  const deg = (r) => (r === undefined ? '-' : Math.round((r * 180) / Math.PI));
  const desc = (e) => `at ${e.clientX.toFixed(1)},${e.clientY.toFixed(1)} pressure ${e.pressure.toFixed(2)} tilt ${e.tiltX},${e.tiltY} twist ${e.twist} altitude ${deg(e.altitudeAngle)} azimuth ${deg(e.azimuthAngle)} buttons ${e.buttons} button ${e.button}`;
  let s = null;
  let hover = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'pen') return;
    if (hover) { log(`hover ends (touch) after ${(e.timeStamp - hover.t).toFixed(0)} ms: ${hover.n} moves`); hover = null; }
    s = { t: e.timeStamp, n: 0, c: 0, p: 0, x: e.clientX, y: e.clientY, travel: 0, lo: e.pressure, hi: e.pressure };
    log('down ' + desc(e));
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'pen') return;
    if (s) {
      s.n++;
      s.c += e.getCoalescedEvents ? e.getCoalescedEvents().length : 1;
      s.p += e.getPredictedEvents ? e.getPredictedEvents().length : 0;
      s.travel += Math.hypot(e.clientX - s.x, e.clientY - s.y);
      s.x = e.clientX; s.y = e.clientY;
      s.lo = Math.min(s.lo, e.pressure); s.hi = Math.max(s.hi, e.pressure);
    } else {
      if (!hover) { hover = { t: e.timeStamp, n: 0 }; log('hover begins ' + desc(e)); }
      hover.n++;
    }
  }, true);
  const end = (kind) => (e) => {
    if (e.pointerType !== 'pen' || !s) return;
    const ms = e.timeStamp - s.t;
    log(`${kind} after ${ms.toFixed(0)} ms: ${s.n} moves, ${s.c} coalesced (${((s.c * 1000) / Math.max(ms, 1)).toFixed(0)} Hz), ${s.p} predicted; travel ${s.travel.toFixed(0)} px; pressure ${s.lo.toFixed(2)}–${s.hi.toFixed(2)}; ` + desc(e));
    s = null;
  };
  document.addEventListener('pointerup', end('up'), true);
  document.addEventListener('pointercancel', end('CANCELLED'), true);
  document.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'pen' || e.target !== document.documentElement || !hover || s) return;
    log(`hover ends after ${(e.timeStamp - hover.t).toFixed(0)} ms: ${hover.n} moves`);
    hover = null;
  }, true);
  document.addEventListener('contextmenu', (e) => log(`contextmenu (a long press?) pointerType ${e.pointerType || '-'}`), true);
  const P = typeof PointerEvent !== 'undefined' ? PointerEvent.prototype : {};
  log(`page probe on: getCoalescedEvents ${'getCoalescedEvents' in P}, getPredictedEvents ${'getPredictedEvents' in P}, altitudeAngle ${'altitudeAngle' in P}`);
})();"#;

/// IPC benchmark: persist results and exit (used by headless bench runs).
#[tauri::command]
fn bench_report(report: String) {
    // A debug build's tool: a released shell writes no file for the page.
    if !cfg!(debug_assertions) {
        let _ = report;
        return;
    }
    let path =
        std::env::var("BATTUTA_BENCH_OUT").unwrap_or_else(|_| "/tmp/battuta-ipc-bench.json".into());
    if let Err(e) = std::fs::write(&path, &report) {
        eprintln!("bench_report: failed to write {path}: {e}");
    }
    if std::env::var("BATTUTA_BENCH_EXIT").as_deref() == Ok("1") {
        std::process::exit(0);
    }
}

/// Point a dialog at the last-used folder (the frontend remembers it in
/// its settings and passes it back) — only when it still exists.
#[cfg(desktop)]
fn starting_dir(dir: Option<String>) -> Option<std::path::PathBuf> {
    let d = dir.map(std::path::PathBuf::from).filter(|d| d.is_dir());
    eprintln!("[shell] dialog starting dir: {d:?}");
    d
}

/// Native open dialog: returns (path, contents) or None when cancelled.
/// Extensions the open dialog offers — MEI plus every Verovio-importable
/// format (kept in sync with formats.ts by the frontend's import table).

/// Minimal base64 (no external crate): .mxl is a zip, and Tauri's IPC
/// carries strings — the frontend decodes with atob.
fn to_base64(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

/// The open dialog. Its filter and the extensions that must arrive as bytes
/// come from the frontend's formats registry (a plugin's declared import
/// widens both before its code loads); MEI alone when nothing is passed.
#[cfg(desktop)]
#[tauri::command]
async fn open_score(grants: tauri::State<'_, Grants>, dir: Option<String>, exts: Option<Vec<String>>, binary_exts: Option<Vec<String>>) -> Result<Option<(String, String)>, String> {
    let exts = exts.unwrap_or_else(|| vec!["mei".to_owned()]);
    let ext_refs: Vec<&str> = exts.iter().map(String::as_str).collect();
    let mut dialog = rfd::AsyncFileDialog::new()
        .add_filter("scores", &ext_refs)
        .set_title("Open score");
    if let Some(d) = starting_dir(dir) {
        dialog = dialog.set_directory(d);
    }
    let Some(file) = dialog.pick_file().await
    else {
        return Ok(None);
    };
    let path = file.path().to_path_buf();
    grants.file(&path); // picked in the dialog: the tab may save back to it
    // A `binary` import (a zip such as .mxl) is base64'd: Tauri's IPC carries
    // strings, and the frontend decodes by the extension it detects.
    let binary = binary_exts.unwrap_or_default();
    let contents = if path.extension().is_some_and(|e| binary.iter().any(|b| e.eq_ignore_ascii_case(b))) {
        to_base64(&std::fs::read(&path).map_err(|e| e.to_string())?)
    } else {
        std::fs::read_to_string(&path).map_err(|e| e.to_string())?
    };
    Ok(Some((path.to_string_lossy().into_owned(), contents)))
}

/// Export save dialog: any format the frontend produces, as raw bytes.
#[cfg(desktop)]
#[tauri::command]
async fn export_file(bytes: Vec<u8>, suggested: String, dir: Option<String>) -> Result<Option<String>, String> {
    let ext = suggested.rsplit('.').next().unwrap_or("").to_owned();
    let mut dialog = rfd::AsyncFileDialog::new()
        .add_filter(ext.clone(), &[ext])
        .set_file_name(&suggested)
        .set_title("Export");
    if let Some(d) = starting_dir(dir) {
        dialog = dialog.set_directory(d);
    }
    let Some(file) = dialog.save_file().await
    else {
        return Ok(None);
    };
    let path = file.path().to_path_buf();
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Native OK/Cancel confirm. The webview's own window.confirm is a
/// SILENT NO-OP in wry (immediately returns false), so every
/// destructive-action guard (dirty-tab close, overwrite prompts, paste
/// warnings) routes through this dialog in the shell.
#[cfg(desktop)]
#[tauri::command]
async fn confirm_dialog(title: String, message: String) -> bool {
    rfd::AsyncMessageDialog::new()
        .set_level(rfd::MessageLevel::Warning)
        .set_title(&title)
        .set_description(&message)
        .set_buttons(rfd::MessageButtons::OkCancel)
        .show()
        .await
        == rfd::MessageDialogResult::Ok
}

// --- workspace (slice 9a): the folders the user opened, read-only and SCOPED ---
//
// The host's `ctx.workspace` facade calls these. Roots are the folders
// picked through `workspace_pick_folder` (or re-admitted with
// `workspace_open_folder` from a plugin's persisted setting); every list,
// read and watch is refused outside them. No fs plugin, no broad
// permission: the scope is exactly what the user pointed at.

// --- what the user granted (phase 12, slice 5) ------------------------------
//
// `save_score`, `read_score` and `file_mtime` took any path the page gave
// them, and `workspace_open_folder` admitted any folder. The page is
// battuta's own code — but it also draws what a score contains, and a
// command that trusts the page trusts every score. So the shell keeps its
// own record of what the USER pointed at, and answers for nothing else:
//
//   a FILE    opened or saved through a native dialog, or handed to the app
//             at launch (a double-click, `battuta score.mei`);
//   a FOLDER  picked through the native dialog — and everything in it, at
//             any depth, read and saved without a question (the user,
//             2026-11-20: as VS Code does it — nobody working in a cloned
//             folder of hundreds of scores is asked anything).
//
// The record is a file in the app's data folder, so a grant outlives a
// restart: a restored tab saves, the folder view reopens its folder. The
// page cannot add to it — only a dialog, a launch argument or the pick can.
// A path on neither list is refused with an error that starts "not
// granted", and the page falls back to the save-as dialog (which grants).
//
// Desktop only. On the tablets the system confines the app to its own
// folder and to what its pickers granted (security-scoped bookmarks,
// persisted tree permissions): that is the scope there, unchanged.

#[cfg(any(desktop, test))]
const GRANTED_FILES_MAX: usize = 1000;
#[cfg(any(desktop, test))]
const GRANTED_FOLDERS_MAX: usize = 200;
#[cfg(any(desktop, test))]
const NOT_GRANTED: &str = "not granted";

/// A path as the lists hold it: canonical (links resolved, no `..`). A file
/// that does not exist — not yet, or not any more — is named through its
/// folder, which must: a tab whose file was deleted still saves.
#[cfg(any(desktop, test))]
fn grant_key(path: &std::path::Path) -> Option<std::path::PathBuf> {
    if let Ok(c) = std::fs::canonicalize(path) {
        return Some(c);
    }
    let parent = std::fs::canonicalize(path.parent()?).ok()?;
    Some(parent.join(path.file_name()?))
}

#[cfg(any(desktop, test))]
#[derive(Default, Clone, serde::Serialize, serde::Deserialize)]
struct GrantList {
    #[serde(default)]
    folders: Vec<std::path::PathBuf>,
    #[serde(default)]
    files: Vec<std::path::PathBuf>,
}

#[cfg(any(desktop, test))]
impl GrantList {
    /// Is this path a granted file, or inside a granted folder?
    fn permits(&self, path: &std::path::Path) -> bool {
        let Some(p) = grant_key(path) else { return false };
        self.files.iter().any(|f| f == &p) || self.folders.iter().any(|d| p.starts_with(d))
    }
    /// Is this folder a granted one, or inside one?
    fn has_folder(&self, path: &std::path::Path) -> bool {
        std::fs::canonicalize(path).is_ok_and(|p| self.folders.iter().any(|d| p.starts_with(d)))
    }
    /// Most recent last; the oldest go when a list is full. True when the list changed.
    fn add(list: &mut Vec<std::path::PathBuf>, key: std::path::PathBuf, max: usize) -> bool {
        if list.last() == Some(&key) {
            return false;
        }
        list.retain(|p| p != &key);
        list.push(key);
        if list.len() > max {
            list.drain(..list.len() - max);
        }
        true
    }
    fn add_file(&mut self, path: &std::path::Path) -> bool {
        grant_key(path).is_some_and(|k| Self::add(&mut self.files, k, GRANTED_FILES_MAX))
    }
    fn add_folder(&mut self, path: &std::path::Path) -> bool {
        std::fs::canonicalize(path).is_ok_and(|k| k.is_dir() && Self::add(&mut self.folders, k, GRANTED_FOLDERS_MAX))
    }
}

/// The lists, and where they are kept — nowhere on a run with in-memory
/// storage (BATTUTA_EPHEMERAL_STORAGE: a test leaves no grant behind).
#[cfg(any(desktop, test))]
#[derive(Default)]
struct Grants {
    list: std::sync::Mutex<GrantList>,
    store: std::sync::Mutex<Option<std::path::PathBuf>>,
}

#[cfg(any(desktop, test))]
impl Grants {
    /// Read the record kept at `store`; a missing or unreadable one is empty.
    fn load(&self, store: Option<std::path::PathBuf>) {
        let kept = store.as_ref().and_then(|p| std::fs::read_to_string(p).ok()).and_then(|t| serde_json::from_str::<GrantList>(&t).ok());
        if let (Ok(mut list), Some(kept)) = (self.list.lock(), kept) {
            *list = kept;
        }
        if let Ok(mut s) = self.store.lock() {
            *s = store;
        }
    }
    fn change(&self, f: impl FnOnce(&mut GrantList) -> bool) {
        let Ok(mut list) = self.list.lock() else { return };
        if !f(&mut list) {
            return;
        }
        let Some(store) = self.store.lock().ok().and_then(|s| s.clone()) else { return };
        if let Some(dir) = store.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        match serde_json::to_vec_pretty(&*list) {
            Ok(bytes) => {
                if let Err(e) = write_replacing(&store, &bytes) {
                    eprintln!("[shell] grants: could not write {}: {e}", store.display());
                }
            }
            Err(e) => eprintln!("[shell] grants: {e}"),
        }
    }
    fn file(&self, path: &std::path::Path) {
        self.change(|l| l.add_file(path));
    }
    fn folder(&self, path: &std::path::Path) {
        self.change(|l| l.add_folder(path));
    }
    fn has_folder(&self, path: &std::path::Path) -> bool {
        self.list.lock().is_ok_and(|l| l.has_folder(path))
    }
    /// Ok for a granted file or one inside a granted folder; otherwise the
    /// error the page knows by its first words.
    fn permits(&self, path: &str) -> Result<(), String> {
        if self.list.lock().is_ok_and(|l| l.permits(std::path::Path::new(path))) {
            Ok(())
        } else {
            Err(format!("{NOT_GRANTED}: {path} was not opened, saved or picked in battuta"))
        }
    }
}

/// The file commands' gate: on the desktop, the path must be granted.
#[cfg(desktop)]
fn granted(app: &tauri::AppHandle, path: &str) -> Result<(), String> {
    use tauri::Manager;
    app.state::<Grants>().permits(path)
}

#[derive(Default)]
struct Workspace {
    roots: std::sync::Mutex<Vec<std::path::PathBuf>>,
    /// Android: picked document trees, as tree paths (see `is_tree_path`).
    #[cfg(target_os = "android")]
    trees: std::sync::Mutex<Vec<String>>,
    #[cfg(desktop)]
    watchers: std::sync::Mutex<std::collections::HashMap<u32, notify::RecommendedWatcher>>,
    #[cfg(desktop)]
    next_watch: std::sync::atomic::AtomicU32,
}

/// The canonical path when it lies under a picked root; an error otherwise.
fn within_roots(ws: &Workspace, path: &str) -> Result<std::path::PathBuf, String> {
    let p = std::fs::canonicalize(path).map_err(|e| format!("{path}: {e}"))?;
    let roots = ws.roots.lock().map_err(|_| "workspace state poisoned".to_string())?;
    if roots.iter().any(|r| p.starts_with(r)) {
        Ok(p)
    } else {
        Err(format!("{path} is outside the opened folders"))
    }
}

fn admit_root(ws: &Workspace, path: &std::path::Path) -> Result<String, String> {
    let c = std::fs::canonicalize(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if !c.is_dir() {
        return Err(format!("{} is not a folder", path.display()));
    }
    let mut roots = ws.roots.lock().map_err(|_| "workspace state poisoned".to_string())?;
    if !roots.iter().any(|r| r == &c) {
        roots.push(c.clone());
    }
    Ok(c.to_string_lossy().into_owned())
}

/// Android: a folder picked there is a document tree with no path; the
/// battuta-mobile plugin gives it one — the tree's URI, then the names
/// down, `/`-separated — so the page's path logic works on it unchanged,
/// and these commands hand such paths to the plugin instead of `std::fs`.
#[cfg(target_os = "android")]
fn is_tree_path(path: &str) -> bool {
    path.starts_with("content://")
}

/// Android: a tree path at or under a picked tree; an error otherwise.
#[cfg(target_os = "android")]
fn within_trees(ws: &Workspace, path: &str) -> Result<(), String> {
    let trees = ws.trees.lock().map_err(|_| "workspace state poisoned".to_string())?;
    if trees.iter().any(|t| path == t || path.starts_with(&format!("{t}/"))) {
        Ok(())
    } else {
        Err(format!("{path} is outside the opened folders"))
    }
}

#[cfg(target_os = "android")]
fn admit_tree(ws: &Workspace, path: &str) -> Result<(), String> {
    let mut trees = ws.trees.lock().map_err(|_| "workspace state poisoned".to_string())?;
    if !trees.iter().any(|t| t == path) {
        trees.push(path.to_string());
    }
    Ok(())
}

/// The native folder dialog; the picked folder becomes a root. With
/// BATTUTA_WORKSPACE_TEST_DIR set (the shell smoke), that folder is picked
/// without a dialog.
#[cfg(desktop)]
#[tauri::command]
async fn workspace_pick_folder(ws: tauri::State<'_, Workspace>, grants: tauri::State<'_, Grants>, dir: Option<String>) -> Result<Option<String>, String> {
    // The smoke's folder, picked without a dialog — in a debug build only.
    if cfg!(debug_assertions) {
        if let Ok(t) = std::env::var("BATTUTA_WORKSPACE_TEST_DIR") {
            grants.folder(std::path::Path::new(&t));
            return admit_root(&ws, std::path::Path::new(&t)).map(Some);
        }
    }
    let mut dialog = rfd::AsyncFileDialog::new().set_title("Open folder");
    if let Some(d) = starting_dir(dir) {
        dialog = dialog.set_directory(d);
    }
    let Some(folder) = dialog.pick_folder().await
    else {
        return Ok(None);
    };
    grants.folder(folder.path()); // remembered: reopened at the next start, everything in it saved unasked
    admit_root(&ws, folder.path()).map(Some)
}

/// The tablets' folder picker (phase 10, M1): the system's, through the
/// battuta-mobile plugin — on iPadOS a path whose security scope it starts
/// and bookmarks, on Android a document tree, its permission persisted.
#[cfg(mobile)]
#[tauri::command]
async fn workspace_pick_folder(app: tauri::AppHandle, ws: tauri::State<'_, Workspace>, dir: Option<String>) -> Result<Option<String>, String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    let _ = dir;
    let Some(path) = app.battuta_mobile().pick_folder()? else {
        return Ok(None);
    };
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        admit_tree(&ws, &path)?;
        return Ok(Some(path));
    }
    admit_root(&ws, std::path::Path::new(&path)).map(Some)
}

/// battuta's own folder on a tablet (phase 10, M1): the app's Documents —
/// "On My iPad › battuta" in the Files app (Info.ios.plist), on Android
/// `Android/data/…/files/Documents`. Where a first save goes, and the
/// folder view's folder until another is picked.
#[cfg(mobile)]
#[tauri::command]
async fn workspace_home(app: tauri::AppHandle, ws: tauri::State<'_, Workspace>) -> Result<String, String> {
    use tauri::Manager;
    let home = app.path().document_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&home).map_err(|e| format!("{}: {e}", home.display()))?;
    admit_root(&ws, &home)
}

/// Pair a Bluetooth MIDI instrument (tablets, M3): Apple's view on iPadOS,
/// a scan and a list on Android. The instrument then arrives as a MIDI
/// device — the CoreMIDI bridge on the iPad, Web MIDI on Android.
#[cfg(mobile)]
#[tauri::command]
async fn midi_bluetooth(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().bluetooth_midi()
}

/// The stylus (1.3.0, phase 11): capture on or off. While on, an Apple
/// Pencil or S Pen stroke that begins on the score (`stylus_area`) is
/// battuta's — the page never sees it, fingers still scroll — and every event the native side sends (strokes per frame,
/// hold, hover, buttons) reaches the page as a `stylus` event, for
/// `host/stylus.tsx`. Async: the native side answers on the UI thread.
#[cfg(mobile)]
#[tauri::command]
async fn stylus_capture(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    use tauri::Emitter;
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    let page = app.clone();
    app.battuta_mobile().stylus_capture(on, move |event| {
        let _ = page.emit("stylus", event);
    })
}

/// The stylus (1.3.0): the score's area, where the pen writes — the page
/// keeps it current while capture is on.
#[cfg(mobile)]
#[tauri::command]
async fn stylus_area(app: tauri::AppHandle, rects: Vec<[f64; 4]>) -> Result<(), String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().stylus_area(rects)
}

/// The stylus (1.3.5, phase 11 M2): granita on a symbol — the classes by
/// confidence, from the native side's model (`ctx.stylus.recognize`).
#[cfg(mobile)]
#[tauri::command]
async fn stylus_recognize(app: tauri::AppHandle, strokes: Vec<Vec<[f64; 2]>>, staff_space: f64, context: Option<tauri_plugin_battuta_mobile::SymbolContext>) -> Result<Vec<tauri_plugin_battuta_mobile::Recognition>, String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().stylus_recognize(strokes, staff_space, context)
}

/// A confirmed symbol to the shell's replies file (`ctx.stylus.reply`, 1.3.10): the replies it holds.
#[cfg(mobile)]
#[tauri::command]
async fn stylus_reply(
    app: tauri::AppHandle,
    label: String,
    strokes: Vec<Vec<Vec<f64>>>,
    staff_space: f64,
    context: Option<tauri_plugin_battuta_mobile::SymbolContext>,
    read: Option<tauri_plugin_battuta_mobile::Recognition>,
) -> Result<u64, String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().stylus_reply(tauri_plugin_battuta_mobile::StylusReply { label, strokes, staff_space, context, read })
}

/// The classifier's last layer retrained on the device from the replies (`ctx.stylus.train`, 1.3.10).
#[cfg(mobile)]
#[tauri::command]
async fn stylus_train(app: tauri::AppHandle) -> Result<tauri_plugin_battuta_mobile::Training, String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().stylus_train()
}

/// The original layer back (`ctx.stylus.resetTraining`, 1.3.10).
#[cfg(mobile)]
#[tauri::command]
async fn stylus_reset_training(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().stylus_reset_training()
}

/// The replies file on the share sheet (`ctx.stylus.shareReplies`, 1.3.10).
#[cfg(mobile)]
#[tauri::command]
async fn stylus_share_replies(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().stylus_share_replies()
}

/// The replies on the device and the layer in use (`ctx.stylus.replies`, 1.3.11).
#[cfg(mobile)]
#[tauri::command]
async fn stylus_replies(app: tauri::AppHandle) -> Result<tauri_plugin_battuta_mobile::Replies, String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().stylus_replies()
}

/// Every reply deleted (`ctx.stylus.deleteReplies`, 1.3.11).
#[cfg(mobile)]
#[tauri::command]
async fn stylus_delete_replies(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().stylus_delete_replies()
}

/// The system share sheet (tablets): AirDrop, Mail, another app.
#[cfg(mobile)]
#[tauri::command]
async fn share_file(app: tauri::AppHandle, name: String, bytes: Vec<u8>) -> Result<bool, String> {
    use tauri_plugin_battuta_mobile::BattutaMobileExt;
    app.battuta_mobile().share(&name, &to_base64(&bytes))
}

/// Re-admit a folder from an earlier session (a plugin persists the path). False when it is gone.
#[tauri::command]
async fn workspace_open_folder(_app: tauri::AppHandle, ws: tauri::State<'_, Workspace>, path: String) -> Result<bool, String> {
    // A folder picked on a tablet reopens through the native side: an
    // Android tree while its permission is held, an iPad folder through its
    // bookmark, which starts its security scope again.
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        let held = _app.battuta_mobile().open_folder(&path)?.is_some();
        if held {
            admit_tree(&ws, &path)?;
        }
        return Ok(held);
    }
    #[cfg(target_os = "ios")]
    {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        if let Some(p) = _app.battuta_mobile().open_folder(&path)? {
            return Ok(p == path && admit_root(&ws, std::path::Path::new(&p)).is_ok());
        }
    }
    // The desktop reopens only a folder the user once picked (or one inside
    // it): the page naming a folder is not the user picking it.
    #[cfg(desktop)]
    {
        use tauri::Manager;
        if !_app.state::<Grants>().has_folder(std::path::Path::new(&path)) {
            return Ok(false);
        }
    }
    Ok(admit_root(&ws, std::path::Path::new(&path)).is_ok())
}

/// Rename a file or folder IN PLACE (same parent) under a picked root —
/// the workspace's first write (2026-10-11, the folder view's rename).
/// `new_name` is a name, never a path. Refused: an empty, `.`, `..` or
/// dot-led name (hidden entries are not listed, so the entry would vanish),
/// a separator or NUL in it, a picked root itself (its path is the scope),
/// anything outside the roots, and an existing target — except the entry
/// itself under another case, which is how a case-only rename looks on a
/// case-insensitive disk. Returns the new path (the old one when the name
/// did not change).
fn rename_within(roots: &[std::path::PathBuf], path: &str, new_name: &str) -> Result<std::path::PathBuf, String> {
    let name = valid_name(new_name)?;
    let src = std::fs::canonicalize(path).map_err(|e| format!("{path}: {e}"))?;
    if !roots.iter().any(|r| src.starts_with(r)) {
        return Err(format!("{path} is outside the opened folders"));
    }
    if roots.iter().any(|r| r == &src) {
        return Err("the opened folder itself cannot be renamed here".into());
    }
    let parent = src.parent().ok_or_else(|| format!("{path} has no parent folder"))?;
    let dst = parent.join(name);
    if src.file_name().map(|n| n == std::ffi::OsStr::new(name)).unwrap_or(false) {
        return Ok(src);
    }
    if dst.exists() {
        let same = std::fs::canonicalize(&dst).map(|d| d == src).unwrap_or(false);
        if !same {
            return Err(format!("\"{name}\" already exists in this folder"));
        }
    }
    std::fs::rename(&src, &dst).map_err(|e| format!("could not rename: {e}"))?;
    Ok(dst)
}

#[tauri::command]
async fn workspace_rename(_app: tauri::AppHandle, ws: tauri::State<'_, Workspace>, path: String, new_name: String) -> Result<String, String> {
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        within_trees(&ws, &path)?;
        if ws.trees.lock().map_err(|_| "workspace state poisoned".to_string())?.iter().any(|t| t == &path) {
            return Err("a picked folder itself cannot be renamed here".into());
        }
        return _app.battuta_mobile().rename(&path, valid_name(&new_name)?);
    }
    let roots = ws.roots.lock().map_err(|_| "workspace state poisoned".to_string())?.clone();
    rename_within(&roots, &path, &new_name).map(|p| p.to_string_lossy().into_owned())
}

/// A name a workspace write may give an entry, trimmed: not empty, `.` or
/// `..`, no separator or NUL (a name, never a path), not dot-led (hidden
/// entries are not listed, so it would vanish). Shared by rename and create.
fn valid_name(raw: &str) -> Result<&str, String> {
    let name = raw.trim();
    if name.is_empty() || name == "." || name == ".." {
        return Err("a name is required".into());
    }
    if name.contains('/') || name.contains('\\') || name.contains('\0') {
        return Err(format!("\"{name}\" is not a name: it contains a separator"));
    }
    if name.starts_with('.') {
        return Err(format!("\"{name}\" starts with a dot: it would be hidden from the list"));
    }
    Ok(name)
}

/// Create a folder (`contents` None) or a file with `contents` IN a folder
/// under a picked root — the root itself included. Create-only: an existing
/// name is refused, and the file is opened `create_new`, so a race with
/// another program cannot overwrite either (2026-10-11, the folder view's
/// new score and new folder). Returns the new path.
fn create_within(roots: &[std::path::PathBuf], dir: &str, raw_name: &str, contents: Option<&str>) -> Result<std::path::PathBuf, String> {
    let name = valid_name(raw_name)?;
    let d = std::fs::canonicalize(dir).map_err(|e| format!("{dir}: {e}"))?;
    if !roots.iter().any(|r| d.starts_with(r)) {
        return Err(format!("{dir} is outside the opened folders"));
    }
    if !d.is_dir() {
        return Err(format!("{dir} is not a folder"));
    }
    let dst = d.join(name);
    if dst.exists() {
        return Err(format!("\"{name}\" already exists in this folder"));
    }
    match contents {
        None => std::fs::create_dir(&dst).map_err(|e| format!("could not create the folder: {e}"))?,
        Some(text) => {
            use std::io::Write;
            let mut f = std::fs::OpenOptions::new().write(true).create_new(true).open(&dst).map_err(|e| format!("could not create the file: {e}"))?;
            f.write_all(text.as_bytes()).map_err(|e| format!("could not write the file: {e}"))?;
        }
    }
    Ok(dst)
}

#[tauri::command]
async fn workspace_create_folder(_app: tauri::AppHandle, ws: tauri::State<'_, Workspace>, path: String, name: String) -> Result<String, String> {
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        within_trees(&ws, &path)?;
        return _app.battuta_mobile().create_folder(&path, valid_name(&name)?);
    }
    let roots = ws.roots.lock().map_err(|_| "workspace state poisoned".to_string())?.clone();
    create_within(&roots, &path, &name, None).map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
async fn workspace_create_file(_app: tauri::AppHandle, ws: tauri::State<'_, Workspace>, path: String, name: String, contents: String) -> Result<String, String> {
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        within_trees(&ws, &path)?;
        return _app.battuta_mobile().create_file(&path, valid_name(&name)?, &contents);
    }
    let roots = ws.roots.lock().map_err(|_| "workspace state poisoned".to_string())?.clone();
    create_within(&roots, &path, &name, Some(&contents)).map(|p| p.to_string_lossy().into_owned())
}

#[derive(serde::Serialize)]
struct DirEntryOut {
    name: String,
    path: String,
    kind: &'static str,
}

/// The entries of a folder under a root: folders first, then files, by name; hidden entries skipped.
#[tauri::command]
async fn workspace_read_dir(_app: tauri::AppHandle, ws: tauri::State<'_, Workspace>, path: String) -> Result<Vec<DirEntryOut>, String> {
    let mut out = Vec::new();
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        within_trees(&ws, &path)?;
        for e in _app.battuta_mobile().list_dir(&path)? {
            out.push(DirEntryOut { name: e.name, path: e.path, kind: if e.is_dir { "dir" } else { "file" } });
        }
        out.sort_by(|a, b| (a.kind != "dir").cmp(&(b.kind != "dir")).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
        return Ok(out);
    }
    let p = within_roots(&ws, &path)?;
    for entry in std::fs::read_dir(&p).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let ft = entry.file_type().map_err(|e| e.to_string())?;
        let kind = if ft.is_dir() {
            "dir"
        } else if ft.is_file() {
            "file"
        } else {
            continue;
        };
        out.push(DirEntryOut { name, path: entry.path().to_string_lossy().into_owned(), kind });
    }
    out.sort_by(|a, b| (a.kind != "dir").cmp(&(b.kind != "dir")).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

/// A file under a root, as text — or base64 when its extension is one the
/// frontend's formats registry reads as bytes (the open dialog's rule).
#[tauri::command]
async fn workspace_read_file(_app: tauri::AppHandle, ws: tauri::State<'_, Workspace>, path: String, binary_exts: Option<Vec<String>>) -> Result<String, String> {
    let binary = binary_exts.unwrap_or_default();
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        within_trees(&ws, &path)?;
        let name = path.rsplit('/').next().unwrap_or_default();
        let is_binary = name.rsplit_once('.').is_some_and(|(_, e)| binary.iter().any(|b| e.eq_ignore_ascii_case(b)));
        return _app.battuta_mobile().read_file(&path, is_binary);
    }
    let p = within_roots(&ws, &path)?;
    if p.extension().is_some_and(|e| binary.iter().any(|b| e.eq_ignore_ascii_case(b))) {
        Ok(to_base64(&std::fs::read(&p).map_err(|e| e.to_string())?))
    } else {
        std::fs::read_to_string(&p).map_err(|e| e.to_string())
    }
}

/// Watch a folder under a root, recursively. Events reach the frontend as
/// `workspace-change` { id, path, kind }; the facade coalesces them.
#[cfg(desktop)]
#[tauri::command]
fn workspace_watch(app: tauri::AppHandle, ws: tauri::State<'_, Workspace>, path: String) -> Result<u32, String> {
    use notify::Watcher;
    use tauri::Emitter;
    let p = within_roots(&ws, &path)?;
    let id = ws.next_watch.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
    let mut watcher = notify::recommended_watcher(move |res: Result<notify::Event, notify::Error>| {
        let Ok(ev) = res else { return };
        let kind = match ev.kind {
            notify::EventKind::Create(_) => "created",
            notify::EventKind::Remove(_) => "removed",
            notify::EventKind::Modify(_) => "modified",
            _ => return,
        };
        for path in ev.paths {
            // Canonical, like every path this service hands out (roots and
            // entries are canonicalised), so a listener can compare the
            // event's path with one it got from `read_dir`: macOS reports
            // `/var/folders/…` for a root admitted as `/private/var/…`.
            let path = std::fs::canonicalize(&path).unwrap_or(path);
            let _ = app.emit("workspace-change", serde_json::json!({ "id": id, "path": path.to_string_lossy(), "kind": kind }));
        }
    })
    .map_err(|e| e.to_string())?;
    watcher.watch(&p, notify::RecursiveMode::Recursive).map_err(|e| e.to_string())?;
    ws.watchers.lock().map_err(|_| "workspace state poisoned".to_string())?.insert(id, watcher);
    Ok(id)
}

#[cfg(desktop)]
#[tauri::command]
fn workspace_unwatch(ws: tauri::State<'_, Workspace>, id: u32) {
    if let Ok(mut w) = ws.watchers.lock() {
        w.remove(&id); // dropping the watcher stops it
    }
}

/// Modification time (ms since epoch) of a file, for the external-change
/// guard: save compares this against the value recorded at open/save and
/// alerts before overwriting edits made by another program.
#[tauri::command]
async fn file_mtime(_app: tauri::AppHandle, path: String) -> Result<Option<i64>, String> {
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        return Ok(_app.battuta_mobile().mtime(&path).ok().flatten());
    }
    // Not granted is an ERROR, never "no time": the page reads no time as
    // "the file is gone" and would star the tab.
    #[cfg(desktop)]
    granted(&_app, &path)?;
    let mtime = || -> Option<i64> {
        let m = std::fs::metadata(&path).ok()?.modified().ok()?;
        Some(m.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64)
    };
    Ok(mtime())
}

/// Write a score so that a crash, a kill or a full disk mid-save cannot
/// leave it cut short (phase 12, slice 4): the bytes go to a new file
/// beside it, are flushed to the disk, and that file is renamed over the
/// score — until the rename the score on disk is the old one, whole.
/// `std::fs::write`, which this replaces, truncates first and writes after.
/// A link is written THROUGH (the link stays, its target is replaced) and
/// the new file takes the old one's permissions. Where no file can be made
/// beside the score — a folder that only lets the file itself be written —
/// or the rename is refused, the save still happens the old way, in place:
/// never worse than before.
fn write_replacing(path: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let target = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let beside = || -> std::io::Result<()> {
        let dir = target.parent().ok_or_else(|| std::io::Error::other("no parent folder"))?;
        let name = target.file_name().ok_or_else(|| std::io::Error::other("no file name"))?;
        // Dot-led, so a folder listing skips it for the instant it exists.
        let tmp = dir.join(format!(".{}.battuta-{}.tmp", name.to_string_lossy(), std::process::id()));
        let _ = std::fs::remove_file(&tmp); // one a killed save left behind
        let written = (|| {
            let mut f = std::fs::OpenOptions::new().write(true).create_new(true).open(&tmp)?;
            f.write_all(bytes)?;
            f.sync_all()?;
            if let Ok(meta) = std::fs::metadata(&target) {
                let _ = std::fs::set_permissions(&tmp, meta.permissions());
            }
            std::fs::rename(&tmp, &target)
        })();
        if written.is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
        written
    };
    beside().or_else(|_| std::fs::write(&target, bytes))
}

/// Silent save to a known path (ctrl+s on an already-saved score).
#[tauri::command]
async fn save_score(_app: tauri::AppHandle, path: String, contents: String) -> Result<(), String> {
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        return _app.battuta_mobile().write_file(&path, &contents);
    }
    #[cfg(desktop)]
    granted(&_app, &path)?;
    write_replacing(std::path::Path::new(&path), contents.as_bytes()).map_err(|e| e.to_string())
}

/// A score's text, by the path a tab holds (phase 12, slice 4): a restored
/// tab whose file changed while battuta was closed takes the file's
/// content. Like `save_score` and `file_mtime`, on the desktop it answers
/// only for a granted path (slice 5).
#[tauri::command]
async fn read_score(_app: tauri::AppHandle, path: String) -> Result<String, String> {
    #[cfg(target_os = "android")]
    if is_tree_path(&path) {
        use tauri_plugin_battuta_mobile::BattutaMobileExt;
        return _app.battuta_mobile().read_file(&path, false);
    }
    #[cfg(desktop)]
    granted(&_app, &path)?;
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

/// Save-as dialog: returns the chosen path, or None when cancelled.
#[cfg(desktop)]
#[tauri::command]
async fn save_score_as(grants: tauri::State<'_, Grants>, contents: String, suggested: String, dir: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = rfd::AsyncFileDialog::new()
        .add_filter("MEI scores", &["mei"])
        .set_file_name(&suggested)
        .set_title("Save score");
    if let Some(d) = starting_dir(dir) {
        dialog = dialog.set_directory(d);
    }
    let Some(file) = dialog.save_file().await
    else {
        return Ok(None);
    };
    let path = file.path().to_path_buf();
    write_replacing(&path, contents.as_bytes()).map_err(|e| e.to_string())?;
    grants.file(&path); // named in the dialog: later saves go there unasked
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// MIDI OUTPUT bridge for playback-to-MIDI mode (the webview has no Web
/// MIDI here): the frontend opens every output port once, then streams
/// note events through midi_send. Ports are deduped by name — the same
/// driver quirk as inputs. Dropping a connection closes it.
#[cfg(not(target_os = "android"))]
struct MidiOut(std::sync::Mutex<Vec<midir::MidiOutputConnection>>);

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn midi_open_outputs(state: tauri::State<MidiOut>) -> Vec<String> {
    let mut conns = state.0.lock().expect("midi-out lock");
    conns.clear(); // reconnect fresh; drop = close
    let mut names = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let Ok(probe) = midir::MidiOutput::new("battuta-out-probe") else {
        return names;
    };
    for port in probe.ports() {
        let Ok(name) = probe.port_name(&port) else { continue };
        if !seen.insert(name.clone()) {
            continue; // duplicate-named port: same device twice
        }
        let Ok(out) = midir::MidiOutput::new("battuta-out") else { continue };
        if let Ok(conn) = out.connect(&port, "battuta-play") {
            conns.push(conn);
            names.push(name);
        }
    }
    // ALSO publish a virtual SOURCE named "battuta": consumer apps that
    // LISTEN to sources instead of exposing a destination (midi-sink, and
    // anything that treats apps like keyboards) can only hear us this way.
    // WinMM has no virtual ports, so Windows sends to destinations only.
    #[cfg(not(target_os = "windows"))]
    {
        use midir::os::unix::VirtualOutput;
        if let Ok(out) = midir::MidiOutput::new("battuta-out") {
            if let Ok(conn) = out.create_virtual("battuta") {
                conns.push(conn);
                names.push("battuta (virtual source)".into());
            }
        }
    }
    eprintln!("[shell] midi outputs: {names:?}");
    names
}

/// Uncheck: drop the connections AND the published virtual source, so
/// "battuta" doesn't linger in other apps' device lists.
#[cfg(not(target_os = "android"))]
#[tauri::command]
fn midi_close_outputs(state: tauri::State<MidiOut>) {
    state.0.lock().expect("midi-out lock").clear();
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn midi_send(state: tauri::State<MidiOut>, data: Vec<u8>) {
    let mut conns = state.0.lock().expect("midi-out lock");
    for c in conns.iter_mut() {
        let _ = c.send(&data);
    }
}

/// Native MIDI: WebKitGTK and the iPad's WebKit have no Web MIDI API, so the
/// shell bridges it (CoreMIDI on macOS and iPadOS) —
/// every input port is connected and note on/off events stream to the
/// webview as Tauri events ("midi-note"), with the device list on
/// "midi-devices". A 2s poll handles hot-plug (midir has no callbacks).
#[cfg(not(target_os = "android"))]
fn spawn_midi(app: tauri::AppHandle) {
    use tauri::Emitter;
    std::thread::spawn(move || {
        // Smoke-test path: fake a device and a short note without hardware.
        if cfg!(debug_assertions) && std::env::var("BATTUTA_MIDI_TEST").as_deref() == Ok("1") {
            std::thread::sleep(std::time::Duration::from_millis(4000));
            let _ = app.emit("midi-devices", vec!["Test Piano (fake)".to_string()]);
            std::thread::sleep(std::time::Duration::from_millis(1000));
            let _ = app.emit("midi-note", (60u8, true));
            std::thread::sleep(std::time::Duration::from_millis(200));
            let _ = app.emit("midi-note", (60u8, false));
            return;
        }
        let mut connections: Vec<midir::MidiInputConnection<()>> = Vec::new();
        let mut last_names: Vec<String> = Vec::new();
        loop {
            let names = (|| -> Option<Vec<String>> {
                let mut probe = midir::MidiInput::new("battuta-probe").ok()?;
                probe.ignore(midir::Ignore::None);
                // Some drivers (seen on Windows) register the same device
                // as TWO ports; connecting both would deliver every note
                // twice — dedupe by name here and when connecting below.
                // Our OWN virtual playback source is excluded: connecting
                // to it would feed MIDI playback back into note entry.
                let mut seen = std::collections::HashSet::new();
                Some(
                    probe
                        .ports()
                        .iter()
                        .filter_map(|p| probe.port_name(p).ok())
                        .filter(|n| !n.contains("battuta"))
                        .filter(|n| seen.insert(n.clone()))
                        .collect(),
                )
            })()
            .unwrap_or_default();
            if names != last_names {
                connections.clear(); // drop = disconnect
                if let Ok(probe) = midir::MidiInput::new("battuta-probe") {
                    let mut connected = std::collections::HashSet::new();
                    for port in probe.ports() {
                        // duplicate-named port: same device, skip (see above);
                        // our own virtual source: NEVER (feedback loop).
                        let Ok(port_name) = probe.port_name(&port) else { continue };
                        if port_name.contains("battuta") || !connected.insert(port_name) {
                            continue;
                        }
                        let Ok(mut input) = midir::MidiInput::new("battuta") else { continue };
                        input.ignore(midir::Ignore::None);
                        let app2 = app.clone();
                        if let Ok(conn) = input.connect(
                            &port,
                            "battuta-in",
                            move |_ts, msg, _| {
                                if msg.len() >= 3 {
                                    let status = msg[0] & 0xF0;
                                    let (note, vel) = (msg[1], msg[2]);
                                    if status == 0x90 && vel > 0 {
                                        let _ = app2.emit("midi-note", (note, true));
                                    } else if status == 0x80 || (status == 0x90 && vel == 0) {
                                        let _ = app2.emit("midi-note", (note, false));
                                    }
                                }
                            },
                            (),
                        ) {
                            connections.push(conn);
                        }
                    }
                }
                eprintln!("[shell] midi devices: {names:?}");
                last_names = names;
            }
            // Re-emit every tick: the first scan fires before the webview
            // has subscribed, so a change-only emit is never seen (the
            // frontend dedupes, so steady state is cheap).
            let _ = app.emit("midi-devices", last_names.clone());
            // The poll interval. On macOS a plain sleep would freeze the
            // device list forever: CoreMIDI posts hot-plug notifications to
            // THIS thread's run loop, and enumeration only updates after
            // they are processed — so pump the run loop for the interval
            // (falling back to sleep in the slices where it has no sources
            // and returns immediately).
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            {
                use core_foundation::runloop::{kCFRunLoopDefaultMode, CFRunLoop, CFRunLoopRunResult};
                let deadline = std::time::Instant::now() + std::time::Duration::from_millis(2000);
                while std::time::Instant::now() < deadline {
                    let r = unsafe { CFRunLoop::run_in_mode(kCFRunLoopDefaultMode, std::time::Duration::from_millis(250), false) };
                    if matches!(r, CFRunLoopRunResult::Finished) {
                        std::thread::sleep(std::time::Duration::from_millis(250));
                    }
                }
            }
            #[cfg(not(any(target_os = "macos", target_os = "ios")))]
            std::thread::sleep(std::time::Duration::from_millis(2000));
        }
    });
}

/// A variable of the shell smoke (`spikes/verify-tauri.sh`) — read in a
/// debug build only: a released shell runs no probe and takes no test
/// folder or file from its environment (phase 12, slice 5).
fn smoke_var(name: &str) -> Option<String> {
    if cfg!(debug_assertions) {
        std::env::var(name).ok()
    } else {
        None
    }
}

/// The score path handed to us at launch — argv on Linux/Windows, the
/// `Opened` run-loop event on macOS (which never uses argv for file
/// associations). The frontend PULLS this once it has mounted — pushing
/// it as an event would race the subscriber, exactly like the MIDI
/// device list did.
struct InitialFile(std::sync::Mutex<Option<String>>);

fn is_score_path(p: &str) -> bool {
    let l = p.to_lowercase();
    // Text formats only: initial_score reads to string (.mxl is a zip,
    // and a double-clicked .mxl is rare enough to route via open).
    ["mei", "xml", "musicxml", "abc", "pae", "krn", "kern"].iter().any(|e| l.ends_with(&format!(".{e}")))
}

#[tauri::command]
fn initial_score(state: tauri::State<InitialFile>) -> Option<(String, String)> {
    let path = state.0.lock().ok()?.clone()?;
    let contents = std::fs::read_to_string(&path).ok()?;
    Some((path, contents))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // tauri::is_dev() tracks the tauri crate's own custom-protocol feature —
    // the signal that actually decides embedded-vs-devUrl. Our wrapper
    // feature is NOT set by `tauri build` (the CLI enables the tauri crate's
    // feature directly), so a #[cfg] on it would mislabel bundled builds.
    if tauri::is_dev() {
        eprintln!(
            "[shell] mode: DEV SERVER — this build loads http://localhost:5173.\n\
             [shell] start it with `npm run dev -w @battuta/editor`,\n\
             [shell] or run the self-contained build: `cargo app` (alias for\n\
             [shell] `cargo run --release --features custom-protocol`)."
        );
    } else {
        eprintln!("[shell] mode: embedded assets (self-contained build) v{}", env!("CARGO_PKG_VERSION"));
    }
    let initial = std::env::args().nth(1).filter(|a| is_score_path(a));
    let builder = tauri::Builder::default()
        .manage(InitialFile(std::sync::Mutex::new(initial)))
        .manage(Workspace::default());
    #[cfg(desktop)]
    let builder = builder.manage(Grants::default());
    #[cfg(not(target_os = "android"))]
    let builder = builder.manage(MidiOut(std::sync::Mutex::new(Vec::new())));
    // The tablets' document picker and save sheet, and file access that
    // reads what they return (content:// URIs, security-scoped files).
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_fs::init()).plugin(tauri_plugin_battuta_mobile::init());
    builder
        .setup(|app| {
            use tauri::Manager;
            // The window is built here, not in tauri.conf.json, for one
            // switch: BATTUTA_EPHEMERAL_STORAGE=1 gives the WebView an
            // in-memory data store (incognito), so localStorage — the
            // recovered session, settings, plugin state — IndexedDB and
            // caches vanish with the process and the user's own storage is
            // never opened. The shell smoke sets it on every launch: before,
            // each run left its test scores in the user's session, to be
            // erased by hand (2026-09-16).
            let ephemeral = std::env::var("BATTUTA_EPHEMERAL_STORAGE").as_deref() == Ok("1");
            if ephemeral {
                eprintln!("[shell] storage: ephemeral (BATTUTA_EPHEMERAL_STORAGE=1) — nothing this run stores survives it");
            }
            // What the user granted before (phase 12): kept beside the
            // app's other data — and nowhere on an ephemeral run. The score
            // this launch was handed is granted: a double-click is a pick.
            #[cfg(desktop)]
            {
                let grants = app.state::<Grants>();
                grants.load(if ephemeral { None } else { app.path().app_data_dir().ok().map(|d| d.join("grants.json")) });
                if let Some(p) = app.state::<InitialFile>().0.lock().ok().and_then(|s| s.clone()) {
                    grants.file(std::path::Path::new(&p));
                }
                // The smoke saves to a file of its own — in a debug build only.
                if cfg!(debug_assertions) {
                    if let Ok(t) = std::env::var("BATTUTA_SHELL_TEST_FILE") {
                        grants.file(std::path::Path::new(&t));
                    }
                }
            }
            // What shell this is, set before the page's first script: the
            // frontend takes the browser's paths for what mobile lacks.
            // `debug`: a debug build — the page shows its stylus readout (1.3.0).
            let shell = format!("window.__BATTUTA_SHELL__ = {{ platform: {:?}, mobile: {}, debug: {} }};", std::env::consts::OS, cfg!(mobile), cfg!(debug_assertions));
            // A debug build says what the content security policy blocked
            // (phase 12, slice 5): a violation is otherwise silent — the
            // page just lacks a font, a worker, a sound — and the smoke
            // reads these lines.
            let shell = if cfg!(debug_assertions) {
                format!("{shell}\ndocument.addEventListener('securitypolicyviolation', (e) => {{ try {{ window.__TAURI__.core.invoke('js_log', {{ msg: 'csp: ' + e.violatedDirective + ' blocked ' + (e.blockedURI || 'inline') + (e.sourceFile ? ' in ' + e.sourceFile : '') }}); }} catch (_) {{}} }});")
            } else {
                shell
            };
            let builder = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .initialization_script(&shell)
                .incognito(ephemeral);
            // A desktop window's title and size. On a tablet the WebView
            // fills the screen it is given — sized 1280×860 there, it ran
            // past the iPad Air's 1180×820 and hid the context bar
            // (2026-10-20).
            #[cfg(desktop)]
            let builder = builder.title("battuta").inner_size(1280.0, 860.0);
            builder.build()?;
            #[cfg(not(target_os = "android"))]
            spawn_midi(app.app_handle().clone());
            Ok(())
        })
        .invoke_handler(handlers())
        .on_page_load(|webview, payload| {
            // Fired at Started and at Finished; the probes below must be
            // scheduled once — twice, the second copy of probe3 found the
            // view already switched and logged a FAILED line every run.
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Started) {
                return;
            }
            // The payload's URL, never webview.url(): on Android this runs on
            // the UI thread, and url() waits on that same thread — wry gives
            // up after 10 s, then aborts the app when the answer arrives late.
            eprintln!("[shell] page loaded: {}", payload.url());
            // The stylus probe's page half (1.3.0 — debug builds on a tablet or
            // a phone only): every pen event the page itself still receives, a
            // line per stroke (iOS: shell.log; Android: logcat). With capture
            // on it should log nothing: the pen is battuta's, not the page's.
            #[cfg(all(mobile, debug_assertions))]
            let _ = webview.eval(STYLUS_PAGE_PROBE);
            // granita's fixtures through the native model: a line per symbol, a summary.
            #[cfg(all(mobile, debug_assertions))]
            let _ = webview.eval(&granita_probe());
            // Phase 12 on a tablet: the policy, the files, the loader, the engraving.
            #[cfg(all(mobile, debug_assertions))]
            let _ = webview.eval(PHASE12_PROBE);
            // Headless shell self-test: exercise the save command end to end.
            if let Some(test_file) = smoke_var("BATTUTA_SHELL_TEST_FILE") {
                let js = format!(
                    "setTimeout(() => {{                        const inv = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;                        if (!inv) return;                        const xml = window.__SESSION__ ? window.__SESSION__.saveDocument() : '<no session>';                        inv('save_score', {{ path: {path:?}, contents: xml }})                          .then(() => inv('js_log', {{ msg: 'selftest: saved ' + xml.length + ' bytes' }}))                          .catch((e) => inv('js_log', {{ msg: 'selftest FAILED: ' + e }}));                      }}, 4000);",
                    path = test_file
                );
                let _ = webview.eval(&js);
            }
            let _ = webview.eval(
                "setTimeout(() => { \
                   const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke; \
                   if (inv) inv('js_log', { msg: 'probe: __TAURI__=' + (window.__TAURI__ ? 'present' : 'MISSING') + ' tiles=' + document.querySelectorAll('.tile').length + ' rendered=' + document.querySelectorAll('.tile svg').length + ' shell=' + JSON.stringify(window.__BATTUTA_SHELL__ || null) }); \
                 }, 3000);",
            );
            // probe9 (phase 12, slice 5): is the content security policy in
            // force? The page tries the one thing the policy forbids that
            // harms nothing — building code from text — and says what
            // happened. A policy lost to a configuration slip would
            // otherwise go unnoticed: nothing breaks without it.
            if smoke_var("BATTUTA_SHELL_TEST_FILE").is_some() {
                let _ = webview.eval(
                    "setTimeout(() => { \
                       const inv = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke; \
                       if (!inv) return; \
                       let refused = false; \
                       try { new Function('return 1')(); } catch (_) { refused = true; } \
                       inv('js_log', { msg: 'probe9: policy ' + (refused ? 'in force' : 'NOT in force') }); \
                     }, 3500);",
                );
            }
            // probes 3–5 drive the REAL UI (page view + play, a folder pick, the
            // folder view). They run only under the shell smoke: a normal launch
            // must never switch views, sound a note or open a folder by itself
            // (2026-09-16 — the user saw exactly that).
            if smoke_var("BATTUTA_SHELL_TEST_FILE").is_some() {
                // probe3: playback end to end — switch to page view (which wakes
                // the playback plugin: its lazy chunk, then Tone's, must resolve
                // over tauri://), press play, and wait for the first note to
                // light. The player loads the Salamander mp3s through
                // decodeAudioData before it starts, so a lit note also proves
                // WebKitGTK's gstreamer mp3 support on this system — the check
                // the old __SAMPLE_URL__ hook made, now through the real UI
                // (slice 7b moved the samples into a plugin, which may not set
                // globals). Without a user gesture the context stays suspended,
                // so nothing sounds; the schedule and the highlight run anyway.
                let _ = webview.eval(
                    "setTimeout(() => { \
                       const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke; \
                       if (!inv) return; \
                       const byText = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t); \
                       const pv = byText('page view'); \
                       if (!pv) { inv('js_log', { msg: 'probe3: playback FAILED: no page view button (buttons: ' + [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).join(' | ') + '; tabs: ' + document.querySelectorAll('.tab').length + ')' }); return; } \
                       pv.click(); \
                       const t0 = Date.now(); \
                       const step = () => { \
                         const toggle = document.querySelector('[data-player-toggle]'); \
                         if (toggle && !toggle.dataset.probed && document.querySelector('.pages .page svg')) { toggle.dataset.probed = '1'; toggle.click(); } \
                         const lit = document.querySelectorAll('.pages g.playing').length; \
                         const tm = window.__PLAYBACK__ ? window.__PLAYBACK__.events.length : 0; \
                         if (lit > 0) { inv('js_log', { msg: 'probe3: playback ok (plugin + Tone chunks loaded over tauri://, piano decoded, ' + tm + ' timemap events, ' + lit + ' lit)' }); return; } \
                         const notice = document.querySelector('[data-notice]'); \
                         if (notice && notice.textContent.includes('playback failed')) { inv('js_log', { msg: 'probe3: playback FAILED: ' + notice.textContent.trim() }); return; } \
                         if (Date.now() - t0 > 9000) { inv('js_log', { msg: 'probe3: playback FAILED: timeout (toggle=' + Boolean(toggle) + ' timemap=' + tm + ')' }); return; } \
                         setTimeout(step, 250); \
                       }; \
                       step(); \
                     }, 4000);",
                );
            }
            if let Some(test_dir) = smoke_var("BATTUTA_WORKSPACE_TEST_DIR") {
                // probe4: the workspace service end to end — with
                // BATTUTA_WORKSPACE_TEST_DIR set the pick returns that folder
                // without a dialog; list it, refuse a read outside the roots,
                // watch it, and report the first change the smoke script makes.
                let _ = webview.eval(
                    "setTimeout(() => { \
                       const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke; \
                       const listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen; \
                       if (!inv || !listen) return; \
                       inv('workspace_pick_folder', {}) \
                         .then((root) => { if (!root) throw new Error('no folder picked'); return inv('workspace_read_dir', { path: root }).then((entries) => ({ root, entries })); }) \
                         .then(({ root, entries }) => inv('workspace_read_dir', { path: '/' }).then( \
                             () => { throw new Error('a read outside the roots was allowed'); }, \
                             () => ({ root, entries }))) \
                         .then(({ root, entries }) => { \
                           let reported = false; \
                           listen('workspace-change', (e) => { \
                             if (reported) return; reported = true; \
                             inv('js_log', { msg: 'probe4: workspace ok (' + entries.length + ' entries, scoped, change ' + e.payload.kind + ' ' + String(e.payload.path).split('/').pop() + ')' }); \
                           }); \
                           return inv('workspace_watch', { path: root }); \
                         }) \
                         .then((id) => inv('js_log', { msg: 'probe4: watching #' + id })) \
                         .catch((e) => inv('js_log', { msg: 'probe4: workspace FAILED: ' + e })); \
                     }, 5000);",
                );
                // probe5: the folder view end to end, through its real UI — the
                // declared 📁 (matched by EITHER hook: the plugin may already be
                // active from a remembered folder), the panel, a pick that lands on
                // the TEST folder (the pick command returns it without a dialog),
                // a score opened by clicking ITS row — matched by the folder's
                // name in the row's title, because a folder remembered from an
                // earlier run lists a two.mei of its own — marked open through
                // ctx.documents, and the live external-change guard's notice once
                // the smoke script appends to the file. The guard is REPORTED,
                // not required ("guard yes" / "guard no (no notice within 6 s)").
                let folder_name = std::path::Path::new(&test_dir).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                let js5 = format!(
                    "setTimeout(() => {{ \
                       const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke; \
                       if (!inv) return; \
                       const FOLDER = {folder:?}; \
                       const fail = (why) => inv('js_log', {{ msg: 'probe5: folder view FAILED: ' + why }}); \
                       const t0 = Date.now(); \
                       let picked = false, clicked = false, entries = 0, ready = 0; \
                       /* probe6: the rename's SHELL half, through the host's own service (the field, the pencil and F2 are \
                          verify-folder-view.mjs's, which has a real pointer): two.mei, open in the active tab, becomes \
                          renamed.mei on disk; the tab follows (its name, and the path it saves to, in ctx.documents) and \
                          the list follows through the watch, as it would for a rename made in another app. */ \
                       /* probe7: the creates' SHELL half, through the host's service (the buttons and the field are \
                          verify-folder-view.mjs's): a folder 'made' in the test folder, a score 'fresh.mei' in it — the \
                          active score's MEI, so it is a real one — opened through the host's open path as a tab, and the \
                          list following through the watch. */ \
                       /* probe8: the PDF reference in the SHELL — pdf.js, its worker and an OffscreenCanvas inside the \
                          webview over tauri:// — when the smoke copied an example into <test folder>/pdfref: the files are \
                          read through the workspace, handed to the panel's file input, and the probe waits for the pages \
                          and for scans above the tiles. The panel's own UI is verify-pdf-reference.mjs's. */ \
                       const pdfProbe = (root) => {{ \
                         const ws = window.__HOST__.workspace; \
                         const dir = root + '/pdfref'; \
                         ws.readDir(dir).then((entries) => Promise.all(entries.filter((e) => e.kind === 'file').map((e) => \
                           inv('workspace_read_file', {{ path: e.path, binaryExts: ['pdf'] }}).then((data) => {{ \
                             const pdf = /\\.pdf$/i.test(e.name); \
                             const bytes = pdf ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : new TextEncoder().encode(data); \
                             return new File([bytes], e.name, {{ type: pdf ? 'application/pdf' : 'application/json' }}); \
                           }})))) \
                         .then((files) => {{ \
                           if (!files.length) {{ inv('js_log', {{ msg: 'probe8: pdf skipped (no example copied)' }}); return; }} \
                           const t = document.querySelector('[data-slot-command=\"battuta.pdf-reference.toggle\"], [data-pdf-toggle]'); \
                           if (!t) {{ inv('js_log', {{ msg: 'probe8: pdf FAILED: no 📄 in the header' }}); return; }} \
                           /* probe3 left the app in page view to play; the scans stand above the tiles of EDIT view */ \
                           const back = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'edit view'); \
                           if (back) back.click(); \
                           t.click(); \
                           const t0 = Date.now(); \
                           const feed = () => {{ \
                             const input = document.querySelector('[data-pdf-file]'); \
                             if (!input) {{ if (Date.now() - t0 > 5000) {{ inv('js_log', {{ msg: 'probe8: pdf FAILED: no panel' }}); return; }} setTimeout(feed, 100); return; }} \
                             const dt = new DataTransfer(); \
                             files.forEach((f) => dt.items.add(f)); \
                             input.files = dt.files; \
                             input.dispatchEvent(new Event('change', {{ bubbles: true }})); \
                             const t1 = Date.now(); \
                             const wait = () => {{ \
                               const ref = document.querySelector('[data-pdf-ref]'); \
                               const state = ref && ref.getAttribute('data-pdf-state'); \
                               const scans = document.querySelectorAll('[data-pdf-scan]').length; \
                               if (state === 'ready' && scans > 0) {{ inv('js_log', {{ msg: 'probe8: pdf ok (' + ref.getAttribute('data-pdf-pages') + ' pages, ' + ref.getAttribute('data-pdf-matched') + ' placed ' + ref.getAttribute('data-pdf-mode') + ', ' + scans + ' scans, ' + (Date.now() - t1) + ' ms)' }}); return; }} \
                               if (state === 'error') {{ inv('js_log', {{ msg: 'probe8: pdf FAILED: ' + ((document.querySelector('[data-pdf-status]') || {{}}).textContent || 'error') }}); return; }} \
                               if (Date.now() - t1 > 9000) {{ inv('js_log', {{ msg: 'probe8: pdf FAILED: timeout (state=' + state + ', scans=' + scans + ')' }}); return; }} \
                               setTimeout(wait, 200); \
                             }}; \
                             wait(); \
                           }}; \
                           feed(); \
                         }}) \
                         .catch((e) => inv('js_log', {{ msg: 'probe8: pdf FAILED: ' + e }})); \
                       }}; \
                       const create = (root) => {{ \
                         const ws = window.__HOST__.workspace; \
                         ws.createFolder(root, 'made') \
                           .then((dir) => ws.createFile(dir, 'fresh.mei', window.__SESSION__.saveDocument())) \
                           .then((file) => ws.openDocument(file).then(() => file)) \
                           .then((file) => {{ \
                             const t2 = Date.now(); \
                             const check = () => {{ \
                               const docs = window.__HOST__.documents.get(); \
                               const tab = document.querySelector('.tab.active'); \
                               const opened = docs.some((d) => (d.path || '').endsWith('fresh.mei')); \
                               const named = Boolean(tab && tab.textContent.indexOf('fresh') >= 0); \
                               const listed = [...document.querySelectorAll('[data-folder-entry]')].some((r) => r.dataset.folderEntry === 'made'); \
                               if (opened && named && listed) {{ inv('js_log', {{ msg: 'probe7: create ok (made/' + file.split(/[\\\\/]/).pop() + ', opened as a tab, list followed)' }}); pdfProbe(root); return; }} \
                               if (Date.now() - t2 > 5000) {{ inv('js_log', {{ msg: 'probe7: create FAILED (opened=' + opened + ' named=' + named + ' listed=' + listed + ')' }}); return; }} \
                               setTimeout(check, 200); \
                             }}; \
                             check(); \
                           }}) \
                           .catch((e) => inv('js_log', {{ msg: 'probe7: create FAILED: ' + e }})); \
                       }}; \
                       const rename = (path) => {{ \
                         const ws = window.__HOST__ && window.__HOST__.workspace; \
                         if (!ws) {{ inv('js_log', {{ msg: 'probe6: rename FAILED: no host' }}); return; }} \
                         ws.rename(path, 'renamed.mei').then((to) => {{ \
                           const t1 = Date.now(); \
                           const check = () => {{ \
                             const docs = window.__HOST__.documents.get(); \
                             const tab = document.querySelector('.tab.active'); \
                             const followed = docs.some((d) => (d.path || '').endsWith('renamed.mei')) && !docs.some((d) => (d.path || '').endsWith('two.mei')); \
                             const named = Boolean(tab && tab.textContent.indexOf('renamed') >= 0); \
                             const listed = [...document.querySelectorAll('[data-folder-entry]')].some((r) => r.dataset.folderEntry === 'renamed.mei'); \
                             if (followed && named && listed) {{ inv('js_log', {{ msg: 'probe6: rename ok (' + to.split(/[\\\\/]/).pop() + ', tab followed, list followed)' }}); create(to.replace(/[\\\\/][^\\\\/]*$/, '')); return; }} \
                             if (Date.now() - t1 > 5000) {{ inv('js_log', {{ msg: 'probe6: rename FAILED (followed=' + followed + ' named=' + named + ' listed=' + listed + ')' }}); return; }} \
                             setTimeout(check, 200); \
                           }}; \
                           check(); \
                         }}).catch((e) => inv('js_log', {{ msg: 'probe6: rename FAILED: ' + e }})); \
                       }}; \
                       const step = () => {{ \
                         const panel = document.querySelector('[data-folder-view]'); \
                         if (!panel) {{ \
                           const t = document.querySelector('[data-slot-command=\"battuta.folder-view.toggle\"], [data-folder-toggle]'); \
                           if (!t) {{ fail('no folder-view button in the header'); return; }} \
                           if (!t.dataset.probe) {{ t.dataset.probe = '1'; t.click(); }} \
                         }} \
                         if (panel && !picked) {{ const pick = panel.querySelector('[data-folder-pick]'); if (pick) {{ picked = true; pick.click(); }} }} \
                         const rows = [...document.querySelectorAll('[data-folder-entry]')].filter((r) => (r.title || '').indexOf('/' + FOLDER + '/') >= 0); \
                         if (rows.length) entries = rows.length; \
                         const two = rows.find((r) => r.dataset.folderEntry === 'two.mei'); \
                         if (two && !clicked) {{ clicked = true; two.click(); }} \
                         const marked = Boolean(two && two.hasAttribute('data-folder-open')); \
                         const notice = document.querySelector('[data-notice]'); \
                         const guard = Boolean(notice && notice.textContent.indexOf('changed on disk') >= 0); \
                         if (marked && !ready) ready = Date.now(); \
                         if (marked && (guard || Date.now() - ready > 8000)) {{ inv('js_log', {{ msg: 'probe5: folder view ok (' + entries + ' entries, opened two.mei, marked open, guard ' + (guard ? 'yes' : 'no (no notice within 8 s)') + ')' }}); rename(two.title); return; }} \
                         if (Date.now() - t0 > 14000) {{ fail('timeout (picked=' + picked + ' clicked=' + clicked + ' entries=' + entries + ' marked=' + marked + ')'); return; }} \
                         setTimeout(step, 250); \
                       }}; \
                       step(); \
                     }}, 7500);",
                    folder = folder_name
                );
                let _ = webview.eval(&js5);
            }
            let _ = webview.eval(
                "setTimeout(() => { \
                   const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke; \
                   if (!inv) return; \
                   const midi = document.querySelector('[data-midi-indicator]'); \
                   const notice = document.querySelector('[data-notice]'); \
                   const tab = document.querySelector('.tab.active') || document.querySelector('.tab'); \
                   inv('js_log', { msg: 'probe2: midi=' + (midi ? midi.textContent.trim() : 'n/a') + ' tab=' + (tab ? tab.textContent.replace(/\\u00d7/g, '').trim() : 'n/a') + ' notice=' + (notice ? notice.textContent.trim() : '') }); \
                 }, 7000);",
            );
        })
        .build(tauri::generate_context!())
        .expect("error while building battuta")
        .run(|_app, _event| {
            // macOS delivers file-association opens as an Opened event, not
            // argv. At launch it fires while the webview is still loading,
            // so seeding the state here wins the race with the frontend's
            // initial_score pull. (Dropping a file onto an already-running
            // instance would additionally need a frontend listener.)
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &_event {
                use tauri::Manager;
                let path = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .map(|p| p.to_string_lossy().into_owned())
                    .find(|p| is_score_path(p));
                if let Some(p) = path {
                    _app.state::<Grants>().file(std::path::Path::new(&p)); // opened from the Finder: a pick
                    if let Ok(mut slot) = _app.state::<InitialFile>().0.lock() {
                        *slot = Some(p);
                    }
                }
            }
        });
}

/// The commands this platform answers. Tablets have no native dialogs of
/// ours (the dialog plugin's picker and save sheet instead), MIDI or
/// folder watching: the page is told what shell it runs in
/// (`window.__BATTUTA_SHELL__`, set before it loads) and does not call
/// the rest. Their `workspace_pick_folder` picks battuta's own folder.
#[cfg(desktop)]
fn handlers() -> impl Fn(tauri::ipc::Invoke) -> bool {
    tauri::generate_handler![bench_echo, bench_report, js_log, open_score, save_score, read_score, save_score_as, export_file, file_mtime, confirm_dialog, midi_open_outputs, midi_close_outputs, midi_send, initial_score, workspace_pick_folder, workspace_open_folder, workspace_read_dir, workspace_read_file, workspace_rename, workspace_create_folder, workspace_create_file, workspace_watch, workspace_unwatch]
}
/// The iPad answers MIDI too (CoreMIDI, M3): its WebKit has no Web MIDI.
#[cfg(target_os = "ios")]
fn handlers() -> impl Fn(tauri::ipc::Invoke) -> bool {
    tauri::generate_handler![bench_echo, bench_report, js_log, save_score, read_score, file_mtime, initial_score, share_file, midi_open_outputs, midi_close_outputs, midi_send, midi_bluetooth, workspace_home, workspace_pick_folder, workspace_open_folder, workspace_read_dir, workspace_read_file, workspace_rename, workspace_create_folder, workspace_create_file, stylus_capture, stylus_area, stylus_recognize, stylus_reply, stylus_train, stylus_reset_training, stylus_share_replies, stylus_replies, stylus_delete_replies]
}
/// Android's WebView has Web MIDI: the page talks to the devices itself.
#[cfg(target_os = "android")]
fn handlers() -> impl Fn(tauri::ipc::Invoke) -> bool {
    tauri::generate_handler![bench_echo, bench_report, js_log, save_score, read_score, file_mtime, initial_score, share_file, midi_bluetooth, workspace_home, workspace_pick_folder, workspace_open_folder, workspace_read_dir, workspace_read_file, workspace_rename, workspace_create_folder, workspace_create_file, stylus_capture, stylus_area, stylus_recognize, stylus_reply, stylus_train, stylus_reset_training, stylus_share_replies, stylus_replies, stylus_delete_replies]
}

#[cfg(test)]
mod tests {
    use super::{create_within, rename_within, write_replacing, GrantList, Grants};
    use std::path::PathBuf;

    // Phase 12, slice 5: the file commands answer only for what the user
    // opened, saved or picked.
    #[test]
    fn a_granted_file_and_everything_in_a_granted_folder_and_nothing_else() {
        let root = scratch("grant");
        let picked = root.join("scores");
        let elsewhere = root.join("elsewhere");
        std::fs::create_dir_all(picked.join("bach")).unwrap();
        std::fs::create_dir_all(&elsewhere).unwrap();
        for f in [picked.join("one.mei"), picked.join("bach").join("bwv1.mei"), elsewhere.join("opened.mei"), elsewhere.join("never.mei")] {
            std::fs::write(f, "<mei/>").unwrap();
        }
        let mut list = GrantList::default();
        assert!(!list.permits(&picked.join("one.mei"))); // nothing granted yet
        assert!(list.add_folder(&picked));
        assert!(list.add_file(&elsewhere.join("opened.mei")));
        assert!(list.permits(&picked.join("one.mei")));
        assert!(list.permits(&picked.join("bach").join("bwv1.mei"))); // any depth, unasked
        assert!(list.permits(&elsewhere.join("opened.mei")));
        assert!(!list.permits(&elsewhere.join("never.mei"))); // beside a granted file is not granted
        assert!(!list.permits(&root.join("scores-more"))); // a name that merely starts the same
        assert!(!list.permits(&picked.join("..").join("elsewhere").join("never.mei"))); // out through ..
        assert!(list.has_folder(&picked) && list.has_folder(&picked.join("bach")) && !list.has_folder(&elsewhere));
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// A tab whose file was deleted still saves (it is the only copy), and
    /// a new file in a picked folder can be written.
    #[test]
    fn a_granted_file_that_is_gone_can_still_be_written() {
        let root = scratch("grant-gone");
        let file = root.join("score.mei");
        std::fs::write(&file, "<mei/>").unwrap();
        let mut list = GrantList::default();
        list.add_file(&file);
        std::fs::remove_file(&file).unwrap();
        assert!(list.permits(&file));
        let folder = root.join("picked");
        std::fs::create_dir(&folder).unwrap();
        list.add_folder(&folder);
        assert!(list.permits(&folder.join("not-yet.mei")));
        assert!(!list.permits(&root.join("no-such-folder").join("x.mei")));
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// A link inside a picked folder that points out of it is judged by
    /// where it leads.
    #[cfg(unix)]
    #[test]
    fn a_link_out_of_a_granted_folder_is_not_granted() {
        let root = scratch("grant-link");
        let picked = root.join("picked");
        std::fs::create_dir(&picked).unwrap();
        std::fs::write(root.join("outside.mei"), "<mei/>").unwrap();
        std::os::unix::fs::symlink(root.join("outside.mei"), picked.join("link.mei")).unwrap();
        let mut list = GrantList::default();
        list.add_folder(&picked);
        assert!(!list.permits(&picked.join("link.mei")));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn grants_are_remembered_across_a_restart_and_a_broken_store_is_empty() {
        let root = scratch("grant-store");
        let file = root.join("score.mei");
        std::fs::write(&file, "<mei/>").unwrap();
        let store = root.join("data").join("grants.json");
        let first = Grants::default();
        first.load(Some(store.clone()));
        first.file(&file);
        first.folder(&root);
        assert!(store.exists());
        let second = Grants::default(); // the next launch
        second.load(Some(store.clone()));
        assert!(second.permits(file.to_str().unwrap()).is_ok());
        assert!(second.permits("/no/such/place.mei").unwrap_err().starts_with("not granted"));
        std::fs::write(&store, "{ not json").unwrap();
        let third = Grants::default();
        third.load(Some(store.clone()));
        assert!(third.permits(file.to_str().unwrap()).is_err());
        // with no store (a run on in-memory storage) nothing is written
        std::fs::remove_file(&store).unwrap();
        let ephemeral = Grants::default();
        ephemeral.load(None);
        ephemeral.file(&file);
        assert!(ephemeral.permits(file.to_str().unwrap()).is_ok() && !store.exists());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn the_lists_keep_the_most_recent() {
        let root = scratch("grant-cap");
        let mut list = GrantList::default();
        for i in 0..(super::GRANTED_FILES_MAX + 5) {
            list.add_file(&root.join(format!("{i}.mei")));
        }
        assert_eq!(list.files.len(), super::GRANTED_FILES_MAX);
        assert!(!list.permits(&root.join("0.mei")) && list.permits(&root.join(format!("{}.mei", super::GRANTED_FILES_MAX + 4))));
        assert!(!list.add_file(&root.join(format!("{}.mei", super::GRANTED_FILES_MAX + 4)))); // already the most recent: no change
        std::fs::remove_dir_all(&root).unwrap();
    }

    // Phase 12, slice 4: a save writes beside the file and renames over it.
    #[test]
    fn a_save_replaces_the_file_and_leaves_nothing_beside_it() {
        let root = scratch("save");
        let file = root.join("score.mei");
        write_replacing(&file, b"<mei>first</mei>").unwrap(); // a file that did not exist
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "<mei>first</mei>");
        write_replacing(&file, b"<mei/>").unwrap(); // shorter than what was there: no tail left
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "<mei/>");
        let names: Vec<String> = std::fs::read_dir(&root).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        assert_eq!(names, vec!["score.mei".to_owned()]);
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// The write goes to another file first: until the rename, the score on
    /// disk is the old one, whole — a crash mid-save cannot cut it short.
    #[cfg(unix)]
    #[test]
    fn a_save_is_a_new_file_renamed_over_the_old_one() {
        use std::os::unix::fs::MetadataExt;
        let root = scratch("save-inode");
        let file = root.join("score.mei");
        std::fs::write(&file, "old").unwrap();
        let before = std::fs::metadata(&file).unwrap().ino();
        write_replacing(&file, b"new").unwrap();
        assert_ne!(std::fs::metadata(&file).unwrap().ino(), before);
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "new");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_save_keeps_the_files_permissions_and_writes_through_a_link() {
        use std::os::unix::fs::PermissionsExt;
        let root = scratch("save-perm");
        let file = root.join("score.mei");
        std::fs::write(&file, "old").unwrap();
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o640)).unwrap();
        write_replacing(&file, b"new").unwrap();
        assert_eq!(std::fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o640);
        // a link to the score stays a link; its target gets the new content
        let link = root.join("link.mei");
        std::os::unix::fs::symlink(&file, &link).unwrap();
        write_replacing(&link, b"through").unwrap();
        assert!(std::fs::symlink_metadata(&link).unwrap().file_type().is_symlink());
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "through");
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// Where a file cannot be created beside the score (a folder that only
    /// lets the file itself be written), the save still happens, in place.
    #[cfg(unix)]
    #[test]
    fn a_save_falls_back_to_writing_in_place() {
        use std::os::unix::fs::PermissionsExt;
        let root = scratch("save-fallback");
        let file = root.join("score.mei");
        std::fs::write(&file, "old").unwrap();
        std::fs::set_permissions(&root, std::fs::Permissions::from_mode(0o555)).unwrap();
        let result = write_replacing(&file, b"new");
        std::fs::set_permissions(&root, std::fs::Permissions::from_mode(0o755)).unwrap();
        result.unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "new");
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// A fresh folder under the system temp dir, canonical (macOS puts /var behind /private/var).
    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("battuta-rename-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::canonicalize(&dir).unwrap()
    }

    #[test]
    fn renames_a_file_and_a_folder_in_place() {
        let root = scratch("ok");
        std::fs::write(root.join("one.mei"), "<mei/>").unwrap();
        std::fs::create_dir(root.join("bach")).unwrap();
        std::fs::write(root.join("bach").join("bwv1.mei"), "<mei/>").unwrap();
        let roots = vec![root.clone()];
        let to = rename_within(&roots, root.join("one.mei").to_str().unwrap(), "  first.mei ").unwrap();
        assert_eq!(to, root.join("first.mei"));
        assert!(to.exists() && !root.join("one.mei").exists());
        let to = rename_within(&roots, root.join("bach").to_str().unwrap(), "Bach").unwrap();
        assert!(to.join("bwv1.mei").exists());
        // the same name is a no-op, not an error
        assert_eq!(rename_within(&roots, to.to_str().unwrap(), "Bach").unwrap(), to);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn refuses_bad_names_existing_targets_roots_and_the_outside() {
        let root = scratch("refuse");
        let outside = scratch("outside");
        std::fs::write(root.join("a.mei"), "").unwrap();
        std::fs::write(root.join("b.mei"), "").unwrap();
        std::fs::write(outside.join("x.mei"), "").unwrap();
        let roots = vec![root.clone()];
        let a = root.join("a.mei");
        let a = a.to_str().unwrap();
        for bad in ["", "  ", ".", "..", "x/y.mei", "x\\y.mei", ".hidden.mei"] {
            assert!(rename_within(&roots, a, bad).is_err(), "{bad:?} should be refused");
        }
        assert!(rename_within(&roots, a, "b.mei").unwrap_err().contains("already exists"));
        assert!(rename_within(&roots, root.to_str().unwrap(), "elsewhere").unwrap_err().contains("opened folder itself"));
        assert!(rename_within(&roots, outside.join("x.mei").to_str().unwrap(), "y.mei").unwrap_err().contains("outside"));
        assert!(std::path::Path::new(a).exists() && root.join("b.mei").exists() && outside.join("x.mei").exists());
        std::fs::remove_dir_all(&root).unwrap();
        std::fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    fn creates_a_folder_and_a_file_in_the_root_or_below() {
        let root = scratch("create");
        let roots = vec![root.clone()];
        let made = create_within(&roots, root.to_str().unwrap(), " Bach ", None).unwrap();
        assert_eq!(made, root.join("Bach"));
        assert!(made.is_dir());
        let score = create_within(&roots, made.to_str().unwrap(), "fugue.mei", Some("<mei/>")).unwrap();
        assert_eq!(std::fs::read_to_string(&score).unwrap(), "<mei/>");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn create_never_overwrites_and_stays_inside() {
        let root = scratch("create-refuse");
        let outside = scratch("create-outside");
        std::fs::write(root.join("a.mei"), "keep").unwrap();
        let roots = vec![root.clone()];
        let r = root.to_str().unwrap();
        assert!(create_within(&roots, r, "a.mei", Some("new")).unwrap_err().contains("already exists"));
        assert_eq!(std::fs::read_to_string(root.join("a.mei")).unwrap(), "keep");
        assert!(create_within(&roots, r, "a.mei", None).unwrap_err().contains("already exists"));
        for bad in ["", "..", "x/y", ".hidden"] {
            assert!(create_within(&roots, r, bad, None).is_err(), "{bad:?} should be refused");
        }
        assert!(create_within(&roots, outside.to_str().unwrap(), "x.mei", Some("")).unwrap_err().contains("outside"));
        assert!(create_within(&roots, root.join("a.mei").to_str().unwrap(), "x.mei", Some("")).unwrap_err().contains("not a folder"));
        assert!(!outside.join("x.mei").exists());
        std::fs::remove_dir_all(&root).unwrap();
        std::fs::remove_dir_all(&outside).unwrap();
    }
}
