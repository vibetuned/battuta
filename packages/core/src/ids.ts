/**
 * xml:id management. Ids are the universal currency of the system: every
 * event the editor can address must have one. Files from the corpus mostly
 * carry ids already; anything missing gets one on import.
 *
 * Ids are RANDOM (bt- + 8 base36 chars): counter-based enumeration kept
 * re-minting ids already present in files saved by earlier sessions, and
 * no seeding scheme survives every reload/copy path. 36^8 ≈ 2.8e12 makes
 * collisions a non-issue at document scale.
 */
import { CoreElement, childElements } from "./xml.js";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

const cryptoApi = (globalThis as { crypto?: { getRandomValues(a: Uint8Array): Uint8Array } }).crypto;

/** Generate a fresh editor-assigned id (random, collision-negligible). */
export function newId(): string {
  const bytes = new Uint8Array(8);
  if (cryptoApi) cryptoApi.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = "bt-";
  for (const b of bytes) out += ALPHABET[b % 36];
  return out;
}

/** Where a new id comes from: `newId`, or a command's own `MintedIds`. */
export type Mint = () => string;

/**
 * The ids ONE command mints, kept across its applies (phase 12, slice 2).
 * `apply()` runs again on every redo, and with `newId()` it rebuilt its
 * elements under other ids — so a later command, which addresses what the
 * first one made by id, missed its target when redone: a note entered and
 * then sharpened came back from undo, undo, redo, redo without the sharp.
 * A command that creates elements holds one of these, rewinds it at the
 * top of `apply()` and takes every id from `next`: the first apply mints,
 * each later one hands the same ids back in the same order. That order is
 * the same because a redo runs on the document the first apply ran on
 * (revert is byte-identical) — the property suite holds every command to
 * it. A redo that asks for more ids than the first apply did gets new ones.
 * A command object is ONE edit: the stack applies it again only to redo it —
 * the same instance executed as a second edit would repeat the first's ids.
 */
export class MintedIds {
  private readonly ids: string[] = [];
  private at = 0;
  /** Start over from the first id — the first line of `apply()`. */
  rewind(): void {
    this.at = 0;
  }
  /** The next id: the one given at this place last time, or a new one. */
  readonly next: Mint = () => (this.ids[this.at++] ??= newId());
}

/** Recursively assign xml:id to every element that lacks one. */
export function ensureIds(el: CoreElement, mint: Mint = newId): number {
  // A comment or a processing instruction is kept as a pseudo-element; it
  // is not one, an id on it is never written — and was counted as assigned
  // on every reload (phase 12, slice 6).
  if (el.tag.startsWith("#")) return 0;
  let assigned = 0;
  if (!el.attrs["xml:id"]) {
    el.attrs["xml:id"] = mint();
    assigned++;
  }
  for (const c of childElements(el)) assigned += ensureIds(c, mint);
  return assigned;
}
