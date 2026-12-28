"""Only the HTTP port crosses the lab's private network namespace."""
from pathlib import Path
import os
import selectors
import socket
import socketserver
import sys
import threading
import time

PORT = int(os.environ.get('MOJITO_PREVIEW_PORT', '18535'))

class PreviewSocketServer(socketserver.ThreadingUnixStreamServer):
    # Nextcloud loads many JS and CSS chunks in parallel on a cold browser start.
    request_queue_size = 128

class Forward(socketserver.BaseRequestHandler):
    def handle(self):
        with socket.socket(self.server.family) as upstream, selectors.DefaultSelector() as selector:
            upstream.settimeout(45)
            try:
                upstream.connect(self.server.target)
            except (FileNotFoundError, ConnectionRefusedError, BlockingIOError):
                self.request.sendall(b'HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
                return
            selector.register(self.request, selectors.EVENT_READ, upstream)
            selector.register(upstream, selectors.EVENT_READ, self.request)
            while events := selector.select(timeout=45):
                for key, _ in events:
                    data = key.fileobj.recv(65536)
                    if not data:
                        return
                    key.data.sendall(data)

def serve(base: Path, inside: bool):
    path = str(base / 'preview.sock')
    if inside:
        server = PreviewSocketServer(path, Forward)
        server.family = socket.AF_INET
        server.target = ('127.0.0.1', 8080)
    else:
        server = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Forward)
        server.family = socket.AF_UNIX
        server.target = path
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server

def wait_for_close():
    deadline = time.monotonic() + 7200
    with selectors.DefaultSelector() as selector:
        selector.register(sys.stdin, selectors.EVENT_READ)
        selector.select(timeout=max(0, deadline - time.monotonic()))
