from flask import Flask, jsonify
from flask_cors import CORS
import os

try:
    from backend.db import init_db, check_db_connection
except ImportError:
    from db import init_db, check_db_connection

app = Flask(__name__)
app.secret_key = os.environ.get('FLASK_SECRET_KEY') or os.urandom(24)

# Allow cross-origin requests from the frontend server (e.g., port 8000 on localhost or LAN IP)
CORS(app, resources={r"/api/*": {"origins": "*"}})

# Initialize PostgreSQL database integration
init_db(app)


@app.route('/api/health')
def health():
    return jsonify({'status': 'ok', 'service': 'backend'}), 200


@app.route('/api/health/db')
def health_db():
    ok, error = check_db_connection()
    if ok:
        return jsonify({'status': 'ok', 'database': 'connected'}), 200
    return jsonify({'status': 'error', 'database': 'disconnected', 'detail': error}), 500


if __name__ == '__main__':
    port = int(os.getenv('BACKEND_PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
