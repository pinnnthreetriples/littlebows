# Remove CSS rules that never matched an element in any recorded run (cov/*.cov.json, made by cov.mjs).
# usage: python dstool/prune.py <glob of css files, relative to proto-arc> [--all] [--show] [--go]
import sys, json, glob, io, re, os

R = "proto-arc/"
BASE = "http://127.0.0.1:8745/"
GO = "--go" in sys.argv
pat = sys.argv[1]
ALL = "--all" in sys.argv  # also remove rules whose classes are mentioned in the code but never matched
SHOW = "--show" in sys.argv

used, om = set(), {}
for f in glob.glob("cov/*.cov.json") + glob.glob("cov2/*.cov.json"):
    try:
        d = json.load(open(f, encoding="utf-8"))
    except Exception as e:
        print("skip", f, e)
        continue
    used |= set(d.get("used", []))
    one = {}
    for href, sel in d.get("all", []):
        one.setdefault(href, []).append(sel)
    for h, v in one.items():
        om.setdefault(h, v)

# every word the scripts and pages mention: a class that is not among them can never be put on an element
code = ""
for f in glob.glob(R + "**/*.js", recursive=True) + glob.glob(R + "**/*.html", recursive=True):
    if "gsap.min" in f or "report" in f or "redesign" in f or "plan" in f:
        continue
    code += io.open(f, encoding="utf-8").read() + "\n"
words = set(re.findall(r"[A-Za-z_][\w-]*", code))
for w in list(words):
    words.update(w.split("-"))


def mentioned(part):
    for c in re.findall(r"[.#]([A-Za-z_][\w-]*)", part):
        if c in words:
            continue
        m = re.match(r"^(.*?)(\d+)$", c)
        if m and (m.group(1) + "${") in code:
            continue
        return False
    return True


def split(t):
    out, d, a = [], 0, 0
    for i, c in enumerate(t):
        if c == "(":
            d += 1
        elif c == ")":
            d -= 1
        elif c == "," and d == 0:
            out.append(t[a:i])
            a = i + 1
    out.append(t[a:])
    return [x.strip() for x in out]


def blocks(s, a, b):
    """Top-level blocks of s[a:b]: (prelude_start, brace_open, brace_close)."""
    i, start, out = a, a, []
    while i < b:
        c = s[i]
        if s.startswith("/*", i):
            lead = not s[start:i].strip()
            i = s.index("*/", i) + 2
            if lead:
                start = i  # a comment before a rule stays when the rule goes
            continue
        if c in "\"'":
            i = s.index(c, i + 1) + 1
            continue
        if c == ";":
            start = i + 1
        elif c == "{":
            d, j = 1, i + 1
            while d:
                if s.startswith("/*", j):
                    j = s.index("*/", j) + 2
                    continue
                if s[j] in "\"'":
                    j = s.index(s[j], j + 1) + 1
                    continue
                d += s[j] == "{"
                d -= s[j] == "}"
                j += 1
            out.append((start, i, j - 1))
            i = j
            start = j
            continue
        i += 1
    return out


total = dead = 0
for path in sorted(glob.glob(R + pat)):
    path = path.replace("\\", "/")
    href = BASE + path[len(R) :]
    if href not in om:
        print("not loaded in the list run:", path)
        continue
    s = io.open(path, encoding="utf-8").read()
    sels = om[href]
    k = 0
    edits = []  # (start, end, replacement)

    def walk(a, b):
        global k
        kept = 0
        for st, bo, bc in blocks(s, a, b):
            pre = s[st:bo].strip()
            if pre.startswith(("@keyframes", "@font-face")):
                kept += 1
                continue
            if pre.startswith("@"):
                inner = walk(bo + 1, bc)
                if inner == 0:
                    edits.append((st, bc + 1, ""))
                else:
                    kept += 1
                continue
            cs = split(sels[k])
            assert k < len(sels), path
            src = split(pre)
            assert len(cs) == len(src), (path, pre, sels[k])
            k += 1
            keep = [p for p, c in zip(src, cs) if c in used or (not ALL and mentioned(c))]
            if SHOW:
                for p, c in zip(src, cs):
                    if c not in used:
                        print("   ", "DEAD " if not mentioned(c) else "quiet", c)
            if len(keep) == len(src):
                kept += 1
            elif keep:
                kept += 1
                edits.append((st, bo, "\n" + ",\n".join(keep) + " "))
            else:
                edits.append((st, bc + 1, ""))
        return kept

    walk(0, len(s))
    assert len(sels) % max(k, 1) == 0 or k == len(sels), (path, k, len(sels))
    sels = sels[:k]
    n_dead = sum(1 for e in edits if e[2] == "")
    total += len(sels)
    dead += n_dead
    print(f"{path[len(R):]:34} rules {len(sels):4}  removed {n_dead:4}  trimmed {len(edits) - n_dead}")
    if GO and edits:
        gone = [(a, b) for a, b, r in edits if r == ""]
        edits = [e for e in edits if not any(a <= e[0] and e[1] <= b and (a, b) != (e[0], e[1]) for a, b in gone)]
        for st, en, rep in sorted(edits, reverse=True):
            # nested edits inside an already removed block are harmless: outer comes later in reverse order only if it starts earlier
            s = s[:st] + rep + s[en:]
        s = re.sub(r"\n{3,}", "\n\n", s)
        io.open(path, "w", encoding="utf-8", newline="\n").write(s)
print("rules", total, "removed", dead)
