"""
Local web server for development:  python3 tools/serve.py  ->  http://localhost:8123

Same as "python3 -m http.server", but it sends .usdz and .glb files with the
correct type, which iOS checks before opening AR Quick Look.
"""
import functools
import http.server
import pathlib


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".usdz": "model/vnd.usdz+zip",
        ".m4a": "audio/mp4",
        ".wasm": "application/wasm",
        ".glb": "model/gltf-binary",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # always load the latest code
        super().end_headers()


root = pathlib.Path(__file__).resolve().parent.parent
http.server.ThreadingHTTPServer(("127.0.0.1", 8123), functools.partial(Handler, directory=str(root))).serve_forever()
