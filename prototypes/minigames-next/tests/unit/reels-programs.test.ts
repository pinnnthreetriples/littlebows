// The reels' shaders compiled ahead (games/reels/programs.ts): nothing that waits for the driver is asked, nothing is done where the browser cannot tell that they are ready, and nothing of it stays.
import { beforeEach, expect, it, vi } from "vitest";

const COMPLETION = 0x91b1;
const h = vi.hoisted(() => ({ renderer: {} as unknown, frames: 0, frame: (): void => undefined }));
vi.mock("../../src/core/app", () => ({ app: { get renderer() { return h.renderer; } } }));
vi.mock("../../src/core/loop", () => ({ nextFrame: async () => (h.frames++, h.frame()) }));
// Pixi asks the page's own WebGL how exact its shaders may be
vi.mock("pixi.js", () => ({ GlProgram: { from: (o: object) => ({ ...o }) } }));

/** a gl that writes down every call; its programs are ready once `ready` says so */
function fake(extension = true) {
  const log: string[] = [], alive = new Set<object>(), sources: string[] = [], s = { ready: false, lost: false };
  const make = (kind: string) => () => {
    const o = { kind };
    alive.add(o);
    return o;
  };
  const known: Record<string, unknown> = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3,
    createProgram: make("program"), createShader: make("shader"), deleteProgram: (o: object) => alive.delete(o), deleteShader: (o: object) => alive.delete(o),
    shaderSource: (_: object, text: string) => sources.push(text), compileShader: () => undefined, attachShader: () => undefined, linkProgram: () => undefined,
    isContextLost: () => s.lost, getExtension: () => (extension ? { COMPLETION_STATUS_KHR: COMPLETION } : null),
    getProgramParameter: (_: object, what: number) => (log.push(`ask ${what}`), s.ready),
  };
  const gl = new Proxy(known, {
    get: (t, k: string) => {
      if (!(k in t)) throw new Error(`gl.${k} is not one of the calls that never wait`);
      const f = t[k];
      return typeof f === "function" ? (...a: unknown[]) => (log.push(k), (f as (...a: unknown[]) => unknown)(...a)) : f;
    },
  });
  return { gl, log, alive, sources, s };
}
const use = (gl: unknown, webGLVersion = 2): void => void (h.renderer = { gl, context: { webGLVersion } });
const load = async () => {
  const m = await import("../../src/games/reels/programs");
  return { ...m, old: m.program("old", "in old", "out old"), young: m.program("young", "#version 300 es\nin", "#version 300 es\nout") };
};
beforeEach(() => {
  vi.resetModules();
  h.frames = 0;
  h.frame = () => undefined;
});

it("issues one a frame, asks only whether they are done, and lets each go then", async () => {
  const f = fake(), { programsAhead } = await load();
  use(f.gl);
  const linked: number[] = [];
  h.frame = () => {
    linked.push(f.log.filter((c) => c === "linkProgram").length);
    f.s.ready = h.frames >= 5;
  };
  await programsAhead();
  expect(linked).toEqual([1, 2, 2, 2, 2]);
  expect(new Set(f.log.filter((c) => c.startsWith("ask")))).toEqual(new Set([`ask ${COMPLETION}`]));
  expect(f.alive.size, "shaders and programs left").toBe(0);
});

it("compiles the sources Pixi will get, all in the language it links once", async () => {
  const f = fake(), { programsAhead, old, young } = await load();
  use(f.gl);
  f.s.ready = true;
  await programsAhead();
  expect(f.sources).toEqual([old().vertex, old().fragment, young().vertex, young().fragment]);
  for (const p of [old(), young()]) expect(p.fragment!.match(/#version 300 es/g)).toHaveLength(1);
});

it("does it once a page", async () => {
  const f = fake(), { programsAhead } = await load();
  use(f.gl);
  f.s.ready = true;
  await programsAhead();
  await programsAhead();
  expect(f.log.filter((c) => c === "linkProgram")).toHaveLength(2);
});

it.each([["no extension", () => use(fake(false).gl)], ["WebGL1", () => use(fake().gl, 1)], ["WebGPU", () => (h.renderer = {})]])("does nothing with %s", async (_, set) => {
  const { programsAhead } = await load();
  set();
  await programsAhead();
  expect(h.frames).toBe(0);
});

it("WebGL1 keeps the old language", async () => {
  const { old } = await load();
  use(fake().gl, 1);
  expect(old().fragment).toBe("out old");
});

it("stops when the context is lost", async () => {
  const f = fake(), { programsAhead } = await load();
  use(f.gl);
  h.frame = () => void (f.s.lost = h.frames >= 3);
  await programsAhead();
  expect(h.frames).toBe(3);
});
