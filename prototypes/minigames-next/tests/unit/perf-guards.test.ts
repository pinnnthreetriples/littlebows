// Regression guards for runtime smoothness:
// 1. PeekTease reuses PeekFilm containers in place when tease previews refresh instead of destroy/new churn.
// 2. Atlas skips dirty-rect queueing on off-GPU pages (preventing redundant 100+ texSubImage2D floods after initial upload).
// 3. Audio defers non-urgent music segment decodes while a spin is active (`under("spin")`) when >2s remain buffered.
import { Container, Sprite, Texture } from "pixi.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Piece } from "../../src/ui/pixi/peekFilm";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PeekTease film pooling", () => {
  it("reuses PeekFilm instances in place across piece updates and destroys them on clear", async () => {
    vi.resetModules();
    let created = 0, destroyed = 0, swapped = 0, cleared = 0;
    class FakeFilm extends Container {
      shown: Piece | null;
      constructor(readonly size: number, p: Piece | null) {
        super();
        created++;
        this.shown = p;
      }
      set piece(p: Piece) {
        swapped++;
        this.shown = p;
      }
      clear(): void {
        cleared++;
        this.shown = null;
      }
      override destroy(): void {
        destroyed++;
        super.destroy();
      }
      static warm(): void {}
    }
    vi.doMock("../../src/core/quality", () => ({ settings: () => ({ particles: 1 }) }));
    vi.doMock("../../src/core/assets", () => ({ tex: () => Texture.WHITE }));
    vi.doMock("../../src/games/reels/parts", () => ({ spr: () => new Sprite() }));
    vi.doMock("../../src/ui/pixi/peekFilm", () => ({ PeekFilm: FakeFilm }));

    const { PeekTease } = await import("../../src/games/reels/peekTease");
    const { Emitter } = await import("../../src/fx/particles");
    const tease = new PeekTease(new Emitter(true, true));
    tease.place(200);
    const piece = (): Piece => ({ frames: [Texture.WHITE], jumps: new Uint8Array([0]), duration: 2 });

    tease.setPieces([piece(), piece(), piece()]);
    expect([created, swapped, cleared, destroyed]).toEqual([3, 0, 0, 0]);

    // Clearing detaches films into pool immediately (badge shown, zero destroy) and re-binding reuses them in place.
    tease.clearSlot(1);
    expect([created, swapped, cleared, destroyed]).toEqual([3, 0, 1, 0]);
    expect(tease.body.children[1].children).toHaveLength(1); // only badge remains

    tease.setPieces([piece(), piece(), piece()]);
    expect([created, swapped, cleared, destroyed]).toEqual([3, 3, 1, 0]);
    expect(tease.body.children[1].children).toHaveLength(2); // pooled film re-attached

    // Empty sample parks all 3 films in pool; tearing down body destroys all pooled films.
    tease.setPieces([]);
    expect([created, swapped, cleared, destroyed]).toEqual([3, 3, 4, 0]);
    tease.body.destroy({ children: true });
    expect(destroyed).toBe(3);
  });
});

describe("atlas off-GPU dirty-rect skipping", () => {
  it("does not re-upload pieces painted before the page first reaches the GPU", async () => {
    vi.resetModules();
    let drawCb: (() => void) | null = null;
    const subCalls: { x: number; y: number; w: number; h: number }[] = [];
    let mipCalls = 0;
    const gpuMap = new WeakMap<object, Record<number, { texture: object }>>();

    class FakeWebGL2 {
      TEXTURE_2D = 1;
      RGBA = 2;
      UNSIGNED_BYTE = 3;
      UNPACK_PREMULTIPLY_ALPHA_WEBGL = 4;
      UNPACK_SKIP_PIXELS = 5;
      UNPACK_SKIP_ROWS = 6;
      bindTexture() {}
      pixelStorei() {}
      texSubImage2D(_t: number, _l: number, x: number, y: number, w: number, h: number) {
        subCalls.push({ x, y, w, h });
      }
      generateMipmap() { mipCalls++; }
    }
    const gl = new FakeWebGL2();
    vi.stubGlobal("WebGL2RenderingContext", FakeWebGL2);
    const ctx2d = {
      imageSmoothingQuality: "high",
      save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, scale() {},
    };
    vi.stubGlobal("document", {
      createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }),
    });
    vi.doMock("../../src/core/loop", () => ({
      beforeDraw: (fn: () => void) => { drawCb = fn; },
    }));
    vi.doMock("../../src/core/app", () => ({
      app: {
        renderer: {
          uid: 1,
          gl,
          texture: { _activateLocation() {}, _setBoundTexture() {} },
        },
      },
    }));

    const { atlasPiece } = await import("../../src/ui/pixi/atlas");
    // Paint 12 pieces while the atlas page is NOT yet on the GPU.
    let firstTex!: Texture;
    for (let i = 0; i < 12; i++) firstTex = atlasPiece(20, 20, () => {});
    // Simulate Pixi uploading the whole page on first render.
    (firstTex.source as unknown as { _gpuData: Record<number, { texture: object }> })._gpuData = { 1: { texture: {} } };
    void gpuMap;
    drawCb!();
    expect(subCalls).toHaveLength(0);
    expect(mipCalls).toBe(0);

    // Painting 6 compact pieces AFTER the page is on GPU coalesces into 1 sub-upload + 1 mipmap.
    for (let i = 0; i < 6; i++) atlasPiece(20, 20, () => {});
    drawCb!();
    expect(subCalls).toHaveLength(1);
    expect(mipCalls).toBe(1);
  });
});

describe("audio spin-gating", () => {
  it("defers non-urgent music segment decode while spinning and resumes once rest returns", async () => {
    vi.resetModules();
    let t = 1, spinning = false, decodes = 0;
    const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
    const node = () => ({ gain: param(), connect(to: unknown) { return to; }, disconnect() {}, start() {}, stop() {}, onended: null });
    const ctx = {
      get currentTime() { return t; },
      state: "running",
      sampleRate: 44100,
      createGain: node,
      createBufferSource: node,
      decodeAudioData: async () => {
        decodes++;
        return { duration: 9, sampleRate: 1, getChannelData: () => [1] };
      },
    };
    vi.stubGlobal("document", { createElement: () => ({ canPlayType: () => "" }) });
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      arrayBuffer: async () => {
        const b = new ArrayBuffer(128);
        b.slice = () => new ArrayBuffer(8);
        return b;
      },
    }));

    const { Tunes } = await import("../../src/audio/tunes");
    const out = node() as unknown as GainNode;
    const tunes = new Tunes(() => true, () => ctx as unknown as AudioContext, () => out, () => spinning);
    await tunes.start();
    expect(decodes).toBe(1); // initial piece 0

    // At t = 4s: next segment starts at ~9s (5s left <= lead 6s, but > SPIN_SAFE 2s).
    // While spinning, non-urgent decode must wait!
    spinning = true;
    t = 4;
    tunes.turn();
    await new Promise<void>((r) => setImmediate(r));
    expect(decodes).toBe(1);

    // Once the spin ends, turn() decodes the next segment immediately.
    spinning = false;
    tunes.turn();
    await new Promise<void>((r) => setImmediate(r));
    expect(decodes).toBe(2);
  });
});
