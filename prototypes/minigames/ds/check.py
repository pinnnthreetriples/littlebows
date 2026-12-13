#!/usr/bin/env python3
"""The guard of the design system. Run from the prototype folder:  python ds/check.py
Exit code 1 when a rule is broken. Rules (the reason for each is in ds/README.md):
  1  no raw colour outside ds/tokens.css
  2  no raw duration or curve in CSS animation / transition, or in a GSAP call
  3  a keyframe name is declared once in the whole project; no two keyframes share a body; the keyframes of one shape (the same moves, other numbers) only go down
  4  every var(--x) and every token asked for from a script exists
  5  z-index outside ds/ is a --z-* layer (or auto); inside ds/ a big one is a layer too
  6  pages hold markup only: no inline <style>, no inline module
  7  no junk: backups, copies, debug hooks on window
  8  no script line longer than 200 characters, no file longer than 500 lines
  9  nothing unused
  10 a ds component's selector is not redefined outside ds/ (except the listed, reasoned overrides)
  11 no raw font size, radius or repeated shadow: tokens (--fs-*, --r-*, --sh-*)
  12 prefers-reduced-motion appears once, in ds/motion.css
  13 no raw duration hidden in a custom property
  14 one ribbon: the cloth, its art and the place of its title live in ds/ribbon.js + ds/components/ribbon.css only
  16 no white flash: a page of its own paints the game's dark (rgb of --violet-13) from its first paint, before its stylesheets have come
  15 no copy of a ds component on the wheel page: its art (capsule, back button, glass, panel) is drawn by ds/components only
"""
import glob, io, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
SKIP_DIRS = ("art", "plan", "redesign", "report", "snd-demo/premium", "snd-demo/snd")
VENDOR = ("gsap.min.js",)
DEMO = ("snd-demo/free.html", "snd-demo/index.html", "snd-demo/listen.html", "snd-demo/premium-list.html", "snd-demo/premium.html", "snd-demo/samples.js", "funnel/_frame.html")
def files(ext):
    out = []
    for f in glob.glob("**/*" + ext, recursive=True):
        f = f.replace("\\", "/")
        if f.startswith(SKIP_DIRS) or f.endswith(VENDOR) or f in DEMO: continue
        out.append(f)
    return sorted(out)
read = lambda f: io.open(f, encoding="utf-8").read()
errors = []
def err(rule, f, line, msg): errors.append((rule, f, line, msg))
line_of = lambda s, i: s.count("\n", 0, i) + 1
strip_comments = lambda s: re.sub(r"/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group(0)), s, flags=re.S)

css_files, js_files, pages = files(".css"), files(".js"), files(".html")
tokens = read("ds/tokens.css"); defined = set(re.findall(r"(--[\w-]+)\s*:", tokens))
COLOUR = re.compile(r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|rgba?\(\s*\d")
TIME = re.compile(r"(?<![\w.#-])(\d*\.?\d+)(ms|s)\b")
CURVE = re.compile(r"cubic-bezier\(|(?<![\w-])ease(?:-in|-out|-in-out)?(?![\w-])")

keyframes = {}
raw_z, raw_space = {}, {}
SPACE_STEPS = [int(v) for v in re.findall(r"--sp-(\d+)\s*:", tokens)]
for f in css_files:
    s = strip_comments(read(f)); own = f == "ds/tokens.css"
    if not own:
        for m in COLOUR.finditer(s): err(1, f, line_of(s, m.start()), "raw colour " + s[m.start():m.start() + 22].split(";")[0])
        for m in re.finditer(r"(?<![\w-])(animation|transition)(-duration|-timing-function)?\s*:\s*([^;{}]+)", s):
            kind, v = m.group(2) or "", m.group(3)
            for seg in re.split(r",(?![^(]*\))", v):
                ts = [t for t in TIME.finditer(seg) if float(t.group(1)) != 0]
                if kind != "-timing-function" and ts and float(ts[0].group(1)) * (1 if ts[0].group(2) == "ms" else 1000) <= 7000 and (kind == "-duration" or "var(--t-" not in seg.split(ts[0].group(0))[0]):
                    err(2, f, line_of(s, m.start()), "raw duration " + ts[0].group(0) + " in `" + seg.strip()[:50] + "`")
                if kind != "-duration" and CURVE.search(seg): err(2, f, line_of(s, m.start()), "raw curve in `" + seg.strip()[:50] + "`")
        for m in re.finditer(r"z-index\s*:\s*([^;}]+)", s):
            v = m.group(1).strip()
            if f.startswith("ds/"):
                if re.fullmatch(r"-?\d+", v) and abs(int(v)) >= 10: err(5, f, line_of(s, m.start()), "z-index " + v + " is not a --z-* layer")
            elif not re.fullmatch(r"var\(--z-[\w-]+\)|auto", v): raw_z.setdefault(f, []).append(line_of(s, m.start()))
        for m in re.finditer(r"(?<![\w-])(?:gap|row-gap|column-gap|padding(?:-(?:top|right|bottom|left))?|margin(?:-(?:top|right|bottom|left))?)\s*:\s*([^;}]+)", s):
            n_sp = len([t for t in re.split(r"\s+(?![^(]*\))", m.group(1).strip()) if re.fullmatch(r"(?:%s)px" % "|".join(map(str, SPACE_STEPS)), t)])
            if n_sp and f.startswith(("shell/", "funnel/", "room/", "wheel/", "win/")): raw_space[f] = raw_space.get(f, 0) + n_sp
    for m in re.finditer(r"@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}", s):
        body = re.sub(r"\s+", "", m.group(2))
        keyframes.setdefault(m.group(1), []).append((f, line_of(s, m.start()), body))
    local = set(re.findall(r"(--[\w-]+)\s*:", s))
    defined |= local
NEAR_KEYFRAMES = 18  # keyframes of the same moves with other numbers (a family still to merge into one); the number only goes down
RAW_Z = {  # raw z-index outside ds/ (a --z-* layer or auto is the rule); the screens that still hold one. Counts only go down.
}
RAW_SPACE = {  # gap / padding / margin written as a pixel value that has a --sp-* step. Counts only go down.
}
bodies = {}
for name, where in keyframes.items():
    if len(where) > 1: err(3, where[1][0], where[1][1], f"@keyframes {name} is also declared in {where[0][0]}")
    bodies.setdefault(where[0][2], []).append(name)
for body, names in bodies.items():
    if len(names) > 1: err(3, keyframes[names[1]][0][0], keyframes[names[1]][0][1], "@keyframes " + " = ".join(names) + " have the same body")
shapes = {}
for name, where in keyframes.items(): shapes.setdefault(re.sub(r"-?\d*\.?\d+", "N", where[0][2]), []).append(name)
near = sorted(n for names in shapes.values() if len(names) > 1 for n in names)
if len(near) > NEAR_KEYFRAMES: err(3, "ds/motion.css", 1, f"{len(near)} keyframes share a shape with another ({NEAR_KEYFRAMES} allowed): make one keyframe with custom properties for the numbers, like rock, beat, drift. Now: " + ", ".join(near))
set_in_js = set()
for f in js_files: set_in_js |= set(re.findall(r"[\"'`](--[\w-]+)[\"'`:]", read(f))) | set(re.findall(r"(--[\w-]+)\s*:", read(f)))
for f in pages: set_in_js |= set(re.findall(r"(--[\w-]+)\s*:", read(f)))
for f in css_files + js_files:
    s = strip_comments(read(f)) if f.endswith(".css") else read(f)
    for m in re.finditer(r"var\((--[\w-]+)", s):
        if m.group(1) not in defined and m.group(1) not in set_in_js: err(4, f, line_of(s, m.start()), "unknown variable " + m.group(1))
    for m in re.finditer(r"@?animation(?:-name)?\s*:\s*([\w-]+)", s) if f.endswith(".css") else []:
        n = m.group(1)
        if n not in keyframes and n not in ("none", "inherit", "var", "unset", "initial"): err(4, f, line_of(s, m.start()), "unknown keyframes " + n)

for f in js_files:
    s = read(f)
    if f in ("ds/tokens.js",): continue
    code = re.sub(r"//[^\n]*", "", s)
    for m in COLOUR.finditer(code):
        if code[m.start() - 1:m.start()] == "&" or re.match(r"#[0-9a-fA-F]+", m.group(0)) and re.search(r"[\"'`]#[\w-]+\s", code[max(0, m.start() - 1):m.end() + 2]): continue
        err(1, f, line_of(code, m.start()), "raw colour " + code[m.start():m.start() + 22])
    for m in re.finditer(r"\bduration:\s*(\d*\.?\d+)(?![\w.])", code):
        if float(m.group(1)) != 0: err(2, f, line_of(code, m.start()), "raw duration " + m.group(1) + " — use D.*")
    for m in re.finditer(r"[\"'`]((?:power[1-4]|sine|back|elastic|bounce|expo|circ)\.(?:out|in|inOut)(?:\([^)\"]*\))?)[\"'`]|\bease:\s*[\"'`]", code):
        err(2, f, line_of(code, m.start()), "raw curve " + m.group(0) + " — use E.*")
    for m in re.finditer(r"\b(?:color|rgb)\(\"([\w-]+)\"", code):
        if "--" + m.group(1) not in defined: err(4, f, line_of(code, m.start()), "unknown colour token " + m.group(1))
    for m in re.finditer(r"\b([DE])\.([A-Za-z]\w*)", code):
        ok = ("--t-" + m.group(2) in defined) if m.group(1) == "D" else m.group(2) in re.findall(r"(\w+):\s*\"", read("ds/tokens.js"))
        if not ok and re.search(r"import \{[^}]*\b%s\b[^}]*\} from \"[^\"]*tokens\.js\"" % m.group(1), s): err(4, f, line_of(code, m.start()), "unknown token " + m.group(0))
    for m in re.finditer(r"\bwindow\.(\w+)\s*=[^=]", code):
        # the one allowed handle: lbTest, only behind the automation guard, for the frame-comparison tool
        if m.group(1) == "lbTest" and code[:m.start()].endswith("if (navigator.webdriver) "): continue
        if m.group(1) not in ("onerror",): err(7, f, line_of(code, m.start()), "debug hook window." + m.group(1))
for f in pages:
    s = read(f)
    if re.search(r"<style[\s>]", s): err(6, f, 1, "inline <style>")
    if re.search(r"<script type=\"module\">\s*\S", s): err(6, f, 1, "inline module script")
    if "tokens.css\"" not in s and re.search(r"<script type=\"module\"", s): err(6, f, 1, "ds/tokens.css is not linked")
# rule 16: a page that is a screen of its own says its dark ground itself (an inline style, or a script that runs before the stylesheets), so
# nothing white shows while the stylesheets load; the frames that lie over another page (a sheet) and the style guide are not such screens
DARK = "rgb(" + re.search(r"--violet-13:\s*(\d+ \d+ \d+)", tokens).group(1) + ")"
for f in pages:
    s = read(f)
    if f.startswith(("funnel/almost", "funnel/nokeys", "ds/")) or "tokens.css\"" not in s: continue
    if DARK not in s: err(16, f, 1, "no dark ground before the stylesheets: put " + DARK + " on <html> (a style attribute, or a script above the links)")
for f in glob.glob("**/*", recursive=True):
    f = f.replace("\\", "/")
    if ".bak" in f or re.search(r"(^|/)_heat|copy|\(\d\)", f): err(7, f, 1, "backup or copy in the project")
for f in css_files + js_files + pages:
    ls_ = read(f).split("\n")
    if len(ls_) > 500: err(8, f, 1, f"{len(ls_)} lines — split the file")
    for i, l in enumerate(ls_, 1):
        if len(l) > 200 and f.endswith(".js"): err(8, f, i, f"line of {len(l)} characters")

# rule 9: nothing unused — an animation nobody plays, an export nobody imports, a script or style file nobody loads
_skip = ("report/", "plan/", "redesign/", "snd-demo/", "_tools/", "gsap.min.js")
_css = {f: io.open(f, encoding="utf-8").read() for f in glob.glob("**/*.css", recursive=True)}
_js = {f.replace("\\", "/"): io.open(f, encoding="utf-8").read() for f in glob.glob("**/*.js", recursive=True) if not any(x in f.replace("\\", "/") for x in _skip)}
_html = "".join(io.open(f, encoding="utf-8").read() for f in glob.glob("**/*.html", recursive=True))
_allcss, _alljs = "".join(_css.values()), "".join(_js.values())
for f, t in _css.items():
    for m in re.finditer(r"@keyframes ([\w-]+)", t):
        n = m.group(1)
        if len(re.findall(r"(?<![\w-])" + re.escape(n) + r"(?![\w-])", _allcss)) < 2 and n not in _alljs:
            err(9, f.replace("\\", "/"), t[: m.start()].count("\n") + 1, f"@keyframes {n} is never played")
for f, t in _js.items():
    for m in re.finditer(r"^export (?:const|let|function|class) ([\w$]+)", t, re.M):
        n = m.group(1)
        if len(re.findall(r"(?<![\w$.])" + re.escape(n) + r"(?![\w$])", _alljs + _html)) < 2:
            err(9, f, t[: m.start()].count("\n") + 1, f"export {n} is never used")
for f in list(_css) + list(_js):
    f = f.replace("\\", "/")
    if any(x in f for x in _skip) or "styleguide" in f: continue
    if os.path.basename(f) not in _allcss + _alljs + _html: err(9, f, 1, "nobody loads this file")

# rules 10-13: the system's shapes, type and depth are tokens; a component has one home; one reduced-motion switch; no hidden durations
# the few places where a screen deliberately overrides a ds component rule (same selector, other value). Anything else belongs in the component.
OVERRIDES = {
    ("funnel/base.css", ".app"): "the funnel pages fill the window height",
    ("funnel/chest/page.css", ".app"): "the chest page is taller than the window",
    ("shell/home/base.css", ".app"): "the home leaves 34px for its bottom bar",
    ("shell/profile/wallet.css", ".app"): "the profile column",
    ("shell/home/scales.css", ".bar .fill"): "the home sets --p once at load: the fill must not grow in",
    ("shell/home/scales.css", ".rib"): "the home's ribbon is placed in the page flow",
    ("shell/home/sheets.css", ".dim"): "the home's dim is darker",
    ("shell/home/sheets.css", ".sheet .box"): "the home sheet spaces its rows by --g",
    ("shell/home/sheets.css", ".sheet .cta"): "the home's lamp button is wider than the funnel sheet's",
    ("shell/home/top.css", ".top"): "the home bar is part of the page flow, not a layer of its own",
    ("shell/home/top.css", ".bal"): "the home's capsules may shrink",
    ("shell/home/top.css", ".bal .in"): "the home capsule's gap",
    ("shell/home/top.css", ".bal .num"): "the home capsule's number",
    ("shell/home/top.css", ".plus"): "the home's plus button size",
    ("funnel/chest/opening.css", ".fcard"): "the deck card sets the width of its panel edge (--pnl-w) and its own layout",
    ("funnel/chest/opening.css", ".fcard::before"): "the still copy behind a deck card: its own panel edge width",
    ("funnel/sheets.css", ".ofr"): "the offer row sets the width of its panel edge (--pnl-w) and its own layout",
    ("funnel/sheets.css", ".oc"): "the odds cell sets the width of its panel edge (--pnl-w) and its own layout",
    ("wheel/bar.css", ".spin.dn > i.sh"): "the wheel's long bar pressed",
    ("wheel/bar.css", ".spin > span"): "the wheel's long bar label",
}
RAW_SHADOWS = {  # a shadow used once stays beside its rule; one used twice or more is a --sh-* token. Counts only go down.
    "ds/components/bar.css": 1,
    "ds/components/lamp-button.css": 4,
    "ds/components/rig-chest.css": 1,
    "ds/components/rigs.css": 1,
    "ds/components/sheet-notes.css": 2,
    "ds/components/sheet.css": 1,
    "ds/components/back.css": 1,
    "ds/components/topbar.css": 1,
    "funnel/chest/opening.css": 1,
    "funnel/chest/parts.css": 1,
    "funnel/chest/spread.css": 3,
    "funnel/sheets.css": 1,
    "room/reveal.css": 3,
    "shell/home/door.css": 2,
    "shell/home/offer-games.css": 3,
    "shell/home/sheets.css": 3,
    "shell/home/top.css": 4,
    "shell/profile/history.css": 6,
    "shell/profile/wallet.css": 2,
    "wheel/bar.css": 2,
    "wheel/go.css": 2,
    "wheel/hint.css": 1,
    "wheel/swipe.css": 1,
    "wheel/turbo.css": 4,
    "wheel/wallet.css": 1,
    "wheel/win-rows.css": 8,
    "funnel/chest/deck.css": 1,
}

def top_rules(s):
    s = strip_comments(s); out = []
    for m in re.finditer(r"([^{}]+)\{([^{}]*)\}", s):
        if s.count("{", 0, m.start()) - s.count("}", 0, m.start()) == 0 and not m.group(1).strip().startswith("@"):
            out.append((m.group(1).strip(), line_of(s, m.start() + len(m.group(1)) - len(m.group(1).lstrip()))))
    return out
def balanced(s, i):
    d = 0
    for j in range(i, len(s)):
        d += (s[j] == "(") - (s[j] == ")")
        if d == 0: return j
comp = {}
for f in css_files:
    if f.startswith("ds/components/"):
        for sel, _ in top_rules(read(f)):
            for p in sel.split(","):
                p = re.sub(r"\s+", " ", p.strip())
                if "." in p: comp.setdefault(p, f)
raw_shadow = {}
for f in css_files:
    s = strip_comments(read(f))
    if f != "ds/tokens.css":
        if f != "ds/motion.css":
            for m in re.finditer(r"prefers-reduced-motion", s): err(12, f, line_of(s, m.start()), "reduced motion has one switch: the block at the end of ds/motion.css")
        for m in re.finditer(r"font-size\s*:\s*[^;}]*?\d\*?\.?\d+px", s): err(11, f, line_of(s, m.start()), "raw font-size — use var(--fs-*)")
        for m in re.finditer(r"(?<![\w-])font\s*:\s*[^;}]*?(?<![\w.-])\d*\.?\d+px", s): err(11, f, line_of(s, m.start()), "raw font size — use var(--fs-*)")
        for m in re.finditer(r"border(?:-[a-z]+){0,2}-radius\s*:\s*([^;}]+)", s):
            if not re.fullmatch(r"\s*(var\(--r-[\w-]+\)\s*|inherit|0)+", m.group(1)): err(11, f, line_of(s, m.start()), "raw radius — use var(--r-*)")
        for m in re.finditer(r"(?<![\w-])(?:box|text)-shadow\s*:\s*([^;}]+)|drop-shadow\(", s):
            if m.group(0).startswith("drop-shadow"): v = s[m.start():balanced(s, m.end() - 1) + 1]
            else: v = m.group(1)
            if not re.fullmatch(r"\s*(var\(--sh-[\w-]+\)\s*|none|inherit)+", v): raw_shadow.setdefault(f, []).append(line_of(s, m.start()))
        for m in re.finditer(r"(--[\w-]+)\s*:\s*-?\d*\.?\d+m?s\b", s): err(13, f, line_of(s, m.start()), "raw duration in " + m.group(1) + " — a --t-* token")
    if not f.startswith("ds/"):
        for sel, ln in top_rules(read(f)):
            for p in sel.split(","):
                p = re.sub(r"\s+", " ", p.strip())
                if p in comp and (f, p) not in OVERRIDES: err(10, f, ln, p + " is a component of " + comp[p] + " — change it there, or list the override in OVERRIDES with its reason")
for f, ls in raw_z.items():
    if len(ls) > RAW_Z.get(f, 0): err(5, f, ls[0], f"{len(ls)} raw z-index ({RAW_Z.get(f, 0)} allowed) — use a --z-* layer from ds/tokens.css")
for f, n_sp in raw_space.items():
    if n_sp > RAW_SPACE.get(f, 0): err(5, f, 1, f"{n_sp} gap/padding/margin values with a --sp-* step written in pixels ({RAW_SPACE.get(f, 0)} allowed) — use var(--sp-N)")
for f, ls in raw_shadow.items():
    if len(ls) > RAW_SHADOWS.get(f, 0): err(11, f, ls[0], f"{len(ls)} raw shadows ({RAW_SHADOWS.get(f, 0)} allowed) — a shadow used twice is a --sh-* token in ds/tokens.css")
for f in js_files + pages:
    if f.startswith("ds/") and f.endswith("styleguide.js"): pass
    for m in re.finditer(r"(--[\w-]+)[\"'`]?\s*[:,]\s*[\"'`]?-?\d*\.?\d+m?s\b", read(f)): err(13, f, line_of(read(f), m.start()), "raw duration in " + m.group(1))

# rule 14: ONE ribbon. Its band art, its drawing and the place of its title (the band's centre line) belong to ds/ribbon.js and
# ds/components/ribbon.css; a screen gives size, place and tone (a .rib placement rule is fine) and never draws or moves the title.
RIB_OWN = ("ds/ribbon.js", "ds/components/ribbon.css", "ds/text.js", "ds/webp.js", "ds/check.py")
for f in css_files + js_files + pages:
    if f in RIB_OWN or f.startswith("_tools/"): continue
    src = read(f); s = strip_comments(src) if f.endswith(".css") else src
    for m in re.finditer(r"rb_band|rb_tail|function makeRibbon|\barc\s*:", s): err(14, f, line_of(s, m.start()), "a second ribbon: the band art, the cloth and the title's place are in ds/ribbon.js")
    if f.endswith(".css"):
        for sel, ln in top_rules(src):
            if re.search(r"\.(?:rib|rb)\b[^,]*(?:\.tt\b|\.gl\b|canvas|\bimg\b)|\.win \.tt\b", sel): err(14, f, ln, "`" + sel + "` places the ribbon's cloth or title: that is ds/components/ribbon.css")
# rule 15: the wheel page's own look-alikes of ds components. The art a ds component is drawn with (capsule, back button, glass, panel,
# green glass) may be used outside ds/components only where listed, with the reason; the list only shrinks.
COMP_ART = ("button2", "cx_base", "bt_glass", "bt_frame", "panel", "gl_gold", "gl_pink", "bt_on", "rd_green")
ART_OK = {
    ("wheel/bar.css", "bt_glass"): "the tap meter's lit glass: the meter is this page's own object",
    ("wheel/go.css", "rd_green"): "the start dome: a round glass dome, not a ds button",
}
for f in css_files:
    if not (f.startswith("wheel/") or f.startswith("win/")): continue
    s = strip_comments(read(f))
    for a in COMP_ART:
        for m in re.finditer(r"url\([^)]*/" + a + r"\.(?:webp|png|jpg)", s):
            if (f, a) not in ART_OK: err(15, f, line_of(s, m.start()), a + " is a ds component's art: use the component (or a variant of it) instead of a copy")

by = {}
for r, f, l, m in errors: by.setdefault(r, []).append((f, l, m))
quiet = "--summary" in sys.argv
for r in sorted(by):
    print(f"rule {r}: {len(by[r])}")
    if not quiet:
        for f, l, m in by[r][:int(os.environ.get("MAX", 12))]: print(f"   {f}:{l}  {m}")
print("OK — the design system holds" if not errors else f"{len(errors)} problems")
sys.exit(1 if errors else 0)
