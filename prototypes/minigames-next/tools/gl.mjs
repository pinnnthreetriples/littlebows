// The test browsers draw with the machine's GPU (Direct3D 11 through ANGLE): software WebGL (SwiftShader) is 5-15x
// slower and its long frames trip gsap's lag smoothing, so films catch the wrong moments. PW_SOFT=1 forces software
// for a machine without a usable GPU. Shared by playwright.config.ts and the film scripts in tools/.
export const GL_ARGS = process.env.PW_SOFT ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"];

/** Prints which renderer the page's WebGL really uses (once per run). */
export async function printRenderer(page) {
  const r = await page.evaluate(() => {
    const g = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
    const e = g?.getExtension("WEBGL_debug_renderer_info");
    return g && e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "no WebGL";
  });
  console.log("GPU: " + r);
  return r;
}
