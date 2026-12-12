# Serves the prototype to a phone over a slow link: the art goes out as WebP of the same pixel size (about ten times lighter),
# connections are kept alive, art is cached by the phone. The prototype's own files are not changed.
import sys, os, io, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
ROOT, HOST, PORT, CACHE = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
os.makedirs(CACHE, exist_ok=True)
def lite(path):
    rel = os.path.relpath(path, ROOT).replace("\\", "_").replace("/", "_"); out = os.path.join(CACHE, rel + ".webp")
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(path):
        im = Image.open(path); im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB"); im.save(out, "WEBP", quality=84, method=4)
    return out
class H(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def do_GET(self):
        p = self.translate_path(self.path)
        if p.lower().endswith((".png", ".jpg")) and os.path.isfile(p):
            try:
                data = open(lite(p), "rb").read()
                self.send_response(200); self.send_header("Content-Type", "image/webp"); self.send_header("Content-Length", str(len(data))); self.send_header("Cache-Control", "public, max-age=86400"); self.end_headers(); self.wfile.write(data); return
            except Exception as e: print("lite failed", p, e, flush=True)
        super().do_GET()
    def end_headers(self):
        if not self.path.lower().split("?")[0].endswith((".png", ".jpg", ".woff2")): self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, f, *a): print(self.client_address[0], f % a, flush=True)
if __name__ == "__main__":
    files = [os.path.join(d, f) for d, _, fs in os.walk(ROOT) for f in fs if f.lower().endswith((".png", ".jpg")) and "_orig" not in f and ".bak" not in f]
    with ThreadPoolExecutor(6) as ex: outs = list(ex.map(lambda f: (os.path.getsize(f), os.path.getsize(lite(f))), files))
    print("art: %d files, %.1f MB -> %.1f MB" % (len(outs), sum(a for a, _ in outs) / 1e6, sum(b for _, b in outs) / 1e6), flush=True)
    ThreadingHTTPServer((HOST, PORT), H).serve_forever()
