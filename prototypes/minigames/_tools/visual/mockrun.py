# Runs the stand-in server (mock_pay.py) with a long listen queue: the default of 5 drops connections on Windows when a page asks for
# dozens of pictures at once, and a dropped picture is a different frame. usage: python mockrun.py <mock_pay.py> <root> <port> [args...]
import http.server, runpy, sys
http.server.ThreadingHTTPServer.request_queue_size = 256
http.server.ThreadingHTTPServer.daemon_threads = True
mock = sys.argv[1]
sys.argv = [mock] + sys.argv[2:]
runpy.run_path(mock, run_name="__main__")
