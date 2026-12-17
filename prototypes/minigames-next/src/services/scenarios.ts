// The newbies' scenarios: what one is and the rules of its steps, the same as the server's (services/games/scenario_rules.py),
// which checks them again. A newbie starts with one try; every step spends one, «+1» and «+3» give tries back, and the last step
// is the one video.
export type Gift = "try1" | "try3" | "empty";
export type Step = Gift | "video";
export interface Scenario {
  id: number;
  title: string;
  enabled: boolean;
  /** somebody has played it: its name and steps stay as they are for the statistics */
  locked: boolean;
  steps: Step[];
  started: number;
  finished: number;
}
export const GIFTS: Gift[] = ["try1", "try3", "empty"];
/** steps of a scenario, the video included */
export const STEPS = { min: 2, max: 8 };
export const SCENARIO_TITLE_MAX = 64;
/** what «+ СЦЕНАРИЙ» creates */
export const NEW_STEPS: Step[] = ["try1", "video"];

const GIVES: Record<Step, number> = { try1: 1, try3: 3, empty: 0, video: 0 };

/** The step (from 1) before which the newbie has no try left; 0: there is always one. */
export function noTriesAt(steps: readonly Step[]): number {
  let left = 1;
  for (let i = 0; i < steps.length; i++) {
    if (left < 1) return i + 1;
    left += GIVES[steps[i]] - 1;
  }
  return 0;
}
/** A name is counted by characters, as the server counts it. */
export const goodTitle = (title: string): boolean => {
  const n = [...title.trim()].length;
  return n >= 1 && n <= SCENARIO_TITLE_MAX;
};
