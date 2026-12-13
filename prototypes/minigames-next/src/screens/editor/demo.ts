// The demo's server for the editor: the owner's answers from memory, with the same refusals as the real one (in Russian, as it speaks).
// ?lock in the address makes it answer 403 (the «Только для владельца» plate); ?down makes the first answers fail (the retry screen).
import { ApiError, dev } from "../../services/api";
import { editorLook } from "../../design/parts/editor";
import type { Method, Pool, Prize, RoomState } from "../../services/admin";

// demo data: a string holds the numbers (they are a fixture, not a look)
const POOL = JSON.parse(
  '{"sectors_max":8,"min_sectors":4,"prizes":[{"id":1,"videos":1,"tries":0,"discount":0,"weight":30,"paid_weight":20,"active":true},{"id":2,"videos":0,"tries":1,"discount":0,"weight":25,"paid_weight":0,"active":true},{"id":3,"videos":0,"tries":0,"discount":10,"weight":20,"paid_weight":15,"active":true},{"id":4,"videos":2,"tries":0,"discount":0,"weight":5,"paid_weight":10,"active":true},{"id":5,"videos":0,"tries":0,"discount":0,"weight":20,"paid_weight":0,"active":true}]}',
) as Pool;
const ROOM = JSON.parse(
  '{"sectors":[{"stars":0,"weight":40},{"stars":5,"weight":30},{"stars":10,"weight":20},{"stars":50,"weight":8},{"stars":200,"weight":2}],"spin_price":25,"packs":[50,100,250,500],"limits":{"stars_max":10000,"weight_max":1000,"price_max":1000,"pack_max":5000,"packs_max":6,"sectors_min":3,"sectors_max":8}}',
) as RoomState;

const refuse = (message: string): never => {
  throw new ApiError(message, "notice", 400); // not-look: HTTP status
};
const sectors = (p: Pool): number => new Set(p.prizes.map((x) => `${x.videos}/${x.tries}/${x.discount}`)).size;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let failures = dev("down") ? 2 : 0;

/** Checks a pool the way the server does and keeps it. */
function keep(next: Pool): { pool: Pool } {
  if (sectors(next) > POOL.sectors_max) refuse(`Секторов не больше ${POOL.sectors_max}`);
  if (sectors(next) < POOL.min_sectors) refuse(`Секторов не меньше ${POOL.min_sectors}`);
  POOL.prizes = next.prizes;
  return { pool: copy(POOL) };
}

export async function demoCall<T>(method: Method, path: string, body?: unknown): Promise<T> {
  await new Promise((go) => setTimeout(go, editorLook.demoMs));
  if (failures > 0 && method === "GET") {
    failures -= 1;
    throw new ApiError("network", "network");
  }
  if (dev("lock") !== null) throw new ApiError("forbidden", "forbidden", 403); // not-look: HTTP status
  const b = (body ?? {}) as Record<string, number>;
  if (method === "GET" && path.endsWith("/room")) return copy(ROOM) as T;
  if (method === "GET" && path.endsWith("/editor")) return { pool: copy(POOL) } as T;
  if (method === "PUT" && path.endsWith("/room")) {
    if (new Set(ROOM.packs).size !== ROOM.packs.length) refuse("Пакеты повторяются");
    const next = body as RoomState;
    if (next.sectors.reduce((a, s) => a + s.weight, 0) === 0) refuse("Сумма весов должна быть больше нуля");
    Object.assign(ROOM, { sectors: next.sectors, spin_price: next.spin_price, packs: next.packs });
    return copy(ROOM) as T;
  }
  const id = Number(path.split("/")[4]);
  const prizes = copy(POOL.prizes);
  const at = prizes.findIndex((x) => x.id === id);
  if (method === "POST" && path.endsWith("/prizes")) {
    const fresh: Prize = { id: Math.max(0, ...prizes.map((x) => x.id)) + 1, videos: b.videos ?? 0, tries: 0, discount: 0, weight: b.weight ?? 1, paid_weight: 0, active: true };
    return keep({ ...POOL, prizes: [...prizes, fresh] }) as T;
  }
  if (at < 0) refuse("Такого приза нет");
  if (method === "DELETE") {
    prizes.splice(at, 1);
    return keep({ ...POOL, prizes }) as T;
  }
  if (method === "POST" && path.endsWith("/move")) {
    const to = (body as { direction: string }).direction === "up" ? at - 1 : at + 1;
    if (to < 0 || to >= prizes.length) refuse("Дальше некуда");
    [prizes[at], prizes[to]] = [prizes[to], prizes[at]];
    return keep({ ...POOL, prizes }) as T;
  }
  if (method === "PATCH") {
    Object.assign(prizes[at], b);
    return keep({ ...POOL, prizes }) as T;
  }
  return refuse("Неизвестный вызов");
}
