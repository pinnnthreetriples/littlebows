// The error reports (Sentry), in the bot's build only. @sentry/browser is a piece of its own (services/sentry.ts): nothing
// of it comes before the home. It is fetched once the home rests, when the server takes reports (its /api/state says
// `reports`: SENTRY_GAME_DSN is set, webapp/tunnel.py sends them on), or at once when the game stops on an error of its
// own. Until then the errors wait in window.__lbErr (src/boot/early.js).
type Reports = typeof import("./sentry");

const BOT = import.meta.env.MODE === "bot";
/** what the server said: null until /api/state came (a start that fails before it is reported all the same) */
let taken: boolean | null = null;
let loading: Promise<Reports | null> | null = null;

export function setReportsTaken(on: boolean): void {
  taken = on;
  if (on) return;
  // nothing will be sent: the early script stops keeping errors and lets go of those it kept (and of their targets)
  const early = (window as { __lbErr?: { q: Event[]; stop(): void } }).__lbErr;
  early?.stop();
  if (early) early.q.length = 0;
}

function load(): Promise<Reports | null> {
  // a piece that did not come, or a client that would not start: no reports this session, and nothing thrown
  loading ??= import("./sentry")
    .then((m) => {
      m.start();
      return m;
    })
    .catch(() => null);
  return loading;
}

/** Once the home rests. */
export function startReports(): void {
  if (BOT && taken === true) void load();
}

/** The game stopped on an error: it is sent at once (a server that takes none answers 404, and nothing is kept). */
export function report(e: unknown): void {
  if (BOT && taken !== false) void load().then((m) => m?.capture(e));
}
