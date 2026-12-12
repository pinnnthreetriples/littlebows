# Shared by the codemods and the checker: which files are product code, the token scales, a small JS string lexer.
import re, glob, io, json, os
R = "proto-arc"
CSS = ["wheel.css", "funnel/*.css", "shell/lb.css", "ds/components/*.css", "ds/motion.css", "*.css", "wheel/*.css", "chest/*.css", "pages/*.css"]
JS = ["wheel.js", "win.js", "rigs.js", "text.js", "fx.js", "funnel/*.js", "shell/ribbon.js", "snd-demo/premium.js", "ds/*.js", "ds/components/*.js", "*.js", "wheel/*.js", "chest/*.js", "pages/*.js"]
SKIP = ("gsap.min.js", "ds/tokens.css", "ds/tokens.js")
def ls(pats):
    out = []
    for p in pats:
        for f in sorted(glob.glob(f"{R}/{p}")):
            f = f.replace("\\", "/")
            if f not in out and not f.endswith(SKIP): out.append(f)
    return out
rd = lambda f: io.open(f, encoding="utf-8").read()
def wr(f, s): io.open(f, "w", encoding="utf-8", newline="\n").write(s)

# ---- time ----
ACT = {"short1": 50, "short2": 80, "short3": 120, "short4": 160, "medium1": 200, "medium2": 250, "medium3": 300, "medium4": 350,
       "long1": 400, "long2": 450, "long3": 500, "long4": 550, "xlong1": 600, "xlong2": 700, "xlong3": 800, "xlong4": 1000}
LOOP = {f"loop{i + 1}": v for i, v in enumerate([1200, 1600, 1800, 2200, 2400, 2600, 2800, 3200, 3600, 4000, 5000, 6000])}
def snap_ms(ms):
    sc = ACT if ms <= 1050 else LOOP
    if ms > 7000: return None
    return min(sc, key=lambda k: (abs(sc[k] - ms), -sc[k]))
# ---- curves ----
E = {"out": "power2.out", "outStrong": "power3.out", "in": "power2.in", "inStrong": "power3.in", "inOut": "power2.inOut", "wave": "sine.inOut", "linear": "none",
     "pop": "back.out(1.7)", "popStrong": "back.out(2.4)", "popMax": "back.out(3)", "windup": "back.in(1.7)",
     "spring": "elastic.out(1,.4)", "springStrong": "elastic.out(1.3,.35)", "springMax": "elastic.out(2.2,.2)", "bounce": "bounce.out"}
def ease_name(s):
    s = s.replace(" ", "")
    m = re.fullmatch(r"(back|elastic)\.(out|in)\(([\d.]+)(?:,([\d.]+))?\)", s)
    if m:
        a = float(m.group(3))
        if m.group(1) == "back": return "windup" if m.group(2) == "in" else "pop" if a <= 2.05 else "popStrong" if a <= 2.7 else "popMax"
        return "spring" if a <= 1.15 else "springStrong" if a <= 1.6 else "springMax"
    return {"power1.out": "out", "power2.out": "out", "sine.out": "out", "power3.out": "outStrong", "power4.out": "outStrong", "power1.in": "in", "power2.in": "in", "sine.in": "in",
            "power3.in": "inStrong", "power4.in": "inStrong", "power1.inOut": "inOut", "power2.inOut": "inOut", "power3.inOut": "inOut", "sine.inOut": "wave", "none": "linear", "linear": "linear", "bounce.out": "bounce"}.get(s)
CSS_E = {"out": "cubic-bezier(0, 0, .58, 1)", "in": "cubic-bezier(.42, 0, 1, 1)", "inout": "cubic-bezier(.42, 0, .58, 1)", "out-strong": "cubic-bezier(.2, .8, .2, 1)",
         "inout-strong": "cubic-bezier(.55, 0, .35, 1)", "pop": "cubic-bezier(.3, 1.5, .5, 1)", "windup": "cubic-bezier(.6, -.25, .3, 1.25)"}
def css_ease_name(s):
    s = s.replace(" ", "")
    if s in ("ease-in-out",): return "inout"
    if s == "ease-out": return "out"
    if s == "ease-in": return "in"
    m = re.fullmatch(r"cubic-bezier\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)", s)
    if not m: return None
    a, b, c, d = map(float, m.groups())
    if b < 0: return "windup"
    if b > 1: return "pop"
    if a >= .29 and b == 0: return "inout-strong"
    if b >= .75: return "out-strong"
    return "out"
# ---- colour ----
HEX = re.compile(r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])")
RGBF = re.compile(r"rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(\d*\.?\d+)\s*)?\)")
RGBP = re.compile(r"rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,")
def hx(h):
    if len(h) in (3, 4): h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)), (round(int(h[6:8], 16) / 255, 2) if len(h) == 8 else None)
def palette():
    j = json.load(open("dstool/palette.json")); return j["pal"], {tuple(int(x) for x in k.split(",")): v for k, v in j["map"].items()}
def num(a):
    s = ("%g" % float(a)); return s[1:] if s.startswith("0.") else s

# ---- JS lexer: yields (kind, start, end) for strings; kind is one of " ' ` ----
def js_strings(s):
    i, n, out, last = 0, len(s), [], ""
    def template(i):
        j = i + 1; a = j
        while j < n:
            c = s[j]
            if c == "\\": j += 2; continue
            if c == "`": out.append(("`", a, j)); return j + 1
            if c == "$" and s[j + 1:j + 2] == "{": out.append(("`", a, j)); j = code(j + 2, True); a = j; continue
            j += 1
        return n
    def code(i, in_tpl=False):
        nonlocal last
        depth = 0
        while i < n:
            c = s[i]
            if c in " \t\r\n": i += 1; continue
            if s.startswith("//", i): i = s.find("\n", i); i = n if i < 0 else i; continue
            if s.startswith("/*", i): i = s.find("*/", i) + 2; continue
            if c in "\"'":
                j = i + 1
                while j < n and s[j] != c: j += 2 if s[j] == "\\" else 1
                out.append((c, i, j + 1)); i = j + 1; last = "s"; continue
            if c == "`":
                i = template(i); last = "s"; continue
            if c == "/" and last in ("", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "\n", "+", "-", "*", "%", "<", ">", "~", "^", "k"):
                j = i + 1; cls = False
                while j < n and (s[j] != "/" or cls):
                    if s[j] == "\\": j += 1
                    elif s[j] == "[": cls = True
                    elif s[j] == "]": cls = False
                    j += 1
                i = j + 1; last = "s"; continue
            if in_tpl and c == "{": depth += 1
            if in_tpl and c == "}":
                if depth == 0: return i + 1
                depth -= 1
            if c.isalnum() or c in "_$":
                j = i
                while j < n and (s[j].isalnum() or s[j] in "_$."): j += 1
                last = "k" if s[i:j] in ("return", "typeof", "case", "in", "of") else "w"; i = j; continue
            last = c; i += 1
        return n
    code(0)
    return out
