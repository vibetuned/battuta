# Building battuta

How to build and test battuta from this repository: the editor, the desktop
shell, the tablet apps and the packages. To *use* battuta, start at the
[README](README.md) or the [guide](https://battuta.vibetuned.com/); the
architecture is in [DESIGN.md](DESIGN.md), the plan in
[PLANNING.md](PLANNING.md), the record of what was built and why in
[CHANGELOG.md](CHANGELOG.md).

You need Node 22 or newer; the desktop shell also needs
[Rust](https://rustup.rs/) and your platform's webview toolchain (below).

## The editor in a browser

```sh
npm install
npm run dev --workspace @battuta/editor   # open the printed URL
```

`npm install` builds `@battuta/core` and `@battuta/api` (their `prepare`);
the editor and the plugins resolve both through `dist/`, so after editing
either, rebuild it (`npm run build -w @battuta/core`) — the editor's own
build does that first.

## Tests

What CI runs on every push ([test.yml](.github/workflows/test.yml)), in order:

```sh
npm run typecheck -w @battuta/editor
npx vitest run --root packages/core      # the core, with the committed corpus
npx vitest run --root packages/api       # the plugin api's surface
npm test -w @battuta/editor
npm run test:plugins                     # every plugin's own suite
npm run build -w @battuta/editor
npm run budget -w @battuta/editor        # the initial chunk under its ceiling
node spikes/verify-save.mjs              # browser: saving does not lose work
node spikes/verify-render.mjs            # browser: the engraving's allow-list
node spikes/verify-overlays.mjs          # browser: the overlays point
( cd apps/editor/src-tauri && cargo test --lib )   # the shell
```

The three browser checks drive the editor with Playwright
(`npx playwright install chromium` once; set `CHROME=bundled` to use that
browser, or `CHROME=/path/to/chrome`). The other `spikes/verify-*.mjs`
scripts are run by hand, one per feature — each says at its top what it
checks. A longer hunt of the core's properties:
`BATTUTA_PROPERTY_RUNS=5000 npx vitest run --root packages/core test/property.test.ts`.

`sh spikes/verify-tauri.sh` is the shell's smoke: it builds a debug shell
and launches it — a window opens — on an in-memory data store
(`BATTUTA_EPHEMERAL_STORAGE=1`), so its test scores never reach your
recovered session. It needs a display, and is not in CI.

## The guide

The user guide has its own install (it is not a workspace):

```sh
cd docs && npm install && cd -
npm run docs          # serve the guide
npm run docs:build    # build it, then run the drift check
```

Spikes and benchmarks: see the reproduce block at the top of
[BENCHMARKS.md](BENCHMARKS.md).

## The desktop shell

The Tauri shell lives in `apps/editor/src-tauri` (Tauri 2; needs
`libwebkit2gtk-4.1-dev` and Rust). Two modes — the binary prints which one
it is running at startup:

```sh
# Self-contained (embedded assets, no server — what users will run):
npm run build -w @battuta/editor
cd apps/editor/src-tauri && cargo app     # alias: run --release --features custom-protocol

# Against the dev server (hot reload while hacking), from the repo root:
npm run tauri dev       # starts Vite on :5173, builds the shell, opens it; Rust edits rebuild

# …or by hand, two terminals:
npm run dev -w @battuta/editor            # serves on :5173
cd apps/editor/src-tauri && cargo run --release   # loads localhost:5173 — BLANK without the dev server
```

`npm run tauri <command>` is the Tauri CLI run in `apps/editor` — the
same as `cd apps/editor && npx tauri <command>`, so `npm run tauri build`
packages exactly as below. `tauri dev` starts the dev server itself
(`beforeDevCommand` in `tauri.conf.json`) on a PINNED port: if 5173 is
taken it stops with an error instead of serving elsewhere while the shell
loads 5173.

`sh spikes/verify-tauri.sh` smoke-tests the self-contained build
(including launching with a `.mei` argument — the file-association path).
It runs the shell with `BATTUTA_EPHEMERAL_STORAGE=1`, an in-memory WebView
data store, so its test scores never reach your recovered session.

## Tablets and phones

The same shell builds for iPhone, iPad and Android (`com.vibetuned.battuta`;
the generated projects live in `src-tauri/gen/apple` and `gen/android`):

```sh
npm run android -- build --debug --apk --target aarch64   # then: node spikes/verify-android.mjs
npm run android -- build --apk --target aarch64           # the minified build; then: node spikes/verify-android-release.mjs
npm run ios -- build --debug --target aarch64 --export-method debugging
npm run ios -- build --debug --target aarch64-sim         # the simulator (an iPhone)
```

`scripts/mobile.sh` finds Android's SDK and NDK where Android Studio puts
them and a JDK 21, for these commands only. The Android project is Gradle
9.8 with the Android Gradle plugin 9.5 and Kotlin 2.4 (since 1.3.0, as in
midi-stroke), so it needs Android Studio 2026.2.1 or later; granita's model (and the anchors
its training on the device holds to), which both tablet apps carry for the
stylus, comes from a granita checkout by
`sh src-tauri/plugins/battuta-mobile/scripts/copy-granita.sh <granita>`
(`src-tauri/plugins/battuta-mobile/granita/VERSION` says which); Android Studio itself gets its
JDK 21 from `gradle/gradle-daemon-jvm.properties`, fetched by the foojay
resolver when the machine has none. iOS signs with the Vibetuned team; it
needs Xcode, CocoaPods, the Rust targets `aarch64-apple-ios` and
`aarch64-apple-ios-sim` (Android: `aarch64-linux-android` and the other
three), and rustup's `llvm-tools` (`rustup component add llvm-tools`):
Xcode 27 hides the native plugin's Swift entry points in release builds and
swift-rs makes them visible again with its `llvm-objcopy` — without it an
Archive fails on *Undefined symbols: _init_plugin_battuta_mobile* while
debug builds work (found in Vibetuned's midi-stroke). `node spikes/verify-android.mjs` drives the debug APK on a
connected tablet over the WebView's DevTools socket; on an iPad, debug
builds append the shell's probe lines to `shell.log` in the app's data
folder, which `xcrun devicectl device copy from` fetches. A simulator
build needs the simulator runtime of Xcode's own SDK
(`xcodebuild -downloadPlatform iOS`), and Tauri will not overwrite a
previous one: remove `src-tauri/gen/apple/build/arm64-sim/battuta.app`
first.

**For the stores**, published from Xcode and Android Studio, as
Vibetuned's midi-stroke is. `npm run ios -- build --open` (or `android`)
builds, opens the IDE on the generated project and keeps the Tauri CLI
running — leave that terminal open: the project's Rust step calls back into
it. Quit Android Studio (⌘Q) before: the CLI hands it the NDK's linkers in
its environment, and an Android Studio already running — or one that
restarted itself after an update — keeps the one it started with, so its
builds link the Rust library with the Mac's own `cc` ("ld: unknown
options: --version-script…"; 2026-11-12). In Xcode, *Any iOS Device (arm64)*, **Product → Archive**, then the
Organizer's **Distribute App → App Store Connect**; in Android Studio,
**Build → Generate Signed App Bundle or APK → Android App Bundle**, the
upload key, the *universalRelease* variant. (A release build from the
command line signs with the upload key named in
`src-tauri/gen/android/keystore.properties` — `keyAlias`, `password`,
`storeFile`; kept out of git, unsigned without it.) **Before an upload to
Google Play the minified build is launched on a tablet**: the debug APK
that `verify-android.mjs` and the tablet checklist install is not minified,
and 1.4.0 from the store stopped at launch on every device, on a class R8
had taken the constructor from (2026-12-17; the rules that keep such
classes are in `src-tauri/gen/android/app/proguard-rules.pro`).
`npm run android -- build --apk --target aarch64`, then
`node spikes/verify-android-release.mjs` with a tablet plugged in: it reads
what R8 removed from the build's own records, installs that build over the
app's debug build (signed with the debug key; nothing is uninstalled) and
starts it. Nothing can drive a release build from outside, so a score
opened and saved and one stroke of the pen are tried by hand in it. Run again with
`--no-device` once Android Studio has written the bundle, it says whether
the bundle is the code that was checked. What midi-stroke's
release taught, applied here (2026-10-22): the Xcode project's *Build Rust
Code* step puts Homebrew's `/opt/homebrew/bin` first on its PATH — Xcode
opened from the Dock or Finder has only macOS's default one ("npm: command
not found"); `Externals/`, where each build leaves the Rust library, is
linked and never copied into the app (`buildPhase: none` — Tauri's template
made it a resource whenever XcodeGen ran after a build); the archives are
named *battuta* in the Organizer while the scheme keeps the target's name,
which the Tauri CLI builds by; Android Studio opens on the *universal*
flavour (all four ABIs, as the CLI builds) instead of 32-bit *arm*; the
signed bundle Android Studio writes beside the module
(`app/universal/release/`) is ignored by git; and the 64-bit Android
libraries are linked for **16 KB pages**, which Google Play requires of apps
targeting Android 15 and later (`src-tauri/build.rs`: NDK 27 links for 4 KB,
and the Tauri CLI's own `RUSTFLAGS` would override a `.cargo/config.toml`). The listings' texts
and every question the two stores ask, answered:
[`apps/editor/store/`](apps/editor/store/); their screenshots, feature
graphic and Play icon: `npm run store:screenshots`.
The app's notices (battuta menu → *about battuta*) are generated from what
the build bundles and the shell links: after a dependency changes, run
`npm run licences -w @battuta/editor` (a test fails until then).

The tablet icons come from the logo (`docs/src/assets/logo.svg`) through
`src-tauri/icons/mobile/icons.json`: iOS takes the logo as it is (black on
white — its icons cannot be transparent); Android's adaptive icon takes
`android-foreground.svg`, the glyph alone at half size, inside the safe
zone launchers never crop (the full logo filled the canvas and was cut to
the launcher's circle). To regenerate without touching the desktop's
icons, generate into a scratch folder and copy only the mobile sets:

```sh
cd apps/editor && npx tauri icon src-tauri/icons/mobile/icons.json -o /tmp/battuta-icons
cp /tmp/battuta-icons/ios/*.png src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/
# the App Store refuses an icon with an alpha channel, even an opaque one:
# flatten them onto the white background, RGB only (ImageMagick)
for f in src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/*.png; do magick "$f" -background "#ffffff" -alpha remove -alpha off "PNG24:$f"; done
# android/mipmap-*, mipmap-anydpi-v26 and values/ic_launcher_background.xml
# go to src-tauri/gen/android/app/src/main/res/ the same way
```

## Packaging

```sh
npm install                     # @tauri-apps/cli is a root devDependency
cd apps/editor && npx tauri build
```

Artifacts land in `apps/editor/src-tauri/target/release/bundle/`:
`deb/battuta_<version>_amd64.deb` and `appimage/battuta_<version>_amd64.AppImage`.
Bundling needs `libasound2-dev` (MIDI) and, for the AppImage,
`librsvg2-dev`; in sandboxes without FUSE set `APPIMAGE_EXTRACT_AND_RUN=1`.

The deb installs the app icon, a desktop entry with `Exec=battuta-editor
%F`, and a shared-mime-info package mapping `*.mei` →
`application/x-mei+xml` — after `sudo apt install ./battuta_<version>_amd64.deb`,
double-clicking a `.mei` file opens it in battuta (the shell passes the
launch argument to the frontend via a pull-based `initial_score` command;
production builds no longer embed the fixtures corpus, ~13 MB lighter).

### macOS and Windows

Tauri does not cross-compile — each OS builds its own bundle (the
webview is the native one: WKWebView on macOS, WebView2 on Windows).
Two options:

- **CI (recommended)**: push a `v*` tag (or run the *release* workflow
  manually) — `.github/workflows/release.yml` builds a universal macOS
  `.dmg`, a Windows NSIS `-setup.exe`, and the Linux deb/AppImage, and
  attaches all of them to a draft GitHub release.
- **Locally on a Mac**: install Xcode command-line tools, rustup, and
  Node, then `npm ci` and `cd apps/editor && npx tauri build` (add
  `--target universal-apple-darwin` after
  `rustup target add aarch64-apple-darwin x86_64-apple-darwin` for one
  binary covering both CPU families).
- **Locally on Windows**: install Visual Studio Build Tools (C++
  workload), rustup (MSVC toolchain), and Node, then `npm ci`,
  `cd apps/editor`, `npx tauri build` (separate commands — `&&` is not
  valid in Windows PowerShell 5). Verified on Windows 11 with VS 2022
  and the Windows 11 SDK.

Platform notes: tauri.conf.json lists every platform's bundle targets
and Tauri silently drops the ones the host cannot build, so a plain
`tauri build` produces the right artifact everywhere; `--bundles` still
overrides it, which is what release.yml passes per matrix leg. MIDI
needs no extra work — `midir` uses CoreMIDI/WinMM natively (on macOS
the poll thread pumps a CFRunLoop: CoreMIDI only reports hot-plug
through it). The `.mei` association comes from `fileAssociations`
(Info.plist on macOS, installer registry on Windows); on macOS the
opened file arrives as an `Opened` run-loop event rather than argv,
which the shell also handles.
A bundle built locally is unsigned: Gatekeeper warns on the dmg (right-click
→ Open the first time) and Windows SmartScreen on the installer ("More
info → Run anyway"). The RELEASED macOS bundle is signed with Vibetuned's
Developer ID and notarized in CI (`tauri-action` with the `APPLE_*`
secrets); the Windows installer is not signed.

macOS icon: the artwork must be **fully opaque edge-to-edge** — macOS 26
(Tahoe) treats transparent corners as a legacy pre-shaped icon, discards
the background, and re-composites the glyph on a system tile that is
dark grey under the Dark icon style (the "grey dock icon" bug; the
diagnosis is in [CHANGELOG.md](CHANGELOG.md) under 0.0.1).
`apps/editor/src-tauri/icons/icon.icns` is built natively from the
full-bleed set:

```sh
iconutil -c icns icons/battuta-macos.iconset -o apps/editor/src-tauri/icons/icon.icns
```

When retesting an icon change, purge the icon caches first — they make
every test lie, and resolution goes by bundle id, so delete stale copies
of the app too:

```sh
rm -rf "$(getconf DARWIN_USER_CACHE_DIR)/com.apple.iconservices"*
sudo rm -rf /Library/Caches/com.apple.iconservices.store
killall iconservicesagent Dock Finder
```

Never regenerate it from `icons/battuta.iconset/` (the transparent
original, kept for other platforms) — the grey tile comes straight back.

The native Verovio benchmark needs a
[verovio](https://github.com/rism-digital/verovio) checkout built with
`cmake -B build -S cmake -DBUILD_AS_LIBRARY=ON -DCMAKE_BUILD_TYPE=Release`.
