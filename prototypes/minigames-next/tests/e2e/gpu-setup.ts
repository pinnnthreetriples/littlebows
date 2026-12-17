// Once per run: says which renderer the test browser draws with (the real GPU, not SwiftShader; see tools/gl.mjs).
import { chromium, type FullConfig } from "@playwright/test";
// @ts-expect-error a plain .mjs module shared with the film scripts
import { GL_ARGS, printRenderer } from "../../tools/gl.mjs";

export default async function setup(_c: FullConfig): Promise<void> {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined, args: GL_ARGS });
  const p = await b.newPage();
  await p.setContent("<canvas></canvas>");
  await printRenderer(p);
  await b.close();
}
