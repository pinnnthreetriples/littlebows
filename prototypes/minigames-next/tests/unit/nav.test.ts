// The shared scene change (core/nav.ts). Audit 2026-12-21: the profile and the home were on the screen together (a
// cross-fade showed the wheel through the profile's cards and dimmed the page under both), and a Back pressed while a
// scene was changing was lost. Time here is GSAP's own, stepped by hand: every moment of the change is looked at.
import gsap from "gsap";
import { Container } from "pixi.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layers } from "../../src/core/app";
import * as nav from "../../src/core/nav";
import type { Scene, Show } from "../../src/core/nav";

// the page's history (nav.ts keeps one entry over the first scene for the browser's Back)
vi.hoisted(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  const h: { state: unknown; pushState(s: unknown): void; back(): void } = {
    state: null,
    pushState(s) { h.state = s; },
    back() { h.state = null; },
  };
  g.history = h;
  g.addEventListener = () => undefined;
});
vi.mock("../../src/core/app", async () => {
  const { Container: C } = await import("pixi.js");
  return { layers: { scene: new C() } };
});
vi.mock("../../src/core/telemetry", () => ({ setScene: () => undefined }));
vi.mock("../../src/core/telegram", () => ({ backButton: () => undefined, haptic: () => undefined }));
const music = vi.hoisted(() => [] as string[]);
const sounds = vi.hoisted(() => [] as string[]);
const heard = vi.hoisted(() => ({ at: "home" }));
vi.mock("../../src/core/sound", () => ({ sfx: () => undefined, musicAt: (w: string) => void music.push(`at ${w}`), endShow: () => void music.push("show over"), soundFor: (w: string) => {
  const was = heard.at;
  sounds.push((heard.at = w));
  return was;
} }));
vi.mock("../../src/core/loop", () => ({ nextFrame: () => Promise.resolve(), setRenderPaused: () => undefined }));
vi.mock("../../src/core/assets", () => ({ upload: () => Promise.resolve() }));
vi.mock("../../src/core/viewport", () => ({ layout: () => ({ width: 390, height: 844 }) }));

const scene = layers.scene;

/** a Pixi scene; `outro` (its own way out) only when a test holds the change open */
function make(id: string, outro?: () => Show | null): Scene & { root: Container } {
  return { id, root: new Container({ label: id }), enter: () => undefined, leave: () => undefined, outro };
}
const flush = () => new Promise<void>((r) => setTimeout(r, 0));
/** steps GSAP's clock 10 ms at a time until `p` is done (at most `s` seconds), calling `look` at every step */
async function play(p: Promise<unknown>, look: () => void = () => undefined, s = 3): Promise<void> {
  let done = false;
  void p.then(() => (done = true));
  const tl = gsap.globalTimeline;
  for (let t = 0; t < s && !done; t += 0.01) {
    await flush();
    tl.time(tl.time() + 0.01);
    look();
  }
  await flush();
  expect(done).toBe(true);
}
/** a change the test ends when it wants (its `end`), as the room's own way home is */
function held(): { show: Show; end: () => void } {
  let end = () => undefined as void;
  const gate = new Promise<void>((r) => (end = r));
  return { show: () => gate, end };
}
/** the scenes the GPU draws now (the cover not counted) */
const drawn = (): string[] => scene.children.filter((c) => c.label !== "navVeil" && c.visible && c.renderable && c.alpha > 0).map((c) => c.label);

beforeEach(() => {
  scene.removeChildren();
  gsap.globalTimeline.pause();
});
afterEach(() => void gsap.globalTimeline.clear());

describe("the first scene", () => {
  it("stands whole at once, no fade and no settle under the loading screen", async () => {
    const home = make("home");
    nav.register(home);
    // GSAP's clock does not move here: a tween would never end
    await nav.root("home");
    const r = home.root;
    expect([r.visible, r.renderable, r.alpha, r.scale.x, r.x, r.y]).toEqual([true, true, 1, 1, 0, 0]);
  });
});

describe("the shared scene change", () => {
  it("never shows two scenes at once; the old one stands still until it is covered", async () => {
    const home = make("home"), profile = make("profile");
    nav.register(home);
    nav.register(profile);
    await play(nav.root("home"));
    const seen = new Set<string>(), homeAlpha = new Set<number>();
    let most = 0;
    await play(nav.go("profile"), () => {
      const d = drawn();
      most = Math.max(most, d.length);
      seen.add(d.join("+"));
      if (home.root.visible) homeAlpha.add(home.root.alpha);
    });
    expect(most).toBe(1);
    expect([...seen].filter(Boolean)).toEqual(["home", "profile"]);
    expect([...homeAlpha]).toEqual([1]);
    // at rest: the profile whole, the home put away, the cover gone
    expect(drawn()).toEqual(["profile"]);
    expect([profile.root.alpha, profile.root.scale.x, profile.root.x, profile.root.y]).toEqual([1, 1, 0, 0]);
    expect(scene.children.find((c) => c.label === "navVeil")?.visible).toBe(false);
    // and the way back is the same
    most = 0;
    nav.back();
    await play(new Promise<void>((r) => {
      const wait = () => (nav.navBusy() ? setTimeout(wait, 0) : r());
      setTimeout(wait, 0);
    }), () => void (most = Math.max(most, drawn().length)));
    expect(most).toBe(1);
    expect(nav.activeScene()?.id).toBe("home");
    expect(drawn()).toEqual(["home"]);
  });
});

describe("a way that breaks off", () => {
  it("still ends in its scene: seen, alone and hearing taps; who asked is told", async () => {
    const home = make("home"), room = make("room");
    nav.register(home);
    nav.register(room);
    await play(nav.root("home"));
    const why = new Error("no pictures");
    const way: Show = async (_, to) => {
      if (to) to.alpha = 0;
      throw why;
    };
    await expect(nav.go("room", undefined, way)).rejects.toBe(why);
    expect(drawn()).toEqual(["room"]);
    expect(room.root.interactiveChildren).toBe(true);
    await play(nav.go("home"));
    expect(drawn()).toEqual(["home"]);
    expect(home.root.interactiveChildren).toBe(true);
  });
});

describe("a way in whose pictures do not come", () => {
  it("leaves him where he was: seen, heard, no step back of it; the next try goes in", async () => {
    const home = make("home"), why = new Error("no pictures");
    let here = false;
    const game: Scene = { ...make("game"), prepare: () => (here ? Promise.resolve() : Promise.reject(why)) };
    nav.register(home);
    nav.register(game);
    await play(nav.root("home"));
    await expect(nav.go("game")).rejects.toBe(why);
    expect(drawn()).toEqual(["home"]);
    expect(home.root.interactiveChildren).toBe(true);
    expect([nav.depth(), nav.activeScene()?.id, nav.navBusy()]).toEqual([1, "home", false]);
    here = true;
    await play(nav.go("game"));
    expect(drawn()).toEqual(["game"]);
    expect(nav.depth()).toBe(2);
  });
});

describe("Back while a scene changes", () => {
  it("is taken once the change is done, not lost", async () => {
    nav.register(make("home"));
    nav.register(make("profile"));
    await play(nav.root("home"));
    const h = held();
    const going = nav.go("profile", undefined, h.show);
    await flush();
    expect(nav.navBusy()).toBe(true);
    nav.back();
    expect(nav.depth()).toBe(2);
    h.end();
    await going;
    await play(new Promise<void>((r) => {
      const wait = () => (nav.activeScene()?.id === "home" && !nav.navBusy() ? r() : setTimeout(wait, 0));
      wait();
    }));
    expect(nav.depth()).toBe(1);
  });

  it("is kept no more times than there are steps back: a later change is not undone by it", async () => {
    nav.register(make("home"));
    nav.register(make("profile"));
    await play(nav.root("home"));
    const h = held();
    const going = nav.go("profile", undefined, h.show);
    await flush();
    nav.back();
    nav.back();
    nav.back();
    h.end();
    await going;
    await play(new Promise<void>((r) => {
      const wait = () => (nav.activeScene()?.id === "home" && !nav.navBusy() ? r() : setTimeout(wait, 0));
      wait();
    }));
    expect(nav.depth()).toBe(1);
    // the next way in stays in
    await play(nav.go("profile"));
    await play(flush());
    expect(nav.depth()).toBe(2);
    expect(nav.activeScene()?.id).toBe("profile");
  });
});

describe("a way in asked while a scene changes", () => {
  const idle = (want: string) => new Promise<void>((r) => {
    const wait = () => (nav.activeScene()?.id === want && !nav.navBusy() ? r() : setTimeout(wait, 0));
    wait();
  });

  it("goes once the change is done (a tap on the avatar during a way home is not lost)", async () => {
    for (const id of ["home", "profile", "staking"]) nav.register(make(id));
    await play(nav.root("home"));
    await play(nav.go("profile"));
    const h = held();
    const going = nav.go("staking", undefined, h.show);
    await flush();
    const asked = nav.go("home");
    h.end();
    await going;
    await play(Promise.all([asked, idle("home")]));
    expect(nav.depth()).toBe(4);
  });

  it("only the latest one goes; the caller of the one it replaced is let go", async () => {
    for (const id of ["home", "profile", "staking"]) nav.register(make(id));
    await play(nav.root("home"));
    const h = held();
    const going = nav.go("profile", undefined, h.show);
    await flush();
    let first = false;
    void nav.go("home").then(() => (first = true));
    const second = nav.go("staking");
    await flush();
    expect(first).toBe(true);
    h.end();
    await going;
    await play(Promise.all([second, idle("staking")]));
    expect(nav.depth()).toBe(3);
  });

  it("one that draws itself (the portal) is refused, as its caller expects", async () => {
    for (const id of ["home", "profile", "staking"]) nav.register(make(id));
    await play(nav.root("home"));
    const h = held(), portal = held();
    const going = nav.go("profile", undefined, h.show);
    await flush();
    let refused = false;
    void nav.go("staking", undefined, portal.show).then(() => (refused = true));
    await flush();
    expect(refused).toBe(true);
    h.end();
    await going;
    await play(flush());
    expect(nav.activeScene()?.id).toBe("profile");
  });
});

describe("the music", () => {
  it("is quieter in a room, and a show does not outlast its scene", async () => {
    const room = { ...make("softRoom"), softMusic: true };
    nav.register(make("musicHome"));
    nav.register(room);
    const start = nav.root("musicHome");
    await play(start);
    music.length = 0;
    await play(nav.go("softRoom"));
    expect(music).toEqual(["at room", "show over"]);
    music.length = 0;
    nav.back();
    await play(flush());
    await play(new Promise<void>((r) => gsap.delayedCall(1.5, r)));
    expect(music).toEqual(["at rest", "show over"]);
  });

  it("a scene's sounds are asked for before it is built, and the old one's again when it does not come", async () => {
    const order: string[] = [];
    nav.register(make("soundHome"));
    nav.register({ ...make("soundRoom"), prepare: async () => void order.push(...sounds, "built") });
    nav.register({ ...make("soundLost"), prepare: async () => { throw new Error("no net"); } });
    await play(nav.root("soundHome"));
    sounds.length = 0;
    await play(nav.go("soundRoom"));
    expect(order).toEqual(["soundRoom", "built"]);
    sounds.length = 0;
    await play(nav.go("soundLost").catch(() => undefined));
    expect(sounds).toEqual(["soundLost", "soundRoom"]);
    // the wheel's game is the home's own scene, with a place of its own: he is still in it
    heard.at = "wheel";
    await play(nav.go("soundLost").catch(() => undefined));
    expect(heard.at).toBe("wheel");
    await play(nav.ready("soundRoom"));
    expect(heard.at).toBe("wheel");
    await play(nav.ready("soundLost").catch(() => undefined));
    expect(heard.at).toBe("wheel");
  });
});
