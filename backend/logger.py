import logging
import os
import socket
import sys
import threading
import time
import traceback
from datetime import datetime
from logging.handlers import RotatingFileHandler

from flask import g, jsonify, request
from werkzeug.exceptions import HTTPException

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
LOGS_DIR = os.path.join(BASE_DIR, 'logs')

RESET = "\033[0m"
BOLD = "\033[1m"
DIM = "\033[90m"
CYAN = "\033[36m"
MAGENTA = "\033[35m"
GREEN = "\033[32m"
YELLOW = "\033[33m"
RED = "\033[31m"

_log_lock = threading.Lock()
_file_loggers_initialized = False
_app_file_logger = logging.getLogger("de_lab.requests")
_error_file_logger = logging.getLogger("de_lab.errors")


def _status_color(status: int) -> str:
    if 200 <= status < 300:
        return GREEN
    if 300 <= status < 400:
        return CYAN
    if 400 <= status < 500:
        return YELLOW
    return RED


def _ensure_file_loggers() -> None:
    """Configure rotating file loggers for all requests and errors (dev & prod)."""
    global _file_loggers_initialized
    if _file_loggers_initialized:
        return

    with _log_lock:
        if _file_loggers_initialized:
            return

        if os.name == "nt":
            os.system("")

        if hasattr(sys.stdout, "reconfigure"):
            try:
                sys.stdout.reconfigure(line_buffering=True)
            except Exception:
                pass

        os.makedirs(LOGS_DIR, exist_ok=True)
        formatter = logging.Formatter("%(asctime)s | %(levelname)s | %(message)s")

        # 1. All requests log (logs/app.log)
        _app_file_logger.setLevel(logging.INFO)
        _app_file_logger.propagate = False
        if not _app_file_logger.handlers:
            app_handler = RotatingFileHandler(
                os.path.join(LOGS_DIR, "app.log"),
                maxBytes=5 * 1024 * 1024,
                backupCount=3,
                encoding="utf-8",
            )
            app_handler.setFormatter(formatter)
            _app_file_logger.addHandler(app_handler)

        # 2. Errors & 4xx/5xx log (logs/errors.log)
        _error_file_logger.setLevel(logging.WARNING)
        _error_file_logger.propagate = False
        if not _error_file_logger.handlers:
            err_handler = RotatingFileHandler(
                os.path.join(LOGS_DIR, "errors.log"),
                maxBytes=5 * 1024 * 1024,
                backupCount=5,
                encoding="utf-8",
            )
            err_handler.setFormatter(formatter)
            _error_file_logger.addHandler(err_handler)

        # Suppress Werkzeug's duplicate access log so every entry uses our unified format
        logging.getLogger("werkzeug").setLevel(logging.ERROR)
        _file_loggers_initialized = True


def _extract_error_detail(response) -> str:
    """Extract a short error message from a 4xx/5xx response when available."""
    if response.direct_passthrough:
        return ""
    if response.is_json:
        payload = response.get_json(silent=True)
        if isinstance(payload, dict):
            msg = payload.get("message") or payload.get("error") or ""
            detail = payload.get("detail") or ""
            if msg and detail:
                return f"{msg} ({detail})"
            return str(msg or detail)
    return ""


def attach_request_logger(app, label: str, label_color: str = CYAN) -> None:
    """
    Attach unified terminal + file request & error logging to a Flask app.
    Works identically when running server.py, frontend_server.py, backend.app,
    or a production WSGI server.
    """
    _ensure_file_loggers()

    if app.extensions.get("de_request_logger_attached"):
        return
    app.extensions["de_request_logger_attached"] = True

    padded_label = f"{label:<8}"

    @app.before_request
    def _start_request_timer():
        g._req_start = time.perf_counter()

    @app.after_request
    def _log_request(response):
        elapsed_ms = (time.perf_counter() - getattr(g, "_req_start", time.perf_counter())) * 1000
        timestamp = datetime.now().strftime("%H:%M:%S")
        called_url = request.url
        status = response.status_code
        s_color = _status_color(status)

        resolved = getattr(g, "_resolved_target", None)
        target_part = f" -> {resolved}" if resolved else ""

        err_detail = _extract_error_detail(response) if status >= 400 else ""
        detail_part = f" | {err_detail}" if err_detail else ""

        terminal_line = (
            f"{BOLD}{label_color}[{padded_label}]{RESET} "
            f"{DIM}{timestamp}{RESET} "
            f"{request.method:<4} {called_url}{DIM}{target_part}{RESET} "
            f"=> {s_color}{BOLD}{status}{RESET} "
            f"{DIM}({elapsed_ms:.1f}ms){RESET}"
            f"{RED if status >= 500 else YELLOW}{detail_part}{RESET}"
        )

        plain_line = f"[{padded_label}] {request.method} {called_url}{target_part} => {status} ({elapsed_ms:.1f}ms){detail_part}"

        with _log_lock:
            print(terminal_line, flush=True)
            _app_file_logger.info(plain_line)
            if status >= 500:
                _error_file_logger.error(plain_line)
            elif status >= 400:
                _error_file_logger.warning(plain_line)

        return response

    @app.errorhandler(Exception)
    def _log_unhandled_exception(exc):
        # Preserve standard HTTP error status codes (404, 405, etc.)
        if isinstance(exc, HTTPException):
            return exc

        tb_text = traceback.format_exc()
        timestamp = datetime.now().strftime("%H:%M:%S")
        called_url = request.url

        terminal_err = (
            f"{BOLD}{RED}[{padded_label} ERROR]{RESET} "
            f"{DIM}{timestamp}{RESET} "
            f"{request.method:<4} {called_url} => {RED}{BOLD}500{RESET} "
            f"| {type(exc).__name__}: {exc}\n{DIM}{tb_text.rstrip()}{RESET}"
        )
        plain_err = f"[{padded_label}] {request.method} {called_url} => 500 | {type(exc).__name__}: {exc}\n{tb_text.rstrip()}"

        with _log_lock:
            print(terminal_err, flush=True)
            _error_file_logger.error(plain_err)

        if request.path.startswith("/api/"):
            body = {"status": "error", "message": "Internal server error"}
            if app.debug:
                body["detail"] = str(exc)
            return jsonify(body), 500

        if app.debug:
            return f"Internal Server Error (500): {exc}", 500
        return "Internal Server Error", 500


def ensure_port_available(host: str, port: int, label: str) -> bool:
    """
    Verify that a TCP port is genuinely free before Flask starts.
    On Windows, Werkzeug uses SO_REUSEADDR which can silently bind over an
    existing listener and cause all browser/API traffic to go to the old process.
    """
    if os.environ.get("WERKZEUG_RUN_MAIN") == "true":
        return True

    _ensure_file_loggers()
    bind_host = "0.0.0.0" if host in ("", "0.0.0.0") else host
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        sock.bind((bind_host, port))
        return True
    except OSError as exc:
        msg = (
            f"[{label:<8}] Port {port} is ALREADY IN USE by another process ({exc}). "
            f"Stop the running process on port {port} first, otherwise requests will go to the old server."
        )
        print(f"{BOLD}{RED}{msg}{RESET}", flush=True)
        _error_file_logger.error(msg)
        return False
    finally:
        sock.close()
