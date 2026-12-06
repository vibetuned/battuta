# fixtures/

MEI scores the tests, spikes and e2e scripts open.

- **`synthetic-context-changes.mei`** — hand-made, **committed**. The
  browser e2e scripts (`spikes/verify-*.mjs`) address its notes by id
  (`cc-m2n1` = measure 2, note 1), so its shape is part of the tests; the
  header comment inside the file lists what they rely on. Never resave it
  from the app — battuta regenerates ids.
- **`pdf-reference/`** — **committed**. The PDF reference's example: a
  Verovio engraving of Chopin's Polonaise in G minor (2 pages, 38
  measures) and its OMR annotation files, one per page
  (`…_page1.json`, `…_page2.json`: a box per element in the pixels of the
  page at 254 dpi, keyed by MEI id). The names are the dataset's own
  content ids. `spikes/verify-pdf-reference.mjs` and `verify-tauri.sh`
  (probe8) load it; its source MEI is not included, so the e2e builds a
  score carrying its measure ids.
- **Four scores of the MEI sample collection** — **committed** (2.6 MB),
  from
  [music-encoding/sample-encodings](https://github.com/music-encoding/sample-encodings)
  (`MEI_5.0/Music/Complete_examples`): the Bach chorale *Ein
  feste Burg*, Borodin's string trio in G minor, the Hymn to Joy and
  Brandenburg 2, the first three unchanged and the Brandenburg repaired
  (below). Each file's own `<availability>` says the encoding is in
  the public domain and that the sources it was made from may be under
  copyright. The core's corpus tests read them — the round-trip
  sweep, the context resolver, the gestural accidentals, and the command
  properties, which run on the chorale — and so do the e2e scripts. They
  were fetched on demand before phase 12 (`sh spikes/fetch-fixtures.sh`,
  which now finds them present), and a clean checkout skipped those tests.
  - The trio (206 measures, three staves) is the longest of them: the
    scroll check of `spikes/verify-app.mjs` and the measurement scripts
    open it. It took the place of Beethoven's quartet op. 18 no. 1 on
    2026-12-06. In that file more than four in ten of the slurs and ties
    name another staff than their notes' (`staff="4"` on a viola note), and
    the engraver draws each as a loop across the staves; it also declares a
    staff no measure uses. The trio has neither.
  - No file here has more than one movement since then (the quartet had
    four): that case is made up in the core's tests (`context.test.ts`,
    `source-fidelity.test.ts`).
  - The Brandenburg was repaired on 2026-12-06; the collection's file
    still has what was wrong. 60 slurs, 11 ties and 14 trills named the
    staff two below their notes' (`staff="6"` on a note of staff 4, 5 on
    3, 4 on 2): each now names its notes' staff. Six ties ended on a note
    of the staff two above, and the note tied to on their own staff had
    no tie ending at it: each now ends on that note. Each change follows
    from the file's own ids and `tie` attributes; nothing else differs
    from the collection's file. Left as written: the 44 dynamics that
    name a staff have a time and no note, so the file does not say which
    staff they belong to (33 of them name staves 4 to 6).
- Anything else dropped in this folder is ignored by git.

The dev server serves this folder at `/`, and the editor auto-opens the
synthetic fixture on startup in dev builds. Production builds embed none
of it.
