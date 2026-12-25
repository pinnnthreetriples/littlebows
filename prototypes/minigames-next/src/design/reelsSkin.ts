// The look of «Барабаны»: "home", the navy, violet and slim gold of the home screen, or "honey", the white and honey one before it. One word here changes it all:
// tools/build-assets.mjs packs the pictures of the one look (art/home/rl_*.png where there is one, else art/rl_*.png), and every value of design/parts/reels*.ts that has
// its own in design/parts/reelsHome.ts takes it. After changing it: node tools/build-assets.mjs, then the build. (`as`: the word is a choice, not a constant)
export type ReelsSkin = "home" | "honey";
export const reelsSkin = "home" as ReelsSkin;

/** What may be changed of a look: any value, by the same names; of a list its places by their numbers ({ 0: … }) or the whole of it */
export type Patch<T> = T extends number ? number : T extends string ? string : T extends boolean ? boolean
  : T extends readonly unknown[] ? { readonly [K in number]?: Patch<T[number]> } | readonly unknown[] : { readonly [K in keyof T]?: Patch<T[K]> };

function laid(base: unknown, over: unknown): unknown {
  if (Array.isArray(over) || typeof over !== "object" || over === null || typeof base !== "object" || base === null) return over;
  const out = (Array.isArray(base) ? [...(base as unknown[])] : { ...base }) as Record<string, unknown>;
  for (const [k, v] of Object.entries(over)) out[k] = laid(out[k], v);
  return out;
}

/** A look as it is in the skin that is on: its own values, over them the home's */
export const skinned = <T>(base: T, home: Patch<T>): T => (reelsSkin === "home" ? (laid(base, home) as T) : base);

/** The same for a shader: its colours are in its text, the home's stand in their places */
export const dyed = (shader: string, home: readonly (readonly [string, string])[]): string => (reelsSkin === "home" ? home.reduce((s, [was, is]) => s.replace(was, is), shader) : shader);
