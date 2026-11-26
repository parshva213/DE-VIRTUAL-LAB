import os
import socket
import threading

from backend.app import app as backend_app
from frontend_server import frontend_app

HOST = "0.0.0.0"
FRONTEND_PORT = int(os.getenv("FRONTEND_PORT", 8000))
BACKEND_PORT = int(os.getenv("BACKEND_PORT", 5000))


def get_local_ip() -> str:
    """Detect the machine's LAN IP address for display."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def run_frontend():
    frontend_app.run(host=HOST, port=FRONTEND_PORT, debug=False, use_reloader=False)


def run_backend():
    backend_app.run(host=HOST, port=BACKEND_PORT, debug=False, use_reloader=False)


if __name__ == "__main__":
    local_ip = get_local_ip()
    print(f"Frontend live at: http://localhost:{FRONTEND_PORT} | http://{local_ip}:{FRONTEND_PORT}")
    print(f"Backend  live at: http://localhost:{BACKEND_PORT} | http://{local_ip}:{BACKEND_PORT}")

    backend_thread = threading.Thread(target=run_backend, daemon=True)
    backend_thread.start()

    run_frontend()
