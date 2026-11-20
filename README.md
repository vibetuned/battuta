<p align="center"><img src="icons/battuta-white.svg" alt="battuta" width="96"></p>

# battuta

A score editor for [MEI](https://music-encoding.org/) that treats notation
the way a text editor treats text: you move a caret through the music,
select, copy and paste measures, and every edit can be undone. Your scores
are plain MEI files on your own device — no account, no cloud, nothing sent
anywhere. [Verovio](https://www.verovio.org/) engraves everything you see.

It is free software, made by Vibetuned, a nonprofit for music and arts
education.

**[The guide](https://battuta.vibetuned.com/)** explains every feature ·
**[Try it in your browser](https://battuta.vibetuned.com/editor/)** without
installing anything

## Get battuta

| | |
| --- | --- |
| **macOS** | `brew install --cask vibetuned/tap/battuta`, or the `.dmg` from the [releases](https://github.com/vibetuned/battuta/releases) (Apple Silicon and Intel) |
| **Linux** | the apt repository below, or the `.deb` / `.AppImage` from the [releases](https://github.com/vibetuned/battuta/releases) |
| **Windows** | the installer (`…_x64-setup.exe`) from the [releases](https://github.com/vibetuned/battuta/releases) |
| **iPhone, iPad** | [App Store](https://apps.apple.com/us/app/battuta-score-editor/id6828373781) (iOS / iPadOS 18 or later) |
| **Android** | [Google Play](https://play.google.com/store/apps/details?id=com.vibetuned.battuta) |
| **Any browser** | [battuta.vibetuned.com/editor](https://battuta.vibetuned.com/editor/) |

On Debian and Ubuntu, the apt repository keeps battuta updated with the
system:

```sh
sudo curl -fsSL https://battuta.vibetuned.com/apt/battuta.asc -o /etc/apt/keyrings/battuta.asc
echo "deb [signed-by=/etc/apt/keyrings/battuta.asc] https://battuta.vibetuned.com/apt stable main" | sudo tee /etc/apt/sources.list.d/battuta.list
sudo apt update && sudo apt install battuta
```

The Windows installer is not signed, so SmartScreen warns the first time:
*More info* → *Run anyway*. More on each platform, and what to do when
something does not start, in the guide's
[install page](https://battuta.vibetuned.com/install/).

## What it does

- **Write and edit with the keyboard** — a caret that moves through events,
  voices and staves; note entry by letter or from a MIDI keyboard; durations,
  accidentals, ties, slurs, articulations, dynamics, ornaments, fingerings,
  tuplets, repeats and voltas, each one key away.
- **Arrange by the measure** — select a block of measures and staves, copy
  it, paste it into another staff or another score; insert, duplicate and
  delete measures; add staves and voices.
- **See the page and hear it** — a page view engraved by Verovio, with
  playback on a sampled piano or your MIDI instruments.
- **Lyrics, chord symbols and roman numerals** typed in place, under and
  over the notes.
- **Work in a folder of scores** — on the desktop, a folder view that lists,
  opens, renames and creates, and notices when a file changes on disk.
- **Open what you have** — MusicXML, ABC, Humdrum and Plaine & Easie are
  converted to MEI as they open; MIDI, SVG and other formats export.
- **References beside the music** — a recording's pitch traced over the
  score, and a PDF's scans above the measures they belong to.
- **On a tablet** — an on-screen keyboard and piano, and the Apple Pencil or
  S Pen writing notes and symbols straight onto the staff.

battuta does not draw notation itself and is not an engraving program:
layout is Verovio's, always. What it adds is the editing.

## Run it from source

You need [Node](https://nodejs.org/) 22 or newer.

```sh
git clone https://github.com/vibetuned/battuta.git
cd battuta
npm install
npm run dev --workspace @battuta/editor
```

Open the address it prints. In a browser, opening and saving go through a
file picker and a download; everything else is the same editor.

The desktop app, the tablet apps, the tests and the packages are in
[BUILDING.md](BUILDING.md).

## In this repository

```
apps/editor/        the editor (Vite + React) and its desktop and tablet
                    shell (Tauri, in src-tauri/)
packages/core/      @battuta/core — the MEI document and every edit as an
                    undoable command; pure logic, no DOM
packages/api/       @battuta/api — the contract plugins are written against
packages/plugins/   the plugins: playback, lyrics, harmony, the folder view,
                    format converters, references, the on-screen keyboard,
                    the stylus…
docs/               the user guide (battuta.vibetuned.com)
fixtures/           the scores the tests read
spikes/             end-to-end checks and the early experiments
```

- [BUILDING.md](BUILDING.md) — build, test and package it
- [DESIGN.md](DESIGN.md) — the architecture and the editing model
- [PLANNING.md](PLANNING.md) — what is being worked on
- [CHANGELOG.md](CHANGELOG.md) — what was built, release by release, and why
- [packages/plugins/README.md](packages/plugins/README.md) — writing a plugin
- [CONTRIBUTING.md](CONTRIBUTING.md) — contributions and the contributor
  licence agreement

## How releases are made

The desktop bundles are built by a public
[workflow](.github/workflows/release.yml) on GitHub's runners, from the
tagged commit, and attached to a draft release that the maintainer installs
and checks on each platform before publishing it. The macOS app is signed
and notarized; the apt repository is signed with the project's key; the
Windows installer is not signed. GitHub shows a SHA-256 beside every file of
a release. The App Store and Google Play apps are published by the
maintainer from Xcode and Android Studio. The details, and
how to verify a download:
[code signing policy](https://battuta.vibetuned.com/reference/code-signing/).

## License

[GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only).
Verovio, which does all the engraving, is LGPL-3.0.
