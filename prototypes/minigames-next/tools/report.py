# Builds docs/REPORT.html: a short paged report in Russian for the owner, pictures embedded (one file).
# Pictures come from docs/shots (Playwright: tests/e2e/shots.spec.ts and matrix.spec.ts).
import base64, io, json, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "docs" / "shots"

def img(name, w=300):
    p = SHOTS / name
    if not p.exists():
        return f'<div class="miss">нет картинки {name}</div>'
    im = Image.open(p).convert("RGB")
    k = w * 2 / im.width
    im = im.resize((int(im.width * k), int(im.height * k)))
    b = io.BytesIO(); im.save(b, "JPEG", quality=78)
    return f'<img src="data:image/jpeg;base64,{base64.b64encode(b.getvalue()).decode()}" style="width:{w}px">'

data = json.loads((ROOT / "docs" / "report-data.json").read_text(encoding="utf8"))

pages = []
for p in data["pages"]:
    body = ""
    for block in p["blocks"]:
        if block[0] == "p": body += f"<p>{block[1]}</p>"
        elif block[0] == "imgs": body += '<div class="row">' + "".join(f'<figure>{img(n, block[2] if len(block) > 2 else 220)}<figcaption>{c}</figcaption></figure>' for n, c in block[1]) + "</div>"
        elif block[0] == "list": body += "<ul>" + "".join(f"<li>{x}</li>" for x in block[1]) + "</ul>"
        elif block[0] == "table": body += "<table>" + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in block[1]) + "</table>"
    pages.append(f'<section class="page"><h2>{p["title"]}</h2>{body}</section>')

html = f"""<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{data['title']}</title><style>
body{{margin:0;font:16px/1.5 system-ui,sans-serif;background:#1b1035;color:#f4eefe}}
.page{{display:none;max-width:980px;margin:0 auto;padding:24px 20px 90px}} .page.on{{display:block}}
h2{{color:#ffd65a;margin:0 0 12px}} p{{max-width:720px}} .row{{display:flex;flex-wrap:wrap;gap:14px;margin:14px 0}}
figure{{margin:0;text-align:center}} figcaption{{font-size:13px;opacity:.8;margin-top:4px;max-width:300px}}
img{{border-radius:12px;box-shadow:0 6px 20px #0008;max-width:100%;height:auto}} figure{{max-width:100%}} body{{overflow-x:hidden}} li{{margin:4px 0}}
table{{border-collapse:collapse;margin:12px 0}} td{{padding:6px 12px;border-bottom:1px solid #fff2}} tr:first-child td{{font-weight:700;color:#ffd65a}}
nav{{position:fixed;left:0;right:0;bottom:0;display:flex;justify-content:center;gap:10px;padding:12px;background:#140b28ee}}
nav button{{font:600 15px system-ui;padding:10px 18px;border-radius:999px;border:0;background:#ffd65a;color:#2a1450;cursor:pointer}}
nav span{{align-self:center;opacity:.8}} .miss{{width:200px;height:120px;border:1px dashed #fff5;display:grid;place-items:center}}
</style></head><body>{''.join(pages)}
<nav><button id="b">← Назад</button><span id="n"></span><button id="f">Дальше →</button></nav>
<script>const P=[...document.querySelectorAll('.page')];let i=0;const s=()=>{{P.forEach((p,k)=>p.classList.toggle('on',k===i));n.textContent=(i+1)+' / '+P.length;scrollTo(0,0)}};
b.onclick=()=>{{i=Math.max(0,i-1);s()}};f.onclick=()=>{{i=Math.min(P.length-1,i+1);s()}};addEventListener('keydown',e=>{{if(e.key==='ArrowRight')f.onclick();if(e.key==='ArrowLeft')b.onclick()}});s()</script></body></html>"""
(ROOT / "docs" / "REPORT.html").write_text(html, encoding="utf8")
print("docs/REPORT.html", len(html) // 1024, "KiB")
