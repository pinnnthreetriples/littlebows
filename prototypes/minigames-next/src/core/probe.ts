// What the game itself tells the automatic checks (probePage.ts, a piece of its own, gives it to them as window.__probe).
import type { Container } from "pixi.js";
import gsap from "gsap";

// A check that records every animation (tests/e2e/same-look.spec.ts) defines this hook before the page loads.
(globalThis as { __gsapHook?: (g: typeof gsap) => void }).__gsapHook?.(gsap);

export const scrolling = new WeakSet<Container>();
/** A container the player scrolls: what is in it may be below the screen (the checks only look at its sides). */
export const scrolls = (c: Container): void => void scrolling.add(c);

/** What a part of the game reports to the checks (e.g. the deck: cards left, sold, kept), by name. */
export const hooks = new Map<string, (...a: never[]) => unknown>();
export const probeHook = (name: string, fn: ((...a: never[]) => unknown) | null): void => void (fn ? hooks.set(name, fn) : hooks.delete(name));
