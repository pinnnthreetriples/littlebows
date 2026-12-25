/** The windows the layout is checked in: phones upright and on their side, a foldable, a tablet, a computer (tests/e2e/any-screen.spec.ts). */
export const UP: [number, number][] = [[278, 743], [320, 480], [360, 640], [390, 780], [390, 844], [430, 932]];
export const SIDE: [number, number][] = [[640, 360], [667, 375], [844, 390], [844, 330], [932, 430]];
export const WIDE: [number, number][] = [[600, 600], [673, 841], [768, 1024], [1024, 768], [1180, 820], [1366, 700], [1920, 1080]];
export const WINDOWS = [...UP, ...SIDE, ...WIDE];
