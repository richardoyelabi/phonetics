"""Serve assets/ for a desktop browser, with the dictionary bridge emulated at /q. usage: server.py [port]"""
import http.server, json, os, sqlite3, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a): super().__init__(*a, directory=ROOT)
    def log_message(self, *a): pass
    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        db = sqlite3.connect(f'file:{ROOT}/dict.db?mode=ro', uri=True)
        # Android binds every argument as text, so do the same here.
        out = json.dumps({'rows': db.execute(b['q'], [str(x) for x in b['a']]).fetchall()}).encode()
        self.send_response(200); self.end_headers(); self.wfile.write(out)
http.server.ThreadingHTTPServer(('127.0.0.1', int((sys.argv[1:] or [8123])[0])), H).serve_forever()
