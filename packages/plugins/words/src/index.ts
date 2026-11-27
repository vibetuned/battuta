/**
 * The words lanes, as a plugin.
 *
 * Two lanes over the same events — text directions below the staff, tempo
 * words above — on the host's `lanes` point. Pick one in the status bar's
 * lane box and a text box opens at the caret: type, Enter commits and
 * moves to the next event, Escape commits and leaves.
 *
 * The two specs differ in their face and in the kind they write, so they
 * are one function of `kind`. What is NOT here: no buffer, no key
 * handling, no floating editor, no advance logic — all the host's. And no
 * grammar: words are free text, as a syllable is — so there is no
 * `accepts`, `transform`, `complete` or `suggest`, and a space is a
 * character of the text, not a key that commits (which is why Enter alone
 * advances).
 *
 * Imports `@battuta/api` and this package's own files, and nothing else.
 * The single write is a `core.setWords` message the host turns into core's
 * `SetWordsCommand`.
 */
import { definePlugin, type LaneSpec, type PluginContext, type WordsKind } from "@battuta/api";
import { LANE_DIRECTION, LANE_TEMPO, LANES } from "./manifest";

/** Which lane id writes which kind — the one mapping the two halves share. */
const KIND: Record<string, WordsKind> = { [LANE_DIRECTION]: "direction", [LANE_TEMPO]: "tempo" };

export default definePlugin({
  activate(ctx: PluginContext) {
    const spec = (laneId: string): LaneSpec => {
      const kind = KIND[laneId]!;
      const face = LANES[laneId]!;
      return {
        ...face,
        // Words hang on any event, rests included: they mark a place in
        // time, not a note — and they stay there when the note under them
        // is retyped.
        attachesTo: "event",
        advance: "event",
        // Enter alone: a direction is often two words.
        advanceOn: ["Enter"],
        hint: `${kind === "tempo" ? "tempo words" : "directions"}: type at the caret · enter commits + advances · an empty box takes the words off · esc leaves`,
        read: (eventId) => ctx.query.wordsAt(eventId, kind),
        // Unchanged text writes nothing — no command, no undo step — which
        // matters because Enter walks the caret along a row of events that
        // mostly carry no words. Spaces around the text are not words.
        commit: ({ eventId, buffer }) => {
          const text = buffer.trim();
          return text === ctx.query.wordsAt(eventId, kind) ? null : { type: "core.setWords", eventId, kind, text };
        },
      };
    };

    ctx.lanes.register(spec(LANE_DIRECTION));
    ctx.lanes.register(spec(LANE_TEMPO));
  },
});
