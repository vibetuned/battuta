# Building the words lanes

The third consumer of the `lanes` point, after lyrics and harmony. Written
for the next author — a person or an agent — who has this file,
`packages/plugins/README.md`, and nothing else.

Read `harmony/BUILDING.md` first: this plugin is harmony's shape with the
grammar taken out. The headline: **the lanes point needed no change for its
third consumer** — and the API grew by exactly what a lane over a new
element needs, one message and one query, both asked for and approved
before any of this was written.

## 1. Origin

The Album campaign (2026-11-26): the user had all 43 pieces of Schumann's
*Album für die Jugend* typed into battuta through its own UI. 230 text
directions and tempo words in all 43 pieces had no way in — nothing in the
core wrote a `<dir>` or a `<tempo>`.

Asked whether words should be a lane (a plugin over a core command and a
message) or part of the host, the user chose the lane (2026-11-27: "a lane
for text and tempo words"). The core command was built first, with no API
and no plugin (`SetWordsCommand`, `wordsAt` in core's `words.ts`); the
message and the query were proposed with their exact text and approved the
same day ("2 ok"); then this package.

What it replaced: nothing. There was no way to enter these, so there is no
old behaviour to match and no string to keep verbatim.

## 2. Manifest

```
id                battuta.words
engines.battuta   ^1.3.13
capabilities      none
activationEvents  onLane:battuta.words.direction, onLane:battuta.words.tempo
contributes       2 lanes, 0 commands, 0 keybindings
```

- **Two declared lanes**, so the status bar lists both before a byte of
  this code exists. Picking either fires its `onLane:`, and `activate`
  registers both.
- **`onLane:` and nothing else**: no key, as harmony has none. The union
  keymap snapshot is byte-identical through this slice.
- **The faces live in the manifest** (`LANES`, keyed by lane id) and
  `src/index.ts` spreads them into the specs.

Deliberately NOT declared: no capabilities, no `onStartup`, no slot item,
no panel, no settings or storage keys (§4).

## 3. API surface

What this plugin uses of `@battuta/api`:

- `definePlugin`, `PluginContext`, `LaneSpec`, `LaneContribution`,
  `PluginManifest` — the lanes point as lyrics and harmony use it.
- `ctx.lanes.register` — twice.
- `ctx.query.wordsAt(eventId, kind)` — **new in 1.3.13**: the words of one
  kind at an event, or "". A lane reads what stands at the caret before it
  edits it; there was no way to ask.
- The `core.setWords` message and `WordsKind` — **new in 1.3.13** (§5).

Those two additions are the whole growth of the API for this plugin. The
proposal named them one by one, with their comments, before they were
written (PLANNING.md, phase 14, slice 8); nothing else was added, and
nothing in the host was added for the plugin beyond mapping the message
and answering the query.

Of the lane spec's optional fields it sets `hint` and none of `accepts`,
`transform`, `complete`, `suggest`: words are free text.

## 4. State

None. No setting, no storage key, no signal, nothing kept between an open
and a close. The buffer, the caret and the open lane are the host's.

## 5. Command messages

One: `{ type: "core.setWords", eventId, kind, text }`, which the host maps
to core's `SetWordsCommand`. Empty text clears; other text changes the
words that are there and keeps the element's side, id and other attributes;
the same text is never sent — `commit` returns null, so walking a row of
events with Enter leaves no undo steps behind.

The plugin trims the buffer before it compares and before it sends: spaces
around the text are not words.

## 6. Tests

`test/words.test.ts`, against a real host with memory-backed settings and a
fake score of four events (one a rest): both lanes listed from the manifest
with no code loaded; either lane wakes the plugin and registers both; place,
attachment and advance of each; a space is a character and Enter commits
and advances; each lane writes its own kind, on a rest too; unchanged text
writes nothing, an emptied box clears; spaces alone write nothing.

Not here, and where it is: the key protocol — `apps/editor/test/lanes.test.ts`;
what the element is in the file — `packages/core/test/words.test.ts`; the
message's mapping and the query — `apps/editor/test/host.test.ts`; the lane
on a page — `spikes/verify-phase5.mjs`.

## 7. Dead ends

None worth a section: the shape was harmony's, and the one decision that
was not obvious — that Space must not commit, because a direction is often
two words — fell out of leaving `advanceOn` at Enter alone.

One thing was NOT built and is easy to reach for: a metronome mark typed
into the tempo lane ("♩ = 60"). The score's tempo for playback is a number
on the score definition, set by the host; a tempo word carrying its own
number needs the player to follow it, which is a design of its own.

## 8. Recipe

For a fourth lane over another element of the same shape:

1. Core first: the element's command (create, replace, clear) and its
   reader, with tests, and its place in the property pool. No API yet.
2. Propose the message and the query with their exact comments, and wait
   for the answer. The query is easy to forget: a lane's `read` needs one.
3. API: the message, its place in the union and in
   `COMMAND_MESSAGE_TYPES`, the query, the kind's re-export; bump the
   version and run `npm run api:update -w @battuta/api`.
4. Host: the message's case in `host/messages.ts`, the query in the
   session adapter. Nothing else.
5. The plugin: a manifest with the lanes declared, an `activate` that
   registers a spec per lane. Then its README and this file.
