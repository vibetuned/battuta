/**
 * What the host knows about this plugin WITHOUT loading its code.
 *
 * Two lanes over the same events: text directions below the staff ("dolce",
 * "cresc.", "sempre legato") and tempo words above it ("Lento", "Nicht
 * schnell"). Both are DECLARED here, so the status bar's lane box lists
 * them before a byte of this code exists; picking one fires `onLane:<id>`,
 * the plugin activates and registers both specs, and the lane opens — as
 * the harmony lanes do.
 *
 * The module imports nothing but a type from `@battuta/api`: the host
 * loads it statically (it rides in the `battuta-shared` chunk), so the
 * plugin's own code must not ride along.
 */
import type { LaneContribution, PluginManifest } from "@battuta/api";

/** Text directions: `<dir place="below">dolce</dir>`. */
export const LANE_DIRECTION = "battuta.words.direction";

/** Tempo words: `<tempo place="above">Lento</tempo>`. */
export const LANE_TEMPO = "battuta.words.tempo";

/** The two faces, keyed by the lane id; `src/index.ts` spreads these into the specs, so the status-bar row and the floating editor cannot disagree. */
export const LANES: Record<string, LaneContribution> = {
  [LANE_DIRECTION]: { id: LANE_DIRECTION, label: "directions (below)", name: "directions", glyph: "Aa", place: "below" },
  [LANE_TEMPO]: { id: LANE_TEMPO, label: "tempo words (above)", name: "tempo words", glyph: "♩=", place: "above" },
};

export const manifest: PluginManifest = {
  id: "battuta.words",
  name: "Words lanes",
  version: "1.0.0",
  description: "Text directions below the staff and tempo words above it: type at the caret, enter commits and advances. Both are startid-anchored <dir> and <tempo> elements in the MEI.",
  // ^1.3.13 carries what the words need beyond the lanes point itself: the
  // `core.setWords` message, `WordsKind` and `ctx.query.wordsAt`.
  engines: { battuta: "^1.3.13" },
  // The lane box is the only way in: no key, as harmony has none. A user
  // who never picks a words lane loads none of this.
  activationEvents: [`onLane:${LANE_DIRECTION}`, `onLane:${LANE_TEMPO}`],
  contributes: {
    lanes: [LANES[LANE_DIRECTION]!, LANES[LANE_TEMPO]!],
  },
  // Deliberately NOT declared: no commands and no keybindings (the union
  // keymap snapshot stays byte-identical), no capabilities, no `onStartup`,
  // no slot item, no panel.
};
