import os
from flask import Flask, send_from_directory, abort

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
FRONTEND_DIR = os.path.join(BASE_DIR, 'frontend')
CSS_DIR = os.path.join(BASE_DIR, 'css')
JS_DIR = os.path.join(BASE_DIR, 'js')
ASSETS_DIR = os.path.join(BASE_DIR, 'assets')

frontend_app = Flask(__name__, static_folder=FRONTEND_DIR)


@frontend_app.route('/css/<path:filename>')
def serve_css(filename):
    return send_from_directory(CSS_DIR, filename)


@frontend_app.route('/js/<path:filename>')
def serve_js(filename):
    return send_from_directory(JS_DIR, filename)


@frontend_app.route('/assets/<path:filename>')
def serve_assets(filename):
    return send_from_directory(ASSETS_DIR, filename)


@frontend_app.route('/<path:sub>/css/<path:filename>')
def serve_sub_css(sub, filename):
    return send_from_directory(CSS_DIR, filename)


@frontend_app.route('/<path:sub>/js/<path:filename>')
def serve_sub_js(sub, filename):
    return send_from_directory(JS_DIR, filename)


@frontend_app.route('/<path:sub>/assets/<path:filename>')
def serve_sub_assets(sub, filename):
    return send_from_directory(ASSETS_DIR, filename)


@frontend_app.route('/')
def home():
    return send_from_directory(FRONTEND_DIR, 'index.html')


@frontend_app.route('/<path:page>')
def serve_page(page):
    candidate = page if page.endswith('.html') else f"{page}.html"
    file_path = os.path.join(FRONTEND_DIR, candidate)
    if os.path.exists(file_path):
        return send_from_directory(FRONTEND_DIR, candidate)

    file_path_raw = os.path.join(FRONTEND_DIR, page)
    if os.path.exists(file_path_raw) and not os.path.isdir(file_path_raw):
        return send_from_directory(FRONTEND_DIR, page)

    alias_map = {
        'simulator': 'lab/simulator.html',
        'learn': 'basic/learn/hub.html',
        'hub': 'basic/learn/hub.html',
        'quiz': 'basic/learn/quiz.html',
        'qa': 'basic/learn/quiz.html',
        'boolean': 'basic/minimization/boolean.html',
        'kmap': 'basic/minimization/kmap.html',
        'truth-table': 'basic/minimization/truth-table.html',
        'hardware': 'lab/hardware.html',
    }
    cleaned = page.strip('/')
    if cleaned in alias_map:
        alias_target = os.path.join(FRONTEND_DIR, alias_map[cleaned])
        if os.path.exists(alias_target):
            return send_from_directory(FRONTEND_DIR, alias_map[cleaned])

    abort(404)


if __name__ == '__main__':
    port = int(os.getenv('FRONTEND_PORT', 8000))
    frontend_app.run(host='0.0.0.0', port=port, debug=True)
