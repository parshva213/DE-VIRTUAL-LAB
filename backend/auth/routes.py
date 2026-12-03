import re
from flask import Blueprint, jsonify, request, session, current_app
from werkzeug.security import generate_password_hash, check_password_hash
from backend.db import get_db
from backend.auth.utils import (
    generate_auth_token,
    get_current_user_from_request,
    get_is_update_column,
    normalize_is_active,
)

auth_bp = Blueprint('auth', __name__, url_prefix='/api/auth')


def _format_auth_user(user: dict) -> dict:
    return {
        'id': user['id'],
        'username': user['username'],
        'email': user['email'],
        'full_name': user['full_name'],
        'avatar_url': user['avatar_url'],
        'role': user['role'],
        'university_id': user.get('university_id'),
        'is_active': normalize_is_active(user.get('is_active', 'active')),
        'isUpdate': bool(user.get('isUpdate', True))
    }


@auth_bp.route('/check', methods=['GET'])
def auth_check():
    """Check if the current device/session is logged in."""
    user = get_current_user_from_request()
    if user:
        return jsonify({
            'status': 'ok',
            'authenticated': True,
            'user': _format_auth_user(user)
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

    if role not in ('student', 'instructor', 'hod', 'tester', 'admin'):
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
        is_update_col = get_is_update_column(db)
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

            # Insert new user (self-registered users have completed their profile)
            cur.execute(
                f"""
                INSERT INTO users (username, email, password_hash, full_name, role, {is_update_col})
                VALUES (%s, %s, %s, %s, %s, TRUE)
                RETURNING id, username, email, full_name, avatar_url, role, university_id, is_active, {is_update_col} AS "isUpdate"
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
            'user': _format_auth_user(new_user)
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
        is_update_col = get_is_update_column(db)
        with db.cursor() as cur:
            cur.execute(
                f"""
                SELECT id, username, email, password_hash, full_name, avatar_url, role, is_active, university_id,
                       {is_update_col} AS "isUpdate"
                FROM users
                WHERE LOWER(username) = LOWER(%s) OR LOWER(email) = LOWER(%s)
                """,
                (identifier, identifier)
            )
            user = cur.fetchone()

        if not user or not check_password_hash(user['password_hash'], password):
            return jsonify({'status': 'error', 'message': 'Invalid username or password'}), 401

        status_val = normalize_is_active(user.get('is_active'))
        if status_val != 'active':
            status_messages = {
                'university_inactive': 'Your university is currently inactive. Please contact the administrator.',
                'university_access_revork': 'Your university access has been revoked.',
                'inactive': 'This account has been deactivated',
            }
            return jsonify({'status': 'error', 'message': status_messages.get(status_val, 'This account has been deactivated')}), 403

        # Set session and generate token
        session['user_id'] = user['id']
        token = generate_auth_token(user['id'])

        return jsonify({
            'status': 'ok',
            'message': 'Login successful',
            'token': token,
            'user': _format_auth_user(user)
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


@auth_bp.route('/complete-profile', methods=['POST'])
def auth_complete_profile():
    """Allow newly provisioned users (isUpdate=False) to set password, full_name, and username while keeping email fixed."""
    user = get_current_user_from_request()
    if not user:
        return jsonify({'status': 'error', 'message': 'Authentication required'}), 401

    data = request.get_json(silent=True) or {}
    full_name = (data.get('full_name') or '').strip()
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''

    if not full_name or len(full_name) > 120:
        return jsonify({'status': 'error', 'message': 'Full name is required (max 120 characters)'}), 400

    if not username or len(username) < 3 or len(username) > 50:
        return jsonify({'status': 'error', 'message': 'Username must be between 3 and 50 characters'}), 400

    if not re.match(r'^[a-zA-Z0-9_\-]+$', username):
        return jsonify({'status': 'error', 'message': 'Username can only contain letters, numbers, hyphens, and underscores'}), 400

    if not password or len(password) < 6:
        return jsonify({'status': 'error', 'message': 'Password must be at least 6 characters long'}), 400

    password_hash = generate_password_hash(password)

    try:
        db = get_db()
        is_update_col = get_is_update_column(db)
        with db.cursor() as cur:
            cur.execute(
                "SELECT id FROM users WHERE LOWER(username) = LOWER(%s) AND id <> %s",
                (username, user['id'])
            )
            if cur.fetchone():
                return jsonify({'status': 'error', 'message': 'Username is already taken'}), 400

            cur.execute(
                f"""
                UPDATE users
                SET full_name = %s,
                    username = %s,
                    password_hash = %s,
                    {is_update_col} = TRUE,
                    updated_at = NOW()
                WHERE id = %s
                RETURNING id, username, email, full_name, avatar_url, role, university_id, is_active, {is_update_col} AS "isUpdate"
                """,
                (full_name, username, password_hash, user['id'])
            )
            updated_user = cur.fetchone()
        db.commit()

        return jsonify({
            'status': 'ok',
            'message': 'Profile updated successfully',
            'user': _format_auth_user(updated_user)
        }), 200
    except Exception as exc:
        current_app.logger.error("Complete profile error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500
