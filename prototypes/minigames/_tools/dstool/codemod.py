# Step 2: every raw colour, duration and curve in product code becomes a token. Safe to run again: tokens are skipped.
import sys, re, os, collections
sys.path.insert(0, "dstool")
from lib import *
pal, mp = palette(); GO = "--go" in sys.argv; st = collections.Counter()
def tok(rgb3):
    if rgb3 not in mp:
        n = min(pal, key=lambda k: sum((a - b) ** 2 for a, b in zip(pal[k], rgb3))); st["unmapped"] += 1; return n
    return mp[rgb3]
# ---------- CSS ----------
def css_colours(s):
    def h(m):
        if s[max(0, m.start() - 1)] == "&": return m.group(0)
        c, a = hx(m.group(1)); st["css colour"] += 1
        return f"rgb(var(--{tok(c)}))" if a is None else f"rgb(var(--{tok(c)}) / {num(a)})"
    def r(m):
        c = tuple(int(x) for x in m.groups()[:3]); a = m.group(4); st["css colour"] += 1
        return f"rgb(var(--{tok(c)}))" if a is None or float(a) >= 1 else f"rgb(var(--{tok(c)}) / {num(a)})"
    return RGBF.sub(r, HEX.sub(h, s))
TIME = re.compile(r"(?<![\w.#-])(\d*\.?\d+)(ms|s)\b")
EASES = re.compile(r"cubic-bezier\([^)]*\)|(?<![\w-])ease-in-out(?![\w-])|(?<![\w-])ease-out(?![\w-])|(?<![\w-])ease-in(?![\w-])")
def split_top(v):
    out, d, a = [], 0, 0
    for i, c in enumerate(v):
        if c == "(": d += 1
        elif c == ")": d -= 1
        elif c == "," and d == 0: out.append(v[a:i]); a = i + 1
    out.append(v[a:]); return out
def css_time_val(v, every):
    def seg(x):
        k = [0]
        def t(m):
            k[0] += 1
            if k[0] > 1 and not every: return m.group(0)
            ms = float(m.group(1)) * (1 if m.group(2) == "ms" else 1000)
            if ms == 0: return m.group(0)
            n = snap_ms(ms)
            if not n: st["css time kept (very long)"] += 1; return m.group(0)
            st["css time"] += 1; return f"var(--t-{n})"
        return TIME.sub(t, x)
    return ",".join(seg(x) for x in split_top(v))
def css_ease_val(v):
    def e(m):
        n = css_ease_name(m.group(0))
        if not n: return m.group(0)
        st["css curve"] += 1; return f"var(--e-{n})"
    return EASES.sub(e, v)
DECL = re.compile(r"(?<![\w-])(animation|transition)(-duration|-timing-function)?(\s*:\s*)([^;{}]+)")
def css_motion(s):
    def d(m):
        kind, v = m.group(2) or "", m.group(4)
        if kind != "-timing-function": v = css_time_val(v, kind == "-duration")
        if kind != "-duration": v = css_ease_val(v)
        return m.group(1) + kind + m.group(3) + v
    return DECL.sub(d, s)
# ---------- JS ----------
def js_colour_expr(body):
    """body: text of a string without quotes. Returns (new_body_as_template_text, changed)."""
    ch = [False]
    def h(m):
        c, a = hx(m.group(1)); ch[0] = True; st["js colour"] += 1
        return "${color(\"%s\")}" % tok(c) if a is None else "${color(\"%s\", %s)}" % (tok(c), num(a))
    def r(m):
        c = tuple(int(x) for x in m.groups()[:3]); a = m.group(4); ch[0] = True; st["js colour"] += 1
        return "${color(\"%s\")}" % tok(c) if a is None or float(a) >= 1 else "${color(\"%s\", %s)}" % (tok(c), num(a))
    def p(m):
        c = tuple(int(x) for x in m.groups()[:3]); ch[0] = True; st["js colour (dynamic alpha)"] += 1
        return "rgba(${rgb(\"%s\")}," % tok(c)
    return RGBP.sub(p, RGBF.sub(r, HEX.sub(h, body))), ch[0]
def js_colours(s):
    out, pos, used = [], 0, False
    for kind, a, b in js_strings(s):
        if kind == "`":
            nb, ch = js_colour_expr(s[a:b])
            if ch: out.append(s[pos:a] + nb); pos = b; used = True
            continue
        body = s[a + 1:b - 1]; nb, ch = js_colour_expr(body)
        if not ch: continue
        used = True; m = re.fullmatch(r"\$\{(color\(.*\))\}", nb)
        if m and nb.count("${") == 1: rep = m.group(1)
        else:
            assert "`" not in body and "${" not in body, body
            rep = "`" + nb + "`"; st["js string became a template"] += 1
        out.append(s[pos:a] + rep); pos = b
    return "".join(out) + s[pos:], used
def js_motion(s):
    used = set()
    def d(m):
        v = float(m.group(2))
        if v == 0: return m.group(0)
        n = snap_ms(v * 1000)
        if not n: return m.group(0)
        st["js time"] += 1; used.add("D"); return f"{m.group(1)}D.{n}"
    s = re.sub(r"(\bduration:\s*)(\d*\.?\d+)(?![\w.])", d, s)
    def e(m):
        n = ease_name(m.group(2))
        if not n: st["js curve unknown: " + m.group(2)] += 1; return m.group(0)
        st["js curve"] += 1; used.add("E"); return f"{m.group(1)}E.{n}"
    s = re.sub(r"(\bease:\s*)\"([^\"]+)\"", e, s)
    def e2(m):
        n = ease_name(m.group(1))
        if not n: return m.group(0)
        st["js curve (bare)"] += 1; used.add("E"); return f"E.{n}"
    s = re.sub(r"\"((?:power[1-4]|sine|back|elastic|bounce)\.(?:out|in|inOut)(?:\([^)\"]*\))?)\"", e2, s)
    return s, used
def add_import(s, f, names):
    rel = os.path.relpath(f"{R}/ds/tokens.js", os.path.dirname(f)).replace("\\", "/")
    if not rel.startswith("."): rel = "./" + rel
    m = re.search(r"^import \{([^}]*)\} from \"[^\"]*ds/tokens\.js\";\n", s, re.M)
    if m:
        have = {x.strip() for x in m.group(1).split(",")}; allv = sorted(have | names, key=str.lower)
        return s[:m.start()] + "import { %s } from \"%s\";\n" % (", ".join(allv), rel) + s[m.end():]
    line = "import { %s } from \"%s\";\n" % (", ".join(sorted(names, key=str.lower)), rel)
    ms = list(re.finditer(r"^import [^\n]*\n", s, re.M))
    if ms: return s[:ms[0].start()] + line + s[ms[0].start():]
    k = 0
    while s.startswith("//", k): k = s.find("\n", k) + 1
    return s[:k] + line + s[k:]
for f in ls(CSS):
    s = rd(f); n = css_motion(css_colours(s))
    if n != s and GO: wr(f, n)
for f in ls(JS):
    s = rd(f); n, uc = js_colours(s); n, um = js_motion(n); names = set(um)
    if "color(" in n: names.add("color")
    if "rgb(\"" in n: names.add("rgb")
    if names and n != s: n = add_import(n, f, names)
    if n != s and GO: wr(f, n)
for k, v in sorted(st.items()): print(f"{v:5d}  {k}")
