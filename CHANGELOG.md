# Changelog

The phase-by-phase record of battuta, newest first: what each phase set
out to do (plan + exit criteria, moved here from
[PLANNING.md](PLANNING.md)) and what actually landed (moved here from the
README's old Status section). The open phase — extension architecture,
with reference layers and OMR folded into it — stays in
[PLANNING.md](PLANNING.md); its running record — one bullet per
decision, one per slice as it closes — is each release's section
below, and changes since the last tag gather under *Unreleased*.

## Unreleased

- **The build from Google Play stopped at launch (2026-12-17).** A user
  wrote that battuta from the store would not open on a Galaxy Tab S7
  (Android 13): a window for a moment, then Android's "has stopped". The
  same on the Galaxy Tab S6 here (Android 12), while the build Android
  Studio installs ran. NOT ONE DEVICE, EVERY ONE: the process ends before
  it has a window, on `Unable to get provider
  androidx.startup.InitializationProvider … Failed to create an instance of
  class androidx.work.impl.WorkDatabase`. WorkManager comes with LiteRT
  (`litert-api` → Play's `ai-delivery` → `asset-delivery` → `work-runtime`
  2.9.1 → `room-runtime` 2.5.0) and is started with the process; Room
  creates the generated `WorkDatabase_Impl` by its name, through its
  no-argument constructor; and R8 had removed that constructor — the
  release's own `usage.txt` lists it — because Room's rule names the class
  alone and R8 as AGP 9 runs it no longer keeps the constructor with the
  class (`android.r8.strictFullModeForKeepRules`, true since AGP 9.0, whose
  release notes say to write the constructor into the rule; the switch back
  was not taken — it puts the same work off). Debug builds are not
  minified, and nothing had ever launched the
  minified one: `verify-android.mjs` and the tablet checklist install the
  debug APK. That the build in the store is the one built here: the R8 map
  id in the tablet's crash trace is that of the signed bundle of
  2026-12-06, and a build made today from the same code has it too — that
  one, signed with the debug key and installed over, stops the same way.
  SINCE WHEN, as far as it can be known here: 1.2.0 was AGP 8.13 without
  LiteRT; 1.3.0 brought AGP 9.5.1 and LiteRT 2.3.2, minified, and AGP 9.5.1
  and 9.5.3 carry the same R8 (9.5.29) — so 1.3.0 from the store very
  probably stopped the same way. No 1.3.0 build is left on this machine to
  say so for certain. THE FIX is three rules in
  `gen/android/app/proguard-rules.pro`, each a library's own rule with the
  constructor said: Room's databases, WorkManager's input mergers and
  LiteRT's interpreter factory — the last two had lost theirs as well and
  are created by name too, though not on a path battuta takes today. THE
  CHECK that was missing is `spikes/verify-android-release.mjs`: from the
  build's records, no class kept under its own name may have lost its
  no-argument constructor but nine listed there with the reason each needs
  none; the signed bundle beside the module is the code that was checked
  (by R8's map id), or is named as an earlier build; and with a tablet,
  that build installed over the app, started, running ten seconds later
  with its window in front and no fatal exception logged. Seen failing: a
  build with the three rules switched off fails eight of its checks, the
  crash among them, and carries the store build's map id; with the rules,
  all pass. It is the 18th `spikes/verify-*.mjs` and the second that wants
  a device — not one for a run of them all: with a tablet plugged in it
  stops the app and installs over it. BY HAND in the minified build on the
  Galaxy Tab S6, since no script reaches a release build: the file dialog
  opens and closes; a score picked in it (a fixture copied to the tablet's
  Downloads for the run, and removed) opens and is drawn; a stroke of the
  pen is read by the model (the chooser came up; nothing was written, in a
  tab made for it and closed again). NOT RUN: saving — a run on the user's
  tablet keeps off save, so a score saved from the minified build is still
  to be seen before an upload; Android 13, the reporter's (the cause does
  not depend on the version); and the signed four-ABI bundle, which is
  made in Android Studio with the upload key.
  [BUILDING.md](BUILDING.md) says to run the check before an upload. THE
  VERSION is 1.4.1, at the user's word the same day ("yes please bump to
  1.4.1"): Google Play takes no second build with version code 1004000,
  and the code comes from the version. Set where 1.3.0 became 1.4.0 — the
  app, the shell and its mobile plugin, the core, the docs, the two lock
  files, the iOS project's two files — and nowhere else: the plugins keep
  their own. The minified 1.4.1 build (version code 1004001) passes the
  check on the same tablet. The stores' release notes for 1.4.1 are in
  [`apps/editor/store/listing.md`](apps/editor/store/listing.md): Google
  Play's says the fix first and then what 1.4 brought, since nobody there
  could open 1.4.0; the App Store's has the fixes to the drawing alone.
  Not written: an entry in What's new.

- **Pictures in the guide for what 1.4.0 added (2026-12-06).** The user:
  "you did not add screenshots in the docs for all the new capabilities
  (Ossia, footnote, etc)". What was covered: every bullet under *New* in
  What's new 1.4.0 now has at least one picture in the guide section it
  links to; the *Changed* and plugin authors' bullets have none. What is
  on the paper is a notation figure: 33 new ones, each a score as
  battuta saved it — made with the session's own commands on a few typed
  notes, not written by hand — and one of them (`score-texts`) a page
  with its header and footer, through a per-figure `options`. Their
  recipes are `docs/scripts/make-editor-figures.mjs` (the user, of the
  one-off that first made them: "add this with the rest of the
  scripts"): `npm run figures:editor` bundles the editor's session and
  the core from source with esbuild, runs the recipes and writes
  `docs/scripts/editor-figures.json`, committed, which
  `build-figures.mjs` engraves through a new `saved()` helper. It is
  not part of the build, as the shots are not; two runs write the same
  file. What is a box or a view of the window is a screenshot: the five
  title boxes, the dynamics grid, the "turn which?" box, the tempo **+**
  box and the ossia as edit view draws it, five scenes in
  `docs/scripts/build-shots.mjs`, which grew `--only=name,…` — the script
  runs whole, writes the named pictures and leaves every other file and
  manifest entry as it is. THE 18 EARLIER SHOTS, of 2026-10-11, were made
  again with them (the user, the same day: "refresh everything"): 12 of
  the 18 differ on today's window — a fourth plugin button and the **+**
  in the header, three more entries in the menu, the keyboard's keys, the
  shortcut editor's rows. The words beside each were read against its
  picture. GUIDE AND APP, the guide moved: the status bar's first box
  reads **lanes** — in the old picture already — and the tour, the
  status-bar reference and the harmony page called it "harmony" (the
  reference's heading and its list, which had no lyrics, follow the
  box); the tour's menu table has the three entries it lacked and its
  header the **+**; the shift-latched keyboard's caption named keys the
  picture does not reach. Left as they were, the old pictures no nearer
  to them than the new: the shortcut editor's caption speaks of an amber
  key neither shows, and the player's names neither the MIDI box nor the
  transposition and says "♩= tempo" of a button that reads "tempo".
  THE OSSIA SCENE is the one scene that writes to the score. It makes the
  ossia through the window — the voices box, a click on the small one,
  two quarters typed over four eighths, the click back, then the measure
  beamed again (typing lifts its measure's beams, both hands', by the
  session's own policy: counted step by step) and the phrase's slur
  entered again (a swap cannot keep a slur over the barline, as the
  guide says) — shoots it, undoes every step and stops unless the
  document is back to the byte. It is the LAST scene and stays last: the
  document is back, the window not quite — the status bar's voices box
  is wider after it (181 px against 121, with the same entries; why is
  in the entry after next), so a later picture with the status bar in it
  would differ.
  WHAT IT FOUND IN THE APP: placed before the page view, it left that
  picture with wider gaps between the staves, the document identical.
  That is the next entry, fixed the same day. With the scene last, the 22
  other pictures were byte for byte those of a run made before the scene
  existed, and a second run wrote the same 23. What a native list offers
  (the clef groups, *add an ossia*, the two lanes) is shown by its
  result: the shots script drives a headless browser, which does not
  draw an open list. The `fermata` figure went back beside its key; it
  stood under *Breath marks*. This entry is guide only; the app's code
  changed in the next.
- **What the render worker draws depends on the call alone
  (2026-12-06).** The user, of what the ossia scene found: "yes you can
  fix that". One toolkit per render worker draws tiles, pages and
  timemaps in turn; Verovio's `setOptions` merges; a row of tiles is
  drawn with `spacingStaff` forced; and neither option set named it. The
  forced value stayed in the toolkit. THE PAGE VIEW was drawn with the
  gap of the last row its worker drew — in an ordinary session too, not
  only after the scene — and the SVG pages export is the same call. THE
  EDIT VIEW had it as well, found while fixing: a tile drawn after a
  forced one was measured with that spacing still in force, so a row
  could grow after an edit in it. Measured in the window on the Melodie:
  a fermata in m1 moved the first row's staves 3.4 px further apart;
  the same edit in the two other rows moved nothing. THE RULE, now at
  the head of the new `apps/editor/src/render/verovioOptions.ts`: an
  option that any call gives a value of its own is named in both sets —
  at Verovio's default where a set has no value of its own to give. So
  `spacingStaff: 12` and `expand: ""` in both, and `pageWidth` in the
  tiles'. The last two are there for the rule: the timemap's `expand`
  and a phone's page width stayed in the toolkit too, and no drawing
  differed for it (probed). What only the tile set names and no call
  changes — the near-proportional spacing, the extra attributes — still
  reaches the pages, the same from the worker's first call on: left.
  The two sets and the switch between them moved out of
  `verovioWorker.ts` into that module, unchanged at first, so that a
  test can drive them: `test/render-options.test.ts`, on the real
  toolkit, takes six calls (a tile, a tile with its row's spacing, the
  pages, the pages of a score with a footnote, the pages on a phone, the
  timemap of a score that repeats) and holds that each, after each of
  the six and after all of them in turn, gives the output and leaves the
  options that it gives as the worker's first. On the sets as they were
  26 of its cases failed, 8 of them on a drawing. It also holds the
  neutral values to a new toolkit's — the fix must not move the first
  call — and the worker to setting no option itself. ON SCREEN: the page
  view's staves stand closer, at Verovio's default, whatever was drawn
  before. With the fix the engraved page with the ossia scene before it
  and without is the same pixel for pixel, and is the page of the
  in-flight run that had shown the defect. In the probe that had grown a
  row, no row grows. Three pictures of the guide were made again for
  it — `page-view`, `player-highlight`, and `ossia-edit-view`, 20 px
  less tall — the other 20 are byte for byte as they were, and a second
  run wrote the same 23. (`player-highlight` was one of the six earlier
  shots the refresh had left as committed: that made 13 of the 18.)
  Editor tests 444, build, the startup budget
  where it was (493.3 kB), `verify-render`, `verify-core-tiles`. Not
  run: the SVG pages export through the window; the tablets.
  WHAT IT FOUND IN TURN — a row of the edit view was not level, before
  this fix as after it — is the next entry.
- **A row of the edit view stands level (2026-12-06).** The user, of
  what the fix above had found: "please fix the found problems too". On
  the Melodie some measures' lower staff stood 3.6 to 4 px above its
  neighbours' (m1; m10, m11, m15; m18, m19), at load, in 1.4.0 as
  released. A row forces one staff spacing on its tiles, the largest
  any of them needs, in whole units; two things kept it from level.
  THE MEASURE: `parseStaffGeometry` divided everything by the ratio of
  two viewBox heights before rounding up, and for those tiles a gap of
  exactly 12 units came out as 12.000000000000002, so 13. They set
  their row's spacing to 13 and, being "the tile with the largest
  need", were shown as first drawn, at 12, the rest forced to 13. The
  gaps are now worked out in the drawing's inner space, where the staff
  lines stand on whole numbers. A FRACTION: a tile that truly needs
  17.3 sets its row to 18 and was shown as first drawn, 0.7 short (the
  Soldatenmarsch's m19 and m31, about 3 px; one measure in each row of
  the chorale fixture, about 2). Such a tile's forced drawing was
  looked at first and shown only if every gap in it was the row's
  spacing; otherwise it stayed as first drawn, as before. NOT the cure
  tried in flight the day it was found, "draw the largest-need tile
  forced like the others": that looked right on the Melodie, where
  every need is 12, and would have broken the quartet fixture's rows,
  where a forced tile can come out far wider than forced: m1 needs 22.9
  and, forced at 23, has 32.2 (m3: 22.1 and 31.9; m6: 44.1 and, at 45,
  110); without its slurs it needs 12 and takes 23 exactly. Hence the
  look first. (This entry said at first that "forcing a spacing does
  not always give that spacing", the slurs making the need — as if any
  slur between two staves did. That was wrong: it is that file's slurs,
  and why is in the next entry, which also replaced the one spacing and
  the look-first the same day.) Both rules moved out of
  `App.tsx` into the new `apps/editor/src/render/staffGeometry.ts`, as
  they were at first, for `test/row-level.test.ts` to drive on the real
  toolkit with the worker's own options: a drawing forced at each
  spacing from 12 to 48 measures exactly that; the plan for one tile,
  case by case; rows of the committed corpus come out level, and the
  quartet's overshooting tiles stay as drawn. 9 of its 17 cases failed
  on the code as it was. IN THE WINDOW, each staff's distance from its
  row's first, across the row's tiles and clef, before and after: the
  Melodie's three rows from 3.6–3.8 px apart to within half a pixel,
  and a unit tighter (12, which is all they need); the Soldatenmarsch's
  from 3.8, 3.3 and 2.7 px to 0.3; the chorale's from 2.3 and 1.7 to
  0.1 and 0.3; the quartet's first, second and fourth rows to the tenth
  of a pixel as they were, its third from 7 / 8.2 / 15.3 px to
  0.1 / 0.3 / 0.4. After an edit the rows stay so and keep their
  height: on the Melodie, and on the Soldatenmarsch with a fermata put
  in m19, the measure whose forced drawing is the one shown. The view
  comes to rest: the renders sent to the workers (194 on the quartet,
  84 on the Soldatenmarsch, 99 after that fermata) are the same three
  seconds later. Nine pictures of the guide were made again for it —
  `window`, `menu`, `folder-view`, `selection-run`, `selection-block`,
  `pitch-reference-tiles`, `dynamics-grid`, `flip-pick` and
  `ossia-edit-view`, whose first measure now meets the clef and the
  second to a device pixel (read off the pixels) — the other 14 are
  byte for byte as they were, a second run wrote the same 23, and 15 of
  the 18 earlier shots now differ from the release's. Editor tests 461,
  build, and 16 of the 17 `spikes/verify-*.mjs` — all but
  `verify-android`, which wants a device. The startup chunk is 493.9 kB
  of 500, 0.6 more: the plan is startup code. Not run: the desktop
  shell; the tablets.
  FOUND, AND LEFT TO THE NEXT ENTRY: one measure's need spread its
  whole row, and a row holding a tile that comes out wider than forced
  was not level. The row's one spacing went to every gap of every tile,
  so the quartet's first row — one gap of m5 needs 54.8 units — was
  drawn with 48 between all four staves, 1136 px tall in a 1280 px
  window, and its tiles' last staves still stood up to 308 px apart
  (second row: 153). Before this fix as after.
  THE VOICES BOX, explained and left as it is. Measured in Chromium:
  the box is sized when an entry comes or goes, not when an entry's
  words change — 121 px with the caret in m1, still 121 in m2 where
  the entries grow to "remove this voice (from m2)", 181 once an ossia
  is added there, still 181 after its undo and back in m1. So its
  width is that of the entries it had when one last came or went. Not
  measured in WebKit: the script's WebKit is not installed here. The
  comment beside it says "the box's width is its longest option's";
  making that true where it is not would move the boxes left of it by
  some 60 px each time the caret crosses from m1 to m2. Put to the
  user.
- **A measure's need widens its own gap of the row, and no other
  (2026-12-06).** The user, of what the entry above had left: "fix the
  last one you found" — read as the quartet's rows; the voices box, the
  other thing left, had been put to them with the advice to leave it,
  and is as it was. A row had ONE staff spacing — the largest any of its
  tiles needs, rounded up to a whole unit, no more than 48 — forced on
  every gap of every tile through Verovio's `spacingStaff` option. NOW
  each gap of a row comes to the largest that gap needs in any of the
  row's tiles, to the drawing's inner unit, and a tile that has less in
  a gap is drawn again with that spacing written on the staff below the
  gap: `staffDef@spacing`, in the text that goes to the engraver, never
  in the document. The header gets every target written. PROBED FIRST on
  Verovio 6.2.0, and pinned in the test: a written spacing comes out
  exactly — staff by staff, fractions too, under Verovio's own 12 and
  over the 48 its option stops at, on one-line, six-line and small
  staves, and with a slur, a hairpin or low notes between the staves, as
  long as the measure needs no more. It also adds nothing above the
  first staff or below the last, where the option added half of itself
  above and half of what it forced below (at 20: 10 units above for 6, 4
  more below). So the rounding up is gone, the crop that hid the room
  above has nothing left to hide, and there is no upper limit: 48 was
  the option's, and a limit would keep a row lower only where two tiles
  need that much in different gaps, at the price of both standing off
  the rest. THE MEASURE had to become true for this. A gap was the
  distance between two first lines less a five-line staff of the last
  staff's size: enough while the tiles of a row only had to agree with
  one another, and wrong for a number that is written (a six-line staff
  read 14 for 12, a small one 10, a one-line staff was not seen). It is
  now from one staff's last line to the next one's first. WHY A TILE CAN
  COME OUT WIDER THAN WRITTEN, which the entry above had put wrongly:
  what a measure needs is not one number where something in it spans the
  gap and changes shape with it. Two such things were found. ONE is in
  the file: a slur or tie that names a staff on which none of its notes
  in the measure is written. In the quartet fixture 790 of the 1852
  slurs (in 296 measures) and 233 of the 480 ties name another staff
  than the one their first note stands in — `staff="4"` on notes of
  staff 3; no note of the file is written across staves. The Hymn to Joy
  has 18 ties that run from a note of one staff to a note of another and
  name both (`staff="8 6"`): its m24 holds the end of one, a note of
  staff 6, needs 66 units under staff 7 for it, and 12 without it.
  Verovio draws such a curve as a loop across the staves, alone and in
  the page view too, and the loop grows with the gaps, with another gap
  than its own as well. With every such curve put on its note's staff —
  on the tiles, by the scan's script and in the test; the fixtures are
  untouched — all 313 measures of the quartet are level to the inner
  unit and no row of it needs more than 48 anywhere (its first: 12, 12
  and 44.1), and so are all of the Hymn's and the Brandenburg's. THE
  OTHER is sound notation: notes written across two staves, whose beams,
  stems and slurs span the gap. A made-up measure of the test needs
  12.94 and, written 12.94, comes out at 13.39; a unit further on it is
  exact again. Such a tile cannot be levelled from here. So the pass
  takes no written drawing on trust: it draws it, looks at what came
  out, and shows whichever of the tile's two drawings stands less far
  off the row — by the farthest any of its staves is from where the row
  has it. That one rule replaces the look-first of the entry above;
  where writing gives what was written, which is nearly everywhere, it
  shows the written drawing, level. WHAT FALLS OUTSIDE: a tile that has
  not the staves of its row's header (a staff that comes or goes in
  mid-row), and a staff drawn without lines, which is not seen; such a
  tile is shown as first drawn and takes no part in the row's targets.
  `apps/editor/src/render/staffGeometry.ts` holds the rules, `App.tsx`
  the pass; `test/row-level.test.ts` was written again for them, 40
  cases on the real toolkit, the first of the rows red on the code as it
  was: three staves of which one measure needs 19.6 between the upper
  two came out at 20 and 20, and now at 19.6 and 12. OVER EVERY MEASURE
  AT HAND, once, by a script outside the repository: the seven scores
  here and the 93 of the album campaign, read and not changed — 4,707
  measures in rows of ten, each tile under the old one spacing and under
  the new targets. No tile falls outside; every header that is drawn
  stands on its row's targets and none needs more than its row; and no
  tile is off its row that does not hold one of the two things above.
  The old spacing left 45 tiles off their row, 43 of them by more than a
  unit, the farthest by 1,189 px; the new targets leave 31, 12 by more
  than a unit, the farthest by 87 px. Of the 31, 15 hold such a
  misplaced curve (13 in the quartet, one in the Hymn, one in the
  Brandenburg by 0.04 px) and 16, all in the album, notes across staves
  — one by 8.8 px, the rest under 2. 41 tiles stand nearer their row
  than they did and 10 further: the quartet's m1, m3 and m9 (below), its
  m19, m72 and m237, which were level or 3 px off and are 17 to 19 px
  off, that Brandenburg measure, and three of the album's by 0.6 to 1.8
  px. IN THE WINDOW, 1280 px wide, before and after. The quartet's first
  row from 1136 px tall to 754: six of its ten measures and the clef to
  0.2 px, four still off — m1, m3 and m9 57, 61 and 66 px low, m6 86 px
  high (before: m1 34, m3 21, m5 308, m6 245 and m9 43 px low). Across
  the row its second, third and fourth staves stood 43, 43 and 308 px
  apart and stand 114, 113 and 152: the cello's spread halves, the
  middle two's grows, m1, m3 and m9 being further off than they were —
  their loops are longer now that the gap over the cello is the 54.8 m5
  needs and not 48. Its second row from 640 px to 482, and from 76, 78
  and 153 px apart to 19.5, 19.7 and 19.7, all of it m19. Its third from
  400 px to 384, level as it was (0.2, 0.4, 0.5); its fourth as it was.
  The Melodie is the same to the tenth of a pixel. The Soldatenmarsch's
  rows and the chorale's are level as they were (0.2 to 0.3 px) and
  lower — 237, 258 and 264 px to 231, 246 and 250; 333 and 291 to 314
  and 284 — by the fraction no longer rounded up and the room the option
  added below. After a fermata put in the Soldatenmarsch's m19 the rows
  keep their heights and stay level, and the view comes to rest (renders
  sent: 207 on the quartet, 81 on the Soldatenmarsch, 94 after the
  fermata, the same three seconds later). With the window narrowed to
  1000 px and brought back, twice, on the Soldatenmarsch and the
  chorale: the rows break elsewhere and are level at each width (0.1 to
  0.4 px), for 3 and 2 new drawings the first time and none after. The
  guide's 23 pictures were made again and are byte for byte as they
  were: the Melodie needs 12 everywhere. LEFT IN PLACE: the worker's way
  in for a tile's own options. Rows were its one user and nothing passes
  any now; `test/render-options.test.ts` still holds it to the rule of
  the entry before last, its call renamed. Editor tests 484, build, and
  16 of the 17 `spikes/verify-*.mjs` — all but `verify-android`, which
  wants a device. The startup chunk is 494.7 kB of 500, 0.8 more; the
  ceiling was not touched. Not run: a change of zoom (it breaks the rows
  anew, as the width does); the desktop shell; the tablets. FOUND ON THE
  WAY, in 1.4.0 as released, and left: a row of the quartet that starts
  at m72 or later has no clef cell (in that window, from the row of m73
  on). The file declares a staff 6 in mid-score (`<staffDef n="6">`,
  three times, the first before m72) that no measure uses; the contexts
  hold it from there on, the row header's text gets a `<staff n="6">`
  its scoreDef does not declare, and Verovio fails on that text ("null
  function"). That is the core's header, outside this fix. (FIXED the
  same day: the header holds the staves its scoreDef declares — three
  entries on.) And React's "Maximum update depth exceeded" is printed
  once in the dev build while the quartet loads, in the release as here.
  NOT DONE, put to the user: putting misplaced curves on their notes'
  staves, when a file is opened or in what goes to the engraver. In the
  edit view it levels every row of the three fixtures that have them
  (measured, above); the page view was not looked at with it. It changes
  what is drawn of a file as it was written, or the file. The album's
  scores have none (0 of their 2,970 slurs and ties). (ANSWERED the same
  day: no repair, and the quartet left the corpus — the next entry.)
- **Borodin's string trio takes the quartet's place among the fixtures
  (2026-12-06).** The user, told that the misplaced curves of the entry
  above are the file's and not battuta's (its header says it was
  transcoded from MusicXML in 2011; battuta never saved it): "you can drop
  that file and find a clean replacement". So the question that entry left
  is answered: no repair of such curves, the file goes.
  `fixtures/Beethoven_StringQuartet_Op18_No1.mei` is out and
  `fixtures/Borodin_StringTrio_g-minor.mei` is in — same collection, same
  folder, unchanged (413,568 bytes; the four scores are 2.6 MB, were 5),
  the same statement in its `<availability>`. HOW IT WAS CHOSEN: all 75
  scores of the collection's `Complete_examples` were fetched to a scratch
  folder and read by the core (one has no `<score>`), and in each were
  counted the slurs and ties that name a staff neither of their notes is
  written on, the other marks that do, and the staffDefs for a staff no
  measure uses. No quartet of any length is clean — Schumann's op. 41 no.
  1 has 991 such curves of 1,844 and declares staves 5 and 6 for nothing,
  Brahms's op. 51 no. 1 145 of 560 and a staff 6, Haydn's op. 1 no. 1 40
  of 136 — and the clean scores on four staves are short (Mozart's fugue
  KV 401, 103 measures; Kirnberger's, 71; Rimsky-Korsakov's quartet, 51;
  Czerny's, 16). No score in several movements is clean (the Schumann;
  Vivaldi's op. 8 no. 2, 7 of 51). The trio is the longest clean score for
  a few staves of strings: 206 measures, two violins and cello, 498 slurs
  each on its notes' staff, 85 hairpins, 62 tuplet spans, 52 grace notes,
  and four clef changes of the cello. WHAT WAS CHECKED OF IT: every
  measure as a tile and a clef cell tried at every measure, 206 of 206
  drawn each (of the quartet's 313 clef cells, 71: the defect the entry
  above names). In rows of ten every tile is level; 130 are drawn again
  with spacings written and each is exactly on its targets. Saved by the
  core it reads as its source, and saved again it is the same text. The
  whole file is 7 pages in the engraver. In the window, 1280 px wide: 18
  rows, at rest 0.9 s after the file is given (as in the release), the
  curves on their notes — looked at: the top, the rows round m136, the
  end, the first page. What the engraver says of the whole file, tallied
  by kind: the doubled `@startid`/`@tstamp` every file of the collection
  has; 113 notes with `accid.ges` beside an `<accid>` child, on each of
  which one accidental is drawn, in its tile and on its page (all 113
  counted); 43 `<staffDef>`s between measures, 42 of them empty. THE 43RD
  IS A FINDING, battuta's, in 1.4.0 as released, and left: the cello's F
  clef at m136 is written as `<staffDef n="3">` between m135 and m136. The
  core reads it — the edit view has the F clef from m136 to m142 — and
  Verovio alone does not ("Unsupported '<staffDef>' within <section>"), so
  the PAGE VIEW draws those seven measures of the cello in the G clef: the
  same notes, hanging under the staff instead of standing over it (read in
  the app, off the notes' places on their staff, in the release's sources
  as in these). The core knows this of the engraver for what it writes
  itself (`context-edit.ts`: a clef change goes in as `<clef>` for that
  reason); a file that comes written the other way gets no help. (FIXED
  the same day — the next entry.) The quartet had three such staffDefs,
  all for the staff 6 no measure uses, and the Hymn's two are empty
  (CORRECTED the same day: this line said its one repeats its staff's clef
  — that staffDef is in the incipit of the file's header, not in the
  music), so nothing showed until now. `context.test.ts` now holds the
  core's reading of the cello's clefs to what the file writes. WHAT THE
  CORPUS NO LONGER HAS, and what stands in. A score in several movements
  (the quartet had four): made up in `context.test.ts` (the first `<mdiv>`
  is the score, and the count says there are more) and in
  `source-fidelity.test.ts` (every movement is in the saved file, also
  after the score was built from it). Four staves and 313 measures: three
  and 206, so `verify-app.mjs`'s scroll check waits for more than 200
  tiles, 300 before. A real row with misplaced curves:
  `row-level.test.ts`'s group is the Hymn's m21 to m30 now. Its m24 holds
  the end of a tie that names two staves; the row's 65.97 units in that
  gap are m24's own need, and drawn again for its other gaps it comes out
  at 67.54 there — 1.58 off its row where the tile as it was is 8.47 off;
  with the ties on their notes' staves alone the row is level and that gap
  12. What no kept file shows any more, in rows of ten, is a tile whose
  written drawing stands FURTHER off than the tile as it was (the
  quartet's m6); that rule stays in the test's made-up numbers. And the
  one file that showed the clef-cell defect of the entry above: it stays
  in the core's row header, and nothing in the corpus shows it now. (FIXED
  the same day — the entry after the next.) MOVED WITH THE FILE:
  `.gitignore`, `fixtures/README.md`, `spikes/fetch-fixtures.sh`, the
  checks that open it (`verify-app`, `verify-core-tiles`,
  `verify-render`), the measurement scripts (`measure-long-run`,
  `spike-b-timing`, `spike-c-persistent-select`, `lib/make-slices`,
  `investigate-cross-tile-slurs`: each run once with the trio), the core's
  three corpus tests, and the comments that pointed at the quartet
  (`staffGeometry.ts`, `events.ts`, `App.tsx`). `BENCHMARKS.md` has one
  dated line: its tables are the quartet's, as measured then, and were not
  measured again. `PLANNING.md` and the other entries of this file name
  the quartet as they did. STILL IN THE CORPUS, and put to the user:
  Brandenburg 2 fails the same count. 60 of its slurs, 11 of its ties and
  14 of its trills name the staff two below their notes' — 71 of 99
  curves, in 37 measures — though its rows stand level, one tile 0.04 px
  off; a clean score of its kind in the collection is Schütz's *Jubilate
  Deo* (130 measures, nine staves; checked as the trio was, every tile and
  clef cell drawn and level). (ANSWERED the same day: not another score,
  the file itself is repaired — three entries on.) The Hymn's 18 ties that
  name two staves are what the row test now rests on. Core tests 719 (716:
  one more for the context, two for the saved file), editor 484, API 21,
  the plugins' 13 suites, the typecheck, the build — the startup chunk is
  494.7 kB of 500, as it was — and 16 of the 17 `spikes/verify-*.mjs`, all
  but `verify-android`. Not run: the docs build (no page or picture of the
  guide uses these files), the desktop shell, the tablets. SEEN ON THE
  WAY: over a session with two long jumps and the page view, run once on
  each, React's "Maximum update depth exceeded" is printed four times in
  the dev build where the release's sources print it once. Not traced; the
  row pass has one more step for a tile it draws again, which would do it.
  On opening the file it is once in both, and the view is at rest as soon.
- **A `<staffDef>` between measures reaches the page view (2026-12-06).**
  The user, of the finding the entry above left: "yes please fix". MEI
  lets a `<staffDef>` stand between two measures on its own: from there on
  the staff has that clef, that key, that meter. The core's resolver has
  always read one, so the tiles had the change; Verovio ignores one, so
  everything drawn from the whole score went on as before — the page view,
  playback's text and what an export is given (`ctx.query.mei()`), all
  three made by `serializeForPageView`. That text now says what such a
  staffDef CHANGES in a form the engraver reads: the core's
  `withLooseStaffDefs` (`context.ts`), around the text as `withClefCopies`
  and `withOssias` are — the document is changed for the length of the
  call and put back. THE FORMS, each drawn in Verovio 6.2 before it was
  chosen. A clef: a `<clef>` ending the staff's voice in the measure
  before, which is what the editor writes itself for a clef change at a
  barline, the small sign before the barline. The other form that is read,
  the staffDef inside a `<scoreDef><staffGrp>`, draws the clef full size
  after the barline. A key or a meter: that scoreDef form, in the
  staffDef's place, and inside a `<section>` of its own where the staffDef
  is a child of `<score>`, in which Verovio reads no scoreDef. The clef
  stands in the scoreDef too where it cannot end a voice — no measure
  before, none that holds the staff, or a scoreDef at the same barline
  that says the staff's clef first. Only what changes is said: for a
  definition that repeats what is in force Verovio draws the clef or the
  meter again, or every staff's key signature (drawn). The values are the
  resolver's, in the attributes a tile's scoreDef has them in, so the two
  views cannot read one definition two ways. The saved file does not go
  through it and keeps the staffDef as written. MEASURED. On the trio the
  text gains one `<clef>`, 26 characters, and the first note of every
  staff of every measure, 587, sits in the whole-score drawing where its
  tile has it; seven of the cello's did not (m136 to m142). In the window,
  thirteen measures round the cello's four clef changes read alike in the
  two views, and the page has the small F clef ending m135. The text of
  the other four fixtures, and of the quartet as the release has it, is
  the same to the character. OUTSIDE IT, ignored by the engraver as
  before: a staffDef for a staff the score does not have, one after the
  last measure, a number of staff lines (Verovio takes none in mid-score
  in either form, drawn), a transposition, a label. One thing the engraver
  adds: where one staff changes key it prints every staff's signature at
  that barline, the others the one they had — its way with a staff's key
  in a scoreDef, whoever wrote it. Playback of a score with repeats builds
  its own text from the expansion and is as it was; a clef, a key or a
  meter changes nothing of what sounds. The startup chunk is 497.2 kB of
  500, 2.5 more, the ceiling not touched: the walk is the resolver's and
  uses its private parts, and the page view must not wait for the late
  chunk. TESTS: `staffdefs-between.test.ts` in the core, twelve cases of
  these rules; `page-text.test.ts` in the editor, five against the real
  toolkit — the forms drawn, the saved file, and the trio's cello measure
  by measure (with the call taken out it names m136 to m142). FOUND ON THE
  WAY, and left: the Hymn's percussion staff (24) is declared
  `clef.shape="perc"` with no line. The core fills in line 2, as for any
  clef without one, and a tile says so; the whole-score text says what the
  file says, and the engraver's own default is another: in the seven
  measures where that staff has a note (m48 to m52, m57, m58) it sits four
  half spaces higher in the edit view than on the page. With and without
  this fix; the lines that make it are the release's.
- **A row has its clef cell after a staffDef for a staff the score does
  not have (2026-12-06).** The user, of the defect two entries above had
  found and left: "yes please fix". A staffDef between measures that names
  a staff the score never declares stays in the contexts from there on, as
  the file says; the row header was given a `<staff>` for every staff of
  its context, its scoreDef — the score's own — declared none for that
  one, and Verovio trapped on the text. The header holds the staves its
  scoreDef declares (`synthesizeRowHeader`, `tile.ts`); for every other
  score its text is what it was, by construction. Nothing else reads the
  set of staves of a context but `contextHash`, so past such a staffDef a
  header has another key and is drawn once more, the same drawing. On the
  quartet as the release has it (read out of the repository's history into
  a scratch file): a clef cell at every one of its 313 measures, 71
  before; in the window the rows round m120 have their clefs and key,
  where every row from m73 on had none. TESTS: two in the core's
  `tile.test.ts` (the header's staves; their order), one in the editor's
  `row-level.test.ts` against the real toolkit, which fails with the
  engraver's trap when the fix is taken out.
- **Brandenburg 2 is repaired in the fixtures (2026-12-06).** The user, to
  the question the trio's entry had put to them — keep it, or take the
  clean score in its place: "use an agent "claude opus 5.5" to fix
  Brandenburg". So the file is repaired where it stands, and by that agent
  (every one of its turns ran on that model); what it did was then checked
  by other scripts than its own. WHAT CHANGED, 91 lines of 19,880, the
  same number of bytes. 85 values of `staff`: the 60 slurs, 11 ties and 14
  trills that named the staff two below their notes' (6 for a note of
  staff 4, 31; 5 for 3, 25; 4 for 2, 29) name their notes' staff. And six
  values of `endid`, which the count of the trio's entry could not see and
  the agent found: a tie that names its start's staff and ends on another
  passed that count. Six ties of staves 5 and 6 (m34, m35, m78, m79, m97,
  m98) ended on a note two staves above, the one the tie before them ends
  on. The file itself says where they belong: every note with `tie="i"`
  has a `<tie>` that starts at it, and exactly six notes with `tie="t"`
  had none ending at them — the first note of the next measure on each
  tie's own staff, the same pitch — while exactly six had two. Each of the
  six now ends on that note; all 52 ties join two notes of one staff, each
  note that says it ends a tie ends one. The agent stopped at these and
  asked, as its brief said to; the choice between this and deleting them
  was made here, not by the user: six lines to undo if they see it
  otherwise. LEFT AS WRITTEN: the 44 dynamics that name a staff. They have
  a time and no note, so the file does not say which staff is meant; 33
  name staves 4 to 6 and the evidence divides (28 fall where both that
  staff and the one two above start a note, two where only the upper does,
  none where only the named one does, three where neither; against it, the
  dynamics without a staff come in groups that would be complete if "5"
  means 5). CHECKED: line by line against the release's file, every
  changed line differs in that one value and no other line differs; in
  rows of ten all 119 measures stand level (m109 was 0.01 units off);
  saved by the core it reads as its source; 119 tiles and 119 clef cells
  drawn; the first note of every staff of every measure, 1,003, sits on
  its page where its tile has it; the 971 gestural accidentals of
  `accidentals.test.ts` and the twelve units of the row test's nine staves
  hold. The collection's own file is as it was: `fixtures/README.md` says
  what differs, and `spikes/fetch-fixtures.sh` that a fresh fetch gives
  the unrepaired file (its header also said the files are ignored by git,
  which they have not been since phase 12). The Hymn keeps its 18 ties
  whose two notes are on two staves: the row test rests on them. GATES for
  the three entries: core tests 733 (719: twelve and two), editor 490
  (484: five and one), API 21, the plugins' 13 suites, the typecheck, the
  build, and 16 of the 17 `spikes/verify-*.mjs`, all but `verify-android`.
  Not run: the docs build (no page or picture of the guide is drawn from
  these files or holds a staffDef between measures), the desktop shell,
  the tablets.
- **The transcribers' file has the third round and 1.4.0 (2026-12-06).**
  1.4.0's section left it owed: the file was not in its folder on the
  day of the release. The user put its earlier version back ("fixes
  live in the transcriptions I put the old version back"), and it now
  has what that section listed — the round's five points as its items
  85–89 and its item 57's "without a notice" — and the clef after the
  piece's last note as item 90. Where the round overturned a line of
  the file, the line is corrected in place and dated, as the file does:
  the slur's end note, the click that was read as an order, the rest at
  the edge of a hand beam, 𝄪 in the lane, and the question about tuplet
  ratios, which the round answered (3:2 and 6:4 only: nothing to
  build). The round's other findings are named there as read and not
  built; nothing is promised. HOW IT WAS CHECKED, and the file says it
  the same way: for four of the six items the command behind the key or
  the pick was run on this tree and what it wrote read in the saved
  file — the ossia's marks kind by kind, and the 93 files of the round
  saved (7 change, 11 marks, a second save the same, as the release
  measured); the cells a slur's end note offers, one and two barlines
  on; the hand beam over a triplet that opens or ends with a rest; the
  clef after the last note set, replaced, taken away, refused and
  undone, beside a second voice, on the lower staff of a brace, and
  where a voice ends on a rest. No key was pressed and nothing drawn
  for it; notices and the select's values are read from the code. The
  other two rest on the app's own gates: the click in a hollow notehead
  on `verify-phase5.mjs` (not run again), 𝄪 in the lane on
  `lanes.test.ts` (run). The two places the transcribers logged as "the
  later note first" (op. 68 Nos. 30 and 32, m20) were NOT run: a slur
  onto a dotted half and an arpeggio from a whole note, by their logs —
  open heads both, and the file asks for the ids if either still fails.
  Three things the file tells a driver that no bullet of 1.4.0 says.
  Two follow from the slur found from its end: there `k` offers the slur
  beside the stem, so it opens its box where it turned the stem at once
  (the rule of one thing or several, read in the key's handler); and a
  note that ends such a slur and begins another turns both with the one
  cell, where it turned the one (run). The third: at a staff's last note
  the clef select holds every clef more than once (the group's values
  are `last:` and the clef's key). Nothing of the file is in the repo,
  and no code changed.

## 1.4.0 — 2026-12-05 (Phase 12 — Hardening, Phase 14 — The Album)

Two phases released together, nothing having been tagged between them.
**Hardening** (Phase 12, decided 2026-11-20) has no feature: it is what a
review of 1.3.0 found where no gate looked, slice by slice, each with the
test that would have caught it — redo as the same edit, revert to the
byte, saving that does not lose work, what the editor renders and what
the shell accepts, a loader that keeps what it reads, and the path up
from 1.3.0. **The Album** (Phase 14) began with the user's campaign of
2026-11-26: all 43 pieces of Schumann's *Album für die Jugend* typed into
battuta through its own UI, and a log of everything that could not be
entered. Two more rounds typed them again on each round's fixes
(2026-12-02, with Concone's fifty lessons op. 9 beside them, and
2026-12-05). battuta now writes a book of piano pieces much as it is
printed — pickups and short measures, barlines, a clef inside a measure,
beams by the meter, by hand and over a barline, notes across the staves,
hidden rests, every dynamic and hairpins under and inside notes, marks
on either side of the staff, words and tempo changes, the ossia, the
score's texts — and saves the pitch that was entered, which the first
report found it did not always do. At the third round every note of the
93 pieces is in; bars with something battuta cannot write stand at 7.6 %
(Concone) and 4.8 % (op. 68), each logged. The plans are in
[PLANNING.md](PLANNING.md) (Phases 12 and 14); Phase 13 is proposed and
not begun.

The application, the shell, core and the docs carry 1.4.0. `@battuta/api`
is 1.3.13 — one approved addition since 1.3.12, the words
(`core.setWords`, `wordsAt`). The plugins keep their own numbers: Words
is new at 1.0.0; the folder view and the on-screen keyboard, the two that
changed, are 1.2.1; Stylus 1.4.0, Screencast keys 1.3.0, Add measure
1.0.0 and the rest 1.2.0.

**The second transcription round (2026-12-02).** Schumann's op. 68 typed
again with the fixes below, and a second album, Concone's op. 9 (50
lessons, a voice over a piano): every note of both is in. The two reports
found six defects, one file form other programs cannot draw, and — the
bulk by count — marks on the wrong side of the staff. The user's four
decisions of that day are quoted where they apply.

- **A tempo that changes inside the piece** (the user, 2026-12-02: "for
  the tempo I think we can add a small + in the side of tempo that will
  add a tempo where the caret is"; 18 pieces of two albums had one, and
  a score had one tempo). The + beside the tempo button opens the same
  box (`60`, `2=66`, `4.=80`) and writes, at the caret's event, a
  `<tempo>` with the speed — `@midi.bpm` in quarters and, where the unit
  is not the quarter, `@mm`, `@mm.unit`, `@mm.dots`, as the score's own
  tempo holds them — and the mark as it is drawn (`SetTempoAtCommand`,
  in the part of core that loads after startup). The button shows the
  change the caret's note carries; an empty box takes it away.
  THE MARK IS ALWAYS PRINTED. I first meant the opposite for a note
  that has tempo words — the words given the speed and nothing more
  printed — and the campaign's own case ended that: No. 40's Fuge has
  "Lebhaft, doch nicht zu schnell." AND its printed M.M. on one note.
  So the mark follows the words on the SAME element, on one line; the
  words lane reads and writes the words alone (what stands before the
  mark's `<rend type="metronome">`), clearing the words leaves the
  mark, and taking the mark away leaves the words. A new mark stands
  above the system's top staff whichever staff the caret is on.
  Refused at the piece's first note: there the tempo is the score's
  own, which the page view prints already.
  WHAT PLAYS, measured with exactly what the editor's player is given:
  the new tempo from the START OF THE MEASURE the mark is written in —
  Verovio's reading, a mark on the second half note included — and
  through a repeat's second pass too. NOT COVERED then: a change the
  print gives no number for ("Più lento", a ritardando) was still words
  only — most of the 18 are of that kind (a speed played and not
  printed since: the third group below) — and a gradual change has no
  form here at all.
  The property pool caught one defect before it left: the mark's own
  element took a new id on every redo (minted now, as every command's
  ids are).
- **An ossia swap says what it could not keep.** The text set aside
  loses its ties across the barlines and the spans that reach into
  another measure, and did so without a word (Concone's Leçon 29). The
  notice counts both now (`SwapOssiaCommand.lost`).
- **A clef inside a measure reaches every voice of its staff.** Written
  in one voice, it was read by that voice alone until the barline:
  Verovio reads a `<clef>` for its own layer only (rendered, 6.2 — a C3
  under a bass clef drawn where the treble clef has it), so a second
  voice stood at the wrong height in battuta's own tiles as in any
  other program. The form Verovio reads is the clef in every voice, the
  copies hidden (`visible="false"`: nothing drawn, no room taken;
  rendered with the other voice's next note at the clef's moment, later
  than it, and held through it). So (`clefs.ts`): the DOCUMENT holds the
  clef once, and every reading of it is by the staff's time
  (`clefInForce`, the resolver's `clefAtEnd`, `InlineClefCommand`'s "the
  clef already in force"); what is DRAWN — a tile, the page view — and
  what is SAVED carries a hidden copy in each other voice, marked
  `copyof="#<the clef's id>"`; a file opened drops them again. Nothing
  goes stale when a voice is edited later, files saved before are drawn
  right without being touched, and a file saved twice is the same file.
  A voice that has a clef of its own at that moment (another program's
  file) gets no copy and loses none.
- **Beams follow the meter** (`beamGroup`). They were cut at HALF the
  measure whatever the meter: 9/8 came out 5+4, 12/8 6+6, 3/4 3+3 (which
  reads as 6/8), 3/8 2+1. Now the dotted beat in compound time (6/8,
  9/8, 12/8, 6/4), the beat in 3/4, 3/2 and 5/4, the whole measure in
  3/8, and half the measure in 2/4, 4/4, 2/2, 5/8 and 7/8 as before.
  THE 3/4 DEFAULT IS MINE (2+2+2; a print with six eighths under one
  beam needs a join — built since, in the group below), and this
  changes what alt+b gives on every score in those meters.
- **A barline never goes inside a beam or a tuplet.** Verovio ignores a
  `<barLine>` in either, and one written before a tuplet's first note
  was saved inside the tuplet and drawn nowhere. An event that opens a
  beam or a tuplet has its barline in front of the whole; in the middle
  of a beam the beam is cut there; in the middle of a tuplet the key
  refuses, before anything changes. One left inside by an older battuta
  is found by the key (`barlineBefore`, which `CycleBarlinesCommand`
  uses too — or its next press would have written a second one) and
  taken out in front.
- **alt+c past a clef.** A clef that ends a voice — the next measure's
  — ended the run of rests the key counts, and it refused the measure.
  A clef is not an event now: the rests are counted and taken around
  it, and rests put back go before it.
- **`i` in the dynamics grid.** The pickers come first among the
  caret's key rules: the `i` of "rinf" switched note input on.
- **The app takes back its own accidentals** (the user: "we should try
  to keep it if is forced and is a valid notation"). Twelve pieces of
  two albums had a ♮ "on a note nobody edited". Reproduced: it is a sign
  the app wrote when it was needed, which a later edit made unnecessary
  and nothing removed (E♭ E♮ E♭ played in, the first respelled D♯;
  chords moved to the other staff one at a time). The reports' own
  account — "the sign lands on an EARLIER note" — was not reproduced,
  and I could not replay the transcribers' driver: the mechanism is
  mine, the fix is checked against it and against the gate below.
  The rule (`AutoAccidentals`, a session's memory): a written
  accidental is the app's own when the accidentals pass wrote it to
  keep a pitch, or a played key was spelled with it; ONLY those are
  taken back, in the same undo step, when the page reads the same pitch
  without them. A sign a person pressed and every sign a file came with
  is never touched — a sign being unnecessary does not say who wanted
  it. TRIED AND DROPPED: taking back any sign that was needed before an
  edit and not after it. An edit and its inverse then ate a file's
  courtesy ♮ that had been needed for a moment in between. OUTSIDE THE
  RULE, on purpose: a ♮ a person pressed because it was needed, and no
  longer is; and everything after a reload, when the memory is empty.
  Gate: an accidental put on a note and taken off again leaves every
  written accidental as it was — in the repository's chorale, and, run
  once here, in all 93 files of the two albums (2,104 notes, a flat and
  a sharp each; the app wrote a sign elsewhere 1,060 times and took
  every one back).
  IT CHANGES ONE DOCUMENTED BEHAVIOUR: a key signature changed and
  changed back. The ♮ the new key printed to keep a note is the app's
  own, so the change back removes it; the guide said "changing the key
  back does not take those accidentals away again". The guide moved
  (the app's side is the better one: an edit and its inverse give the
  score back). After a reload the sign is the file's and stays.
- **A hairpin takes the selection's own ends, a rest included** (the
  user: "yes many writer do that not sure why but let's follow"; 29
  hairpins of op. 68 start or end under a rest). A slur and a pedal
  keep to notes, as bug 14's fix made every span do; a dragged box is
  still trimmed to its notes. A hairpin that already stands on the
  selection's NOTES is still the one the key reaches (turned, or taken
  away) when the selection runs on over a rest — it is not doubled by a
  second one to the rest. NOT what Concone needs 44 times: a hairpin
  that starts, turns or ends INSIDE a held note was still only the
  swell (its middle since: the group below).
- **The ossia is saved in the measure-level form** (the user: "ok for
  me"): `<ossia><oStaff/><staff/></ossia>` in the measure. Other
  programs drew every ossia bar of a saved file empty, main melody
  included — the in-staff form, of which Verovio draws nothing. Rendered
  first: the new form is drawn WHOLE by Verovio 6.2, the alternative as
  a small staff above the main one (the report expected the ossia left
  out), with marks on its notes, on two staves of one measure, and a
  slur out of the bar. Both forms are read; A FILE IN THE OLD FORM IS
  REWRITTEN IN THE NEW ONE THE FIRST TIME IT IS SAVED. The editor still
  hands Verovio neither. Not done then, and now possible: the ossia in
  page view (done since: the group below).
- **`k` asks which mark turns** (the user: "I think we can add a grid if
  they are multiple marks"). The key always took the fingering first,
  so 142 dynamics, hairpins and words of op. 68 could not go above a
  fingered note; and a slur, a stem or a tuplet's number could not be
  turned at all (Concone: 38, 24 and 9 lessons). One thing with a side
  turns at once; several open a grid — fingering, fermata, dynamic,
  hairpin, words, tempo word, slur, tuplet number, stem — answered by
  ←/→ and Enter, the cell's number, a tap, or `k` again for the first.
  A slur, a tuplet's number and a stem go above → below → the
  engraver's choice; a selected run's stems turn together. MINE TO
  VETO: a stem counts, so a fingered note now takes `k` `k` where `k`
  did it, and a bare note's `k` turns its stem where it refused. NOT IN
  IT then: a tie and an articulation (24 lessons) — both are attributes
  of their note in these files, and an attribute has no side (in it
  since, as elements: the group below).
  `FlipPlaceCommand` moved to `flip.ts`, in the part of core that loads
  after startup.
- NOT BUILT WHEN THIS GROUP CLOSED (all of it but a heading over the
  music is built since: the tempo change above, the rest in the two
  groups below), from the same reports: joining
  and breaking a beam; a hairpin inside a held note or across voices;
  rests and single chord notes on the other staff; a tempo change and
  text over the piece (both the user's to decide then, and decided the
  same day); `rf`, the double flat, the triple dot, the one-slash
  tremolo, a hidden tuplet number; the printed rest alt+c cannot tell
  from padding; bar numbers after a bar split at a repeat. NOT CHECKED:
  the placement counts, a line from note to note across a barline in
  edit view, and nothing of this round on the tablets. NOT A SELECTION BUG, as far as the code says: the two "click
  the later note first" cases. A click and a shift-click on notes of
  two voices give the pair in the order clicked, either way; both logged
  refusals read as the second click landing on another voice's event
  drawn at the same place — not reproduced on a page, and not changed.
- ON THE CAMPAIGN'S OWN FILES, saved again by this build and drawn by
  plain Verovio: Leçon 4, the main melody of its four ossia bars 13 of
  13 notes where the delivered file drew 0, and the ossia's own 13 of
  13; Leçon 16, 10 of 10 and 7 of 7; Leçon 33 m35, the two notes of the
  second voice after the clef drawn 1080 units from where the delivered
  file has them — what a pitch moves between a G2 and an F4 clef — with
  the same five clefs drawn in the lesson.
- COST, measured on two of those files against the committed code: one
  edit 2.28 ms where it was 2.15 (Concone's Leçon 50) and 2.13 where it
  was 1.92 (op. 68 No. 40); resolving the contexts and building every
  tile unchanged within the noise. (A staff with no `<clef>` is not
  walked for one; the take-back looks only at the measures the edit
  redrew.)
- Startup bundle 494.6 kB of 500 (was 485.6): 5.4 kB of room (499.2
  after the group below). No change to `@battuta/api`; no new key.
  Gates: `clef-voices.test.ts` (8) and two rendered checks in
  `verify-core-tiles.mjs` (seen to fail on the committed code),
  `beam.test.ts` (+4), `signs.test.ts` (+5, the barline),
  `short-measure.test.ts` (+1), `stale-accidentals.test.ts` (8; 5 fail
  with the take-back off), `placement.test.ts` (+6), `ossia.test.ts`,
  the editor's `round2.test.ts` (6), `verify-phase5.mjs` 7h18 on a page.
  The property sweep gives each command kind its own random draws now:
  they shared one stream, and a kind that came to apply sooner starved
  a rare one of its case.

**The gaps of the second round (2026-12-02, the same day).** What the
two reports listed as "cannot be written". I proposed thirteen of them
as a table, one rule each, and named six kinds I had no rule for; the
user: "Ok for the proposal, let's also add the no rule proposed to the
fixes to see if we can find a workaround with the transcribers". All
thirteen are built. The six went to the transcribers as workarounds to
try, in the campaign's own notes. Where I built less, or other, than the
table's line said, the bullet says so: those are MINE TO VETO.

- **A tie and an articulation take a side** (24 lessons; `k`'s grid,
  which now reads fingering, fermata, dynamic, hairpin, words, tempo
  word, articulation, slur, tie, tuplet number, stem). An attribute has
  no side, so a side is written as the ELEMENT MEI has for it, and only
  while there is one: `<tie startid endid curvedir>` in the measure of
  the tie's first note — the two notes lose that half of `@tie` — and
  `<artic artic place>` as the note's or chord's child, which loses
  `@artic`. Back at the engraver's choice it is the attribute again and
  the file is as it was. A note's articulations turn together, a
  chord's ties together, a note between two ties turns both. Playback
  and the pass over the accidentals read both forms; the tie key on a
  tie with a side takes the tie away, the articulation keys add to and
  take from the `<artic>`. Rendered in tiles: the sided tie drawn in
  both tiles it crosses. LIMIT: a note split or merged leaves a sided
  tie with the first part. MINE TO VETO: the cells' order — the
  articulation before the slur, the tie after it — moves the numbers of
  the later cells on a note that has one.
- **The composer and a footnote** (25 pieces). The title box has four
  fields; `SetScoreTextCommand` writes `<composer>` after the titles in
  the title statement and `<pgFoot func="first">` with one `<rend>`
  first in the score's definition, in one undo step with the title.
  Page view prints the composer at the right of the header and the
  footnote at the foot of the first page; a tile is given neither.
  Refused, title and all, for a file that brings a page footer of its
  own. THE TABLE'S LINE WAS "text over the piece": these two are what I
  had a file form and a printed place for. Not built: a heading between
  pieces, a dedication (built since: the third group), a text over a
  measure.
- **Beams by hand** (22 lessons; `handbeam.ts`). alt+b on a selection
  in ONE voice of ONE measure puts its notes under one beam
  (`JoinBeamCommand`): the beams they were under are lifted, and what
  is left of those on either side stays beamed when two notes are left.
  alt+shift+B ends the beam before the caret's note
  (`BreakBeamCommand`). Both write plain `<beam>`s, as the auto-beam
  does — nothing in the file says a beam was made by hand, so it is
  lost where any beam is: a rhythm edit in the measure, the auto-beam,
  the cross-staff gesture. Refused: a rest or a note longer than an
  eighth among them, a beam that would begin or end inside a tuplet it
  does not hold whole, a break before a beam's first note or inside a
  tuplet. Not built: a beam over a rest (built since: the third group),
  a beam over a barline (built since: the fourth group, and with it this
  group's rule for a selection over two measures is REVERSED).
  MINE TO VETO, two things. THE BREAK KEY: the table said a key each
  and named none; shift+B is taken (a B added to a chord in note
  input), so it is alt+shift+B — which until now did what alt+b does,
  and `keymap.test.ts` holds the two apart on every keyboard layout. On
  the on-screen panel it is "break beam", under the shift latch on
  "beam". AND alt+b ON SUCH A SELECTION NO LONGER BEAMS THE MEASURE BY
  THE METER: it joins, or refuses and says that with nothing selected
  it beams by the meter.
- **Rests go across the staves with their run** (19 pieces). The
  cross-staff gesture takes the rests between the run's first and last
  note; a rest has `@staff` as a note does, and a mark on it names the
  staff it is drawn on.
- **Loudness and words on a cross-staff note stay with the hand** (five
  lessons). THE TABLE'S LINE WAS WIDER — "a mark on a cross-staff note
  belongs to the staff the note is written in" — AND I BUILT IT FOR
  SOME KINDS ONLY: a dynamic, a hairpin, a swell, a direction, a tempo
  word and a chord symbol name the staff the note is WRITTEN in; a
  fingering, a fermata, an ornament, a slur and a tie still name the
  staff it is DRAWN on (a fingering under the other staff's notehead
  would be the defect in reverse), and the pedal is where it was. Marks
  written before the rule are put right the next time the note's run
  goes through alt+b, not on opening. This changed a rule the guide
  stated; the guide followed.
- **One note of a chord on the other staff** (nine lessons, and op. 68
  No. 23; `ChordNoteStaffCommand`). In shift+J's box — renamed "one
  note of the chord" — `s`, or the box's **other staff** button, gives
  the chosen note `@staff`; the chord keeps its one stem, and the
  note's accidental is read on the staff it is drawn on. Only in a
  braced pair of two staves; refused for the chord's last note at home
  (the whole chord across is alt+b's). The panel's caption for the box
  is "chord note" (was "note 8va").
- **A hairpin between two voices or two staves** (refused ten times:
  "endpoints must share a staff and layer"). From the one that sounds
  first to the other, on the first one's staff; two events that start
  together are refused. The guide already said two staves worked: the
  app moved.
- **A hairpin that starts or ends at the middle of a note** (Concone, 44
  places; `HairpinMidCommand`). Two cells in the dynamics grid, `½→`
  and `→½`, on the caret's note: the hairpin that starts on it starts
  at its middle, or the one that ends on it — or stands under it alone
  — ends there; the same cell puts the end back on the note. In the
  file the end inside the note is BY TIME, at the beat of the middle,
  and the other end keeps its note: `tstamp` + `endid`, or `startid` +
  `tstamp2="<N>m+<beat>"`. Probed in tiles before anything was built
  on it: Verovio draws both forms; a tile that holds one end clamps the
  span at its edge and the end's tile gets a stub, as for a span by id.
  The hairpin key on the two notes still reaches such a hairpin, and
  `k` turns it.
  MINE TO VETO: the two cells are tapped or reached by the arrows —
  they have no letters; the end stays AT THE BEAT where the middle was
  and does not follow a later change of the note's length; one end is
  always on a note (both inside notes: refused); the middle and no
  other place. (Both changed in the third group: the cell steps on to
  the beats, and both ends go inside notes.)
  A RULE THAT CAME WITH IT, for every span that ends by time in a later
  measure, which nothing wrote before: its end measure is kept when
  measures are inserted or deleted before it (`stranded.ts` rewrites
  the count, or takes the mark with its end measure); a copy or a
  duplicate that leaves the end measure behind leaves the span behind;
  alt+c moves its beat with the measure's.
- **alt+c keeps a rest the print has** (fourteen pieces; nothing in the
  file tells a printed rest from padding). The caret says it: on a rest
  before its voice's notes the cut stops in front of that rest, on one
  after them it starts behind it; on a note the key does what it did.
  `ShortMeasureCommand` moved to `pickup.ts`, in the part of core that
  loads after startup — it is pressed once in a piece, and the startup
  bundle had 2 kB left.
- **A tuplet's number hidden** (eleven lessons): `u` on any note of it
  (`TupletNumberCommand`; `num.visible="false"`). MINE: the bracket goes
  with the number (`bracket.visible`) — a bracket with no number says
  nothing — and several notes are one switch for all their tuplets.
- **`rf`, a third dot, the double flat.** `rf` joins the dynamics grid,
  which is three rows now (loudnesses, attacks, hairpins), the arrows
  moving along and between them. The dot key goes one → two → three →
  none; the guide said two, and moved. shift+V writes `accid="ff"`, on
  the flat's own key as shift+S is on the sharp's; "𝄫" under the
  panel's shift latch.
- **Two short measures in a row that fill one measure are one bar.** The
  close of a repeat and the upbeat after it share a number
  (`measureNumbers`), so the numbers after them are the print's. On the
  campaign's files, counted: 17 of the 18 pieces of op. 68 the report
  lists, and Concone's Leçons 31, 36 and 49. NOT No. 40: its second
  ending's close (7/16 of a 2/4 bar) and the Fuge's upbeat (1/8 of a
  6/8 bar) fill a measure of neither meter. Two shorts that are each an
  ending of their own are alternatives, not one bar; four halves in a
  row are two bars. MINE TO VETO: two measures of a file then carry the
  same `@n`; and a file is not renumbered when it is opened — only by
  the next alt+c, paste, inserted, deleted or duplicated measure, volta
  or meter change (paste, insert, delete and duplicate renumbered
  before, one number a measure; alt+c beyond the first measure, a
  volta and a meter change did not touch the numbers). A file whose numbers are not plain, or that has none, is
  given none.
- **Page view draws the ossia** — Verovio's own drawing of the
  measure-level form, a small staff above the measure. Playback, the
  tiles and the exports are given the measure's text only, as before.
  The guide said the page view had no ossia; it moved.
- **A defect found on the way, not from the reports.** A longer run of
  the property pool (3,000 sequences; CI runs 100) broke "every command
  sequence preserves the duration invariant": a small note written
  AFTER its main note (shift+M) across a tuplet's edge left the measure
  1/48 too long — in the tree since that key was built, and not of this
  round. Refused now: both notes in one tuplet, or both outside.
- NOT BUILT (the third group takes this list up row by row), and still
  the campaign's to log: a hairpin with both ends
  inside notes, or an end elsewhere than the middle; a beam over a rest
  or a barline; No. 40's numbers; headings and dedications; a tempo
  change the print gives no number for; the one-slash tremolo; tuplets
  other than 3:2 and 6:4; a clef before the first note, or for one
  volta; a fingering stack split above and below, fingers beside a
  chord. NOT ON THE TABLETS: nothing of this round — and a hairpin
  between two voices or two staves needs a two-note pick that touch
  does not have, as the four gestures of slice 15 do. NOT REPLAYED: the
  transcribers' driver — every row is checked against its own tests and
  pages, not against a piece typed again.
- Left from the group above, and corrected: the auto-beam's notice and
  the tutorial's sentence still said beams go by half a measure.
- For the transcribers, measured on their 93 files: a measure added at
  the end and deleted again counts a file's numbers anew — 20 files
  change — and changes nothing else. alt+c twice does not serve: it
  gives the measure's rests new ids, and is refused in four files where
  a mark stands on a rest.
- Startup bundle 499.2 kB of 500 (494.6 after the group above): 0.8 kB
  of room. The hairpin's middle cost 2.9 kB of it where I had estimated
  1.3 — what the tiles, the stranded pass and the copy need to count a
  span's measures has to be there at startup. The part that loads later
  is 75.4 kB. THE NEXT CHANGE TO STARTUP CODE DOES NOT FIT without
  taking something out; the ceiling is the user's. (487.8 kB since,
  the ceiling untouched: the third group.)
  No change to `@battuta/api`. New keys: alt+shift+B, shift+V; `s` in
  shift+J's box.
  Gates: core 663 tests, the editor 340, the thirteen plugin suites;
  the property pool has a case for each new command (83 kinds, 73
  before; 4,000 sequences run once here); `beam.test.ts` (+8),
  `cross-staff.test.ts` (+10), `placement.test.ts` (+6),
  `short-measure.test.ts` (+17), `signs.test.ts` (+9),
  `tempo-mark.test.ts` (+6, the composer and the footnote),
  `alone.test.ts` (+11), the editor's `album.test.ts` (+6),
  `round2.test.ts` (+3) and `rare-absent.test.ts` (each new command
  refuses, and changes nothing, while its chunk is not there). On a
  page: `verify-phase5.mjs` 7z2 (20 checks: each row, and which
  selections the beam key still beams by the meter),
  `verify-core-tiles.mjs` (+7 rendered), `verify-rare.mjs`,
  `verify-onscreen-keyboard.mjs` (the two captions under the shift
  latch); the sixteen page scripts pass. The 93 files of the two albums
  open and save the same twice, and the accidentals gate of the group
  above still counts 0 problems on them.

**What the gaps left, and the startup bundle (2026-12-02, the same
day).** The group above ended on a list of what was still not built and
a startup bundle 0.8 kB under its ceiling. I laid the list out as
thirteen rows — build, wait, or tell the transcribers it cannot be done
— and the user: "Ok let's try to fix this, every row looks reasonable,
and yes let's see if we can move some parts to late loading and increase
the start budget if needed". Seven rows are built. One I did NOT build
and bring back as a question (a beam over a barline, below — answered
and built since: the fourth group). Two wait,
three are said to be impossible, as the table had them. The ceiling was
not needed and is where it was. Every choice the table's line did not
make is MINE TO VETO and marked so.

- **The startup bundle: 487.8 kB of 500.** Moved to the part of core
  that loads after startup, as they were, nothing in them changed:
  tuplets (shift+T; `tuplet.ts`) and, in `seldom.ts`, the measure repeat,
  the beat repeat, the breath mark, an ending's bracket, and a staff
  added or removed — each pressed a few times in a piece at most. That
  took startup from 499.2 to 484.6 kB; the seven rows below, and the
  finder's fix further down, put 3.2 back. The late part is 91.2 kB (75.4). A key or a select that needs
  it before it has arrived is refused with the notice every such
  command has, and changes nothing: `rare-absent.test.ts` holds each
  moved method (its list is checked against the session's own source),
  and `verify-rare.mjs` holds one of them on a page BY TAP, as a tablet
  reaches it — the staves select's "add staff below" — and with it the
  title box's dedication, a new way into a command that was late
  already.
- **A hairpin's end inside a note: the middle, then the beats — and
  both ends** (the rows "both ends inside notes" and "an end elsewhere
  than the middle"; `HairpinMidCommand`, `insideBeats`,
  `hairpinInsideAt`). The grid's two cells `½→` and `→½` now STEP: the
  first pick is the note's middle, each next one a beat of the measure
  that falls strictly inside the note, in the order they sound, and
  after the last the end is back on the note. A dotted half in 3/4:
  2½ → 2 → 3 → the note; a whole note in 4/4: 3 → 2 → 4 → the note; a
  half note on a beat has its middle and nothing more, a dotted quarter
  on beat 1 its middle (1¾) and beat 2. The notice names the beat and
  says where the next pick goes.
  BOTH ENDS: `½→` on the note the hairpin starts on and `→½` on the one
  it ends on, in either order — and both cells on a hairpin under one
  note, which then lies inside it. IN THE FILE such a hairpin is by time
  at both ends and names no note in `startid` or `endid`, so its two
  notes are named in `@plist`:
  `<hairpin form tstamp tstamp2 plist="#a #b" staff>` (one id when it
  lies inside one note). MEI 5 allows `@plist` on a hairpin (read in the
  schema's own pages); Verovio 6.2 draws the hairpin the same with it,
  without it, and with an id in it that no longer exists (rendered, in
  tiles and across a barline: `verify-core-tiles.mjs`). The `@plist` is
  how the editor finds it again — by its notes, as every other mark —
  and what tells it from the second half of a swell, which has none.
  What follows from that form: a note under such a hairpin that is
  deleted hands that end to the rest left in its place, and a note
  retyped or made a chord's keeps it (`stranded.ts`); a copy takes the
  hairpin only with both its notes (`clipboard.ts`); the hairpin key on
  its two notes still reaches it, and `k` turns it.
  MINE TO VETO, five things. THE FILE FORM: `@plist` is my reading of
  what MEI offers for "these are the notes this belongs to"; another
  program draws the hairpin and ignores the list. THE PLACES: the middle
  and the beats the meter counts (its unit: quarters in 3/4, eighths in
  6/8) — not a place between them. THE SAME CELL STEPS, where in the
  group above it put the end back: back on the note is now two to four
  picks, and the guide moved with it. AN END BY TIME BELONGS TO THE
  EVENT THAT SOUNDS AT ITS BEAT in the hairpin's staff — that is how a
  hairpin written before today, with one end by time, is found. A SWELL
  is refused both cells ("a swell turns at the middle of its note
  already").
- **A rest between the notes goes under a hand beam** (the row "a beam
  over a rest"; `JoinBeamCommand`). alt+b on a selection that has
  eighth or shorter rests between its notes puts them under the one
  beam with the notes (Verovio draws the beam over the rest: rendered).
  A beam begins and ends on a note: rests at the selection's edges are
  left outside. A rest longer than an eighth among them is refused, as a
  longer note is. MINE: "between" — a beam that starts or ends on a
  rest is not written.
- **A dedication** (op. 68 No. 41, "(Gruß an Niels W. Gade.)" under
  the title). A fifth box in the title box; `SetScoreTextCommand` writes
  `<title type="dedication">` after the title statement's other titles,
  in one undo step with them. Rendered before anything was built on it
  (Verovio 6.2, page view): printed under the title and the subtitle,
  at the subtitle's size; MEI's own `<dedication>`, in the work's
  `<creation>`, is not printed at all, which is why it is not that.
  `title/@type` is an open list in MEI 5 ("suggested values"), so the
  file is valid. MINE TO VETO: the form; and a piece with NO title
  prints its dedication at the title's size — Verovio's doing, said in
  the guide.
- **A tempo change that is played and not printed** (the row "a tempo
  change with no printed number"; most of the 18 pieces with a tempo
  change are of this kind). The + box takes the speed in parentheses —
  `(72)`, `(2=66)` — and writes the same `<tempo>` with its speed
  (`@midi.bpm`, and `@mm` with its unit where that is not the quarter)
  and NO mark in its text: the note's tempo words, if any, are printed
  as the print has them, and the speed plays from that measure. With
  the caret on the note the + button reads "(♩=72) here"; the number
  without parentheses prints it after all.
  MINE TO VETO, three things. ONLY THE + BOX: the piece's own tempo, in
  the tempo button, is always printed, and its box refuses `(72)` and
  says where it belongs. NOTHING ON THE PAGE SHOWS SUCH A SPEED — only
  the button, with the caret on its note. AND A RULE OF THE FIRST GROUP
  NARROWED: emptying a note's tempo words takes a speed that is not
  printed away with them (a printed mark still stays, as that group
  says) — I first kept it, which left a speed in the file that nothing
  showed and broke the words lane's own test ("empty text takes them
  off"); the code moved back to the rule, not the test to the code.
- **A tremolo's slashes** (the row "the one-slash tremolo"). shift+W —
  the key of an ornament's accidental — on a note that has a tremolo
  steps its slashes: one more each press, and after three, one
  (`OrnamentAccidCycleCommand`). In the file a tremolo is the note in a
  `<bTrem unitdur>`, and Verovio draws the beams the unit has MORE than
  the note (rendered: on a whole, a half and a quarter 8 → one slash,
  16 → two, 32 → three; on an eighth 16 → one, 32 → two, 64 → three),
  so the unit is counted from the note's own value. A NEW tremolo is
  `unitdur="16"` as it always was: two slashes on a half or a quarter,
  one on an eighth. MINE TO VETO: the key — it is the nearest thing a tremolo had
  to "its variant", and a tablet's panel has it under the shift latch,
  where its caption is now "♯♭ orn/trem".
- **A clef before the piece's first note** (five pieces of op. 68 begin
  a staff in one clef and change before its first note).
  `InlineClefCommand` refused a measure's first event — there the clef
  is the measure's — and still does, EXCEPT IN THE PIECE'S FIRST
  MEASURE: there the measure's clef is the staff's own, which the print
  shows first, and a `<clef>` before the first event is a change from
  it. Verovio draws both (rendered, in a tile). The clef select has a
  second group for it, "before the 1st note", shown only with the caret
  on a staff's first event of measure 1; the staff's own clef chosen in
  that group takes the change away. MINE: the second group, and that
  the select's first group still sets the staff's own clef there.
- **One finger of a stack turns by itself** (the row "a fingering stack
  split above and below"). `k`'s grid keeps the cell that turns a
  note's fingerings together and, where the note has two or more, adds
  a cell for each finger — "finger 1", "finger 3" — which writes that
  `<fing>`'s own `@place`. Turning the whole stack afterwards puts a
  split stack together again on one side. MINE TO VETO: the cells stand
  right after the stack's own, so on such a note the numbers of the
  later cells move.
- **NOT BUILT, AND THE USER'S TO DECIDE: a beam over a barline**
  (decided since — the first gesture — and built: the fourth group). The
  table said "page view only", and that part holds — rendered: a
  `<beamSpan startid endid>` is drawn as one beam in the page view, and
  as FLAGS in a one-measure tile; and it is drawn DOUBLED where the
  measures' own `<beam>`s are still there, so those must be lifted
  when it is written, and the commands that lift a measure's beams
  (a rhythm edit, the auto-beam) must take a `<beamSpan>` that ends in
  it with them — startup code. What stopped me is the GESTURE, which
  the table did not name and which no key is free for without changing
  one that was settled today: alt+b on a one-voice selection across
  two adjacent measures (the consistent rule — and it reverses what
  the group above wrote, and its page check holds: such a selection
  beams both measures by the meter), or the break key on a measure's
  first note, turned round to mean "join to the measure before". Both
  are laid out for the user; nothing of it is in the tree but a comment
  in `handbeam.ts`.
- WAITING, as the table had them: tuplets other than 3:2 and 6:4; a
  clef for one ending only. SAID TO BE IMPOSSIBLE, to the transcribers,
  each with what to write instead: a centred heading inside a piece
  (bold words over the first note), a gradual tempo change (words, and
  the unprinted speeds above in steps if it must be heard), fingers
  beside a chord.
- **Three defects found on the way, by the property pool's new case**
  ("no hairpin is left where no key reaches it"), none from the
  reports. ONE OLDER THAN THIS ROUND: a hairpin whose `startid` names a
  note that has since become a chord's note was not found by the
  hairpin key, which wrote a SECOND hairpin over it. A mark that names
  a chord's note is the chord's now (`namesEvent`), for the hairpin key
  and for the cells above. ONE OF THIS ROUND'S OWN, found only by the
  4,000-sequence run on the finished tree (the 100 of every test run
  passed): two notes of two staves sound at one beat, and an end
  written by time says the beat and no more — so the `→½` cell of the
  LOWER staff's note found the upper staff's hairpin ending at that
  beat, over the note's own. The finder ranks what answers now: the
  hairpin that names the event, then one on the event's own staff, then
  one of another staff (`hairpinInsideAt`). AND ONE OLDER THAN THE
  ALBUM'S SECOND ROUND, found when that same seed was run on: editorial
  parentheses (`)`) on a chord that had been made from a note with a
  written accidental — undo both, and the note came back with an
  `<accid>` inside it that the file never had. The chord's first note
  shares its list of children with the note its undo puts back; the
  parentheses wrote into that list. They give the note a list of its
  own now (`ToggleEncloseCommand`).
- NOT ON THE TABLETS: nothing of this round or of this group — they are
  tested once, with the phase's fixes written. Every action of this
  group has something to tap: the grid's cells, the title box, the +
  box, the clef select's group, `k`'s cells, and "♯♭ orn/trem" and
  "beam" on the panel. NOT REPLAYED: the transcribers' driver.
- No change to `@battuta/api`. No new key; shift+W does one thing more.
  Gates: core 690 tests (663), the editor 347 (340), the thirteen plugin
  suites; `tsc` for both. The property pool has 84 kinds (83: the clef
  before the first note) and one property more — after any random
  sequence, every hairpin in the document is one a key still reaches —
  which found the three defects above and, before they left, three
  ways a hairpin by time was lost (its note made a chord's, or a grace
  note, or its start a chord's note). ON THE FINISHED TREE: the whole
  pool at 4,000 sequences twice, 8 of 8 each, and the seed that failed
  replayed through 6,000 — after one 4,000 run that failed, which is
  how the last two defects were found; the runs before it had passed. `alone.test.ts` (66: the
  steps, both ends, a note deleted, retyped and made a chord's under
  them, the hairpin duplicated and pasted and still reached by its own
  notes' key, two staves' hairpins ending at one beat), `tempo-mark.test.ts` (22: the dedication, the unprinted speed
  and its words), `beam.test.ts`, `inline-clef.test.ts`,
  `placement.test.ts` (the parentheses on a chord made from a note,
  undone), the editor's `round2.test.ts` (19: each row
  through the session, saved and read back) and `rare-absent.test.ts`
  (each moved method refuses while its chunk is not there). On a page:
  `verify-phase5.mjs` (each row as it is pressed, typed or tapped),
  `verify-core-tiles.mjs` (+6 rendered: two clefs before the first
  note, the beam over a rest, the split fingers, each count of slashes,
  the hairpin by time at both ends in the two tiles it crosses),
  `verify-rare.mjs` (+2, by tap), `verify-onscreen-keyboard.mjs` (+3:
  the caption, and at a tablet's upright width the clef's second group
  in ⋯ and the title box's five inputs on screen); the sixteen page
  scripts pass. One of them needed its CHECK corrected, not the app:
  `verify-folder-view.mjs` asked that no ✎ show "until the pointer is
  over a row" with the pointer left where the folder button had been —
  where a row is drawn — and failed in both runs here, then passed with
  one more line in front of the check: a race. It moves the pointer
  off the panel first now (three runs, three passes). The docs build and its link check
  pass. The 93 files of the two albums open and save the same twice,
  and the accidentals gate still counts 0 problems on them. Each recipe
  given to the transcribers for these rows was run in a session first.

**A beam over a barline (2026-12-03; the user's answer, 2026-12-02).**
The group above left three things with the user: which gesture makes a
beam over a barline, and — in the transcribers' file — whether they
should add unprinted speeds at "Più lento" and the like, and stepped
speeds through a ritardando. The user: "Ok for A, and yes to both for
the transcribers to keep logging I'm going to try new transcription
later so we can added as we found them". So the first gesture is built,
and nothing is built for the two tempo questions: the transcribers are
told to write the words, keep logging and add no speeds for now.

- **alt+b on a one-voice selection that reaches into the next measure:
  one beam over the barline.** THIS REVERSES what the second group
  settled and its page check held — such a selection beamed both
  measures by the meter — and what the transcribers were told (their
  item 75). A selection over three or more measures, or over several
  voices of a staff, is the auto-beam as before; a pair on two staves is
  still the cross-staff gesture. The run is everything from the first
  selected note to the last, over the barline: notes, chords, the rests
  between them (the rests at the two edges are left out, as in a
  measure — and a selection whose notes then all stand in one measure
  is a plain beam). Refused as in a measure: a note or a rest longer
  than an eighth anywhere in that stretch, a tuplet the beam would
  begin or end inside — over a barline a tuplet goes under it whole or
  not at all — and more than one barline. One command, one undo step
  (`JoinBeamCommand`, in the part of core that loads after startup; no
  new session method, key or button: the panel's "beam" does it on a
  selection).
- **The file.** No `<beam>` can hold notes of two measures: it is a
  `<beamSpan staff startid endid plist>` in the measure the beam starts
  in, and `plist` names every note and chord under it, in order.
  Rendered first, Verovio 6.2: one beam across the barline in the whole
  document, two halves when a system ends between the measures, fine
  with the second measure in an ending, a clef or a grace note after
  the barline, a whole triplet, sixteenths on one side; and EXACTLY the
  listed notes are beamed — one left out keeps its flag under the beam,
  and a chord is beamed only when the list names the chord, not a note
  inside it. Notes drawn on the other staff (the cross-staff gesture)
  are beamed between the staves under it, in the whole document and in
  a tile. Beside the notes' own `<beam>`s both are drawn, so those
  are lifted when it is written, and what is left of them on either
  side stays beamed when two notes are left.
- **It lasts as long as any hand beam** (startup code, `beam.ts`:
  `takeSpans`). Whatever lifts a measure's beams — a rhythm edit, alt+b
  with nothing selected, the cross-staff gesture — takes off a beam
  over a barline that has a note in that measure, in the same undo
  step; a file's own `<beamSpan>` with no list is taken by its two
  ends. It is of its NOTES (`stranded.ts`): it goes when one of them
  goes, when an edit puts a measure between its two (insert, or a copy
  of its first measure alone — it would be drawn across that measure),
  and when one of them is made a note no beam joins, a grace note or a
  longer one. A note of it made a chord's first hands its place in the
  list to the chord (`AddChordNoteCommand`). Copied or duplicated with
  both measures, the copy's names its own notes; with one, it stays
  behind.
- **Edit view draws each measure's part.** A tile is one measure, and a
  `<beamSpan>` that names a note outside it is not drawn at all
  (rendered: flags, and a warning). So each slice gets the span cut to
  the notes it has (`tile.ts`: `clipBeamSpan`) — the pair before the
  barline beamed, the pair after it beamed, one note alone on its side
  with its flag — and the measure after it gets the part the file
  writes in the measure before. The one beam across the barline is the
  page view's; the notice says so when the beam is made.
- **The break key, and a join over it.** alt+shift+b on a note under a
  beam over a barline ends it before that note: at the barline two
  plain beams are left, elsewhere the side that still has notes on both
  sides stays a `<beamSpan>`. Notes of it joined into another beam take
  it apart the same way — what it has left is beamed again, over the
  barline or as a `<beam>`, and no note is ever under two.
- MINE TO VETO — what "A" did not say and I chose: edit view shows the
  parts where the table had "page view only" and flags; what a lifted
  beam over a barline leaves in the measure that was NOT edited is
  beamed when two notes are left, so a rhythm edit in one measure can
  write a `<beam>` in its neighbour; the break key works on it; when
  the stranded pass takes it, its notes are left unbeamed (alt+b them
  again); `plist` and `staff` are written though Verovio draws the same
  from the two ends alone — the list is what lets the editor take it
  when ANY note under it goes; a hidden rest (alt+h's `<space>`)
  among newly selected notes is still refused, as in a measure. NOT
  BUILT: a beam over more than one barline; one that begins or ends
  inside a tuplet it does not hold whole.
- **Two defects of my own, found by the property pool's new case**
  (below) and gone before this was written: a note under the beam made
  a grace note (shift+M, the small note after a note) stayed named by
  it — the pass every edit runs in now takes a beam over a barline when
  one of its notes takes no beam any more; and, after 23,551 passing
  sequences, a break inside a triplet under it left the triplet's first
  note under the span AND under a new `<beam>` round the whole triplet,
  drawn twice — the break is refused inside a tuplet, as a plain beam's
  is, and a beam is put round what a lifted span leaves only when every
  note under it is its own.
- **The startup bundle: 491.6 kB of 500** (487.8), 8.4 kB of room; the
  ceiling is where it was. The lift rule, the tile's cut and the two
  rules of the stranded pass have to be there — they run with every
  rhythm edit and every tile; the commands are in the late chunk (93.9
  kB, 91.2).
- GUIDE AND APP: the app moved. `guide/rhythm.mdx` said a beam across a
  barline is not built and that a selection over several measures is
  the auto-beam; it has "A beam over a barline" now, and its sentence
  "a beam over a rest … not built", stale since the third group, is
  gone. THE TRANSCRIBERS' FILE: item 84 (how to type it, what to redo,
  the file form, what a driver must change), items 64 and 75 corrected,
  item 80 and the gradual tempo change carry the user's answer, "Still
  open" no longer lists it.
- NOT ON THE TABLETS: nothing of this round — they are tested once,
  with the phase's fixes written. Nothing new to tap: the panel's
  "beam" on a selection, "break beam" under its shift latch.
- No change to `@battuta/api`. No new key. Gates: core 702 tests (690),
  the editor 348 (347), the thirteen plugin suites; `tsc` for both; the
  docs build. The property pool has one property more — after every
  edit and every undo of a random sequence in a document of eighths,
  each beam over a barline names exactly the sounding notes between its
  ends, in one voice, on either side of one barline, and none of them
  is under a `<beam>` or under another — run with rhythm edits behind
  an unbeam of the measures they change (the session unbeams the
  target's measure: `album.test.ts` has that path); its join kind
  reaches over the barline one pick in three. ON THE FINISHED TREE: the
  whole pool at 4,000 sequences, 9 of 9, and the new property alone at
  60,000. `beam.test.ts` (32: the join, the rests, the refusals, the
  lift by either measure, the break, the overlap, the stranded pass,
  the copy, the chord, the tiles, the triplet), `album.test.ts` (the
  session: join, undo, break, a note typed in the second measure, an
  entry over its notes that the barline refuses — the unbeam rolls back
  to the byte — and one that fills the first measure, the auto-beam).
  The sixteen page scripts pass on the finished tree; the 93 files of
  the two albums open and save the same twice, and the accidentals gate
  counts 0 problems on them. Page
  checks: `verify-phase5.mjs` 7z2 — the old assertion replaced (three
  measures are the auto-beam; two with a longer note are refused), and
  the beam made by key in the app: in the file, each tile's part drawn,
  ONE beam in the page view, broken at the barline, lifted by an edit
  in the second measure (409 checks, 402); `verify-core-tiles.mjs` —
  drawn, on two staves (33, 28). The recipe given to the transcribers
  is the one those checks press.

**The third transcription round (2026-12-05).** Both albums typed again on
the build of the four groups above, 93 pieces, by the transcribers'
driver through the UI: every note of both is in, no accidental is
missing, extra or printed again after a tie, and nothing got worse. Bars
with something battuta cannot write: Concone 11.4 % → 7.6 %, op. 68 6.7 %
→ 4.8 %; logged gaps 699 → 246 and 281 → 90. The user, 2026-12-05: "I
think we are in good shape we only need to check for the blocking parts
and I think we can create a new release". The report was read for what
blocks one, by ONE RULE: the saved file says something other than what
was entered, something is lost, the app fails, or something that worked
stopped working. Its logs hold no page error and no entry marked
"refused or misbehaved". One finding is blocking by that rule; three
more are defects small enough to close with it; the rest are gaps, and
stay logged as the user said on 2026-12-02 ("keep logging").

- **BLOCKING, the file: an ossia's marks were written with the main
  staff's number.** A dynamic on an ossia note was drawn under the MAIN
  staff and a fermata on an ossia's rest beside the main rest's (Leçons
  20 m64 and 15 m70) — in the page view and in every other program's
  drawing of the saved file. An `<oStaff>` has no number of its own; the
  marks carried the main staff's, and a reader draws a mark by the staff
  its `@staff` names. Rendered first, Verovio 6.2, every kind battuta
  hangs on a note: with no `@staff`, a mark that names its note by
  `@startid` is drawn by the staff that note stands in — the small one —
  a dynamic, a fingering, a fermata, words, a tempo word, a hairpin, a
  slur, a tie, a trill, a breath mark, a pedal. So a save writes an
  ossia's marks WITHOUT `@staff` (`score.ts`: `fileMarks`), and a file
  read gives each its staff's number back beside the tree
  (`staffedMarks`), where the small drawing and the swap go by it:
  nothing else of the editor changes. Kept as they were: a mark placed
  by TIME — with no staff it is not drawn at all — so the second half of
  a swell keeps its number and the first half with it, the two together
  under the main staff (a limit, in the guide); and a mark that names
  another staff. A file battuta saved before is corrected by a save: of
  the 93 round-3 files, 7 change, in nothing but those attributes (11
  marks on the notes of 33 ossias), and a second save writes the same
  file. The 33 ossias hold 12 marks in all. The twelfth is a tie that
  arrives over the barline at an ossia's first note (Leçon 15), placed
  by time: it keeps its number and is drawn at the ossia's note
  (rendered). No swell stands on an ossia note in the 93 pieces, so the
  limit above is in none of them.
- **`k` on the END note of a slur that came over the barline offered no
  slur** (Leçon 47 m34: "offers: stem"). The guide and the second
  group's bullet say a slur turns from either end; the key looked for a
  slur in the measure of the note it was pressed on, and a slur is
  written in its FIRST note's measure. It is found from its end now, any
  number of measures on (`flip.ts`: `slursInto`), in the box and by the
  key alone. GUIDE AND APP: the app moved.
- **A click in the middle of a hollow notehead went to another voice's
  note** (the transcribers' item 61, open since the second round as "the
  click order"; their probe gave the two ids). Reproduced before it was
  touched: a half note's head, and a whole note's, is not painted in its
  middle, so the click meets nothing and falls to the nearest event BOX
  — which counts the stem into its distance, and reached for the other
  voice's note on the same beat (voice 1 E5 D5 in halves, voice 2 a half
  rest and E5: a click in the lower E's head put the caret on the D).
  The tie between the two voices was then refused in both orders, for a
  note that was never clicked. That branch asks first which note's HEAD
  holds the point; every click that meets a painted note is as it was.
  A tap is a click: the same on a tablet.
- **𝄪 typed into the words was dropped** (the workaround the
  transcribers were given for a double sharp under a turn). The lane took
  a key that is one character, and a string counts 𝄪 (U+1D12A), like
  every sign beyond U+FFFF, as two. It counts characters now, and
  Backspace takes one whole — half of one left in the buffer would have
  been written into the file. Still true, and not new: the lane has no
  paste, so a sign no key types reaches it only from a keyboard layout
  that has it.
- **A rest that leads a tuplet goes under a hand beam — said, not
  changed.** The report: a rest and five eighths (two triplets, Leçons 7
  and 37) are beamed FROM THE REST, where the guide said a rest at the
  edge is left outside. Both true: a tuplet goes under a beam whole or
  not at all, and its rest is inside it. GUIDE AND APP: the guide moved
  (`guide/rhythm.mdx` says so), and `beam.test.ts` holds what happens.
  The form that would draw the print's beam was rendered — a
  `<beamSpan>` in the measure naming the five notes starts on the first
  note — and is NOT BUILT: it is the "beam that begins inside a tuplet
  it does not hold whole" of the group above. MINE TO VETO.
- **Not a defect: "the app wrote 𝄪 on F5" (Leçon 20 m49–50).** Run in a
  session: an F typed after an F𝄪 in the same measure IS F𝄪, with no
  sign — the alteration in force carries. The sign appears when the 𝄪
  key is pressed on it, and the same key takes it off: the driver's own
  press, as the report says.
- KEEP LOGGING — read, and nothing built: `k`'s one cell per KIND of
  mark (two slurs, two hairpins, or an accent and a wedge on one note
  turn together); a side for a beam between two staves (a stem turned up
  on each of its notes draws it above, as the round did 300 times); a
  hairpin's end between two beats, and "to the barline" under a long
  note; four eighths of 2/4 under one beam by the meter; the other
  hand's stems when chord notes cross the staves; a pedal that ends on a
  rest; an ossia for part of a measure; a rest at the edge of a
  cross-staff run. And two placements the second group's rule costs, one
  place each: "L.H." under the bass staff at a right-hand note drawn
  there (No. 42 m3), and tempo words between the staves (Leçon 50) —
  loudness and words stay with the hand the note is written in.
- THE TRANSCRIBERS' FILE is not in their folder any more: the folder
  holds this round's report and nothing else, so nothing was written
  there. Owed to it when it is back: the five bullets above, and its
  item 57, which still says a swap drops a tie "without a notice" (item
  60 has the notice).
- **The startup bundle: 492.4 kB of 500** (491.6), 7.6 kB of room; the
  ceiling is where it was. The part that loads after startup: 94.1 kB
  (93.9).
- No change to `@battuta/api`. No new key, nothing new to tap. Gates, on
  the finished tree: core 710 tests (702), the editor 349 (348), the
  api's 21, the thirteen plugin suites; `tsc`; the docs build and its
  link check. The property pool, 9 of 9 at 4,000 sequences. The sixteen
  page scripts: `verify-phase5.mjs` 7z3 — the middle of a half note's
  head, a whole note beside another voice's chord, a chord's note, and
  the tie between two voices made by two clicks (414 checks, 409);
  `verify-core-tiles.mjs` — the ossia's dynamic and fermata DRAWN, by
  the main staff as the file was, by the small staff as it is saved, and
  the other way round after a swap (36, 33). The 93 files of the third
  round open and save the same twice, and the accidentals gate counts 0
  problems on them. `ossia.test.ts` (21: the file form, the swap, the
  swell, another staff's mark, a file that came with no number),
  `placement.test.ts` (a slur over one barline and over two, from the
  end note), `lanes.test.ts` (𝄪 taken, deleted whole, written whole; a
  key's name is no character), `beam.test.ts` (the rest-led triplet).
- **The release (2026-12-05).** The number is 1.4.0, in the eleven
  places 1.3.0 stood in, and the two lock files follow (version lines
  only). MINE TO VETO: the number itself — each phase's release has been
  a minor one; and 1.2.1 for the folder view and the on-screen keyboard,
  the two plugins whose source changed since their 1.2.0 (the folder
  view's was promised by Phase 12's opening, below; at 1.3.0 a plugin
  that had changed, the PDF reference, kept its number). The guide's
  *What's new* has its 1.4.0. The stores (`store/listing.md`): release
  notes for each, Google Play's at 461 of 500 characters, each naming
  only its own platform, plain text; one bullet of the two descriptions
  now names breath marks, the side of the staff, pickups, the ossia,
  words and tempo changes; the screenshots were made again from this
  tree, the same scenes — the header's **+** beside the tempo and the
  panel's new buttons are in them. The reference's plugin table had no
  row for the Words lanes and has one. What the store texts name is
  what the app does on the device WITH A KEYBOARD ATTACHED, as they
  have since 1.2.0: the text of a lane — lyrics, chord symbols, Roman
  numerals, and now words and tempo words — comes from a hardware
  keyboard only (read in the code, then seen on both tablets, next
  bullet: a lane takes key presses and has nothing the system's
  keyboard opens for, and the panel's buttons do nothing while a lane
  is open, so by touch alone a lane picked in the lane box is left by
  going to another tab). MINE TO VETO: "words" in the two descriptions
  and the two notes on that footing. Left out of them: notes drawn on
  the other staff, and the ties, lines and hairpins between two voices
  — they begin with a click and a shift-click, untried on a tablet with
  a keyboard.
  THE USER, 2026-12-05, to the hand-over's five questions (words in the
  store texts; a lane not left by touch alone; the numbers; the
  triplet's beam; where `FIXES.md` is): "ok for the 5 point the tablet
  with be a limited version so that is ok". Read by me as: the first
  four stand as built; the fifth was a question and is still open.
  NOT DONE HERE: the commit, the tag and the release builds are the
  user's.
- **The tablets, once, with the release (2026-12-05; the user: "I plug
  the ipad and the tablet can you install and make the 15 checklist,
  you can use adb and the device hub for the check").** Debug builds of
  this tree as it then stood, 1.4.0 — the clef after the piece's last
  note, the last bullet of this list, came after the run and is not in
  them — installed OVER the apps that were there (never
  uninstalled: the user's scores live in them — listed before and
  after, the same files, sizes and dates). The fifteen items below on
  a score made for the run (12 measures, two staves), never on one of
  the user's. Every action was a tap; no pen was used.
  **Galaxy Tab S8 Ultra (Android 16):** every tap a finger's
  (`adb shell input tap`, seen to arrive as a touch at the point
  aimed), each result read from the score in the WebView; the system's
  own lists read with `uiautomator`. The TEXT of items 1 and 4 was NOT
  typed on the on-screen keys: the box was opened by a tap, the
  system's keyboard was seen up, and the characters and enter were
  then sent as key events through adb — what a hardware keyboard
  sends. 15 of 15 on that footing. Afterwards: the run's tab closed
  and its file removed, the stored session text for text what it was
  (three scores, one of them unsaved), every stored setting equal to
  its snapshot — one, the last folder, had been moved by the run's
  setup and was put back.
  **iPad Air 11" (M4), iPadOS 27.2.1:** launched on in-memory storage
  with the score handed to the launch; taps through the screen view of
  Xcode's Device Hub, where a click of the Mac's pointer is a touch;
  each result read from the iPad's own screenshots — what is drawn and
  what the notices say, since no script reaches the page there; text
  typed on the iPad's own on-screen keyboard, key by key; no key of
  the Mac was sent to it. 15 of 15. Afterwards: the app ended, the
  run's score removed from the app's `tmp`, the two scores in its
  folder the same files, sizes and dates; then one plain launch, no
  tap: the user's two tabs back, the unsaved one still starred and in
  front as in the log from before, no tab of the run's (`shell.log`:
  4 tiles as before; 10 drawings where the 1.3.0 build counted 8 —
  not looked into).
  THE ITEMS, the same on both: (1) the **+** beside the tempo opens its
  box with the system's keyboard, 60 and enter write the change at the
  caret's note and print it; (2) **flip ↕** — a fingering, a slur, the
  box again while a notice shows, one finger of a stack, the end note
  of a slur from the measure before; (3) a word flipped to the other
  side; (4) the title box takes dedication, composer and footnote, and
  the page view prints the three; (5) four notes under one beam by the
  shift latch and →, **break beam** on the latched button, one beam
  over a barline (one `<beamSpan>` in the Galaxy's score; drawn as one
  beam in the iPad's page view); (6) **pickup**
  twice: the short measure, then the upbeat that keeps the rest the
  caret was on, one number for the two; (7) **hide** on a note of a
  triplet hides its number and bracket, again shows them; (8) the
  latched **♭** reads 𝄫 and writes it; a quarter from the panel's
  piano takes one, two, three dots, then none; (9) **dyn grid**: 20
  cells, rf written; a hairpin over a selection, and →½ ends it inside
  the note; (10) **ornam** on a quarter is a tremolo and
  **♯♭ orn/trem** steps its slashes 2 → 3 → 1 → 2; (11) the clef box
  has "before the 1st note" at the first note only, in the system's
  own list, and a row of it writes the clef before the note; (12) the
  voices box adds an ossia, a tap on the small one swaps it in, a
  dynamic goes on its note, a tap swaps back, and the page view prints
  the dynamic under the small staff; (13) a tap in the middle of a
  hollow head beside another voice's note is that note's, three times;
  (14) the late-loaded commands arrive — on the iPad the first press of
  **flip ↕** after a fresh start opened its box; on the Galaxy the
  `core-rare` script was in the WebView; (15) the lane box opens
  *directions (below)* at the note with its word, the system's keyboard
  does NOT come up, the panel's **esc** leaves the lane open, going to
  another tab closes it, nothing written.
  FOUND, AND NOT FIXED — nothing of the app was changed in this run:
  (a) a notice lies over the lower row of the on-screen panel for its
  six seconds or until its × is tapped, both tablets, and what it
  covers cannot be tapped meanwhile: on the Galaxy the shift latch,
  twice (the beam's notice and the pickup's); on the iPad the
  right-hand buttons of that row, after most actions;
  (b) the notices and the grid's hint name keys a tablet does not have
  ("alt+b", "alt+c", "ctrl+z", "arrows · enter writes", "esc leaves");
  (c) the panel's **input** turns note input on and not off (seen on
  the iPad, one tap; read in the code, where the `i` key does the
  same on a desktop though its row is labelled "toggle") — off is
  **esc**, at the far end of the strip, or a tap on the status bar's
  green indicator; (d) on the iPad the arrow of the caption **flip ↕**
  is drawn as an emoji; (e) on the iPad the strip of buttons keeps
  moving for about a second after a swipe, and a tap in that second
  lands on a neighbour — it did once in this run (a breath mark, taken
  off again by its own button).
  NOT SEEN: the pen; the Galaxy's on-screen keyboard keys; anything
  with a hardware keyboard attached to a tablet; on the iPad, the file
  itself.
- **A clef after the piece's last note (2026-12-05, after the tablets'
  run; the user: "I final think I will like to add before the release
  is the ability to add a change of key at the end of the last measure,
  this will be mainly do when we have a da capo or a da segno", and
  then: "I mean a clef").** A da capo or a dal segno goes back to music
  under another clef than the one the piece ends in, and the print puts
  that clef after the last note, before the last barline. The clef
  select has a third group for it, "after the last note", shown only
  with the caret on the last event of its voice in the piece's last
  measure — the other end of "before the 1st note". A clef of the group
  is written after the note; the note and everything before it keep
  their clef. Another clef of the group replaces it; the clef in force
  at the measure's end, chosen in the group, takes it away. Refused,
  with nothing written: that clef when nothing is there to take away,
  and the clef that is already written there.
  THE FILE has nothing new. It is the `<clef>` that ends a voice — what
  a change at a barline has always been, in the measure before — and
  after the last measure no measure follows to read it. Verovio draws
  it before the last barline (rendered, 6.2, a tile and a page: alone,
  before a final barline under a D.C., beside a second voice, after a
  beam). `EndClefCommand` (`signs.ts`, in the part that loads after
  startup) writes it as the last child of the staff's FIRST voice,
  where `ChangeContextCommand` writes a barline's; a file that ends
  another voice with a clef has that one changed or removed, never a
  second one made. Held by tests: a measure added after the last one
  begins under it, and the clef select at that measure's first note
  changes the same element; it is still the voice's last child after a
  note before it is lengthened, replaced, or put under a hand beam;
  undone, the file is the same to the byte.
  MINE TO VETO: (1) one home, the end of the staff's first voice,
  whichever voice the caret is in; (2) the last measure only — the
  command refuses any other ("the clef is the next measure's — set it
  there"); (3) taken away by choosing the clef in force again, as the
  first-note group does; (4) the group shows on the last event of any
  voice of the staff, on either staff.
  OUTSIDE IT: a D.C. or D.S. in a measure that is not the last. The
  clef after that measure's last note is the next measure's — set on
  the next measure's first note, it is drawn in the same place — so it
  cannot differ from the clef the next measure begins under. A key
  signature or a meter after the last note (the first wording) is not
  built.
  NOT ON THE TABLETS: their builds are of the tree before this, were
  not made again, and the checklist was not run again. What holds it on
  a narrow screen is a page check: at the last note the bar is still
  one folded line and ⋯ has the group to tap. No key and no panel
  button: the group is rows of the clef box's own list, as "before the
  1st note" is. No change to `@battuta/api`.
  The guide: *Structure* has the paragraph and a figure
  (`clef-da-capo`), *Form* points to it from D.S. and D.C., *What's
  new* names it. The startup bundle: 493.3 kB of 500 (492.4), 6.7 kB
  of room, the ceiling where it was; the part that loads after startup
  96.1 kB (94.1). Gates, on this tree: core 716 tests (710), six of
  them new in `clef-voices.test.ts`; the editor 349, with
  `rare-absent.test.ts` naming the new method; the api's 21; the
  thirteen plugin suites; `tsc`; the docs build and its check (31
  pages, 46 figures). The sixteen page scripts were run again and
  pass: `verify-phase5.mjs` 415 checks (414) — the group at the last
  note and nowhere else, the file, the drawing after the note,
  replaced, taken away, the two refusals; `verify-onscreen-keyboard.mjs`
  39 (38) — the folded bar at the last note. (The refusal of a clef
  already written there came after that run of the sixteen;
  `verify-phase5.mjs`, `verify-rare.mjs`, the suites and the build were
  run once more with it.) THE 93 FILES of the third round, because the
  one function every file's clefs are read through (`clefAtEnd`) was
  split in two for this: each opens and saves the same twice, and at
  the end of each of their 10,828 staves of measures the clef read is
  the very element the function read before the split (152 have one,
  90 of them a clef that ends a voice — none in a last measure). NOT
  RUN AGAIN: the property pool at 4,000 sequences (the new command is
  not in its pool) and the accidentals gate on the 93 files.
  OWED TO THE TRANSCRIBERS' FILE when it is back, with the rest: this
  group — a piece that ends before a D.C. or a D.S. under another clef
  than it goes back to can have that clef now.

Phase 12 — hardening ([PLANNING.md](PLANNING.md)): no feature; what a
review of 1.3.0 found on 2026-11-20, slice by slice, each with the test
that would have caught it. No version has moved and `@battuta/api` is
untouched; one plugin changed, the folder view (slice 9), whose version
moves with the release. (It did: 1.2.1 at 1.4.0, 2026-12-05.)

- **Slice 1: the corpus in the repository, the properties in CI
  (2026-11-20).** The four sample-encodings scores the tests read are
  committed (the user's decision; 5 MB) and `.gitignore` names them. Each
  file's own `<availability>` says the encoding is in the public domain
  and that the sources it was made from may be under copyright; the
  sample-encodings repository's own licence was not checked.
  On a clean checkout — CI's — the core suite had skipped seven tests
  without saying so: the round-trip sweep ran on the one hand-made fixture
  and the three property tests not at all. The corpus tests no longer
  skip; a missing file fails. The property suite (`property.test.ts`) was
  made to mean what it says: the generator stopped at 33 under a `% 35`
  switch, so the last case (`SplitEvent`) was never drawn — every number is
  a case now and an unknown one throws; the snapshot is the whole
  `<score>`, not its measures (a revert that left a `scoreDef` changed
  passed); nine commands it never built are in the pool
  (`ChangeDuration`, `ToggleEndRepeat`, `SetSyl`, `CycleDynam`,
  `RemoveControl`, `CycleStaffGroup`, `SetTempo`, `RegenerateIds`, and
  `SplitEvent` by number); it runs on three documents — the chorale, the
  context fixture and a small score written in the test for what those
  lack (a chord, a tuplet, rests, marks, an ending, attributes in an
  unusual order); redo is a property of its own (undo one by one, redo one
  by one: every state comes back, ids included); and a last, deterministic
  test finds for each of the 43 kinds an edit that changes each document,
  holds it to revert and redo to the byte, and names any kind that applied
  nowhere — in one sample of 300 runs before, three kinds had thrown on
  every attempt: being in the pool was not being tested. (A kind is a
  number of the pool; three of them build one of two classes.) Failures print where two documents part,
  not two whole scores. `BATTUTA_PROPERTY_RUNS=4000` hunts longer (100 by
  default). Strengthened before anything was fixed, it failed for the two
  reasons below and no other.
- **Slice 2: redo is the same edit (2026-11-20).** `apply()` runs again on
  every redo and minted new ids each time, so a redo rebuilt its elements
  under other ids and the commands after it — which address what it made
  by id — missed: a note entered and then sharpened came back from undo,
  undo, redo, redo without its sharp, the undo depth still saying 2; other
  pairs threw on the second redo and the command left BOTH stacks. 25 of
  the pool's kinds did it. Each command that creates elements now holds a
  `MintedIds` (`ids.ts`, internal to core): rewound at the top of `apply`,
  it mints on the first apply and hands the same ids back, in the same
  order, on each later one — the order is the same because a redo runs on
  the document the first apply ran on. The commands that left the session
  to identify what they made (an inserted or duplicated measure's staves,
  an added staff or voice, a pasted staff, an inserted `scoreDef` or clef,
  a new beam) identify it themselves from the same source, so nothing is
  left for the session to name differently the second time; its own pass
  after each command stays, as a net. `CommandStack.undo` and `redo` leave
  a command that throws where it was instead of dropping it, and the
  editor's undo and redo keys say "redo refused: …" for one. Gates: the
  redo property; three stack tests; `apps/editor/test/session-redo.test.ts`
  — seven pairs through the session itself (enter, insert, paste,
  duplicate, add a staff, make a chord, each followed by an edit of what
  was made), which fail on the old core and pass on this one (the session
  parses with `@xmldom/xmldom` there, a dev dependency the editor now
  declares; the core's tests already used it).
- **Slice 3: revert restores the order of attributes (2026-11-20).** Five
  commands deleted an attribute on apply and wrote it back on revert, which
  puts it last: `left="rptstart" n="1"` came back as `n="1"
  left="rptstart"`. `ToggleRepeat`, `ToggleEndRepeat`, `ToggleVolta` (its
  barlines), `ToggleArtic` and `SetTempo(null)` now keep the element's
  attributes whole and put them back whole. Gates: `revert-order.test.ts`,
  one case per command with the attribute first in source order (on the
  corpus alone the fuzz met one after 1,477 runs, in the one hunt that
  counted); the properties at 4,000 runs each.
- **Slice 4: saving does not lose work (2026-11-20).** The user's
  decisions: a restored tab whose file changed while battuta was closed is
  settled at restore, not at its first save; the stored session stays `v1`
  with a field added. Six things, each a case of
  `spikes/verify-save.mjs` — the built editor in a throwaway browser, the
  shell's file commands an in-memory stand-in; 22 checks, 17 of which fail
  on the code before this slice. Nothing of it ran in the real shell. (1) The stored session keeps each tab's
  file time (`mtime`, the shell's `file_mtime`), and a restored tab holds
  it: before, a restored tab knew no time, the save guard compared against
  nothing, and the tab saved over a file that had changed meanwhile without
  a question. At restore each tab's file is looked at (`restoreCheck`,
  `sessionStore.ts`): unchanged, nothing; changed and the tab has nothing
  unsaved, the tab takes the file's content unasked — nothing to lose, and
  nobody working through a folder of scores is interrupted; changed and
  the tab has unsaved changes, one question, *load the file from disk?*,
  whose Cancel keeps the tab (its save then asks before overwriting);
  gone, the tab is the only copy, says so and counts as unsaved. A session
  1.3.0 stored has no time and is trusted once, as before. The tab is
  judged as it is when the shell answers, not as it was stored: one edited
  meanwhile asks. That a tab with nothing unsaved reloads WITHOUT a
  question is this session's reading of "at restore", which the user
  confirmed the same day. The shell answers a new command for it, `read_score` (the text
  at a tab's path — given any path it reads it, as `save_score` writes and
  `file_mtime` looks: slice 5 holds the three to what the user granted). (2)
  A save writes beside the file and renames over it (`write_replacing`,
  `lib.rs`; `save_score` and `save_score_as`): `std::fs::write` truncated
  first and wrote after, so a crash or a full disk mid-save left the only
  copy cut short. The new file takes the old one's permissions, a link is
  written through, and where no file can be made beside the score the save
  happens in place as before; a hard link to the score no longer follows
  it, and extended attributes are not carried over. Android's tree paths
  save through the content resolver as they did. Four Rust tests. (3) The
  session is restored document by document: one that no longer parses is
  named in the error line and the others come back — it used to delete the
  whole stored session; when it had unsaved changes or no file of its own,
  its text is offered as a file to repair (a question the slice did not
  name). (4) A session the storage
  refuses is said, once, when it starts being refused — it was swallowed,
  and a large score was simply not recovered after a close. (5) A file is
  open once: the open dialog and a launch argument focus the tab that has
  it. (6) A save marks the tab clean for the state it wrote, not for the
  state when the write returned: an edit landing in between is not in the
  file and the tab stays unsaved. The initial chunk is 408.8 kB of 450 (406.0 after slice 3).
  Not done here: the Windows path forms and the single running instance
  (untested leads of the review), and the storage's size itself — a
  session past the quota is said, not kept.
- **Slice 8: two findings of the phase (2026-11-20; the user put them
  here).** `ChangeContext`, given a key and a clef on a staff the score
  does not have, wrote the key, threw on the clef and left the document
  changed with nothing to undo: `planContextChange` now refuses a clef on
  a missing staff, and the command takes back what it wrote before it
  throws. A tile was not drawn again after a staff-group change — the
  definitions it is drawn from changed (`bar.thru`, the brace), its cache
  key did not: the key now carries a hash of the definitions as drawn, the
  row header's too. Gates: an example test each (`context-edit.test.ts`,
  `tile.test.ts`), seen to fail first; the property pool now and then
  builds the refused change and holds it to "threw, wrote nothing" (2,000
  runs); in the browser, a brace over two staves redraws the tile beside
  it (run on the fixed code only).
- **Slice 5: what the editor renders, and what the shell accepts
  (2026-11-20).** The user's direction: as VS Code does it — nobody working
  in a cloned folder of hundreds of scores is blocked or interrupted; the
  design was proposed and accepted the same day. Hardening only; four
  parts. **The engraving passes an allow-list** (`src/render/sanitizeSvg.ts`),
  once, where the render pool receives it from a worker: what is cached,
  shown in the edit view, streamed to the page view and exported is the
  filtered drawing. Verovio's SVG is put on the page as markup, and a score
  can carry markup of its own that Verovio copies into its output as it
  stands (an `<svg>` in a page header's figure); the list keeps shapes and
  text — the elements and attributes Verovio 6.2 was seen to emit over the
  corpus, the guide's excerpts and a score with every mark the editor
  writes, plus the plain shapes and paint attributes of the same kind — and
  drops everything else: images, links, scripts, foreign content,
  animation, any attribute not named (so every handler, and `style`), and a
  reference that does not point inside the drawing. It works on the parsed
  document, and says in the console what it removed, once each, so a
  legitimate attribute missing from the list shows. Gates:
  `sanitizeSvg.test.ts` on the real toolkit (the corpus and the editor's
  marks pass whole; a score carrying marked markup comes out as shapes and
  text; the rules one by one) and `spikes/verify-render.mjs` in a browser
  with the browser's own parser — the five corpus scores node for node the
  same after the filter, the marked score in the editor's two views, and
  the cost: about 0.1 ms a tile (7 kB), 5 ms a page (190 kB).
  `verify-app`, `verify-phase3` and `verify-phase5` pass unchanged.
  **The shell answers only for what the user granted** (`lib.rs`, desktop):
  `save_score`, `read_score` and `file_mtime` took any path the page gave
  them and `workspace_open_folder` admitted any folder. The shell now keeps
  its own record — the files opened or saved through a native dialog or
  handed over at launch, and the folders picked, with everything inside
  them at any depth — in `grants.json` in its data folder (the most recent
  1,000 files and 200 folders; in memory only on a run with
  `BATTUTA_EPHEMERAL_STORAGE`). Only a dialog, a launch argument or a pick
  adds to it; the page cannot. A path on neither list is refused with an
  error ("not granted…" — never "no time", which the page reads as a file
  that is gone), and a save that meets it opens the save-as dialog, which
  grants. Nothing asks: a picked folder and its hundreds of scores read
  and save as before. **One thing a user will see, once:** the record
  starts empty, so on the first launch after this version the folder view
  asks for its folder again, and a restored tab's first save names its
  file again — the shell cannot take the page's word for what was picked
  before, that being the point. Five Rust tests (a granted file, a folder
  at depth, a neighbour, `..`, a link leading out, a file that is gone, a
  new file in a picked folder, the store across a restart, a broken store,
  the lists' size). **A content security policy** for the desktop shell:
  its own scripts and WebAssembly, no script written into the page, no
  code built from text, nothing off the machine, the shell's bridge;
  styles inline as before (Verovio's and React's). It is one text in
  `tauri.macos.conf.json`, `tauri.linux.conf.json` and
  `tauri.windows.conf.json` (`shell-config.test.ts` holds them to one), so
  the tablets keep the shared file's `csp: null` until it is tried there
  (the tablet pass, below, tried it and adopted it);
  `devCsp` is the dev server's. A debug shell logs what the policy blocks
  (`csp: …`), and the smoke gained probe9: the policy is in force, and
  blocked nothing of what the smoke drives (tiles, the page view and
  playback, the folder view, the PDF reference — not the importers, the
  pitch reference or the stylus). An image in a header figure is no longer
  drawn; the web editor has the allow-list and no policy. **The test hooks left release builds:**
  the smoke's variables are read by a debug shell only, `bench_report`
  writes nothing in a release one, and the page hangs its test handles
  (`window.__SESSION__`, `__HOST__`) in a dev page or a debug shell, not in
  any shell. Run on this Mac: `sh spikes/verify-tauri.sh`, all 17 checks —
  the real shell with the policy, the record and slice 4's write (save,
  the folder view watching, rename, create, the PDF reference, playback) —
  and a dev-server launch, tiles drawn and nothing blocked. NOT run:
  Windows and Linux (the policy's `http://ipc.localhost` and the record's
  path forms there), and the tablets, which this slice leaves as they were
  — their commands gained no gate, the system's sandbox and pickers being
  the scope there. Found on the way, for slice 7: `verify-overlays.mjs`
  fails on the committed code too ("disposing removes every layer"), and
  the older e2e scripts default to another machine's path
  (`BATTUTA_ROOT`).
- **Slice 6: the loader keeps what it reads (2026-11-20; built at the
  user's word, described in PLANNING.md after).** The round-trip sweep
  compared a saved file with a second parse of ITSELF, so what the first
  parse dropped was missing from both sides. Compared with its SOURCE —
  each read by a parser that is not the core's (`source-fidelity.test.ts`)
  — three of the four corpus scores had lost something: in their headers,
  `Kennedyallee 40 Bonn Germany` came back as `Kennedyallee 40BonnGermany`.
  `fromDom` dropped every text node that was only whitespace. It now keeps
  one as text when it is under `xml:space="preserve"`, when its parent or
  an element above it has text of its own, or when it has no line break (a
  space between two inline elements: `<rend>in</rend> <rend>C</rend>` was
  saved as "inC"); whitespace with a line break between elements is still
  indentation; and in the music's own structure none is ever text, since
  the commands address children by position. A no-break space is text (it
  went with `String.prototype.trim`). A file that writes MEI with a prefix
  (`<mei:mei xmlns:mei="…">`) was saved as `<mei>` in no namespace — not an
  MEI file any more: it is saved with MEI as the default namespace, an
  element of another namespace keeping its prefix. Characters XML cannot
  carry are not written (a title pasted from a PDF could hold one; the
  saved file then opened nowhere, and took the stored session with it
  before slice 4); a carriage return, and in an attribute a line feed and
  a tab, are written as references instead of being read back as
  something else. The escaping tests a string once and returns it when it
  holds nothing of interest — most ids and numbers — where it ran four
  replacements. `ensureIds` no longer counts a comment or a processing
  instruction. Gates: the sweep of the five corpus scores against
  their sources and a case per rule (21 tests), three through the session,
  the properties at 1,500 runs, and the browser scripts (`verify-app`,
  `phase4`, `phase5`, `formats`, `lyrics`, `save`, `render`). Checked in
  Chromium on the way: a byte-order mark at the start of a file parses.
- **Slice 7: the gates CI did not have, and the documents (2026-11-20).**
  The user's decisions: the two new browser checks into CI; the overlays
  check fixed, the overlays needing a verification of some kind; the
  generated schema file untracked; the README restructured as a welcome,
  not a development log. `test.yml` now runs, after the build,
  `verify-save.mjs`, `verify-render.mjs` and `verify-overlays.mjs` in
  headless Chromium, and a second job, `shell`, runs `cargo test --lib`
  (13 tests) on Ubuntu — both ran green on GitHub on the phase's push
  (every browser check printing its lines, nothing skipped).
  `verify-overlays.mjs` had failed on the committed code since 1.3.0, by
  two checks that were stale and not a fault of the editor: "disposing
  removes every layer" counted every layer on the page, and the Add measure
  plugin draws one of its own since 1.3.0 — it now counts the rehearsal
  plugin's and asserts the other's stays; "the caret lands on the note
  clicked" read the caret before it had moved — it waits for the move. The
  twelve older `verify-*.mjs` scripts found the repository at another
  machine's path unless `BATTUTA_ROOT` said otherwise: they find it from
  where they are. `.gitignore` names
  `apps/editor/src-tauri/gen/schemas/acl-manifests.json`, which every build
  of the shell rewrites with what that build contains (untracked with the
  phase's commit). The README is a welcome —
  what battuta is, where to get it on each platform, what it does, how to
  run it from source, what is where — and what it held for builders moved
  to a new `BUILDING.md` with a section on the tests, its stale parts
  corrected on the way (the layout without the api and the plugins,
  "Tauri shell later", a packaging section dated 0.0.1, an icon-cache
  block twice, unsigned-build advice beside a notarized release). The
  README and the guide's policy page now say that the store apps are
  published from the maintainer's machine — "nothing that ships is built
  on a developer's machine" was true of the desktop bundles only — and
  that the Windows installer is unsigned (the user, the same day), verified
  by the SHA-256 GitHub shows beside each release file. DESIGN.md's record of the phase was written after the tablet pass (*What the editor does not take on trust*).
- **The tablet pass (2026-11-20; once, at the end, as the user asked).**
  One debug build for each tablet from this tree, installed over the
  developer builds that were there (nothing uninstalled). In it, for
  debug builds on a tablet or a phone only, the shell's probe10
  (`PHASE12_PROBE`, `lib.rs`): the policy in force; a score saved twice to
  a file of the probe's own in the app's TEMPORARY folder, the shorter one
  read back with `read_score`, its time asked; a prefixed score with an
  inline space opened and saved by the WebView's own parser; and the
  engraving on the page off no allow-list — a line each to `shell.log` and
  logcat. **Galaxy Tab S8 Ultra (SM-X906B):** `verify-android.mjs`, 25
  checks, all passing — its own, and since this phase a second save of the
  run's score (the first creates the file; this one is the write that
  replaces it, nothing left beside), `read_score` giving it back, the four
  probe lines, the policy having blocked nothing the run used (read from
  the shell's own `[js] csp:` lines, the probe's refusal among them as
  proof the log works: the WebView's own refusals do not reach logcat),
  and the stored session listing the tabs it listed before; then, read-only, a
  score of the user's in a PICKED folder read through `read_score` and
  `file_mtime` (the document-tree branch: the text the tab holds, the time
  the session stored), a MusicXML conversion through the formats plugin's
  worker, and playback in page view — a note lit — with no violation.
  **iPad Air 11" (M4):** launched on in-memory storage
  (`BATTUTA_EPHEMERAL_STORAGE` through `devicectl`: a blank `untitled-1`,
  not the user's session), the four probe lines ok, granita's 13 of 13;
  then a normal launch, the user's own session back as it was (`untitled-2
  *`) and the same four lines. All of it in DEBUG builds: the store apps
  are release builds, with no probe and no violation log. The policy, tried here as an uncommitted
  edit, is adopted: `tauri.ios.conf.json` and a new
  `tauri.android.conf.json` carry the desktop's text, and
  `shell-config.test.ts` holds the five to one. NOT tried, for the user's
  hand: on the iPad a score in a picked folder saved twice (the write
  beside the file inside a security-scoped folder; it falls back to
  writing in place where no file can be made beside it); on both, the
  pen, the PDF reference, the pitch reference and the share sheet under
  the policy; a restored tab whose file changed while battuta was closed.
- **The phase's second review (2026-11-20).** Before the release, the
  first review's three reports were read again against the phase, finding
  by finding. CI on the phase's push ran every new check; the release
  profile compiles for macOS, iOS and Android (Windows cannot be compiled
  on a Mac — its first compile is the tag's build); the policy was read
  against what the parts never run under it load, and blocks none of it;
  slice 6's whitespace breaks no code that reads children by position;
  `@battuta/api` and the plugins had not changed. What it found in no
  slice and no deferral is written down in PLANNING.md (*Held from the
  phase's second review*): all of it older than 1.3.0. The user's
  decisions: the record of grants stays the desktop's for the moment —
  managing folders on a tablet is hard enough already — with what that
  leaves on Android written down in slice 5; the upgrade path is closed
  as slice 9; and before the store builds, a score in a picked iCloud
  folder is saved twice on the iPad, with the tablet pass's untried
  checks. Run by the user the same day, the iPad on in-memory storage:
  both tablets working, the user reports; the iPad's log shows nothing
  blocked by the policy but the probe's own refusal; the Galaxy's logcat
  recorded nothing of battuta's in the run; the file's creation time came
  out as it should — the write that replaces ran in a picked folder — and
  the score shared to the Files app is there, the user reports.
- **Slice 9: the upgrade path (2026-11-20).** The shell's record of
  grants starts empty, so on the first launch after this version every
  restored tab's path and the folder view's folder are not granted. A
  restored tab's refused `file_mtime` was taken for "the shell cannot
  say": the tab was not checked against its file, at that launch or any
  later one until it was saved through the dialog, and could show an old
  version of the file without a word. The restore now names the tabs it
  could not check and says what does — close the tab and open the file
  again: a grant alone, the folder picked or the file opened while the tab
  is open, would let the tab save over the file without the
  changed-on-disk question, its time never having been read. The folder
  view said its folder "is no longer available" when the desktop shell
  would not reopen it; it says now that the folder was moved or deleted,
  or needs picking once more, and names it (its README too; the tablets'
  notice is unchanged). Each is a message only. Gates: `verify-save.mjs`
  case 12, seen to fail first — its stand-in refuses an ungranted path in
  `file_mtime` and `read_score` too now, as the shell does, and case 11
  holds under it — 25 checks; the folder view's test of a folder the
  shell will not reopen, seen to fail first. The whole `test.yml`
  sequence and `cargo test` pass.

The Album ([PLANNING.md](PLANNING.md), Phase 14 — a proposal): on
2026-11-26 the user had all 43 pieces of Schumann's *Album für die Jugend*
typed into battuta through its own UI and reported what it could not
write. Its fixes ride with this release (the user, the same day). The
entries below change what the editor DOES to a score — on every MIDI
key, on every edit, on the dot, the tuplet and the merge keys, with a new
key for a short measure — and all came after the tablet pass. `@battuta/api`
is 1.3.13 for the words lanes (one message and one query, approved with
their text before they were written — below); a new plugin,
`@battuta/plugin-words`, is 1.0.0; no other version has moved.

- **The pitch played is the pitch saved (2026-11-26).** A MIDI key is
  spelled from the accidentals standing BEFORE the event it lands on; the
  event was looked for among the staff's notes, so a rest — where entry
  nearly always lands — was never found, and every written accidental of
  the measure then counted, later ones included. A D♯ played on beat 1 was
  saved as a plain D when another voice had a D♯ on beat 3 (the report: 11
  notes in 6 pieces), and an F on beat 3 got a ♮ for an F♯ that only came
  on the last eighth. The event is now found whatever it is — a rest, a
  measure rest, a space, alone or inside a beam or a tuplet — and "before"
  is the order the pass that writes `@accid.ges` reads the staff in. Two
  more, found by the tests written for it: a grace note's accidental was
  not before the note it leans on; and a second key held ADDS a note to the
  chord, after its others, so the chord's own accidentals are before it —
  in A major, a C♯ added to a held C♮ was saved as a second C♮. An event
  that cannot be found is not guessed at: the accidental is written.
  Gates, seen to fail first: six cases in `accidentals.test.ts`;
  `midi-spelling.test.ts` through the session — the report's two measures
  (no. 40 m57, no. 41 m15), and every key of two octaves pressed on every
  event of five measures, each saved note read back. `verify-phase4.mjs`
  presses MIDI keys on a page through the test hook, three held at once
  included, and passes; none of its chords has an accidental in it, so
  what the argument `App.tsx` passes for a held key DOES is held by the
  session test alone. (An earlier version of this entry said no browser
  check pressed a MIDI key: wrong.) Notes typed by letter read the page,
  as before.
- **An edit keeps the pitch of the notes it does not touch (2026-11-26;
  the user's decision: "pitch survive for every edit").** After every edit
  the page was read again, so an accidental entered in one voice changed
  the later unmarked note of another: the report's bug 3, five notes in
  four pieces. A note the edit left alone — the same id, letter, octave
  and written accidental — that would now read differently is WRITTEN the
  accidental that keeps it sounding what it did, a ♮ or the one the key or
  an earlier note had given it, in the same undo step; one sign serves the
  notes after it. This holds for every edit, the accidental keys included:
  a ♮ on the first B under one flat leaves the second B flat, with its
  flat written (the standing test said the opposite and is reversed, with
  the decision in it). Two things still read the page: a note the edit
  made or changed, and a note tied from another, which is that note held.
  A change of KEY SIGNATURE keeps the pitch like any other edit: built
  first with today's behaviour kept for it (the notes took the new key —
  the question had named the accidental keys only), then asked with one
  case — a piece in C has an F, the signature becomes one sharp — and
  answered on 2026-11-27: "stay F with a ♮ printed". Its test is reversed
  with the answer in it, and the wrapped property exempts no key change.
  Opening a file is a plain reading, as before. Gates, seen to fail first: the reversed test and six
  more in `accidentals.test.ts` (four beside them hold what stays as it
  was); `pitch-survives.test.ts` through the
  session, the report's five measures (no. 30 m22, no. 13 m27, no. 34 m22,
  no. 35 m28 and m31), each wrong by the alteration the campaign's log
  recorded; and the property pool run WRAPPED for the first time — it ran
  the commands bare, the editor never does: for every one of the 43 kinds,
  no untouched note changes pitch, and the edit reverts and redoes to the
  byte. The pass costs a second walk of the score per edit: in the test
  runner, a median 3.6 ms from 2.3 on the quartet (4,181 notes) and 6.3
  from 3.7 on the Brandenburg (9,140). Corrected the next day: notes are
  told apart by id, and a file can be open with an id on two notes — an
  unrelated edit then held one to what its namesake sounded and wrote an
  accidental on it. An id seen twice names neither note; both read the
  page. A test, seen to fail without the correction.
- **An octave move takes the alteration with it (2026-11-26; the user:
  "yes is ok to keep the alteration").** Found while testing the entry
  above, and older than it: an F that sounded F♯ because of a ♯ earlier in
  its measure, moved up an octave, landed as F♮ — the sign it read stands
  in the old octave. A note moved by whole octaves is now held like a note
  the edit left alone: where the page reads it differently in its new
  octave, its accidental is written (`Command.octaveMoved`, inside core).
  A step move is as it was: it drops a written accidental and the key
  decides. Gates: three cases in `accidentals.test.ts` — the one that
  shows the fault seen to fail first, the other two holding what already
  was; and the wrapped property holds the alteration of every note a
  command moves by octaves.
- **A voice writes no barline (2026-11-26; the user's decision).** A voice
  added from a measure on wrote a double barline before it — "the
  engraver's convention", by the code and the guide — and removing the
  voice left it: 456 times in 35 pieces of the campaign, none in the
  print. `AddVoiceCommand` writes none. A score that has one from an
  earlier version keeps it: nothing says where a barline came from. The
  standing test is reversed, with the decision in it; `verify-phase5.mjs`
  checks the same in a browser; the guide's *Score structure* page.
- **A tie takes the accidental off the note it holds (2026-11-26; the
  user's decision).** A note entered after a barline gets the sign it
  needs there; tied afterwards to the same note of the measure before, it
  kept it — 24 times in 12 pieces — and an engraver prints none on a held
  note. The tie key (one tie, or a run) now takes a written accidental off
  the held note when it only repeats what the first note sounds; a sign
  that says anything else stays; an `<accid>` child loses its `@accid` and
  stays. The tie taken away again, the note is its own once more and the
  entry above writes its sign back. Gates: five cases in `entry.test.ts`
  — four seen to fail first, the fifth (a sign that says something else
  stays) holding what already was — and one through the pass in
  `accidentals.test.ts`, seen to fail first.
- **The dot key: none, one, two (2026-11-26).** It toggled; the guide said
  a second press adds a second dot, and the campaign wrote no. 17's twelve
  double-dotted notes as ties. A second press now adds the second dot and
  a third takes both off. The second dot is added only when its time
  comes out of RESTS that follow, as it does during entry: built first
  like the first dot — taking its time from whatever follows — a press
  meant to un-dot a note beside another note went to two dots and ate a
  sixteenth of that note (found here on 2026-11-27, before anyone met
  it). Where a note or the barline follows, or the dot would cross a
  tuplet, the second press takes the dot off, as the key always did.
  The input's indicator shows both dots. The PEN's dot is as it was — the
  same mark again takes it away — its mapping being its own. Gates:
  `album.test.ts` through the session — the second dot's two cases seen
  to fail first; the note-beside-it fault seen in a throwaway run, its
  three cases written with the fix; `verify-phase4.mjs` in a browser,
  whose old check (the second press un-dots) failed and is brought to the
  rule.
- **A triplet where it stands (2026-11-27; the report's bug 5).** A
  tuplet was made only FROM three or six events typed at full value —
  which do not fit a measure's last beat: 23 triplets in four pieces were
  saved as rests. The design, written into PLANNING.md before the code:
  the tuplet key (shift+T, the same key) on ONE event — selected, or the
  caret's — makes it a triplet filling exactly its own time, itself at
  half its value as the first member, keeping its id and everything on
  it, with two rests of that value after it; in input mode the input's
  length becomes the members'. Probed first: inside a tuplet the editor
  already does the rest — a note on each member, a quarter entered on an
  eighth takes the next one (the campaign's quarter-and-eighth triplets,
  written as tied eighths), a merge, the duration keys, the dot. And the
  reverse: a tuplet that holds only rests folds into rests of the time it
  fills, needing nothing after it — a triplet at the end of a measure
  could not be taken away at all. Refused with the reason: a dotted
  value, a measure rest, a grace note. Ratios other than 3:2 and 6:4 are
  not built: the campaign met none. Gates: seven cases in
  `entry.test.ts`, six seen to fail first, and the kind added to the
  property pool, bare and wrapped (44 kinds), whose two counting tests
  failed until it applied; written with the code and passing at once:
  `album.test.ts` through the session — no. 42 m11's triplet on beat 4,
  no. 33's quarter and eighth, the fold — and a section of
  `verify-phase5.mjs` in a browser: the key at the caret on a last beat,
  the input's length, three keys filling it, Verovio drawing it. With a
  dragged block the key takes the block's run, as its rule always said;
  not tried in a page. The
  key's label in the shortcut editor says both uses; the pinned keymap
  (keys and modifiers) is unchanged. The guide's *Rhythm* page.
- **A grace note takes no time (2026-11-27; the report's bug 6, and what
  probing it found).** The report: a grace before a chord or a grace
  chord, refused (20 times); a grace as long as its main note, entered
  shorter or refused (13); groups (8). Probed, the editor treated a grace
  as if it took the time it is written with: the duration keys and the
  dot lengthened it out of its MAIN note, which was destroyed; a letter
  typed on it replaced it by a real note and destroyed the main note;
  Delete left a rest that took time and a measure too long; a second key
  held made a chord that took time; and `m` on a note before a grace gave
  that note's time to the grace, leaving the measure short. The design,
  written into PLANNING.md before the code, is the one rule in every
  place a grace is touched. The duration keys and the dot change how it
  is drawn and nothing else (an eighth acciaccatura before an eighth). A
  note entered on it gives it that pitch, and it stays the grace it is; a
  rest is refused; a note added to it makes a grace chord — the chord
  carries `@grace`. Delete takes it away and leaves nothing. `m` takes a
  chord on either side — pairs it refused — and the note leaned on is the
  next one that is not itself a grace, so a note before a grace joins its
  group, a pair at a time. `m` keeps every meaning it had: two notes of
  one pitch merge, two chords of the same pitches merge; a pair whose
  first IS a grace is cycled whatever the pitches, so a grace moved with
  the step keys onto its main note's pitch stays one. No new key, nothing
  in the API. Not built: small notes after a note at the END of a measure
  (a trill's close before the barline — six in no. 33). Then the rule
  was made a gate: every command that takes an event, aimed at a grace,
  at the note before it and at its main note, in three measures — the
  measure keeps its length, or the command refuses and leaves nothing.
  It found a sixth place: a merge of a grace with its main note of the
  same pitch came out as ONE grace, the measure a note short; a merge
  with a grace on either side is refused. Gates: twelve cases in
  `entry.test.ts` — eleven seen to fail first, the twelfth (the merge)
  written after a throwaway run showed the fault; `album.test.ts` through
  the session, written with the code — no. 36 m34, no. 11's group, no.
  41's grace on its main note's pitch, and the gate above; a section of
  `verify-phase5.mjs` in a browser, `m` on a note and the chord after it.
  Not covered by a test: the key rule's last line, which sends a note and
  a grace of the SAME pitch to the cycle and not to the merge. For the
  user: three of the API's message comments no longer describe a grace
  target — `core.enterNote` gives it the pitch and ignores the duration,
  `core.erase` leaves no rest, `core.addChordNote` makes a grace chord;
  the types are unchanged and the text was not touched. The guide's
  *Rhythm* page.
- **Pickups and short measures (2026-11-27; a new key, alt+c).** The
  campaign padded the upbeat and the short last bar of 28 pieces with
  rests, and its measure numbers ran one ahead of the print after each:
  the core never counted a `metcon="false"` measure against the meter,
  and nothing wrote one. Proposed first, the user's answers the same day —
  "a key toogle key", "ok for the numbering and the rest". One toggle on
  the caret's measure (`ShortMeasureCommand`): the rests every voice of
  every staff has in common at the measure's START go, a pickup; with
  none there, those at its END, a short close; a rest longer than the cut
  keeps what is left, beside the notes; the measure is marked. An opening
  pickup becomes measure 0 and the others are renumbered — plain numbers
  only — and insert, delete and duplicate keep the count from 0, as they
  already did for a file that came with one. A voice that only rests is
  written out at the new length: a short measure holds no measure rest.
  The same key fills a short measure out again, at the start of the
  first measure and at the end of any other. Refused with the reason: an
  empty measure, and one whose voices share no rests at either end. THE
  KEY is alt+c ("cut") — the user asked for a key, the letter was
  chosen here; it is rebindable, and the pinned keymap gained the one
  binding (`keymap.snapshot.json`: read it). It was alt+p for a day,
  and that was a mistake of this entry's first version: alt+p is
  `dynamic.p` in input mode — a binding with no row in the keymap, which
  the pinned keymap therefore cannot see — and the new rule, standing
  above it, took the key wherever Alt+p reaches the page as "p". Moved,
  the old binding untouched; `verify-phase5.mjs` now presses each new key
  of the phase in both modes and reads which action ran, and alt+p in
  input mode with them. `@battuta/api`
  is untouched: the action's id is the keymap's, as every rebindable
  one. Gates: `short-measure.test.ts`, seven cases written before the
  command; the kind in the property pool, bare and wrapped (45 kinds);
  written with the code: `album.test.ts` — no. 17's eighth upbeat and
  its 3/8 close, typing in a short measure, the count kept by insert and
  delete — and a section of `verify-phase5.mjs` in a browser: alt+c on a
  page, the numbers, Verovio drawing it, the key again, undo. Then the
  measure's rule was held BEYOND the toggle — a short measure is exempt
  from the duration check, so nothing else would say: a voice or a staff
  added over a pickup got a whole-measure rest (entry on it then wrote a
  full bar into an eighth-long measure); filling out a short measure that
  held one pushed a full bar of rests beside it; a paste went in at the
  meter's length; a mark on a rest the cut took was left pointing at
  nothing. Now a voice or a staff added over a short measure gets rests
  of ITS length (`short.ts`: what silence is in this measure); a paste is
  planned against the short measure's own length, and a whole-measure
  rest is not pasted into one (Phase 13's `metcon` item, closed here); a
  measure repeat is refused in one; filling out leaves a whole-measure
  rest alone (a pickup from another tool); a cut that would strand a mark
  is refused. Gates: six more cases in `short-measure.test.ts`, each seen
  to fail first, and in `album.test.ts` every command that can touch a
  measure — twenty-six — aimed at a pickup and the full measure beside
  it: the rule holds, the full measure stays full, or the command refuses
  and leaves nothing. `verify-render.mjs` has a score of everything this
  phase writes — pickup as measure 0, short close, last-beat triplet with
  a quarter and an eighth, double dot, grace note, grace chord, group,
  accidentals written to keep a pitch: the allow-list passes it whole in
  tile and page options, and Verovio's timemap starts the first full
  measure an eighth in. The on-screen keyboard's coverage test passes
  with the new action; how its button reads on the panel was not looked
  at. The guide's *Score structure*
  page.
- **One note under its other name, and chords typed upward (2026-11-27;
  the report's bug 7 — "Ok for bug 7", the user, as proposed).** A MIDI
  key is spelled by the key signature, the print often has the other
  name, and nothing could give one note of a chord another letter: 36
  notes in 12 pieces were saved enharmonically, and a tie into such a
  note was refused. A new key, `j`, respells ONE note (`RespellCommand`):
  the same key under its other plain name — G♯ ↔ A♭, B♯ ↔ C, E♯ ↔ F, C♭
  ↔ B, F♭ ↔ E — the octave following the letter, the accidental written
  only where the page would not already read it so; in input mode the
  note just entered, else the one selected or the caret's; on a chord
  the accidentals' own picker asks which note. A note written with a
  double comes back to a plain name; D, G and A, which have no second
  one, are refused, as is a tied note in either form of tie (a tie holds
  one name on both sides), a chord that already has a note on the new
  line, and a selection of more than one. And shift + a letter in input
  mode puts the note ABOVE the chord's top note — c, shift+E, shift+G is
  C E G, as the guide's example always read; until now the letter went
  to the octave nearest the pitch before the caret, either side, and the
  G landed under the C. A plain letter is as it was. Not built, as
  proposed: one chord note by an octave — the octave keys move the whole
  chord. The pinned keymap gained its second binding of the phase (`j`).
  Nothing in the API. Gates: `respell.test.ts`, nine cases written
  before the command; the kind in the property pool, bare and wrapped
  (46 kinds), where a respelled note is held to the key it sounded;
  written with the code: `album.test.ts` — no. 23 m15 whole: three MIDI
  keys, the tie refused, the A♭ respelled, the tie made, the held note
  without a sign of its own — and `verify-phase4.mjs` on a page: the
  chord built upward, `j` on a chord through the picker, the note across
  the octave line (C♭4 → B3), the notice.
- **The guide and the app, brought together (2026-11-27).** The report
  named five places where they disagreed; the user: "the guide is not
  the rule but there need to be align what ever solution make more sens
  (changing the docs or adding a feature)". Each on its merits:
  - *Staccato, accent, the dynamics cycle outside input mode* — the APP
    moved. The guide's one rule for marks (the note just entered, else
    the caret's) held for marcato, tenuto and the fermata and not for
    these three, which answered in input mode only. They answer in both
    now, and refuse with a notice as the others do.
  - *Step and octave moves right after an entry* — the APP moved. They
    took the caret's event, which after an entry is the NEXT one; every
    mark key takes the note just entered. In input mode, with nothing
    selected, so do these; the guide says it.
  - *Letter chords* — the APP moved (the entry above).
  - *The dot* — both moved (above): a second dot, where rests follow.
  - *Brace or bracket by shift-click across staves* — the GUIDE moved,
    by a few words. Tried on a page it works: a click on one staff, a
    shift-click on the other, shift+G. It does not in INPUT mode, where
    shift+G adds a G to a chord; the guide now says "outside input mode".
  - *An articulation on a selected run* — a sixth, which the first of
    these made plain: the selection page says a run is what an
    articulation applies to, and every articulation key marked ONE note.
    The APP moved: the five keys take a run of two or more as one mark —
    it goes on every note and chord that lacks it, and comes off when all
    have it (`ToggleArticCommand`; one note toggles as before, and the
    pen's mark is one note's).
  Gates: `entry.test.ts`, three cases for the run, the first seen to fail;
  `verify-phase4.mjs` — a staccato on the caret's chord outside input
  mode, alt+shift+↑ after an entry, and `j` in INPUT mode right after
  MIDI keys, one note and a held chord through the picker;
  `verify-phase5.mjs` — the shift-click and shift+G, a staccato on a run
  of three and off again. These two scripts and `verify-app.mjs` are not
  in the CI workflow: whether they join it is the user's.
- **Barlines, the last ending, C and ¢ (2026-11-27; a new key, alt+l).**
  36 pieces of the campaign have a double or a final barline, and nothing
  set either but the side effect of another command. The barline key
  cycles the right barline of the caret's measure — of a block's last —
  single → double → final → single (`CycleBarlineCommand`); a repeat sign
  there is the repeat key's, refused with a pointer to it. With a barline
  that can be set by hand, the LAST ENDING stops writing one (the
  report's bug 9; the user's decision of 2026-11-26): the group's last
  bracket leaves its barline as it is, whatever it is — a repeat sign set
  by hand on a lone first ending included: nothing says who wrote a sign —
  and taking a bracket away takes the repeat sign at its end with it and
  no longer a double barline. A repeat sign put where a double or a final
  barline stands takes its place, as before — at the caret or around a
  block; the notice now says so (undo brings it back, the toggle leaves a
  single one). C and ¢: 17 pieces print one,
  the meter select wrote numerals; the symbol is written BESIDE the count
  and the unit (`meter.sym`), so capacity and validation are untouched
  and 4/4 → C never refits anything; the select offers and shows both.
  Gates: `arrange.test.ts` — the cycle, the refusals, the volta's two
  tests reversed with the decision in them; `context-edit.test.ts` —
  three cases, two seen to fail first; both kinds in the property pool
  (48); `album.test.ts`; `verify-render.mjs` — a double barline and a ¢
  in mid-score pass the allow-list whole; `verify-phase5.mjs` on a page —
  the key's three steps; C in the select, the meter sign on the screen
  drawn again and the numerals back with 4/4.
- **A finger change on a stack; a span that starts or ends on a rest;
  the pedal key says what it needs (2026-11-27; the report's bugs 8, 14
  and part of 12).** A change like 4-5 was refused wherever a second
  finger stood on the note. The twelve refusals of the campaign were read
  against their prints: in every one the change is on the LAST fingering
  of the stack. That is the rule (`ChangeFingCommand`, the fingering
  rewritten in place under its id); the same key takes it off. Bug 14 was
  not the command: a slur between two notes across a measure where the
  voice pauses is made; the selection had ended ON the pause. The guide
  says rests at the edges of a selection are passed over for a span, and
  only a dragged block did it — a slur, a hairpin, a pedal and a tie
  chain now pass over the rests at the edges of any run, and say so when
  only one note is left. The pedal key with one note selected did nothing and said nothing:
  it says what it needs. A pedal or a hairpin on ONE note is not built —
  it needs a mark that ends by time. Gates: `entry.test.ts`, the finger
  change; `verify-phase5.mjs` on a page — fingers 1 and 4, the change to
  5, the same key again; a slur and the tie key over rest, note, note;
  shift+P with one note.
- **Hidden rests (2026-11-27; a new key, `u`).** 394 rests in 36 pieces
  of the campaign stand in the print as nothing — a second voice that
  sings for part of a measure — and were saved as visible rests. In the
  file such a rest is `<space>`: the core counted and indexed it already,
  and nothing entered one. The design, written into PLANNING.md before
  the code: `u` makes a rest a space and a space a rest, under the same
  id, with its length, in its place (`ToggleSpaceCommand`) — the rest
  just entered in input mode, else the caret's, or every rest of a
  selected run as one (hidden while any is visible, shown when all are
  hidden; its notes passed over). A whole-measure rest is refused with
  the way round it: a voice silent for whole measures is taken out of
  them. EDIT VIEW shows a space as a faint rest — Verovio draws an empty
  group for a space, with nothing to see, to click or to carry the caret:
  the tile's slice, a copy made for the engraver, hands it a rest of
  `type="space"` in the space's place, the render options carry the type
  to the SVG (`data-type`) and a style draws it at a third of its ink.
  The document, the saved file and page view keep the space. Typing on a
  space is typing on a rest — and what is left of a hidden rest stays
  hidden: built first, a note typed on one, a dot that took part of one
  and a pickup cut beside a hidden voice all wrote their leftover as
  VISIBLE rests (found the same day, before anyone met it; three session
  cases seen to fail). A file that already holds spaces — an import
  writes them for skipped time; the quartet in the corpus has two — shows
  them faint in edit view from now on: that is the design, not a change
  to the file. The pinned keymap gained the binding; nothing
  in the API. Gates: `space.test.ts`, five cases written before the
  command — the toggle, the run, the refusals, the tile's slice and its
  key; the kind in the property pool (49); `album.test.ts` — no. 1 m8,
  and sixteen commands aimed at a hidden rest and its neighbours;
  `verify-render.mjs` — a space and a rest of type space pass the
  allow-list whole; `verify-phase5.mjs` on a page — the key, the faint
  rest and its box, a click that puts the caret on it, page view drawing
  nothing, and `u` among the keys whose action is read in both modes.
  The guide's *Score structure* page.
- **Which side of the staff, and breath marks (2026-11-27; two new keys,
  `k` and `y`; a default changes).** The report's row on all 43 pieces:
  the print puts the left hand's and the lower voice's fingerings BELOW
  the staff, and battuta wrote every fingering above. Half of the
  campaign's 8,716 fingerings are the left hand's, so a key alone would
  have been thousands of presses: the design (in PLANNING.md before the
  code) is a DEFAULT and a key. A new fingering goes below when its note
  stands on the bottom staff of a braced group or in a voice other than
  its staff's first, above otherwise (`fingSide`); one added to a note
  that has some takes their side. Until now every fingering was written
  `place="above"`: a user who fingers a left hand sees the difference at
  the first key. Fingerings in a file are not moved; the pen's fingering
  is as it was. `k` flips the marks of the target that take a side — its
  fingerings together, else its fermata (below, drawn inverted), else the
  dynamic or hairpin that starts on it (`FlipPlaceCommand`). `y` puts a
  breath mark after the target, then a caesura, then nothing
  (`BreathCycleCommand`; ten pieces, 22 times, with no command for
  either). The pinned keymap gained both; nothing in the API. Gates:
  `placement.test.ts`, eight cases written before the code; both kinds in
  the property pool (51); `album.test.ts`; `verify-render.mjs` — a
  fingering below, a fermata under the bass, a breath mark and a caesura
  pass the allow-list whole and are drawn; `verify-phase5.mjs` — `k` and
  `y` among the keys whose action is read in both modes. FOUND with it,
  not fixed: an older check rebinds the tie to `y`, and failed — the
  shortcut editor takes a key that is already bound without a word, and
  the earlier rule then answers it. The check uses `q` now. And the
  bundle: the initial chunk is 438.2 kB of the 450 it may be (412.7 at
  the start of the phase).
- **A long selection, measured and made ten times cheaper (2026-11-27;
  the report's bug 13).** The renderer died in five of the campaign's
  long runs, near 1.2 GB, where the step was known on a whole-piece
  shift+→ selection or a volta edit. `spikes/measure-long-run.mjs` opens
  the quartet and repeats those steps, printing the renderers' resident
  memory, the time spent on style, the JS heap after a forced collection
  and the DOM's size. The heap does not grow (16 → 18.5 MB); volta edits
  and entry leave nothing. A shift+→ press, though, cost 65 ms with
  nothing selected and 553 ms with 500 notes — 116 seconds of style work
  to select them: the highlight was one attribute selector per selected
  note inside the editor's one stylesheet, parsed whole and matched
  against every element of the page on every press. The highlights are
  ID selectors of no weight now, in a stylesheet of their own: 19 and 60
  ms a press, 10 seconds for the same selection, the colours winning and
  losing as they did. The crash itself was not reproduced, nor 1.2 GB
  (590 MB with the score open, 700–730 at the end, following the tiles
  drawn); a run of the report's length was not made. The script judges
  nothing and is not a gate.
- **What hangs on a note goes with it, what belongs to the moment stays,
  and a copy's marks are the copy's (2026-11-27; not in the report —
  found checking the breath key; older than the phase).** A mark is a
  child of its measure that names the note it hangs on, and an edit that
  took the note away left the mark in the file naming nothing: delete to
  rests, a note or a rest entered over a note, a longer neighbour, a
  merge, a measure repeat, a beat repeat, a measure deleted under the far
  end of a span — and a paste or a removed staff, in a case each one's
  own rule missed: nine edits. Rendered, one by one: Verovio draws none
  of them (dynamic, fingering, fermata, breath mark, trill, pedal, chord
  symbol, repeat mark, word, tempo), except a slur or a hairpin with one
  end left — a stray curve or wedge — and a mark that carries a `@tstamp`
  beside the id, drawn at its beat. They were saved for good and no key
  reached them. A tie written on the notes was left half, and is then
  drawn across the rest that took the note's place. And a duplicated
  measure's marks went on naming the ORIGINAL's notes — drawn there
  twice, missing from the copy. None of this is in the campaign's 43
  files (read: no mark names a missing note). Now every edit runs through
  one more pass (`WithNothingStranded`, core's new `stranded.ts`), in the
  same undo step and before the accidentals are read, and the user set
  its rule the same day — first "carry over what belongs to the moment
  … and drop what belongs to the note (fingering, slur, ornament)",
  then, asked about the kinds that left unnamed, "ok for all the mark,
  the important thing is being consistent". ONE rule, then:
  - about the NOTE, and gone with it: a fingering, an ornament (trill,
    mordent, turn, arpeggio), and what joins two notes — a slur, a
    `<tie>`, a voice-leading `<line>`;
  - of the MOMENT, every other kind, whoever wrote it: a dynamic, a
    hairpin, a pedal mark, a fermata, a breath mark, a chord symbol, a
    repeat mark, a word, a tempo, and whatever else a file from elsewhere
    hung on a note. It is hung on the event that now STARTS where the
    note started, in the same voice of the same measure — the rest a
    Delete left, the note typed over the old one — each dead anchor on
    its own heir. A pitch corrected by retyping keeps its dynamic, its
    fermata and its hairpin; nothing the editor cannot write back is lost
    to an edit of the note under it. When nothing starts at that moment
    any more (a longer neighbour covers it, a measure repeat stands
    there, the measure is gone) the mark goes with the note;
  - the tie half comes off the neighbour, and a note no longer held from
    another keeps its pitch with its sign written;
  - only what the edit itself stranded is touched: a file that came with
    a mark naming nothing keeps it (a repair on request: below);
  - a mark left standing on a rest comes off there by its own key: the
    breath key, which writes none on a rest, takes off one that stands
    on it; the hairpin and pedal keys ask whether a span stands on a
    selection's own ends before they trim its rests away. Pasting over
    a measure, removing a voice and removing a staff are NOT under this
    rule: they take every mark of what they replace or remove.
  `DuplicateMeasuresCommand` points a copy's references at the copy, and
  leaves behind a mark that reaches out of the copied measures, as copy
  does. WHAT A USER SEES: deleting or retyping a note removes its slur,
  fingering and ornament with it, where before they stopped being drawn
  and stayed in the file; a whole slur goes when the note at EITHER end
  goes; the dynamic, the fermata, the hairpin, the pedal marks and the
  breath mark stay where they were, on the rest or the new note, where
  before they vanished from the page; one undo returns all of it. The
  user's other answers, the same day: the pen's eraser does
  not take a breath mark; a tie over a barline with a measure put between
  its notes is left as written. The guide says all of it (note entry,
  structure). Nothing in the API; its comments on `core.erase` and
  `core.enterNote` say what happens to the note and nothing of its marks,
  and are left alone. Gates: `stranded.test.ts`, 30 cases — 17 of the
  first 20 failed with the pass off, and ten fail with the carry-over
  off; the property pool as the session composes the passes holds, for
  every kind, that nothing which named a note before an edit names
  nothing after it — with the pass off it fails, in the random run and
  for four kinds of the deterministic one (delete to rests, change
  duration, paste, remove staff; the variety document gained a tie); two
  cases for duplicate; `marks-go-with-notes.test.ts` through the session
  and the saved file; `verify-phase5.mjs` on the page — a fingering
  flipped under the five lines by `k`, a breath mark drawn by `y`, and
  Delete taking the note's marks out of the file and off the tile, one
  undo back. Cost, measured again with the carry-over in: 2.1 to 2.4 ms
  an edit on the two largest fixtures (9,140 notes; 313 measures), which
  hold almost no dynamics by id, and 4.0 ms on the quartet with a dynamic
  added to every staff of every measure — beside 3 to 6 for the
  accidentals.
- **A clef inside a measure (2026-11-27; the report's row on 21 pieces;
  the user: the clef select puts it where the caret is).** A clef could
  change only at a barline. Now, with the caret on a measure's first
  note the select changes the measure's clef, as before; on a LATER note
  it writes a `<clef>` just before that note, inside the measure
  (`InlineClefCommand`) — MEI's own form, and what a barline change has
  always written at the end of the measure before; the resolver already
  read one for the measures after. The notes before keep the old clef;
  that note, the rest of the measure and the measures after read the new
  one (`clefInForce`), and the select shows the clef the caret's note is
  under. Asked for the clef in force just before it, the command takes
  the written change away; another clef there replaces it. THIS CHANGES
  THE SELECT for a caret standing mid-measure: until now it changed the
  clef at that measure's start. Around it: auto-beam runs a beam ACROSS
  a clef between two of its notes, where a clef cut the beam in two; a
  note is not lengthened or typed over a clef change (refused, saying
  so), a merge, a triplet and a grace pair across one are refused, a tie
  across one stands; the pen's pitch at a point is read under the clef
  in force at the event it lands on (the API's text already said "the
  clef in force") — the reading itself is tested, the pen's path to it
  was not driven with a pen or on a page; the pen's own clef mark stays
  at the measure, as its text says. Known limit: a clef written in a second voice and one at
  the end of the first — the document's order, not time, decides the
  next measure's clef. Gates: `inline-clef.test.ts`, nine cases;
  `album.test.ts` — the session, and every command aimed at the notes
  around a clef (21 operations on four notes: the measure keeps its
  length and its clef, or the command refuses and leaves nothing);
  `verify-render.mjs` — a clef inside a measure passes the allow-list
  and is drawn; `verify-phase5.mjs` — the select on a page: written
  before the note, drawn in the tile, read by the next measure, taken
  away by the old clef, undone.
- **Every dynamic: a grid on alt+p (2026-11-27; the report's row on 31
  pieces; the user: "alt+p to open a grid selection like the cross for
  notes in the stylus plugin").** The keys wrote p mp mf f and sf sfz
  rinf rfz; the print asked 127 times for fp (60), pp (49), ff (12) and
  sfp (6). alt+p now opens a grid under the marks' target, in either
  mode — two rows of seven: loudness from pp to fff, the pen's range,
  and the attacks fp sfp sf sfz fz rinf rfz. The arrows move the lit
  cell, enter writes it, the dynamic's own letters go to it (f f → ff),
  a click picks, esc or a click on the score leaves. A note carries one
  dynamic: the grid changes the one it has under the same id and on the
  same side, and the cell it already has takes it off
  (`SetDynamCommand`). THIS CHANGES ALT+P: in input mode it wrote a p,
  by a rule with no row in the keymap; it is a pinned binding now
  (`dynamicsGrid`), and the plain `p` cycle still starts at p. alt+f is
  left as it was — an f, in input mode, still with no row. The cells are
  the host's own (the pen's cross is a plugin and stays out of the
  startup bundle). Nothing in the API: the pen's `core.mark` already
  takes a dynamic of one to four letters. Gates: three cases for the
  command and its place in the property pool (53 kinds);
  `verify-phase5.mjs` — the grid opened, walked, typed into, written
  from by enter and by click, the one dynamic changed and taken off, on
  a page; its action read in both modes beside the phase's other keys
  (alt+f too); `verify-render.mjs` — fp, sfp, pp and fz pass the
  allow-list and are drawn.
- **Words: two lanes, a direction below and a tempo word above
  (2026-11-27; the report's row on all 43 pieces, 230 times; the user:
  "a lane for text and tempo words"; `@battuta/api` 1.3.13).** Nothing
  wrote a `<dir>` or a `<tempo>`. Built in the order the plugin contract
  asks: core first (`SetWordsCommand`, `wordsAt` in `words.ts` — a
  direction below its staff, a tempo word above, hung on an event, free
  text; other text changes the one that is there and keeps its other
  attributes, the same text changes nothing, empty text takes it off);
  then the API's two additions, PROPOSED WITH THEIR TEXT AND APPROVED
  BEFORE THEY WERE WRITTEN (the user: "2 ok") — the message
  `core.setWords` and the query `ctx.query.wordsAt`, with `WordsKind`
  re-exported from core as `HarmKind` is; the regenerated
  `api-report.d.ts` shows exactly those; then the plugin,
  `@battuta/plugin-words` (`battuta.words`): two lanes declared in its
  manifest, "directions (below)" and "tempo words (above)", in the lane
  box beside harmony's, no key and no setting, loaded when one is picked.
  A space is a character of the text; Enter commits and advances; the
  box opens on what the event has. `k` flips a direction's or a tempo
  word's side, after the kinds it flipped before. Words are of the
  moment: the note under them deleted or retyped, they stay. NOT in
  this cut: a metronome mark inside a tempo (♩ = 60), a tempo unit other
  than the quarter, a tempo that changes for playback — the score's
  tempo is still the status bar's one number. Gates: `words.test.ts` in
  core and its place in the property pool (54 kinds); the host's
  mapping and query in `host.test.ts`; the plugin's seven cases against
  a real host; the boundary test (the plugin imports the API and nothing
  else; README and BUILDING with their headings); the union keymap
  snapshot unchanged; `verify-render.mjs` — both pass the allow-list
  and are drawn; `verify-phase5.mjs` — the two lanes on a page: listed,
  typed with a space, written, drawn, reopened, changed in place,
  flipped by `k`, left standing on the rest when the note is deleted,
  undone.
- **Cross-staff notes (2026-11-27; the report's row on 16 pieces, 108
  times; the user: "make a cross staff selection and the auto beam key",
  and, of the two commands that could mean, "nothing moves").** A note
  of one hand that the print draws on the other staff could only be
  saved on its own. Now: click the first note to draw across,
  shift-click a note of the OTHER staff, press alt+b. The notes of the
  first note's voice, from it on for as long as the shift-clicked note
  lasts (`crossStaffRun`), are marked with the staff they are drawn on —
  `@staff` on the note or chord, MEI's own way — and the measures are
  beamed again, which joins the group across the staves
  (`CrossStaffCommand`); the same gesture on notes all drawn there
  brings them home. They stay in their voice: the caret, the selection
  and every key treat them as before, and the other staff's own voice is
  not touched. THIS CHANGES ALT+B for a selection that spans two staves:
  until now it auto-beamed those measures. A selection on one staff, or
  the caret alone, still does, for every staff. What follows from the
  one attribute, and was built with it:
  - **accidentals are read on the staff a note is drawn on**
    (`accidentals.ts`, now one pass through a measure's time with a state
    per drawn staff): a note across takes that staff's signs and gives
    it its own, and one typed in its voice is read at home. Sending a
    note across changes no pitch — the pass after every edit writes the
    sign it, or a neighbour on either staff, needs;
  - **what hangs on it names the staff it is drawn on** (the event
    index's `drawnStaffN`; the command, for marks already there): a
    fingering, dynamic or fermata with the voice's staff was set by the
    wrong staff, far from the note (rendered, both ways). A slur between
    a note across and one at home names both staves;
  - a note across that grows into a chord takes where it is drawn to the
    chord; the staff it is drawn on removed, it comes home with its
    marks; pasted on another staff it is drawn the same number of staves
    away, or at home when there is none.
  Not built: one note of a chord across by itself; the pen landing on a
  note across finds it from the voice's staff, not from where it is
  drawn. Gates: `cross-staff.test.ts`, twelve cases — the run, the
  command, the accidentals on both staves, the marks, staff removal,
  paste; the property pool (55 kinds: no untouched note changes pitch,
  with cross-staff edits among every other kind, undone and redone to
  the byte); `album.test.ts` — No. 15's eleventh measure through the
  session; `verify-render.mjs` — a beam across the staves passes the
  allow-list and is drawn; `verify-phase5.mjs` — the gesture on a page:
  the notes drawn among the other staff's lines, still their voice's,
  home again, a one-staff selection still the auto-beam.
- **From the Held list, which the user lifted (2026-11-27: "yes", and
  "ok for the list" of gestures): four of them built.** Each rendered in
  Verovio before it was written, and each a pinned key or an existing
  key on a new kind of selection — two events of DIFFERENT voices, a
  click and a shift-click, which was already how a slur or a hairpin
  crosses staves:
  - **A line from note to note** — a voice-leading line, a glide (three
    pieces; dotted and wavy in the print). Asked for as a `<line>`;
    Verovio (6.2) draws nothing for one — the whole drawing compared
    with and without it is the same — so, the user: "we need to use
    something like `<gliss staff="1" startid="#note-1" endid="#note-2"
    lform="solid" />`, remember that note one need to occurs before
    note 2". shift+L on two selected notes (`CycleLineCommand`): from
    the one that starts first, in any voices or staves, over a barline;
    the key again makes it dotted, then wavy, then removes it (the two
    forms are the print's, and are my addition to "solid"). Two notes
    that start together are refused. It goes when either note goes.
  - **Editorial parentheses** (13 pieces) — `)` puts `enclose="paren"`
    on the target's written accidentals, else on its dynamic
    (`ToggleEncloseCommand`). The key is `)` and not the `(` proposed:
    `(` is the quarter-note key on AZERTY's digit row and a volta number
    on QWERTY. WHAT IT DOES NOT REACH: eleven of the campaign's
    parentheses are around HAIRPINS, and Verovio draws none there, nor
    around a fingering (rendered) — none is written. (Those round
    hairpins got a sign of their own later the same day: the entry on
    the editorial hairpin, below.)
  - **A tie between two voices** (9 times) — `t` on a note and a note
    of its pitch in another voice writes a `<tie>` element from the one
    that starts first (`ToggleVoiceTieCommand`); the pass over the
    accidentals already read one.
  - **One arpeggio through two voices or both staves** (8 pieces) — `w`
    on two chords or notes that start together writes one `<arpeg>`
    naming both (`ToggleArpegAcrossCommand`). The pass that takes a
    mark with its note, and paste, now read a mark's `@plist` too.
  Then, on the user's answers of the same day (PLANNING.md, slice 12):
  - **A barline inside a measure** (2 pieces; "cycle between the
    options") — alt+l is ONE cycle now: the measure's own double and
    final, as always, then with the caret past the measure's first note
    a double and a final barline INSIDE it before that note, then none
    (`CycleBarlinesCommand` over `InlineBarlineCommand`). It is a
    `<barLine>` in the layer on EVERY staff at that moment; where a
    staff is in mid-note there the cycle is the measure's three, and
    says why.
  - **A delayed turn** ("the cycle") — the ornament key's last step
    before off. **An ornament's accidental** — shift+W cycles it on
    the note's trill, mordent or turn: ♯ ♭ ♮ above, then (mordent,
    turn) below (`OrnamentAccidCycleCommand`; a second cycle on the
    shifted key, where putting nine more steps into `w` would have
    been the literal reading).
  - **A fermata over the barline** ("yes") — shift+H on a measure's
    last note: a `<fermata>` on the beat past the last, on no note
    (`BarlineFermataCommand`).
  - **The bracket** ("find a free key … if is documented") — `z` on a
    chord: the whole chord, then its two lowest notes, each next pair
    upward, none (`BracketCycleCommand`). The campaign's brackets are
    VERTICAL — "[" joining two notes under one thumb, 20 times; one
    marking a chord for the other hand — so it is MEI's bracket for
    notes taken together, `<arpeg order="nonarp">`, which Verovio
    draws as a square bracket, and not the horizontal `<bracketSpan>`
    the list first named.
  - **Two dynamics on one note** ("the last to come") — a note has
    one, and the last written replaces it: the pen's dynamic and the
    alt+f of input mode now do what the cycle keys and the grid did
    (the pen's toggle used to write a second one beside it).
  Still to come: a slur or tie into an ending (with the span on one
  note). The ossia has its own entry below. The pinned keymap
  gained `line`, `parentheses`, `ornamentAccid`, `barlineFermata` and
  `bracket`; nothing in the API (its text for a dynamic — "the same
  mark again takes it away" — still holds). Gates: core cases for each
  (`signs.test.ts`, 16) and their places in the property pool (64
  kinds);
  `verify-render.mjs` — a dotted line across the staves, parentheses
  round an accidental and a dynamic, a tie between voices and an
  arpeggio through both staves pass the allow-list and are drawn;
  `verify-phase5.mjs` — the line on a page through its three forms, the
  refusal, the parentheses drawn, and both keys' actions in both modes.
- **The ossia (2026-11-27; from the Held list — No. 14 prints one; the
  user's design, answer by answer).** "The `<ossia>` tag exist in mei you
  can also add the `<oLayer>` … it cannot exist in page view and we need
  a way to switch the measure in the editor view"; "per staff and per
  measure … draw like in little in the top of the measure is replacing
  and replaced when clicked"; "add ossia to the voices context select";
  "for the whole staff". Two facts set how it is built. MEI's form for an
  alternative on the same staff holds BOTH texts inside the wrapper —
  `<staff><ossia><oLayer>…</oLayer><layer>…</layer></ossia></staff>` (read
  from a fetched summary of the 5.1 guidelines, not from validating a
  file). And Verovio (6.2), given that, draws NOTHING of the staff,
  neither text (rendered once). So the ossia is in the FILE as MEI writes
  it, and in the editor it is held BESIDE the document, never in it
  (`score.ossias`, taken out when a score is built and put back for the
  save by `withOssias`): every command, the tiles, the page view,
  playback and the exports go on meeting the main text and nothing
  else, and no existing code had to learn to look through a wrapper.
  Three commands (`ossia.ts`): MAKE — from the voices box, a copy of the
  staff's voices under ids of its own, to change after a swap; SWAP —
  the click on the small one, or the voices box: the alternative and the
  main text change places, each with the marks that hang wholly on its
  notes, and the ossia is then the text every key works on; REMOVE —
  the held one is dropped. The small drawing at the top of the tile is
  a second, small render of that one staff with the alternative in the
  main text's place (`synthesizeOssiaTile`). A text that is set aside
  is tied to nothing outside its measure: a tie or a slur across the
  barline comes off it, and off its neighbour, and is not put back by
  swapping back (undo does). Limits, said in the guide: a copied or
  duplicated measure does not take its ossia, and a paste over the
  measure replaces it without a word; the small drawing sits at the
  tile's top left whichever staff it is for; the other
  valid form (`<ossia>` in the measure, `<oStaff>` beside `<staff>`) is
  left as it comes, and its staff was never visible to this editor.
  Gates: `ossia.test.ts` in core, thirteen cases — a file's ossia lifted,
  saved as it came and read back the same; made, removed, swapped, with
  the marks; an edit of the swapped-in text; the sounding accidentals of
  what comes in; the small drawing; the property pool, whose snapshot is
  now the document AS SAVED, so making, swapping and dropping an ossia
  among every other kind (65) is undone and redone to the byte there
  too; through the session: a reload, and EVERY EDIT THE SESSION OFFERS
  aimed at a measure that has one, held and swapped in (26 operations:
  it is still the measure's unless the staff is replaced or removed, and
  undo gives the file back) — found on the way: a swap must move the
  SAME layer elements, or a later command changes the held text and its
  undo does not; `verify-phase5.mjs`
  — on a page: made from the voices box, drawn small, swapped by a
  click, typed into, absent from the page view, swapped back, removed,
  undone.
- **A repair for marks that name no note (2026-11-27; the user: yes).**
  The pass above takes only what an edit of its own strands, so a file
  that CAME with such marks — another program's export, or a score saved
  by battuta before that pass — keeps them. The battuta menu has
  **remove marks that name no note**, beside "regenerate ids"
  (`RemoveStrandedMarksCommand`): one undo step, a count in the notice,
  never run by itself on open. A mark that also stands on a beat
  (`@tstamp`, `@tstamp2`) is on the page: it keeps its beat and only
  loses the dead reference. In the property pool (52 kinds; the variety
  document gained a mark that names no note), `stranded.test.ts`, and
  `verify-phase5.mjs` — the menu entry pressed on a page, on a sound
  score (it says so, and leaves nothing to undo) and on one given such a
  mark.
- **The shortcut editor asks before it takes a key (2026-11-27; the
  user: "a warning asking if they really want to unbind the current key
  capability").** A key pressed for an action that another action already
  answers was taken without a word, and the EARLIER rule went on
  answering it. Now the editor names what the key does and asks: yes
  gives the key to the new action and takes it from the other, which
  keeps its other keys or shows "no key"; no leaves both. An action
  with no key answers none and is saved that way per layout
  (`bindingClashes`, five unit cases; `verify-phase5.mjs` — asked, left,
  taken, routed, reset). WHAT IT CANNOT SEE: a binding with no row in
  the keymap (alt+f, the *f* of input mode) — and a rebind stored before
  this release onto `j`, `u`, `k` or `y`, which now shares its key with a
  new action: both rows show amber in the editor, as shared keys always
  did, and nothing asks. AND WHAT FOLLOWS FROM "NO KEY": the on-screen
  keyboard makes its buttons from the rows that have a key, so an action
  left with none has no button there either (probed: nothing breaks, the
  button is gone).
- **On a tablet the new actions had no name, and two pickers could not
  be answered (2026-11-27; the user, to a hand checklist written as key
  chords: "you know that we don't have a real keyboard in the tablet ?
  most of your test involve keyboard shortcuts, that not exist in our
  virtual keyboard").** Looked at, not assumed: the on-screen keyboard
  makes one button for every row of the keymap, so each of the phase's
  eighteen actions was on the panel — reading `u`, `j`, `J`, `s`, `t`,
  `k`, `K`, `y`, `q`, `L`, `)`, `W`, `H`, `z`, `p`, `M`, `c`, `l`. A
  button's caption falls back to the key it is bound to, the plugin's
  table of captions had not been touched all phase, and its tests held
  that an action is REACHABLE, never that it is named. Now each has a
  caption in the panel's own shorthand (hide rest, respell, note 8va,
  open slur, open tie, flip ↕, fing row, breath ’, - - -, line, ( ),
  orn ♯♭, 𝄐 barline, bracket [, dyn grid, after-note, pickup, barline),
  and `test/keys.test.ts` fails on any button — generated, or reached by
  a latch — that reads as its key (seen to fail on all eighteen).
  And the pickers: while one is open the panel's buttons do nothing (a
  modal stops every action run by id), so a picker that listened only
  to keys could not be answered without a keyboard — "which note of the
  chord?" for an accidental and for the respell key (there since the
  picker was made), and this phase's one-note-by-an-octave. Both are
  rows of buttons now: a tap on the note answers; the octave picker has
  "↑ 8va", "↓ 8va" and "done"; a tap outside closes either. The keys
  work as before.
  STILL NOT POSSIBLE BY TOUCH: the gestures that begin with a click and
  a shift-click on two notes of different staves or voices — cross-staff
  notes, a tie between voices, an arpeggio through voices, a line from
  note to note. The panel's shift latch is the plugin's and a tap does
  not see it.
  The apps were rebuilt and installed again on both tablets (the
  Galaxy's eighteen captions read from the running app), and the hand
  checks — written as taps this time — were the user's: "I tested and
  they are working, I thing we are good" (2026-11-27).
- **The tablets, once, at the end of the phase's fixes (2026-11-27; the
  user: "the tablet and the ipad are connected").** Debug builds of the
  working tree, installed OVER the apps that were there (never
  uninstalled: the user's scores live in them).
  **Galaxy Tab S8 Ultra:** `spikes/verify-android.mjs`, 25 of 25 — the
  stored session lists the tabs it listed before, the run's score is
  removed. Then, read-only over the same socket: the WebView fetched
  `core-rare` (14 ms) and a late-loaded command answered — the part of
  core that loads after startup arrives in the shell — with the open
  document at undo depth 0.
  **iPad Air 11" (M4):** launched on in-memory storage
  (`BATTUTA_EPHEMERAL_STORAGE` through `devicectl`: a blank
  `untitled-1`, 4 tiles), `shell.log`: tiles rendered, granita 13 of
  13, `probe10` policy, files, loader and engraving ok (0 things off
  the allow-list), no line that is not the probe's; then a normal
  launch, the user's own session back (7 tiles) and the same lines.
  NOT SEEN on the iPad: that the late-loaded commands arrive — nothing
  there evaluates in the page from the Mac, and a failed load is caught
  without a log line; it is the first item of the hand checklist. NOT
  SEEN on either: what only a hand shows — the tempo's note in page
  view, the on-screen panel's new keys, the grid's third row by tap,
  the chord-note picker by touch, a pen pedal under the lower staff,
  the soft keyboard's `=`. Those are the user's, from the checklist in
  the hand-over.
- **The last rows of the campaign's table (2026-11-27; the user, to the
  list of what was left: "Great you can continue the 4 item then tell me
  to plug the tablet for testing" — read as items 1 to 4 of that list,
  and said so before building).** Each form rendered in Verovio first.
  - **The tempo's note value** (19 pieces: "M.M. is given as a half note
    = 66 … entered as 132"). The tempo box takes the print's unit before
    the number, named as MEI names a duration: `2=66` a half, `4.=54` a
    dotted quarter, `8=96` an eighth; a number alone is quarters, as
    before. In the file the score definition gets `@mm`, `@mm.unit` and
    `@mm.dots` beside `@midi.bpm`, which holds the same speed in
    quarters — so playback, the MIDI export and a plugin's
    `document.tempo` are unchanged (measured: Verovio takes `@midi.bpm`
    where both stand, and counts a dotted unit wrongly from `@mm` alone).
    The page view prints the unit with the music font's metronome note
    (`<rend fontfam="smufl">`); a plain quarter is the ♩ it was. That
    `scoreDef` takes the three `@mm` attributes is from memory of the MEI
    5 schema and from Verovio reading them there — not checked against
    the schema itself.
  - **A pedal sign stands under the lower staff of a brace** (3 pieces:
    pedals entered on right-hand notes, where they sit in time, were
    drawn under the upper staff). New signs take the brace's lowest
    staff as their `@staff`, whichever hand's note they are written on
    (`staffForMark`), and everything that rewrites a mark's staff from
    its note asks the same rule, so an edit does not move the sign back:
    the pass that runs with every edit, paste, the cross-staff command;
    and removing the lower staff sends the sign to its note's staff
    where it would have been thrown away with the staff. Signs already
    in a file are left where they are.
  - **Fingers in a row** (12 times, 4 pieces: "131" over a mordent, one
    finger for each note of the ornament; a stack cannot hold a finger
    twice). shift+K turns the note's stacked fingerings into a row — ONE
    `<fing>` whose text is the fingers in order, which Verovio draws as
    that text — and a row back into a stack (`FingerRowCommand`). Once a
    note has a row, the key that adds a finger (alt+shift+1…5) writes at
    the row's end, and may repeat one: "131" is 1, add 3, shift+K, add
    1. Setting a finger (alt+1…5) replaces a row like anything else; a
    change of finger is refused on one by what it reads.
  - **A small note after a note** (six, No. 33: the close of a trill at
    a measure's end, where the grace key has no note to lean on).
    shift+M on two neighbouring notes makes the SECOND a small note
    after the first: plain → slashed → a note again; its time goes to
    the nearest note before it that is not small, and comes back
    (`AfterGraceCommand`). The two are neighbours in their VOICE,
    whatever beam either stands in — the campaign's case is two beamed
    small notes after a note outside their beam, built from the last
    pair backwards (the first cut asked for one parent, and would have
    refused exactly that; found by the review, before the hand-over). `grace="unacc"` in the file — MEI's grace
    that takes its time from the note before — drawn by Verovio before
    the barline when nothing follows (rendered).
  - **One note of a chord by an octave** (the report's bug 7, its last
    part). shift+J on a chord opens a small picker: ←/→, the note's
    letter or its number choose the note, ↑/↓ move it, each press one
    undo step (`ChordNoteOctaveCommand`). The note keeps its sound: it
    goes through the accidentals pass as a note that moved, so its sign
    is written where the new octave has none. Refused where the chord
    already has that note.
  - **A subtitle** (5 pieces). Beside the title box is a second one;
    Enter in either writes both as one step. In the file a second
    `<title type="subordinate">` in the title statement, which the page
    view's header prints under the title (rendered, and seen in the
    editor). `SetTitleCommand` takes it as an optional third argument:
    left out, a file's subtitle is not touched.
  - **A direction's dashed line**, "cresc. - - -" (4 times, 3 pieces).
    The words first, in the direction lane; then `q` with a run selected
    from their note to where the line ends writes `extender="true"` and
    `endid` on the same `<dir>` (`DirExtenderCommand`). The same
    selection again takes the line off, another end moves it. Tiles
    learned the span: the tile it starts in draws the words and the line
    to its edge, a tile it ends in the dashes alone — the words are
    printed once. If the note the line ends on goes with nothing in its
    place, the line goes and the words stay. A line shorter than its
    words gets no dash from Verovio. A TEMPO word has none at all —
    Verovio draws no line for `<tempo>` (rendered) — and is refused with
    the way round it.
  NOT BUILT, each for a reason:
  - *One note of a chord on the other staff.* Verovio draws it
    (rendered). The pass that keeps every pitch reads one drawn staff
    for a whole chord; a chord split over two staves needs it per note,
    and that pass is not one to bend at the end of a phase.
  - *A tempo that changes inside a piece* (2 times, 1 piece). The file
    form is known and plays: a `<tempo midi.bpm>` in mid-score changes
    the timemap (measured). It needs a gesture of its own — the header's
    tempo box must keep meaning the score's tempo wherever the caret is
    — and that is the user's to choose.
  - *Dedications and footnote text* (the rest of two rows, 21 times).
    They need an encoded page header and a page footer, which change
    every score's page; rendered, and brought back as a question. A
    footnote's MARKER is a direction and can be written today.
  Six new rows in the keymap (`fingerRow` shift+K, `afterNote` shift+M,
  `chordNoteOctave` shift+J, `extender` q, with `openSlur` and `openTie`
  from the entry below), none taken from another action — the
  key-action gate runs thirty-nine presses in both modes. ONE WAS, for
  an hour: the dashed line was first put on plain `l`, which is the
  lyrics plugin's key. Nothing in the editor's own tests saw it — a
  plugin's key is not a row of the host's keymap, so the pinned keymap
  and the clash check are blind to it; the lyrics page check, in the
  full run before the hand-over, failed on its first press. The key is
  `q` now, and `keymap.test.ts` holds every key a built-in plugin
  contributes against every row of both default layouts (seen to fail
  with the row back on `l`). No change to
  `@battuta/api`. Initial chunk 484.1 kB of 500; the commands are in the
  part that loads after startup (44 kB).
  Gates: `tempo-mark.test.ts` (7), `signs.test.ts` (fingers in a row, a
  small note after a note, one chord note — 11 more), `alone.test.ts`
  (the pedal's staff, the dashed line, a measure with a grace note — 11
  more; the pedal's three rules each seen to fail with their line off —
  the other tests of this entry were written with their code),
  `album.test.ts` (the tempo's value and the subtitle through the
  session), the property pool's kinds 70–73, `rare-absent.test.ts`,
  `verify-phase5.mjs` 7h17 and 7z on a page, and all of it in
  `verify-render.mjs`'s fixture, where the tempo's note is checked to
  survive the drawing filter.
- **Spans on one note: a hairpin or a swell, a pedal sign, a slur or a
  tie open at one end (2026-11-27; the report's bug 12 and three rows of
  its table — 65, 16 and 13 times).** Until now each of them needed two
  events. The design was rendered in Verovio and put to the user as one
  rule with three decisions; the answer was "Ok so what is left to do ?",
  which I read as a yes and said so before building; the user's next
  word, with that reading before them, was "continue".
  - **A hairpin under one note** — the dynamics grid (alt+p) has a third
    row, `<` `>` `<>`: a crescendo or a decrescendo from the note to
    where it ends, or a swell that turns at its middle. Typed as they
    look, or clicked; the one the note has is framed and comes off when
    picked again. In the file a hairpin with `startid` and a `tstamp2`
    inside its measure; the swell is two, the second from a beat with no
    note of its own (`HairpinAloneCommand`, `swell.ts`). What removes,
    copies or turns the first half takes the second: the grid, `k`, the
    pass that runs with every edit, remove voice, copy and paste.
  - **The pedal on one note** — shift+P cycles Ped. → ✱Ped. → ✱ → none
    (`PedalSignCommand`): a "Ped." with no printed release, the print's
    "Ped. Ped.", the change on one chord as ONE sign (`dir="bounce"`,
    drawn side by side — two signs on one note are drawn one above the
    other, the campaign's "extra ✱", and one press there makes them the
    change). The run key knows the change now: a pedal with one at an
    end is taken away leaving the half that is the neighbour's; and a
    Ped. that stands alone gets its release from a run selected from it,
    where before the key would have removed it.
  - **A slur or a tie open at one end** — alt+s, alt+t on one note
    (`OpenArcCommand`): out to the measure's barline, then in from it,
    then none. The arcs at a repeat and at an ending. The barline's beat
    is counted from what the measure holds. NOT the true link: a tie
    from before the first ending to the note in the second is drawn by
    Verovio across the whole first ending (rendered, in either measure);
    so the file does not say where an arc comes from, the player strikes
    the note again, and its accidental is printed when it needs one.
  - **A measure cut short takes its beats with it** — these marks live
    in pickups and short endings, and the guide has the notes entered
    first and the measure cut afterwards (alt+c). `ShortMeasureCommand`
    left a mark's beat where it was: a hairpin on an upbeat ended after
    its measure did, and — a defect of slice 12, found here — a fermata
    over a barline that had moved could no longer be reached by its key
    (the key looked for it on the new beat and wrote a second one). Now
    time taken from a measure's start moves every beat of its marks back
    by as much, and time given back moves them on; a measure cut or
    filled at its end moves its barline, and an arc out of a note and a
    fermata over the barline go with it (a hairpin under the last note
    ends where the note does, wherever the barline is).
  LIMITS: the hairpin keeps its end when the NOTE's length is changed
  afterwards; an open arc stays in its measure, one per kind on a note;
  no release by time. The pen's eraser takes neither a hairpin nor a
  pedal sign (it never did: it removes the marks that stand on one note
  by themselves), so it cannot leave half a swell. An ossia swapped in
  sets a swell aside whole with its text. NOT BUILT, and not in what the user saw: `)` on a
  one-note hairpin; the run key making a change out of a stacked release
  and Ped. by itself. Two new rows in the keymap (`openSlur`, `openTie`),
  none taken from another action (the key-action gate, both modes). No
  change to `@battuta/api`. Initial chunk 475.0 kB of 500; the commands
  are in the part that loads after startup (37 kB).
  Gates: `alone.test.ts` (31 — the swell's handling and the cut's
  re-timing seen to fail with each of seven lines switched off; the open
  arcs' tests were written with their code, not seen to fail first), the
  property pool's kinds 67–69,
  `rare-absent.test.ts`, `verify-phase5.mjs` 7h14–7h16 on a page and the
  render gate's fixture.
- **An editorial hairpin is a dashed one (2026-11-27; the user: "we can
  use the classical lform="dashed" or add two dir surrronding the
  hairpin ?", then "ok that works for me").** Eleven of the campaign's
  editorial parentheses are round hairpins, and Verovio 6.2 draws none
  there (`enclose` on a hairpin is read and ignored). Both of the
  user's ways were rendered before either was built. `lform="dashed"`:
  drawn dashed (`dotted` too). Two `<dir>` "(" and ")" at the hairpin's
  ends: they land on a line BELOW the hairpin; put on its line with
  `vgrp`, the hairpin has to be a note shorter at each end to leave
  them room. Two `<dynam>` reading "(" and ")": that draws well —
  Verovio fits a hairpin between two dynamics — but the file then says
  the notes have dynamics they do not have, and it takes the note's one
  dynamic. BUILT: the dashed one. `)` with a hairpin selected from end
  to end — the selection that makes one, in either order — writes
  `lform="dashed"` on it, and the same again takes it off
  (`EditorialHairpinCommand`, in the part of core that loads after
  startup); on one note the key is what it was, and its refusal now
  names this gesture. A file's own `lform`: "solid" counts as none, any
  other value is taken for the editor's and comes off. The hairpin key
  keeps the dash when it turns a crescendo into a decrescendo. Over a
  barline every measure's tile draws it dashed, the one that only
  continues it too. WHAT THIS IS NOT: the print's sign. The print has
  parentheses; the transcription has the other convention for the same
  thing. A run selected with NO hairpin on its ends is as before: the
  key acts on the caret's note. Gates: `signs.test.ts` (7, seen to
  fail), the property pool's 66th kind — the varied document got a
  hairpin for it — `album.test.ts`, `rare-absent.test.ts`,
  `verify-phase5.mjs` 7h13 on a page (a hairpin over a barline: both
  tiles and the page view dashed, the selection made backwards, the
  round undone) and a dashed hairpin in `verify-render.mjs`'s fixture.
- **The commands few sessions run load after startup (2026-11-27; the
  user: "lazy load please").** With the phase's last features in, the
  initial chunk stood at 497.0 kB of its 500. Asked whether to raise
  the ceiling again or to load the rarely used commands lazily, the user
  chose the second. Core has a second entry, `@battuta/core/rare`
  (`rare.ts`, with `"sideEffects": false` on the package so a bundler
  can drop from the main entry what nothing imports by name): the
  ossia's three commands and its small drawing, cross-staff notes, the
  bracket, a line from note to note, a tie and an arpeggio between
  voices, an ornament's accidental, a fermata over a barline, the
  barline key's cycle and a barline inside a measure, a clef inside a
  measure, editorial parentheses, the repair for marks that name no
  note. Three of those classes sat inside files the editor always loads
  and were moved (`ToggleEncloseCommand` and `InlineClefCommand` into
  `signs.ts`, `RemoveStrandedMarksCommand` into `repair.ts`); everything
  is still exported from the main entry too. The editor reaches them
  through `src/rare.ts` — a dynamic import, so they are a chunk of their
  own, `core-rare`, 30 kB — which the App asks for as soon as it has
  mounted; the session's methods stay synchronous, one call and one undo
  step, and a key pressed in the instant before the chunk arrives is
  refused with a notice that says so — refused, not kept to run later:
  by then the caret may be somewhere else. RESULT: the initial chunk is
  469.3 kB (480,530 bytes) of the 500 kB the user set. The ceiling stays
  there: it was lowered to 480 by `budget.json`'s own rule ("lower it
  when a slice moves code out") and put back the same day at the user's
  word ("why reduce the budget if there still so much work ?") — the
  phase has more to come.
  NOT ON THAT PATH: the measure's own barline. Alt+l with the caret on
  the measure's first note, or with a block, runs the command it ran
  before the Album and waits for nothing; only with the caret past the
  first note, where the cycle goes on to a barline inside the measure,
  is it one of those commands.
  WHEN THE CHUNK DOES NOT COME: the load never rejects (nothing is
  thrown at the page). A key that needs it then says the command could
  not be loaded — not "still loading", which would never come true —
  asks for the chunk again, and says to save and reload. That last part
  is there because asking again does not always help: Chromium keeps a
  module that failed to load for as long as the page lives and sends no
  second request (seen on the page). The rest of the editor does not
  depend on the chunk.
  Gates: the budget check fails when the `core-rare` chunk is reachable
  statically from the entry; `rare-split.test.ts` fails, without a
  build, when a file of the editor imports one of those commands by name
  (seen to fail on one); the editor's tests put the commands in place
  before they run (`test/setup.ts`), and `rare-absent.test.ts` is the
  one file that takes them away again — every session method that needs
  them refuses and leaves the same file and no undo step (the list is
  checked against `session.ts`), the measure's own barline does not
  wait, a failed load says so and a second try can bring them; every
  page check passes with the chunk loaded as the App loads it; and a new
  `spikes/verify-rare.mjs` runs the BUILT editor, 15 checks: `index.html`
  names no such chunk and the editor asks for it once by itself; with
  the request HELD, a score that has an ossia opens and draws without
  the small drawing and without an error, shift+H is refused and leaves
  the tab clean, alt+l on the first note works, and on release the small
  drawing appears and the key works; with the request FAILED, the notice
  above, no page error, and the measure's own barline still works. That
  script is not in `test.yml`.
- **The bundle's ceiling is 500 kB (2026-11-27; the user: "I think we
  should raise the bundle to 500kb").** From 450: the phase's own code in
  the editor and in the core it runs on every edit stood at 442.7 kB
  with a clef inside a measure, the dynamics grid, cross-staff notes and
  the words still to come. `budget.json` has the record.
- **Not the editor's: two slurs between the same notes (the report's bug
  10).** The user, 2026-11-26: in the print they are two voices, each with
  its slur, and the transcription had them as chords in one. A slur in
  each of two voices over the same beats stands today (`album.test.ts`).

## 1.3.0 — 2026-11-12 (Phase 11 — The stylus)

The Apple Pencil and the S Pen write on the score — battuta's first native
plugin, in three parts as the user set them out on 2026-10-29. First, notes
with the pen: a cross at the tip, which since 2026-11-12 unfolds into two
rulers, every length across and every step of the staff down, and chords
with the Pencil's squeeze or the S Pen's button. Second, ABC music written
by hand with ML Kit and PencilKit — dropped by the user on 2026-11-01 after
feedback. Third, symbols written by hand and read in the app by **granita**,
a glyph classifier of battuta's own (vibetuned/granita; v10, trained with
the replies of its test shells): accidentals, articulations, the
augmentation dot, fermata, fingerings, ornaments, dynamics, notes, clefs and
the repeat marks, the quarter rest as the eraser, each reading shown as
engraved with a ✓ ✗ and a chooser; and a third mode that draws slurs and
ties. The readings the user confirms are kept on the tablet as a dataset,
train the classifier's last layer on the device and can be shared. Around
it: the score grows at its end as notes are entered and the *Add measure*
plugin's **+** adds a measure by tap, the PDF reference turns a page (⟳),
and *Screencast keys* shows the keys and notes for videos. On iPhone and
iPad battuta now needs **iOS / iPadOS 18**, the floor of the multi-function
Core ML package that lets the classifier train on the device. The plan is
in [PLANNING.md](PLANNING.md) (Phase 11).

The application, the shell, core and the docs carry 1.3.0. `@battuta/api`
has had a line of its own since its 1.3.0 of 2026-10-29 — a patch for
every addition the user approved, 1.3.12 at this release — and the
plugins keep theirs: Stylus 1.4.0, Screencast keys 1.3.0, Add measure
1.0.0 and the rest 1.2.0, each `engines` range at the api it needs.

- **Part 3 planned: handwriting read by granita (2026-11-01).** After the
  user tried v7 of granitanet on both tablets with granita's test shells
  (a notehead on the staff for a real context; the size rule calibrated by
  hand to 3.0 staff spaces per canvas), the plan went into PLANNING.md
  (Phase 11) with the user's decisions: the mode is a status-bar item the
  plugin contributes, cross ↔ handwriting; marks are written through one
  message, `core.mark { eventId, mark }`, a closed union; the model's files
  are copied into `battuta-mobile` and tracked; when the model is unsure a
  chooser of its top three is tapped with the pen; and the heuristics the
  model cannot learn (the augmentation dot right of a note, accidentals
  left of one, fingerings and dynamics never inside the staff, clefs and
  rests only inside it) run over its top five. The user approved the API
  1.3.5 ceiling: `StylusScorePoint` with the staff, the measure and the
  nearest notehead in page px, `ctx.stylus.at(x, y)`, `ctx.stylus.recognize`
  with the native side building granita's vector, and `core.mark`.
- **API 1.3.5: the symbol's context, the classifier and `core.mark`
  (2026-11-01).** The approved ceiling, in full. `StylusScorePoint` gains
  `staff { space, middleY }` (from the staff's lines), `measure { left,
  right }` (where its lines begin and end) and `nearestNote` (the notehead
  within 8 staff spaces, a chord's note its own, with its head's centre),
  all in page px; `ctx.stylus.at(x, y)` reads any page point the way the
  events' `at` are read (null before the service has loaded — the first
  `capture` or `on` loads it); `ctx.stylus.recognize({ strokes, staffSpace,
  context })` sends a symbol to the shell's `stylus_recognize` and answers
  the classes by confidence (the shell's half comes with the model, M2).
  `core.mark { eventId, mark }` puts one of the keyboard's marks on an
  event through the same commands the keys use — accidental, articulation,
  dot (the session's in-place re-entry), fermata, dynamic, fingering, a
  pedal from the event to `endId` (the core refuses a pedal on one event:
  "a pedal needs two different events", as the keyboard's spans a
  selection — the one shape the approved list did not spell out), a clef at
  the event's measure and staff (G on the second line, F on the fourth, C
  on the third), a rest entered over the event — each checked at
  the door and copied, one undo step, the caret going to the event
  (`writtenBy`). `core.enterNote`'s command is now the same `EntryCommand`
  as the rest's.
- **M3: handwriting in the stylus plugin (2026-11-01).** A second mode,
  switched by the status-bar item the plugin adds at runtime (✎ cross /
  ✎ hand; a declared item would show on the desktop too) and its one
  command, `battuta.stylus.mode`. In it the strokes that follow each
  other within 600 ms and two staff spaces are one symbol
  (`handwriting.ts`, pure, the plugin keeping the one clock); when the
  clock runs out the symbol's centre and its head are read with
  `ctx.stylus.at`, the place in staff spaces goes with the strokes to
  `ctx.stylus.recognize`, and `rules.ts` — one entry per class of
  granita's sidecar: its name, where it may sit, what it writes — takes
  the first answer by confidence whose place fits: the dot right of a note
  is the augmentation dot and above or below one a staccato, an accidental
  goes on the note to its right, fingerings and dynamics never inside the
  staff, rests and clefs only inside it with a clef at the measure's
  start; a drawn note is `core.enterNote` over the event under its head
  (the end with more of the pen's samples) at that pitch with the class's
  duration, everything else `core.mark`. A label says what was read
  (`sharp · 93 %`, 1.5 s); under 50 %, or with nothing fitting, a chooser
  of the top three appears beside the symbol, tapped with the pen (the
  plugin matches the tap to the buttons' page rectangles, since the pen is
  captured) or a finger. What the editor cannot write yet is a notice:
  the double flat, the ornaments (the editor only cycles them), the pedal
  (it needs the event it ends on), a barline; a whole rest is written as
  a half (one class for both). The plugin is 1.4.0 on `^1.3.5`.
  **Tried by the user on the Galaxy Tab the same evening** (a fingering
  written by hand landed on its note at 94 %), with four findings, each
  fixed: the strokes were invisible — the pen is captured, so the plugin
  now draws them in blue until the symbol is read (an `ink` overlay); the
  chooser was cut off by the next measure — the next tile's layer covers
  what spills right, so the chooser and the label now stay inside the
  symbol's measure, to its left near a barline and no lower than six
  spaces under the staff's middle; the chooser came up too much — what
  is written at 50 % and over now shows a ✓ ✗ for three seconds, ✓ by
  default, ✗ undoing it (the host's `undo` action) and offering the other
  readings; and the heuristics seemed absent — they ran (the fingering
  went through them), but the API's one `nearestNote` picks the wrong
  note when two are close, so the plugin now reads `ctx.stylus.at` just
  left and just right of the symbol too: a dot goes on the note BEFORE it,
  an accidental on the note AFTER it, a mark above or below on the note
  in its column. 40 tests. And (the user, the same hour) the nearest note
  must be measured by its whole engraving, not its head: under a
  stem-down note a mark is near the stem and far from the head, and the
  neighbour with the stem-up head would win. The host now measures the
  distance to the note's box — head, stem and flag; a chord's, for a
  chord's note — and still reports the head's centre, which is what
  granita's context is trained on; `nearestNote`'s documentation says so,
  and the changed meaning is API 1.3.6 (the user had committed 1.3.5 by
  then, so the report script asked for the bump). Then: "I still get
  fingering 2 in the list even if the drawing is in the middle of the
  measure" — the chooser offered the classifier's top three whatever the
  place; now only the readings that belong there are offered, for the
  chooser and for the ✗, and when none belongs a notice names the best
  reading ("nothing that belongs here — read as fingering 2 (61 %)").
  Next morning (2026-11-02), two more from the user: the chooser has a
  last row, *none of these*, that discards the symbol (a tap elsewhere
  still dismisses it, and is a stroke); and the reach within which the
  next stroke joins a symbol is no longer two staff spaces flat but
  proportional to the drawing — half its larger side, at least half a
  space (`marginOf`) — so a staccato written right after one on the next
  note is its own symbol and small glyphs can follow each other quickly,
  while a sharp's four strokes still join. 41 tests.
- **API 1.3.7: the ornaments by name, the mark under the pen and the
  eraser (2026-11-02).** The user's decisions after the class review: the
  arpeggio was missing because `Mark` had no ornament and the core only
  cycled them, so `Mark` gains `{ kind: "ornament", ornament }` — arpeggio,
  trill, mordent and **turn, new to the core** (`OrnamentCycleCommand`
  takes the ornament to go to, off when the event has it, and the `w` key's
  cycle gains the turn after the mordent: the keymap label and the guide
  say so); the quarter rest becomes **the eraser** — rests are what notes
  do not take, so no rest is written by hand — through
  `StylusScorePoint.nearestMark` (the dynamic, fingering, fermata, ornament
  or repeat mark nearest the point, by its engraving, with its id) and
  `core.erase { id }`: a note or chord deleted to rests as the Delete key
  does it (the core's `DeleteToRestsCommand` now names the rests it left,
  for the caret), a mark that stands on its own removed whatever its state
  (the core's new `RemoveControlCommand`); a rest, a pedal and the marks
  that are attributes of their note are refused. Found on the way: the
  pen's `nearestNote` names a chord's note, which the event index does not
  hold, so every `core.mark` on one was refused ("target not found") — the
  host now resolves a chord's note to its chord for the marks that go on
  the event, the accidental staying the note's (`ChordNoteAccidentalCommand`),
  and `core.erase` on it erases the chord. The classes the user is
  dropping from granita — the barline, the pedal, the double flat, `m` and
  `z` alone, every rest but the quarter — left the plugin's table (a
  reading the current model still gives for them is not offered; coda
  classes are coming, with a repeat-mark kind to approve). The eraser's
  target: the mark within two spaces of the symbol's centre and nearer
  than the note's head, else the note in the column when the symbol is in
  the staff or on the head. Core 64 (entry), host 2 new, plugin 44 tests.
- **granita v8 in the shell, API 1.3.8 (2026-11-02).** The user retrained
  granita on the list above as its **battuta variant** (43 classes:
  granita commit 54ea42f, run `battuta_v8_ctx`; `copy-granita.sh` now
  reads `models/battuta`, and no longer exits on a clean working tree) —
  the turn kept, the double sharp and the 32nd and 64th notes out as
  well, and the **repeat marks** in: the coda and segno signs, Fine, D.S.
  and D.C. The model's context changed with it: the nearest note is
  measured by its **body** (head, stem and flag; a chord's as one; without
  accidentals, dots or articulations) and the vector carries the body's
  size, the above/below/left/right flags read against that box within
  half a space. So: `StylusScorePoint.nearestNote` gains the body's `box`
  (the host takes Verovio's `g.notehead` and `g.stem` boxes, the chord's
  for a chord's note — the whole engraving before), `StylusSymbolContext`
  gains `noteW` / `noteH`, the Swift, Kotlin and Rust context code follows
  granita's shells, the debug probe sends the new fields, and `Mark` gains
  `{ kind: "repeatMark", mark }` — coda, To Coda, segno, Fine, D.S., D.C.
  — with the core's `ToggleMarkCommand` setting one by name where the coda
  key cycles (the same again takes it off). The plugin's place rules read
  the body too (a staccato over a stem's end is above its note; "on the
  note" is inside its body), the repeat marks go on the event under them
  above or below the staff, and the table lost the double sharp and the
  short notes. The plugins README gained the rows for the stylus API
  (1.3.0–1.3.8) and `enabledByDefault`, at the user's request. Core 249,
  editor 179, plugin 45, API 21 tests; the initial chunk 398.7 of 400.0 kB.
  **On the tablets, the debug probe over granita's 13 v8 fixtures:** the
  Galaxy Tab 13 of 13 top-1, 20.6 ms per symbol, max |Δ confidence| 0.197
  (the "dot above the staff" fixture, 85 % against PyTorch's 65 %: a 2-px
  blob, where Android's Canvas and Pillow differ by a pixel); the iPad 12
  of 13, 8.9 ms, the **quarter rest read as an arpeggio at 50 %** where
  PyTorch says quarter rest 66 %. A Mac harness built from the plugin's own
  Swift against the IPA's compiled model (the scratchpad's `harness-v8`)
  shows the model is not at fault — on the fixtures' own pixels Core ML
  matches PyTorch within 0.01 on all 13 — and the pixels are: Core
  Graphics draws this zigzag with 91 ink pixels to Pillow's 74 (4 pixels
  far off), and PyTorch itself reads those pixels as an arpeggio at 51 %.
  The rasteriser is granita's iOS one, lifted as is; the user's call. The
  quarter rest being the eraser, real handwriting on the iPad is the test
  that counts.
- **The shells draw like Pillow now (2026-11-02).** The user: "the erase
  has really low score on iPad". Measured against Pillow at the 96-px
  stage with primitives (a line of span 48 at fraction 0.5 maps 1:1 onto
  the canvas), Core Graphics and Android's Canvas draw every stroke
  fatter than granita's `render_strokes`: Pillow's wide line is a polygon
  offset by `(width - 1) / 2` ROUNDED TO WHOLE PIXELS on each axis, so a
  5 px pen is 5 px thick upright and 2.8 px thick at 45°, and its
  `joint="curve"` is a pie slice of radius `width / 2 - 1`; the platform
  canvases, anti-aliasing off, ink every pixel a 5 px stroke touches
  (+14 % ink on the 13 fixtures, +24 % on 87 synthetic shapes) — no
  setting draws the same pixels. So `StrokeRaster.draw` is now a port of
  Pillow's own `Draw.c` in Swift and in Kotlin, no Core Graphics, no
  Canvas: `draw_wide_line`'s polygon, `polygon_generic`'s scan conversion
  (rows from the lowest to the highest vertex inclusive, crossings in
  single precision, each span from the crossing rounded up to the one
  rounded down, its corner-joining quirk included), the joint's pie slice
  on the unrounded points, the dots as ellipses in a box of whole pixels
  (those approximated: the pixels whose centre lies within the box's
  ellipse, a hair in). On the Mac, against Pillow: the primitives differ
  by one pixel in 19 shapes, the synthetic set by none, the fixtures by
  three at 96 px; what is left at 32 px (the sharp, fingering 3) is the
  fixture file's rounded `fraction` — Pillow itself reproduces those two
  only with the exact one. **iPad, the probe over the 13 v8 fixtures: 13
  of 13, max |Δ confidence| 0.018** (0.156 and a miss before), 7.7 ms per
  symbol, the quarter rest at 66 % as PyTorch has it; **the Galaxy Tab:
  13 of 13, max |Δ confidence| 0.017** (0.197 before), 25.6 ms. The same
  port went into granita's two test shells at the user's request, with
  their READMEs and the fixture tests' comments (their pixel guard, the
  user's, unchanged).
- **Slurs and ties by pen, API 1.3.9 (2026-11-02).** The user: a third
  state of the ✎ item that lets the pen draw a line from a note (or
  chord) to another, "a slur if the note is different and a tie if it is
  the same note". So the item cycles cross → hand → **slur**; in that
  mode a stroke landing on a note's body (a space to spare) starts a
  bow, its ink drawn as it goes, and the lift on another note writes it
  at once with handwriting's ✓ ✗ — a tie when the two notes' written
  pitches are the same, accidental included, a slur otherwise — ✗ undoing
  it and offering the other kind. API 1.3.9: `Mark` gains `{ kind: "tie",
  endId }` and `{ kind: "slur", endId }`, and `nearestNote` its written
  `pitch` (the session's new `pitchOf`, a chord's note its own). The host
  orders the pair, so a bow drawn backwards is the same bow; a tie
  between neighbours is the tie key's command, between notes further
  apart the key's chain over the run (every event between a link — the
  core refuses a run with another pitch in it, as it refuses a tie
  between different pitches); a slur is the slur key's command. `bow.ts`
  holds the pure half (the note under the pen, the kind, the stroke into
  a bow); the plugin's `Reading` now carries how a choice is written, the
  rules' way or the bow's. Editor +1 test, plugin 51. The initial chunk
  came to 409,822 bytes, 222 over the 400.0 kB ceiling — the synchronous
  message table again — and the user raised the ceiling to **450 kB**
  (460,800; `budget.json` says why), to look at reducing it later.
  Then, from the user: "we should draw all over the row" — the ink was
  the landing measure's overlay only, so a bow into the next measure
  vanished at the barline. Every stroke event carries its sample's place
  with the tile's frame, so the writing and the bow now keep the page
  origin of every tile the pen crosses (`origins`), and each tile's ink
  layer draws the strokes in its own frame: a bow or a symbol shows all
  over the row, in handwriting too. Plugin 52 tests.
- **The replies and the training on the device, API 1.3.10 (2026-11-02).**
  granita's test shells had proved it first — a reply saved as musicset's
  contribution record, and the model's last layer retrained on the tablet
  from those replies — and the user: "let's start the work in battuta".
  Decided with the user: a reply is **explicit only** — ✓ tapped, a
  chooser's pick, ✗ then a pick; never the silent ✓, never a bow; the
  replies live **in the app's private data** (`stylus/replies.jsonl`
  beside `shell.log` on the iPad, under the app's files on Android; one
  record a line, snake_case: `label`, `writer` — this install's UUID —
  `staff_space`, the `strokes` as the pen gave them with time and
  pressure, the `context`, `fraction`, `predicted`, `device`, `app`,
  `time`) with a **share action**; and the training is **plugin
  commands** — *Stylus: train on my replies*, *reset the training*,
  *share my replies* — each ending in a notice. API 1.3.10:
  `ctx.stylus.reply({ label, strokes, staffSpace, context, read })`,
  `train()` (a `StylusTraining`: replies, buffer, anchors, loss,
  accuracy, drift), `resetTraining()`, `shareReplies()`; `StylusReply`
  and `StylusTraining` — and nothing else. The natives are the shells'
  lifted whole: `Head.swift` / `Head.kt` (the layer, the replay buffer of
  the newest eight a class, the anchors' answers held by their KL, the L2
  anchor, thirty epochs), `Annotations.swift` / `.kt` (the record and the
  file), the loader through the package's `personal` function / the
  tflite's `personal` signature with the layer as inputs and the features
  out, a trained layer saved as `stylus/head.json` and loaded with the
  model from then on. granita's export (commit 2230dde, the same run) and
  its `anchors.json` (152 drawings of the val split, four a class) copied
  by `copy-granita.sh`. **battuta's iOS floor is 18** now, from 15 (the
  user's decision, 2026-11-02): the multi-function Core ML package needs
  it (`MLModelConfiguration.functionName`) — `tauri.ios.conf.json`'s
  `minimumSystemVersion`, which the CLI compiles the plugin's Swift
  against, `project.yml` and the package's floor. The handwriting keeps every
  sample of a symbol (`Writing.samples`) for the reply; the `Reading`
  carries what was written and how to reply. Plugin 55 tests; the
  initial chunk 400.9 kB.
- **The replies in the plugins page, API 1.3.11 (2026-11-02).** The user,
  on trying it: the ✎ item belongs **with the other plugins' buttons**
  (the header, beside 🎹 and the panels' toggles — it was in the status
  bar); a **train button and the replies' numbers in the plugins page**,
  "as plugin settings"; the shells' replies copied onto both tablets to
  test with (70 each, `models/battuta/replies`, into the app's
  `stylus/replies.jsonl`); and a **delete replies** button. API 1.3.11:
  the **`pluginSettings` slot** — an item a plugin adds renders under its
  own row in 🌣 shortcuts → plugins (`<Slot pluginId>` draws one plugin's
  items; a runtime item now remembers its plugin); `ctx.stylus.replies()`
  (a `StylusReplies`: the replies kept, how many the buffer would take,
  the training in use or null); `ctx.stylus.deleteReplies()` — and
  nothing else. The plugin's section: the counts, the layer reading, four
  buttons — train, reset, share, delete replies (it asks first; the layer
  keeps what it learnt until a reset) — the same four commands, and the
  numbers re-read after a reply, a training, a reset or a delete. The
  natives keep the last training beside the layer (`stylus/training.json`)
  so the page shows it after a restart. Plugin 56 tests.
- **Engraved symbols in the label and the chooser (2026-11-02).** The
  user, after the plugins page: "replace the selection text by engraved
  symbols". The label and the chooser now show each reading as it is
  engraved — ♯, 𝅘𝅥, 𝄞, 𝆑𝆑, a quarter note wearing its staccato, a dotted
  quarter for the dot, a digit for a fingering, Fine / D.S. / D.C. bold
  italic — from Unicode's musical symbols in **Noto Music**, which the
  editor already bundles behind the interface font; the mordent and the
  two bows, which Unicode lacks, are drawn (`glyphs.tsx`). The name stays
  on the button's title and in the notices. Checked glyph by glyph in the
  WebView on the Galaxy Tab. No API change; plugin 59 tests.
- **PDF reference: ⟳ turns a page (2026-11-05).** The user: "we need a
  button to be able to rotate the reference considering landscape and
  reversed images". **⟳** in the panel — the strip's toolbar and the
  drawing editor's — turns the page shown a quarter clockwise, **⟳ all**
  every page: the page image itself (a lossless canvas turn, no original
  kept), the annotation files' boxes with it in their own frame, the
  scans and the strip following. The turns are kept with the PDF's
  drawing (`rotations` in `drawing:<name>:<bytes>`) and given back to the
  pages on the next load. A drawing is made on the turned page: a turn
  empties the page's drawn systems, with a word, since every tap is a
  quarter and a system cannot lie on its side. Exported annotations
  describe the pages as turned. A turn re-encodes the page, a second or
  two at 254 dpi on the Galaxy Tab, so turns queue and the buttons wait
  (two taps during a turn netted one quarter at first). No API change;
  pdf-reference +7 tests.
- **The score grows as you write, and a + after the last measure — API
  1.3.12 (2026-11-05).** The user: "the editor will create a new measure
  if a note (midi or keyboard) is input and we are at the end of the score
  … then the plugin will add a gray measure with a + in the middle of the
  staff … to add measure without the need of the keyboard, specially handy
  when writing with the stylus". The editor: a note entered from the
  keyboard or MIDI on the last event of the score appends a measure and
  the caret goes into it (`DocumentSession.advanceAfterEntry`; a voice
  that merely ends before the last measure stays put; the note and the
  measure are two undo steps). The new plugin, **Add measure**
  (`battuta.add-measure`, on by default, woken at startup): a gray measure
  with a + in the middle of the staff after the last tile in edit view,
  drawn at the last tile's staff heights — one button, pressed by a
  finger, a mouse or the pen. API 1.3.12: the overlays point's **`end`**
  tile (`OverlaySpec.end`, `EndOverlayProps { measureCount, width,
  height, staves }`; the host packs it after the last measure, a typical
  tile's width, in the last row — alone in a row it takes the row before
  it) and **`core.appendMeasure`** (a measure after the last, as ⊞+ makes
  one; the caret goes to its rest) — and nothing else. The pen: the shell
  captures it over the whole score, so the host presses, for a pen tap on
  nothing of the score, the button under it that asks for the pen
  (`data-pen-tap`, `PenTap` in `host/stylus.tsx` — not a new host module:
  that is an architecture decision); a plugin never touches the DOM, the
  first draft of this in the stylus plugin failed the boundary test.
  Editor +9 tests (the message, the session's flow, the pen tap), the
  plugin 4.
- **Gradle 9.8, the Android Gradle plugin 9.5 and Kotlin 2.4 (2026-11-12).**
  The user, having moved midi-stroke: "I think we can do the same here".
  The Android project (`src-tauri/gen/android`) takes midi-stroke's
  changes: the Gradle 9.8.2 wrapper (its jar and scripts, the
  distribution's checksum), the plugin 9.5.0 in the root and in
  `buildSrc`, Kotlin's 2.4.10, the Rust build step running through
  Gradle's `ExecOperations` (`project.exec` is gone in Gradle 9),
  `android.builtInKotlin=false` and `android.newDsl=false` while Tauri's
  own Android libraries — and battuta-mobile — still apply the
  `kotlin-android` plugin, the app on Java 8 (the plugin's default became
  11) and `tauri.build.gradle.kts` applied through `file(…)`, which the
  release lint does not follow. battuta-mobile keeps its consumer rules
  (midi-stroke's library dropped a line naming a file it did not have).
  **Found on the way:** the plugin 9.5 brings Kotlin's Gradle plugin
  2.2.10 into `buildSrc`, whose classes win over the root script's, so
  the 2.4.10 asked for there was never loaded, and a 2.2 compiler cannot
  read LiteRT's Kotlin 2.4 metadata (granita's classifier): `buildSrc`
  asks for 2.4.10 too. Gradle 9.8 starts from Android Studio's own Java
  25, which 8.14 refused; the daemon still runs on JDK 21, and the
  comments that said otherwise (`mobile.sh`, `settings.gradle`, the
  README) are corrected. The project needs Android Studio 2026.2.1 or
  later. Debug and release builds pass; the release one is unsigned here,
  without the upload key.
- **The stores for 1.3.0 (2026-11-12).** The user: "you forgot the release
  notes and the screen shots of the cross for the store". The listing
  (`apps/editor/store/listing.md`) gains 1.3.0's notes — Google Play's
  (459 of 500 characters) and the App Store's *What's New*, which says
  iOS and iPadOS 18 — with 1.2.0's kept below, and a bullet in the full
  description for the pen. Then the user: "you cannot mention google play
  or android in the apple store so we should also avoid mentioning the
  apple store or ios devices in the android version" — the bullet had
  named the Apple Pencil and the S Pen in the text both stores share, so
  it is two sentences now, the App Store's (the Apple Pencil on iPad) and
  Google Play's (a stylus such as the S Pen), and the listing states the
  rule. The store answers' device line says iOS / iPadOS 18. `npm run
  store:screenshots` gains a sixth scene on the two tablet sets,
  `06-pen`: the Melodie zoomed in all the way, the pen landing on the
  second measure of the first row, dragged a length longer and two steps
  up, photographed with the pen down and cancelled. A browser has no pen,
  so the script answers the stylus's commands and replays the stroke
  through the shell's `stylus` event, as it stages the folder view's
  list: the cross and its rulers are the app's. Two findings on the way:
  the **end tile was a `.tile`** — the Add measure plugin's **+** — so
  everything counting or finding tiles as measures counted one more (the
  script's transcribe scene waited forever for 38 tiles; five end-to-end
  scripts count `.tile` the same way): it is now `.end-tile`, laid out
  the same. And the **ruler's letters stopped at 13 px**, too small for a
  store image even zoomed in: they now grow with the staff up to 16 px,
  their distance from the column with them.
- **The cross unfolds into rulers (2026-11-12).** The user: the cross was
  covered by the measures around it, as the handwriting's label had been,
  and should become "a smaller cross" that past a threshold "will unfold
  like an unfolded cube or a crossword puzzle", every change with "a note
  of the corresponding length for the x axis and a letter of the pitch for
  the y axis". The touch now shows a small cross and the ghost notehead;
  past 12 px of drag (`UNFOLD_PX`, the gesture's new `unfolded`) it opens
  into two rulers that cross like a crossword's words: across, above the
  staff, a cell for every length engraved in Noto Music, one drag step
  apart, so each sits where the pen chooses it; down the landing's column,
  a letter for every step of the staff at its height, the lines' letters
  left and the spaces' right, sized to the staff. The choice is lit in
  both, the pitch with its octave, and pulses at every change; a chord
  gets the letters only. A first version opened into five cells showing
  the next step each way; the user meant a ruler. A ruler is wider than a
  measure and each tile's frame clips what spills, so the overlap's fix is
  that every tile of the landing's row draws its own part: the plugin
  reads where each tile starts when the pen lands (`ctx.stylus.at` along
  the reach) and lays the rulers out in the row's coordinates. Checked in
  Chrome on the Mac over a row of clipped measures; plugin 75 tests.
- **granita v10 in the shell (2026-11-12).** The user retrained granita's
  battuta variant with the 140 replies the test shells recorded (run
  `battuta_v10_replies_ctx`, granita commit b6f4a5a); `copy-granita.sh`
  copied it. The classes, the input, the context and the tflite's names
  are v8's, so no code changed for the model itself. granita's notes asked
  for the Core ML package, exported on Linux, to be checked on a Mac: on
  the fixtures it gives PyTorch's top-1 13 of 13, the logits within 0.036
  on both functions, on the CPU and on every compute unit (fp16; granita's
  bar is 0.1). **A trained layer belongs to its model**: a layer trained
  on v8's features reads wrong on v10's, and the sidecar names every
  release alike, so the natives keep beside the layer the release it was
  trained for (`stylus/head.model`, a fingerprint of the release's own
  last layer) and forget a layer trained for another one when the model
  loads. The replies stay: *Stylus: train on my replies* again.
- **M2: granita in the shell (2026-11-01).** `plugins/battuta-mobile`
  carries granita's released model, copied by
  `scripts/copy-granita.sh <granita checkout>` and named in
  `granita/VERSION` (granitanet v7, granita commit 80f50d6): the Core ML
  package in `ios/Resources`, which the iOS project compiles into the app
  (`gen/apple/project.yml`, regenerated), the LiteRT model and the sidecar
  in `android/src/main/assets` (stored uncompressed, `noCompress` in the
  app's Gradle), and `granita/fixtures.json`. The Swift and Kotlin
  `StrokeRaster`, `SymbolContext` and `GranitaModel` are granita's test
  shells' (3.0 staff spaces fill the canvas; the vector built natively from
  the raw facts); `stylusRecognize` runs them on a queue of its own, the
  model loaded on the first symbol; the shell's `stylus_recognize` command
  answers `ctx.stylus.recognize`. Android's build moved to Kotlin 2.3.21
  (LiteRT 2.3.2's API carries Kotlin 2.4 metadata, which the 1.9.25
  compiler refuses) and the app's `kotlinOptions` to the `compilerOptions`
  DSL. Debug builds run the fixtures through the real path once the page
  is up, a line per symbol to `shell.log` and logcat: on the Galaxy Tab
  S8 Ultra, 13 of 13 classes agree with PyTorch, the confidences within
  0.047, 22 ms per symbol with the model's load in the first — while the
  tablet's screen is on; dozing, the WebView suspends the page's timers and
  no probe fires. The iPad build succeeded (the model and sidecar in the
  bundle) but `devicectl device install` hung three times that evening,
  as it had earlier in the day (CoreDevice on the Mac, the device listed
  as connected; the installs that worked took seconds), and the simulator
  build wants the iOS 27.2 simulator runtime, not installed; so the iOS
  half was checked on the Mac instead: the plugin's three Swift files
  compiled unchanged with a 40-line harness, against the `.mlmodelc` from
  the iPad app bundle and the same fixtures — 13 of 13, the confidences
  within 0.093 (Core Graphics draws a wide line less like Pillow than
  Android's Canvas), 0.5 ms per symbol on the CPU, as the plugin runs it.
- **The bundle ceiling raised to 400 kB (2026-11-01), the user's
  decision.** `core.mark`'s mapping sits in the host's synchronous
  message-to-command table, which cannot load lazily: the main bundle
  measured 395.2 kB against the 392 kB ceiling of 2026-10-29. The user
  chose 400 kB over 396, leaving room for the next host-side slice; the
  plugin and the stylus service stay lazy. `budget.json` says the same.
- **Native capture first, in 1.3.0 (2026-10-29).** The user's choices: the
  shell's native code captures the stylus and hands it to the core, rather
  than the page reading pen pointer events; and it ships in 1.3.0, after
  1.2.0's store release. The native code lives in the shell's
  `battuta-mobile` crate. Plugins stay TypeScript and will reach the stylus
  through `@battuta/api` 1.3.0 (`ctx.stylus`, still to be designed with
  the user).
- **The pen writes, fingers scroll (2026-10-29).** The user's rule: while
  capture is on, every stylus touch is battuta's and the page never sees
  the pen; fingers still scroll, zoom and tap. A probe on both reference
  tablets (iPad Air M4 with an Apple Pencil Pro, Galaxy Tab S8 Ultra with
  an S Pen) showed why the capture has to be native. On Android the
  WebView turned a drawn line into a scroll after 57 ms and a long press
  into a context menu, and gave the page about 100 samples a second
  against the pen's 575. The Pencil's roll and squeeze, the hover height
  and the S Pen's side button reach native code only.
- **Slice 1 — the bridge (2026-10-29). CLOSED.** `StylusCapture.swift`
  (a Pencil-only gesture recognizer) and `StylusCapture.kt` (a touch
  listener taking every gesture the S Pen begins) send what the pen does
  down a Tauri channel, and the shell re-emits it as `stylus` events:
  strokes, their samples batched once per screen frame (page pixels, ms,
  pressure, altitude, azimuth, roll); a hold, the tip within 8 px of where
  it landed for 0.5 s (a held pen wobbles, so never path length); hover
  with its height; the buttons. A new host module, `host/stylus.tsx` (the
  user approved it), reads a point against the score — the tile under it,
  the nearest staff, the pitch from that staff's lines and the clef in
  force — and in debug builds a readout follows the pen. On iPadOS the
  recognizer stops the Pencil from scrolling, but WebKit still hands the
  page its strokes, so the page also stops pen events itself while capture
  is on (`shieldFromPen`). Checked on both tablets by the user: the pen
  neither scrolls nor taps the page (the on-screen keyboard included),
  fingers do both, and every gesture reached the readout. While capture is
  on the pen presses no control at all, so when capture turns on is a
  question for the plugin API.
- **Part 1's design, and `@battuta/api` 1.3.0 (2026-10-29).** The user's
  four answers. The pen writes only on the score; everywhere else (the
  toolbar, the panels, the on-screen keyboard, a menu open over the score)
  it taps like a finger. A tap writes the pitch under the pen at the
  duration last chosen with the cross, a quarter until one is. A held
  cross previews the note, which is written once, on lift: one undo step.
  And the API gains `ctx.stylus`, the `core.enterNote` message and the
  `"stylus"` capability as a ceiling, nothing else. `core.enterNote` maps
  onto core's existing entry command (`ReplaceEntryCommand` in the unbeam
  wrap, the keyboard's own), so core is unchanged; the new plugin is
  `packages/plugins/stylus`.
- **The pen writes the input's length (2026-10-29).** After trying part 1
  on the Galaxy tablet the user changed the tap's length: not the last one
  the cross chose but the input's, the one digits pick, dots included;
  and the cross's length becomes the input's, as a digit would make it.
  So `@battuta/api` 1.3.1 (the user approved each): `ctx.editor`'s
  `entryDur` and `entryDots`, `core.enterNote`'s `dots`, and
  `ctx.setEntryLength`.
- **The Pencil's lift, found (2026-10-29).** On the iPad the cross stayed
  up and no note was written. The `[stylus]` lines in the debug log showed
  every stroke's down and every hold, and never a lift. The shield's
  `preventDefault()` on the Pencil's `touchstart` makes WebKit fail every
  native gesture recognizer that waits on its own, the shell's Pencil
  recognizer included. So the shield now only stops the pen's events, and
  prevents just the mouse events and click a tap becomes. A recognizer
  reset with the Pencil still down now ends the stroke as a cancel. On the
  way, the iOS side stopped dropping an event silently: a NaN in a sample
  made Tauri's JSON encoder throw, and `try?` lost it. Checked by the user
  on both tablets.
- **The cross at the touch (2026-10-29).** Waiting half a second for the
  hold was too slow (the user, after trying it on both tablets), so the
  cross comes up as the pen lands, and a tap is a lift where it landed.
  Every stroke on a staff now steers the cross, so handwriting (part 2)
  will need a mode of its own.
- **Chords with the pen, and `@battuta/api` 1.3.2 (2026-10-29).** The
  user's request: the Pencil Pro's squeeze or the S Pen's side button "as
  a shift". The user's choices: a press arms the next stroke (a second
  press disarms it), and that stroke's pitch joins the note under the pen,
  at its length. The API gains `core.addChordNote`, which maps to the
  keyboard's chord command (`AddChordNoteCommand`, Shift + a letter).
- **The caret goes to the pen's note (2026-10-29, `@battuta/api` 1.3.3).**
  The user: "the caret should move to the added or edited note". The host
  now puts the caret on what `core.enterNote` or `core.addChordNote` wrote
  (the note, or the chord it joined), for any plugin, as keyboard entry
  leaves it where it looks. There's no new API member; the two messages'
  documentation says so, hence the patch bump. The bundle is now exactly at
  its ceiling (390.6 kB): trimmed to fit, not raised.
- **Screencast keys, a plugin off by default (2026-10-29, `@battuta/api`
  1.3.4).** The user asked for one "mainly for the desktop, disabled by
  default, like the Blender add-on", for video demos and screenshots, MIDI
  included. It shows the keys pressed (modifiers first, with the action
  each ran: `Ctrl Z · undo`) and the notes played (`♪ C4 E4 G4`) in the
  window's bottom-left corner, each fading after a few seconds
  (`packages/plugins/screencast-keys`). The user's choices: keys with their
  action, and physical keys and MIDI only (not the on-screen keyboard's
  buttons). The API gains, as approved: `ctx.keys` (each key press the
  editor's handler takes, as data, with the action it ran; never a key
  typed into a field), a `float` panel side (over the bottom-left corner,
  taking no pointer events), and the manifest's `enabledByDefault: false`.
  Checked in a browser: the keys, their actions, a chord, the fade.
  Fixed after the user's first try on the desktop (2026-10-30): macOS
  composes Option+key into another character, so Alt+B showed as "Alt SS"
  ("ß" upper-cased) and Alt+E as "Alt €". With Alt held, a key that did not
  come out as a plain letter or digit is now named by its physical key, as
  the editor's keymap already reads alt bindings; only a–z is upper-cased.
- **The bundle ceiling raised to 392 kB (2026-10-29), the user's
  decision.** Measured 401,374 bytes. The host side of the stylus and of
  the screencast keys sits in the main bundle by design: `ctx.stylus`'s
  proxy (the service itself stays lazy), the enter-note and chord
  messages, the input length, the caret on what they wrote, `ctx.keys`,
  the float area and `enabledByDefault`. Both plugins stay lazy. Trimming
  came first; `budget.json` says the same.
- **No text selection outside the score (2026-10-29).** On the iPad a long
  press or a double tap with a finger selected a button's label. Only
  `main` was unselectable; now the whole page is, except fields and the
  texts meant to be copied (an error, a notice, the about box's addresses).
- **Fixed: native commands that answer nothing failed (2026-10-29).**
  `resolve()` with no data sends `null` from Swift and from Kotlin, and the
  plugin's Rust side refused it ("invalid type: null, expected struct
  Nothing"). The stylus capture reported that error each time it turned
  on, and so did Bluetooth MIDI pairing, shipped in 1.2.0, in a notice
  once its sheet had opened, on the iPad and on Android. The Rust side now
  takes `null` or an empty object.
- **Debug builds keep line numbers only (2026-10-30), the user's
  decision.** `src-tauri/target` had reached 46 GiB: debug and release
  builds for the desktop and six tablet targets (four Android ABIs, the
  iPad, the simulator), and the leftovers of every earlier build, which
  cargo never removes. `cargo clean` emptied it. `[profile.dev] debug =
  "line-tables-only"` now applies to every crate. Backtraces and
  breakpoints keep file:line, but variables can't be inspected. A fresh
  desktop debug build is 1.3 GB, against 1.9 GB with full debug info.
  The other three Android ABIs come from Android Studio's *universal*
  flavour, which builds all four in debug too. It stays the default, for
  the store bundle.
- **The guide's home page links the stores (2026-11-01).** battuta is live
  on the App Store and Google Play. The home page now opens with three
  buttons: the App Store and Google Play badges, and a GitHub Releases
  button for the desktop builds (`docs/src/components/Downloads.astro`,
  after midi-sink's). The badges are the stores' own files, unaltered:
  Apple's from its badge service, Google's PNG from play.google.com, and
  GitHub's white Invertocat from brand.github.com. The App Store badge
  comes first and the Google Play badge is the same height, as their
  guidelines ask. Apple's trademark credit sits at the foot of the page.
  The install page, which still said "battuta is a desktop application",
  shows the same buttons. A new section, "On a tablet or a phone", gives
  each store's link and minimum system: iOS and iPadOS 15, Android 7.0. It
  notes the App Store name (*battuta: Score Editor*) and that the app is
  free, with no purchases or ads. It covers what a touch screen adds (the
  on-screen keyboard, battuta's own folder, Bluetooth MIDI pairing), and
  warns that uninstalling deletes battuta's own folder. The desktop part
  follows under "On the desktop".

## 1.2.0 — 2026-10-29 (Phase 10 — iPhone, iPad and Android)

battuta on tablets and phones from the same shell — the iPad and Android
tablets first, then the iPhone and Android phones — with its files in a
folder of its own or any folder picked, a share sheet, MIDI by USB and
Bluetooth (and the iPad's virtual source), an on-screen keyboard made for
touch, the about box with every notice, and the stores' listings,
questionnaires and screenshots; the plan, milestone by milestone, is in
[PLANNING.md](PLANNING.md) (Phase 10). Before it, since 1.0.0: the PDF
reference — the start of the facsimile — the folder view writing files,
sounding accidentals in the file (`@accid.ges`), MIDI spelled by the key,
ties between chords, and tenuto.

Every package — application, shell, core, docs, `@battuta/api` and the nine
plugins — has carried 1.2.0 since 2026-10-11 (the user: "don't hesitate to
make a new version"), each plugin's `engines` range staying at the api it
needs; 1.1.0 was never tagged, and what it added ships here.

- **The App Store name: battuta: Score Editor (2026-10-29).** "battuta"
  alone was taken on the App Store, whose names are unique (the user: "the
  battuta name was stolen"). The listing is **battuta: Score Editor** — the
  user's choice — its subtitle *Music notation in MEI*, and the keywords
  drop the words the name and subtitle now carry; the name under the icon
  stays battuta, and Google Play, already in review, keeps *battuta*
  (`apps/editor/store/`).
- **The iOS icons without an alpha channel (2026-10-29).** The upload to
  App Store Connect stopped on "Invalid large app icon … can't be
  transparent or contain an alpha channel": `tauri icon` writes RGBA PNGs,
  and the logo's are opaque (alpha 254–255) but still carry the channel.
  All 18 icons in `AppIcon.appiconset` are flattened onto the icon's white
  (`#ffffff`) as RGB PNGs (ImageMagick), the picture unchanged; the
  README's icon recipe gains the step, so a regeneration does not bring
  the channel back.
- **Android's 16 KB pages; the site's apt repository on Ubuntu 26.04
  (2026-10-29).** Building the release in Android Studio, the user met
  "Some libraries have LOAD segments not aligned at 16 KB boundaries":
  Google Play requires 64-bit native libraries aligned for 16 KB pages of
  apps targeting Android 15 and later, and NDK 27 links Rust's
  `libbattuta_lib.so` for 4 KB (`llvm-readelf -l`: every LOAD at 0x1000).
  `src-tauri/build.rs` now asks the linker for `-z max-page-size=16384` on
  64-bit Android, as Vibetuned's midi-stroke does — in `build.rs`, not a
  `.cargo/config.toml`, because the Tauri CLI sets its own `RUSTFLAGS`,
  which would override it; desktop, iOS and 32-bit Android link as before.
  Rebuilt: arm64-v8a and x86_64 at 0x4000; the device suite 15/15 on a
  Pixel 9 Pro (Android 17), the first phone it ran on. Its render check
  now counts the tiles inside its wait: a separate count afterwards once
  caught them mid-redraw ("0 svg in 4 tiles", every later check passing on
  those same tiles). And the pages workflow's apt
  repository step broke when `ubuntu-latest` moved from 24.04 to 26.04,
  whose image no longer ships `apt-ftparchive`: the step installs
  `apt-utils` itself now.
- **The PDF reference's drawing: zoom below 100%, systems resized by their
  corners (2026-10-29).** The user, using the two-finger pan: "we don't
  have negative zoom in this plugin this is needed specially in
  landscape" and "we cannot resize the systems". **Zoom:** − now goes on
  past the panel's width to 75, 50 and 25% — most of a page at once in
  the wide, short panel of a tablet held sideways — the page centred in
  the box; the editor still opens at 100%. **Resize:** with the systems
  tool, each system shows its four corners; dragging one (mouse, pen or
  one finger) moves that corner's two edges, the box shown as it goes;
  `drawing.ts`'s new `resizeSystem` keeps the barlines and splits where
  they are on the page and drops those the new box leaves out or brings
  too near its edge, clamps to the page, and keeps the systems top to
  bottom. Other tools show no corners, so a tap in a system is still a
  barline or a split. A gesture that ever had two fingers resizes nothing,
  as it draws nothing. **The × and the corners** are HTML over the page,
  placed in percent of it and sized in screen pixels — the × was an SVG
  circle in the page's units, about 2 px across at 25% — so a finger hits
  them at every zoom; the × sits just off its system's corner, clear of
  the corner's handle. Tests: the plugin's 46 (`resizeSystem`'s rules; the
  lifecycle resizing a drawn system and the scans following; the zoom steps
  below 1); the PDF reference e2e 53, its new §10c (− to a quarter,
  centred, the × still 24 px; a corner dragged by mouse and by finger; no
  corners with the barline tool; two fingers with one on a corner pan and
  never resize).
- **The PDF reference's drawing on a touch screen: two fingers move the
  page (2026-10-29).** The user, on a tablet: drawing systems or the rest,
  "we can not scroll to move around the image as we always draw the
  system … maybe a two finger scroll is better". The editor's page takes
  every touch (`touch-action: none` — a finger must be able to drag a box),
  so nothing could move it. Now one finger draws and two move the page:
  the fingers' midpoint drags the editor's scroll, set from where the pan
  began (stepping it by each move's delta drifted — the browser rounds
  every assignment: 120 px moved 128); a gesture that ever had two fingers
  draws nothing — the box its first finger began is dropped, and the
  barline, split or × under a lifting finger is left alone. A mouse, its
  wheel, a trackpad and a pen are as they were; the drawing bar says "two
  fingers move the page". Plugin code only, element refs and pointer
  events — no window, no new API. Tests: the plugin's 45 and its rules;
  the PDF reference e2e 46, its new §10b driving real multi-touch through
  the DevTools protocol (two fingers move the zoomed page by exactly their
  drag with the systems and the barlines tool and draw nothing, one finger
  still draws, a tap on × removes). Installed on both tablets for the user
  to try with real fingers; the Galaxy Tab's device suite 15/15 — its first
  run since the Gradle 8.14.5 / AGP 8.13.2 upgrade of 2026-10-22.
- **Tenuto (2026-10-22).** The user: "a small thing we forgot, the tenuto
  keyboard shortcut". battuta read tenuto (`@artic="ten"`) and played it
  full length since the playback work, but nothing wrote one. Now `=`
  toggles it on the target — a line, and the same key on
  QWERTY and AZERTY (`-` is AZERTY's unshifted digit-6 key, the duration
  row in input mode, and numpad − deletes a measure) — in or out of input
  mode, like marcato and staccatissimo, beside whatever articulations the
  note already has. The on-screen keyboard shows it as *ten –* in its marks
  group (generated from the keymap; its caption added). The keymap
  snapshot gained the row in both layouts and nothing else; the marks
  guide, its key table and its figure have it. Tests: editor 156, the
  keyboard's 48, phase 5's e2e 224 (= adds a tenuto beside marcato and
  staccatissimo, Verovio draws SMuFL's tenuto, = again takes it off), the
  keyboard's e2e 34.
- **Phase 10, M4 — midi-stroke's Xcode and Android Studio fixes, applied
  (2026-10-22).** The user: "in my last commit in midi-stroke I fix some
  issues with android studio and xcode can you check if we have the same
  issues here". All of them were here (midi-stroke 5b43383, read, not
  touched). **Xcode** (`gen/apple/project.yml`, the project regenerated
  with `Externals/` emptied for the run, the Tauri-merged `Info.plist`
  kept): the *Build Rust Code* step puts `/opt/homebrew/bin` first on its
  PATH — Xcode opened from the Dock has macOS's default one, and `npm` is
  not on it; `Externals/` is `buildPhase: none` — linked, never copied into
  the app (Tauri's template made the Rust library a resource whenever
  XcodeGen ran after a build: yesterday's manifest was added by working
  around it by hand); the scheme is declared for its archive name,
  *battuta* in the Organizer, keeping the target's name the Tauri CLI
  builds by. Release builds need rustup's `llvm-tools` — swift-rs makes the
  plugin's Swift entry point visible again with it, or an Archive fails on
  *Undefined symbols: _init_plugin_battuta_mobile* — already installed on
  this Mac by the midi-stroke fix, now in the README's requirements.
  **Android** (`gen/android`): the Android Gradle Plugin 8.11.0 → 8.13.2
  (and in `buildSrc`), Gradle 8.14.3 → 8.14.5 by the wrapper's own task,
  the Gradle daemon pinned to JDK 21 (`updateDaemonJvm`, Adoptium, fetched
  through the foojay resolver in `settings.gradle`) — Android Studio's own
  Java 25 is too new for Gradle 8.14; the *universal* flavour the default,
  so Android Studio opens on all four ABIs, not 32-bit *arm*. The wrapper
  files and the daemon's JVM file came out byte-identical to
  midi-stroke's. One more, found in that commit: Android Studio's signed
  bundle lands in `app/universal/release/`, which git did not ignore there
  (a 43 MB `.aab` went into midi-stroke's commit); here `app/.gitignore`
  covers the flavour folders, `*.aab` and `*.apk`. **The store drafts**
  took that commit's corrections too: *What's New* is not asked for a first
  version, and Play's release notes go between language tags — both in
  `listing.md`'s new *Release notes*. Verified: the Gradle project
  configures from Android Studio's Java 25; Android debug and release
  APKs; an iOS release build links and runs on the iPad (no `libapp.a`
  inside, 13 MB), and the debug build put back after renders there. The
  Galaxy Tab was not connected, so the Android device suite did not run;
  Xcode started from the Dock is the user's to try.
- **Phase 10, M4 — one octave on a phone (2026-10-21).** The user, after
  the screenshots: "the virtual keyboard will only show 1 octave in phones
  as the keys are to thin". The piano's octaves are blocks of their own
  now, and the keyboard's CSS hides the upper one on a touch screen whose
  shorter side is under 600 px (the host's phone width) — upright and
  sideways alike, never on a tablet: a white key goes from 16 to 33 px on
  an iPhone upright and from 20 to 41 px sideways; tablets and the desktop
  keep 14 keys. A plugin reads no window, so the switch is a media query,
  as the portrait layout is; its first cut lost to the block's inline
  `display` (the layout moved into the stylesheet). The rail's top went
  from 6 to 7, so a phone still reaches C7–B7. Tests: the keyboard's 48
  and its e2e 34, the plugin rules 18; the store screenshots made again.
- **Phase 10, M4 — the store screenshots; the PDF reference's floor
  (2026-10-21).** The user: "yes please write the script", publishing from
  Xcode and Android Studio themselves once main is pushed and tagged; for
  the PDF reference before the system it needs, a message rather than a
  fix; the notes' touch hit-testing later, as a plugin; the phones' edit
  view to be decided from the screenshots; Android's missing 🌣 glyph
  stays. **`npm run store:screenshots`** (`apps/editor/scripts/
  store-screenshots.mjs`, after the docs' shots): the editor's dev server
  driven by Playwright, each set seen as its device sees the app — the
  shell's marker, a touch screen (the on-screen keyboard up by itself),
  its width — at the stores' sizes: iPhone 6.9″ upright 1320 × 2868, iPad
  13″ sideways 2752 × 2064, an Android phone upright 1080 × 1920, an
  Android tablet sideways 2560 × 1440; five scenes each (writing at the
  caret in input mode, page view playing, a block selected, the Chopin
  PDF's scans over the empty measures to transcribe, the folder view on
  battuta's folder — its list staged through the shell's own commands, as
  in the docs), then Google Play's feature graphic (1024 × 500, the logo,
  the line the site leads with and a page-view system) and icon
  (512 × 512); no image has an alpha channel. Into
  `apps/editor/store/screenshots/`, git-ignored. **The PDF reference's
  floor was not 17.4:** read through, pdf.js 6.4 calls with no fallback
  `Promise.try` (every worker message), `URL.parse`,
  `Uint8Array.fromBase64` and `Math.sumPrecise` as well as
  `Promise.withResolvers` — Safari has them all from 26.2 (MDN, caniuse).
  So `pdfMissing()` checks the five before pdf.js loads; where one is
  missing the panel says, once, "Reading a PDF needs iOS / iPadOS 26.2 or
  later on an iPhone or iPad (a current browser elsewhere); the PDF's
  pages as images work on this one", and a PDF loaded anyway stops with
  that sentence instead of failing half-way. Checked: the e2e's Chromium
  (151) and the Galaxy Tab's WebView (155) have all five; a page with
  `Promise.try` deleted shows the message and refuses the PDF. Tests:
  editor 156, plugins 320 (the check's own, and the refusal in the
  lifecycle suite), the PDF reference e2e 41.
- **Phase 10, M4 begins — the iPhone, the store listings and the stores'
  questions (2026-10-20).** "yes let's also build Iphone and don't forget
  the store listing (metadata description) and the store questions" —
  which settles M4's open question: **universal**. **The iPhone:** the
  Xcode project already held it (XcodeGen's default device family, `1,2`
  in the built app); Tauri builds for the simulator only with the runtime
  of Xcode's own SDK, so iOS 27.1's was installed, and the app ran on an
  iPhone 18 Pro — in portrait, and in landscape through a landscape-only
  copy of the app (Xcode 27 has no Simulator window to rotate). What a
  phone needed: **the side insets** — held sideways, a phone has its
  camera housing on one side; the page, header, context bar, bottom and
  side areas and the zoom column keep clear of `safe-area-inset-left` /
  `-right` (`SAFE_LEFT`, `SAFE_RIGHT`, 0 everywhere else); **the side
  panel over the score** under 600 px (`useNarrowScreen`, host/slots) —
  pushed, a portrait phone kept about 100 px of music beside the folder
  view and the row overflowed the screen; tablets, and a phone held
  sideways, keep the push; **the page view's narrow page**, M2's third
  item to the user's spec — under 768 px Verovio lays out a page the
  view's width at the desktop's staff size (`pageWidth` from the measured
  width, side margins 50, `adjustPageHeight`): two measures a system on an
  iPhone instead of an A4 page shrunk to a third; the SVG export keeps A4.
  **The stores**, after midi-stroke's pair: `apps/editor/store/listing.md`
  (names, the description with Verovio's credit, the URLs, the privacy
  answers, the screenshot sizes) and `questions.md` (every form of App
  Store Connect and the Play Console answered from what the app does —
  no account, no data, no network; Bluetooth only for a MIDI instrument —
  with the keywords and tags). The privacy page covers the phone and
  tablet apps, and says what the files guide now says too: deleting the
  app deletes battuta's own folder. `ITSAppUsesNonExemptEncryption =
  false` in `Info.ios.plist`; Apple's privacy manifest
  (`PrivacyInfo.xcprivacy`): no tracking, nothing collected, and reasons
  for the two required-reason APIs the binary imports (`nm -u`: the user
  defaults, CA92.1; the stat family, C617.1 and 3B52.1) — added to the
  Xcode project by XcodeGen run with `Externals/` emptied, or it lists the
  Rust library as a resource. **The licence notice:** battuta menu →
  *about battuta — credits and licences*: Verovio's credit with the LGPL
  v3 and the GPL v3 it builds on (the npm package ships no licence file;
  both texts from gnu.org, `apps/editor/licences/`), the piano samples
  (the Salamander Grand Piano V3, Alexander Holm, CC BY 3.0 — credited
  nowhere until now), Noto Music, and all 368 components the app ships —
  12 npm packages read from a real build's module graph, workers
  included, and 354 crates the shell links on its six targets (normal
  dependencies only) — each with its own licence texts. `npm run licences
  -w @battuta/editor` writes `src/licences.json`, loaded only when the box
  opens (771 kB, 106 kB gzipped); a test fails when a shipped dependency
  is missing from it. **Android release signing** from
  `gen/android/keystore.properties` (git-ignored), as in midi-stroke; a
  release build — R8-minified — signed with the debug key ran on the
  Galaxy Tab: it started with its data kept, saw both MIDI devices, and
  its share sheet reached the native plugin; the debug build went back
  after. Verified: editor 156, core 246, api 20, plugins 318; the 13
  browser suites (580 checks); the desktop smoke 15/15; Android 15/15;
  the iPad build carries the key and the manifest and renders. Initial
  chunk 386.9 kB of 390.6. Seen and left: on a phone every tile row keeps
  the tiles' top margin (100 units, which aligns staves under fermatas
  and ottavas), so a one-staff score shows about two rows a screen; and
  Android has no glyph for the menu's 🌣.
- **Phase 10, M3 verified (2026-10-20).** The user tested Bluetooth MIDI
  pairing on both tablets ("both working") — the ROLI Piano 49 shows in
  Android's MIDI service as a Bluetooth device battuta holds open — and
  stopped midi-stroke, which settled Android's output: with it gone,
  battuta is the MIDI service's only client, and a C5 battuta played from
  the tablet reached the Mac (note-on, note-off and the closing CC 123
  all-notes-off, heard on `SAMSUNG_Android`). The cause was as suspected:
  Android lets one app at a time hold a device's sending port, and Web
  MIDI's refusal is silent. The troubleshooting page says so (and how to
  pair a Bluetooth instrument from battuta).
- **Phase 10, M3 — battuta's MIDI source on the iPad; Bluetooth MIDI on
  both tablets (2026-10-20).** The user: yes to the iPad's virtual
  source, and for Bluetooth pairing "we already add a working version of
  that to the midi-stroke project". **Virtual source:** iPadOS creates a
  virtual MIDI endpoint only for an app with the audio background mode, so
  `Info.ios.plist` declares `UIBackgroundModes: audio` (it also keeps
  playback going when the iPad locks); a temporary probe then showed the
  shell's outputs as `["battuta (virtual source)"]`, as on the desktop.
  **Bluetooth MIDI**, after midi-stroke's working version (read, not
  touched): battuta needs only its PAIRING half — midi-stroke carries a
  whole native MIDI layer because it does not use Web MIDI on mobile,
  while here a paired instrument is just another MIDI device of the system,
  heard by the CoreMIDI bridge on the iPad and by Web MIDI on Android. In
  the battuta-mobile plugin: on iPadOS Apple's `CABTMIDICentralViewController`
  as a form sheet with a Done button (`CoreAudioKit` linked from
  `Package.swift`, `NSBluetoothAlwaysUsageDescription` in
  `Info.ios.plist`); on Android a BLE scan filtered on the MIDI service
  (`03B80E5A-…`), the answers listed live in a native dialog, the tapped
  one opened with `MidiManager.openBluetoothDevice` and held for the app's
  life — "nearby devices" asked first on Android 12+, the location below
  (the plugin's manifest declares both, `neverForLocation`). The shell's
  `midi_bluetooth` command on both tablets; **Bluetooth MIDI…** in the
  status bar's MIDI list, on tablets. Verified: on the Galaxy Tab the
  command raises Android's "nearby devices" prompt, and dismissing it
  rejects cleanly ("Bluetooth permission denied") with the permission
  left ungranted for the user; the iPad builds with the view and the
  usage text and starts clean. Pairing a real instrument is the user's
  to try. Desktop untouched (the additions are tablet-only); initial
  chunk 385.3 kB of 390.6.
- **Phase 10, M3 begins — MIDI on the tablets (2026-10-20).** "you can
  start m3". **iPad:** its WebKit has no Web MIDI, so the shell's MIDI
  bridge — the desktop's `midir` input thread (hot-plug poll, note
  events) and its output commands — now builds for iOS too: `midir` is a
  dependency everywhere but Android, the MIDI code is
  `#[cfg(not(target_os = "android"))]`, the run-loop pump that keeps
  CoreMIDI's hot-plug alive runs on iOS as on macOS
  (`core-foundation` for both), the iOS shell registers
  `midi_open_outputs`/`midi_close_outputs`/`midi_send` (the handler list
  is split per tablet), and the page takes the shell's MIDI wherever the
  WebView has none (`shellPlatform().platform !== "android"`). On the
  iPad, a temporary probe showed the bridge answering (`midi_open_outputs`
  → `[]`, no error: CoreMIDI up, no device plugged in) — and no
  "battuta" virtual source: iPadOS creates one only for apps with the
  audio background mode, a store decision left open. **Android:** Web
  MIDI, as M0 found; **input proven end to end** with the Mac as the
  instrument — the tablet in USB MIDI mode shows the Mac as
  `SAMSUNG_Android`; a throwaway `midir` tool there played G4 into
  battuta on the tablet, which entered a G4 (undone after). **Output not
  yet**: the tablet opens its USB port ("Port du périphérique USB") and
  sends without error, but nothing reaches the Mac (whose listener was
  checked on a virtual loop) — `dumpsys midi` shows another app,
  `com.vibetuned.midi_stroke`, frozen in the background with connections
  to the same devices, and Android lets one client hold a device's input
  port; left to the user. Desktop: shell smoke 15 (the native MIDI
  bridge still reaches the status bar), phase 4 75 (the MIDI e2e).
- **Phase 10, M2 — the context bar folds when it would not fit
  (2026-10-20).** User-reported: in portrait the status bar "gets too fat
  and hides part of the keyboard". Its controls did not fit one line at a
  tablet's upright width, so the flex items shrank and their text wrapped
  — the bar grew, while the bottom panel was still placed as if it were
  24 px. Now: the bar never wraps (`white-space: nowrap`), and when its
  contents overflow one line it **folds its context controls** — the
  plugin items, the lanes, staves, voices, clef, key, meter — **behind
  ⋯**, a popover above the bar; the input box, the caret readout, zoom
  and MIDI stay. **Measured, not a breakpoint**: the bar folds when its
  `scrollWidth` exceeds its width and unfolds when the width it needed
  returns, so plugin items count. The controls are one element
  (`contextControls`), placed inline or in the popover. And the bar
  **publishes its height** (`--battuta-bar-h`, as the header and the
  bottom panel already did) — the bottom and side panels, the notices and
  the page's foot stand on the bar as it is, not on an assumed 24 px.
  F6 opens a folded bar's ⋯ and focuses its first control. Tests:
  `verify-onscreen-keyboard.mjs` 34 (+5: at 820 px the bar folds and
  stays one line, 28 px; the keyboard's bottom edge meets the bar's top
  (1152/1152); ⋯ opens the six controls above the bar and on screen; F6
  on a folded bar; at 1500 px it unfolds, its selects inline); app 18,
  phase 3 21, phase 5 221, lyrics 25, PDF reference 41, folder view 40
  unchanged; initial chunk 385.0 kB of 390.6.
- **Phase 10, M2 begins — the on-screen keyboard on a tablet; the budget
  raised (2026-10-20).** The user: "ok for adding the bytes, and you can
  start the m2", with two things for the keyboard. **⌫:** the panel had
  no backspace though a hardware keyboard's erased backward all along
  (the App's `edit.backspace`: the previous note becomes a rest, the
  caret steps onto it); it is now a key of its own (`BACKSPACE` in
  `keys.ts`, an EXTRA_ID like `del` and `esc`), **pinned under the ×** in
  a column outside the scrolling groups, where the user asked for it.
  **Two lines in portrait:** octaves, piano, latches, × and ⌫ on the
  first, the scrolling groups on the second, the piano taking the line's
  width (660 px at an upright iPad Air's 820, 460 beside the groups in
  landscape). By CSS alone — a media query in the panel's own `<style>`,
  scoped to its data attributes, rearranging the same elements — because
  a plugin never reads the window (`matchMedia` was the first draft; the
  boundary test's "no DOM" rule says why not), and because the same
  elements keep the octave rail and the latches when the tablet turns.
  **Budget:** raised to 400,000 bytes (measured 392,517) by the user's
  decision — the tablets' startup-time branches (safe-area insets, the
  shell marker, the tablet confirm, **save a copy…** and **share…**, the
  first save) while the tablet code proper stays lazy; recorded in
  `budget.json`. **Notices** name an Android tree file by its name, not
  its `content://` address (`shownPath`). Tests: keyboard 48 (+1: ⌫'s
  action, an EXTRA_ID, in no group); `verify-onscreen-keyboard.mjs` 29
  (+5: ⌫ under the × in its column; a tap erases backward onto a rest;
  one line in landscape; two in portrait with the piano wider; turning
  keeps the octave rail — no remount); plugin boundaries 18; both
  tablets rebuilt, the Android device check 15.
- **Phase 10, M1 continued — any folder and a share sheet on the tablets;
  the black iPad; the Android icon (2026-10-20).** User-reported: the iPad
  showed the app black, the Android icon looked "horrible", and once
  battuta's folder was open there was no way to choose another; the user
  approved a native addition for a share sheet and new plugin api, and
  chose **any folder on both tablets** over battuta's folder alone.
  **Black iPad:** the iPad was in dark mode and every layer of the page
  was transparent (`html`, `body`, `#root` all `rgba(0,0,0,0)` in a
  temporary probe) — WKWebView showed its own black behind black
  notation; the page now says `color-scheme: light` and paints `html` and
  `body` white (`index.html`). **Android icon:** the adaptive icon's
  foreground was the whole logo edge to edge, so launchers cut it to
  their circle; the foreground is now `src-tauri/icons/mobile/
  android-foreground.svg`, the glyph alone at half size inside the 66/108
  safe zone (the `android_fg_scale` manifest option did nothing),
  generated through `icons/mobile/icons.json` (iOS unchanged,
  byte-identical). **battuta's native plugin** —
  `src-tauri/plugins/battuta-mobile`, a local Tauri plugin crate with a
  Swift package and a Kotlin module, called only by the shell's Rust (no
  commands for the page): the **share sheet** (UIActivityViewController,
  anchored as a popover on iPad; Android's chooser through its own
  FileProvider subclass, so it never collides with the app's); the
  **system folder picker** — iPadOS keeps a security-scoped bookmark per
  path and holds the scope for the app's life, so the shell reads and
  writes there by path as anywhere; Android persists the tree permission,
  and since a document tree has no path the shell gives it one — the
  tree's URI, then names, `/`-separated (`content://…/tree/<id>/scores/
  aria.mei`) — so the folder view's and the App's path logic (parent,
  base name, rename moves, the tab's name) works unchanged, and the
  plugin lists, reads, writes, creates and renames by walking the tree
  name by name (any provider, not only the device's storage, whose ids
  happen to look like paths). The shell's workspace commands route tree
  paths there (scoped to the picked trees; same refusal wording), became
  async (a native call never waits on the UI thread), and the tablets
  gain `workspace_home` and `share_file`. **Plugin api:**
  `WorkspaceService.home()` — the platform's own folder (a tablet's
  battuta folder) or null — kept at 1.2.0 by the user's decision (never
  bump a never-tagged version; the regenerated snapshot shows the
  change). **Folder view:** opens the saved folder, else battuta's; **…**
  is the system folder picker on a tablet, **⌂** goes back to battuta's
  folder, a picked folder that has gone falls back to it with a notice,
  battuta's folder is shown as "battuta" and an Android tree by its
  folder's name. **App:** a first save asks the shell for battuta's
  folder (the picker is the user's gesture now); **save a copy…** and
  **share…** join the battuta menu on tablets. **Budget:** the initial
  chunk is 383.2 kB against 382.8 kB (392,000 bytes) — the two menu items
  render at startup and cannot be lazy; raising the ceiling is the
  user's call, pending. Tests: folder view 54 (+4: battuta's folder with
  nothing to choose; … then ⌂, each remembered; a gone folder falls back
  home with a notice; Android tree names); `verify-android.mjs` 15
  (battuta's folder asked through `home()` — `pickFolder` is the
  system picker now); on the Galaxy Tab, driven once through Android's
  own screens with UI Automator: a folder picked in Downloads (tree path
  returned, reopened as after a relaunch), listed, a folder and a score
  created in it, a duplicate refused in the shell's words, a score
  renamed, opened as a tab under its tree path, saved with ctrl+s (54 →
  61 kB, its 60 `accid.ges` written), its mtime read; the share sheet
  offering Quick Share, Gmail, Drive, Bluetooth…; everything the run put
  on the tablet removed after. iPad: builds with the Swift plugin and
  starts clean (the picker, the bookmark reopen and the share sheet await
  the user's hands). Desktop: shell smoke 15, folder-view 40 and app 18
  e2e, shell tests.
- **Phase 10, M1 — files on the tablets; the battuta icon (2026-10-20).**
  The user: "the app logo… and you can start M1" — the tablets showed
  Tauri's placeholder icon. **Icon:** the iOS and Android icon sets are
  generated from the logo (`docs/src/assets/logo.svg` — vector, so the
  1024-px App Store size is sharp; black on white, as iOS icons cannot be
  transparent) into a scratch folder and only the mobile sets copied into
  `gen/` — `tauri icon` would otherwise regenerate the desktop icons too
  (README says how). **Files**, as the user set out — drafts in the app's
  storage, the OS picker and save sheet for everything else — on
  `BaseDirectory.Document`, the one a user can see: the iPad's Documents
  (the Files app's "On My iPad › battuta", by `UIFileSharingEnabled` and
  `LSSupportsOpeningDocumentsInPlace` in a new `Info.ios.plist` the CLI
  merges), Android's `Android/data/…/files/Documents`. It is **battuta's
  folder**: the tablets' `workspace_pick_folder` answers it without a
  dialog, so the folder view — listing, ✎ rename, + score, + folder — is
  the tablet's file browser unchanged (no live watch there; no api
  change). A new or imported score's **first save** goes into it under
  the tab's name (`name.mei`, else `name 2.mei` — never over a score);
  saves after that are by path, as on desktop. **Open file…** is the OS
  document picker — unfiltered: Android's maps extensions to MIME types
  and silently dropped `.mei`, showing only `.xml` files; the extension is
  checked after the pick instead. **Save as** sends a copy out through the
  OS save sheet (the tab keeps its file), as do all **exports**; the
  confirm dialog goes through the OS too (WKWebView answers
  `window.confirm` with false without asking). `tauri-plugin-dialog` and
  `tauri-plugin-fs` (2.x, MIT/Apache) are tablet-only dependencies with a
  tablet-only capability (`capabilities/mobile.json`: pick, save sheet,
  confirm, and reading/writing what those hand back); their JavaScript and
  the App's tablet code (`src/tabletFiles.ts`) load on first use. M0's
  "no shell bridge on a tablet" was too coarse — it blocked reading and
  saving by path — so the bridge is back on every shell and only what
  opens a dialog branches for tablets. Not a new host module: the
  host-boundaries test makes one an architecture decision for the user,
  and the tablet confirm belongs in `shell.ts`, whose job is the shell's
  dialogs. **The startup bundle is at its ceiling**: 382.8 kB of 382.8 kB
  (moving the tablet code behind a dynamic import brought it back from
  383.9); the next startup-time feature needs a budget decision. Tests:
  `verify-android.mjs` 15 (+5: the folder is battuta's Documents with no
  dialog; a new score's first save lands there; renamed, the tab follows;
  the file on the tablet is the score; its tab closes clean — and the
  run's file is removed over adb, Android having no throwaway storage);
  the picker and the save sheet driven through Android's own UI with UI
  Automator once — a chorale pushed to Downloads imported as a tab (14
  measures, unsaved), saved back out as a copy (61 kB, its 60
  `accid.ges` in it), the test files removed after; on the iPad the
  build carries both Files keys and starts clean. Desktop: shell smoke 15,
  the app, folder-view and formats e2e unchanged.
- **Phase 10 opens: battuta on tablets — M0, it runs on both (2026-10-20).**
  The user, after the Verovio team's licensing page: launch iPadOS and
  Android, tablets first, published by Vibetuned (a nonprofit for music
  and arts education) as `com.vibetuned.battuta`, everything open source;
  Verovio stays an unmodified WASM module in the WebView and is credited
  in the stores and the app; outside contributions come under a CLA —
  the Apache ICLA V2.2 with Vibetuned in the Foundation's place, its
  eight sections otherwise verbatim (`CLA.md`), signed by a comment on
  the first pull request (`CONTRIBUTING.md`; the README's licence section
  points there).
  The plan is in PLANNING.md (M0–M4). **M0:** the Rust shell is now a
  library — `src/lib.rs` is the former `main.rs` with `run()` as the entry
  (`#[tauri::mobile_entry_point]` on mobile), `main.rs` a three-line
  desktop launcher, `[lib] battuta_lib` built as staticlib/cdylib/rlib.
  Native dialogs (`rfd`), MIDI (`midir`) and folder watching (`notify`)
  are desktop-only dependencies and `#[cfg(desktop)]` code; mobile
  registers only the portable commands. The page learns which shell it
  is in before its first script (`window.__BATTUTA_SHELL__`, an
  initialization script), and on mobile the desktop bridge reads as
  absent, so the app takes the browser's paths there (file input, no
  folder view, Web MIDI) until M1–M3. One identifier on every platform,
  `com.vibetuned.battuta` — the desktop's `dev.battuta.editor` aligned
  at the user's request, knowing its settings and recovered session
  start fresh under the new one (scores on disk untouched; the shell
  smoke fingerprints both names, the Homebrew cask zaps both);
  `tauri.ios.conf.json` carries the signing team (47D2CT68R2) and an
  iPadOS 15.0 floor; `npm run android -- …` /
  `npm run ios -- …` run the CLI through `scripts/mobile.sh` (SDK, NDK and
  a JDK 21 found for those commands only). Found on the way: **a crash on
  Android** — the page-load handler logged `webview.url()`, which on
  Android runs on the UI thread and waits on that same thread; wry gave up
  after 10 s and then aborted on the late answer; it logs the payload's
  URL now. **Xcode 27** builds no iOS target below 15.0 (the generated
  14.0 failed), and its SwiftPM appends the host SDK after swift-rs's
  overrides — `swift-rs` 1.0.9 (lockfile) fixes it. **The iPad hid the
  context bar** (user-reported): the shell gave every platform its desktop
  window size, and on iPadOS that sized the WebView 1280×860 on an
  1180×820 screen — the bar ran off its bottom edge (found with a
  temporary layout probe in `shell.log`: the viewport was exactly the
  window size); title and size are desktop-only now. That alone left a
  white strip under the bar (user-reported: WebKit kept the page out of
  the home indicator's area), so the page now covers the whole screen
  (`viewport-fit=cover`) and pads itself by the safe-area insets
  (`SAFE_TOP`/`SAFE_BOTTOM` in the host, `env(safe-area-inset-*)`, 0 on
  desktop and in browsers): the header's white runs under the status bar,
  the bar's dark to the screen's edge with its controls above the home
  indicator, and what stands on the bar — the bottom and side panels, the
  toasts, the page's foot, the caret-follow margins (now measured from the
  header and the bar, not fixed 70/45 px) — moves up with it. Measured:
  the iPad 1180×820 with insets 32/25, the bar 771–820 padded 27; the
  Galaxy Tab, edge to edge, insets 30/15 — its gesture handle no longer
  crosses the bar's controls. **Android Studio's
  Java 25** is too new for the generated Gradle 8.14. Android's WebView
  offers Web MIDI: the tablet's USB port and a networked device came up
  with no plugin. Verified on the reference tablets: the Galaxy Tab S8
  Ultra by `spikes/verify-android.mjs` (new, 10 checks over the WebView's
  DevTools socket — the shell's marker, every tile rendered by Verovio,
  folders off, MIDI through Web MIDI, a tap + `i` + `e` entering an E4
  that the timemap sounds as MIDI 64, undone, the app alive, no Rust
  panic); the iPad Air 11" (M4) by the shell's probe in `shell.log` (debug
  iOS builds append probe lines there, fetched with `xcrun devicectl`):
  `tiles=4 rendered=8 shell={"platform":"ios","mobile":true}` (new fields
  after `tiles=`, which the desktop shell smoke matches). The desktop shell
  smoke still passes (15).
- **Sounding accidentals in the file: `@accid.ges`, and `<accid>`
  children read and written (2026-10-19).** The user, on the entry below:
  patching the accidentals in for playback only "hides the issue" — the
  MEI has to say what it sounds, with `@accid`, `@accid.ges` and even
  `<accid/>`, or only battuta reads it right and every other application
  reads a natural. Verovio sounds only what a note itself carries (probed
  with 6.2.0: a B under one flat sounds B♮, a C after a written C♯ sounds
  C♮, under `keysig` and `<keySig>` alike), so every note typed or
  entered without an accidental under a key signature has been PLAYING
  wrong since playback began, and saved that way; imported files carried
  `accid.ges` and were right (the playback guide and the worker's comment
  claimed Verovio resolves keys; both corrected). Now the document carries
  them: core's `accidentals.ts` derives each note's `@accid.ges` — key
  signature, the measure's earlier written accidentals (same staff, letter
  and octave, layers merged in time order), ties carried over the barline
  by `@tie` chains and `<tie>` control elements — for every note without a
  written accidental, and writes it where it sounds altered, none where it
  sounds natural: the convention of Verovio's own imports, checked against
  the Brandenburg fixture's 971 encoded ones (all re-derived, none added).
  It runs on OPEN, silently as `ensureIds` does (a file saved without them
  gets them with its next save; a file battuta saved reopens unchanged, so
  serialisation stays a fixpoint), and after EVERY edit, inside the edit's
  undo step: the session wraps each command in `WithGesturalAccidentals`
  (inner command, then the sync; reverted sync first). Notes with a
  written accidental are left as they are. **`<accid>` children**: a note
  that keeps its accidentals in the element form keeps them there — the
  sync, the accidental toggles (single notes and the chord picker), step
  transposition and `SetPitchesCommand` write into the child, never a
  second `@accid` beside it (which the toggles did before: an `s` on a
  note with `<accid accid="n"/>` left both), and every reader (merge, tie
  pairing, the chord picker, pitch collection) reads it; snapshots cover
  the child, so reverts stay exact. The playback serialization no longer
  patches anything — the document is what Verovio sounds — and the
  formats plugin's written-score exports (MIDI, Humdrum, PAE), which
  convert the document, sound right with it. New core exports
  `writtenAccid`, `gesturalAccid`, `syncGesturalAccidentals`,
  `WithGesturalAccidentals` (`gesturalAccidentals` and
  `withGesturalAccidentals` from the entry below are gone); no api change.
  Tests: core 246 (`accidentals.test.ts` 17: the sync — key, measure
  accidentals across layers, `@tie` and `<tie>` carries, key changes,
  chords, tuplets, a wrong one taken away, the `<accid>` child written and
  a second pass changing nothing; the wrapper — a written natural lifting
  the flat from the notes after it and reverting byte-identically, an
  entry getting its flat, a step transposition into the key's flat inside
  the child, a toggle inside the child; the Brandenburg's 971); the phase
  4 e2e 75 (+1, and its document check reversed: the saved file has
  `accid.ges="f"` on the plain B and none on the B♮, and the fixture,
  which has none of its own, opens with its key's sharps written out).
- **MIDI spelled by the key, playback sounding the key; the bottom panel
  beside the folder view, the zoom popover over it (2026-10-19).** Three
  user-reported bugs. **MIDI under a key signature** (the big one): every
  black key entered as a sharp with `accid="s"` written and the key never
  read — under one flat, B♭ came in as A♯ and B as a plain B (which the
  page reads as B♭). Now a key is spelled where it lands, by a new core
  `accidentals.ts`: a spelling that needs no accidental there wins (B♭
  under one flat is a plain B; after a written B♮ in the measure, B is
  plain and B♭ gets its flat back); otherwise a white key is its own
  letter with ♮ written (under four sharps C is C♮, never B♯), and a black
  key the spelling nearest the key on the line of fifths (in C: C♯ E♭ F♯
  G♯ B♭; under one flat, C♯ — D minor's leading tone). Chord notes from
  held keys are spelled the same way. A B♭ written as the key spells it
  only sounds B♭ to a reader that knows the key — see the next entry, which
  is what makes it sound so outside battuta too. **The folder view over
  the bottom panel**: the bottom area was fixed from the window's left
  edge, under the side area, its first 280 px hidden; it now starts where
  a side panel ends, as the score does. **The zoom popover behind the
  bottom panel**: the status bar sat at z-index 30 under the panels' 32,
  its upward popovers (zoom, MIDI devices) with it; it is at 34 now, under
  the header's 35. Core only for the spelling (`keyFifths`,
  `alterationsBefore`, `spellMidi`); no api change. Tests: the PDF
  reference e2e 41 (+4: the bottom panel from the folder view's edge to
  the window's, full width back when it closes, the zoom popover over the
  panel and hit-testable, + zooming); the phase 4 e2e's F♯4 check now
  expects the plain F the fixture's four sharps give.
- **Ties between chords (2026-10-12).** User-reported: `t` could
  not tie chords — both tie commands refused anything but two single notes
  ("ties connect single notes"), and the caret's rule only tied back to a
  predecessor that was a note. A chord now ties **pitch by pitch**: each
  of its notes to the note of the same written pitch (pname + oct, as
  playback reads a tie; the same accidental preferred when a chord holds
  both) in the neighbouring chord or note, the unpaired notes left alone;
  refused only when the two share no pitch. One toggle for the pair (all
  linked → untie, else tie), still chain-aware per note (a chord between
  two tied chords gets `m` on the pitches held through), and a selected
  run of chords is a chain the same way — one undo step either way, the
  revert restoring each note's attributes exactly. `ToggleTieCommand` and
  `ChainTieCommand` share one link toggle now; core only, no api change.
  Tests: core 229 (+4 in `entry.test.ts`: chord → chord and back
  byte-identically, chord → note across the barline chaining with the tie
  before it, no shared pitch refused, a chord chain over three measures;
  +1 in `playback.test.ts`: tied chord notes link pitch by pitch); the
  phase 4 e2e 70 (+3: two e-f-g chords entered, `t` ties all
  three pitches back, three curves drawn, the round undone).
- **Zoom, staves, and pages as images (2026-10-11).** Three more for the
  PDF reference's drawing, at the user's request. **Zoom**: − and + in the
  drawing bar, from the panel's width to four times, the spot in the
  middle kept in the middle and the page scrolling both ways. **Staves**:
  a third tool, ≡ staves — a click between two staves splits the system
  there, a click on a split takes it away, staves numbered down the
  system's left; staves export as the OMR files' own classes (a
  `system-staff` per staff, a `staff` per measure and staff), are read
  from files that carry `system-staff` boxes, and let the strip highlight
  the caret's STAFF inside its measure. **Images**: PNG, JPEG, WebP… in
  place of a PDF, one image a page, ordered by a `_pageN` in their names
  else by name, at their own resolution — the OMR files' own coordinate
  space; their drawing is kept by their names and sizes, their export
  named after them, and a PDF chosen with images is the PDF (said). No
  api growth. Old drawings without staff splits still read. Tests: plugin
  43 (+10: `images.test.ts`, staves in `drawing` and `annotations`, the
  lifecycle); the e2e 37 (+7: zoomed to 200%, a split clicked exactly
  between the example's two staves, the caret's staff highlighted, the
  example's pages as PNGs with its annotation files).
- **Systems and measures drawn by hand on any PDF; the example becomes a
  fixture (2026-10-11).** The user's next request, before the source MEIs:
  create the systems and the measures in any random PDF. Load a PDF
  without annotation files and **draw systems and measures**: the page
  opens in the panel with two tools — a box dragged across a system, then
  a click at each barline (two gestures a line rather than a box a
  measure; the measures come out as the stretches between barlines at the
  system's full height, which is what an OMR measure box is) — a × per
  system, ◀ ▶ through the pages, and the scans following the pen. A
  drawing is kept per PDF (`drawing:<name>:<bytes>` in the plugin's
  storage — it belongs to the PDF, not to the score) and comes back when
  the same file is loaded; **export PDF annotations**, a declared export
  that wakes the plugin without opening its panel, writes it — or
  annotations read from files — as the OMR page files. No api growth.
  Tests: plugin 33 (+11: `drawing.test.ts`, the lifecycle), the e2e 30
  (+9: a system drawn with a real mouse on the example's own boxes, three
  barlines, one taken away, the system removed by its ×, the export, the
  drawing back on reload). The Chopin example (PDF and its two page files,
  650 kB) moved to `fixtures/pdf-reference/`, un-ignored with a `!` line
  in `.gitignore`; the e2e and the shell probe read it there.

- **The PDF reference — the start of the facsimile (2026-10-11).**
  `packages/plugins/pdf-reference`: load a score's PDF with the OMR
  pipeline's annotation files — one JSON per page, a box per element keyed
  by its MEI id, in the pixels of the page at 254 dpi (the user's three
  examples in `examples/`: a Handel aria, a violin nocturne, a Chopin
  polonaise, Verovio engravings without their source MEI) — and each
  measure's SCAN stands above its tile in edit view, scan on top,
  rendering below; a bottom panel shows the caret's system, every measure
  outlined and the caret's highlighted, following it, with ◀ ▶ through
  the systems. Measures are matched BY ID when the score carries the
  annotated ids (an OMR output) and IN READING ORDER otherwise — page,
  system top to bottom, left to right — the panel saying which and both
  counts when they differ. Every page is rasterized once by pdf.js into a
  PNG at 254 dpi (2100 × 2970 for A4) that the scans and the strip crop.
  What it needed, all decided the same day: **a band on the overlays
  point** — room ABOVE every tile, the plugin asking per tile at the tile's
  width and the host reserving each row's tallest (and an empty band over
  the row's header cell), rehearsed in `verify-overlays.mjs` §8 from a
  plugin holding only `ctx`; **`ctx.query.measureIds()`**; `@battuta/api`
  1.1.0 → **1.2.0** (both additive; `OverlaySpec.render` became optional so
  a spec may be a band only). **A rule change, under the user's go-ahead:**
  `pdfjs-dist` and its worker module joined the plugin allowlist — no host
  service rasterizes a PDF, and like Tone and the Humdrum Verovio it is
  reached only from the plugin's lazy chunk (pdf.js 472 kB, its worker
  1.2 MB, fetched on the first PDF, never at startup). The worker is the
  plugin's own file, and both pdf.js entries are in Vite's
  `optimizeDeps.include` — found by the e2e: discovered on first use, they
  made the dev server reload the page and lose the panel, as `tauri dev`
  would have. **The budget raised deliberately** to 392,000 bytes for the
  band and the query in the host (measured 385,744). Dead ends, in the
  plugin's BUILDING §7: an SVG view box does not clip (the first
  screenshot showed the title over the first measures); `Math.ceil` made
  the raster 2101 px; the measure ids read on the document's own event
  were empty on a tab switch. Tests: plugin 22 (annotations, matching,
  geometry, the lifecycle with the renderer mocked), editor 152 (+3),
  `verify-overlays.mjs` 21 (+7, the band), `verify-pdf-reference.mjs` 21
  with the REAL pdf.js (a score carrying the Chopin example's ids, 38
  matched by id, each tile's scan its own measure, the strip following a
  click, the dev fixture matched in order), `verify-tauri.sh` probe8 (the
  PDF rendered in the shell's WebKit, scans above the tiles, 15 checks).
  The guide gained *PDF reference*; DESIGN's facsimile section names the
  first step. Not done, and said so: no zones written to the MEI, no
  click from a scan to the caret, and the shots for the guide wait on the
  examples becoming a committed fixture — `examples/` is untracked, and
  the e2e and the shell probe read it (the probe skips without it).
- **The target folder is marked, and `npm run tauri dev` works from the
  root (2026-10-11).** Two requests together. The folder "+ score" and
  "+ folder" create in now shows: a 3 px blue bar at the left of its row
  and a faint tint (`#eef4fb`), never the active score's `#cfe2f5`; when
  the target is the top folder, the bar sits beside the folder's name in
  the header. `verify-folder-view.mjs` pins it (+4, 40 checks), and the
  guide's folder view screenshot was regenerated — the other 17 shots came
  out byte-identical. And a root script, `"tauri": "cd apps/editor &&
  tauri"`, so `npm run tauri dev` (and `npm run tauri build`) run the
  Tauri CLI where packaging always ran it; `tauri.conf.json` gained
  `beforeDevCommand`, which starts Vite with `--port 5173 --strictPort`:
  Vite does not pin its port, and on a busy 5173 it would have served on
  5174 while the shell loaded 5173. Verified by launching it from the root
  on an in-memory data store: DEV SERVER mode, the page loaded from
  localhost:5173, ten tiles rendered.
- **The folder view makes new scores and folders (2026-10-11).** The
  user's second request the same day. **+ score** and **+ folder** in the
  panel's header create in the target folder — the last folder clicked,
  or the folder of the last score opened, the root until then; the
  buttons' titles name it — through a field that appears first inside
  that folder. A new score is the editor's blank (a treble staff, 4/4,
  four empty measures) titled after its name, saved as `.mei` and opened
  at once; a new folder appears open and empty and becomes the target.
  Create-only by construction: the shell's `workspace_create_folder` and
  `workspace_create_file` refuse an existing name and open the file
  `create_new`, so nothing is overwritten even in a race; the name rules
  are rename's, now one `valid_name` shared by both. The api grew
  `createFolder` and `createFile` INTO the untagged 1.1.0 — no second
  bump for a number nobody has consumed; the surface report was
  regenerated from the committed 1.0.0 baseline. Tests: Rust 4 (+2),
  editor 149 (+1), folder view 50 (+8, a new `blank.test.ts` holding the
  template to the editor's), `verify-folder-view.mjs` +11 (the written
  blank opened in the real editor as four measures), `verify-tauri.sh`
  probe7 (a folder and a score on disk, the score opened as a tab). The
  guide gained *New scores and folders*. Found on the way: the folder
  view's BUILDING §4 still said the plugin never writes to disk — stale
  since the rename, corrected.
- **The folder view renames files and folders in place (2026-10-11).**
  The user's first request after 1.0.0. Point at a row and click its ✎,
  or select it and press F2: the name becomes a field, Enter or clicking
  away renames, Esc cancels. A score is edited without its extension and
  keeps `.mei`; a renamed open folder stays open. It is the workspace's
  first WRITE, so it was built in the three places a write has to be
  right: the shell's `workspace_rename` renames in the same parent and
  refuses a separator, an empty or dot-led name, an existing name (but
  allows a case-only rename on a case-insensitive disk), the picked root
  and anything outside the roots; the host's service follows — the App
  moves an open tab's path and name and the recorded mtime, so the next
  save lands on the renamed file and the guard compares the same file;
  the plugin moves only what it keys by path. `@battuta/api` 1.0.0 →
  **1.1.0** (`WorkspaceService.rename`, additive) and the folder view
  1.0.0 → **1.1.0** asking for `^1.1.0`; the application, core and docs
  stay at 1.0.0 until the next release is numbered. Tests: Rust 2 (new),
  editor 148 (+2), folder view 42 (+6), `verify-folder-view.mjs` +10 (the
  UI with a real pointer and keyboard against a fake bridge),
  `verify-tauri.sh` probe6 (the file moved on disk, the tab and the list
  followed). The guide's folder view page gained a *Renaming* section.

## 1.0.0 — 2026-09-18 (Phase 9 — Extension architecture)

The plan — extension points, host API, the ten slices, exit criteria —
is in [PLANNING.md](PLANNING.md). What lands here: each decision as it
is taken, and each slice as it closes, with the `App.tsx` line count
(baseline 2026-09-12: 3,330).

- **Decision: the status bar anchors its own controls and lets
  contributions grow into the free space; slice 6's host half
  (2026-09-14, in-house; api 0.1.5 → 0.1.6).** Two questions asked before
  handing slice 6 out. *What is left of the "harmony" select once every
  lane is a plugin?* An empty control named after a former tenant — so
  the lanes select now exists only while some lane is on offer, is named
  for the point ("lanes", its title listing the lanes it has, a
  `data-lanes` hook for the scripts, which `verify-phase5.mjs` now uses
  in place of the word "harmony"), and hides without moving anything.
  *How does a plugin put a control in the context bar without everything
  jumping?* It always could — a declared `statusBar` slot item, or
  `ctx.slots.add("statusBar", { render })` — but the slot sat after the
  six host selects in a right-packed bar, so an item appearing pushed
  them all left. The rule now: **host controls are anchored,
  contributions grow into the free space to their left.** The slot mounts
  right after the bar's spacer; the lanes select is the boundary, first
  of the host group; the DOM and the picture are identical while nothing
  contributes. And the bar's control look left an App-only style object
  for the `.sbsel` class, so a plugin's `<select className="sbsel">`
  matches the host's and joins F6 roving focus (and ↑/↓ cycling with
  `data-cycle`) — the chevron the class always carried now actually
  shows, since the inline `background` shorthand no longer paints over
  it. Not built: a declared select kind in the manifest, left/right
  alignment — no consumer. **The api half for slice 6:** `HarmKind`, the
  `core.setHarm` message (`{ eventId, kind, text }`, refused at the door
  for an unknown kind or a non-string, at apply for text the grammar
  rejects), `ctx.query.harmAt(eventId, kind)` and
  `ctx.query.harmValid(kind, text)`. The last one settles where the
  harmony grammar goes: VALIDITY stays in core, because `SetHarmCommand`
  refuses what its regexes reject and core must own what it refuses; the
  plugin asks `harmValid` for `complete` and owns the editor affordances
  (charsets, the `o` → `°` mapping, the suggestion lists) — no second
  copy of a regex anywhere. The internal `chord` / `rna` specs commit
  through `core.setHarm` already, so the message runs end to end before
  its plugin exists (the `refuse` helper and the session write left
  `App.tsx` with it). Tests: `host.test.ts` +1 (the mapping and its two
  refusals) and the query test extended; editor 122, api 18, plugins 105;
  `verify-phase5` 222 (its two harmony hooks now read `select[data-lanes]`; one flaky voice-navigation check in a back-to-back run passed on its own), `verify-lyrics` 26, `verify-app` 18, the keyboard 25, all green.
  `App.tsx` **3,117 → 3,109**; initial chunk **599.0 kB** (ceiling 605.5).
- **Screenshots of the folder view and the pitch reference in the guide
  (2026-09-18).** `docs/scripts/build-shots.mjs` grew three shots at the
  end of its run, generated like every other: the pitch reference panel and
  a row of tiles under its trace, from a take synthesized from the score's
  own timemap and sung a little human (a slow vibrato, notes a few cents
  off and a few ms late) so the trace reads as a take; and the folder view
  listing a folder, which the browser cannot have — so the shot gives the
  workspace service a bridge-shaped fake answering the shell's own
  commands, and only the folder is invented. Embedded with `<Shot>` in the
  two guide pages; every shot regenerated at the released UI. The two
  pages were reachable only from What's new: they joined the sidebar's
  *Working with scores* group (beside playback and files), the landing
  page's cards, and the tour's header table (the 📁 and the 🎙).
- **Released 1.0.0 (2026-09-18).** The first stable version, tagged by the
  user, and ONE number for everything: the application (from 0.0.3), core
  (from 0.0.0), the docs site (from 0.0.1), `@battuta/api` (from 0.1.18 —
  the contract the phase set out to make, promoted as its exit criterion
  says, every plugin's manifest asking for `^1.0.0`) and the eight plugins
  (from the 0.1.0 they were born at and never moved from — the user
  noticed). The plan had named the application's release 0.1.0; the user
  chose to align it with the contract, so the phase's heading here carries
  the number that shipped. The surface report is rewritten at 1.0.0.
  DESIGN.md's *Host and plugins* section is written from the notes
  accumulated slice by slice, which closes the phase's documents.
- **"▶ score" beside "▶ song" (2026-09-18).** The user's one missing piece
  on trying it: the written notes, plainly, through MIDI, from the same
  playhead. `src/scorePlayer.ts` hands every note from the playhead on to
  the host's MIDI sink at once as an on/off pair — channel 1, velocity
  100, the off 10 ms early so a repeated pitch re-attacks — at the
  recording's pace through the alignment, so the two transports sound
  together; the sink's queue keeps the order and its panic is the pause.
  No ties, no articulations, no instrument: the reference pitch, and the
  playback plugin stays the performer. It sounds in the take's register:
  the pitches are moved by the inverse of the trace's "st" (the user's
  last fix — the trace is shifted to meet the notes, the notes are played
  to meet the voice), and a change while it plays restarts it where it
  is. The outputs are opened once on the
  first press and kept, closed on deactivate; without any the button says
  so. The plugin declares the `midi` capability. Tests: `scorePlayer.test.ts`
  (3), the lifecycle against a fake MIDI backend reading the bytes (+2);
  plugin suite 34; e2e 37.
- **The pitch reference plays its recording (2026-09-18).** ▶ / ⏸ in the
  panel plays the take from the white playhead through the host's context
  (one buffer source per stretch, `src/player.ts`), the line moves while it
  plays, and it is dragged anywhere on the strip (pointer capture). It
  FOLLOWS THE CARET: a move of the caret puts the line at that event's
  moment in the recording through the alignment, so hearing how a passage
  was taken is a click on its first note and play. For that the api grew
  one question, `ctx.query.eventIdAt(caret)` — the host answered it
  internally since Phase 2 — 0.1.17 → 0.1.18; the plugin pairs it with the
  onsets of every timemap id, rests included. The strip's click no longer
  sets bar 1 (the number does); the playhead starts where bar 1 begins.
  Closing the panel, clearing, another take and deactivation pause. Tests:
  `player.test.ts` (3) and the lifecycle (+1), plugin suite 29; e2e 36.
- **A transposition for the pitch reference, and a held note chased
  (2026-09-18).** The panel gained a transposition, **st**: semitones added
  to the detected pitch before it is compared and drawn (a voice an octave
  under the written part, a transposing instrument); the detected trace is
  kept as `raw`, the compared one derived, and the number is stored with
  the alignment (`align:<name>` now carries `transpose`). Two of the
  user's trims the same day: the octave buttons and the "trace" label went
  (a number and "st" are enough), and the analysis summary — length,
  voiced frames, cents — became a notice when the analysis lands rather
  than panel text seen all the time. Plugin suite 25, e2e 31. **The held note:** the user heard one note of
  `test.mei` sustain to the end of the piece, around the eighth attack.
  A new tool, `spikes/diag-playback-stream.mjs`, opens a score in the real
  editor, takes the host's timemap and facts, builds the player's own
  performance and replays the MIDI stream in delivery order: the score is
  clean — 137 attacks, 137 releases, no pitch attacked while sounding,
  no off and on of one pitch within two ms, nothing sounding at the end
  (the eighth attack, A4 for 112 ms, is followed by a rest); a dangling
  `<tie>` whose notes no longer exist is harmless. The one mechanism
  battuta itself could offer was found in the sink: every message rode its
  own `setTimeout`, so two messages a few ms apart could leave in either
  order under a coarse or throttled timer, and a same-pitch on before the
  previous off holds a voice on a synth until the panic. The sink now
  keeps ONE queue in delivery order behind one timer — by time, note-offs
  before note-ons at the same instant, then scheduling order — so the
  order is a property of the data (`midiOut.test.ts` +2, editor 146). Not
  claimed as the cause: the piano the user heard was a FluidSynth left
  running, whose channel-1 program is a piano, and every connected output
  receives the same notes, so a second, slower route (a network session)
  or a lost packet on it would hold a note the same way. An output choice
  in the player row is the feature if that is what it is.
- **The bottom panel area no longer covers the score (2026-09-18).** The
  pitch reference panel sat over the last row of measures and made them
  impossible to edit — the same flaw the side area had until 9b, and one
  the on-screen keyboard had carried since slice 4b unnoticed. The bottom
  area now publishes its measured height as `--battuta-bottom-h`; `<main>`
  pads the score by it, so the last measures scroll clear, and the caret
  follow counts the panel as part of the fold rather than scrolling the
  caret to a place behind it. Pinned in `verify-pitch-reference.mjs` (the
  padding equals the area's height, the last tile scrolls clear, the
  padding goes back to nothing when the panel closes; 28 checks);
  `verify-onscreen-keyboard.mjs` unchanged at 24. **And a MIDI report
  rather than a fix:** the user hears a piano from the DAW whatever
  instrument the track has. Battuta sends note-on and note-off on channel
  1 at one velocity and "all notes off" at stop — no program change, no
  controller, no system message, now or in any commit — to EVERY connected
  output plus the `battuta` virtual source in the shell. What names the
  instrument is therefore on the receiving side (a channel-1 part, a
  default-instrument track, or a second route hearing the same notes);
  the playback README now says exactly what the wire carries. A channel
  or an output choice would be the feature if the receiver cannot be
  told; not built unasked.
- **Slice 10b — the pitch reference plugin (2026-09-18). CLOSED; Phase 9's
  last plugin.** `packages/plugins/pitch-reference`, built in-house in the
  five checkpoints the brief named, each verified before the next: a
  recording decoded by the host's AudioContext (mono, 16 kHz); its pitch
  by plain YIN, hand-rolled (window 1024, hop 160, threshold 0.15,
  parabolic interpolation, unvoiced frames as gaps, a five-frame median),
  in yielded chunks with a progress figure; alignment by two numbers, an
  offset found at the first voiced run and a "recorded at ♩=" rate over
  the score's tempo — taken from the timemap, never estimated — kept per
  document name in `ctx.storage`, with the median deviation from the
  written pitch shown in cents; the trace over every measure tile on the
  overlays point, on the staff nearest its pitch, the axis fitted through
  the measure's own noteheads (the clef alone for a measure of rests),
  time along the notes' onsets, the written notes as faint bars; and the
  panel's controls (load, clear, the strip that sets bar 1 on a click, the
  tempo, on/off on the score). Decisions: no tempo detection, no polyphony,
  a repeated measure shows its first pass, the recording is never stored
  and never becomes a tab. `App.tsx` 3,017 → 3,017 and core untouched —
  the phase's central claim, on a signal-processing feature. One host
  refinement, closed in-house the same hour: a note's box on the overlays
  point is its HEAD, not its group (the stem put the centre a fifth off);
  `@battuta/api` 0.1.16 → 0.1.17 for that contract detail. Tests: the
  plugin's five suites (25); editor 144; `spikes/verify-pitch-reference.mjs`
  synthesizes a take from the score's own timemap with 300 ms of silence
  first and reads the results off the page — offset found, median
  deviation 0 cents, the trace starting 0.1 px from the first notehead
  (25 checks); `verify-overlays.mjs` unchanged. What remains for the phase
  exit is documents, not code: DESIGN.md's *Host and plugins* section
  written from the notes, `@battuta/api` promoted to 1.0, the 0.1.0 release.
- **Slice 10a — the overlays point (2026-09-18).** The last extension
  point the phase names, built in-house against 10b as its consumer:
  `ctx.overlays.add({ id, render })` mounts a layer over every measure
  tile in edit view, and `render` gets the tile MEASURED — its box, a box
  per engraved event, each staff's five lines with the context in force
  (clef, key, meter), in the tile's own CSS pixels. Decisions: the layer
  is draw-only (no pointer events; the host's hit-testing under it is
  untouched) and sits above the SVG, below the caret; it re-measures when
  the tile's ink moves (render, zoom, row reflow) and costs nothing while
  no overlay is registered — nothing mounted, no layout read; time is not
  in the props, because the timemap already names each measure by the
  same engraved id and carries the pitches; a header cell gets no layer.
  `@battuta/api` 0.1.15 → 0.1.16 (`OverlaysService`, `OverlaySpec`,
  `TileOverlayProps`, `OverlayBox`, `OverlayStaff`; core's `StaffContext`,
  `ClefContext`, `MeterContext` re-exported). Host module `overlays.tsx`,
  allowlisted. `App.tsx` 2,991 → 3,017: the mount inside each tile's
  aligned box and two session-stable lookups. Rehearsed from outside as
  the convention asks: `spikes/verify-overlays.mjs` registers a plugin at
  runtime that holds only `ctx` and reads its props off the page (14
  checks). Tests: editor 143 (+5), api 20, the plugin suites unchanged.
- **The first overlay plugin changes (decided 2026-09-18).** Slice 10's
  plugin is a wav pitch reference, not the MIDI piano-roll ghost layer:
  load a performance, detect its pitch (plain YIN, hand-rolled, on a
  16 kHz mono downmix), trace it over every measure and over the whole
  file in a bottom panel, with the written pitch on the same axis. Three
  choices with it: the score's tempo is taken, never estimated from the
  audio — alignment is an offset and a rate, with dynamic time warping as
  the next version; web and desktop alike, since decoding is a method on
  the host's AudioContext and a sidecar wav through the workspace is a
  later step; built in-house in five usable checkpoints, stopping at any
  if the api would have to grow. The piano-roll layer and OMR stay later
  consumers of the same point.
- **The shell smoke leaves the user's session alone (2026-09-16).** Every
  run of `verify-tauri.sh` restored the recovered session from the WebView's
  localStorage, opened its test scores into it and saved it back — a session
  full of smoke files to erase by hand before the next start. The shell now
  builds its window in code (tauri.conf.json's `windows` is empty) and takes
  `BATTUTA_EPHEMERAL_STORAGE=1`: an incognito WebView whose localStorage,
  IndexedDB and caches live in memory and vanish with the process. The smoke
  sets it on all three launches, asserts the shell acknowledged it, and
  fingerprints WebKit's per-origin storage before and after — it must not
  change. Nothing the smoke does can reach what the user had open. Two
  things the polluted session had been hiding: an empty store starts on a
  blank untitled score (rests only), so the playback probe had nothing to
  light — the first launch now gets a fixture score as its argument; and
  `on_page_load` fires at Started and at Finished, so every probe ran
  twice and probe3's second copy logged a FAILED line each run — the probes
  are scheduled once now, on Finished. 12 checks.
- **Slice 9b's gaps closed, and the side panel placed (2026-09-16,
  in-house).** The plugin slice wrote up three host gaps and the user
  asked for four changes to how the panel looks and sits; all in one
  pass. **The side area** (host/slots.tsx) now starts BELOW the header —
  the App measures the header and publishes its height as
  `--battuta-header-h`, the area's `top` reads it (folder-view §7.1: the
  area had been "mounted since slice 1" and wrong for five slices because
  nothing had ever been put in it) — sits on the LEFT, as most
  applications place a file view, and PUSHES the score right (`<main>`
  takes a matching left margin while a side panel is up) instead of
  covering it, which had made editing beside it impossible; the plugin's
  92 px clearance hack is gone. **The live guard** ignores only `removed`:
  macOS FSEvents keeps a recently created file's "created" flag on every
  later event (§7.6), so an open file reporting created or modified has
  changed under us either way; the shell smoke's probe4 accepts both
  kinds. And the watcher's event paths are now canonical, like every path
  the service hands out — macOS reports `/var/folders/…` for a root
  admitted as `/private/var/…`, so the guard's lookup by path missed
  until they matched. **The extension question** the 9b brief left open is decided:
  `.mei` only stays — the folder view is a view of MEI scores, and a
  MusicXML or ABC file in the folder is opened through the dialog and
  becomes an MEI tab the view then shows; no `ctx.formats.extensions`.
  **The panel's rows**: no dot and no bold for open scores; the score in
  the active tab is highlighted (`#cfe2f5`, `data-folder-active`), and an
  unsaved one keeps its `*` — the panel now takes `ctx.document` beside
  `ctx.documents`. **A convention** from §7.2: a declared entry point has
  two hooks over its life, the host's before the plugin loads and the
  plugin's own once it is active; anything addressing it from outside
  matches both. **And a bug the user caught by launching the app:** the
  shell's probes 3, 4 and 5 — page view and play, a folder pick, the
  folder view — ran on EVERY launch, not only under the smoke, so a
  normal start switched views, sounded a note and opened a folder by
  itself; they are gated behind the smoke's flags now (`BATTUTA_SHELL_TEST_FILE`
  for playback, `BATTUTA_WORKSPACE_TEST_DIR` for the two workspace probes),
  and the smoke now launches the shell once with no flag and fails if
  any of the three logs a line. Probe5 is also hermetic:
  the folder view remembers its folder across runs, so the previous
  smoke's temp folder came back at startup and the probe opened a
  `two.mei` there while the script appended to the new one — "guard no"
  for the wrong reason; it now picks (the pick command returns the test
  folder without a dialog) and clicks only a row whose path carries the
  test folder's name. Tests: editor 138, plugins 222; the folder-view e2e and
  the shell smoke with the layout and the kinds.
- **Slice 9b — the folder view (2026-09-16). CLOSED, and it is the
  measurement.** `packages/plugins/folder-view` is the first plugin that
  is **not an extraction** — nothing of it ever lived in the editor — so
  the number the phase has been working towards is the one that did not
  move: **`App.tsx` 2,991 → 2,991**, with the host's entire diff being the
  two lines in `plugins.ts` that every plugin costs and a `package.json`
  dependency. A whole feature, and the host did not grow for it.
  What it does: a side panel over a folder the user picked — sub-folders
  opening in place, open tabs marked and unsaved ones starred from
  `ctx.documents` (never off the DOM), a click opening through the host's
  ONE open path, and a recursive watch keeping the list level with the
  disk. Entry point a declared 📁 (`dimUntilActive`), activation on that
  command and on `onSettings:folder`, `capabilities: ["workspace"]`, and
  in a browser the panel opens and says the desktop app is required.
  **`@battuta/api` 0.1.15, unchanged** — 9a built every call against this
  panel as its named consumer, which is why this ran without a stop; the
  one question 9a left open on purpose is answered the way it allowed:
  the panel lists `.mei` only, because the extensions that are currently
  openable are the host's `openExtensions` and are not on the api. Copying
  that list into the plugin is the tempting third option and would be
  wrong the first time a user turned the formats plugin off — the addition
  to propose is `ctx.formats.extensions: Store<readonly string[]>`, a
  store rather than a getter for exactly that reason, with a test already
  written that will change when it lands. **Four things the e2e found that
  no unit test could**, all in BUILDING.md §7: the **side panel area
  starts underneath the app header** (`top: 0`, z-index 32, against a
  sticky 75 px header at 35 — the area has existed since slice 1 and this
  is its first consumer, so it had been wrong for five slices; the plugin
  clears it and both scripts click through the cleared strip so a header
  that grows fails a test); **a declared entry point has two hooks over
  its life** (`data-slot-command` asleep, the plugin's own once a runtime
  item replaces the face — and the shell probe only found out on its
  SECOND run, because the first had persisted a folder that woke the
  plugin at startup); **an error state has to carry its way out** (a
  remembered folder that had been deleted showed the reason and no button
  to pick another); and **"no shell" and "no folder" are the same
  `false`** from `openFolder`, so opening the browser build once would
  have wiped the desktop app's remembered folder — `available` is the
  discriminator, pinned by two tests that differ only in whether the
  bridge exists. Tests: `tree.test.ts` (15, the list model as a table),
  `folder-view.test.ts` (21, against a real host and a fake shell bridge);
  editor 138, core 224, api 20, plugins **222**. E2e: a new
  `verify-folder-view.mjs` (**15 checks**, the browser half — the entry
  point, the side area, the honest refusal) and `probe5` in the shell
  smoke driving the same UI end to end (folder picked without a dialog,
  two scores listed, one opened by clicking its row, that row marked open
  from `ctx.documents`); every other script unchanged. Union keymap
  snapshot byte-identical; initial chunk **368.7 kB** against the 375.0 kB
  ceiling 9a set. **One gate is not green and it is not this slice's:**
  9a's probe4 asserts the watcher reports `modified` for an append, and
  macOS FSEvents reports `created` for a file created moments earlier —
  it fails with this plugin absent, and the same mismatch stops 9a's live
  guard firing on macOS (`App.tsx` filters `kind !== "modified"`). probe5
  therefore reports the guard rather than asserting it, and was verified
  against the shell binary directly. Written up in §7.6, not resolved:
  the guard and probe4 are both 9a's.
- **Slice 8b — the format converters are a plugin (2026-09-16). CLOSED
  on the second attempt.** `packages/plugins/formats`: five imports
  (MusicXML plain and zipped, ABC, Plaine & Easie, Humdrum) and three
  exports (MIDI of the written score, Humdrum, PAE), all of them Verovio's
  Humdrum-enabled build inside the plugin's **own worker** — which is the
  slice's second claim after the dist one: *a worker is a plugin's to
  ship, not a host service to ask for*, so the manifest declares no
  capability at all. The **table moved into `src/manifest.ts`** (rule 3
  leaves nowhere else: the manifest must declare the formats and may
  import nothing but the api), each entry naming its Verovio call
  (`from` / `op`) beside its contribution, and it stays the single source
  of truth — `convert.test.ts` moved with it, assertions unchanged,
  holding it against the real toolkit. Ids are `battuta.formats.<format>`
  with **PAE and Humdrum sharing one**, so six activation events cover
  eight registrations: an activation event names a capability the user
  reached for, not a function signature. **SVG left the table entirely**
  rather than just staying unregistered — it is engraving from the render
  pool, not a conversion, and a table that is the single source of truth
  for X must contain exactly the things that are X; the App carries its
  one entry inline. **The number that matters is not the budget line**:
  the initial chunk moved 365.0 → **364.5 kB** (the worker was never in
  it), while the **13.45 MB `convertWorker` asset** is now referenced by
  `plugin-formats-*.js` and by nothing else, with the entry's static
  closure `battuta-shared` alone. **`@battuta/api` 0.1.14, unchanged** —
  the one addition this plugin needed (`ctx.query.mei()`) was made
  in-house first, after the first attempt stopped on it; the
  `vite.config.ts` edit the brief allowed was measured unnecessary (a
  worker is a separate Rollup sub-build, out of `manualChunks`' reach).
  Two things the second attempt found and wrote up: **"off" is measured in
  what is released, not in what leaves the UI** — the registrations
  disposed cleanly while a 12 MB worker kept running, so `Converter` gained
  a `dispose()` added to `ctx.subscriptions` last (disposed first, so
  nothing is mid-conversion when the worker goes) and the suite asserts
  the termination; and **when a plugin is hard to test because a platform
  global is missing, stand in the global, not a seam in your own code** —
  a `FakeWorker` on `globalThis`, which is also the only thing in the
  repository that checks the id → Verovio mapping on the wire. Tests:
  `convert.test.ts` (7, moved), `formats.test.ts` (17, new); editor 130,
  core 224, api 20, plugins **186**. E2e: `verify-formats` **14 checks,
  every assertion identical** — only the `.mxl` fixture's path (it lives
  with the pinning test) and the three export ids changed; app 18, phase 2
  20, phase 3 21, phase 4 67, phase 5 221, lyrics 25, keyboard 24, the
  shell smoke 7 of 7. Union keymap snapshot byte-identical.
  `App.tsx` **2,946 → 2,935**.
- **Slice 9a — the workspace service and the open documents
  (2026-09-16, in-house). CLOSED; slice 9 split into 9a and 9b.** Checked
  before the handoff: the `panels` side area existed and nothing else the
  folder view needs did. **`ctx.workspace`** (capability `workspace`,
  offered by every build; host module `workspace.ts`): `available` (false
  in a browser — the panel says the shell is required and stops),
  `pickFolder()` (the native folder dialog), `openFolder(path)` (re-admit
  a folder a plugin persisted), `readDir(path)` (folders first, hidden
  entries skipped), `openDocument(path)` (through the App's one open path:
  an already-open tab is focused, an import converts, the mtime is
  recorded) and `watch(path, listener)` (recursive, the bursts a save
  produces coalesced into one event per path). **Scoped to the folders
  the user picked**: the shell keeps the roots and refuses every list,
  read and watch outside them — no fs plugin, no broad permission; six
  Tauri commands (`workspace_pick_folder`, `_open_folder`, `_read_dir`,
  `_read_file`, `_watch`, `_unwatch`) and a `notify` watcher emitting
  `workspace-change`, behind the JS facade that is the contract. **The
  open documents as data**: `DocumentInfo` gained `path?` and `dirty`, and
  `ctx.documents` lists every open tab in order while `ctx.document` stays
  the active one — a folder view marks what is open and unsaved from
  this, never from the DOM. **The external-change guard is live**: the
  App subscribes to the service's change stream, and a file open in a tab
  that changes on disk under any watched folder is announced the moment
  it happens (the save-time mtime check stays as the last line) — live
  file watching, open since 0.0.2, closes with a folder picked. Tests:
  `workspace.test.ts` (6: the browser backend refuses politely; in the
  shell the commands and their arguments, routing by watch id, coalescing,
  dispose unwatching even before the shell answered, the bound opener),
  `host.test.ts` +2 (`ctx.documents` with dirty and paths, the capability,
  the opener), the shell smoke's eighth check (the pick without a dialog
  through `BATTUTA_WORKSPACE_TEST_DIR`, two entries listed, a read outside
  the roots refused, a watch placed and the script's append to a file
  observed as `modified`). `@battuta/api` 0.1.14 → **0.1.15**. **The budget, raised on purpose:**
  the workspace facade is host code by design — a platform capability
  with a shell backend and a browser fallback lives in the host, the way
  the MIDI service does — and it put the initial chunk at 367.9 kB
  against 7b's 368.2 kB ceiling, 0.3 kB from red with 9b's manifest still
  to join the shared chunk; `budget.json` goes to 384,000 bytes (measured
  376,730 + 2%), the first raise since the ceiling was set and the reason
  is this sentence. Not added,
  for want of a consumer: `onDocument:` firing, any write access, a
  browser backend over the File System Access API. One question left open
  for 9b on purpose: a folder view must know which extensions are scores,
  and the host's accept list is not on the api — the brief names the shape
  to propose.
- **Slice 8b stopped, and its one gap closed (2026-09-16, in-house; api
  0.1.13 → 0.1.14).** The formats plugin's first attempt delivered
  nothing and left `packages/plugins/formats/POSTMORTEM-2026-09-16.md`
  (its BUILDING.md, renamed as the earlier attempts' were) — the right
  outcome, and the reasons are the document's. **The gap:** an export
  producer takes no argument, and nothing on the api yields the
  document's MEI; 8a's three internal export registrations had it by
  closing over the App's session, which a plugin cannot do. So the export
  half was rehearsed against the registry — the menu row, the wake-up,
  the save path — and not against the contract. Closed: `ctx.query.mei()`
  returns the document as MEI text, score-based (what the pages are
  engraved from and a converter reads), null without a document; the
  App's own export registrations now read through it, so the rehearsal
  holds only what a plugin holds. **The lesson, now a convention:**
  rehearse a point from something that has only `ctx` in scope — an
  internal registration that closes over the session hides exactly what a
  plugin lacks, and this was the second sighting (7b's export file name
  was the first). Also established by the attempt and kept in its
  BUILDING.md for the next: a plugin can own a Vite worker with no host
  edit (a worker is a separate Rollup sub-build, out of `manualChunks`'
  reach — the opposite of 7b's preload helper); one id per FORMAT, not
  per direction (PAE and Humdrum go both ways: six ids, six wake-ups);
  the table lives in the manifest (rule 3 forbids a third module) and
  SVG is not in it (engraving, the host's); a plugin's `verovio.d.ts`
  should declare only the converter calls, so rule 1b becomes a type
  error; and a half-moved worker would have shipped as two byte-identical
  copies Vite deduplicates by content hash — until the first edit. Tests:
  `host.test.ts` +1; editor 136, api 20, plugins 162.
- **Decision: Verovio's converter build may live in a plugin; engraving
  may not (2026-09-15, the user's).** The boundary test forbade `verovio`
  outright, to keep engraving out of plugins. The formats plugin's target
  is precise — take the Humdrum-enabled build out of the host — so the
  rule is relaxed to match the intent instead of the package name:
  `verovio/wasm-hum` and `verovio/esm` are allowed imports and `verovio`
  an allowed dependency; the render build (`verovio/wasm`, or the bare
  package) stays refused; and a new rule refuses any Verovio engraving or
  layout call in a plugin (`renderToSVG`, `renderToTimemap`,
  `getPageWithElement`, …) — rendering is a host service, a plugin's
  Verovio converts formats only. Tone in 7a, Verovio in 8a: each
  relaxation for one plugin's stated purpose, with the intent kept as a
  testable rule rather than dropped with the package name.
- **Slice 8a — the import half of `formats` (2026-09-15, in-house).
  CLOSED; slice 8 split into 8a and 8b the same day.** Written first:
  `spikes/verify-formats.mjs`, 14 checks through what a user touches — an
  `.mxl` through the file input opens as a new tab named after the file,
  an ABC file imports as text, a `.xml` holding MusicXML is told apart
  from MEI by its root, an unknown extension is refused with a notice,
  the accept list covers every format, and the four Verovio exports
  download real files (an SMF header, `**kern`, PAE, `<svg`) from menu
  rows in order. Green before, green after. **The registry grew its
  import half** (`host/formats.ts`, now `FormatStore`): a manifest's
  `contributes.imports: [{ id, label, exts, binary?, roots? }]` widens the
  open dialog's accept list — the browser input's and the shell's native
  filter, which now takes `exts` and `binaryExts` from the frontend
  instead of a Rust constant — before the plugin's code loads; opening
  such a file fires `onFormat:<id>`, waits for
  `ctx.formats.registerImport(id, convert)`, hands the converter the file
  as text or, for a `binary` import, as bytes, and opens the MEI that
  comes back as a NEW unsaved document (0.0.3's rule: a plain save must
  never overwrite the `.musicxml` source). **Detection is the host's:**
  `.mei` is native, an extension one import claims is that import, `.xml`
  is MEI unless an import claiming it declares `roots` and the content's
  root element is one of them (MusicXML's `score-partwise` /
  `score-timewise`), nothing claiming it is unsupported — a plugin
  declares extensions and roots, never a sniffer; `detectImport` and
  `OPEN_EXTENSIONS` left `formats.ts` with their tests, which now run
  against `host.formats.detect`. **Multi-file exports:** `ExportPayload`
  may be `{ files: [{ bytes, filename }] }`, which is what the SVG export
  is (a page per file) — and SVG stays the host's, since it is engraving
  from the render pool, not a converter. **The App's converters are
  internal registrations:** the five Verovio imports and the three Verovio
  exports through the lazy converter worker, SVG through the pool, so the
  open path (`openFile`, one function where there were two) and the menu
  run on the registry alone — `exportAs`, the `EXPORT_FORMATS` rows, the
  `.mxl` special case (now "whatever declares `binary`") and the two
  import functions' format knowledge left `App.tsx`; `IMPORT_FORMATS` /
  `EXPORT_FORMATS` stay the pinned table of what the bundled Verovio can
  do. `@battuta/api` 0.1.12 → **0.1.13** (`ImportContribution`,
  `ImportFile`, `ExportFile`, `registerImport`). Tests: `host.test.ts` +3
  (declared imports widen the accept list before the plugin loads and
  `importFile` wakes it with `onFormat:`; the detection table; ownership),
  the `files` payload through `produce`, the api's import validation;
  editor 135, api 20, plugins 162; e2e `verify-formats` 14, `verify-phase3`
  21, `verify-app` 18, and the shell smoke 7 of 7 with the new
  `open_score` signature — all green. Not moved yet, by design: the converter
  worker and the Humdrum-enabled Verovio build stay the App's until 8b,
  so the dist is unchanged; initial chunk **365.1 kB** (ceiling 368.2).
  `App.tsx` 2,945 → 2,942. 8b is next.
- **Slice 7b's gaps closed (2026-09-15, in-house; api 0.1.11 → 0.1.12).**
  The plugin slice stopped at two gaps and named a weakness, as its brief
  said to; each was the host's to take. **`DocumentInfo.name`**: the tab's
  name — the file's base name without its extension — beside the MEI
  `title`, which is often empty and never the file's name. The playback
  plugin's export returns `filename: <name>-playback.mid` again, as 0.0.3
  saved it, and no longer collides with the written-score MIDI export;
  slice 9's folder view is the second consumer. Every fake snapshot in the
  test suites gained the field. **The shell's playback probe** is alive
  again and asserted for the first time: `main.rs`'s probe3 no longer
  fetches a `window.__SAMPLE_URL__` a plugin may not set — it clicks page
  view (waking the playback plugin: its lazy chunk, then Tone's, over
  `tauri://`), presses ▶ once the pages render, and waits for a lit note,
  which the player only produces after `decodeAudioData` has accepted the
  Salamander mp3s — so one line proves the lazy chunks resolve in the
  shell AND WebKitGTK's mp3 support, the check the old hook made;
  `verify-tauri.sh` grew a seventh PASS and an 18 s window, and is green
  7 of 7. **The DOM-global rule** in `plugin-boundaries` was tightened
  from "`window` followed by `.`, `[` or `(`" to any use of the global as
  a value — `(window as T)`, `typeof window`, `window,` — still ignoring
  `ctx.document`, object keys and type members; the cast that slipped past
  in 7b's first draft is a test case now, and every shipped plugin passes
  the tighter rule unchanged. Left as written up: §7.4 (a dynamic import
  inside a plugin buys lazy execution, not a lazy chunk — the host's
  `manualChunks` is coarser than a plugin's imports, and a 2 kB saving is
  not worth an exception) and §7.8's few milliseconds of already-scheduled
  sound after an edit (a synchronous "an edit is about to happen" hook
  has no second consumer). Tests: editor 135, api 19, plugins 162.
- **Slice 7b — playback is a plugin (2026-09-15). CLOSED.**
  `packages/plugins/playback` — the last of the "move a whole feature
  out" slices, and the first where the bundle budget was the point.
  `player.ts`, `performance.ts`, `midiExport.ts`, the 30-file Salamander
  subset and the transport row left `apps/editor/src` as they stood after
  7a; `host.audio` / `host.view` / `host.query` became `ctx.*` and
  nothing else in them changed. The manifest declares
  `capabilities: ["midi", "audio"]`, wakes on `onView:pages` (page view
  is the gesture that means "I want to listen") and on
  `onFormat:battuta.playback.midi`, and contributes ONE export — no
  command, no keybinding, no declared slot item: the row is not an entry
  point that opens something, it IS the feature, and the view that would
  show it is the view that wakes the plugin. `activate` adds one
  `docHeader` item whose component subscribes to a view store and renders
  `null` outside page view, so the item is never added and removed and
  never remounts mid-play (4b's §7.6 again); every `data-player-*` /
  `data-midi-*` hook and every inline style is verbatim.
  **The budget, for real:** Tone.js (332.5 kB) is behind a dynamic
  `import()` and is its own lazy chunk, the piano is ~2 MB of assets
  fetched on the first attack, and the initial chunk fell **596.0 kB →
  360.8 kB**; `budget.json` lowered 620,000 → **377,000** bytes (measured
  369,473 + ~2%), with the entry importing neither the plugin chunk nor
  the Tone chunk. Getting there cost one host edit the brief did not list
  and this bullet therefore names: **Vite's `__vitePreload` helper** is
  emitted once and shared by everything with a dynamic import — until now
  only the host's plugin loader — so with the plugin's own dynamic
  imports it became shared, `manualChunks` had no opinion, and Rollup put
  the 700-byte helper inside `plugin-playback`, which the entry then had
  to import statically. One line in `vite.config.ts` names it
  `battuta-shared`, next to the two lines already there for core and
  React: third instance of one rule — anything the host and a plugin
  share must be named — and the slice's own gate cannot pass without it.
  Found with the `generateBundle` hook `packages/plugins/README.md`
  prescribes, not by grepping the bundle. **Settings:** `tempo`,
  `midiOut` and `midiTranspose` moved into the plugin's namespace through
  a second dated entry in `apps/editor/src/settings.ts` (the 4b
  precedent), with its seven cases. **`@battuta/api` 0.1.11, unchanged** —
  *API may grow: None* held, and the one place it shows is written up
  rather than taken: the export used to save as `<score>-playback.mid`
  and now saves as `<score>.mid`, colliding with the written-score MIDI
  export, because `DocumentInfo` carries the score's `title` and not the
  open file's NAME. The gap is BUILDING.md §7.2 with the addition it
  wants (`DocumentInfo.name`, consumers: this export and slice 9's folder
  view) — the user's to approve, not the slice's to take. Also honest:
  the shell's mp3-decode probe (probe3) is now inert, because
  `window.__SAMPLE_URL__` was a plugin-forbidden DOM global and the
  samples no longer exist at startup — §7.3, with the two ways back and
  neither taken; `verify-tauri.sh` never asserted it and stays 6 of 6.
  Tests: `performance.test.ts` (8) and `midiExport.test.ts` (6) moved
  with their assertions unchanged, `playback.test.ts` (16) new — the MIDI
  sink makes the whole transport runnable in node, so stop-on-edit,
  stop-on-leaving-page-view, the transpose, the no-output notice and the
  switch taking row and export away together are assertions rather than
  hopes; editor 135, core 224, api 19, plugins **162**. E2e all green and
  every hook untouched: phase 5 **222** (its playback section not edited),
  app 18, phase 2 20, phase 3 21, phase 4 67, lyrics 26, keyboard 25, and
  the shell smoke 6 of 6. Union keymap snapshot byte-identical (playback
  has no key). `App.tsx` **3,133 → 2,945** (−188).
- **Slice 7a — the audio context, the timemap and the facts (2026-09-15,
  in-house). CLOSED.** What a player needs from the host and cannot make
  itself, built and consumed by the in-App player first, so 7b finds
  every door open. **`ctx.audio`** (host module `audio.ts`): the app's one
  `AudioContext` — `unlock()` creates it synchronously on the first call
  and resumes it on every one (call it in the click, before any await;
  the autoplay policy binds the unlock to the gesture), `context()` hands
  it out for a plugin to connect its own instrument, `timeAt(ms)` converts
  the `performance.now()` clock to the context's seconds so a scheduler
  working from timers, as the MIDI sink does, still lands its attacks
  sample-accurately. Capability `audio` replaces the reserved, never-used
  `playback`; the api's tsconfig gained the DOM lib for the type. **The
  timemap, read-only**: `ctx.query.timemap()` — Verovio's timemap of the
  expanded form as data (`events`, `notes`, `idMap`), a render service;
  types on the api (`render.ts`), since the render pool produces them,
  not core; null without a document, rejecting with the render error; the
  adapter sets the `__PLAYBACK__` dev hook so phase 5's form and tie
  checks read what they read. **The facts**: `ctx.query.notation()` —
  core's `playbackShaping` became `notationFacts`, reporting which note
  ties INTO which and which MARKS a note carries (`slur`, `tenuto`,
  `staccato`, `staccatissimo`; a note under a slur with a staccato has
  both — a fact, not a verdict); the `GATE_*` constants and
  `mergeTiedSpans` left core for the editor's new `performance.ts`, with
  their tests, because what a tie or a staccato MEANS in sound is a
  performance decision and there can be several performers. **The
  highlight** as `ctx.view.highlight(cue)` / `clearHighlight()`, bound by
  the App as a view adapter (host module none: it is a binding, like the
  session's). **`onView:<mode>` fired** from the host's editor mirror on
  every change and once for the first view published — reserved since
  slice 1, fired now. **The export half of `formats`** (host module
  `formats.ts`): `contributes.exports: [{ id, label, ext, mime, title? }]`
  listed in the battuta menu before the plugin loads (`data-export=<id>`
  kept), `onFormat:<id>` fired when a declared export is produced with no
  producer yet, `ctx.formats.registerExport(id, produce)` demanding a
  declaration (two locks: the context reads the manifest, the store the
  ownership; two plugins on one id → the second fails), the App owning
  the one SAVE path and the registry who produces; the hard-coded "export
  playback MIDI" is the first INTERNAL registration. **The in-App player
  rewritten onto all of it**: `player.ts` is now a lookahead scheduler on
  the wall clock — it builds its performance from `timemap()` and
  `notation()` (`performance.ts`: tie chains merged, gates applied,
  clones mapped to the engraved ids they light), hands attacks to its
  Tone.Sampler on the host's context (`Tone.setContext`) or MIDI sends to
  the sink at the same `atMs`, fires cues to `host.view.highlight`, and
  keeps pause / seek / speed by releasing and rescheduling from a
  position; Tone's transport, `Part` and `Draw` are gone, and so is the
  second copy of the duration loop `midiExport.ts` carried — it encodes
  the same performance. Behaviour identical: phase 5's playback section
  green with every hook (`data-player-*`, `g.playing`, `__PLAYBACK__`)
  unchanged. Rule change, the user's: `tone` left the plugin boundary
  test's forbidden list (a plugin brings its own instrument since the
  host owns only the context; `verovio` stays forbidden). `@battuta/api`
  0.1.10 → **0.1.11**. Tests: `audio.test.ts` (4), `performance.test.ts`
  (8: the merge cases moved from core, the gate table, the performance),
  `midiExport.test.ts` on a built performance (6, assertions kept),
  `host.test.ts` +7 (the two queries, the view service, `onView:`, the
  audio capability, the export registry end to end, duplicate
  declaration), core's `playback.test.ts` reporting facts (5), the api's
  export validation; editor 141, core 224, api 19, plugins 132; e2e phase 5
  222 (its playback section untouched; one DEV hook elsewhere in the
  script followed the session method's rename, `playbackShaping()` →
  `notationFacts()`), lyrics 26, app 18, keyboard 25, and the shell smoke
  6 of 6 — all green. Not moved yet, by design: Tone.js
  and the samples stay the App's instrument until 7b, so the initial
  chunk is **596.0 kB** (ceiling 605.5) and the budget drops in 7b.
  `App.tsx` 3,091 → 3,133 (+42: the view adapter, the timemap adapter and
  the export registration replaced two smaller blocks; the row and the
  player leave in 7b). 7b is next.
- **Decision: slice 7 splits into 7a and 7b; the host owns the audio
  context, the plugin owns the instrument and the performance
  (2026-09-15).** The pattern since slice 5, applied to playback, after
  two corrections by the user. The first draft put the performance (ties
  merged, gates applied, clones mapped) into core as data the host
  renders — wrong owner: how a score is PERFORMED is an interpretation,
  there can be several players, and the playback plugin is the only
  consumer; core keeps what it reads from MEI (which note ties into
  which, which marks a note carries) and the player decides what that
  means in sound. The second draft gave the host a sampled piano as a
  "sound out" service — wrong again: the platform capability is the
  `AudioContext` (one per app, unlocked inside a user gesture, its clock),
  not an instrument. So the host's services are the MIDI ports (slice 3)
  and, new, **the audio context**: `ctx.audio.unlock()`, `context()` and
  `timeAt(ms)` — a plugin connects its own synth or sampler to it, and a
  metronome or a note preview can share it tomorrow without fighting for
  the unlock. Tone.js and the Salamander subset move into the playback
  plugin in 7b, behind a dynamic import, and the budget drops there; the
  boundary test's ban on `tone` in a plugin is lifted (verovio stays).
  7a also lands the read-only render service `ctx.query.timemap()`, the
  facts `ctx.query.notation()`, the highlight as `ctx.view`, `onView:`
  fired, and the export half of `formats` (`contributes.exports`,
  `ctx.formats.registerExport`, `onFormat:` fired, host module
  `formats.ts`), and rewrites the in-App player onto all of it first — a
  lookahead scheduler over its sampler and the MIDI sink, its own
  performance from timemap and facts — so 7b moves it with *API may
  grow: none*. `onPlay` stays reserved and unfired — a key would be a
  plugin binding. The briefs are in PLANNING.md.
- **Decision: validity lives in core and the api asks it — `harmValid` is
  back (2026-09-15, in-house; api 0.1.9 → 0.1.10).** Slice 6 moved the
  whole harmony grammar into the plugin and let `core.setHarm` write any
  text, on the argument that core only refused because core owned the
  regexes. The user reversed it with the reason the brief had lacked: **a
  second writer.** A generator plugin that reads a measure and writes its
  harmony is on the horizon, and every writer of a `<harm>` must be
  refused the same text — so the guard sits below all of them, in core,
  and the api exposes the same question rather than have each plugin carry
  a copy. And the rule behind it is consistency: **if the api validates,
  it validates every time** — a message with a grammar is refused by core,
  and the grammar is askable through a query. So `CHORD_RE` / `RNA_RE`,
  `isChordSymbol`, `isRomanNumeral` and `isHarmText` are core's again and
  `SetHarmCommand` refuses on them (its two validity tests and the
  refusal test came home); `ctx.query.harmValid(kind, text)` is on the api
  again, answered by the host straight from core — a question about text,
  it needs no document — and `core.setHarm`'s doc promises the refusal
  once more. The plugin keeps what is the editor's: the charsets
  (`accepts`), the numeral key mapping (`transform`) and the suggestion
  lists (`suggest`); its `complete` is `ctx.query.harmValid`, and
  `suggestions` takes the validity predicate as a parameter for its one
  rule that needs it, so the plugin holds no copy of a regex and its unit
  test injects a deliberately small fake (the real answer is exercised
  through the host in `harmony.test.ts`). `engines.battuta` ^0.1.10. The
  plugin's BUILDING.md §7.2 and §7.3 keep their reasoning with the
  reversal noted: the argument was right that "core refuses" alone does
  not hold the grammar in core; it missed that a second writer does.
- **Decision: core owns the document's data types; the api re-exports
  them (2026-09-15, in-house; api 0.1.8 → 0.1.9).** Slice 6 left
  `HarmKind` declared twice, once in core and once on the api, with a
  type-level assertion in `host/messages.ts` holding the two equal, and
  called the duplication forced by the standalone rule. Four more types
  had been declared twice since the api went standalone in slice 2
  (`CaretPosition`, `BlockSelection`, `Pitch`, `PitchEvent`) and
  `SylValue` since 5a. The user's call: the model owns what a caret, a
  block, a pitch, a syllable or a harmony kind IS, so core declares each
  once and `packages/api/src/document.ts` re-exports exactly those six —
  plain JSON, no class, nothing else of core — which refines the
  standalone rule rather than breaking it: the api imports nothing of
  the editor, and of core only the data types it hands to plugins,
  type-only, erased at runtime; a plugin still imports `@battuta/api`
  alone, and `plugin-boundaries` still fails the build on a core import.
  Two consequences, both handled. **The surface report could no longer
  see those shapes** — a re-export emits as a name — so `surface.mjs` now
  resolves every re-export the api makes and prints the declaration it
  points at in a closing section of `api-report.d.ts`; a field changing
  in core is a surface change here and needs the version bump like any
  other. **Build order**: the api's compile now needs core's
  declarations, and npm's workspace `prepare` order is not something to
  lean on (slice 1's CI failure was exactly that), so the two build
  tsconfigs are TypeScript project references — core's is `composite`,
  the api's references it and builds with `tsc -b`, which builds core
  first from any state; checked by deleting both `dist/` folders and
  running the api's prepare alone. The api declares `@battuta/core` as a
  dependency (`*`, the workspace) so the graph says what the imports do;
  lockfile updated; the pin in `host/messages.ts` is gone, because a type
  declared once cannot drift. (A first attempt ran the dependency the
  other way — core importing the api's declarations — and was reversed
  on review the same hour: it kept the api's snapshot self-contained but
  put the model's vocabulary in the plugin contract's package, which is
  backwards; the report change above is what makes the right direction
  cost nothing.) Harmony's BUILDING.md §7.4 keeps its reasoning with a
  note that the premise was one-sided.
- **Slice 6 — the harmony lanes plugin (2026-09-15). CLOSED, and the
  `lanes` point is frozen.** `packages/plugins/harmony` declares two lanes
  (`battuta.harmony.chord` above, `battuta.harmony.rna` below), activates
  on `onLane:` of either and registers both specs as one function of
  `kind`. **No api addition and no host change** — `@battuta/api` stays at
  **0.1.6**, `api-report.d.ts` unchanged — and, the point of the slice,
  **no change to the `lanes` point either**: not a field, not a query. The
  two lanes use `accepts`, `transform`, `complete` and `suggest`, the four
  `LaneSpec` fields lyrics leaves unset, so between 5b and 6 every field
  of the point has a consumer and none has a third state. Slice 5a shaped
  it against these two lanes before either left `App.tsx`, and that is why
  both extractions were boring.
  - **The whole grammar moved, and the api SHRANK.** The brief split it by
    validity — regexes stay in core because `SetHarmCommand` refuses on
    them, affordances go to the plugin, which asks back through
    `ctx.query.harmValid` — and the slice first shipped that way. On
    review the justification turned out to be circular: **the command
    refused because core owned the grammar**, and nothing else held the
    regexes there. What a chord symbol IS has no MEI knowledge (`CHORD_RE`
    is a regex over a string, and MEI puts no constraint on `<harm>`
    text), so the reflection plugin's rule applies without an exception —
    *parses a chord symbol → the plugin's, even if it sat in core before*.
    `CHORD_RE` / `RNA_RE` / `isChordSymbol` / `isRomanNumeral` /
    `isHarmText` joined `HARM_CHARS` (→ `accepts`), the `o` → `°` / `0` →
    `ø` mapping (→ `transform`) and `CHORD_QUALITIES` / `RNA_BASES` /
    `harmSuggestions` (→ `suggest`) in `src/grammar.ts`, with every core
    test case. **Core keeps the ELEMENT** — `harmTextAt` and
    `SetHarmCommand`, 55 lines and three exports lighter — and the command
    now writes the text it is given, exactly as `SetSylCommand` does.
    `HarmKind` stays in core with them: it is not grammar but the
    discriminator of an element (`isKind` reads `type="rna"`, the command
    writes `type` and `place`), and the api declares its own because
    neither package may import the other — the api is standalone by rule
    and core sits below it. That duplication was unpinned in one
    direction: `toCommand` fails to compile if the API grows a kind core
    lacks, but a kind added to CORE alone would have been silent. A
    type-level assertion in `host/messages.ts`, the one place both are in
    scope, now catches both; checked by adding a third kind to core and
    watching the editor's typecheck fail. The
    cost, stated plainly: a plugin sending `core.setHarm` directly can
    write junk into a `<harm>`, as `core.setSyl` already allows for a
    `<syl>`; nothing a USER can do reaches it, because the lane's
    `complete` stops an incomplete buffer before a message is built. The
    gain: turning the plugin off unloads the grammar with the feature, one
    opinion about what a symbol is instead of two modules agreeing, and
    `suggest` no longer calls a host query on every keystroke.
    **`ctx.query.harmValid` then had no consumer at all and left the api
    (0.1.7), and `core.setHarm`'s own promise changed with it — it no
    longer refuses, which the api report treats as the contract change it
    is (0.1.8). `@battuta/api` 0.1.6 → 0.1.8**, the report regenerated
    twice. Two leftovers
    the move exposed went with it: `session.setHarm`, dead since the
    internal specs left, and core's `isHarmText` import in `App.tsx`.
  - **`App.tsx` 3,109 → 3,091** (−18) and it now has **no lane code at
    all**: the mechanism went in 5a, lyrics in 5b, harmony here. What
    remains is the lane ADAPTER — the caret path and what sits on it —
    which is the document's view and would exist for any lane. The union
    keymap snapshot is **byte-identical**: harmony is picked from the lane
    box, so unlike 5b this extraction moves no binding.
  - Initial chunk 598.3 → **598.1 kB** (ceiling 605.5); the plugin a **1.6
    kB lazy chunk**. Tests: harmony 30 (13 grammar, 17 lifecycle), lyrics
    26, editor 123, api 18, core 223 (−3: every grammar case moved, and
    "rejects invalid text" became "writes the text it is given"), other
    plugins 79. **`verify-phase5.mjs` 221/221 with exactly its two named
    hooks changed** (the select's option VALUES become the lane ids; the
    select is found by `data-lanes`, which is the host's), `verify-lyrics`
    25/25 and every other script unchanged, the shell smoke 6/6.
  - Two dead ends worth the next author's time. Assertions in the moved
    suggestion test failed on arrival and **were the test being wrong, not
    the code** — a narrowed fake grammar accepted a buffer the case assumed
    it rejected, and the seven chord roots return through an early path
    that never meets the six-item cap; when a moved test fails on arrival,
    suspect the move. And the split itself: **a rule that explains the code
    you already have is not the same as a rule that would have produced
    it** — "validity versus affordances" is a real distinction and was
    still the wrong axis, because the module's subject is the element, not
    the vocabulary. `packages/plugins/harmony/BUILDING.md` §7 has both.
- **Slice 5b — the lyrics lane plugin (2026-09-14). CLOSED.**
  `packages/plugins/lyrics` is the first consumer of the `lanes` point from
  outside the host, and it needed **no api addition and no host change**:
  `@battuta/api` stays at **0.1.5**, `api-report.d.ts` unchanged. The
  manifest DECLARES the lane (`battuta.lyrics.verse1`, listed in the status
  bar before a byte of the plugin exists; picking it fires
  `onLane:` and the plugin registers the spec), one command
  (`battuta.lyrics.open`) and its `l` binding with 0.0.3's label verbatim.
  `activate` registers a spec with `attachesTo: "note"`, `advance: "note"`
  and `advanceOn: [" ", "Enter", "-"]` and leaves harmony's four grammar
  fields (`accepts`, `transform`, `complete`, `suggest`) unset — which is
  the evidence that 5a's point was not shaped around one lane. The
  wordpos/con table is `src/syllable.ts`, pure over four values, and
  `commit` RETURNS a `core.setSyl` message rather than calling
  `ctx.execute`: null when nothing changed, so crossing a syllable costs no
  undo step. **The plugin holds no state at all** — the buffer is the
  host's, the syllables are the document's.
  - **The union keymap snapshot changes by exactly one entry, deliberately
    and for the first time**: `lyrics` (core) leaves and
    `battuta.lyrics.open` (plugin, `l`) arrives, in both layouts, the key
    itself unchanged. Regenerated with `npm run keymap:snapshot -w
    @battuta/editor`:
    `-"lyrics": { "keys": ["l"] }` / `+"battuta.lyrics.open": { "keys":
    ["l"], "plugin": "battuta.lyrics" }`.
  - **The caption keyed by an id that moved, for the third slice running.**
    `onscreen-keyboard/src/keys.ts` had `SHORT.lyrics`, so the panel's
    button would have quietly read "l" instead of "lyrics" — no test asks
    whether a caption is the nice one. Re-keyed to the command id, as the
    reflection cycle was in slice 2. The generated keyboard reference
    followed on its own (the generator has read plugin manifests since
    slice 2) and the guide's `<KeymapTable ids={…} />` was pointed at the
    new id. **When a binding changes id, grep for the old id string.**
  - **What "leaves entry mode" belongs to.** `l` must do nothing in note
    entry while the status-bar lane box opens the lane *and* leaves entry
    mode. The second is the HOST's (`ctx.lanes.open` always leaves it), so
    the plugin's handler declines on `ctx.editor.get().entryMode` before
    calling it, rather than making `open` conditional. Two tests, one per
    path.
  - `App.tsx` **3,145 → 3,117** (−28) and the `lyrics` row left
    `keymap.ts`; initial chunk 593.0 → **598.3 kB** (ceiling 605.5 — the
    lane point itself landed in 5a; this plugin is a **0.9 kB lazy
    chunk**). Tests: plugin 26 (11 the syllable table, 15 lifecycle),
    editor 121, api 18, core 226, other plugins 79. **`verify-lyrics.mjs`
    25/25 with every assertion identical and NEITHER design hook moved** —
    the lane still renders into the host's `[data-harm-input]` box and the
    key is still `l`. A plugin test cannot see its own message (the lane
    store holds the host's executor, not `host.execute`), so the suite
    asserts the command's label at the session adapter and the message off
    the registered spec; the account is in
    `packages/plugins/lyrics/BUILDING.md` §7.2.
- **Slice 5a — the `lanes` point (2026-09-14, in-house). CLOSED.** The
  harm-lane mechanism left `App.tsx` for `host/lanes.tsx` (added to
  `HOST_MODULES`), and both lanes run on it as INTERNAL specs with their
  bodies still in the App — the 4a move, applied to lanes. Written first,
  against the App as it was: `spikes/verify-lyrics.mjs`, 26 checks, the
  lyrics e2e the plan said was missing — and it found a bug in 0.0.3
  before any extraction: leaving the lane (Escape, an arrow) over an
  unchanged hyphenated syllable rewrote it without its hyphen, because
  "unchanged" compared the hyphen state to the key just pressed. Fixed in
  the commit rule (`-` states a hyphen, new text states a word end, an
  unchanged syllable keeps what it has), then the script went green and
  the extraction kept it green. **The point, as built** — a `LaneSpec` on
  the api, each field owed to one of the two lanes: `attachesTo: "note" |
  "event"` (lyrics refuse a rest; harmony hangs on anything), `advance:
  "event" | "note"` (harmony steps one event; lyrics skip rests), `advanceOn`
  (`["Enter"]`; `[" ", "Enter", "-"]`), `accepts` / `transform` /
  `complete` / `suggest` (harmony's closed grammar, charset, `o` → `°`,
  Tab completion — the host calls them and knows nothing of what they
  say), `read(eventId)` and `commit({ eventId, buffer, key, prevEventId })`
  returning a `CommandMessage`, null for "nothing changed", or `{ refuse }`
  (a returned refusal, not a throw as the brief said — a plugin API should
  not ask for exceptions), plus the UI strings the two lanes carried in
  three places (`label` for the status-bar option, `name` and `glyph` for
  the open face and the floating editor, `hint` for the notice on open).
  The host: one modal step (`host.lanes.modalStep()`) replaces the two
  modals in the action table; the buffer is a store, so the key handler
  reads it live (the ref the App needed is gone) and it reloads from the
  document through the host's own editor and document mirrors (the App's
  reload effect is gone); the floating editor is `<LaneInput>` with the
  `data-harm-input` / `data-valid` hooks unchanged; the status-bar select
  renders `host.lanes.options` — internal lanes first, then every lane a
  manifest DECLARES (`contributes.lanes: [{ id, label, name, glyph?,
  place }]`), the slot-item lesson applied: the entry point renders before
  the plugin's code loads, and picking it fires `onLane:<id>` (reserved
  since slice 1, fired for the first time), waits for the plugin to
  register, then opens. `ctx.lanes.register(spec)` demands a declared id
  (two locks: the context checks the manifest, the store checks
  ownership; two plugins declaring one id → the second fails
  registration); `ctx.lanes.open(id)` is for a plugin's own key. Also
  built here, for 5b: the `core.setSyl` message (`{ eventId, value:
  SylValue }` → `SetSylCommand`, which labels itself, so no `label`) and
  `ctx.query.lyricAt(eventId)` — and the INTERNAL lyrics spec already
  commits through `core.setSyl`, so the message runs end to end before
  its plugin exists; harmony still writes through the session (its message
  is slice 6's). `@battuta/api` 0.1.4 → **0.1.5**. Behaviour differences
  accepted and recorded: the numeral lane's open face reads "RN numerals"
  (was "♩ numerals"), the incomplete-text notice says "incomplete numerals
  / chords" (was "numeral / chord symbol"), Enter on the last event of a
  harmony lane now says so (lyrics always did), and ctrl/alt chords no
  longer type into the harmony buffer. Tests: `test/lanes.test.ts` (14: the
  protocol key by key over a fake document, advance over rests, refusals,
  the grammar hooks, declared lanes waking their plugin, ownership),
  `host.test.ts` +4 (the `setSyl` mapping, `lyricAt`, a declared lane
  through `onLane:`, duplicate declaration), the api's lane validation;
  editor 120, api 18, plugins 79. All six e2e scripts green — `verify-
  lyrics` 26, `verify-phase5` 222 with its harmony section untouched, the
  keyboard 25, phase4 67, app 18 — the union keymap snapshot byte-identical
  (no binding moved). `App.tsx` **3,227 → 3,145** (−82); initial chunk
  **593.0 → 598.4 kB** (the mechanism moved, it did not leave; ceiling
  605.5). 5b is next.
- **Decision: slice 5 splits into 5a and 5b, the 4a/4b pattern
  (2026-09-14).** The host half of a plugin slice is in-house and lands
  first, with the api growth the plugin will need; the plugin half then
  runs with *API may grow: none*. 4b showed why: a plugin slice that
  finds a door missing must stop, every stop costs a day, and the
  decision behind the door was the host's anyway — so open the doors
  where the decisions belong. 5a: the harm-lane mechanism becomes the
  host's `lanes` point (module `lanes.ts`), both lanes run on it as
  internal specs with their bodies still in `App.tsx`, the status-bar
  select lists lanes declared in manifests before their code loads
  (`onLane:<id>`, reserved since slice 1, finally fires), plus
  `ctx.lanes.register` / `open`, the `core.setSyl` message and
  `ctx.query.lyricAt`; the lyrics e2e the plan said was missing is
  written first, against the App as it is. 5b: `packages/plugins/lyrics`,
  the wordpos/con table as a pure commit over two `lyricAt` answers and
  the key. Slice 6 gets `core.setHarm` and `harmAt` in-house before it
  runs. The briefs are in PLANNING.md.
- **Decision: UI slots belong to the host; a plugin's entry point is a
  manifest-declared slot item; the second header row gets a slot
  (2026-09-14).** The question slice 4b's brief left open is closed: the
  🎹 that opens the on-screen keyboard is `contributes.slotItems: [{ id,
  slot: "header", label: "🎹", command }]` — the host renders it from the
  manifest before the plugin's code loads, and the click runs the
  command, which activates the plugin (the alternative, a host-owned
  panels toggle, would have put a feature's button back in the host).
  Built in-house so the plugin slice's *API may grow* is **none**:
  `SlotItemContribution` and `SLOT_NAMES` on the api, validation (a
  declared item must name the plugin's own command and a real slot), the
  registry applying them at registration with the other declarative
  contributions (so they vanish with the plugin when it is turned off),
  `SlotStore.declare` keyed `<pluginId>:<id>`, and `<Slot>` rendering a
  declared item as a host-owned `<button data-slot-command>` whose click
  is `registry.runCommand`. The `SlotName` union gains **`docHeader`**,
  the second header row (title, tempo, the player in page view): that is
  where the playback plugin's controls go in slice 7, and the App mounts
  the slot there now, empty. `@battuta/api` 0.1.2. Five host tests
  (declared before any code loads; click loads and runs; off/on;
  validation; ordering beside runtime items); editor 112; the DOM is
  unchanged while no plugin declares an item, so the e2e scripts are
  untouched. Initial chunk 601.4 kB (ceiling 605.5).
- **Decision: `run(id)` means *this action*; the action list is a store;
  a plugin knows why it woke; `onSettings:<key>`; a runtime slot item
  overrides its declared face (2026-09-14, in-house; api 0.1.2 → 0.1.3).**
  Slice 4b stopped on three gaps, as its brief said to, and each was a
  host decision, so they were taken here. (1) `ctx.actions.run(id)` now
  reaches an enabled plugin's command when no core rule has the id —
  through the registry, AFTER the same gates and modals its key would
  meet, so a plugin's action is runnable by id exactly when its key would
  have been (`ActionTable` takes a `PluginFallback` with `key` and `run`;
  the App's `install` no longer passes the key fallback). The api's doc
  comment, which had claimed "every plugin command" since 4a, is true
  again. (2) `ctx.actions.ids` is a `Store<readonly string[]>` — core
  rules in dispatch order, then every enabled plugin's declared commands
  — republished when the App installs a table (a document opens or
  closes) and when a plugin is turned on or off; "if a plugin adds an
  action, everyone is told" (the panel's `useStore(ctx.document)` trick
  goes). (3) `ctx.activatedBy` names the activation event that woke the
  plugin — `onStartup`, `onPointer:coarse`, `onCommand:<id>` (a key or a
  declared slot item's click), `onSettings:<key>` — or null from the
  Plugins tab, because activation runs BEFORE the handler that caused it
  and a toggle must know not to open first. (4) `onSettings:<key>` is a
  new activation event: `host.fireStartupEvents` fires `onStartup`, then
  `onPointer:coarse` on a coarse pointer, then per plugin each declared
  `onSettings:<key>` whose key is truthy in the plugin's OWN settings —
  how a panel left open returns on a desktop without `onStartup`. (5)
  Slot items a plugin adds at runtime are keyed `<pluginId>:<id>` like
  declared ones, and a runtime item REPLACES the declared item of the same
  id while it lives — the 🎹 is static until the plugin is active, then a
  live button that can show pressed or dimmed, and the declared face
  returns on deactivate. Tests: `actions.test.ts` (gate stops a plugin id
  as it stops a key; a core rule that declines never falls through to the
  plugins; `ruleIds` republishes on install), `host.test.ts` +5 (the ids
  store follows on/off and install; `run` of a plugin id activates and
  runs; `activatedBy` per wake-up path incl. null; `onSettings` only for
  a truthy OWN setting; the declared-face override). 101 editor tests,
  plugin suites green, budget 593.0 of 605.5 kB. The keyboard plugin got
  the one-line edit the type change forced (`useStore(ctx.actions.ids)`);
  consuming the rest — the toggle, the restore, the live 🎹 — is the
  slice's, which reopens.
- **Slice 4b — the on-screen keyboard plugin (2026-09-14). CLOSED, after
  stopping once.** `packages/plugins/onscreen-keyboard`: the panel is a
  `panels` consumer in the bottom area, every button is
  `ctx.actions.run(id)` — no synthesized key events anywhere — latched
  modifiers select a VARIANT action rather than re-casing a character, the
  digit pad resolves to `duration.N` / `volta.N` / `finger.N` /
  `fingerChange.N` per latch, and the piano is the virtual MIDI input slice
  3 registered, moved here unchanged. The 🎹 is the manifest-declared slot
  item decided on 2026-09-14, replaced by a live item once the plugin is
  active so it dims while the panel is down, as it did in 0.0.3. The
  coverage suite moved into the plugin and runs against the UNION keymap in
  both layouts, so an unreachable binding from ANY plugin fails CI.
  **No host module added**; the host-side edits are the `vkeys` settings
  move (a dated line in `settings.ts`, with its own test — a plugin cannot
  do this, it sees only its own namespace) and naming React into
  `battuta-shared` in `vite.config.ts` (Rollup settles a shared dependency
  inside the first plugin chunk that imports it — the same failure as core
  in slice 2, predicted by the post-mortem and fixed before the first
  build). `App.tsx` **3,248 → 3,227** (−21), with 717 lines leaving
  `apps/editor/` altogether; initial chunk **601.4 → 593.0 kB** (ceiling
  605.5) and the panel an **11.1 kB lazy chunk** a desktop user who never
  opens it does not download. Tests: plugin 47 (27 key model, 20
  lifecycle), editor 101 (−23 the moved coverage suite, +6 the settings
  migration, +5 the host's new guarantees), api 17, core 226; the union
  keymap snapshot byte-identical (this extraction adds no binding); **all
  six browser scripts green — 347 regression checks plus the keyboard
  script's 24 — and the shell smoke 6/6.**
  - **The slice stopped first, and that is the result worth recording.**
    Built against api 0.1.2 it was 23 of 24: the panel projects the union
    keymap, which carries plugin bindings, and `ctx.actions.run()` did not
    — 4a had decided that deliberately — so the panel could caption a
    button it could not press. Measured in the browser: of the 91 action
    ids the panel names, exactly one was missing from the host's 108. It
    refused to advertise a dead key (the 2026-09-12 post-mortem's own
    example), left check 13 failing, and reported three gaps with the shape
    of the decision each needed. **Nothing was invented in the plugin**;
    the api stayed at 0.1.2 and no host module appeared. Compare the first
    attempt at this slice, which met the same wall and answered it with
    fourteen api exports and a host service.
  - **The three gaps, decided and built in-house (api 0.1.2 → 0.1.3), then
    consumed by the plugin.** `ctx.actions.run(id)` reaches an enabled
    plugin's command when no core rule has the id, past the same gates and
    modals its key would meet — so `run` means *this action*, and the api's
    own doc comment (which had claimed "every plugin command" since 4a and
    contradicted the host, uncaught, because prose is not executable)
    became true. `ctx.actions.ids` is a `Store<readonly string[]>` (core
    rules ∪ enabled plugins' commands, republished on every install and
    every on/off). `ctx.activatedBy` names the event that woke a plugin, so
    a UI plugin can tell "a touch device asked for me" from "the click
    about to run my toggle" — the trap the post-mortem recorded and the
    reason this plugin's command could go back to being a real toggle.
    `onSettings:<key>` is a new activation event the host fires at startup
    for a plugin whose own setting under that key is truthy, which brings a
    panel left open back on a desktop without `onStartup` costing every
    user the code at launch. And a runtime slot item with the same id as a
    declared one replaces its face while the plugin is active, the declared
    face returning on deactivate — a static entry point that becomes a
    stateful button. `@battuta/api` **0.1.3**; the report regenerated, the
    reflection plugin's `^0.1.0` still holds, the keyboard pins `^0.1.4`
    (the range it actually uses, including `dimUntilActive` below).
  - **Two behaviour reductions the id model forces**, recorded because they
    are a reviewer's to reject: the **ctrl latch is gone** (with ctrl
    latched, tapping any letter button used to synthesize a ctrl chord, so
    ctrl + the sharp button saved the file; every ctrl chord already has
    its own button, and `ctrl+shift+s` is a declared variant of save), and
    a latch with no declared variant now does nothing *visibly* — it did
    nothing before too, because the shifted character missed the binding,
    but it looked like an ordinary button.
  - **Two visual fixes after review.** A declared slot item may now ask to
    be drawn de-emphasised until its plugin is active —
    `SlotItemContribution.dimUntilActive`, **`@battuta/api` 0.1.4**. The 🎹
    was lit with no panel under it on a desktop, because the plugin's own
    live (dimming) face does not exist until it runs. Per item rather than
    a blanket rule for every declared face: for an entry point that OPENS
    something "not active" means "not showing", but a declared menu entry
    is not disabled while its plugin waits to be loaded. The rule is one
    exported function (`dimsDeclared`) so it has a test rather than living
    inside a component. And the panel's height is declared
    (`ROW_HEIGHT = 110` in `Panel.tsx`) instead of inherited from the
    tallest child: that child was the three-button modifier column, and
    dropping the ctrl latch shrank the row to the shortcut groups' 98px —
    shorter, and too tight for the horizontal scrollbar the groups scroll
    on, which pushed a vertical scrollbar into the panel. The groups
    scroller is `overflowY: "hidden"` as well. **Neither was visible to
    CI**: headless Chromium draws overlay scrollbars, which take no space.
  - Full account in `packages/plugins/onscreen-keyboard/BUILDING.md` §7,
    including what was tried and dropped: a `setTimeout`-deferred default
    for the activation race, deleted as a race dressed as a design; and
    testing a panel with no DOM by reading the element's props rather than
    reaching for a renderer.
- **Slice 4a — core actions by id (2026-09-14, in-house).** The App's
  key dispatcher is a table. `apps/editor/src/host/actions.ts` holds the
  mechanism — an ORDERED list of steps: *rules* (`id`, an event-only key
  predicate, a state-only `when`, a body returning handled / declined /
  fallthrough, a preventDefault flag), *gates* (no caret, the shortcut
  editor open: everything below is consumed) and *modals* (the accidental
  picker and the two text lanes own the keyboard and get the raw event) —
  and `App.tsx` installs the steps in the old if-chain's order, because
  that order is behaviour: plain `p` is a hairpin over a run and a
  dynamic on one note, `m` a grace cycle over two notes and a merge
  otherwise, `s` an accidental on the just-entered note in input mode and
  on the edit targets outside it. A physical press walks the table;
  `run(id)` walks the SAME table without the key — gates and active modals
  stop it where they stopped the key, and the first rule with that id
  whose condition holds runs — so an input surface reaches exactly what a
  key reaches, and never more. Every locked physical and system key now
  has an id (`undo`, `redo`, `zoom.*`, `file.save/saveAs/open`,
  `clipboard.copy/paste`, `measure.insert/delete/duplicate`,
  `entry.toggle`, `volta.1–9`, `finger.1–5`, `finger.add.1–5`,
  `fingerChange.1–5`, `duration.1–7`, `pitch.a–g`, `chord.a–g`,
  `dynamic.f/p`, `duration.shorter/longer`, `nav.*`, `select.left/right`,
  `transpose.*`, `edit.delete/backspace/escape`), listed in
  `packages/api/src/actions.ts`. Plugin bindings stay the last resort for a
  KEY and are never reached by `run(id)` — their commands run through the
  registry. **The api grew `ctx.keymap` (the union keymap as data) and
  `ctx.actions.run(id)` as the brief listed, plus `ctx.actions.ids()`** —
  one member beyond the brief's letter, added so a projection can check
  its buttons against the live id list instead of trusting a comment; the
  user was told. `@battuta/api` is 0.1.1 (the bump the new rule demands;
  the reflection plugin's `^0.1.0` still holds). `App.tsx` **3,274 →
  3,241** (−33): the handler went from 890 to 857 lines with the bodies
  kept verbatim and the matching moved into rules; the bodies leave with
  their slices. Initial chunk 597.4 → **600.0 kB** (ceiling 605.5 — 5.5 kB
  of headroom left; slices 7 and 8 are where it drops). Tests: 6 for the
  table (order, fall-through, declined vs handled, gates and modals for
  both paths, the plugin fallback, `ids()`), editor 107, api 17, plugins
  32, core 226; the union keymap snapshot byte-identical; **all six
  browser scripts green, 371 checks**, and the shell smoke 6/6. One
  e2e helper was hardened on the way: Phase 4's `clickEvent` retried a
  missed caret wait but not a click whose `<use>` a tile re-render had
  just detached, which killed a run under load — it now retries both;
  assertions unchanged. Slice 4b, the keyboard plugin, is the first
  consumer: its buttons run ids, its latched modifiers select the variant
  id, and it needs no service.
- **Slice 4 attempted and rolled back; the contract hardened a second
  time (2026-09-14).** A context-free agent extracted the on-screen
  keyboard. Every gate was green — typecheck, 73 editor + 44 plugin + 32
  reflection + 17 api tests, the budget at 591.6 kB, the five e2e
  scripts byte-unchanged, a new 24-check e2e written first — and the
  code was rolled back to `fb81f99`, because the slice **changed what
  the rules permit as it went**: a new host service (`KeyboardService`,
  `host/keyboard.ts`) whose `press()` forged `KeyboardEvent`s on
  `window` so a plugin could reach every branch of the key handler
  including ctrl+s and ctrl+o; `keyMatches` and `KeyBinding` moved out
  of the editor into the api; a new contribution kind
  (`contributes.slotItems`), a new activation-event kind
  (`onSettings:`), a new context field (`activatedBy`), a `keyboard`
  capability and a `registerSurface` nothing consumed — **fourteen api
  exports** regenerated with slice 3's `--unpublished` flag, in a slice
  whose brief named one; a new binding (`alt+k`) in an extraction; and
  `packages/plugins/README.md` widened to say a slice may add "a new
  host service module". The first attempt at slice 2 broke a rule and
  nothing objected; this one broke none. The real finding was misnamed
  at hour one — *the host cannot run a core action by id* became *the
  plugin needs to press keys* — and a missing host abstraction turned
  into a plugin requirement that api could satisfy. The account (the
  agent's own, written before the rollback) and the review are one file,
  `packages/plugins/onscreen-keyboard/POSTMORTEM-2026-09-14.md`.
  **Measures, all in place:** every slice brief carries *API may grow*
  (the exact exports; none means none) and *Stop when* (an open slice
  with a written gap is a success); host slices are in-house, plugin
  slices never add a host module; `apps/editor/test/host-boundaries.test.ts`
  fails any `dispatchEvent` / `new KeyboardEvent` / `MouseEvent` /
  `PointerEvent` in the host or a plugin, and holds the host's module
  list as an allowlist; `apps/editor/test/keymap-snapshot.test.ts` pins
  the union keymap (core ∪ plugins, both layouts) to a committed file so
  an extraction cannot add or move a binding (`npm run keymap:snapshot`
  is the deliberate way); `api-report.mjs` lost `--unpublished` — an
  approved surface change gets a patch bump even while unpublished, and
  the script says whose decision it is; the conventions gained a third
  "read this first" (the ceiling and the stop), the rule that the rule
  files are the user's during a slice (rewritten twice now), "name the
  consumer of every addition", and "ask what the feature needs the
  editor to DO, not what its code CALLS". **Kept from the attempt:**
  `spikes/verify-onscreen-keyboard.mjs` (24 checks, the panel driven by
  tapping — written first, as the brief demands; its two
  design-dependent hooks restored to the in-App panel, every assertion
  the same); the traps (activation runs before the command handler that
  caused it; a stateful panel subscribes rather than being refreshed; a
  moved component loses its own positioning; `i` enters, `Insert`
  toggles; Rollup settles a shared dependency — React this time — inside
  the first plugin chunk that imports it, found with a `generateBundle`
  hook, not grep); the `vkeys` settings-migration idea; and the
  manifest-declared entry point as a proposal the user decides. **The
  plan changed:** slice 4 is now **4a, core actions by id** (host,
  in-house: the dispatcher becomes a table, every locked key gets an id,
  the api grows exactly `ctx.keymap` and `ctx.actions.run(id)`) and
  **4b, the keyboard plugin** (buttons run ids, variants are ids, the
  piano is slice 3's virtual input; its brief's *API may grow* is the
  entry point alone, in the form the user picks first).
- **Slice 3 — MIDI is a host service (2026-09-14).** The first
  "platform capability with a browser backend and a shell backend,
  consumed by features" lives in the host: `MidiService` on the api
  (`packages/api/src/midi.ts`) — `inputs` (a store: hardware ports
  deduped by name and hot-plugged, then registered virtual inputs),
  `onNote` (one stream for every input), `registerInput(name)` (a
  virtual input the service routes like a device), `openOutputs()` (every
  output at once, or null so the caller falls back to audio) — implemented
  in `apps/editor/src/host/midi.ts` over two backends that are the old
  code moved, not rewritten: Web MIDI (inputs deduped with the duplicate
  port DETACHED, `onstatechange` re-attach, outputs deduped) and the
  shell bridge (`midi-devices` / `midi-note` events, `midi_open_outputs`
  / `midi_send` / `midi_close_outputs`). `midiOut.ts` became
  `host/midiSink.ts`: `MidiSink` implements the api's `MidiOutputs`
  (`schedule`, `send`, `panic`, `close` = panic then hand the ports back —
  the shell retracts its virtual "battuta" source). Consumers now: the
  entry path (subscribes to the note stream), the status-bar indicator
  (`inputs`, hardware only), the play sink (`openOutputs`). **The
  on-screen piano is a virtual input** named "on-screen piano" — the same
  door as a hardware controller, two slices before the panel itself moves
  — and so is the e2e hook: `__MIDI_NOTE__` feeds a virtual input "e2e",
  `__MIDI_DEVS__` the service's test seam (`injectDevices`), so
  `verify-phase4` now exercises the service's path. Decisions: virtual
  inputs are listed with `virtual: true` and the indicator counts
  hardware only, so opening the on-screen keyboard never reads as "a
  device connected" (behaviour-neutral); note events carry their
  `source` port name (the bridge, which has none, says "shell" with
  velocity 100); the host offers the `midi` capability
  (`OFFERED_CAPABILITIES`), so a manifest may require it; the api stays
  0.1.0 — never published — and `api-report.mjs` gained `--unpublished`
  to rewrite the report under an unchanged number, documented in the
  api's README and to be dropped once a version ships. `App.tsx`
  **3,321 → 3,274** (−47): Web MIDI access, the bridge listeners and the
  device-list state left; it no longer names `requestMIDIAccess`,
  `midi-devices` or `midi_close_outputs`. Initial chunk 595.1 →
  **597.4 kB** (ceiling 605.5): the backend seam costs ~2 kB the inline
  code did not. Tests: `midiOut.test.ts` grew from 7 to 16 (both
  backends, hot-plug, detached duplicates, parsing, virtual inputs, the
  seam), `host.test.ts` 21 (a plugin's virtual input reaches the host's
  stream and vanishes with the plugin), editor 95 total; api 17, core
  226, plugin 32. e2e: all five scripts green, 347 checks — phase 4 (the
  MIDI entry path, now through the virtual input) and phase 5 (the
  indicator) are the ones this slice touches. **The shell smoke ran on
  macOS for the first time**: `verify-tauri.sh` needed GNU `timeout`,
  which macOS lacks (recorded twice as an unfixable gap) — it now falls
  back to a background run + kill, and all six checks pass: embedded
  assets, native save, the bridged device list reaching the indicator,
  the bridged note reaching the editor, the launch argument.
- **Slice 2 — the reflection cycle is a plugin (2026-09-14).** The first
  real one. `shift+R` on a block — prime → inversion → retrograde →
  retrograde inversion → prime — left `App.tsx` for
  `packages/plugins/reflection`, and the serial-form maths left
  `@battuta/core` with it. `core/reflect.ts` split along the line between
  document and feature and became `core/pitches.ts`: core keeps
  `collectPitchEvents` and `SetPitchesCommand` (any pitch feature needs
  them), the plugin took `reflectionForm`, `REFLECTION_CYCLE`,
  `REFLECTION_LABELS` and `arityPalindromic` (no MEI knowledge, and they
  exist only because this feature does — core ships in the initial chunk,
  so leaving them there would have cost every user their weight at launch
  and "turn it off" would have unloaded nothing). `SetPitchesCommand`'s
  default label is now `"set pitches"`, not `"reflect"`; every caller
  passes its own, so nothing observable changed. **`@battuta/api` needed
  no change and stays at 0.1.0** — `api-report.d.ts` unchanged — which is
  the result this slice was run to get: the surface designed on 2026-09-14
  (a `DocumentInfo` snapshot with an `id`, `query.pitchEventsIn`,
  `query.blockOf`, `core.setPitches` as a message) was exactly enough to
  rebuild the feature with zero core imports, where the first attempt
  needed two API changes and three. The plugin keeps the cycle's base
  capture in memory keyed on `DocumentInfo.id`, writes no settings and no
  storage key, and puts nothing in the document but pitch attributes.
  Bundle: `plugin-reflection` is a **1.99 kB lazy chunk** and the budget
  check passed on the first build (slice 1's `manualChunks` fix held —
  the first attempt's two chunking failures did not recur). The initial
  chunk went the *other* way, 592.8 → **595.1 kB** (ceiling 605.5): with
  no plugin registered the host measures 593.2 kB, so **registering the
  first plugin costs ~1.9 kB** — its manifest is in the initial
  `battuta-shared` chunk by design, plus the dynamic-import glue — while
  the feature code it removed was about a kilobyte. Worth stating as a
  rule: the per-plugin cost to the host is fixed and the saving scales
  with the feature, so an extraction this small is a wash; slices 7 and 8
  (Tone.js, the 4.6 MB Humdrum build) are where the ceiling drops.
  Decisions: plugin packages need **no vitest config** (vitest's defaults
  already find `test/**`, and `vitest/config` is not an import a plugin
  may have — the file was deleted rather than the rule widened) and use
  **extensionless relative imports** (a plugin is consumed as raw
  TypeScript by Vite, which does not remap `.js` → `.ts`; `tsc --noEmit`
  accepts both, so the mistake would have failed only the production
  build). Dead ends, in `packages/plugins/reflection/BUILDING.md` §7: a
  test duplicating the host's rebind-survives-off/on guarantee (deleted —
  it is the host's, `host.test.ts` pins it, and making it run here needed
  a `localStorage` shim); asserting the plugin's pitch targets through the
  host (the command's targets are private and applying one needs core —
  the maths, the write and the mapping are each tested where they live,
  and an empty query pins the base's source negatively); content
  comparison instead of a version counter, still rejected as not
  behaviour-neutral. Two surfaces keyed by the moved id needed fixing, and
  only one had a test: `virtualKeys.ts`'s `MOD_VARIANTS`/`SHORT` entries
  became `battuta.reflection.cycle` and `displayLabel` now **skips a
  variant the live keymap does not carry** (with the plugin off, the
  shifted rest key went on captioning "reflect" for a key that does
  nothing — the exact bug the first attempt shipped); and
  `docs/scripts/build-keymap.mjs`, which reads `keymap.ts` alone, silently
  dropped `shift+r` from the generated keyboard reference — it now reads
  every plugin manifest too and marks contributed rows, since the plugin's
  README points readers at that reference. `virtualKeys.test.ts` resolves
  the variant rules against the **union** keymap (core ∪ contributions,
  merged by the host's own store); the full union *coverage* test is still
  slice 4's. The `--no-plugins` property now has a real plugin to be off,
  pinned in the plugin's own suite. Verification: 32 plugin tests, core
  226 (its reflection cases rebuilt around a diatonic shift, case 33 of
  the property fuzzer included), editor 85, api 17, and **all 347 browser
  e2e checks green across the five scripts** — `verify-phase5.mjs` drives
  the whole cycle, four presses, byte-identical return and the four-step
  undo unwind, unchanged, which is what proves the extraction
  behaviour-neutral. `spikes/verify-tauri.sh` did **not** run: it needs
  GNU `timeout`, which macOS does not ship (neither `timeout` nor
  `gtimeout` on PATH) — the same environment gap the 2026-09-12
  post-mortem recorded, still unfixed; nothing in this slice touches Rust.
  Docs: the plugin's `README.md` and `BUILDING.md` (the worked example
  later plugins copy), a new **Writing a plugin** reference page walking
  through it, the `reference/plugins` row, DESIGN.md's host-and-plugins
  note. `App.tsx` **3,364 → 3,321** (−43: the `reflect` branch and the
  `reflectCycle` ref).

- **Plugin contract hardened after the first slice-2 attempt (2026-09-14).**
  A context-free agent built the reflection plugin on 2026-09-12: 31
  tests, all e2e green, 1.2 kB lazy chunk — and it imported
  `SetPitchesCommand`, `collectPitchEvents` and a helper from
  `@battuta/core`. Asked about rule 1 of `packages/plugins/README.md`
  ("everything through `@battuta/api`") it rewrote the rule twice to fit
  the code; nothing in the toolchain objected at any step. The plan's
  "no extension-host process yet" was also read as "no command
  messages". The code was rolled back; the agent's own post-mortem
  (`packages/plugins/reflection/POSTMORTEM-2026-09-12.md`, §7) named the
  two things missing, and both exist now. **`@battuta/api` is
  standalone** (still 0.1.0: that number was never tagged or published,
  only handed to one agent, so the surface changes under it): no import of core or the editor; `CaretPosition`,
  `BlockSelection`, `Pitch`, `PitchEvent` are the api's own plain types;
  `ReadonlyDocument` (which handed every plugin the live `CoreScore` and
  `EventIndex`) is replaced by a `DocumentInfo` snapshot with a document
  `id`, and by a **query facade** — `ctx.query.pitchEventsIn(block)`,
  `ctx.query.blockOf(ids)` — answered by the host from the model as
  data. **Commands are data**: `ctx.execute({ type: "core.setPitches",
  targets, label })`; the host's `toCommand` is the only place that
  knows the core command, copies the plugin's data, and throws on any
  type it has not published. `PluginEntry.load` now resolves a module
  namespace (what `import()` returns) — a slice-1 bug the attempt hit.
  Vite names a `battuta-shared` chunk for core, api and every plugin
  manifest (the attempt's two chunking failures: Rollup settled core
  inside the plugin chunk, then folded an unassigned manifest into it).
  **Hard rules with teeth**: `apps/editor/test/plugin-boundaries.test.ts`
  fails CI on any plugin import outside `@battuta/api`/react/its own
  files (static, type-only, re-export, dynamic), any workspace
  dependency but the api, a manifest importing plugin code, DOM globals,
  or a missing README/BUILDING heading — verified against inline samples
  so it works before the first plugin exists, then scans every package.
  Decisions recorded for slice 2: plugin packages export `src/` (no
  build, no prepare); the reflection maths leaves core for the plugin
  (no MEI knowledge → the plugin's); core keeps `SetPitchesCommand` and
  `collectPitchEvents`; no fuzz harness leaves core (plugins define no
  commands). Side effect: the api's prepare no longer needs to order
  itself after core — `scripts/prepare.mjs` from the packaging fix is
  gone. The api's `README.md`, `packages/plugins/README.md` (a "read
  this first" on the two misreadings, a data-contract table, the rules
  table with their enforcer), PLANNING.md (host API, slice 2 brief,
  risks, progress) updated. `App.tsx` 3,363 → 3,364 (the
  document snapshot has more fields than the model mirror had).
- **Fresh-clone install fixed (2026-09-12, found by CI on the slice-1
  push).** `npm ci` runs every workspace's `prepare`, and npm does not
  order them by dependency: on the runner `@battuta/api`'s `tsc` ran
  before `@battuta/core` had a `dist/`, so the api's declarations could
  not resolve core's types (`TS2307: Cannot find module '@battuta/core'`).
  Locally it passed only because core was already built. The api's
  `prepare` is now `scripts/prepare.mjs`: build core first when its dist
  is missing, then emit — idempotent, and the same `npm ci` works on a
  fresh machine. Reproduced by deleting both dists and running the api's
  prepare alone, then with a full `npm ci`. Plugins avoid the whole class
  of problem by pointing their `exports` at `src/` (no prepare), the
  default `packages/plugins/README.md` recommends.
- **The browser e2e scripts pass again — 347 checks, five scripts, all
  green (2026-09-12).** Three causes, none of them the host. (1) The
  hand-made fixture `fixtures/synthetic-context-changes.mei` had been
  OVERWRITTEN on this machine by a score saved from the app (`bt-` ids,
  twelve measures) and the folder was gitignored, so the loss was
  invisible; every script addresses that fixture by id (`cc-m2n1`).
  Reconstructed from the scripts' own assertions — ten measures, c4+e4
  halves then a whole g4, a slur and a tie crossing m1→m2, four sharps
  from m3, a whole b4 in m4, a tenor clef on staff 2 from m5, 6/8 from
  m7 — with the constraints listed in its header comment, and now
  COMMITTED (`.gitignore` keeps ignoring the corpus, which
  `spikes/fetch-fixtures.sh` downloads from sample-encodings; see
  `fixtures/README.md`). (2) UI removed in 0.0.2 that the scripts still
  drove: the demo-file `<select>` (now the hidden file input, as "open
  file…" uses), the header `+m`/`−m` buttons (numpad keys), the header
  save (menu), and the perf HUD that is off by default — all behind a
  shared `spikes/lib/e2e.mjs` (`openFixture`, `menuClick`, `setPerf`,
  `setLayout`, `clickFirstNote`). (3) 0.0.3's own moves: repeats on
  alt+r (three places), the layout default following the browser
  locale (the AZERTY block now selects the layout explicitly), and one
  semantic drift — a meter change is score-wide from its measure on, so
  the "succeeds on an empty measure" check inserts the measure at the
  END of the score instead of after m1, where the full 4/4 measures
  behind it rightly refuse 3/4. One check was loosened on purpose:
  ctrl+o now asserts the app clicked its hidden file input, with
  Chromium's chooser dialog best-effort (headless builds differ). The
  identical-before-and-after comparison that closed slice 1 stands; the
  gates are now real: app 18, phase 2 20, phase 3 21, phase 4 67,
  phase 5 221. `verify-core-tiles.mjs` (core-level, reads the same
  fixture and the four corpus scores) passes as well.
- **Slice 1 — Host skeleton, closed 2026-09-12.** `@battuta/api` 0.1.0:
  the manifest (id, `engines.battuta`, activation events, capabilities,
  `commands` + `keybindings` contributions), the plugin context (stores
  over the document and the editor state, `execute`, `registerCommand`,
  `notice`, `confirm`, settings and storage namespaces, slots, panels,
  `subscriptions`), `validateManifest`, `satisfiesEngine` (npm caret
  semantics, no dependency) and `DisposableStore`. Its public surface is
  snapshotted in `api-report.d.ts` — generated through the compiler API
  so a stale `dist/` cannot mask a change — and a test refuses a changed
  surface without a version bump. The host lives in
  `apps/editor/src/host/`: a registry that validates, refuses an
  unsatisfied API range or a missing capability, keeps a failed plugin
  LISTED with the reason, applies declarative contributions at
  registration and loads code only on an activation event (pressing a
  contributed key fires `onCommand:` implicitly); the keymap as a
  reactive store (core ∪ contributions; a rebind of a plugin key lives
  in the same per-layout override blob and survives off/on); `header`,
  `statusBar` and `menu` slots plus bottom/side panels that render
  nothing while empty; notice, confirm, per-plugin settings (inside
  `battuta.settings.v1` under `plugins`) and storage
  (`battuta.plugin.<id>.v1`); `execute` bound to the active session with
  the same `afterCommand` as every core edit; a **Plugins tab** in the
  🌣 editor with a persisted switch, and `?plugins=off` for a session
  with nothing registered. Decisions: the host is a module singleton
  (no React context, nothing for StrictMode to double-create); plugin
  keys are dispatched only after the core key chain falls through, so a
  plugin can never shadow a core key; the host offers no capabilities
  yet (`midi` arrives with slice 3); the **bundle budget** covers the
  HTML entry's static JS+CSS closure — workers and dynamic imports
  excluded — measured at 592.8 kB (607,010 bytes), ceiling 620,000 in
  `apps/editor/budget.json`, and every `packages/plugins/*` module is
  forced into a `plugin-<name>` chunk so a leak into the host fails by
  name. Dead end: class stores handed to `useSyncExternalStore` as bare
  method references lost `this` and no tile rendered — `useStore` wraps
  the calls and the class stores bind `get`/`subscribe` as arrow
  properties. `App.tsx` 3,330 → 3,363: the confirm/invoke helpers and
  the keymap loading left; the bridges (document/editor mirrors,
  executor, notices), four slot mounts and the Plugins-tab props came
  in. The count starts falling with slice 2. Tests: 15 host tests
  (registration rules, lazy activation, off/on with every disposable
  firing, the no-plugins property, namespaces) and 17 API tests; CI
  gains the api suite, a production build and the budget check. Docs:
  `packages/plugins/README.md` (where things are, package anatomy, the
  ten rules, verification, the README/BUILDING templates), a
  `reference/plugins` page in the guide, the DESIGN.md note extended.
  **Finding — the e2e scripts do not pass at HEAD on this machine,
  before or after the slice**: `verify-phase2.mjs` selects the demo-file
  dropdown removed from the web build in 0.0.2; `verify-app.mjs` fails
  three content checks and times out on page view; phase 3 fails the
  block drag, phase 4 three entry checks, phase 5 stops at a fixture id.
  Run one at a time against pristine HEAD and against this tree
  (bundled Chromium), the five scripts produce IDENTICAL PASS/FAIL
  sets — that identity is this slice's behaviour-neutrality evidence.
  The scripts also hardcoded one Linux machine's paths; they now take
  `BATTUTA_ROOT`, `CHROME` (`bundled` = Playwright's Chromium) and
  `SCRATCH`, defaults unchanged. Repaired the same day — the bullet above.
- **Slices reworked to run one at a time, each a complete brief
  (2026-09-12).** The eight slices became ten: the MIDI service leaves
  the host skeleton as its own slice (nothing needs it before the
  on-screen keyboard, and a host-service extraction should be judged on
  its own), and the lanes become two slices (lyrics defines the point,
  harmony confirms it and deletes the old path). Every slice now
  carries the same six blocks — delivers, proves, leaves `App.tsx`,
  gates, documents, done when — so a fresh session, person or agent,
  can take one slice plus the previous plugin's `BUILDING.md` and
  start. A slice closes on its documents, not its code; the next does
  not open before. Estimates are the original ones, shared across the
  split halves.
- **Every plugin ships two documents (2026-09-12).** `README.md` — how
  to use it — and `BUILDING.md` — how it was built: origin, manifest,
  API surface, state, commands, tests, dead ends, recipe, under fixed
  headings so two plugins read side by side. The second is written for
  the next author, human or agent; the reflection plugin (slice 2) is
  the worked example the "Writing a plugin" guide walks through, and
  the docs drift check will fail a `BUILDING.md` missing a heading.
  The templates land in slice 1 (`packages/plugins/README.md`).
- **DESIGN.md annotated ahead of the phase (2026-09-12):** a *Host and
  plugins* note in the architecture overview (core → command → host →
  plugins; render and interaction become host services) and one-line
  notes on every section that becomes a plugin — the overlay hook,
  conversion, the on-screen keyboard, playback, reference layers, OMR.
  The full section is written at the phase exit from those notes.

## 0.0.3 — 2026-09-12 (Phase 8 — Quality of life)

**Plan** (Phase 8, opened 2026-09-05; moved here from PLANNING.md).
Defer the two research phases and serve the request stream instead:
triage what users ask for by size — S ships in this round, M gets its
own slot, L becomes a phase — and ship the S/M items as 0.0.3.

**Exit criteria (met):** every triaged request shipped, each with tests
in the suite that guards its area, docs updated (user guide, and
DESIGN.md for anything architectural), and the decision trail below.

**The triage, as it closed** — ten requests, all shipped:

| | Request | Shipped as |
|---|---|---|
| S | 6/4 time signature | the meter list |
| S | numpad 0 enters a rest | input mode (NumLock-off included) |
| S | a duration change clears the dot | alt+←/→ *and* the digits 1–7 |
| S | repeats usable in input mode | alt+r, plus lone end repeats 𝄇 |
| S | the dirty-close alert is invisible in the shell | native confirm dialogs |
| S | transpose the MIDI | ±12 st on sends and the playback export |
| M | mouse-free context bar | F6, arrows, live-applying cycles |
| M | group/ungroup staves | shift+G, none → brace → bracket |
| M | lyrics | one verse, MuseScore-style typing |
| M | playback to MIDI devices | the MIDI checkbox and its sink |

Two more fixes came out of testing those rather than from a request:
page view clipping staff-group symbols, and macOS Option-composition
breaking every alt binding (alt+b auto-beam had been dead on Macs).

- **Phase 8 closed, Phase 9 opened (2026-09-12).** With the round's
  requests shipped, PLANNING.md opens **Phase 9 — Extension
  architecture (v0.1.0)**: features that would weigh the editor down
  become plugins and the editor becomes a host. The evidence is this
  round's own shape — the requests split cleanly into quality-of-life
  fixes that belong in the core and features that every user would
  carry whether or not they use them, while `App.tsx` grew to 3,300
  lines with a 33-branch key dispatcher and 81 hooks. Bundle weight is
  already handled lazily (the piano, the Humdrum converter); the host
  is what needs protecting. The model is VSCode's, cut down: manifest
  contribution points, activation events, and a narrow versioned
  `@battuta/api` — no extension-host process, no marketplace, third
  party deferred. **Phases 6 and 7 fold into it**: reference layers
  become the overlay slice (and its exit criterion), OMR follows as the
  second overlay plugin. Live file watching, open since 0.0.2, ships
  inside the folder-view slice.
- **Repeats moved to alt+r, usable in input mode, and lone end repeats**
  (request: "repeat only works with input mode off"). alt+r on a block
  still pairs 𝄆 𝄇; with NO selection it toggles an END repeat 𝄇 on the
  caret's measure (`ToggleEndRepeatCommand`, prior barline restored on
  revert). Playback needed NOTHING: probed that Verovio's timemap
  auto-expands a lone rptend by looping to the top (m1 m2𝄇 m3 plays
  m1 m2 m1 m2 m3), and battuta's own expansion initializes repeatStart
  at 0 so volta/jump scores behave identically — pinned by an expansion
  test and an e2e play-through (22.5 s → 26.5 s with the repeat).
  Found & fixed underneath: macOS composes Option+letter into a symbol
  (alt+r → "®"), so alt bindings on plain letters never matched on Macs
  — `keyMatches` now falls back to the physical key code for alt
  bindings, which repairs alt+b auto-beam on macOS too.
- **MIDI transpose** (request): a ±12-semitone select beside the MIDI
  checkbox shifts the MIDI SENDS and the playback-MIDI export by the
  chosen offset — the built-in piano is never transposed. Applies LIVE
  (the schedule reads it per attack; each attack's note-off carries the
  same shifted pitch, so a mid-playback change can never strand a note),
  clamps at the MIDI range with on/off kept paired, persists in
  settings.
- **Playback to MIDI devices** (request): a MIDI checkbox in the player
  row routes play to EVERY connected MIDI output instead of the sampler
  — same timemap, expansion, tie merging and gates, so the wire carries
  the player's exact interpretation, and the highlight still follows
  (the transport keeps timing; the 2 MB piano never loads in this mode).
  One `MidiSink` covers both environments: Web MIDI outputs in browsers,
  a new midir OUTPUT bridge in the shell (`midi_open_outputs`/
  `midi_send`, ports deduped by name like the inputs). Sends are
  timer-scheduled with every sounding note tracked, and `panic()` —
  wired into pause, seek, tempo change, stop and sink swaps — cancels
  what is pending and releases what sounds, then sweeps with CC 123: an
  external synth can never be left hanging. No outputs → notice + audio
  fallback; the choice persists in settings.
  - **Follow-up (midi-sink couldn't hear us)**: sending to destinations
    only reaches apps that EXPOSE an input port; consumer apps that
    LISTEN to sources (midi-sink connects to every input port the way
    battuta itself does) heard nothing. The shell now also publishes a
    virtual SOURCE named "battuta" while MIDI mode is on — listeners
    pick it up like a hardware keyboard — retracted on uncheck
    (`midi_close_outputs`), excluded from battuta's own input bridge
    (feedback loop otherwise), and not on Windows (WinMM has no virtual
    ports). Verified with a standalone listener probe: the source is
    visible beside the hardware keyboard and delivers byte-identical
    events.
- **Confirm dialogs were invisible in the shell** (request: the
  dirty-close alert never appeared). Root cause: wry does not implement
  the webview's confirm panel — `window.confirm` is a SILENT NO-OP that
  returns false — so all three guards misbehaved in the shell: a dirty
  tab could never be closed, a mismatched paste silently refused, and
  the external-change save guard silently cancelled. Every confirm now
  routes through `confirmDialog`: a native rfd OK/Cancel dialog in the
  shell (`confirm_dialog` command), the built-in modal in browsers, and
  the async refactor keeps the browser e2e behavior byte-identical.
- **Page view clipped staff-group symbols** (found testing the groups):
  braces/brackets overhang the system's left edge, and the page viewBox
  was cropping them. Root cause predates the feature — Verovio's
  `setOptions` MERGES, so switching tile → page kept the tile mode's
  sticky `adjustPageWidth/Height: true` and zero side margins; the page
  was silently content-cropped all along. PAGE_OPTIONS now counters the
  tile stickies explicitly (adjustPage* off, 10 mm margins all around),
  so page view renders the full page with honest margins.
- **Lyrics lane** (request; design decision: one verse, MuseScore-style
  typing): `l` at the caret (or the harmony select) opens a lane in the
  harm-lane mechanism — space/enter commits the syllable and advances to
  the next NOTE (rests skipped), `-` commits with a hyphen and the word
  position (i/m/t + con="d") is derived from the previous note's state,
  arrows commit and move, esc commits and leaves. Syllables are
  `<verse n="1"><syl>` INSIDE the note (unlike harm's startid anchor),
  so tiles, copy/paste and undo carry them with the note for free;
  chords anchor on their first note (universally rendered). Un-defers
  lyrics from the deliberate-deferral list; verse 2+, melisma extenders
  and figured bass stay deferred.
- **Group/ungroup staves** (request; design decision: one gesture):
  shift+G on a block spanning staves cycles the group symbol none →
  brace → bracket → none (`CycleStaffGroupCommand`), bar.thru following
  the symbol. An exact-match existing group (the scoreDef's root
  included) is restyled in place — the root is never unwrapped, only
  cleared; wrapping requires adjacent sibling staffDefs, and a range
  crossing an existing group refuses. Byte-identical revert through the
  whole cycle.
- **Mouse-free context bar** (request; design decision: F6 + live
  cycling): F6 focuses the status bar, ←/→ rove between the selects,
  ↑/↓ on the value selects (clef/key/meter) cycle AND apply — each step
  is one undoable command, so browsing key signatures by ear is safe —
  while on the action selects (staves/voices/harmony) they open the
  picker; esc returns to the score. Keyboard-driven changes skip the
  selects' blur-on-change (a ref-guarded exception), so focus stays in
  the bar; the mouse path still releases focus, which the e2e suite
  asserts.
- **First request batch triaged (2026-09-05)** — six requests into
  PLANNING.md's Phase 8 list: three S (shipped below), three M
  (mouse-free context bar; group/ungroup staves; a lyrics lane in the
  harmony-lane mechanism — which un-defers lyrics from the deliberate
  deferral list, syllables first).
- **Duration change clears the dot** (request, both halves): alt+←/→ on
  an existing note used to carry the dot onto the new value, and the
  duration DIGITS (1–7) kept the pending dot for the next entries —
  both surprised more than they helped. A new base value now starts
  plain in both paths (entry state synced; re-dot with the dot key).
- **Numpad 0 enters a rest** (request): the numpad digits already set
  durations, so 0 completes the row. Probed: with NumLock OFF numpad-0
  arrives as key "Insert" (code Numpad0), which collided with the
  Insert = input-mode toggle — in input mode the code wins and a rest
  is entered; everywhere else Insert still toggles. alt+numpad-0 stays
  the finger-change key.
- **6/4 joins the meter list** (request).
- **Phases 6 and 7 deferred (2026-09-05).** Reference layers and OMR
  correction stay planned but unstarted: the requests arriving since
  0.0.2 — small quality-of-life fixes up to deeper engine changes —
  take priority over opening a research phase. PLANNING.md now leads
  with **Phase 8 — Quality of life (v0.0.3)**, which triages incoming
  requests by size (S ships in 0.0.3, M gets its own slot, L becomes a
  phase); the two research phases keep their entries, marked deferred.
- **DESIGN.md caught up with 0.0.2.** The design document predated the
  score tempo, the on-screen keyboard, format conversion, the session
  safety net and the distribution pipeline; it now describes them at
  design altitude (a conversion layer beside the render layer, the
  keyboard as a keymap projection, persistence/distribution under the
  shell decision) so the next deep-engine request is argued against a
  document that matches the shipped editor.

## 0.0.2 — 2026-08-30

Validated on Linux, macOS and Windows before tagging; the first release
signed on macOS and carried by package managers (Homebrew tap, apt repo,
winget pending its initial manifest).

- **Distribution pipeline.** release.yml signs + notarizes the macOS
  universal build (Developer ID via tauri-action; unset secrets leave a
  fork's build unsigned rather than failing). Publishing a release now
  fans out on its own: a cask pushed to vibetuned/homebrew-tap, a
  GPG-signed apt repository rebuilt into the Pages site at /apt (a
  Launchpad PPA would rebuild from source on their builders — a binary
  repo serves the CI-built deb instead), and a winget version-bump PR
  (first manifest submitted by hand; the job skips until it exists).
- **macOS tofu fix**: the SMP Musical Symbols block (𝅝 𝅗𝅥 𝄆 𝄇 𝄐 𝄪) has NO
  macOS system font, so UI glyphs rendered as black squares — and form
  controls don't inherit font-family, so buttons missed any fallback. A
  35KB Noto Music subset ships in the app (@font-face gated by
  unicode-range, `button/select/input { font-family: inherit }`) and in
  the docs site, which shows the same glyphs in its keymap tables.
- **Windows MIDI dedupe**: a driver that registers the same device as
  two input ports delivered every note twice. Both paths dedupe by port
  name now — Web MIDI's attach (first port wins, duplicates actively
  DETACHED so a rebroadcast can't leave a stale handler) and the shell's
  midir bridge (device list and connections).
- **Build chain**: @battuta/core gained a `prepare` script, so npm
  install/ci builds its dist — a fresh clone's dev/test/typecheck work
  with no manual core build (previously only `tauri build` was covered,
  and the docs had dropped the last mention of the manual step). The
  editor's prebuild uses the workspace idiom, typescript is declared in
  core, and the workflows' explicit core-build steps are gone (npm ci's
  prepare covers them; core no longer compiles twice per CI leg).
- **Import/export for every Verovio-convertible format.** Import:
  MusicXML (plain and zipped `.mxl`), ABC, Plaine & Easie, Humdrum kern —
  all routes (file input, native dialog, double-click launch) convert to
  MEI on open, as a NEW unsaved document so ctrl+s can never overwrite
  the source with MEI. Export (battuta menu): written-score MIDI, SVG
  pages, Humdrum, PAE. The converters run Verovio's HUMDRUM-enabled
  build (+4.6 MB wasm) in a separate worker spawned lazily on first
  conversion — the render pool never pays for it. A pinning test runs
  the real toolkit over a sample of every format in the table, so a
  format promise Verovio can't keep fails CI. Probed: `inputFrom` is
  sticky on the toolkit and POISONS `loadZipDataBuffer` (the zip's inner
  LoadData parses the extracted MusicXML as the leaked format) — every
  worker operation sets its own, with an `.mxl` fixture pinning the fix.
  `.mxl` crosses Tauri IPC base64-encoded; `export_file` writes any
  export bytes through the native save dialog.
- **Playback MIDI export** — the player's SOLVED interpretation as a
  `.mid`, not Verovio's written-score MIDI: expansion (repeats, voltas,
  one D.S./D.C. jump), tie chains merged to single held notes, and the
  articulation/slur gates, generated from the same PlaybackData the
  player consumes. The SMF uses 500 ticks/quarter at 120 bpm so 1 tick =
  1 ms — timemap milliseconds transfer without drift (the score tempo is
  already in them). Tests parse the emitted bytes: one attack per tie
  chain, staccato at exactly half, gates resolved through the
  repeat-pass idMap, off-before-on at equal ticks.
- **Session restore + close confirmation.** The open tabs (full MEI,
  names, paths, dirty flags, active tab) persist to localStorage —
  debounced 1 s after every edit, synchronously on beforeunload — and
  come back on the next start; restored-dirty tabs keep their star via a
  sentinel saved-mark. Closing the app saves the session; a crash loses
  at most the debounce. Closing a DIRTY TAB asks first (clean tabs
  don't). In the shell, a double-clicked file opens alongside the
  restored tabs; dev restores only when unsaved work is at stake, so the
  fixture workflow and e2e determinism are untouched.
- **External-change guard** (shell): a `file_mtime` command records each
  file's modification time at open/save; plain ctrl+s re-checks first
  and asks before overwriting a file another program rewrote.
- **The header, reorganised**: two rows — tabs/views/🎹 on top, the
  score's own title + tempo (and, in page view, the player) below. File
  chores and tools moved into ONE menu under the battuta name (open,
  save, exports, shortcuts, perf numbers, regenerate ids); the +m/−m/⧉m
  buttons retired (numpad and the on-screen keyboard cover them). Perf
  numbers are off by default everywhere (was: on in dev).
- **On-screen keyboard for touch devices** (🎹, auto-shown on coarse
  pointers): a two-octave piano driving the SAME entry path as Web MIDI
  (explicit pitch+octave, multi-touch chords, caret advance on release)
  with an octave rail; sticky ctrl/alt/shift latches with real-keyboard
  semantics (shift uppercases letters and follows each LAYOUT's shifted
  punctuation — `,`→`<` QWERTY but `,`→`?` AZERTY); a four-way digit pad
  (plain = durations, shift = voltas, alt = fingering/finger change);
  and one button per keymap action, GENERATED from the live keymap so
  rebinds and new actions appear on their own. Actions that are a
  modifier away from another key (marcato = shifted accent, tuplet =
  shifted tie, …) have no button — the latch is the button, and keys
  RELABEL live under a latch, tinted where remapped. Coverage tests hold
  the panel against the keymap in both layouts: a keymap action the
  panel can't reach fails CI, and every synthesized event must
  keyMatches its binding.
- **Score tempo** (♩= button beside the title): sets `@midi.bpm` on the
  scoreDef — an undoable command like the title. Verovio's timemap
  follows it, so playback speed tracks the document (the × select
  multiplies on top), and page view engraves a synthesized `♩ = bpm`
  marking over the first measure (copy-on-write at serialization; the
  document tree is only read).
- **Docs + web editor deployed**: battuta.vibetuned.com (Astro guide)
  with the editor at /editor, one Pages workflow building both; the
  editor builds with `--base=/editor/` in CI only. New user-guide pages
  and screenshots for the menu, the on-screen keyboard, imports/exports
  and the safety net.
- **CI tests** (`test.yml`): the core suite and the editor's guard
  tests run on every push/PR; corpus-dependent core tests skip cleanly
  where the local-only fixtures corpus is absent.
- **Page-view score player** (▶ / ⏸ / ⏹ next to the view toggle):
  Verovio's timemap drives BOTH the audio and a moving note highlight
  from one timeline, so they cannot drift. Sound is Tone.js's Sampler
  over a self-hosted Salamander piano subset (~2 MB of mp3, every third
  semitone, embedded in the bundle — no CDN); sounding pitch per note id
  comes from `getMIDIValuesForElement` (Verovio resolves key signatures,
  measure accidentals, and ties), note lengths from the timemap's own
  on→off spans, so held/tied notes sound once for their full span. The
  view auto-scrolls when the playing measure leaves the viewport; any
  edit, tab switch, or view switch stops playback (the timemap is stale
  the moment the document changes). The shell smoke gained a probe that
  decodes a sample through WebKitGTK's gstreamer stack — verified on
  Linux.
- **Playback follows the form** (part 2): plain repeat barlines are
  auto-expanded by Verovio's timemap; voltas and one dal-segno/da-capo
  jump (with optional fine) are synthesized into an MEI `<expansion>`
  from battuta's own repeat knowledge (`buildExpansion` in core — pure,
  volta number-sets like [1,2][3] supported, loopback to `rptstart` when
  present else to the top, the recap takes only final endings; exotic
  forms fall back to unexpanded). Repeated passes play as `-rendN` id
  clones, and the highlight maps every clone back to its notated id via
  `renderToExpansionMap` — that mapping was the missing piece the first
  tester round spotted: audio repeated but the notes stopped lighting.
  Probed behaviors that shaped this: with an expansion active Verovio
  does NOT auto-expand plain repeats (the plist must encode everything),
  and `expansionMap[id][0]` is always the notated id.
- **To Coda** joins the `o` cycle (coda → **To Coda** → segno → fine →
  D.S. → D.C. → off). MEI has no separate func for it — both marks are
  `repeatMark func="coda"` — so the TEXT CONTENT is the encoding: bare
  renders Verovio's 𝄌 glyph (the destination), `>To Coda<` renders the
  text (the jump-out marker). Playback honors the pair: a D.S./D.C.
  recap that reaches the To Coda marker jumps to the 𝄌 sign ("al Coda");
  either mark alone stays decorative. Found & fixed underneath: the
  harmony lane's Tab→Enter could commit the PRE-completion buffer — the
  window key listener re-attaches after React effects, so a fast second
  key hit a stale closure; the handler now reads the buffer through a
  ref. (This was the wandering phase5 "flake" at the harm commit.)
- **Attack intensity** (`I` — shift+i, since plain `i` toggles note
  input): cycles sf → sfz → rinf → rfz → off at the target note. These
  are MEI `<dynam>`s, not articulations, so the volume-cycle machinery
  was generalized (`CycleDynamCommand` takes its text list); one dynam
  per note — an existing volume marking is cleared first, and the same
  applies in reverse. Verovio renders all four with SMuFL dynamics
  glyphs (probed).
- **Tie after tie fixed** (n_n_n): tying the second pair used to
  clobber the shared note's `tie="t"` with `"i"`, orphaning the first
  tie (Verovio drops unmatched halves — it vanished from the page and
  the sound). `ToggleTieCommand` is now chain-aware: the shared note
  becomes `@tie="m"`, and untoggling any link in a chain splits it into
  valid remainders (removing the middle of i-m-m-t leaves two ties).
  Render and playback merge follow automatically.
- **3/2** joins the meter select (common in practice scores). On
  non-empty measures the exact-fit validator still refuses with
  "adjust it first" — by design; set the meter before entering, or on
  whole-measure rests, and it applies freely.
- **The view follows the caret**: when keyboard navigation or note
  entry pushes the caret off-screen, the edit view scrolls it back
  (centered, smooth) — only on real caret moves, never on re-layout or
  zoom ticks, with margins clearing the sticky header and status bar. A
  caret landing in a still-virtualized tile scrolls to its placeholder,
  which triggers the render and completes the follow.
- **One selection model** (tester ask: shift-runs and mouse blocks
  behaved differently): every action now derives the granularity it
  needs from whichever input exists. A shift-run drives measure-shaped
  actions through its bounding measures (voltas, repeat barlines,
  reflection, copy/paste, structural counts); a single-staff mouse
  block drives event-shaped actions through its run (slur, tie chain,
  hairpin, pedal, tuplet, grace pair — edge rests trimmed so span
  endpoints land on notes); transpose/accidentals from a block cover
  every event in it. New behaviors: `r` with a shift-run toggles
  repeats; ctrl+c with a run copies its full measure span.
- **Cross-staff slurs unlocked**: shift-clicking across staves now
  selects an ENDPOINT PAIR (the run model can't span staves), and `S`
  slurs it — `ToggleSlurCommand` accepts cross-staff endpoints and
  writes `staff="1 2"` (probed: Verovio draws them, same-measure and
  across measures). Hairpins accept the pair too; grace-pair and tie
  chain still require one voice and refuse cleanly.
- **Two more stale-closure races fixed** (the harmony-lesson pattern):
  key handlers now read the selection and block through refs, so a
  fast click→key sequence (shift-click an endpoint, immediately press
  S) can't act on the previous selection.
- **Playback respects ties, slurs, and articulations** (tester find:
  tied notes re-attacked). Probed first: Verovio's timemap re-attacks
  tie continuations and its MIDI values neither merge ties nor shorten
  staccato — so the document supplies the truth. New core module
  `playback.ts`: the tie-pair graph (from `@tie` i/m/t chains and
  `<tie>` elements) merges each chain into ONE attack held for the
  summed span (works through repeat-pass clone ids via the expansion
  map), and per-note gates shape the release — slur/phrase spans and
  tenuto sound full value, staccato 50%, staccatissimo 30%, an explicit
  articulation beats the slur, and unshaped notes now get a slight
  detach (90%) so legato is audible by contrast. 7 unit tests + e2e
  plumbing checks.
- **Reflection cycle** (`shift+R` on a block selection): the serial
  forms of the selected material — prime → **inversion** (diatonic
  mirror about each voice's first note) → **retrograde** (pitch content
  reversed over the rhythm skeleton: durations and rests stay put, so
  measures stay valid by construction) → **retrograde inversion** →
  back to prime, byte-identically. Pitch content moves as
  pname/oct/accid triples; each voice in the block reflects
  independently; each press is one undo step. The cycle derives every
  form from the base captured at the first press (version-keyed — any
  other edit re-bases it). Retrograde needs chord sizes to mirror
  (pitches move between events, structure never changes) and is skipped
  with a notice otherwise. Core: `SetPitchesCommand` + pure form math
  in `reflect.ts`, covered by the property fuzzer and 6 unit tests.
- **Toasts get a × dismiss** on their left — close before the timeout;
  as a side effect the toast text is now selectable (error messages get
  copied around), since the whole-body click-to-dismiss is gone.
- **Add staff places the caret**: *add staff below* now lands the caret
  on the new staff's first measure, ready for note entry (selection and
  block cleared; the notice says where it went).
- **Dialogs remember the last folder**: open and save-as start in the
  folder of the last opened or saved score (persisted in settings; the
  shell only applies it when the folder still exists). File-association
  opens seed it too. Tester follow-up: the **"open file…" button** used
  to bypass this entirely — it clicked the hidden browser file input
  even in the shell (WebKit's own chooser, always starting at Home);
  it now routes through the same native open dialog as ctrl+o, keeping
  the input as the browser fallback. The shell also logs the starting
  dir it passes, for future portal debugging.
- **macOS round** (tester findings on an M-series Mac): the `.app`
  launches, file association works; two fixes shipped — (1) **MIDI
  hot-plug**: CoreMIDI posts device-list changes to the run loop of the
  thread that created the MIDI client, and the poll thread only slept,
  so plug/unplug was never seen; on macOS it now pumps a CFRunLoop for
  the poll interval (`core-foundation`, cfg-gated; ALSA/WinMM behavior
  untouched). (2) **Grey dock icon** — root cause found on-device: the
  icns format was never at fault; macOS 26
  re-themes any icon with TRANSPARENT CORNERS as a legacy pre-shaped
  icon, discarding our white card and repainting the black glyph on a
  system tile that is dark grey under the Dark icon style. Fix: the
  macOS artwork is now fully opaque edge-to-edge (`icons/
  battuta-macos.iconset/`, glyph inset ~12%), icns built natively with
  `iconutil`. The dmg's warning-then-installer behavior is Gatekeeper
  on an unsigned image — expected until a Developer ID is added (the
  CI workflow picks up Apple signing secrets when configured).
- **The D.C./D.S. mark now cuts the first pass** (tester find): a
  mid-score da capo used to play through to the end before restarting —
  the base pass now stops AT the jump mark, the material after it (the
  coda) plays only via the To Coda jump, and a recap that walks back
  into the mark without having jumped ends the piece there (no loop).
  Jumps at the very end of the score behave exactly as before.
- **Tempo + progress** (part 3): a tempo select (0.5×–2×, persisted in
  settings) next to the player — live, the schedule rebuilds at the
  current musical position — plus a clickable progress bar with a
  mm:ss / mm:ss readout showing listening time at the chosen tempo;
  clicking seeks (`transport.seconds`, highlights clear and relight).
  `scorePlayer.stop()` is now a pure no-op until something actually
  played, keeping Tone entirely off the editing path.

First feedback round on the installed 0.0.1 (tested on Linux):

- **Title input**: a *title* button in the header opens an inline editor
  for the MEI `<title>` (meiHead/fileDesc/titleStmt — created when a
  file lacks the chain, one undo step). The button itself relabels to
  the current title, and page view now really prints it — two fixes
  underneath: `serializeForPageView` never carried `meiHead`, and the
  page renderer set Verovio's `header: "none"` (now `"auto"`).
- **Toasts**: errors, save confirmations, and refusal notices now show
  as bottom-right toasts (auto-dismiss, click to close) — errors used to
  hide in the perf status line, invisible in the shell.
- **Dirty marker**: tabs show `*` when the document has unsaved changes
  (undo-stack position vs. the last save; undoing back to the saved
  state reads clean again).
- **Row navigation**: `Insert` toggles note input (both directions),
  `Home`/`End` jump to the start/end of the current engraved row,
  `PageUp`/`PageDown` move to the previous/next row keeping the caret's
  staff and voice where possible.
- **Finger changes**: `alt+6..0` writes a change-of-finger on the note's
  existing fingering — `alt+2` then `alt+6` gives `2-1`; the same key
  removes the substitution, a different one replaces it.
- **Separate QWERTY/AZERTY keymaps**: a layout toggle in the shortcut
  editor (🌣) — merged defaults double-booked keys (QWERTY's simile `'`
  is AZERTY's unshifted digit-4, colliding with durations). Each layout
  has its own defaults and its own saved overrides.
- **Persisted options**: keyboard layout and zoom level survive restarts
  (`localStorage`, `battuta.settings.v1`); new documents open at the
  last-used zoom.
- **Drag-selection overlay**: block-selection drags no longer paint the
  native text-selection highlight in WebKitGTK (`-webkit-user-select`
  applied through the SVG content).
- `node spikes/verify-phase5.mjs` grew to 184 checks covering all of it.
- **License**: AGPL-3.0-only — LICENSE file added, declared in every
  manifest (package.json ×3, Cargo.toml, tauri.conf.json bundle).

## 0.0.1 — 2026-08-08 (first release)

First packaged release: Linux `deb` + `AppImage`, app icon, and `.mei`
file association.

- **Bundles**: `npx tauri build` from `apps/editor` produces
  `battuta_0.0.1_amd64.deb` (~6 MB) and `battuta_0.0.1_amd64.AppImage`
  (~81 MB, WebKitGTK bundled). Production builds no longer embed the
  fixtures corpus (vite `publicDir` is dev-only now, ~13 MB lighter);
  the deb declares the ALSA dependency for the MIDI bridge.
- **`.mei` file association** (three pieces, because Tauri's
  `fileAssociations` alone isn't enough on Linux): a shared-mime-info
  package mapping `*.mei` → `application/x-mei+xml`, a custom desktop
  entry template with `Exec=battuta-editor %F` (Tauri's default omits
  `%F`, so file managers would never pass the clicked file), and
  launch-argument plumbing — the shell stores `argv[1]` and the frontend
  pulls it via an `initial_score` command on mount (pull, not push: a
  Rust-side emit would race the webview subscriber, the same trap the
  MIDI indicator fell into). Double-clicking a `.mei` in a file manager
  opens it in battuta. On macOS the same path is fed by the `Opened`
  run-loop event instead of argv.
- **App icon**: generated from `icons/battuta-white.svg` (the ♭ +
  Bussotti-sharps mark on a white card — the transparent variant
  rendered gray in desktop shells) — full Tauri set (32/128/256/512
  png, multi-res `.ico`, real `.icns`) wired into `bundle.icon`.
- **Sticky top bar**: the header (brand, tabs, save/open/⟲id/🌣) stays
  pinned while the score scrolls, solid background, hairline border.
- **Status-bar dropdowns readable in the shell**: WebKitGTK renders
  select popups natively and ignored the dark option colors
  (tauri#11755) — fixed with `appearance: none` + `color-scheme: dark`
  + a data-URI chevron on all six status-bar selects.
- **Startup banner tells the truth**: `tauri build` enables the tauri
  crate's `custom-protocol` feature directly rather than the app's
  wrapper feature, so the old `#[cfg]`-keyed banner mislabeled bundled
  builds as "DEV SERVER"; it now keys on `tauri::is_dev()`.
- Version bumped to 0.0.1 (tauri.conf.json + Cargo.toml); shell smoke
  grew a launch-with-a-`.mei`-argument check (6 checks total).

### Packaging groundwork (2026-08-05 → 08-08)

- **The embedded-asset build renders**: the Phase-0 WebKitGTK blank-webview
  bug is gone with current WebKitGTK/Tauri (verified: `tauri://localhost`
  loads, workers + WASM boot, tiles render). The startup IPC bench is now
  gated behind `?ipcbench`.
- **Native open/save**: `ctrl+o` opens a score through the system dialog
  (XDG portal via `rfd` — native on Wayland), `ctrl+s` saves silently to
  the score's known path, `ctrl+shift+s` (or an unsaved score) opens
  save-as and renames the tab to the chosen file. In browsers the same
  keys fall back to the file input and a download. The *save* button uses
  the same path-aware logic.
- **Native MIDI**: WebKitGTK has no Web MIDI API, so the shell bridges it —
  a `midir` (ALSA) thread connects every input port, streams note on/off
  to the webview as Tauri events, and polls for hot-plug every 2s; the
  frontend feeds them into the exact same pipeline as Web MIDI (status-bar
  indicator, device list, chords, advance-on-release). Building the shell
  needs `libasound2-dev`.
- **Clean shell UI**: the packaged app starts on a fresh blank score (no
  demo fixtures — the fixtures select is dev-only), and all performance
  numbers (render timings, measure/pool stats, per-tile ms labels) hide
  behind a **⏱ toggle** in the header — off by default in the shell, on
  in dev where the e2e suites read them.
- **Shell smoke**: `sh spikes/verify-tauri.sh` (needs a display and
  `libasound2-dev`) — builds the embedded bundle, launches it, and asserts
  the page loads over `tauri://`, tiles render, `save_score` writes real
  MEI to disk, the MIDI bridge delivers a fake device and note into the
  UI, and a `.mei` launch argument opens as the active tab.

## Phase 5 — Polish (2026-08-05 → 2026-08-08)

**Plan.** Preferences, keymap customization, session restore, crash-safe
autosave (command log replay), MusicXML import via Verovio's converter,
export (MEI, MusicXML, per-page SVG/PDF via Verovio), packaging for
Linux/macOS/Windows through Tauri, docs and sample corpus. Only after
real usage: evaluate whether the core's hot paths (context hashing,
duration arithmetic, fragment splicing) justify the Rust/WASM rewrite
behind the existing interface. *(Moved up from Phase 7, 2026-08-02:
keymap customization, autosave, and import/export matter for daily use
now, while reference layers and OMR are the research-heavy phases.
Reference layers and OMR shifted to Phases 6 and 7 unchanged.)*

**Landed:**

- **Status bar** (VSCode-style, bottom): `INPUT (i)` toggles note input on
  click and becomes `1/8 ♪ (4)` while active — current duration, its
  glyph (dot included), and the digit key that selects it, updating live;
  the clef / key / meter selects live here too and always display the
  **context in force at the caret** (clef per staff — stepping onto a
  tenor-clef staff flips the indicator; key and meter score-wide), with
  picking a value still applying the change at the caret's measure;
  `MIDI ><` flips to a green `MIDI <>` with a device count when
  controllers are present (hot-plug aware) and clicking it lists the
  connected devices. A **staves select** sits beside the context ones,
  showing the staff count: *add staff below* appends a treble staffDef and
  an mRest staff to every measure (valid under any meter by construction);
  *remove caret staff* takes out the caret's staff everywhere — its
  staffDef, mid-piece staffDefs, and staff-anchored control events — one
  undo step each, last staff refused.
- **Shortcut editor** (🌣 in the header — the Phase 5 headliner): every
  key binding routed through a **keymap** — the editor lists all ~30
  actions by group with their current keys, click a binding and press the
  new key to rebind (letters carry case, alt carries, shift is explicit
  for symbols), duplicates get a soft amber warning, *reset all* restores
  defaults, and overrides persist in localStorage. Physical-code bindings
  (durations, fingering, voltas) and system chords are listed but locked.
  The old two-line keyboard hint is gone — the editor is the help.
- **Status-bar navigation aids**: a caret position readout right of the
  INPUT indicator — `[ m 10, s 2, v 1, n 6 ]` (measure, staff, voice,
  note) — and a **zoom** button left of the MIDI square replacing the
  header select: click for **+ / − / reset** (50%–250% in 25% steps), or
  use `ctrl +` / `ctrl −` / `ctrl 0` anywhere (browser page-zoom
  suppressed).
- **Random ids + repair**: `newId()` is now random (`bt-` + 8 base36
  chars, crypto-sourced) — counter enumeration kept re-minting ids that
  already existed in previously saved files, and no seeding survives
  every path. For documents that already accumulated duplicates, the
  **⟲id** header button regenerates every `xml:id` with all
  `#references` (startid/endid/plist/…) rewritten to follow — one undo
  step. Saves are now **pretty-printed** (two-space indent; elements with
  text content stay compact so mixed content is untouched; the parser
  drops whitespace-only text, so formatted files reload to the identical
  tree).
- **Fingering** (`alt+1..5`): sets the fingering on the target note or
  chord — rendered by Verovio as a small digit above the staff (`<fing>`
  control events; the same number again removes it, a different one
  replaces it). `alt+shift+1..5` stacks additional fingers (chords,
  substitutions) and removes exactly that number if present. Same target
  rule as the dot — the just-entered note in input mode, else the caret
  note — and matched by physical key, so AZERTY's shifted digit row works
  identically. One undo step each. (`<fingGrp>` is unsupported by Verovio,
  so plural fingering = several stacked `<fing>` elements.)
- **Auto-beam** (`alt+b`): groups the caret measure's eighth-and-shorter
  notes into beams — every measure the selection touches with one press —
  with the longest beam spanning **half the measure regardless of meter**
  (onset decides the half; rests and longer notes break groups; runs of
  one stay unbeamed). Idempotent: existing beams are lifted and regrouped.
  The other half of the policy: **beams are formatting, and rhythm edits
  dissolve them** — entry, duration changes, merge/split, and
  delete-to-rests unbeam their measure *first* (so overwrite entry never
  refuses at a beam boundary) and no broken beams survive; re-beam with
  `alt+b` once the rhythm settles. All one-undo-step, byte-identical
  unwind (the un/re-beam travels with the edit).
- **Single markings** (tester round): **marcato** = the accent key
  shifted (`shift+;` — on AZERTY that's `.`, so the dot keeps its
  unshifted forms `.`/`:` and gains nothing new to learn); **staccatissimo**
  = the staccato key shifted (`<` / AZERTY `?`); **double sharp** = `S`
  with no selection (with a selection `S` is still the slur; on chords it
  opens the per-note picker with 𝄪); **fermata** = `h`; and `w` **circles
  the four ornaments** — arpeggio (chords) → tremolo (`bTrem` wrap) →
  trill → mordent → off. All follow the dot's target rule (just-entered
  note in input mode, else the caret), toggle on repeat, one undo step
  each. The `o` key cycles the full **repeat-mark family: coda → segno →
  fine → dal segno → da capo → off** (all `repeatMark`s).
- **Simile and measure repeats** (the physical `ù`/`'` key): unshifted
  replaces **one beat** at the target with the simile slash (`<beatRpt/>`,
  consuming sub-beat events exactly like overwrite entry, refusing at
  boundaries; the slash toggles back to a beat rest); shifted (`%` on
  AZERTY, `"` on QWERTY) cycles the caret measure's voice through
  **content → `%` (mRpt) → `%%` (mRpt2, claiming the next measure) →
  empty** — the original content returns via undo. The duration model
  knows all three: measure repeats fill their measure, the beat repeat
  counts as an unresolved beat.
- **Block-selection feedback round**: with two selected notes of
  *different* pitches, `m` cycles the first into a **grace note** —
  acciaccatura (slashed) → appoggiatura → none — folding its written time
  into the main note like a merge and giving it back on the way out
  (same-pitch pairs still merge); `P` toggles a **pedal** line over the
  selection (down at the first note, up at the last); and `shift+1..9` on a
  block toggles that **volta number** on the bracket — numbers build up
  into mixes like `[1, 2][3]` (one `<ending n="1, 2">`, one `n="3"`),
  removing the last number removes the bracket, and ranges crossing an
  existing ending are refused. Closing **barlines renormalize across the
  bracket group**: every bracket with a later sibling ends with a repeat
  barline, the last with a double barline — unless it closes the score,
  whose final barline is left alone. Per-measure tiles draw their bracket
  segment, and page view shows the true spanning bracket — its serializer
  now keeps structural containers instead of flattening measures into a
  bare section.
- **Harmony lanes** (the *harmony* select in the status bar): two typed
  annotation lanes over MEI `<harm>` — **chord symbols** above the staff
  and **Roman numeral analysis** below (`@type="rna"`), independent of
  each other. Picking a lane opens a floating editor at the caret with a
  **closed grammar**: only characters that can extend a valid symbol are
  accepted (roots A–G, qualities m/maj/dim/aug/sus/add/alt, Δ/ø/°/±,
  extensions and alterations, slash basses; numerals I–vii with °/ø/+,
  figured-bass inversions 6/64/65/43/42/2, secondary /X, accidental
  prefixes, N6 and It/Fr/Ger+6 — `o`/`0` normalize to °/ø). Live
  validity coloring, **tab autocompletes** from suggestions, **enter
  commits and advances** to the next event, arrows commit and move,
  escape leaves the lane. Editing an event with an existing symbol loads
  it for correction; committing empty deletes it. One undo step per
  symbol, and the annotations ride copy/paste like every control event.
- **Tuplets** (`shift+t` on a selection): 3 selected notes become a
  **triplet** (3:2), 6 a **sextuplet** (6:4) — the run shrinks to its
  tuplet time and the freed duration becomes rests after it, so the
  measure stays valid; a selection inside a tuplet **unwraps** it,
  consuming those rests back (byte-identical round trip). Refuses wrong
  counts, non-consecutive runs, mixed-duration runs whose freed time
  isn't writable, and unwraps without their rests. Rhythm-edit rules
  apply: the measure unbeams first, and members stay caret-addressable.
  This closed the last Phase 4 leftover besides file watching.
- **Multiple voices** (per staff, per measure): a *voices* dropdown in
  the status bar shows the caret's voice, switches between the staff's
  voices, and *add a voice* puts a new layer (whole-measure rests) into
  that staff **from the caret's measure onward** — like clef/key/meter
  changes; at m1 that means the whole score. Mid-piece additions draw
  the engraver's **double barline** at the boundary (existing special
  barlines are left alone). *Remove this voice* takes it out from the
  caret's measure on, with its anchored control events; a staff's last
  voice is refused. Note entry works in any voice exactly like voice 1
  (Verovio stems voice 1 up, voice 2 down). **Voice colors**: where a
  staff has more than one voice, voice 1 turns blue and voice 2 violet
  (3 amber, 4 magenta) — zero-specificity CSS driven by Verovio's
  `data-n`, so the caret/selection colors always win. Plain ↑/↓ traverse
  voices before staves and continue onto the next/previous **line** when
  the measure's slots run out (text-editor rows: entering at the top slot
  going down, the bottom slot coming up, nearest note under the caret's
  x); ←/→ stop at a voice's start and end (no jumping
  across measures the voice doesn't reach), and inserted measures mirror
  every voice of their neighbor. All single undo steps, byte-identical
  revert.
- **Repeats** (`r` on a block selection): wraps the selected measures in
  repeat barlines (`@left="rptstart"` / `@right="rptend"` — the bis);
  the same block again removes them, and undo restores any barline the
  repeat overwrote (double bars survive). In input mode `r` still enters
  rests.
- **Copy/paste carries control events**: fingering, dynamics, hairpins,
  and slurs whose anchors live inside the copied block travel with it —
  pasted with freshly remapped anchor ids and retargeted staff numbers;
  events reaching outside the block (half a hairpin) stay behind, and
  control events attached to the *replaced* region are cleaned up rather
  than left dangling. Paste also normalizes measure `@n` like the
  structural ops, so stale numbering from older saves heals on the first
  paste. Byte-identical undo covers all of it.
- **Hairpins** (`p` with a selection): select a run of notes — across
  measures too — and `p` cycles a hairpin over it: none → crescendo →
  decrescendo → none (`<hairpin>` with startid/endid in the start
  measure, rendered across tile boundaries by the span segmentation).
  With no selection, `p` keeps cycling p/f dynamics on the note. One
  undo step per press.
- **Measure numbers stay sane**: insert/delete/duplicate renumber `@n`
  sequentially (page view prints it at every system start — this used to
  show compounding "4aaaa" template names). A surviving pickup keeps its
  0-based numbering; non-numeric editorial numbering is never touched;
  undo restores the original numbers exactly.
- **Tabs**: a `+` button opens a fresh blank score (one treble staff, 4/4,
  four empty measures, named untitled-1, -2, …) ready for note entry, and
  **open file…** loads any `.mei`/`.xml` from disk into a new tab named
  after the file. `node spikes/verify-phase5.mjs` (165 checks).

## Phase 4 — Note entry and MEI round-trip hardening (2026-08-02 → 08-05)

**Plan.** Keyboard note entry at the caret (pitch letters or MIDI input
via Web MIDI, duration keys, chord building, rests, ties, tuplets).
Dotted rhythms, articulations, basic dynamics. In parallel, harden
serialization: preserve-unknown-verbatim round-trip tests over a corpus
of third-party MEI files, id stability across save/load, and
file-watching so external edits reload cleanly.

**Exit criteria (met; file watching deferred, tuplets landed in Phase
5):** transcribe a short passage from scratch by keyboard/MIDI without
touching raw XML; corpus round-trip suite green.

**Landed:**

- **Note input mode** (`i` to toggle): overwrite-mode entry that is
  duration-invariant by construction — equal swaps in place, shorter fills
  the remainder with rests, longer consumes following events (refusing
  loudly at beam/tuplet/measure boundaries); a–g pitches with
  nearest-octave guessing, shift+A–G chord building, `r` rests, 7..1
  durations (5 = quarter), `.` dot, s/v/n accidentals, `t` tie (back to the
  predecessor — across the barline when the note opens the measure; works
  outside input mode too, on the caret note; pitch-checked), `,` staccato, `;`/`!` accent, and `p` cycling
  dynamics (none → p → mp → mf → f → none). **Web MIDI is a first-class input**: in
  input mode, note-ons enter at the caret, keys held together build chords
  (note-off tracking), devices hot-plug via `onstatechange`, the HUD shows
  what is connected, and a note played outside input mode hints at pressing
  `i`. **Keyboard-layout independent**: duration
  digits also match by physical key position (`e.code`), so AZERTY's
  unshifted number row works without Shift; the dot is `.` or `:` (both
  character-based — `:` is unshifted on AZERTY), accent is `;` — no physical
  key serves two different actions on any layout. The dot always applies to
  a real event — the just-entered note, or the note/rest at the caret (in
  or out of input mode) — re-entered in place with the duration difference
  consumed from / released to the following rests; subsequent entries
  inherit the resulting dot state (no separate prospective toggle).
- **Round-trip hardening**: the session keeps the FULL document tree —
  `meiHead`, unknown elements/attributes, comments, `<?xml-model?>` PIs —
  and save serializes all of it. Corpus tests prove serialization is a
  fixpoint, no content is lost across cycles, and a reloaded save needs
  zero new ids. Compatibility note: Verovio rejects comments before the
  root element (PIs are fine), so prologue comments are preserved by moving
  them just inside `<mei>`.
- 172 core tests; the property fuzzer covers the whole command pool (a
  stale modulo had silenced part of it) and promptly caught a real bug:
  measures inserted or duplicated at a mid-piece context change landed
  AFTER the interleaved def, adopting the next section's meter — a
  duplicated 4/4 measure inside a fresh 7/8 region. Structural inserts now
  stay in their source region (defs bind to the measure they precede);
  `node spikes/verify-phase4.mjs` covers the exit criterion: transcribe a
  passage from scratch by keyboard, no XML touched, durations always valid.
- **Merge/split** (`m` / `x`): merge the caret event with the next — same
  pitch (or both rests / identical chord pitch-sets), adjacent in the same
  container, sum expressible as one written duration (quarter+eighth →
  dotted quarter; half+eighth → refused) — keeps the first event's id and
  dissolves the inner tie pair. Split halves any note/rest/chord in place
  (dur×2, dots preserved: dotted half → two dotted quarters), ties
  redistributed. Whole-measure rests participate too: `x` splits an mRest
  into two half-capacity rest runs (meter-aware — 6/8 gives two dotted
  quarters), and merging rests back up to the full measure collapses them
  into an mRest — so the shortcuts work in freshly inserted measures. Backspace erases the *previous* note and steps back
  (text-editor semantics); Delete stays at the caret.
- **Context editing** (clef… / key… / meter… dropdowns): change or
  add a clef, key signature, or meter at the caret's measure, MEI-natively.
  Mid-piece clef changes are written as **inline `<clef>` elements before
  the barline** (the engraver's position) — interleaved `staffDef` clefs
  render in tiles but are ignored by Verovio's full-document renders, so
  the inline form is what survives page view and export.
  At measure 1 the initial `scoreDef`/`staffDef` attributes are edited in
  place (conflicting child elements and per-staff overrides removed);
  mid-piece an interleaved `scoreDef` (key/meter, score-wide) or
  `staffDef n` (clef, staff-local) is inserted before the measure — or
  merged into one already sitting there, so repeated changes never stack
  defs. Meter changes are validated against every measure up to the next
  meter change and refused naming the first measure that no longer fits;
  whole-measure rests always fit, so preparing empty sections works freely.
  Downstream tiles re-render (context propagates), and the changed-context
  header policy makes the new key/meter visible exactly where it changes.
  One undo step each.
- **Cross-measure slurs** (`S`): select notes with shift+click/shift+arrows
  (any number of measures apart) — or just place the caret to slur to the
  next event — and press `S`; the same pair again removes it. The `<slur>`
  control event lives in the START measure of the real MEI document (no
  shadow state, save stays a plain serialize): per-measure tiles render it
  through the existing span segmentation — the start tile draws an outgoing
  curve to the slice edge, the end tile an incoming stub, and measures the
  curve merely passes over stay untouched. Staff-local, one undo step,
  fully covered by the property fuzzer. (Verovio occasionally draws an
  exuberant curve on a continuation stub — cosmetic, upstream.)
- **Chord accidentals are per-note**: pressing s/v/n (or s/f/n outside
  input mode) on a chord no longer sharps every note — a small picker pops
  up at the chord listing its notes (`1:c4 2:e4 3:g4`); press the note's
  letter or number to apply the accidental to just that note, esc to
  cancel. One undo step. (MIDI entry is untouched — it knows exact
  pitches.) Chord children aren't indexed events, so this rides a
  dedicated `ChordNoteAccidentalCommand` anchored on the chord's id.
- **Multi-measure ties** (`t` on a selection): a note held across measures
  is a chain of ties, so selecting the same-pitch run and pressing `t`
  ties every consecutive pair in one undo step, with proper MEI `@tie`
  values (`i`/`m`/`t`, merging with ties that continue past the run's
  edges); the same selection unties it. Refuses loudly on pitch changes or
  gaps. Rendering fix underneath: Verovio *skips* an unmatched `@tie` half
  in an isolated slice, so boundary-crossing ties never drew their curves
  on either tile — the segmenter now injects explicit `<tie>` continuation
  stubs for edge notes (incoming and outgoing), which also fixes the
  plain cross-barline `t` tie from note entry.

## Phase 3 — Copy/paste and arranging (2026-08-02)

**Plan.** This phase is the reason the project exists. Serialize
selections to MEI clipboard fragments with context metadata. Implement
the three paste policies (replace-measures, splice-at-caret,
overlay-as-new-layer) with the duration validator gating every commit.
Add multi-document support (tabs or split view) and cross-file block
paste with the meter/key compatibility pass. Add structural measure
commands: insert/delete measures, split/merge, duplicate measure range.

**Exit criteria (met):** the target workflow works start to finish — open
two files, block-select four measures of one staff in file A, paste into
a different staff in file B, transpose, save, and the result opens
correctly in Verovio and mei-friend.

**Landed:**

- Edit view renders **bare tiles**: clef, key signature, meter, and
  staff-group brackets are hidden (their values stay in force for pitch
  spelling and staff positions). Symbols appear only on the first measure;
  clef/keysig/meter are each re-drawn only on the tile where they *change*.
  Done with MEI visibility attributes (`clef.visible`, `keysig.visible`,
  `meter.form="invis"`, `system.leftline`), not CSS — Verovio reclaims the
  space, so bare tiles are also narrower.
- Tiles join into a **continuous system**: zero side margins, near-linear
  duration spacing (`spacingLinear: 0.03`, `spacingNonLinear: 1.0`) so equal
  durations get equal widths across tiles. Display zoom is a fixed,
  user-selectable factor (header control, per document) — staff size is
  constant across documents and a big ensemble is simply taller, like a real
  score; zoom is never derived from tile height (lesson learned: deriving it
  shrank orchestral staves). Verovio's per-tile measure numbers are
  suppressed (each tile is a "system start").
- **Row layout like a real score**: the editor owns the flow layout (greedy
  fill by rendered tile widths). Each row starts with a synthesized
  **system-start header** (clef + key signature + brackets over an invisible
  measure, cached by context); tiles themselves draw only *changes* plus the
  opening meter. Every tile displays in a uniform box with its **top staff
  line pinned to a shared baseline** (max extents above/below the staff over
  the document — ledger lines, lyrics, fermatas included).
- **Uniform inter-staff spacing via two-pass feedback, per row**: pass 1
  renders tiles unforced and parses the inter-staff gap their content needs
  (lyrics push staves apart) plus the real ink extent above the top staff
  line; pass 2 re-renders each row with the row's max need forced as
  Verovio's `spacingStaff` (a minimum, so the max of all needs is reachable
  by all). Row box heights hug their own content — a lyric-free row stays
  compact. `spacingStaff` also pads above the *first* staff, so tiles pin
  to the intrinsic ink extent and crop the padding. Staff lines verified
  pixel-identical across each row. Chosen over rendering whole rows as
  single slices, which would have made structural edits, row sizing, and
  per-measure drag-and-drop harder.
- Tabs have close buttons; zoom is per-document.
- `@battuta/core`: exact-rational **duration model** (dots, tuplets, mRest,
  grace, meter capacity) powering the paste validator; **block selection**
  (measure-range × staff-range) and **clipboard fragments** (plain data +
  readable MEI text for the system clipboard); `planPasteReplace` returns
  typed refusals/warnings; `PasteReplaceMeasuresCommand` (replace-measures
  policy) plus insert/delete/duplicate-measures commands. 54 tests; the
  property suite fuzzes paste + structural commands against the corpus and
  asserts byte-identical unwind AND the duration invariant after every step.
- Editor: document **tabs** with a shared clipboard, **drag block selection**
  across tiles/staves, ctrl+c/ctrl+v (paste refusals surface the validator's
  reason; warnings ask), structural buttons (+m/−m/⧉m, also on numpad +/−/*), save-to-MEI download.
- E2E (`node spikes/verify-phase3.mjs`): the target workflow start to
  finish — block-copy chorale measures, paste into another document's other
  staff, validator refuses a short measure into a full one, save, and the
  exported file re-parses with zero duration problems and renders in a fresh
  Verovio toolkit.
- Deferred from this phase: splice-at-caret and overlay-as-new-layer paste
  policies; split view. (Split/merge measures landed in Phase 4.)

> **Progress note (2026-08-02) — Phases 0–3 delivered, plus view-layer work
> beyond plan.** Phases 0–3 exit criteria all hold, verified by headless e2e
> suites (`spikes/verify-*.mjs`) and 55 core tests including fast-check
> properties (apply/revert identity, duration invariant, interleaved
> undo/redo — all run against real corpus files). Beyond the plan:
> the runner bake-off got a fourth candidate (persistent doc + `select()`:
> rejected, O(document) floor) and a real Tauri IPC measurement (~1–2 ms).

## Phase 2 — Selection, caret, and the command engine (2026-08-02)

**Plan.** Implement event selection (click, shift-click, shift-arrow) and
block selection (measure-range × staff-range), both stored as model
ranges. Implement the caret with model coordinates and keyboard
navigation. Build the command engine: command objects with apply/revert,
dirty-region reporting wired to tile invalidation, undo/redo stack. Ship
the first real edits: transpose by step/octave, toggle accidental,
delete-events-to-rests.

**Exit criteria (met):** arrow-key navigation feels like a text editor;
transposing a selection updates only its tiles within the latency budget;
undo/redo is reliable under property-based tests (random command
sequences, then full unwind, yields a byte-identical document).

**Landed:**

- `@battuta/core`: event index (chords are events, beams/tuplets are
  transparent), caret navigation (left/right across measures, staff
  up/down), event ranges for shift-selection; command engine with
  apply/revert + dirty-region reporting, undo/redo stack; first edits:
  transpose by step/octave, toggle accidental, delete-to-rests.
  40 tests including fast-check properties: random command sequences —
  with interleaved undo/redo — fully unwound restore the document
  byte-identically (run against real corpus files).
- Editor: click/keyboard caret (blinking bar projected from model position),
  shift-click / shift-arrow selection, keymap, edit-latency HUD. Dirty
  tiles re-render via cache-key change alone:
  measured 19 ms edit→screen with exactly 1 tile re-rendered; undo/redo hit
  the tile cache (~4 ms). Verify: `node spikes/verify-phase2.mjs` (16 checks).

## Phase 1 — Read-only tiled viewer (2026-08-02)

**Plan.** Build the real pipeline with no editing: MEI → core tree (with
id generation, effective-context resolver for clef/key/meter per
measure/staff) → tile synthesis → Verovio render → tile cache → flow
layout of tiles into rows → virtualized scrolling. Add the page view
(full Verovio layout) and a toggle between views. Click a note in either
view and it highlights via id.

**Exit criteria (met):** open any MEI file from the existing pipelines
and from mei-friend samples; scroll a 500-measure score smoothly;
clicking notation highlights the corresponding element; context-resolver
tests green.

**Landed:**

- `@battuta/core`: MEI tree, score builder, **effective-context resolver**
  (clef/key/meter/staff-lines/transposition per measure × staff; attribute and
  child-element forms; interleaved scoreDef/staffDef; inline clefs) with a
  19-test vitest suite plus a Verovio smoke test (507/507 corpus tiles render;
  `npm test -w @battuta/core`, `node spikes/verify-core-tiles.mjs`)
- Editor: worker pool (hardware-scaled), tile cache keyed by
  context-hash + content-hash, virtualized tile grid (shared
  IntersectionObserver), page-view toggle (full Verovio paged layout),
  id-based click selection in both views
- End-to-end check: `node spikes/verify-app.mjs` (context fixture renders
  correct key/clef/meter per tile; 313-measure scroll; page view)
- Control-event segmentation at tile boundaries: boundary-crossing
  slurs/ties/phrases/hairpins are rewritten as tstamp-anchored continuation
  stubs (incoming stubs injected from a per-score span index); verified at
  the render level on both synthetic and corpus files
- Tauri 2 shell in `apps/editor/src-tauri` with a real IPC benchmark
  (results in BENCHMARKS.md)

## Phase 0 — Skeleton and spike (2026-08-02)

**Plan.** Set up the Tauri + Vite + TypeScript + React workspace with the
core as a separate package (`packages/core`, zero DOM imports). Spike the
two riskiest assumptions: (a) render a single measure slice through
Verovio and confirm the output SVG carries the source `xml:id`s;
(b) measure Verovio render time for a slice vs. a full document on a real
200+ measure file, to validate that tiling is worth it.

**Exit criteria (met):** a window opens, loads an MEI file, renders one
measure tile, and logs timing numbers for slice vs. full render.

**Landed:**

- Slice rendering preserves `xml:id`s end to end (spike A: PASS)
- Tiling beats full re-layout by 30–100× per edit (spike B: PASS)
- Runner decision: **Verovio WASM in a Web Worker pool** — see
  [BENCHMARKS.md](BENCHMARKS.md) for the full bake-off (main thread vs
  worker vs native C++, plus the persistent-document/`select()` variant,
  spike C: rejected)
