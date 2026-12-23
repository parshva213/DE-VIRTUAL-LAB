import os
import sys
import requests
from flask import Flask, Response, send_from_directory, abort, request, redirect, g

from backend.logger import attach_request_logger, ensure_port_available, CYAN

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
FRONTEND_DIR = os.path.join(BASE_DIR, 'frontend')
SRC_DIR = os.path.join(FRONTEND_DIR, 'src')
CSS_DIR = os.path.join(BASE_DIR, 'css')
JS_DIR = os.path.join(BASE_DIR, 'js')
ASSETS_DIR = os.path.join(BASE_DIR, 'assets')
BACKEND_HOST = os.getenv('BACKEND_HOST', '127.0.0.1')
BACKEND_PORT = int(os.getenv('BACKEND_PORT', 5000))

frontend_app = Flask(__name__, static_folder=FRONTEND_DIR)
attach_request_logger(frontend_app, "FRONTEND", CYAN)


@frontend_app.route('/css/<path:filename>')
def serve_css(filename):
    return send_from_directory(CSS_DIR, filename)


@frontend_app.route('/js/<path:filename>')
def serve_js(filename):
    return send_from_directory(JS_DIR, filename)


@frontend_app.route('/assets/<path:filename>')
def serve_assets(filename):
    return send_from_directory(ASSETS_DIR, filename)


@frontend_app.route('/src/<path:filename>')
def serve_src(filename):
    mimetype = 'application/javascript' if filename.endswith(('.jsx', '.js', '.mjs', '.ts', '.tsx')) else None
    return send_from_directory(SRC_DIR, filename, mimetype=mimetype)


@frontend_app.route('/<path:sub>/css/<path:filename>')
def serve_sub_css(sub, filename):
    return send_from_directory(CSS_DIR, filename)


@frontend_app.route('/<path:sub>/js/<path:filename>')
def serve_sub_js(sub, filename):
    return send_from_directory(JS_DIR, filename)


@frontend_app.route('/<path:sub>/assets/<path:filename>')
def serve_sub_assets(sub, filename):
    return send_from_directory(ASSETS_DIR, filename)


@frontend_app.route('/api/<path:subpath>', methods=['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])
@frontend_app.route(
    '/api/<path:subpath>',
    methods=[
        'GET',
        'POST',
        'PUT',
        'PATCH',
        'DELETE',
        'OPTIONS'
    ]
)
def proxy_api(subpath):

    # ======================================
    # PHYSICAL ARDUINO ACCESS
    # ======================================

    is_arduino = subpath.startswith(
        "hardware/arduino/"
    )

    if is_arduino:

        if request.remote_addr not in {
            "127.0.0.1",
            "::1",
        }:

            return {
                "ok": False,
                "error": "Arduino access is local only."
            }, 403


    # ======================================
    # BACKEND URL
    # ======================================

    target_url = (
        f"http://{BACKEND_HOST}:{BACKEND_PORT}"
        f"/api/{subpath}"
    )

    g._resolved_target = f"proxy({target_url})"

    headers = {
        key: value
        for key, value in request.headers
        if key.lower() != "host"
    }


    # ======================================
    # REQUEST TIMEOUT
    # ======================================

    timeout = (
        (5, 420)
        if subpath == "hardware/arduino/upload"
        else 15
    )


    # ======================================
    # FORWARD REQUEST
    # ======================================

    try:

        resp = requests.request(
            method=request.method,
            url=target_url,
            params=request.args,
            headers=headers,
            data=request.get_data(),
            cookies=request.cookies,
            allow_redirects=False,
            timeout=timeout,
        )

    except requests.RequestException as exc:

        return {
            "error": "Backend unavailable",
            "detail": str(exc)
        }, 502


    # ======================================
    # RETURN RESPONSE
    # ======================================

    excluded_headers = {
        "content-encoding",
        "content-length",
        "transfer-encoding",
        "connection",
    }

    response_headers = [

        (key, value)

        for key, value in resp.raw.headers.items()

        if key.lower() not in excluded_headers

    ]

    return Response(
        resp.content,
        resp.status_code,
        response_headers
    )

@frontend_app.route('/')
def home():
    g._resolved_target = 'index.html'
    return send_from_directory(FRONTEND_DIR, 'index.html')


@frontend_app.route('/<path:page>')
def serve_page_root(page):
    candidate = page if page.endswith('.html') else f"{page}.html"
    file_path = os.path.join(FRONTEND_DIR, candidate)
    if os.path.exists(file_path):
        g._resolved_target = candidate
        return send_from_directory(FRONTEND_DIR, candidate)

    file_path_raw = os.path.join(FRONTEND_DIR, page)
    if os.path.exists(file_path_raw) and not os.path.isdir(file_path_raw):
        g._resolved_target = page
        return send_from_directory(FRONTEND_DIR, page)

    alias_map = {
        'gates': 'lab/gates.html',
        'simulator': 'lab/simulator.html',
        'hardware': 'lab/hardware.html',
        'learn': 'basic/learn/hub.html',
        'hub': 'basic/learn/hub.html',
        'quiz': 'basic/learn/quiz.html',
        'qa': 'basic/learn/quiz.html',
        'boolean': 'basic/minimization/boolean.html',
        'kmap': 'basic/minimization/kmap.html',
        'truth-table': 'basic/minimization/truth-table.html',
        'experiments': 'experiments.html',
        'progress': 'progress.html',
        'login': 'login.html',
        'signup': 'signup.html',
        'users': 'users.html',
        'universities': 'universities.html',
        'qa-management': 'qa-management.html',
        'complete-profile': 'complete-profile.html',
    }
    cleaned = page.strip('/')
    if cleaned in alias_map:
        alias_target = os.path.join(FRONTEND_DIR, alias_map[cleaned])
        if os.path.exists(alias_target):
            g._resolved_target = alias_map[cleaned]
            return send_from_directory(FRONTEND_DIR, alias_map[cleaned])

    abort(404)


if __name__ == '__main__':
    port = int(os.getenv('FRONTEND_PORT', 8000))
    if not ensure_port_available('0.0.0.0', port, 'FRONTEND'):
        sys.exit(1)
    print(f"[FRONTEND] Live at: http://localhost:{port} (logs: logs/app.log, logs/errors.log)", flush=True)
    frontend_app.run(host='0.0.0.0', port=port, debug=True)
