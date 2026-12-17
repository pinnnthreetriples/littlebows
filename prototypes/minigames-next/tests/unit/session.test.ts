// The sign-in of a player who is not in Telegram: the session in the address (#dc=…) of the web version and the login link.
import { beforeEach, describe, expect, it, vi } from "vitest";

const page = (hash: string, stored: Record<string, string> = {}, tab: Record<string, string> = {}) => {
  const store = (o: Record<string, string>) => ({ getItem: (k: string) => o[k] ?? null, setItem: (k: string, v: string) => void (o[k] = v), removeItem: (k: string) => void delete o[k] });
  const replaced: string[] = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal("location", { hash, pathname: "/next/v/1/", search: "?p=samples" });
  vi.stubGlobal("history", { state: null, replaceState: (_s: unknown, _t: string, url: string) => void replaced.push(url) });
  vi.stubGlobal("localStorage", store(stored));
  vi.stubGlobal("sessionStorage", store(tab));
  return { stored, tab, replaced };
};
const load = () => import("../../src/services/session");

describe("the session", () => {
  beforeEach(() => void (vi.resetModules(), vi.unstubAllGlobals()));

  it("is taken out of the address and kept", async () => {
    const p = page("#dc=12.ab-c_d");
    const s = await load();
    expect(s.authorization()).toBe("dcs 12.ab-c_d");
    expect(p.stored.lb_dc_session).toBe("12.ab-c_d");
    expect(p.replaced).toEqual(["/next/v/1/?p=samples"]);
  });
  it("comes back on the next visit and ends when the server says so", async () => {
    const p = page("", { lb_dc_session: "old" });
    const s = await load();
    expect(s.authorization()).toBe("dcs old");
    s.endSession();
    expect(p.stored.lb_dc_session).toBeUndefined();
    expect(s.session()).toBe("");
  });
  it("gives way to Telegram, whose sign-in also keeps the stored session", async () => {
    const p = page("#tgWebAppData=user%3D1", { lb_dc_session: "old" });
    const s = await load();
    expect(s.authorization()).toBe("tma user=1");
    s.endSession();
    expect(p.stored.lb_dc_session).toBe("old");
  });
  it("of a fresh link wins over what the tab remembers of Telegram", async () => {
    page("#dc=new", {}, { lbTma: "user=1" });
    expect((await load()).authorization()).toBe("dcs new");
  });
  it("leaves the rest of the address as it was", async () => {
    page("");
    const { splitHash } = await load();
    expect(splitHash("#dc=a.b&x=1")).toEqual({ session: "a.b", rest: "#x=1" });
    expect(splitHash("#x=1&dc=a.b")).toEqual({ session: "a.b", rest: "#x=1" });
    expect(splitHash("#tgWebAppData=q")).toEqual({ session: "", rest: "#tgWebAppData=q" });
  });
});
