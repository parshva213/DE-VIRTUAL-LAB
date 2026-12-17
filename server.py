import os
import socket
import sys
import threading

from backend.app import app as backend_app
from backend.logger import BOLD, CYAN, MAGENTA, RESET, attach_request_logger, ensure_port_available
from frontend_server import frontend_app

HOST = "0.0.0.0"
FRONTEND_PORT = int(os.getenv("FRONTEND_PORT", 8000))
BACKEND_PORT = int(os.getenv("BACKEND_PORT", 5000))


def configure_dev_logging() -> None:
    """Ensure unified request & error logging is attached to both Flask apps."""
    attach_request_logger(frontend_app, "FRONTEND", CYAN)
    attach_request_logger(backend_app, "BACKEND", MAGENTA)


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
    if not ensure_port_available(HOST, FRONTEND_PORT, "FRONTEND") or not ensure_port_available(HOST, BACKEND_PORT, "BACKEND"):
        sys.exit(1)

    local_ip = get_local_ip()
    print(f"{BOLD}{CYAN}[FRONTEND]{RESET} Live at: http://localhost:{FRONTEND_PORT} | http://{local_ip}:{FRONTEND_PORT}", flush=True)
    print(f"{BOLD}{MAGENTA}[BACKEND ]{RESET} Live at: http://localhost:{BACKEND_PORT} | http://{local_ip}:{BACKEND_PORT}", flush=True)

    backend_thread = threading.Thread(target=run_backend, daemon=True)
    backend_thread.start()

    run_frontend()
