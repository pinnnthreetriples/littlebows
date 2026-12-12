#!/usr/bin/env python3
"""The guard of the design system. Run from the prototype folder:  python ds/check.py
Exit code 1 when a rule is broken. Rules (the reason for each is in ds/README.md):
  1  no raw colour outside ds/tokens.css
  2  no raw duration or curve in CSS animation / transition, or in a GSAP call
  3  a keyframe name is declared once in the whole project; no two keyframes share a body
  4  every var(--x) and every token asked for from a script exists
  5  z-index of 10 or more is a --z-* layer
  6  pages hold markup only: no inline <style>, no inline module
  7  no junk: backups, copies, debug hooks on window (tests may use the one handle window.lbTest)
  8  no script line longer than 200 characters, no file longer than 500 lines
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
        for m in re.finditer(r"z-index\s*:\s*(-?\d+)", s):
            if abs(int(m.group(1))) >= 10: err(5, f, line_of(s, m.start()), "z-index " + m.group(1) + " is not a --z-* layer")
    for m in re.finditer(r"@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}", s):
        body = re.sub(r"\s+", "", m.group(2))
        keyframes.setdefault(m.group(1), []).append((f, line_of(s, m.start()), body))
    local = set(re.findall(r"(--[\w-]+)\s*:", s))
    defined |= local
bodies = {}
for name, where in keyframes.items():
    if len(where) > 1: err(3, where[1][0], where[1][1], f"@keyframes {name} is also declared in {where[0][0]}")
    bodies.setdefault(where[0][2], []).append(name)
for body, names in bodies.items():
    if len(names) > 1: err(3, keyframes[names[1]][0][0], keyframes[names[1]][0][1], "@keyframes " + " = ".join(names) + " have the same body")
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
        if m.group(1) not in ("onerror", "lbTest"): err(7, f, line_of(code, m.start()), "debug hook window." + m.group(1))
for f in pages:
    s = read(f)
    if re.search(r"<style[\s>]", s): err(6, f, 1, "inline <style>")
    if re.search(r"<script type=\"module\">\s*\S", s): err(6, f, 1, "inline module script")
    if "tokens.css\"" not in s and re.search(r"<script type=\"module\"", s): err(6, f, 1, "ds/tokens.css is not linked")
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

by = {}
for r, f, l, m in errors: by.setdefault(r, []).append((f, l, m))
quiet = "--summary" in sys.argv
for r in sorted(by):
    print(f"rule {r}: {len(by[r])}")
    if not quiet:
        for f, l, m in by[r][:int(os.environ.get("MAX", 12))]: print(f"   {f}:{l}  {m}")
print("OK — the design system holds" if not errors else f"{len(errors)} problems")
sys.exit(1 if errors else 0)
