# Python Libraries Used in `.py` Files

This document lists every **third-party Python package** and **Python standard library module** imported across the `.py` files in the **DE Virtual Lab** project, including the exact symbols used, where they are imported, and why each library is used.

---

## 1. Third-Party Python Libraries (`requirements.txt`)

| Library | Version (`requirements.txt`) | Imported Symbols | `.py` Files Using It | Why It Is Used |
|---|---|---|---|---|
| **Flask** | `3.1.3` | `Flask`, `Blueprint`, `Response`, `jsonify`, `request`, `session`, `g`, `current_app`, `send_from_directory`, `abort`, `redirect` | `frontend_server.py`, `backend/app.py`, `backend/db.py`, `backend/logger.py`, `backend/auth/routes.py`, `backend/auth/utils.py`, `backend/hardware/routes.py`, `backend/progress/routes.py`, `backend/qa/routes.py`, `backend/simulator/routes.py`, `backend/universities/routes.py`, `backend/users/routes.py` | Core web framework for both the backend API (`backend/app.py`) and the frontend static/proxy server (`frontend_server.py`). Handles routing, blueprints, JSON API responses, session cookies, request context (`g`, `request`, `current_app`), static file serving, and request/error logging hooks. |
| **flask-cors** | `6.0.5` | `CORS` | `backend/app.py` | Configures Cross-Origin Resource Sharing (`CORS(app, resources={r"/api/*": {"origins": "*"}}, supports_credentials=True)`) so the frontend server (port `8000` or LAN IP) can send authenticated requests with cookies/headers to the backend API (port `5000`). |
| **Werkzeug** | `3.1.9` | `generate_password_hash`, `check_password_hash` (`werkzeug.security`); `HTTPException` (`werkzeug.exceptions`) | `backend/auth/routes.py`, `backend/users/routes.py`, `backend/logger.py` | Hashes and verifies user passwords during registration, provisioning, and login, and preserves standard HTTP error codes (`404`, `405`) in the global exception logger. (Also powers Flask's underlying WSGI server and HTTP utilities.) |
| **itsdangerous** | `2.2.0` | `URLSafeTimedSerializer`, `BadSignature`, `SignatureExpired` | `backend/auth/utils.py` | Signs and verifies time-limited authentication tokens (`TOKEN_MAX_AGE = 30 days`) sent via `Authorization: Bearer` or `X-Auth-Token` headers. |
| **psycopg** & **psycopg-binary** | `3.3.6` | `psycopg`, `dict_row` (from `psycopg.rows`) | `backend/db.py` (used via `get_db()` across `backend/auth/`, `backend/progress/`, `backend/qa/`, `backend/simulator/`, `backend/universities/`, `backend/users/`) | PostgreSQL 3 database driver (plus prebuilt binary wheel) used to open per-request connections, execute parameterized SQL queries, return rows as Python `dict`s (`dict_row`), and commit transactions. |
| **python-dotenv** | `1.2.4` | `load_dotenv` (from `dotenv`) | `backend/db.py` | Loads environment variables (`DATABASE_URL`, `FLASK_SECRET_KEY`, host/port settings) from the root `.env` file into `os.environ`. |
| **requests** | `2.34.2` | `requests`, `requests.request`, `requests.RequestException` | `frontend_server.py` | Acts as the HTTP client inside `/api/<path:subpath>` (`proxy_api`) to forward API calls from the frontend server (port `8000`) to the Flask backend server (port `5000`). |

---

## 2. Python Standard Library Modules

| Module | Imported Symbols | `.py` Files Using It | Why It Is Used |
|---|---|---|---|
| **os** | `os.getenv`, `os.environ`, `os.path`, `os.makedirs`, `os.name`, `os.system` | `server.py`, `frontend_server.py`, `backend/app.py`, `backend/db.py`, `backend/logger.py`, `backend/auth/utils.py` | Reads port/host/database/secret environment variables, resolves directory paths (`frontend/`, `css/`, `js/`, `assets/`, `logs/`, `.env`), creates the `logs/` directory, and enables ANSI color codes on Windows (`os.system("")`). |
| **json** | `json.dumps` | `backend/simulator/routes.py`, `backend/progress/routes.py` | Serializes `circuit_json` (circuit components/wires) and `metadata` dictionaries into JSON strings for PostgreSQL `JSONB` columns. |
| **re** | `re.match` | `backend/auth/routes.py`, `backend/users/routes.py` | Validates usernames (`^[a-zA-Z0-9_\-]+$`) and cleans/validates email/username inputs during signup and user creation. |
| **functools** | `wraps` | `backend/auth/utils.py` | Preserves original function metadata on the `@admin_required` and `@user_management_required` route protection decorators. |
| **threading** | `threading.Lock`, `threading.Thread` | `server.py`, `backend/logger.py` | Runs the Flask backend server in a daemon thread alongside the frontend server in a single process, and synchronizes colored console/file log writes across threads. |
| **socket** | `socket.socket`, `AF_INET`, `SOCK_DGRAM` | `server.py` | Detects the machine's local LAN IP address (`get_local_ip()`) to print reachable network URLs on startup. |
| **time** | `time.perf_counter` | `backend/logger.py` | Measures per-request execution time in milliseconds (`elapsed_ms`) for request logging. |
| **datetime** | `datetime` | `backend/logger.py` | Formats current wall-clock timestamps (`HH:MM:SS`) in terminal request logs. |
| **logging** & **logging.handlers** | `logging.getLogger`, `RotatingFileHandler` | `backend/logger.py` | Suppresses duplicate `werkzeug` HTTP access logs (`setLevel(logging.ERROR)`) and writes rotating request/error log files (`logs/app.log`, `logs/errors.log`). |
| **traceback** | `traceback.format_exc` | `backend/logger.py` | Captures full stack traces on unhandled exceptions for terminal output and `logs/errors.log`. |

---

## 3. File-by-File Python Library Map

- **`server.py`:** `os`, `socket`, `threading`
- **`frontend_server.py`:** `os`, `requests`, `flask` (`Flask`, `Response`, `send_from_directory`, `abort`, `request`, `redirect`, `g`)
- **`backend/app.py`:** `os`, `flask` (`Flask`, `jsonify`), `flask_cors` (`CORS`)
- **`backend/db.py`:** `os`, `psycopg` (`psycopg`, `psycopg.rows.dict_row`), `dotenv` (`load_dotenv`), `flask` (`g`)
- **`backend/logger.py`:** `logging` (`logging`, `logging.handlers.RotatingFileHandler`), `os`, `threading`, `time`, `traceback`, `datetime`, `flask` (`g`, `jsonify`, `request`), `werkzeug.exceptions` (`HTTPException`)
- **`backend/auth/routes.py`:** `re`, `flask` (`Blueprint`, `jsonify`, `request`, `session`, `current_app`), `werkzeug.security` (`generate_password_hash`, `check_password_hash`)
- **`backend/auth/utils.py`:** `functools` (`wraps`), `os`, `flask` (`request`, `session`, `current_app`, `jsonify`), `itsdangerous` (`URLSafeTimedSerializer`, `BadSignature`, `SignatureExpired`)
- **`backend/hardware/routes.py`:** `flask` (`Blueprint`, `jsonify`, `request`, `current_app`)
- **`backend/progress/routes.py`:** `json`, `flask` (`Blueprint`, `jsonify`, `request`, `current_app`)
- **`backend/qa/routes.py`:** `flask` (`Blueprint`, `jsonify`, `request`, `current_app`)
- **`backend/simulator/routes.py`:** `json`, `flask` (`Blueprint`, `jsonify`, `request`, `current_app`)
- **`backend/universities/routes.py`:** `flask` (`Blueprint`, `jsonify`, `request`, `current_app`)
- **`backend/users/routes.py`:** `re`, `flask` (`Blueprint`, `jsonify`, `request`, `current_app`), `werkzeug.security` (`generate_password_hash`)
