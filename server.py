import os
import socket
import sys
import threading
import atexit

from backend.app import app as backend_app

from backend.logger import (
    BOLD,
    CYAN,
    MAGENTA,
    RESET,
    attach_request_logger,
    ensure_port_available,
)

from frontend_server import frontend_app

from backend.hardware.arduino import stop_serial


# ==========================================
# SERVER CONFIGURATION
# ==========================================

HOST = "0.0.0.0"

FRONTEND_PORT = int(
    os.getenv("FRONTEND_PORT", 8000)
)

BACKEND_PORT = int(
    os.getenv("BACKEND_PORT", 5000)
)


# ==========================================
# HARDWARE CLEANUP
# ==========================================

atexit.register(stop_serial)


# ==========================================
# LOGGING
# ==========================================

def configure_dev_logging():

    attach_request_logger(
        frontend_app,
        "FRONTEND",
        CYAN
    )

    attach_request_logger(
        backend_app,
        "BACKEND",
        MAGENTA
    )


# ==========================================
# LOCAL IP ADDRESS
# ==========================================

def get_local_ip():

    try:

        with socket.socket(
            socket.AF_INET,
            socket.SOCK_DGRAM
        ) as s:

            s.connect(("8.8.8.8", 80))

            return s.getsockname()[0]

    except OSError:

        return "127.0.0.1"


# ==========================================
# FRONTEND
# ==========================================

def run_frontend():

    frontend_app.run(
        host=HOST,
        port=FRONTEND_PORT,
        debug=False,
        use_reloader=False,
        threaded=True
    )


# ==========================================
# BACKEND
# ==========================================

def run_backend():

    backend_app.run(
        host=HOST,
        port=BACKEND_PORT,
        debug=False,
        use_reloader=False,
        threaded=True
    )


# ==========================================
# START SERVERS
# ==========================================

if __name__ == "__main__":

    configure_dev_logging()

    if (
        not ensure_port_available(
            HOST,
            FRONTEND_PORT,
            "FRONTEND"
        )
        or not ensure_port_available(
            HOST,
            BACKEND_PORT,
            "BACKEND"
        )
    ):

        sys.exit(1)

    local_ip = get_local_ip()

    print(
        f"{BOLD}{CYAN}[FRONTEND]{RESET} "
        f"Live at: http://localhost:{FRONTEND_PORT} "
        f"| http://{local_ip}:{FRONTEND_PORT}",
        flush=True
    )

    print(
        f"{BOLD}{MAGENTA}[BACKEND ]{RESET} "
        f"Live at: http://localhost:{BACKEND_PORT} "
        f"| http://{local_ip}:{BACKEND_PORT}",
        flush=True
    )

    print(
        f"{BOLD}{CYAN}[HARDWARE]{RESET} "
        f"Arduino hardware module loaded.",
        flush=True
    )

    print(
        f"{BOLD}{CYAN}[HARDWARE]{RESET} "
        f"http://localhost:{FRONTEND_PORT}/hardware",
        flush=True
    )

    backend_thread = threading.Thread(
        target=run_backend,
        daemon=True
    )

    backend_thread.start()

    try:

        run_frontend()

    finally:

        stop_serial()