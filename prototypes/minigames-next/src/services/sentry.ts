// Sentry in the page, a piece of its own (services/errors.ts fetches it): errors only (no tracing, no replay, no
// breadcrumbs), the smallest client (BrowserClient with the integrations it needs, not init()'s defaults). It sends to
// /report on this site, never to Sentry: the server checks and cleans every report and sends it on (webapp/tunnel.py);
// the page carries no Sentry key, only the placeholder DSN the server swaps for the real one. The Telegram sign-in goes
// along so the server can name the player by his anonymous ID; the server also sets the release.
import {
  BrowserClient,
  captureException,
  captureMessage,
  dedupeIntegration,
  defaultStackParser,
  getCurrentScope,
  globalHandlersIntegration,
  linkedErrorsIntegration,
  makeFetchTransport,
} from "@sentry/browser";
import { activeScene } from "../core/nav";
import { current } from "../core/quality";
import { apiUrl } from "./api";
import { authorization } from "./session";

/** webapp/tunnel.py PLACEHOLDER */
const PLACEHOLDER = "https://game@report.invalid/1";

interface Early {
  q: Event[];
  stop(): void;
}

let on = false;

export function start(): void {
  if (on) return;
  on = true;
  const client = new BrowserClient({
    dsn: PLACEHOLDER,
    tunnel: apiUrl("/report"),
    transport: makeFetchTransport,
    transportOptions: { headers: { Authorization: authorization() } },
    stackParser: defaultStackParser,
    integrations: [globalHandlersIntegration(), linkedErrorsIntegration(), dedupeIntegration()],
    // nothing about the player from the SDK itself (the server cleans every report all the same)
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    maxBreadcrumbs: 0,
    beforeSend(event) {
      event.tags = { ...event.tags, scene: activeScene()?.id ?? "boot", quality: current() };
      return event;
    },
  });
  getCurrentScope().setClient(client);
  client.init();
  // the errors before this moment: the early script stops keeping them, and they are sent now
  const early = (window as { __lbErr?: Early }).__lbErr;
  early?.stop();
  addEventListener("webglcontextlost", lost, true);
  for (const e of early?.q.splice(0) ?? []) replay(e);
}

function lost(): void {
  captureMessage("webglcontextlost", "warning");
}

function replay(e: Event): void {
  if (e.type === "webglcontextlost") lost();
  else if (e.type === "unhandledrejection") capture((e as PromiseRejectionEvent).reason);
  else if (e instanceof ErrorEvent) capture(e.error ?? new Error(e.message));
}

export function capture(e: unknown): void {
  captureException(e);
}
