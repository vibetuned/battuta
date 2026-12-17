/**
 * The MINIFIED Android build, before it goes to the store (2026-12-17).
 *
 * 1.4.0 from Google Play stopped at launch on every device: R8 had removed
 * the no-argument constructor of a class a library creates by name
 * (WorkManager's database, started with the process). Nothing had ever run
 * that build — `verify-android.mjs` and the tablet checklist install the
 * debug APK, which is not minified — so the first launch of it was a
 * user's.
 *
 *   npm run android -- build --apk --target aarch64
 *   node spikes/verify-android-release.mjs               # 1, 2 and, with a device, 3
 *   node spikes/verify-android-release.mjs --no-device   # 1 and 2 alone
 *
 * 1. What R8 removed, read from the build's own records (`mapping.txt`,
 *    `usage.txt`): a class that is KEPT UNDER ITS OWN NAME has a keep rule
 *    naming it, and a rule names a class because something finds it by
 *    name. If such a class lost its no-argument constructor, either that
 *    something is the system or a library creating it by reflection — a
 *    crash, and a rule to add in `app/proguard-rules.pro` — or it is known
 *    here, with the reason it is harmless. A new one fails the check.
 * 2. The signed bundle Android Studio wrote beside the module, when there
 *    is one: the same code as the build checked here (R8 writes the id of
 *    its map into what it emits, and the same classes and rules give the
 *    same id). A bundle made BEFORE this build is only named — it is to be
 *    generated again, and this run again with `--no-device`; one made after
 *    it from other code fails. What is uploaded is then what was launched —
 *    its code: the bundle's four native libraries are Android Studio's own
 *    build of the same Rust.
 * 3. With a device plugged in: that build installed OVER the app (never
 *    uninstalled; a refused install stops the check), launched, and still
 *    running after ten seconds with its window in front and no fatal
 *    exception logged. An unsigned build is signed with this machine's
 *    debug key, in a copy — it goes over a debug install and no other.
 *    The run opens the app and touches nothing in it.
 *
 * A release build cannot be driven from outside (no DevTools socket), so
 * what is behind a tap — a score opened through the file dialog, a score
 * saved, a stroke read by the pen's model — is not covered here: those
 * are looked at by hand in this build before an upload.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = process.env.BATTUTA_ROOT ?? new URL("..", import.meta.url).pathname;
const SDK = process.env.ANDROID_HOME ?? join(homedir(), "Library/Android/sdk");
const ADB = join(SDK, "platform-tools/adb");
const PKG = "com.vibetuned.battuta";
const ANDROID = join(ROOT, "apps/editor/src-tauri/gen/android/app");
const OUT = join(ANDROID, "build/outputs");
const RELEASE = join(OUT, "apk/universal/release");
const RECORDS = join(OUT, "mapping/universalRelease");
const BUNDLE = join(ANDROID, "universal/release/app-universal-release.aab");

let failures = 0;
const check = (label, ok) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Kept under their own name, without a no-argument constructor, and fine:
 * nothing creates them BY NAME through one (read in their sources, and in
 * the Rust that could reach them over JNI, 2026-12-17). A constructor that
 * compiled code calls is R8's to rewrite; one found by name at run time is
 * the kind it cannot see.
 */
const NEEDS_NO_CONSTRUCTOR = new Map([
  ["androidx.work.impl.WorkDatabase", "abstract: Room creates WorkDatabase_Impl"],
  ["app.tauri.BuildConfig", "constants"],
  ["com.vibetuned.battuta.BuildConfig", "constants"],
  ["app.tauri.FsUtils", "a companion's functions: nothing constructs it"],
  ["app.tauri.Logger", "a companion's functions: nothing constructs it"],
  ["com.vibetuned.battuta.Logger", "a companion's functions: nothing constructs it"],
  ["app.tauri.dialog.FilePickerUtils", "a companion's functions: nothing constructs it"],
  ["app.tauri.plugin.PluginResult", "constructed by Tauri's own Kotlin, in calls R8 sees and rewrites — never by name"],
  ["org.chromium.support_lib_boundary.ProcessGlobalConfigConstants", "constants"],
]);
/** Created by name through their no-argument constructor: the rules in app/proguard-rules.pro are for these. */
const CREATED_BY_NAME = ["androidx.work.impl.WorkDatabase_Impl", "androidx.work.OverwritingInputMerger", "androidx.work.ArrayCreatingInputMerger", "org.tensorflow.lite.InterpreterFactoryImpl"];

// ------------------------------------------------------------------ 1. what R8 removed
const apkName = existsSync(RELEASE) ? readdirSync(RELEASE).find((f) => f.endsWith(".apk")) : undefined;
if (!apkName || !existsSync(join(RECORDS, "mapping.txt")) || !existsSync(join(RECORDS, "usage.txt"))) {
  console.error(`no release build under ${OUT} — build it first (npm run android -- build --apk --target aarch64)`);
  process.exit(2);
}
const APK = join(RELEASE, apkName);
const mapping = readFileSync(join(RECORDS, "mapping.txt"), "utf8");
const mapId = /^# pg_map_id: ([0-9a-f]+)/m.exec(mapping)?.[1] ?? "";
// the records are the APK's own: R8 writes the id of its map into every class it emits
const dex = execFileSync("unzip", ["-p", APK, "classes.dex"], { maxBuffer: 1 << 28 }).toString("latin1");
check(`the records read are this APK's (${apkName}, R8 map ${mapId.slice(0, 12)}…)`, mapId.length > 0 && dex.includes(`r8-map-id-${mapId}`));

/** Classes R8 kept, by their name in the source: what each is called in the build. */
const kept = new Map();
for (const line of mapping.split("\n")) {
  if (line === "" || line[0] === " " || line[0] === "#") continue;
  const [from, to] = line.replace(/:$/, "").split(" -> ");
  if (to && !to.startsWith("R8$$REMOVED")) kept.set(from, to);
}
/** Classes of which R8 removed the no-argument constructor. */
const lostConstructor = new Set();
let current = null;
for (const line of readFileSync(join(RECORDS, "usage.txt"), "utf8").split("\n")) {
  if (line === "") continue;
  if (line[0] !== " ") current = line.endsWith(":") ? line.slice(0, -1) : null;
  else if (current && /^\s+(public |protected |private )?(void )?<init>\(\)\s*$/.test(line)) lostConstructor.add(current);
}
const byName = [...lostConstructor].filter((c) => kept.get(c) === c).sort();
const unknown = byName.filter((c) => !NEEDS_NO_CONSTRUCTOR.has(c));
check(
  `no class kept under its own name lost its no-argument constructor, but the ${NEEDS_NO_CONSTRUCTOR.size} known to need none` +
    (unknown.length ? ` — NEW: ${unknown.join(", ")} (created by reflection? a rule in app/proguard-rules.pro; else a line here, with the reason)` : ""),
  unknown.length === 0,
);
for (const c of CREATED_BY_NAME) check(`${c}: there, under its name, with its constructor`, kept.get(c) === c && !lostConstructor.has(c));

// ------------------------------------------------------------------ 2. the bundle for the store
if (existsSync(BUNDLE)) {
  const made = statSync(BUNDLE).mtime;
  const day = made.toISOString().slice(0, 16).replace("T", " ");
  const same = execFileSync("unzip", ["-p", BUNDLE, "base/dex/classes.dex"], { maxBuffer: 1 << 28 }).toString("latin1").includes(`r8-map-id-${mapId}`);
  if (same) check(`the signed bundle beside the module (${day} UTC) is the code checked here`, true);
  else if (made < statSync(APK).mtime) console.log(`NOTE  the signed bundle beside the module (${day} UTC) is an EARLIER build, not this code: generate it again before an upload, then run this again with --no-device`);
  else check(`the signed bundle beside the module (${day} UTC) is the code checked here — NO: it was made after this APK from other classes or rules; build the APK again and run this again`, false);
} else console.log("NOTE  no signed bundle beside the module yet (Android Studio writes it to app/universal/release/)");

// ------------------------------------------------------------------ 3. on a device
const serials = process.argv.includes("--no-device")
  ? []
  : execFileSync(ADB, ["devices"], { encoding: "utf8" }).trim().split("\n").slice(1).filter((l) => /\tdevice$/.test(l)).map((l) => l.split("\t")[0]);
const SERIAL = process.env.ANDROID_SERIAL ?? serials.find((s) => !s.startsWith("emulator-")) ?? serials[0];
if (!SERIAL) {
  console.log("no device: the build was not installed or launched — plug a tablet in and run this again before an upload");
  console.log(failures ? `\n${failures} CHECK(S) FAILED` : "\nALL CHECKS PASSED (records only)");
  process.exit(failures ? 1 : 0);
}
const adb = (...args) => execFileSync(ADB, ["-s", SERIAL, ...args], { encoding: "utf8", maxBuffer: 1 << 26 }).trim();
console.log(`device ${SERIAL} (${adb("shell", "getprop", "ro.product.model")}, Android ${adb("shell", "getprop", "ro.build.version.release")})`);

const work = mkdtempSync(join(tmpdir(), "battuta-release-"));
try {
  let installing = APK;
  if (apkName.includes("unsigned")) {
    const tools = join(SDK, "build-tools");
    const newest = readdirSync(tools).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
    installing = join(work, "release-debug-signed.apk");
    copyFileSync(APK, installing);
    execFileSync(join(tools, newest, "apksigner"), ["sign", "--ks", join(homedir(), ".android/debug.keystore"), "--ks-pass", "pass:android", "--key-pass", "pass:android", "--ks-key-alias", "androiddebugkey", installing]);
  }
  let installed = "";
  try {
    installed = adb("install", "-r", installing);
  } catch (err) {
    installed = String(err.stdout ?? "") + String(err.stderr ?? err.message);
  }
  const refused = /INSTALL_FAILED[A-Z_]*/.exec(installed)?.[0];
  check(`installed over the app${refused ? ` — REFUSED (${refused}): the app on the device is signed with another key. Nothing was uninstalled; install a debug build over it from this machine, or test on another device` : ""}`, !refused && /Success/.test(installed));
  if (refused) process.exit(1);

  adb("shell", "am", "force-stop", PKG);
  const since = adb("shell", "date", "+%m-%d\\ %H:%M:%S.000");
  adb("shell", "am", "start", "-n", `${PKG}/.MainActivity`);
  const pidNow = () => {
    try {
      return adb("shell", "pidof", PKG);
    } catch {
      return "";
    }
  };
  let pid = "";
  for (let t = 0; t < 40 && !pid; t++) {
    await sleep(250);
    pid = pidNow();
  }
  await sleep(10000);
  const crashes = adb("logcat", "-b", "crash", "-d", "-v", "brief", "-T", since).split("\n");
  const at = crashes.findIndex((l) => l.includes(`Process: ${PKG}`));
  const fatal = at < 0 ? "" : crashes.slice(at + 1).find((l) => /Exception|Error/.test(l))?.replace(/^.*?: /, "").slice(0, 200) ?? "a fatal exception";
  check(`no fatal exception at launch${fatal ? ` — ${fatal}` : ""}`, at < 0);
  check(`the app is running ten seconds after its start (pid ${pidNow() || "none"}, started as ${pid || "none"})`, pid !== "" && pidNow() === pid);
  const front = /(?:topResumedActivity|mResumedActivity)[^\n]*/.exec(adb("shell", "dumpsys", "activity", "activities"))?.[0] ?? "";
  check("its window is in front", front.includes(`${PKG}/`));
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : "\nALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
