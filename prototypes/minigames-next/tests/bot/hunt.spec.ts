// HUNT (temporary, removed before merge): a CPU profile of the home going idle, to see what holds the thread for seconds.
import { test } from "@playwright/test";
import { home, installTelegram, mockServer, openGame } from "./tg";

type Frame = { functionName: string; url: string; lineNumber: number; columnNumber: number };
type Node = { id: number; callFrame: Frame; children?: number[]; hitCount?: number };

test("profile: the idle home's long task", async ({ page }) => {
  await installTelegram(page);
  await mockServer(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 250 });
  await openGame(page);
  await cdp.send("Profiler.start");
  await home(page);
  await page.waitForTimeout(12_000);
  const { profile } = (await cdp.send("Profiler.stop")) as unknown as { profile: { nodes: Node[]; samples: number[]; timeDeltas: number[]; startTime: number } };
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const self = new Map<number, number>();
  // a sample's time is the delta to the NEXT sample
  for (let i = 0; i < profile.samples.length - 1; i++) self.set(profile.samples[i], (self.get(profile.samples[i]) ?? 0) + profile.timeDeltas[i + 1] / 1000);
  const key = (f: Frame) => `${f.functionName || "(anon)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}:${f.columnNumber + 1}`;
  const incl = new Map<string, number>(), selfK = new Map<string, number>();
  for (const [id, ms] of self) {
    const seen = new Set<string>();
    let at: number | undefined = id;
    selfK.set(key(byId.get(id)!.callFrame), (selfK.get(key(byId.get(id)!.callFrame)) ?? 0) + ms);
    while (at !== undefined) {
      const k = key(byId.get(at)!.callFrame);
      if (!seen.has(k)) incl.set(k, (incl.get(k) ?? 0) + ms), seen.add(k);
      at = parent.get(at);
    }
  }
  const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v)} ms  ${k}`).join("\n");
  console.log("HUNT inclusive\n" + top(incl, 70));
  console.log("HUNT self\n" + top(selfK, 40));
  // the longest single task: the stack under the sample run of the root that lasted longest
  let best = { from: 0, ms: 0 }, runFrom = 0, runMs = 0, t = 0;
  const idle = (id: number) => ["(idle)", "(program)", "(garbage collector)"].includes(byId.get(id)!.callFrame.functionName);
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i] / 1000;
    if (idle(profile.samples[i])) runMs = 0;
    else {
      if (runMs === 0) runFrom = i;
      runMs += (profile.timeDeltas[i + 1] ?? 0) / 1000;
      if (runMs > best.ms) best = { from: runFrom, ms: runMs };
    }
  }
  console.log(`HUNT longest busy run ${Math.round(best.ms)} ms from sample ${best.from}`);
});
