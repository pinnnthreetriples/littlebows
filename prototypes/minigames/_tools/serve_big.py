# Static server for the prototype with a long accept queue: a page with an iframe asks for ~150 files at once.
import http.server, socketserver, sys, os
os.chdir(sys.argv[1])
class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    request_queue_size = 256; daemon_threads = True
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache"); super().end_headers()
S(("127.0.0.1", int(sys.argv[2])), H).serve_forever()
