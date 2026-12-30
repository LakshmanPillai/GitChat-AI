"""Run the two local servers together, with a cooperative stop signal."""

import os
import shutil
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

import uvicorn

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "frontend"
STOP = ROOT / ".run" / "stop"


def main():
    node = shutil.which("node")
    if not node or not (WEB / "node_modules/vite/bin/vite.js").exists():
        sys.exit("Missing Node.js or frontend dependencies. Run setup.bat.")
    for port in (5173, 8000):
        with socket.socket() as probe:
            if probe.connect_ex(("127.0.0.1", port)) == 0:
                sys.exit(
                    f"Port {port} is in use. If GitChat is already open, use http://127.0.0.1:5173"
                )
    STOP.parent.mkdir(exist_ok=True)
    STOP.unlink(missing_ok=True)
    sys.path.insert(0, str(ROOT / "backend"))
    os.chdir(ROOT / "backend")
    server = uvicorn.Server(
        uvicorn.Config("app.main:app", host="127.0.0.1", port=8000, access_log=False)
    )
    web = subprocess.Popen(
        [node, "node_modules/vite/bin/vite.js"], cwd=WEB, stdin=subprocess.DEVNULL
    )

    def monitor():
        while not server.should_exit:
            if web.poll() is not None or STOP.exists():
                server.should_exit = True
                break
            time.sleep(0.3)

    threading.Thread(target=monitor, daemon=True).start()
    print(
        "GitChat     http://127.0.0.1:5173\nBackend     http://127.0.0.1:8000\nSwagger     http://127.0.0.1:8000/docs\nPress Ctrl+C here or run stop.bat to stop both servers.",
        flush=True,
    )
    try:
        server.run()
    except KeyboardInterrupt:
        pass
    finally:
        if web.poll() is None:
            web.terminate()
            web.wait(timeout=10)
        STOP.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
