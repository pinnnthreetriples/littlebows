# Remove CSS rules that never matched an element in any recorded run (cov/*.cov.json, made by cov.mjs).
# usage: python dstool/prune.py <list-run> <glob of css files, relative to proto-arc> [--go]
import sys, json, glob, io, re, os

R = "proto-arc/"
BASE = "http://127.0.0.1:8745/"
GO = "--go" in sys.argv
listrun, pat = sys.argv[1], sys.argv[2]

used = set()
for f in glob.glob("cov/*.cov.json"):
    try:
        used |= set(json.load(open(f, encoding="utf-8")).get("used", []))
    except Exception as e:
        print("skip", f, e)
om = {}
for href, sel in json.load(open(f"cov/{listrun}.cov.json", encoding="utf-8"))["all"]:
    om.setdefault(href, []).append(sel)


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
            src = split(pre)
            assert len(cs) == len(src), (path, pre, sels[k])
            k += 1
            keep = [p for p, c in zip(src, cs) if c in used]
            if len(keep) == len(src):
                kept += 1
            elif keep:
                kept += 1
                edits.append((st, bo, "\n" + ",\n".join(keep) + " "))
            else:
                edits.append((st, bc + 1, ""))
        return kept

    walk(0, len(s))
    assert k == len(sels), (path, k, len(sels))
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
