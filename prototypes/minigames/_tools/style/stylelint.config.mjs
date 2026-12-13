// Style rules of the game's CSS (everything outside ds/). Run through style.mjs (it prints the summary table).
//  ERRORS  : a raw colour (hex, named, or rgb()/hsl()/... with raw numbers) - colours come from the tokens: var(--...) or rgb(var(--ink-5) / .6)
//  WARNINGS: raw font-size, border-radius, box-shadow, drop-shadow(), z-index, durations, !important - counted, to be driven down
// The warnings use the ALLOWED list (a value passes when it is a keyword, or a token, or has no raw part), the error uses the DISALLOWED list:
// one rule cannot carry two severities.
const warn = { severity: "warning" };
const keyword = "none|inherit|initial|unset|auto|0|0s|0ms";
const tokenised = (kw = keyword) => new RegExp(`^(?:${kw})$|var\\(`, "s"); // a keyword, or something that reads a token
const rawTime = /(?<![\w.-])\d*\.?\d+m?s\b/;
export default {
  rules: {
    "color-no-hex": [true, { severity: "error", message: "raw colour (hex): use var(--...)" }],
    "color-named": ["never", { severity: "error", message: "named colour: use var(--...)" }],
    "declaration-property-value-disallowed-list": [
      { "/.*/": [/(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\((?!\s*var\()/i] },
      { severity: "error", message: (p, v) => `raw colour function: ${String(v).replace(/\s+/g, " ").slice(0, 60)}` },
    ],
    "declaration-no-important": [true, { ...warn, message: "!important" }],
    "declaration-property-value-allowed-list": [
      {
        "font-size": [tokenised("inherit|initial|unset|0")],
        "border-radius": [tokenised("inherit|initial|unset|0|50%|0 0 0 0")],
        // a shadow is allowed as one token only: var(--shadow-...) (its geometry is then not written here)
        "box-shadow": [/^(?:none|inherit|initial|unset|\s*var\(--[\w-]+\)\s*)$/],
        "z-index": [tokenised("auto|inherit|initial|unset|0")],
        "transition-duration": [tokenised("0s|0ms")],
        "animation-duration": [tokenised("0s|0ms")],
        "animation-delay": [tokenised("0s|0ms")],
        "transition-delay": [tokenised("0s|0ms")],
        transition: [new RegExp(`^(?!.*${rawTime.source})`, "s")],
        animation: [new RegExp(`^(?!.*${rawTime.source})`, "s")],
        filter: [/^(?!.*drop-shadow\((?!\s*var\())/s],
        "backdrop-filter": [/^(?!.*drop-shadow\((?!\s*var\())/s],
      },
      { ...warn, message: (p, v) => `raw ${p}: ${String(v).replace(/\s+/g, " ").slice(0, 70)}` },
    ],
  },
};
