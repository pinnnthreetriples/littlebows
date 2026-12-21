// The paid wheel by two numbers, on the tab «КОЛЕСО» above the prizes (the server's services/games/payout.py): the return (the
// stars a bought try gives back per star, the jackpot's share in it) and the share of bought tries that win anything. Three
// presets set both; either number can be set alone. The server then counts the weights for bought tries itself (the prizes and
// what the players see stay), so the line below says what really came out: weights are whole numbers.
import { editorLook } from "../../design/parts/editor";
import type { Pool } from "../../services/admin";
import { pct, two } from "./fmt";
import { infoRow, segments, tk } from "./kit";
import type { Column, Page } from "./page";

const E = editorLook.px;
const PRESETS = [{ id: "hard", text: "editor.payoutHard" }, { id: "balance", text: "editor.payoutBalance" }, { id: "generous", text: "editor.payoutGenerous" }] as const;
/** «none»: the wheel is set by hand, no preset is lit */
type Pick = (typeof PRESETS)[number]["id"] | "none";

export function payoutGroup(page: Page, col: Column, pool: Pool, err: string | null, set: (rtp: number, hit: number) => void, correct: (on: boolean) => void): void {
  const P = pool.payout, rtp = Math.round((P.rtp ?? 0) * 100), hit = Math.round(P.hit * 100);
  page.group(col, tk("editor.payoutTitle"), (c, rw) => {
    c.put(segments<Pick>(rw, E.seg.h, PRESETS.map((x) => ({ id: x.id, text: tk(x.text) })), P.preset ?? "none", (id) => page.tap(() => id !== "none" && id !== P.preset && set(P.presets[id][0], P.presets[id][1]))()));
    page.number(c, rw, { id: "payout:rtp", title: tk("editor.payoutRtp"), sheet: tk("editor.payoutRtpShort"), hint: tk("editor.hintPayoutRtp"), value: rtp, min: P.ranges.rtp[0], max: P.ranges.rtp[1], set: (n) => set(n, hit) });
    page.number(c, rw, { id: "payout:hit", title: tk("editor.payoutHit"), sheet: tk("editor.payoutHitShort"), hint: tk("editor.hintPayoutHit"), value: hit, min: P.ranges.hit[0], max: P.ranges.hit[1], set: (n) => set(rtp, n) });
    c.put(infoRow(rw, tk("editor.payoutNow"), P.rtp === null ? "∞" : `${pct(P.rtp)} · ${pct(P.hit)}`));
    const S = P.stoploss, last = S.last[0];
    page.toggle(c, rw, { id: "payout:stoploss", title: tk("editor.stoploss"), hint: tk("editor.hintStoploss", { n: S.min_plays }), value: S.enabled, set: correct });
    if (!S.enabled) return;
    c.put(infoRow(rw, tk("editor.stoplossFactor"), `×${two(S.factor)}`));
    // the last week's fact, or why there is none yet
    c.put(infoRow(rw, tk("editor.stoplossWeek"), !last ? tk("editor.stoplossWaits") : last.plays < S.min_plays || last.fact === null ? tk("editor.stoplossFew", { n: last.plays }) : pct(last.fact)));
  }, { hint: tk("editor.hintPayout"), err });
}
