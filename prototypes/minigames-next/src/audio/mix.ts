import { mixer as K } from "../design/parts/audioGraph";
import type { Sfx } from "./engine";

export const awards = ["award0", "award1", "award2", "award3", "award4"] as const;
export type Award = 0 | 1 | 2 | 3 | 4;
export type Bed = "wind" | "roll" | "ribbon" | "axle" | "gear" | "motor";
type Bus = keyof typeof K.bus;

// Each new sample must have a destination. The two user switches stay downstream.
const route = {
  hinge: "mechanics", felt: "ui", glow: "ambience",
  soft0: "ui", soft1: "ui", soft2: "ui", soft3: "ui",
  velvet0: "ui", velvet1: "ui", velvet2: "ui", velvet3: "ui",
  tap: "ui", deny: "ui", stamp: "ui", press: "ui", count: "ui", card0: "ui", card1: "ui",
  gem0: "ui", gem1: "ui", gem2: "ui", gem3: "ui",
  take: "rewards", money: "rewards", slam: "rewards", crown: "rewards", facet: "rewards",
  win1: "rewards", win2: "rewards", win3: "rewards", salvo: "rewards", chest: "rewards", line: "rewards",
  swing: "cinema", launch: "cinema", miss: "cinema", gone: "cinema", leaves: "cinema",
  tunnel: "cinema", arrive: "cinema", wand: "cinema", reveal: "cinema", blast: "cinema",
  tap0: "mechanics", tap1: "mechanics", tap2: "mechanics", stop: "mechanics", chestLand: "mechanics",
  stage1: "mechanics", stage2: "mechanics", turbo: "mechanics", lock: "mechanics", hat: "mechanics",
  clutch: "mechanics", tooth: "mechanics", brake: "mechanics", frame: "mechanics",
  latch0: "mechanics", latch1: "mechanics", latch2: "mechanics",
  tongue0: "mechanics", tongue1: "mechanics", tongue2: "mechanics", tongue3: "mechanics", tongue4: "mechanics",
  award0: "stingers", award1: "stingers", award2: "stingers", award3: "stingers", award4: "stingers",
  wind: "ambience", roll: "ambience", ribbon: "ambience", motor: "ambience", axle: "mechanics", gear: "mechanics",
} as const satisfies Record<Sfx | Bed, Bus>;

export function rank(stars: number, rarity: Award, videos = 0): Award {
  if (videos >= K.award.videos) return 4;
  if (!stars) return rarity;
  const [gift, large, grand, jackpot] = K.award.stars;
  return stars >= jackpot ? 4 : stars >= grand ? 3 : stars >= large ? 2 : stars >= gift ? 1 : 0;
}

function move(param: AudioParam, value: number, time: number, down: number, until: number): void {
  param.cancelScheduledValues(time);
  param.setTargetAtTime(value, time, down);
  if (until > time) param.setTargetAtTime(1, until, K.duck.up);
}

const takes = {
  soft0: ["soft0", "soft1", "soft2", "soft3"],
  velvet0: ["velvet0", "velvet1", "velvet2", "velvet3"],
  card0: ["card0", "card1"],
} as const;

export class Mix {
  private readonly previous = { soft0: -1, velvet0: -1, card0: -1 };
  variation(name: Sfx): Sfx {
    if (name !== "soft0" && name !== "velvet0" && name !== "card0") return name;
    const list = takes[name], last = this.previous[name];
    const next = (last + 1 + Math.floor(Math.random() * (last < 0 ? list.length : list.length - 1))) % list.length;
    this.previous[name] = next;
    return list[next];
  }

  private readonly bus = {} as Record<Bus, GainNode>;
  private readonly depth: Record<"mechanics" | "ambience" | "rewards" | "music", GainNode>;
  constructor(ctx: AudioContext, effects: GainNode, music: GainNode, musicDoor: GainNode) {
    this.depth = {
      music: ctx.createGain(), mechanics: ctx.createGain(), ambience: ctx.createGain(), rewards: ctx.createGain(),
    };
    music.connect(this.depth.music).connect(musicDoor);
    for (const key of Object.keys(K.bus) as Bus[]) {
      const channel = this.bus[key] = ctx.createGain();
      channel.gain.value = K.bus[key];
      if (key === "mechanics" || key === "ambience" || key === "rewards") {
        channel.connect(this.depth[key]).connect(effects);
      } else channel.connect(effects);
    }
  }
  output(name: Sfx | Bed): GainNode {
    return this.bus[route[name]];
  }
  /** A second fader per channel keeps the scene's own automation intact. */
  focus(at: number, duration = 0): void {
    const D = K.duck, until = at + duration * D.hold, speed = duration ? D.down : D.up;
    move(this.depth.music.gain, duration ? D.music : 1, at, speed, until);
    move(this.depth.mechanics.gain, duration ? D.mechanics : 1, at, speed, until);
    move(this.depth.ambience.gain, duration ? D.ambience : 1, at, speed, until);
    move(this.depth.rewards.gain, duration ? D.rewards : 1, at, speed, until);
  }
}
