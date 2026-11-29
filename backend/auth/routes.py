import re
from flask import Blueprint, jsonify, request, session, current_app
from werkzeug.security import generate_password_hash, check_password_hash
from backend.db import get_db
from backend.auth.utils import generate_auth_token, get_current_user_from_request

auth_bp = Blueprint('auth', __name__, url_prefix='/api/auth')


@auth_bp.route('/check', methods=['GET'])
def auth_check():
    """Check if the current device/session is logged in."""
    user = get_current_user_from_request()
    if user:
        return jsonify({
            'status': 'ok',
            'authenticated': True,
            'user': {
                'id': user['id'],
                'username': user['username'],
                'email': user['email'],
                'full_name': user['full_name'],
                'avatar_url': user['avatar_url'],
                'role': user['role']
            }
        }), 200

    return jsonify({
        'status': 'ok',
        'authenticated': False,
        'user': None
    }), 200


@auth_bp.route('/register', methods=['POST'])
def auth_register():
    """Register a new user in the PostgreSQL database."""
    data = request.get_json(silent=True) or {}
    username = (data.get('username') or '').strip()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    full_name = (data.get('full_name') or '').strip() or username
    role = (data.get('role') or 'student').strip().lower()

    if role not in ('student', 'instructor', 'tester', 'admin'):
        role = 'student'

    # Validation
    if not username or len(username) < 3 or len(username) > 50:
        return jsonify({'status': 'error', 'message': 'Username must be between 3 and 50 characters'}), 400

    if not re.match(r'^[a-zA-Z0-9_\-]+$', username):
        return jsonify({'status': 'error', 'message': 'Username can only contain letters, numbers, hyphens, and underscores'}), 400

    if not email or '@' not in email or '.' not in email:
        return jsonify({'status': 'error', 'message': 'A valid email address is required'}), 400

    if not password or len(password) < 6:
        return jsonify({'status': 'error', 'message': 'Password must be at least 6 characters long'}), 400

    password_hash = generate_password_hash(password)

    try:
        db = get_db()
        with db.cursor() as cur:
            # Check if username or email already exists
            cur.execute(
                "SELECT id, username, email FROM users WHERE LOWER(username) = LOWER(%s) OR LOWER(email) = LOWER(%s)",
                (username, email)
            )
            existing = cur.fetchone()
            if existing:
                if existing['username'].lower() == username.lower():
                    return jsonify({'status': 'error', 'message': 'Username is already taken'}), 400
                return jsonify({'status': 'error', 'message': 'Email is already registered'}), 400

            # Insert new user
            cur.execute(
                """
                INSERT INTO users (username, email, password_hash, full_name, role)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id, username, email, full_name, avatar_url, role
                """,
                (username, email, password_hash, full_name, role)
            )
            new_user = cur.fetchone()
        db.commit()

        # Set session and generate token
        session['user_id'] = new_user['id']
        token = generate_auth_token(new_user['id'])

        return jsonify({
            'status': 'ok',
            'message': 'Account registered successfully',
            'token': token,
            'user': {
                'id': new_user['id'],
                'username': new_user['username'],
                'email': new_user['email'],
                'full_name': new_user['full_name'],
                'avatar_url': new_user['avatar_url'],
                'role': new_user['role']
            }
        }), 201

    except Exception as exc:
        current_app.logger.error("Registration error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@auth_bp.route('/login', methods=['POST'])
def auth_login():
    """Authenticate an existing user and establish session/token."""
    data = request.get_json(silent=True) or {}
    identifier = (data.get('username') or data.get('email') or '').strip()
    password = data.get('password') or ''

    if not identifier or not password:
        return jsonify({'status': 'error', 'message': 'Username/email and password are required'}), 400

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                SELECT id, username, email, password_hash, full_name, avatar_url, role, is_active
                FROM users
                WHERE LOWER(username) = LOWER(%s) OR LOWER(email) = LOWER(%s)
                """,
                (identifier, identifier)
            )
            user = cur.fetchone()

        if not user or not check_password_hash(user['password_hash'], password):
            return jsonify({'status': 'error', 'message': 'Invalid username or password'}), 401

        if not user['is_active']:
            return jsonify({'status': 'error', 'message': 'This account has been deactivated'}), 403

        # Set session and generate token
        session['user_id'] = user['id']
        token = generate_auth_token(user['id'])

        return jsonify({
            'status': 'ok',
            'message': 'Login successful',
            'token': token,
            'user': {
                'id': user['id'],
                'username': user['username'],
                'email': user['email'],
                'full_name': user['full_name'],
                'avatar_url': user['avatar_url'],
                'role': user['role']
            }
        }), 200

    except Exception as exc:
        current_app.logger.error("Login error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@auth_bp.route('/logout', methods=['POST', 'GET'])
def auth_logout():
    """Log out the current user session."""
    session.clear()
    return jsonify({
        'status': 'ok',
        'message': 'Logged out successfully'
    }), 200
