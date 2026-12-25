// `--shard=n/m` by time, not by number: Playwright gives every machine as many tests as the next one, and on 2026-12-24 one
// worked 5.6 minutes and another 17.9. Here the longest test goes to the machine with the least to do, then the next longest.
// The seconds are those of a CI run (seconds.json; `node tools/test-seconds.mjs <run>` writes them anew). They only decide the
// machine: a new test counts as a middling one, and one that is gone is passed over. Every machine deals out the same
// list in the same way, so each test has exactly one.
import type { FullConfig, Reporter, Suite, TestCase, TestRun } from "@playwright/test/reporter";
import { readFileSync } from "node:fs";

/** Only the first machine has the demo (demo.ts), ready before its tests: ci.yml `game-bot` knows it by the same number. Should the
 *  tests that need it grow over what one machine does, give it to one more. */
const WITH_DEMO = 1;
/** What the getting ready of it takes, in seconds of the tests that could have gone meanwhile (eight at once). */
const DEMO_READY = 100;

/** The machine (from 0) of each name; those in `demo` need the demo. */
export function deal(names: readonly string[], seconds: Readonly<Record<string, number>>, machines: number, demo: ReadonlySet<string> = new Set()): Map<string, number> {
  const known = Object.values(seconds).sort((a, b) => a - b), middling = known[known.length >> 1] ?? 1;
  const cost = (n: string): number => seconds[n] ?? middling;
  const load = Array.from<unknown, number>({ length: machines }, (_, m) => (demo.size && m < WITH_DEMO ? DEMO_READY : 0)), out = new Map<string, number>();
  for (const n of [...names].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1))) {
    const able = demo.has(n) ? load.slice(0, WITH_DEMO) : load, least = able.indexOf(Math.min(...able));
    load[least] += cost(n);
    out.set(n, least);
  }
  return out;
}

/** How long each test took on CI, by its name. */
export const seconds = JSON.parse(readFileSync(new URL("./seconds.json", import.meta.url), "utf8")) as Record<string, number>;

/** The tests that take from `from` to `to` seconds, as Playwright's `grep` sees them: the whole name, then the marks. */
export const lasting = (from: number, to = Infinity): RegExp => {
  const names = Object.keys(seconds).filter((n) => seconds[n]! >= from && seconds[n]! < to);
  // with no names it finds none, and not all
  return new RegExp(`(?:^| )(?:${names.map((n) => n.replaceAll(" › ", " ").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") || "(?!)"})(?: @|$)`);
};

/** «file.spec.ts › title» (Playwright lets no two tests have one); no line in it, that changes with every edit above the test. */
const nameOf = (t: TestCase): string => t.titlePath().slice(2).join(" › ");

export default class Deal implements Reporter {
  async preprocess({ config, suite, testRun }: { config: FullConfig; suite: Suite; testRun: TestRun }): Promise<void> {
    if (!config.shard) return;
    const tests = suite.allTests(), demo = new Set(tests.filter((t) => t.tags.includes("@demo")).map(nameOf));
    const machine = deal(tests.map(nameOf), seconds, config.shard.total, demo);
    testRun.skipSharding();
    let left = 0;
    for (const t of tests) {
      if (machine.get(nameOf(t)) === config.shard.current - 1) left++;
      else testRun.exclude(t);
    }
    // Playwright counts the tests before this deal: a machine left with none would be green
    if (!left) throw new Error(`no test for machine ${config.shard.current} of ${config.shard.total}`);
  }

  printsToStdio(): boolean {
    return false;
  }
}
