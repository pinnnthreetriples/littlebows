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

/** what the group sends: the return and the hit rate, the weekly correction's switch, or the first plays' boost */
export type PayoutSend = { rtp: number; hit: number } | { stoploss: boolean } | { first_plays: number; first_boost: number };

export function payoutGroup(page: Page, col: Column, pool: Pool, err: string | null, send: (body: PayoutSend) => void): void {
  const set = (rtp: number, hit: number): void => send({ rtp, hit });
  const P = pool.payout, rtp = Math.round((P.rtp ?? 0) * 100), hit = Math.round(P.hit * 100);
  page.group(col, tk("editor.payoutTitle"), (c, rw) => {
    c.put(segments<Pick>(rw, E.seg.h, PRESETS.map((x) => ({ id: x.id, text: tk(x.text) })), P.preset ?? "none", (id) => page.tap(() => id !== "none" && id !== P.preset && set(P.presets[id][0], P.presets[id][1]))()));
    page.number(c, rw, { id: "payout:rtp", title: tk("editor.payoutRtp"), sheet: tk("editor.payoutRtpShort"), hint: tk("editor.hintPayoutRtp"), value: rtp, min: P.ranges.rtp[0], max: P.ranges.rtp[1], set: (n) => set(n, hit) });
    page.number(c, rw, { id: "payout:hit", title: tk("editor.payoutHit"), sheet: tk("editor.payoutHitShort"), hint: tk("editor.hintPayoutHit"), value: hit, min: P.ranges.hit[0], max: P.ranges.hit[1], set: (n) => set(rtp, n) });
    c.put(infoRow(rw, tk("editor.payoutNow"), P.rtp === null ? "∞" : `${pct(P.rtp)} · ${pct(P.hit)}`));
    const S = P.stoploss, last = S.last[0];
    const F = P.first;
    page.number(c, rw, { id: "payout:first", title: tk("editor.firstPlays"), sheet: tk("editor.firstPlaysShort"), hint: tk("editor.hintFirstPlays"), value: F.plays, min: 0, max: F.plays_max, set: (n) => send({ first_plays: n, first_boost: F.boost }) });
    if (F.plays > 0) page.number(c, rw, { id: "payout:boost", title: tk("editor.firstBoost"), sheet: tk("editor.firstBoostShort"), hint: tk("editor.hintFirstBoost"), value: F.boost, min: F.boost_range[0], max: F.boost_range[1], set: (n) => send({ first_plays: F.plays, first_boost: n }) });
    page.toggle(c, rw, { id: "payout:stoploss", title: tk("editor.stoploss"), hint: tk("editor.hintStoploss", { n: S.min_plays }), value: S.enabled, set: (on) => send({ stoploss: on }) });
    if (!S.enabled) return;
    c.put(infoRow(rw, tk("editor.stoplossFactor"), `×${two(S.factor)}`));
    // the last week's fact, or why there is none yet
    c.put(infoRow(rw, tk("editor.stoplossWeek"), !last ? tk("editor.stoplossWaits") : last.plays < S.min_plays || last.fact === null ? tk("editor.stoplossFew", { n: last.plays }) : pct(last.fact)));
  }, { hint: tk("editor.hintPayout"), err });
}
