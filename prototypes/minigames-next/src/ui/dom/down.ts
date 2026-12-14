// "No connection": the game does not start without the server's numbers (it never shows guessed ones). The screen
// waits for a tap on RETRY, and tries by itself every 5 s and when the phone comes back online.
import { shellLook } from "../../design/parts/shell";
import { ApiError } from "../../services/api";
import { button, ui } from "./sheet";
import { el, tk } from "./parts";
import { installDomStyles } from "./styles";

/** Runs `job` until it succeeds; while it fails, the screen says why and offers to retry. */
export async function untilUp<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (first) {
    installDomStyles();
    const screen = el("section", "dm-screen dm-down");
    screen.style.cssText = "display:grid;place-content:center;gap:16px;text-align:center;padding:24px;background:radial-gradient(circle at 50% 35%,var(--c-violet9),var(--c-violet14) 70%)";
    const h = el("h1", "", tk("net.down"));
    h.style.cssText = "margin:0;font:var(--fw-screen-title) var(--fs-screen-title)/var(--lh-screen-title) var(--ff-display);color:var(--c-gold5)";
    const p = el("p");
    p.style.cssText = "margin:0 auto;max-inline-size:300px;opacity:.85";
    const b = button(tk("net.retry"), "gold");
    screen.append(h, p, b);
    ui().appendChild(screen);
    let err: unknown = first;
    return await new Promise<T>((resolve) => {
      let busy = false;
      const say = () => (p.textContent = err instanceof ApiError && err.status ? err.message : tk("net.check"));
      const go = async () => {
        if (busy) return;
        busy = true;
        b.disabled = true;
        try {
          const v = await job();
          clearInterval(timer);
          removeEventListener("online", go);
          screen.remove();
          resolve(v);
        } catch (e) {
          err = e;
          say();
        } finally {
          busy = false;
          b.disabled = false;
        }
      };
      say();
      b.addEventListener("click", () => void go());
      const timer = setInterval(() => void go(), shellLook.down.retryMs);
      addEventListener("online", go);
    });
  }
}
