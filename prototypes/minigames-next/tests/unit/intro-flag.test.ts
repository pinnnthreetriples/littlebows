// The tutorial's «done» flag: the device's storage first, then Telegram's CloudStorage (with a wait that gives up), and no
// storage ever makes it throw.
import { describe, expect, it } from "vitest";
import { CLOUD, KEY, introFlag, type Backing } from "../../src/services/introFlag";

const mem = () => {
  const m = new Map<string, string>();
  return { m, store: { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v) } };
};

describe("intro flag", () => {
  it("is not done on a fresh device, done after mark, in both storages", async () => {
    const l = mem(), c = mem();
    const f = introFlag({ local: l.store, cloud: { get: async (k) => c.store.get(k), set: c.store.set } });
    expect(await f.done()).toBe(false);
    f.mark();
    expect(l.m.get(KEY)).toBe("1");
    expect(c.m.get(CLOUD)).toBe("1");
    expect(await f.done()).toBe(true);
  });
  it("«Сапёр»'s flag has its own names: the home's tutorial does not count for it", async () => {
    const l = mem(), c = mem(), cloud = { get: async (k: string) => c.store.get(k), set: c.store.set };
    introFlag({ local: l.store, cloud }).mark();
    const sapper = introFlag({ local: l.store, cloud }, undefined, { local: "lbSapperIntro.done", cloud: "lbSapperIntro" });
    expect(await sapper.done()).toBe(false);
    sapper.mark();
    expect([l.m.get("lbSapperIntro.done"), c.m.get("lbSapperIntro")]).toEqual(["1", "1"]);
    expect(await sapper.done()).toBe(true);
  });

  it("a new device takes the flag from the cloud and keeps it locally", async () => {
    const l = mem();
    const f = introFlag({ local: l.store, cloud: { get: async () => "1", set: () => undefined } });
    expect(await f.done()).toBe(true);
    expect(l.m.get(KEY)).toBe("1");
  });

  it("a cloud that never answers does not hold the start longer than the wait", async () => {
    const f = introFlag({ local: mem().store, cloud: { get: () => new Promise(() => undefined), set: () => undefined } }, 20);
    expect(await f.done()).toBe(false);
  });

  it("storages that throw or are missing never throw", async () => {
    const boom = { get: () => { throw new Error("off"); }, set: () => { throw new Error("off"); } };
    const f = introFlag({ local: boom, cloud: { get: () => Promise.reject(new Error("x")), set: () => { throw new Error("x"); } } });
    expect(await f.done()).toBe(false);
    expect(() => f.mark()).not.toThrow();
    const none: Backing = { local: null, cloud: null };
    expect(await introFlag(none).done()).toBe(false);
    expect(() => introFlag(none).mark()).not.toThrow();
  });
});
