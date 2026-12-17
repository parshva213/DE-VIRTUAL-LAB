from functools import wraps
import os
from flask import request, session, current_app, jsonify
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from backend.db import get_db

TOKEN_MAX_AGE = 86400 * 30  # 30 days
_CACHED_IS_UPDATE_COL = None
USER_STATUS_VALUES = ('active', 'inactive', 'university_inactive', 'university_access_revork')


def normalize_is_active(value) -> str:
    """Normalize boolean or string is_active values into canonical status strings."""
    if isinstance(value, bool):
        return 'active' if value else 'inactive'
    text = str(value if value is not None else 'inactive').strip().lower()
    if text in ('true', 't', '1', 'active'):
        return 'active'
    if text in ('false', 'f', '0', 'inactive'):
        return 'inactive'
    if text in USER_STATUS_VALUES:
        return text
    return 'inactive'


def is_active_status(value) -> bool:
    """Return True only when the user status represents an active account."""
    return normalize_is_active(value) == 'active'


def get_is_update_column(db) -> str:
    """Detect the exact PostgreSQL column identifier for isUpdate/isupdate/is_update."""
    global _CACHED_IS_UPDATE_COL
    if _CACHED_IS_UPDATE_COL is not None:
        return _CACHED_IS_UPDATE_COL

    try:
        with db.cursor() as cur:
            cur.execute(
                """
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = 'users'
                  AND LOWER(column_name) IN ('isupdate', 'is_update')
                ORDER BY CASE WHEN column_name = 'isUpdate' THEN 0 ELSE 1 END
                LIMIT 1
                """
            )
            row = cur.fetchone()
            if isinstance(row, dict) and row.get('column_name'):
                _CACHED_IS_UPDATE_COL = f'"{row["column_name"]}"'
                return _CACHED_IS_UPDATE_COL
    except Exception:
        pass

    return '"isUpdate"'


def get_serializer():
    secret_key = current_app.secret_key or os.environ.get('FLASK_SECRET_KEY', 'de-virtual-lab-secret-key-2026')
    return URLSafeTimedSerializer(secret_key)


def generate_auth_token(user_id: int) -> str:
    """Generate a signed auth token for the user."""
    serializer = get_serializer()
    return serializer.dumps({'user_id': user_id})


def get_current_user_from_request():
    """Retrieve the authenticated user via session or Bearer/X-Auth-Token header."""
    user_id = session.get('user_id')

    # If not in session, check Authorization or X-Auth-Token header
    if not user_id:
        auth_header = request.headers.get('Authorization', '')
        token = None
        if auth_header.startswith('Bearer '):
            token = auth_header.split(' ', 1)[1].strip()
        elif request.headers.get('X-Auth-Token'):
            token = request.headers.get('X-Auth-Token').strip()

        if token:
            try:
                serializer = get_serializer()
                data = serializer.loads(token, max_age=TOKEN_MAX_AGE)
                user_id = data.get('user_id')
            except (BadSignature, SignatureExpired):
                user_id = None

    if not user_id:
        return None

    try:
        db = get_db()
        is_update_col = get_is_update_column(db)
        with db.cursor() as cur:
            cur.execute(
                f"""
                SELECT id, username, email, full_name, avatar_url, role, is_active, university_id,
                       {is_update_col} AS "isUpdate"
                FROM users
                WHERE id = %s AND LOWER(is_active::text) IN ('active', 'true', 't', '1')
                """,
                (user_id,)
            )
            return cur.fetchone()
    except Exception as exc:
        current_app.logger.error("Failed to query user: %s", exc)
        return None


def is_admin_user(user) -> bool:
    """Return True if the given user record has the admin role."""
    return bool(user and str(user.get('role') or '').strip().lower() == 'admin')


def is_user_manager(user) -> bool:
    """Return True if the user role can manage users (admin, hod, instructor)."""
    return bool(user and str(user.get('role') or '').strip().lower() in ('admin', 'hod', 'instructor'))


def is_quiz_manager(user) -> bool:
    """Return True if the user role can add or remove quiz questions (hod, instructor)."""
    return bool(user and str(user.get('role') or '').strip().lower() in ('hod', 'instructor'))


def admin_required(fn):
    """Decorator enforcing authenticated admin access for route handlers."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user_from_request()
        if not user:
            return jsonify({'status': 'error', 'message': 'Authentication required'}), 401
        if not is_admin_user(user):
            return jsonify({'status': 'error', 'message': 'Admin access required'}), 403
        return fn(user, *args, **kwargs)
    return wrapper


def user_management_required(fn):
    """Decorator allowing access to roles that manage users (admin, hod, instructor)."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user_from_request()
        if not user:
            return jsonify({'status': 'error', 'message': 'Authentication required'}), 401
        if not is_user_manager(user):
            return jsonify({'status': 'error', 'message': 'Access denied'}), 403
        return fn(user, *args, **kwargs)
    return wrapper


def quiz_management_required(fn):
    """Decorator enforcing hod or instructor access for quiz question management."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user_from_request()
        if not user:
            return jsonify({'status': 'error', 'message': 'Authentication required'}), 401
        if not is_quiz_manager(user):
            return jsonify({'status': 'error', 'message': 'Only HOD or Instructor can manage quiz questions'}), 403
        return fn(user, *args, **kwargs)
    return wrapper
