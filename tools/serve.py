"""
Local web server for development:  python3 tools/serve.py  ->  http://localhost:8123

Same as "python3 -m http.server", but it sends .usdz and .glb files with the
correct type, which iOS checks before opening AR Quick Look, and it can send a
part of a file, which Safari needs to play a video.
"""
import functools
import http.server
import io
import pathlib
import re


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".usdz": "model/vnd.usdz+zip",
        ".m4a": "audio/mp4",
        ".wasm": "application/wasm",
        ".glb": "model/gltf-binary",
    }

    def send_head(self):
        part = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        path = pathlib.Path(self.translate_path(self.path))
        if not part or not path.is_file():
            return super().send_head()
        size = path.stat().st_size
        first, last = int(part[1]), min(int(part[2] or size - 1), size - 1)
        if first > last:
            self.send_error(416)
            return None
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(str(path)))
        self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
        self.send_header("Content-Length", str(last - first + 1))
        self.end_headers()
        return io.BytesIO(path.read_bytes()[first:last + 1])

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # always load the latest code
        super().end_headers()


root = pathlib.Path(__file__).resolve().parent.parent
http.server.ThreadingHTTPServer(("127.0.0.1", 8123), functools.partial(Handler, directory=str(root))).serve_forever()
