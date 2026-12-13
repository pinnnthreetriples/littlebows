// The fixed list of screens. A scenario = one fresh stand-in server (mock_pay.py with its own numbers) + one fresh page,
// that walks through the game by clicking, and takes frames with c.snap(name). The same list runs on any copy of the game.
// Frames marked `multi` are taken again at 430x560 and 360x640 (a second pass of the same scenario in a smaller window).
import { until, sleep } from "./lib.mjs";

const SIGN = "#tgWebAppData=test";
const SPIN_PRICE = 25;

// ---- small helpers over a scenario's page ------------------------------------------------------------------------------
const ready = (c, url, ms = 40000) =>
  c.page.goto(c.url + url + SIGN).then(() => until(c.page, () => document.documentElement.classList.contains("ready"), { ms }));
const frameOf = (c, re) => c.page.frames().find((f) => re.test(f.url()));
const frameUp = async (c, re, ms = 20000) => {
  await until(c.page, (s) => [...document.querySelectorAll("iframe")].some((i) => new RegExp(s).test(i.src)), { ms, arg: re.source });
  let f;
  for (let i = 0; i < 100 && !(f = frameOf(c, re)); i++) await sleep(100);
  return f;
};
const sheetOpen = (f) => until(f, () => document.querySelector(".dim.on") && document.querySelector(".sheet"), { ms: 20000 });
// a spin from the wheel's page: the real button, then wait for the win window
const spinTo = async (c, what = "win") => {
  await c.page.click("#go", { force: true });
  if (what === "landed") return until(c.page, () => window.lbTest?.S?.phase === "landed", { ms: 40000, every: 40 });
  await until(c.page, () => !!document.querySelector(".win"), { ms: 40000 });
  await sleep(2600);
};
// a held play made through the server, as the wheel does it (so a deck can be opened without the spin)
const holdPlay = (c, n) =>
  c.page.evaluate(async () => {
    const r = await fetch("/api/play", {
      method: "POST",
      headers: { Authorization: "tma test", "Content-Type": "application/json" },
      body: JSON.stringify({ game_id: 1, tier_id: 1, request_id: "t" + Math.random(), deck: true }),
    });
    return r.json();
  });
const deckUrl = (n) => `/funnel/chest.html?kind=normal&from=shop&bal=15&v=${"l".repeat(n)}&secret=1`;
const deckReady = (c) => until(c.page, () => document.documentElement.classList.contains("ready") && document.querySelector(".acts3 .main") && !document.querySelector(".acts3.wait"), { ms: 40000 });
const decide = async (c, v) => {
  await c.page.evaluate((i) => document.querySelectorAll(".acts3 .main")[i].click(), v === "s" ? 0 : 1);
  await sleep(300);
  await until(c.page, () => !document.querySelector(".acts3.wait") || document.querySelector(".dsum"), { ms: 20000 });
  await sleep(500);
};
// the summary after the last card: wait until its buttons have come
const summaryDone = async (c) => {
  await until(c.page, () => document.querySelector(".dsum"), { ms: 30000 });
  await until(c.page, () => document.querySelector(".acts3 .main, .acts3 .dtip") && !document.querySelector(".acts3.wait"), { ms: 40000 });
  await sleep(1500);
};
const deckWith = async (c, n, steps, name) => {
  await c.page.goto(c.url + "/index.html" + SIGN); // signs in (sessionStorage), the wheel itself is not waited for
  await holdPlay(c, n);
  await c.page.goto(c.url + deckUrl(n));
  await deckReady(c);
  for (const s of steps) await decide(c, s);
  await summaryDone(c);
  await c.snap(name);
};

// ---- the list ------------------------------------------------------------------------------------------------------------
export const SCENARIOS = [
  {
    id: "home",
    mock: ["3,1,0", "0"],
    run: async (c) => {
      await ready(c, "/shell/v3.html");
      await sleep(1200);
      await c.snap("home_top", { multi: true });
      await c.page.evaluate(() => document.querySelector("#scroll").scrollTo(0, 99999));
      await sleep(500);
      await c.snap("home_scales");
      await c.page.evaluate(() => document.querySelector("#scroll").scrollTo(0, 0));
      await c.page.click("#bal");
      await sleep(900);
      await c.snap("home_sheet_shop");
      // a step the page no longer offers (a redesigned sheet) is skipped and noted, the frames after it are still taken
      await c.soft("home_sheet_shop_pick", async () => {
        await c.page.click('.pack[data-i="2"]', { timeout: 6000 });
        await sleep(500);
        await c.snap("home_sheet_shop_pick");
      });
      await c.page.click("#dim", { position: { x: 20, y: 40 } });
      await sleep(600);
      await c.page.click("#offer");
      await sleep(900);
      await c.snap("home_sheet_offer");
    },
  },
  {
    id: "home-almost-short",
    mock: ["3,1,0", "0", "0", "stars=15"],
    run: async (c) => {
      await ready(c, "/shell/v3.html");
      await sleep(800);
      await c.page.click("#stars");
      const f = await frameUp(c, /almost\.html/);
      await sheetOpen(f);
      await sleep(900);
      await c.snap("home_almost_not_enough");
    },
  },
  {
    id: "home-almost-enough",
    mock: ["3,1,0", "0", "0", "stars=130"],
    run: async (c) => {
      await ready(c, "/shell/v3.html");
      await sleep(800);
      await c.page.click("#stars");
      const f = await frameUp(c, /almost\.html/);
      await sheetOpen(f);
      await sleep(900);
      await c.snap("home_almost_enough");
    },
  },
  {
    id: "home-nokey",
    mock: ["3,1,0", "0"],
    run: async (c) => {
      // the room is known (the browser's flag) but there is no key: the small door stands by the wheel, a tap on it asks for a key
      // the flag room/keys.js keeps in the browser (a plain ?found works only in the demo); set before the page loads, same on both roots
      await c.page.addInitScript(() => localStorage.setItem("lbRoom", JSON.stringify({ found: true })));
      await ready(c, "/shell/v3.html");
      await until(c.page, () => document.querySelector(".sdoor"), { ms: 20000 });
      await sleep(3500); // the frame of the sheet is made ahead, a moment after the page is up
      await c.snap("home_top_door");
      const r = await c.page.evaluate(() => {
        const b = document.querySelector(".sdoor").getBoundingClientRect();
        return [b.left + b.width / 2, b.top + b.height / 2];
      });
      await c.page.mouse.click(r[0], r[1]);
      const f = await frameUp(c, /nokeys\.html/);
      await sheetOpen(f);
      await sleep(900);
      await c.snap("home_sheet_nokey");
    },
  },
  {
    id: "profile",
    mock: ["3,1,0", "0"],
    run: async (c) => {
      await ready(c, "/shell/profile.html");
      await sleep(1500);
      await c.snap("profile_top");
      await c.page.evaluate(() => document.querySelector(".pf-hist").scrollIntoView({ block: "start" }));
      await sleep(600);
      await c.snap("profile_history");
      await c.page.evaluate(() => window.scrollTo(0, 0) || document.querySelector("#app").scrollTo?.(0, 0));
      await c.page.click("#topup");
      await sleep(1000);
      await c.snap("profile_topup_idle");
      await c.page.click('.sheet .pack:nth-child(4)');
      await sleep(500);
      await c.snap("profile_topup_chosen");
    },
  },
  {
    id: "profile-refused",
    mock: ["3,1,0", "0", "0", "badtopup"],
    run: async (c) => {
      await ready(c, "/shell/profile.html");
      await sleep(800);
      await c.page.click("#topup");
      await sleep(900);
      await c.page.click(".sheet .cta");
      await until(c.page, () => !document.querySelector(".sheet .err")?.hidden, { ms: 15000 });
      await sleep(600);
      await c.snap("profile_topup_refused");
    },
  },
  {
    id: "profile-empty",
    mock: ["3,1,0", "0", "0", "empty"],
    run: async (c) => {
      await ready(c, "/shell/profile.html");
      await sleep(1500);
      await c.page.evaluate(() => document.querySelector(".pf-hist").scrollIntoView({ block: "start" }));
      await sleep(600);
      await c.snap("profile_history_empty");
    },
  },
  {
    id: "wheel-tries",
    mock: ["2,1,0", "0", "0", "tries=3"],
    run: async (c) => {
      await ready(c, "/index.html");
      await sleep(1200);
      await c.snap("wheel_idle_tries", { multi: true });
      await c.page.click("#go", { force: true });
      await c.soft("wheel_stopped", async () => {
        await until(c.page, () => window.lbTest?.S?.phase === "landed", { ms: 30000, every: 40 });
        await c.snap("wheel_stopped");
      });
      await until(c.page, () => !!document.querySelector(".win"), { ms: 40000 });
      await sleep(2600);
      await c.snap("win_video1", { multi: true });
    },
  },
  {
    id: "wheel-stars",
    mock: ["0", "0", "0", "tries=0", "nofree", "stars=60"],
    run: async (c) => {
      await ready(c, "/index.html");
      await sleep(1200);
      await c.snap("wheel_idle_stars_price");
    },
  },
  {
    id: "wheel-nothing",
    mock: ["0", "0", "0", "tries=0", "nofree", "stars=0"],
    run: async (c) => {
      await ready(c, "/index.html");
      await sleep(1200);
      await c.snap("wheel_idle_nothing");
      await c.page.click("#go", { force: true });
      const f = await frameUp(c, /almost\.html/);
      await sheetOpen(f);
      await sleep(900);
      await c.snap("wheel_nothing_almost");
    },
  },
  ...[
    ["win-video5", "5", "win_video5"],
    ["win-tries", "3", "win_tries"],
    ["win-discount", "4", "win_discount"],
    ["win-empty", "0", "win_empty"],
  ].map(([id, order, name]) => ({
    id,
    mock: [order, "0"],
    run: async (c) => {
      await ready(c, "/index.html");
      await sleep(900);
      await spinTo(c);
      await c.snap(name);
    },
  })),
  {
    id: "deck-sell",
    mock: ["5", "0"],
    run: async (c) => {
      await c.page.goto(c.url + "/index.html" + SIGN);
      await holdPlay(c, 5);
      await c.page.goto(c.url + deckUrl(5));
      await deckReady(c);
      await sleep(800);
      await c.snap("deck_dealt");
      await decide(c, "s");
      await c.snap("deck_after_sell");
      for (const v of ["s", "s", "s", "s"]) await decide(c, v);
      await summaryDone(c);
      await c.snap("deck_sum_sold_all_first_key");
    },
  },
  { id: "deck-sum-kept-nokeys", mock: ["5", "0"], run: (c) => deckWith(c, 5, ["g", "g", "g", "g", "g"], "deck_sum_kept_all_nokeys") },
  { id: "deck-sum-kept-keys", mock: ["5", "2"], run: (c) => deckWith(c, 5, ["g", "g", "g", "g", "g"], "deck_sum_kept_all_keys") },
  { id: "deck-sum-mixed", mock: ["5", "0"], run: (c) => deckWith(c, 5, ["s", "g", "s", "g", "g"], "deck_sum_mixed") },
  { id: "deck-sum-sold-keys", mock: ["5", "2"], run: (c) => deckWith(c, 5, ["s", "s", "s", "s", "s"], "deck_sum_sold_all_with_keys") },
  {
    id: "room",
    mock: ["3,1,0", "3"],
    run: async (c) => {
      await ready(c, "/index.html?set=star&night=1");
      await sleep(1500);
      await c.snap("room_idle");
      await c.page.click("#go", { force: true });
      await until(c.page, () => !!document.querySelector(".win"), { ms: 40000 });
      await sleep(2600);
      await c.snap("room_win");
    },
  },
  {
    id: "room-nokey",
    mock: ["3,1,0", "0"],
    run: async (c) => {
      await ready(c, "/index.html?set=star&night=1");
      await sleep(1200);
      await c.page.click("#go", { force: true });
      const f = await frameUp(c, /nokeys\.html/);
      await sheetOpen(f);
      await sleep(900);
      await c.snap("room_nokey");
    },
  },
];
export const PRICE = SPIN_PRICE;
