// The tutorial's «done» flag over a pair of storages (the page's own in services/intro.ts; tests give fakes). It lives on
// the device (localStorage) and, when Telegram has one, in the player's CloudStorage (so a new phone does not show the
// tutorial again). Every storage may be missing or refuse: then the flag is simply not kept and the worst case is a
// tutorial shown once more.
export const KEY = "lbIntro.done";
export const CLOUD = "lbIntro";
/** how long the start waits for Telegram's CloudStorage before it goes on without it (ms) */
export const CLOUD_WAIT = 1500;

export interface Backing {
  local: { get(k: string): string | null; set(k: string, v: string): void } | null;
  cloud: { get(k: string): Promise<string | null>; set(k: string, v: string): void } | null;
}

/** The flag over a pair of storages (the page's own; tests give fakes). */
export function introFlag(b: Backing, wait = CLOUD_WAIT) {
  const local = (): boolean => {
    try {
      return b.local?.get(KEY) === "1";
    } catch {
      return false;
    }
  };
  return {
    /** the tutorial was shown (or skipped) on this device, or in this Telegram account */
    async done(): Promise<boolean> {
      if (local()) return true;
      if (!b.cloud) return false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const none = new Promise<null>((r) => (timer = setTimeout(() => r(null), wait)));
      const v = await Promise.race([b.cloud.get(CLOUD).catch(() => null), none]);
      clearTimeout(timer);
      if (v !== "1") return false;
      try {
        b.local?.set(KEY, "1");
      } catch {
        /* storage off */
      }
      return true;
    },
    mark(): void {
      try {
        b.local?.set(KEY, "1");
      } catch {
        /* storage off */
      }
      try {
        b.cloud?.set(CLOUD, "1");
      } catch {
        /* no cloud */
      }
    },
  };
}

