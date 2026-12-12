# Pages hold markup only: every inline <style> and inline module goes to a file beside the page.
import re, os, io
R = "proto-arc"
PAGES = {"index.html": "wheel", "funnel/chest.html": "chest", "funnel/home.html": "home", "funnel/wheel.html": "wheel", "funnel/index.html": "index", "funnel/parts.html": "parts", "funnel/almost.html": "almost"}
for page, base in PAGES.items():
    p = f"{R}/{page}"; d = os.path.dirname(p); s = io.open(p, encoding="utf-8").read(); n = 0
    def css(m):
        global n
        body = m.group(1).strip("\n")
        if not body.strip(): return ""
        out = f"{d}/{base}.css"; assert not os.path.exists(out), out
        io.open(out, "w", encoding="utf-8", newline="\n").write(body + "\n"); n += 1
        return f'<link rel="stylesheet" href="{base}.css">'
    def js(m):
        global n
        out = f"{d}/{base}.page.js" if os.path.exists(f"{d}/{base}.js") else f"{d}/{base}.js"
        io.open(out, "w", encoding="utf-8", newline="\n").write(m.group(1).strip("\n") + "\n"); n += 1
        return f'<script type="module" src="{os.path.basename(out)}"></script>'
    s2 = re.sub(r"<style>(.*?)</style>", css, s, count=1, flags=re.S)
    assert "<style" not in s2, page
    s2 = re.sub(r'<script type="module">(.*?)</script>', js, s2, flags=re.S)
    io.open(p, "w", encoding="utf-8", newline="\n").write(s2)
    print(page, "->", n, "files;", len(s2.splitlines()), "lines left")
