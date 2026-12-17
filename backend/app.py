import os
import sys
from flask import Flask, jsonify
from flask_cors import CORS

from backend.db import init_db, check_db_connection
from backend.migrations import run_migrations
from backend.logger import attach_request_logger, ensure_port_available, MAGENTA
from backend.auth.routes import auth_bp
from backend.simulator.routes import simulator_bp
from backend.progress.routes import progress_bp
from backend.hardware.routes import hardware_bp
from backend.users.routes import users_bp
from backend.qa.routes import qa_bp
from backend.universities.routes import universities_bp
from backend.quiz.routes import quiz_bp


def create_app():
    """Application factory for Digital Electronics Virtual Lab backend."""
    app = Flask(__name__)
    app.secret_key = os.environ.get('FLASK_SECRET_KEY', 'de-virtual-lab-secret-key-2026')

    # Allow cross-origin requests from the frontend server (e.g., port 8000 on localhost or LAN IP)
    CORS(app, resources={r"/api/*": {"origins": "*"}}, supports_credentials=True)

    # Initialize PostgreSQL database integration
    init_db(app)

    # Attach unified terminal + file request/error logging (dev & production)
    attach_request_logger(app, "BACKEND", MAGENTA)

    # Run any pending SQL migrations from database/migrations/ on startup
    if os.getenv('SKIP_AUTO_MIGRATIONS') != '1':
        try:
            applied = run_migrations(logger=app.logger)
            if applied:
                print(f"[MIGRATIONS] Applied {len(applied)} migration(s): {', '.join(applied)}", flush=True)
        except Exception as exc:
            app.logger.error("Auto-migration check failed: %s", exc)
            print(f"[MIGRATIONS] Warning: auto-migration failed: {exc}", flush=True)

    # Register modular API blueprints:
    # 1. Auth: /api/auth (check, register, login, logout)
    app.register_blueprint(auth_bp)

    # 2. Simulator: /api/circuits (CRUD, cloud save, components & SVG points)
    app.register_blueprint(simulator_bp)

    # 3. Progress: /api/progress (metrics calculation, experiment progress, activities)
    app.register_blueprint(progress_bp)

    # 4. Hardware: /api/hardware (trainer kit boards, TTL ICs, status & controls)
    app.register_blueprint(hardware_bp)

    # 5. Users Management (Admin-only, users table only): /api/users
    app.register_blueprint(users_bp)

    # 6. QA Management (Admin-only): /api/qa-management
    app.register_blueprint(qa_bp)

    # 7. Universities Management: /api/universities
    app.register_blueprint(universities_bp)

    # 8. Quiz Questions: /api/quiz/questions
    app.register_blueprint(quiz_bp)

    # Health Checks
    @app.route('/api/health')
    def health():
        return jsonify({'status': 'ok', 'service': 'backend'}), 200

    @app.route('/api/health/db')
    def health_db():
        ok, error = check_db_connection()
        if ok:
            return jsonify({'status': 'ok', 'database': 'connected'}), 200
        return jsonify({'status': 'error', 'database': 'disconnected', 'detail': error}), 500

    return app


app = create_app()

if __name__ == '__main__':
    port = int(os.getenv('BACKEND_PORT', 5000))
    if not ensure_port_available('0.0.0.0', port, 'BACKEND'):
        sys.exit(1)
    print(f"[BACKEND ] Live at: http://localhost:{port} (logs: logs/app.log, logs/errors.log)", flush=True)
    app.run(host='0.0.0.0', port=port, debug=True)
