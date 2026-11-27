/**
 * The repair asked for from the menu (stranded.ts has the rule every edit
 * follows; this is the one-off for a file that came otherwise).
 */
import { CoreElement } from "./xml.js";
import { refreshScore, idsUnder } from "./score.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";

/**
 * The repair for a file that CAME with marks naming nothing (the user,
 * 2026-11-27: yes to one) — another program's export, or a score saved by
 * battuta before 2026-11-27, when an edit that took a note away left its
 * marks behind. The pass above never touches those: it takes only what an
 * edit of its own strands. This is asked for, from the menu, and is one
 * undo step.
 *
 * A mark of a measure whose @startid or @endid names an id that is nowhere
 * in the score is removed — unless it also stands on a beat (@tstamp for
 * the start, @tstamp2 for the end): a reader places it there, so it is on
 * the page, and only the dead reference is taken off it. What the note was
 * cannot be known any more, so nothing is hung anywhere else.
 * `removed` and `mended` say how many of each; with none of either the
 * command refuses, and leaves no undo step.
 */
export class RemoveStrandedMarksCommand implements Command {
  readonly label = "remove marks that name no note";
  removed = 0;
  mended = 0;
  private taken: { measure: CoreElement; at: number; el: CoreElement }[] = [];
  private changed: { el: CoreElement; attrs: Record<string, string> }[] = [];

  apply(ctx: CommandContext): DirtyRegion[] {
    const ids = idsUnder([ctx.score.scoreEl]);
    this.taken = [];
    this.changed = [];
    const BEAT = { startid: "tstamp", endid: "tstamp2" } as const;
    const plan: { measure: CoreElement; el: CoreElement; dead: ("startid" | "endid")[] }[] = [];
    for (const measure of ctx.score.measures) {
      for (const c of measure.children) {
        if (typeof c === "string" || c.tag === "staff") continue;
        const dead = (["startid", "endid"] as const).filter((a) => c.attrs[a] !== undefined && !ids.has(c.attrs[a]!.replace(/^#/, "")));
        if (dead.length) plan.push({ measure, el: c, dead });
      }
    }
    if (plan.length === 0) throw new Error("no mark in this score names a note that is not there");
    for (const { measure, el, dead } of plan) {
      if (dead.every((a) => el.attrs[BEAT[a]] !== undefined)) {
        this.changed.push({ el, attrs: { ...el.attrs } });
        for (const a of dead) delete el.attrs[a];
      } else {
        const at = measure.children.indexOf(el);
        measure.children.splice(at, 1);
        this.taken.push({ measure, at, el });
      }
    }
    this.removed = this.taken.length;
    this.mended = this.changed.length;
    refreshScore(ctx.score); // a span may have left the tree
    return ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const t of [...this.taken].reverse()) t.measure.children.splice(t.at, 0, t.el);
    for (const c of [...this.changed].reverse()) {
      for (const k of Object.keys(c.el.attrs)) delete c.el.attrs[k];
      Object.assign(c.el.attrs, c.attrs);
    }
    refreshScore(ctx.score);
    return ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 }));
  }
}
