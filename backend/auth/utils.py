import os
from flask import request, session, current_app
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from backend.db import get_db

TOKEN_MAX_AGE = 86400 * 30  # 30 days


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
        with db.cursor() as cur:
            cur.execute(
                """
                SELECT id, username, email, full_name, avatar_url, role, is_active
                FROM users
                WHERE id = %s AND is_active = TRUE
                """,
                (user_id,)
            )
            return cur.fetchone()
    except Exception as exc:
        current_app.logger.error("Failed to query user: %s", exc)
        return None
