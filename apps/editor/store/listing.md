# Store listing — App Store and Google Play

> The texts of battuta's listings on iPhone, iPad and Android (phase 10,
> [PLANNING.md](../../../PLANNING.md)). Every form the two stores ask to fill
> in is answered in [questions.md](questions.md). Verovio's licence (LGPL-3.0)
> asks for visible attribution in the stores' metadata: the credit paragraph
> below goes in both full descriptions, and the app carries the full notices
> (battuta menu → *about battuta*).

## Names

| | App Store | Google Play |
|---|---|---|
| Name (30 max) | battuta: Score Editor | battuta |
| Subtitle (30 max) / short description (80 max) | Music notation in MEI | Write and edit sheet music in MEI. Free, open source, offline, no account. |
| Category | Music (secondary: Education) | Music & Audio |
| Price | Free, no in-app purchases | Free, no in-app purchases, no ads |

battuta is lower-case everywhere, as on the website and in the app. On the
App Store the name is **battuta: Score Editor**: "battuta" alone was taken
there (2026-10-29), and App Store names are unique — the words after the
colon are also the ones its search weighs most. The name under the icon
stays *battuta*. Google Play allows the plain name, and its listing went to
review with it. With *Score Editor* in the name, the subtitle names the
notation and the format instead of repeating it.

## Full description

One text per store, pasted as is (each under 4,000 characters, both stores'
limit). They differ in two bullets, the pen's and the files', because **each
store's text names only its own platform**: Apple refuses a listing that
mentions Android or Google Play, and the Google Play text keeps away from
Apple's names (the App Store, iOS, the iPhone, the iPad, the Apple Pencil,
iCloud, the Files app) the same way (the user, 2026-11-12). The release notes
below follow the rule too.

Both stores show the description as plain text, line breaks as typed: one
line per paragraph, a blank line between the bullets so the dots stand
apart, no Markdown (the credit to Verovio is visible as a sentence of its
own), and no em dashes (the user, 2026-11-12).

### App Store

```
battuta is a music notation editor that works the way a text editor does: a caret that walks through the notes, a selection, copy and paste, and undo that always lands. Your score is an MEI file, the open format of the Music Encoding Initiative, and it stays yours.

• Write music by touch with the on-screen keyboard, from a hardware keyboard, or by playing a MIDI instrument connected by USB or Bluetooth. Accidentals follow the key signature, and what you enter always adds up to a full measure.

• Write with the Apple Pencil on iPad: notes with a cross at the pen's tip, marks written by hand, and slurs and ties drawn from note to note. Your handwriting is read on your iPad by a reader that learns from your writing and sends nothing anywhere.

• Arrange in blocks: select measures and staves, copy them, paste them into another staff or another score, transpose them.

• Ties, slurs, articulations, ornaments, dynamics, hairpins, pedal, fingering and breath marks, each on the side of the staff you choose; tuplets, grace notes, pickups and an ossia; words and tempo changes; lyrics, chord symbols and Roman numerals.

• Repeats, voltas, segno and coda, with playback that takes the jumps you wrote, on the built-in piano or on your own MIDI instrument or app.

• Transcribe with a PDF of the original beside the score, or with a recording's pitch traced over it.

• Open MusicXML, ABC, Humdrum and Plaine & Easie; export SVG pages, MIDI, Humdrum and Plaine & Easie. Page view shows the score engraved as printed pages.

• Your scores live in battuta's own folder in the Files app, or in any folder you pick, iCloud Drive included; the share sheet sends a score or an export anywhere.

battuta is made in the open by Vibetuned, a non-profit for music and arts education. It is free software (GNU AGPL v3): no account, no ads, no tracking, and it never connects to the internet, so nothing you write leaves your device. The source is at github.com/vibetuned/battuta.

Music notation is engraved by Verovio (verovio.org), © RISM Digital Center, used under the GNU LGPL v3. Piano samples from the Salamander Grand Piano (Alexander Holm; CC BY 3.0). PDF display by pdf.js (Mozilla; Apache License 2.0).
```

### Google Play

```
battuta is a music notation editor that works the way a text editor does: a caret that walks through the notes, a selection, copy and paste, and undo that always lands. Your score is an MEI file, the open format of the Music Encoding Initiative, and it stays yours.

• Write music by touch with the on-screen keyboard, from a hardware keyboard, or by playing a MIDI instrument connected by USB or Bluetooth. Accidentals follow the key signature, and what you enter always adds up to a full measure.

• Write with a stylus such as the S Pen on a tablet: notes with a cross at the pen's tip, marks written by hand, and slurs and ties drawn from note to note. Your handwriting is read on your tablet by a reader that learns from your writing and sends nothing anywhere.

• Arrange in blocks: select measures and staves, copy them, paste them into another staff or another score, transpose them.

• Ties, slurs, articulations, ornaments, dynamics, hairpins, pedal, fingering and breath marks, each on the side of the staff you choose; tuplets, grace notes, pickups and an ossia; words and tempo changes; lyrics, chord symbols and Roman numerals.

• Repeats, voltas, segno and coda, with playback that takes the jumps you wrote, on the built-in piano or on your own MIDI instrument or app.

• Transcribe with a PDF of the original beside the score, or with a recording's pitch traced over it.

• Open MusicXML, ABC, Humdrum and Plaine & Easie; export SVG pages, MIDI, Humdrum and Plaine & Easie. Page view shows the score engraved as printed pages.

• Your scores live in battuta's own folder, or in any folder you pick; the share sheet sends a score or an export anywhere.

battuta is made in the open by Vibetuned, a non-profit for music and arts education. It is free software (GNU AGPL v3): no account, no ads, no tracking, and it never connects to the internet, so nothing you write leaves your device. The source is at github.com/vibetuned/battuta.

Music notation is engraved by Verovio (verovio.org), © RISM Digital Center, used under the GNU LGPL v3. Piano samples from the Salamander Grand Piano (Alexander Holm; CC BY 3.0). PDF display by pdf.js (Mozilla; Apache License 2.0).
```

**URLs**: support `https://github.com/vibetuned/battuta/issues` · marketing
`https://battuta.vibetuned.com/` · privacy policy
`https://battuta.vibetuned.com/reference/privacy/`
([`privacy.mdx`](../../../docs/src/content/docs/reference/privacy.mdx)).

The App Store's promotional text and keywords, and Google Play's tags:
[questions.md](questions.md); the release notes: below.

## Release notes

**Google Play** — the release's *Release notes* box (Play Console → the
release → *Release notes*), 500 characters per language, between language
tags, pasted as is. **App Store** — *What's New in This Version* (4,000
characters), asked from the second version on.

### 1.4.1 — the build from the store opens

1.4.0 from Google Play stopped at launch on every device (the changelog,
2026-12-17), so its notes were read by nobody there: Google Play's text
says the fix first and then what 1.4 brought. The App Store's build
opened; its text has the fixes to the drawing alone.

Google Play (484 characters):

```
<en-US>
This version fixes the fault that kept battuta from opening. Also fixed: the staves of a row stand level, the page view keeps its own spacing, and a clef, key or meter change written between two measures of a file is drawn on the page. New in 1.4: battuta writes a piano book as it is printed, with pickups and short measures, double and final barlines, beams by hand, every dynamic in a grid, marks on either side of the staff, breath marks, an ossia, a composer line and a footnote.
</en-US>
```

App Store:

```
Fixes to how a score is drawn.

• The staves of a row stand level in the edit view, and a row no longer grows after an edit in it.

• In a score of several staves, the space between two staves is as wide as that pair needs: one wide gap no longer widens the others.

• The page view and the SVG pages export keep their own staff spacing.

• A clef, key or meter change that a file writes between two measures is drawn in the page view and reaches the exports, as it already was in the edit view.

• A file that defines a staff the score does not have keeps the clef and key at the start of its rows.
```

### 1.4.0 — the Album

Google Play (461 characters):

```
<en-US>
New in 1.4: battuta writes a piano book as it is printed. Pickups and short measures, double and final barlines, a clef inside a measure, beams by hand and over a barline. Every dynamic in a grid, hairpins under a single note, marks on either side of the staff, breath marks, words and tempo changes, an ossia, a composer line and a footnote. The pitch you enter is always the pitch that is saved, and every new action has a named button on the on-screen panel.
</en-US>
```

App Store:

```
battuta now writes a book of piano pieces as it is printed. Two albums, 93 pieces, were typed into it to find what was missing.

• Pickups and short measures, double and final barlines, and a barline or a clef inside a measure.

• Beams as the print has them: by the meter, by hand, and over a barline.

• Every dynamic in a grid, hairpins under a single note or ending inside one, and marks on the side of the staff you choose: fingerings, slurs, ties, articulations and stems.

• Words under the staff and tempo words above it, tempo changes inside a piece, breath marks, hidden rests, and an ossia.

• A subtitle, a dedication, the composer and a footnote for the first page.

• The pitch you enter is always the pitch that is saved, and a score whose file changed while battuta was closed is settled when it is restored.

• Every new action has a named button on the on-screen panel.
```

### 1.3.0 — the stylus

Google Play (459 characters):

```
<en-US>
New in 1.3: write with a stylus such as the S Pen. Touch a staff and drag: rulers show every length and every pitch, and lifting writes the note. Write sharps, staccatos, dynamics, fingerings, trills, clefs and notes by hand, read on your tablet by battuta's own reader, which learns from the readings you confirm. Draw slurs and ties from note to note. The score grows as you write, with a + to add a measure, and the PDF reference turns pages on their side.
</en-US>
```

App Store:

> Write with the Apple Pencil on iPad. Touch a staff and drag: rulers show
> every length and every pitch, and lifting writes the note; squeeze the
> Pencil Pro to build a chord. Write sharps, staccatos, dynamics,
> fingerings, trills, clefs and notes by hand, read on your iPad by
> battuta's own reader, which learns from the readings you confirm and
> never sends them anywhere. Draw slurs and ties from note to note. The
> score grows as you write, with a + to add a measure at the end, and the
> PDF reference turns pages on their side.
>
> battuta now needs iOS and iPadOS 18.

### 1.2.0 — the first version on the stores

Google Play:

```
<en-US>
battuta on Android: write, edit and play MEI scores by touch or with a MIDI instrument over USB or Bluetooth, keep them in battuta's folder or any folder you pick, and share them anywhere. Free and open source, with no account and no tracking.
</en-US>
```

The App Store asks nothing for a first version.

## Privacy answers

What the app does: everything stays on the device — scores in battuta's
folder or in the folders the user picks, the open tabs, settings and keymap
in the WebView's storage, and on iOS the bookmarks that reopen a picked
folder. No account, no analytics, no advertising, no tracking. The app makes
no network request at all: Verovio, the piano samples and the fonts ship
inside it. Bluetooth is used only to connect a MIDI instrument the user picks;
files leave the app only through the share sheet or a save the user makes.

- **App Store privacy label**: Data Not Collected.
- **Google Play data safety**: no data collected, no data shared.
- **Permissions**: Bluetooth / nearby devices (Android 12+); the location on
  Android 8–11 only (a Bluetooth scan needs it there, `maxSdkVersion 30`);
  internet — declared by Tauri's Android template and used by nothing in the
  app.

## Screenshots

`npm run store:screenshots` (`scripts/store-screenshots.mjs`) makes them
from the app itself, into `store/screenshots/` (not kept in git), each set
as that device sees the app — its shell, a touch screen, its width: writing
at the caret with the on-screen keyboard; page view playing; a block
selected; a PDF's scans over the measures to transcribe; the folder view
(its list staged — a browser has no folder; the panel is the app's); and,
on the two tablet sets only, `06-pen`: the pen's cross unfolded into its
rulers over the Melodie, zoomed in (a browser has no pen: the stylus's
commands are answered and a stroke replayed through the shell's event —
the cross is the app's). For 1.3.0, put `06-pen` first in both tablet
galleries: it is the release.

For 1.4.0 the scenes and their order are the same, made again from the
1.4.0 tree (2026-12-05): the header has the **+** beside the tempo, and the
on-screen panel the new actions' buttons (*hide*, *respell*, *chord note*).
Nothing of the release is a scene of its own.

| Folder | Size | For |
|---|---|---|
| `ios-iphone-6.9/` | 1320 × 2868 | App Store, iPhone 6.9″, upright (the smaller iPhones are scaled from it) |
| `ios-ipad-13/` | 2752 × 2064 | App Store, iPad 13″, sideways |
| `android-phone/` | 1080 × 1920 | Google Play, phone, upright |
| `android-tablet/` | 2560 × 1440 | Google Play, 7″ and 10″ tablets, sideways |
| `google-play/feature-graphic.png` | 1024 × 500 | Google Play's feature graphic |
| `google-play/icon.png` | 512 × 512 | Google Play's icon, from the logo |

The apps' own icons come with the builds (`src-tauri/icons/mobile/`, from
the logo).

## Content ratings

No violence, no user-generated content shared with other users, no purchases,
no chat, no web browsing. Expected: App Store 4+, Google Play *Everyone*
(IARC). The questionnaires, answered: [questions.md](questions.md).
