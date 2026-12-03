/**
 * The keymap: every single-key editing action, rebindable and persisted.
 * Bindings match on e.key characters (layout-carrying, per the AZERTY
 * lessons: characters travel with the layout, physical codes do not),
 * plus explicit alt/shift flags where the character does not imply them.
 * Physical-code bindings (durations, fingering, voltas) and system
 * chords (ctrl+…) are listed for the editor but locked.
 *
 * QWERTY and AZERTY get SEPARATE default maps (toggle in the shortcut
 * editor): a merged map double-books keys — e.g. QWERTY's simile "'" is
 * AZERTY's unshifted digit-4 key, so in input mode it collided with the
 * duration row. Only the punctuation rows differ; letters and physical
 * bindings are layout-independent.
 */
export type Layout = "qwerty" | "azerty";

export interface KeyBinding {
  /** e.key values that trigger the action (letters carry their case). */
  keys: string[];
  /** When set, e.shiftKey must equal it (for non-letter keys). */
  shift?: boolean;
  /** When set, e.altKey must equal it; unset means alt must be OFF. */
  alt?: boolean;
  label: string;
  group: string;
  /** Context note shown in the editor. */
  when?: string;
  /** Shown in the editor but not rebindable (physical/system binding). */
  locked?: boolean;
  /** Set on bindings a plugin contributed (its id); the action id is the command id. */
  plugin?: string;
}

export const defaultKeymap = (layout: Layout): Record<string, KeyBinding> => {
  const az = layout === "azerty";
  return {
    inputMode: { keys: ["i"], label: "toggle note input (also Insert)", group: "entry" },
    rest: { keys: ["r"], label: "enter a rest (also numpad 0)", group: "entry", when: "input mode" },
    // "u", unseen: free in both layouts and in every plugin, and no pitch letter.
    hideRest: { keys: ["u"], label: "hide / show a rest (an invisible rest: the silence of a partial voice) · on a note of a tuplet: its number", group: "entry" },
    durations: { keys: ["1–7"], label: "duration (7=whole … 1=64th)", group: "entry", when: "input mode · physical digit row/numpad", locked: true },
    pitches: { keys: ["a–g"], label: "enter pitch", group: "entry", when: "input mode · shift+A–G adds chord notes", locked: true },
    // AZERTY has no unshifted "." — ":" is; the bare "." stays for the numpad.
    dot: { keys: az ? [":", "."] : ["."], shift: false, label: "augmentation dot: one → two → three → none", group: "entry" },
    sharp: { keys: ["s"], label: "sharp ♯", group: "accidentals" },
    flat: { keys: ["v", "f"], label: "flat ♭", group: "accidentals" },
    natural: { keys: ["n"], label: "natural ♮", group: "accidentals" },
    // "j" was free in both layouts and in every plugin (2026-11-27; the user approved the key as proposed).
    respell: { keys: ["j"], label: "respell: the same pitch under its other name (G♯ ↔ A♭)", group: "accidentals" },
    // One note of a chord by an octave (the Album campaign's bug 7, its last part, 2026-11-27): shift + the key that
    // renames one chord note asks which note, and the arrows move it.
    chordNoteOctave: { keys: ["J"], label: "one note of a chord: ←/→ which · ↑/↓ by an octave · s on the other staff", group: "accidentals" },
    slurDoubleSharp: { keys: ["S"], label: "slur (selection) / double sharp 𝄪", group: "accidentals" },
    // shift+V beside shift+S (2026-12-02): the double flat, on the flat's own key. Not a pitch letter, and no plugin's.
    doubleFlat: { keys: ["V"], label: "double flat 𝄫", group: "accidentals" },
    tie: { keys: ["t"], label: "tie · tie chain (selection)", group: "marks" },
    // An arc open at one end, on one note (the user, 2026-11-27): the half of a slur or a tie that print
    // sets where a repeat or an ending cuts it — alt + the span's letter.
    openSlur: { keys: ["s"], alt: true, label: "open slur on one note: to the barline → from the barline", group: "marks" },
    openTie: { keys: ["t"], alt: true, label: "open tie on one note: to the barline → from the barline", group: "marks" },
    staccato: { keys: [","], label: "staccato", group: "marks" },
    accent: { keys: [";"], label: "accent", group: "marks" },
    // marcato = the accent key shifted: shift+; is "." on AZERTY, ":" on QWERTY.
    marcato: { keys: az ? ["."] : [":", ">"], shift: true, label: "marcato", group: "marks" },
    // staccatissimo = the staccato key shifted: shift+, is "?" on AZERTY, "<" on QWERTY.
    staccatissimo: { keys: az ? ["?"] : ["<"], label: "staccatissimo", group: "marks" },
    // tenuto = "=", a line, and the same key on both layouts: "-" is AZERTY's
    // unshifted digit-6 key (the duration row in input mode), and numpad −
    // deletes a measure.
    tenuto: { keys: ["="], label: "tenuto", group: "marks" },
    fermata: { keys: ["h"], label: "fermata", group: "marks" },
    // "k" and "y": free in both layouts and in every plugin; ctrl+y is redo, the plain key was nobody's.
    flipPlace: { keys: ["k"], label: "flip to the other side of the staff (fingering · fermata · dynamic · hairpin · words · articulation · slur · tie · tuplet number · stem — asks which, when several)", group: "marks" },
    // Fingers in a row over one note — "131" over a mordent (the Album campaign, 2026-11-27): shift + the key that
    // turns a fingering over turns a stack of them into a row, and back.
    fingerRow: { keys: ["K"], label: "fingers in a row ↔ stacked (in a row, alt+shift+1–5 adds at its end)", group: "marks" },
    breath: { keys: ["y"], label: "breath mark → caesura (after the note)", group: "marks" },
    // shift+L, "line" (2026-11-27), beside shift+S for the slur and shift+P for the pedal on a selection: free on both layouts.
    // "cresc. - - -" (the Album campaign, 2026-11-27): a direction's dashed line, from the note its words stand on to
    // the selection's last note. On q, a letter nothing else answers (it was on l for an hour: l is the lyrics
    // plugin's key, and the lyrics page check said so — keymap.test.ts now holds every plugin's key against these).
    extender: { keys: ["q"], label: "dashed line after a direction, to the selection's last note (cresc. - - -)", group: "marks" },
    line: { keys: ["L"], label: "line from note to note: solid → dotted → wavy (selection)", group: "marks" },
    // ")" and not "(": on AZERTY "(" is the unshifted 5 of the digit row — the quarter note in input mode — and on
    // QWERTY shift+9 is a volta number. ")" is shift+0 there and a key of its own on AZERTY, free on both.
    parentheses: { keys: [")"], label: "editorial parentheses (accidental · dynamic) · a hairpin dashed", group: "marks" },
    // shift+W, shift+H: the ornament key's and the fermata key's shifted neighbours. "z": the bracket — the user,
    // 2026-11-27: "we need to find a free key … is not really important which one it is if is documented".
    ornamentAccid: { keys: ["W"], label: "the ornament's accidental: ♯ ♭ ♮ above (then below) — on a tremolo: its slashes, 1 · 2 · 3", group: "marks" },
    barlineFermata: { keys: ["H"], label: "fermata over the barline (on the measure's last note)", group: "marks" },
    bracket: { keys: ["z"], label: "bracket beside a chord: whole → two neighbours → none", group: "marks" },
    coda: { keys: ["o"], label: "coda → To Coda → segno → fine → D.S. → D.C.", group: "marks" },
    ornament: { keys: ["w"], label: "ornament cycle (arpeggio/tremolo/trill/mordent/turn)", group: "marks" },
    dynamics: { keys: ["p"], label: "dynamics cycle · hairpin (selection)", group: "marks" },
    intensity: { keys: ["I"], label: "attack intensity: sf → sfz → rinf → rfz", group: "marks" },
    // alt+p (the user, 2026-11-27: "alt+p to open a grid selection"). Until then alt+p wrote a p in input
    // mode, by a rule with no row here; that binding is this one now, in both modes. alt+f still writes f.
    dynamicsGrid: { keys: ["p"], alt: true, label: "dynamics grid: pp … fff · fp · sfp · sf · sfz · fz · rf · rinf · rfz · a hairpin under one note: < > <> · a hairpin from / to the middle of a note: ½→ →½", group: "marks" },
    pedal: { keys: ["P"], label: "pedal (selection) · one note: Ped. → ✱Ped. → ✱", group: "marks" },
    simile: { keys: az ? ["ù"] : ["'"], label: "simile slash (one beat)", group: "repeats" },
    measureRepeat: { keys: az ? ["%"] : ['"'], label: "measure repeat % → %%", group: "repeats" },
    repeatBarlines: { keys: ["r"], alt: true, label: "repeat barlines 𝄆 𝄇 (block) · end repeat 𝄇 at the caret measure", group: "repeats", when: "works in input mode too" },
    // alt+c, "cut" (2026-11-27; the user asked for a toggle key, the letter is this file's choice). It
    // was alt+p for a day: alt+p was `dynamic.p` in input mode then, a binding with no row here, and the
    // new rule took it (alt+p is the dynamics grid's since). A letter for an alt binding has to be free
    // of the rule-only ones too (alt+f),
    // in the same place on QWERTY and AZERTY (the macOS fallback matches the physical key), and not one
    // macOS composes with (e, i, u, n).
    shortMeasure: { keys: ["c"], alt: true, label: "short measure: pickup / short close (toggle, the caret's measure)", group: "repeats" },
    // alt+l, "line": the same checks.
    barline: { keys: ["l"], alt: true, label: "barline: single → double → final (the caret's measure, or the block's last · inside the measure: before the caret's note)", group: "repeats" },
    staffGroup: { keys: ["G"], label: "staff group cycle: none → brace → bracket", group: "repeats", when: "block selection spanning staves" },
    contextBar: { keys: ["F6"], label: "focus the context bar (←/→ selects · ↑/↓ change · esc back)", group: "system" },
    voltas: { keys: ["⇧1–9"], label: "volta number toggle", group: "repeats", when: "block selection · physical digits", locked: true },
    merge: { keys: ["m"], label: "merge with next · grace cycle (2 pitches)", group: "rhythm" },
    // The mirror of the grace cycle (the Album campaign, 2026-11-27): the SECOND of two notes becomes a small note
    // after the first — a trill's close, where no note follows to lean on.
    afterNote: { keys: ["M"], label: "small note AFTER a note (2 selected): plain → slashed → none", group: "rhythm" },
    split: { keys: ["x"], label: "split in half", group: "rhythm" },
    tuplet: { keys: ["T"], label: "triplet at the caret · 3:2 / 6:4 of a selection", group: "rhythm" },
    beam: { keys: ["b"], alt: true, shift: false, label: "auto-beam measure · one beam (a selection in one voice, in a measure or over one barline) · cross-staff (a selection across two staves)", group: "rhythm" },
    breakBeam: { keys: ["b"], alt: true, shift: true, label: "break the beam before the caret's note", group: "rhythm" },
    fingering: { keys: ["⌥1–5"], label: "fingering (shift adds)", group: "marks", locked: true },
    fingerChange: { keys: ["⌥6–0"], label: "finger change 3-1 (6–0 = new finger 1–5)", group: "marks", locked: true },
    durationStep: { keys: ["⌥←/→"], label: "shorten / lengthen duration", group: "rhythm", locked: true },
    navigation: { keys: ["←→↑↓"], label: "caret: events / voices / staves / lines", group: "system", locked: true },
    rowNavigation: { keys: ["Home End PgUp PgDn"], label: "row start / end · previous / next row", group: "system", locked: true },
    structural: { keys: ["⊞+ ⊞− ⊞*"], label: "insert / delete / duplicate measure (numpad)", group: "system", locked: true },
    system: { keys: ["⌃s ⌃o ⌃z ⌃y ⌃c ⌃v ⌃± ⌃0"], label: "save / open / undo / redo / copy / paste / zoom", group: "system", locked: true },
  };
};

const overrideStore = (layout: Layout) => `battuta.keymap.v1.${layout}`;

export type Keymap = Record<string, KeyBinding>;

export type KeymapOverride = { keys: string[]; shift?: boolean; alt?: boolean };

/** The user's rebinds for a layout, keyed by action id (core or plugin command). Empty when storage is unavailable or corrupt. */
export function readKeymapOverrides(layout: Layout): Record<string, KeymapOverride> {
  try {
    const raw = localStorage.getItem(overrideStore(layout));
    return raw ? (JSON.parse(raw) as Record<string, KeymapOverride>) : {};
  } catch {
    return {}; /* corrupted or unavailable storage: defaults */
  }
}

export function loadKeymap(layout: Layout): Keymap {
  const map: Keymap = Object.fromEntries(Object.entries(defaultKeymap(layout)).map(([k, v]) => [k, { ...v, keys: [...v.keys] }]));
  for (const [id, o] of Object.entries(readKeymapOverrides(layout))) {
    if (map[id] && !map[id].locked && Array.isArray(o.keys)) {
      map[id] = { ...map[id], keys: o.keys, shift: o.shift, alt: o.alt };
    }
  }
  return map;
}

export function saveKeymapOverride(layout: Layout, id: string, binding: Pick<KeyBinding, "keys" | "shift" | "alt">): void {
  try {
    const raw = localStorage.getItem(overrideStore(layout));
    const overrides = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    overrides[id] = binding;
    localStorage.setItem(overrideStore(layout), JSON.stringify(overrides));
  } catch {
    /* storage unavailable: the rebind still applies for this session */
  }
}

export function clearKeymapOverrides(layout: Layout): void {
  try {
    localStorage.removeItem(overrideStore(layout));
  } catch {
    /* ignore */
  }
}

/** Does this event trigger the binding? (mod/ctrl guards stay at call sites) */
export function keyMatches(b: KeyBinding | undefined, e: { key: string; shiftKey: boolean; altKey: boolean; code?: string }): boolean {
  if (!b || b.locked) return false;
  if (b.alt ? !e.altKey : e.altKey) return false;
  if (b.shift !== undefined && e.shiftKey !== b.shift) return false;
  if (b.keys.includes(e.key)) return true;
  // macOS composes Option+letter into a symbol (alt+r -> "®", alt+b ->
  // "∫"), so alt bindings on plain letters ALSO match the physical key.
  return b.alt === true && e.code !== undefined && b.keys.some((k) => /^[a-z]$/.test(k) && e.code === `Key${k.toUpperCase()}`);
}

/** Human-readable key list for the editor. */
export function bindingText(b: KeyBinding): string {
  const mods = `${b.alt ? "alt+" : ""}${b.shift ? "shift+" : ""}`;
  return b.keys.map((k) => `${mods}${k}`).join(" · ");
}

/** A key with its modifiers, as one word: what two bindings share when they clash. */
const keySignature = (b: Pick<KeyBinding, "shift" | "alt">, key: string): string => `${b.alt ? "A" : ""}${b.shift ? "S" : ""}${key}`;

/**
 * The actions that already answer a key someone is about to give to `id`
 * (the user, 2026-11-27: the shortcut editor took a key that was bound
 * without a word, and the earlier rule then went on answering it) — each
 * with what it would be left with, were the key taken from it. Locked rows
 * are physical bindings and are never taken from. Only the keymap's rows
 * can be seen here: a binding with no row is not.
 */
export function bindingClashes(keymap: Keymap, id: string, binding: Pick<KeyBinding, "keys" | "shift" | "alt">): { id: string; label: string; left: Pick<KeyBinding, "keys" | "shift" | "alt"> }[] {
  const wanted = new Set(binding.keys.map((k) => keySignature(binding, k)));
  const out: { id: string; label: string; left: Pick<KeyBinding, "keys" | "shift" | "alt"> }[] = [];
  for (const [other, b] of Object.entries(keymap)) {
    if (other === id || b.locked) continue;
    const kept = b.keys.filter((k) => !wanted.has(keySignature(b, k)));
    if (kept.length === b.keys.length) continue;
    out.push({ id: other, label: b.label, left: { keys: kept, ...(b.shift !== undefined ? { shift: b.shift } : {}), ...(b.alt !== undefined ? { alt: b.alt } : {}) } });
  }
  return out;
}
