// The effects, in the parts they are played together in (parts.json). A second of sound takes 375 KiB once it is decoded, 31 MiB for all of
// them: only what the place the player is in can play is decoded, the rest waits as it was downloaded (1 MB in all) and is there
// some tens of ms after it is asked for. A part left behind stays for `grace`: from one game to another and back nothing is decoded again.
import { playback as K } from "../design/parts/audioGraph";
import type { Sfx } from "./engine";
import type { Bed } from "./mix";
import { decode, type File, load, type Raw, zero } from "./files";
import parts from "./parts.json";
import places from "./places.json";
import chestM4a from "./files/chest.m4a?url";
import chestOgg from "./files/chest.ogg?url";
import coreM4a from "./files/core.m4a?url";
import coreOgg from "./files/core.ogg?url";
import prizeM4a from "./files/prize.m4a?url";
import prizeOgg from "./files/prize.ogg?url";
import reelsM4a from "./files/reels.m4a?url";
import reelsOgg from "./files/reels.ogg?url";
import roomM4a from "./files/room.m4a?url";
import roomOgg from "./files/room.ogg?url";
import sapperM4a from "./files/sapper.m4a?url";
import sapperOgg from "./files/sapper.ogg?url";
import showM4a from "./files/show.m4a?url";
import showOgg from "./files/show.ogg?url";
import spinM4a from "./files/spin.m4a?url";
import spinOgg from "./files/spin.ogg?url";
import wheelM4a from "./files/wheel.m4a?url";
import wheelOgg from "./files/wheel.ogg?url";

type Pack = keyof typeof parts;
const FILES: Record<Pack, File> = {
  core: [coreOgg, coreM4a], show: [showOgg, showM4a], spin: [spinOgg, spinM4a], wheel: [wheelOgg, wheelM4a], reels: [reelsOgg, reelsM4a],
  prize: [prizeOgg, prizeM4a], chest: [chestOgg, chestM4a], room: [roomOgg, roomM4a], sapper: [sapperOgg, sapperM4a],
};
const ALL = Object.keys(FILES) as Pack[];
export const HOME: readonly Pack[] = ["core"];
/** What can sound with no warning in a scene (core/nav.ts) or in what opens over one: what is heard first comes first. Anything else is
 *  asked for by the first cue that names it (`lead`). */
export const NEEDS: Partial<Record<string, readonly Pack[]>> = {
  wheel: ["core", "wheel", "spin", "show", "prize"],
  room: ["core", "room", "wheel", "spin", "show", "prize", "chest"],
  reels: ["core", "reels", "spin", "show", "prize"],
  sapper: ["core", "sapper", "show", "prize"],
  chest: ["core", "chest", "show", "prize", "room"],
  streak: ["core", "prize"],
};
const packOf = {} as Record<Sfx | Bed, Pack>;
for (const p of ALL) for (const name of parts[p]) packOf[name as Sfx] = p;

/** A part that can be played: where its time 0 is, by which column of places.json it is read. */
export interface Open { buffer: AudioBuffer; zero: number; column: 0 | 3 }

export class Bank {
  private open = new Map<Pack, Open>();
  private raw = new Map<Pack, Raw>();
  /** when a part was asked for last outside the places that need it, ms */
  private asked = new Map<Pack, number>();
  /** what did not come: how many times in a row, and not asked for again before this, ms */
  private missed = new Map<Pack, { times: number; until: number }>();
  private scene = "home";
  private over = "";
  private needed = HOME;
  private busy = false;
  private off = -Infinity;
  /** the parts no place needs yet may be downloaded too (after the first tune) */
  ahead = false;

  constructor(private readonly on: () => boolean, private readonly ctx: () => AudioContext | null, private readonly came: () => void, private readonly spinning: () => boolean = () => false) {}

  /** The part `name` is in. One that is not here is on its way from now on. */
  find(name: Sfx | Bed): Open | null {
    if (!this.on()) return null;
    const p = packOf[name], o = this.open.get(p);
    this.asked.set(p, performance.now());
    if (!o) void this.fill();
    return o ?? null;
  }
  /** The player is on his way into a scene, or something with sounds of its own opens over it (`over`; "": it has closed). */
  need(where: string, over: boolean): void {
    // (what he leaves may still ring, and he may turn back at once)
    const now = performance.now();
    if (this.on()) for (const p of this.needed) this.asked.set(p, now);
    if (over) this.over = where;
    else this.scene = where;
    const scene = NEEDS[this.scene] ?? HOME, sheet = NEEDS[this.over];
    this.needed = sheet ? [...new Set([...scene, ...sheet])] : scene;
    void this.fill();
  }
  /** Now and then: what is missing is asked for again, what nobody needs any more goes. `now`: without waiting (the page is left). */
  look(now = false): void {
    if (!this.on()) {
      // (a switch turned off and on again at once finds everything in its place)
      if (now || performance.now() - this.off > K.keep) {
        this.open.clear();
        this.asked.clear();
      }
      return void this.fill();
    }
    if (now) this.asked.clear();
    for (const p of this.open.keys()) if (!this.wants(p)) this.open.delete(p);
    void this.fill();
  }
  /** The effects have been turned off: soon nothing is held decoded. */
  left(): void {
    this.off = performance.now();
    // A brief mute must not evict the previous screen on the next sweep. Keep only what was
    // already decoded, with its original expiry. Never restart an unfulfilled cue on unmute.
    for (const p of this.asked.keys()) if (!this.open.has(p)) this.asked.delete(p);
  }
  private wants(p: Pack): boolean {
    return performance.now() - (this.asked.get(p) ?? -Infinity) < K.grace || this.needed.includes(p);
  }
  private due(p: Pack): boolean {
    return performance.now() >= (this.missed.get(p)?.until ?? 0);
  }
  /** One after another, the most urgent first: what is needed now, then the files of the rest. */
  async fill(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let p = this.next(); p; p = this.next()) {
        try {
          await load(FILES[p], (data, aac) => this.read(p!, { data, aac }), { raw: this.raw.get(p) });
          this.missed.delete(p);
        } catch (e) {
          // every next try comes twice as late: a phone that cannot play a file must not download it every second
          const times = this.missed.get(p)?.times ?? 0;
          this.missed.set(p, { times: times + 1, until: performance.now() + Math.min(K.retryMax, K.again * 2 ** times) });
          this.raw.delete(p);
          console.warn("sound:", p, e);
        }
        if (this.open.has(p)) this.came();
      }
    } finally {
      this.busy = false;
    }
  }
  private next(): Pack | undefined {
    // (the switch is in the profile: turned on there, it is heard at once)
    if (!this.on()) return this.scene === "profile" && !this.raw.has("core") && this.due("core") ? "core" : undefined;
    for (const p of this.needed) if (!this.open.has(p) && this.due(p)) return p;
    for (const p of ALL) if (!this.open.has(p) && this.wants(p) && this.due(p)) return p;
    // Defer speculative prefetch of other games' packs while reels/wheel are actively spinning.
    if (this.ahead && !this.spinning()) for (const p of ALL) if (!this.raw.has(p) && this.due(p)) return p;
    return undefined;
  }
  private async read(p: Pack, raw: Raw): Promise<true | undefined> {
    const wanted = (): boolean => this.on() && this.wants(p);
    this.raw.set(p, raw);
    if (!wanted()) return undefined;
    // The decoder takes ownership of the bytes it receives.
    const buffer = await decode(this.ctx(), raw.data.slice(0), true);
    if (wanted()) this.open.set(p, { buffer, zero: zero(buffer), column: raw.aac ? 3 : 0 });
    return true;
  }
}

/** where a sound begins in its part, s */
export const placeOf = (name: Sfx | Bed, o: Open): number => o.zero + places[name][o.column];
