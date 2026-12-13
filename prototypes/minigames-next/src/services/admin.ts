// The owner's calls (/api/admin/*): the same sign-in header, timeout and errors as api.ts `call`, which already knows every method.
// Here: the paths, the rules of a prize and what to tell the owner about a failed call. In the demo a transport can stand in for the server.
import { ApiError, call } from "./api";
import { t } from "./i18n";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Transport = <T>(method: Method, path: string, body?: unknown) => Promise<T>;

export const ROOM_PATH = "/api/admin/room";
export const EDITOR_PATH = "/api/admin/editor";
export const PRIZES_PATH = "/api/admin/prizes";

let transport: Transport | null = null;
/** Demo only: answers instead of the server. */
export const useTransport = (next: Transport | null): void => {
  transport = next;
};

/** One call: resolves to the server's JSON; rejects with an ApiError carrying `status` and the server's own words. */
export function admin<T>(method: Method, path: string, body?: unknown): Promise<T> {
  return transport ? transport<T>(method, path, body) : call<T>(path, body, method);
}

/** The owner is told the server's own words (its refusals are in Russian), or that there is no connection. */
export const wording = (e: unknown): string => (e instanceof ApiError && e.status ? e.message : t("net.error"));

/** 401 and 403 are «not the owner». */
export const notOwner = (e: unknown): boolean => e instanceof ApiError && (e.status === 401 || e.status === 403);

export type PrizeKind = "videos" | "tries" | "discount" | "empty";
/** The four kinds of a prize: exactly one is on. `def` is the amount a prize gets when it is switched to this kind. */
export const PRIZE_KINDS: Record<PrizeKind, { def: number; max: number }> = {
  videos: { def: 1, max: 100 },
  tries: { def: 1, max: 100 },
  discount: { def: 10, max: 90 },
  empty: { def: 0, max: 0 },
};
export const WEIGHT = { min: 1, max: 100 };
export const PAID_WEIGHT = { min: 0, max: 100 };
/** What «+ ПРИЗ» creates. */
export const NEW_PRIZE = { videos: 1, weight: 10 };
/** What «+ СЕКТОР» creates. */
export const NEW_SECTOR = { stars: 10, weight: 10 };

export interface Prize {
  id: number;
  videos: number;
  tries: number;
  discount: number;
  weight: number;
  paid_weight: number;
  active: boolean;
  title?: string;
}
export interface Pool {
  prizes: Prize[];
  sectors_max: number;
  min_sectors: number;
}
export interface RoomLimits {
  stars_max: number;
  weight_max: number;
  price_max: number;
  pack_max: number;
  packs_max: number;
  sectors_min: number;
  sectors_max: number;
}
export interface RoomState {
  sectors: { stars: number; weight: number }[];
  spin_price: number;
  packs: number[];
  limits: RoomLimits;
}

export const kindOf = (p: Prize): PrizeKind => (p.videos ? "videos" : p.tries ? "tries" : p.discount ? "discount" : "empty");
export const patchFor = (kind: PrizeKind, n: number): { videos: number; tries: number; discount: number } => ({
  videos: kind === "videos" ? n : 0,
  tries: kind === "tries" ? n : 0,
  discount: kind === "discount" ? n : 0,
});
