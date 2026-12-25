// Who waits longer is called: an act of the symbols themselves now and then, between the acts of the theatre (revue.ts). All of one kind do their trick together; a line of neighbours, one after another;
// all of them look at the ruby. Each ends with the ruby's beat and a ring out of it: «press me». The symbols move at the rest's own slow pace: such an act costs what one that stirs does.
import type { Sym } from "../../design/parts/reels";
import { endingsLook } from "../../design/parts/reelsEndings";
import { revueLook } from "../../design/parts/reelsRevue";
import type { Cell, Reel } from "./reel";
import { restOf } from "./win/pose";

const L = revueLook.calls, REELS = 4; // not-look: the reels and their rows
const ORDER = ["kin", "line", "gaze"] as const;
/** how long the act is; when the ruby answers it, s */
export interface Call { over: number; beat: number }

export class Calls {
  private next = 0;
  private last: Sym | "" = "";
  private readonly it: Call = { over: 0, beat: 0 };
  /** `act`: the symbol does its trick (`bold`) or its small move, `wait` s from now; false if it cannot */
  constructor(private readonly reels: readonly Reel[], private readonly act: (c: Cell, bold: boolean, wait: number) => boolean) {}
  begin(): Call {
    const how = ORDER[this.next++ % ORDER.length], { it } = this;
    it.over = it.beat = 0;
    if (how === "kin") this.kin();
    else if (how === "line") this.line();
    else this.gaze();
    return it;
  }
  private at(i: number): Cell {
    return this.reels[i % REELS].row(Math.floor(i / REELS));
  }
  private plays(c: Cell, bold: boolean, wait: number): void {
    const { s, hit } = restOf(c.id, bold);
    if (!this.act(c, bold, wait)) return;
    this.it.beat = Math.max(this.it.beat, wait + hit);
    this.it.over = Math.max(this.it.over, wait + s);
  }
  /** the kind there is most of, not the last one's: they do their trick together, a breath apart */
  private kin(): void {
    const from = Math.floor(Math.random() * REELS * REELS);
    let id: Sym | "" = "", most = 0, n = 0;
    for (let i = 0; i < REELS * REELS; i++) {
      const own = this.at((from + i) % (REELS * REELS)).id;
      let many = 0;
      for (let k = 0; k < REELS * REELS; k++) if (this.at(k).id === own) many++;
      if (own !== this.last && many > most) (most = many), (id = own);
    }
    this.last = id;
    for (let i = 0; i < REELS * REELS; i++) if (this.at(i).id === id) this.plays(this.at(i), true, n++ * L.kin);
  }
  /** a line a win could stand on: each hops and does its small move as the one before it comes down */
  private line(): void {
    const back = Math.random() < 0.5; // not-look: from either side
    let row = Math.floor(Math.random() * REELS);
    for (let n = 0; n < REELS; n++) {
      const c = back ? REELS - 1 - n : n;
      this.reels[c].take(endingsLook.here, n * L.line, 1, back ? -1 : 1, 1 << row);
      this.plays(this.reels[c].row(row), false, n * L.line + endingsLook.after);
      row = Math.max(0, Math.min(REELS - 1, row + Math.floor(Math.random() * 3) - 1)); // not-look: up, on, down
    }
  }
  private gaze(): void {
    const { gaze } = endingsLook.manners;
    for (let i = 0; i < REELS; i++) this.reels[i].take(gaze, Math.min(gaze.wait[i], gaze.wait[0]), L.gaze);
    this.it.beat = gaze.s * L.gaze * L.look;
    this.it.over = (gaze.s + gaze.wait[0]) * L.gaze + L.rest;
  }
}
