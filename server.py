import logging
import os
import socket
import threading
import time
from datetime import datetime

from flask import g, request

from backend.app import app as backend_app
from frontend_server import frontend_app

HOST = "0.0.0.0"
FRONTEND_PORT = int(os.getenv("FRONTEND_PORT", 8000))
BACKEND_PORT = int(os.getenv("BACKEND_PORT", 5000))

RESET = "\033[0m"
BOLD = "\033[1m"
DIM = "\033[90m"
CYAN = "\033[36m"
MAGENTA = "\033[35m"
GREEN = "\033[32m"
YELLOW = "\033[33m"
RED = "\033[31m"

_log_lock = threading.Lock()


def _status_color(status: int) -> str:
    if 200 <= status < 300:
        return GREEN
    if 300 <= status < 400:
        return CYAN
    if 400 <= status < 500:
        return YELLOW
    return RED


def attach_dev_logger(app, label: str, label_color: str) -> None:
    """Attach npm-dev-style colored request logging to a Flask app."""
    padded_label = f"{label:<8}"

    @app.before_request
    def _start_timer():
        g._req_start = time.perf_counter()

    @app.after_request
    def _log_request(response):
        elapsed_ms = (time.perf_counter() - getattr(g, "_req_start", time.perf_counter())) * 1000
        timestamp = datetime.now().strftime("%H:%M:%S")
        path = request.full_path.rstrip("?")
        status = response.status_code
        s_color = _status_color(status)

        line = (
            f"{BOLD}{label_color}[{padded_label}]{RESET} "
            f"{DIM}{timestamp}{RESET} "
            f"{request.method:<4} {path} "
            f"{s_color}{status}{RESET} "
            f"{DIM}({elapsed_ms:.1f}ms){RESET}"
        )
        with _log_lock:
            print(line, flush=True)
        return response


def configure_dev_logging() -> None:
    """Enable ANSI colors on Windows and replace default Werkzeug access logs."""
    if os.name == "nt":
        os.system("")
    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    attach_dev_logger(frontend_app, "FRONTEND", CYAN)
    attach_dev_logger(backend_app, "BACKEND", MAGENTA)


def get_local_ip() -> str:
    """Detect the machine's LAN IP address for display."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def run_frontend():
    frontend_app.run(host=HOST, port=FRONTEND_PORT, debug=True, use_reloader=False)


def run_backend():
    backend_app.run(host=HOST, port=BACKEND_PORT, debug=True, use_reloader=False)


if __name__ == "__main__":
    configure_dev_logging()
    local_ip = get_local_ip()
    print(f"{BOLD}{CYAN}[FRONTEND]{RESET} Live at: http://localhost:{FRONTEND_PORT} | http://{local_ip}:{FRONTEND_PORT}", flush=True)
    print(f"{BOLD}{MAGENTA}[BACKEND ]{RESET} Live at: http://localhost:{BACKEND_PORT} | http://{local_ip}:{BACKEND_PORT}", flush=True)

    backend_thread = threading.Thread(target=run_backend, daemon=True)
    backend_thread.start()

    run_frontend()
