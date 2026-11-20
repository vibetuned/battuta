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
- **Four scores of the MEI sample collection** — **committed** since phase
  12 (5 MB), from
  [music-encoding/sample-encodings](https://github.com/music-encoding/sample-encodings)
  (`MEI_5.0/Music/Complete_examples`), unchanged: the Bach chorale *Ein
  feste Burg*, Beethoven's quartet op. 18 no. 1, the Hymn to Joy and
  Brandenburg 2. Each file's own `<availability>` says the encoding is in
  the public domain and that the sources it was made from may be under
  copyright. The core's corpus tests read them — the round-trip
  sweep, the context resolver, the gestural accidentals, and the command
  properties, which run on the chorale — and so do the e2e scripts. They
  were fetched on demand before (`sh spikes/fetch-fixtures.sh`, which now
  finds them present), and a clean checkout skipped those tests.
- Anything else dropped in this folder is ignored by git.

The dev server serves this folder at `/`, and the editor auto-opens the
synthetic fixture on startup in dev builds. Production builds embed none
of it.
