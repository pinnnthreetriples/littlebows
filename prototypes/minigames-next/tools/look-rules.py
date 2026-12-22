# Lists look values written by hand outside src/design/ (the same rules as tests/unit/design-guard.test.ts).
# A line that ends with `// not-look: <reason>` is skipped. Usage: python tools/look-rules.py [-v]
import re, glob, sys, collections
R = {
    "time": r"\b(duration|delay|stagger|repeatDelay|each|amount)\s*:\s*(?!0(?![.\d]))\d*\.?\d+",
    "ease": r"\bease\s*:\s*[\"'`]",
    "delayed": r"delayedCall\(\s*(?!0(?![.\d]))\d*\.?\d+",
    "pos_str": r"[\"'`]\w*(?:[<>]|[+-]=)\d*\.?\d*[\"'`]",
    "pos_num": r"[}\]]\s*,\s*(?!0(?![.\d]))\d*\.?\d+\s*\)",
    "xy": r"\b(x|y|width|height|w|h)\s*:\s*-?(?!0(?![.\d]))\d*\.?\d+",
    "set": r"\.(position|scale)\.set\(\s*-?(?!0(?![.\d]))\d",
    "assign": r"\.(x|y|width|height|rotation)\s*=\s*-?(?!0(?![.\d]))\d",
    "alpha": r"\balpha\s*[:=]\s*0?\.\d",
    "set2": r"\.(position|scale|pivot)\.set\([^,()]*,\s*-?(?!0(?![.\d]))\d",
    "pic": r"\b(pic|sharpPic)\(\s*[\"'`][^\"'`]+[\"'`]\s*,\s*-?(?!0(?![.\d]))\d",
    "unit": r"(?<![\w.#-])(?!0(?![.\d]))\d*\.?\d+(px|ms|deg|dvh|vh|vw|em)\b",
    "cssAlpha": r"(opacity\s*:\s*|\)\s*/\s*)0?\.\d",
}
# "num": any other number. Allowed everywhere: 0-4 (indices, halves, quarters), 0.5, and unit numbers (10, 16, 60,
# 100, 180, 255, 360, 1000, 1024, 1048576). Logic-only files (no look in them) are exempt from this one rule.
NUM = re.compile(r"(?<![\w.$#])(\d+\.\d+|\.\d+|\d+)(?![\w.])")
NUM_OK = {0, 1, 2, 3, 4, 0.5, 10, 16, 60, 100, 180, 255, 360, 1000, 1024, 1048576}
NUM_EXEMPT = ("src/services/", "src/core/telemetry.ts", "src/core/probePage.ts", "src/core/quality.ts", "src/core/loop.ts",
              "src/core/telegram.ts", "src/core/assets.ts", "src/core/app.ts", "src/ui/pixi/atlas.ts")
STRINGS = re.compile(r"(['\"])(?:\\.|(?!\1).)*\1")
verbose = "-v" in sys.argv
total = collections.Counter()
for f in sorted(glob.glob("src/**/*.ts", recursive=True) + glob.glob("src/boot/*.js")):
    f = f.replace("\\", "/")
    if f.startswith("src/design/") or f.startswith("src/lab/"):
        continue
    text = re.sub(r"/\*[\s\S]*?\*/", lambda m: "\n" * m.group(0).count("\n"), open(f, encoding="utf8").read())
    hits = collections.Counter()
    for n, line in enumerate(text.split("\n"), 1):
        if "not-look:" in line:
            continue
        code = re.sub(r"//.*$", "", line)
        found = False
        for k, r in R.items():
            for m in re.finditer(r, code):
                hits[k] += 1
                found = True
                if verbose:
                    print(f"{f}:{n}: [{k}] {m.group(0)}")
        if not found and not f.startswith(NUM_EXEMPT):
            for m in NUM.finditer(STRINGS.sub('""', code)):
                if float(m.group(1)) not in NUM_OK:
                    hits["num"] += 1
                    if verbose:
                        print(f"{f}:{n}: [num] {m.group(1)}")
    if hits:
        total.update(hits)
        print(sum(hits.values()), f, dict(hits))
print("total", sum(total.values()), dict(total))
