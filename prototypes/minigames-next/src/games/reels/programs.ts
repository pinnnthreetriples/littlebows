// The reels' own shaders, compiled while their pictures are on the way. Pixi asks for a program's result right after `linkProgram`, so the page stood still until the driver was done: 0.5 s in all on the way in
// (2026-12-25), and Pixi has no call that compiles ahead. Here the very same sources are compiled first and nobody waits for them; the browser keeps what came of it, and Pixi's own compiling finds it there.
import { GlProgram, type WebGLRenderer } from "pixi.js";
import { app } from "../../core/app";
import { nextFrame } from "../../core/loop";

const all: (() => GlProgram)[] = [];
/** The renderer's WebGL2 (null: an old phone's WebGL1, or WebGPU). */
const gl2 = (): WebGL2RenderingContext | null => {
  const { gl, context } = app.renderer as Partial<WebGLRenderer>;
  return gl && context?.webGLVersion === 2 ? gl : null; // not-look: its version
};
/** A shader of the reels, made when it is first asked for. One that names no version is given the newest: Pixi links a program of the old language twice, to put its attributes in order. */
export function program(name: string, vertex: string, fragment: string): () => GlProgram {
  let made: GlProgram | null = null;
  const get = (): GlProgram => (made ??= GlProgram.from({ vertex, fragment: fragment.startsWith("#version") || !gl2() ? fragment : `#version 300 es\n${fragment}`, name })); // not-look: the language of shaders
  all.push(get);
  return get;
}

/** The same calls as Pixi's own, without its question. */
function link(gl: WebGL2RenderingContext, { vertex, fragment }: GlProgram): WebGLProgram {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source!);
    gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s); // it goes with its program
  }
  gl.linkProgram(p);
  return p;
}

let asked = false;
/** Once a page, one a frame: the home still moves. Without the extension nothing tells whether they are done without waiting for them: then Pixi compiles them as it always did. */
export async function programsAhead(): Promise<void> {
  const gl = gl2(), ext = gl?.getExtension("KHR_parallel_shader_compile");
  if (asked || !gl || !ext) return;
  asked = true;
  const todo = [...all];
  let left: WebGLProgram[] = [];
  // (a lost context has taken them with it, and answers nothing)
  while ((todo.length || left.length) && !gl.isContextLost()) {
    const get = todo.shift();
    if (get) left.push(link(gl, get()));
    await nextFrame();
    left = left.filter((p) => {
      if (!gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) return true;
      gl.deleteProgram(p);
      return false;
    });
  }
}
