import re
from flask import Blueprint, jsonify, request, current_app
from werkzeug.security import generate_password_hash
from backend.db import get_db
from backend.auth.utils import (
    user_management_required,
    get_is_update_column,
    normalize_is_active,
)

users_bp = Blueprint('users', __name__, url_prefix='/api/users')

ALL_ROLES = ('student', 'instructor', 'hod', 'tester', 'admin')
PLATFORM_ROLES = ('admin', 'tester')
UNIVERSITY_ROLES = ('hod', 'instructor', 'student')
UNIVERSITY_STATUS_VALUES = ('active', 'university_inactive', 'university_access_revork')
PLATFORM_STATUS_VALUES = ('active', 'inactive')
MAX_STUDENT_BATCH = 500


def _serialize_user(row: dict) -> dict:
    """Serialize a row from the users table without exposing password_hash."""
    return {
        'id': row['id'],
        'username': row['username'],
        'email': row['email'],
        'full_name': row['full_name'] if row['full_name'] is not None else '',
        'avatar_url': row['avatar_url'],
        'role': row['role'],
        'is_active': normalize_is_active(row.get('is_active')),
        'university_id': row.get('university_id'),
        'isUpdate': bool(row.get('isUpdate', False)),
        'created_at': row['created_at'].isoformat() if row.get('created_at') else None,
        'updated_at': row['updated_at'].isoformat() if row.get('updated_at') else None,
    }


def _manageable_roles(actor_role: str) -> tuple[str, ...]:
    role = (actor_role or '').strip().lower()
    if role == 'admin':
        return ALL_ROLES
    if role == 'hod':
        return ('instructor', 'student')
    if role == 'instructor':
        return ('student',)
    return ()


def _can_manage_target(actor: dict, target: dict) -> bool:
    actor_role = str(actor.get('role') or '').strip().lower()
    target_role = str(target.get('role') or '').strip().lower()
    if actor_role == 'admin':
        return True
    actor_uni = actor.get('university_id')
    target_uni = target.get('university_id')
    if not actor_uni or actor_uni != target_uni:
        return False
    return target_role in _manageable_roles(actor_role)


def _expand_enrollment_range(start_raw: str, end_raw: str) -> list[str]:
    """Expand inclusive enrollment range supporting plain integers, zero-padded numbers, or prefix+digits."""
    start_str = (start_raw or '').strip()
    end_str = (end_raw or '').strip()
    if not start_str or not end_str:
        raise ValueError('Start enrollment and end enrollment are required')

    m_start = re.match(r'^([a-zA-Z0-9_\-]*?)(\d+)$', start_str)
    m_end = re.match(r'^([a-zA-Z0-9_\-]*?)(\d+)$', end_str)
    if not m_start or not m_end:
        raise ValueError('Enrollments must end with digits (e.g. 101 to 110 or 24CE001 to 24CE010)')

    start_prefix, start_digits = m_start.group(1), m_start.group(2)
    end_prefix, end_digits = m_end.group(1), m_end.group(2)

    if start_prefix.lower() != end_prefix.lower():
        raise ValueError('Start and end enrollment prefixes must match')

    start_num = int(start_digits)
    end_num = int(end_digits)
    if start_num > end_num:
        raise ValueError('Start enrollment must be less than or equal to end enrollment')

    count = end_num - start_num + 1
    if count > MAX_STUDENT_BATCH:
        raise ValueError(f'Cannot create more than {MAX_STUDENT_BATCH} student accounts in a single batch')

    use_padding = start_digits.startswith('0') or len(start_digits) == len(end_digits)
    pad_width = max(len(start_digits), len(end_digits)) if use_padding else 0

    enrollments = []
    for num in range(start_num, end_num + 1):
        num_str = str(num).zfill(pad_width) if pad_width else str(num)
        enr = f'{start_prefix}{num_str}'
        if len(enr) > 50 or not re.match(r'^[a-zA-Z0-9_\-]+$', enr):
            raise ValueError(f'Invalid enrollment value generated: {enr}')
        enrollments.append(enr)
    return enrollments


def _generate_unique_username(cur, email: str, fallback: str = 'user') -> str:
    """Derive a unique username from an email local part."""
    local_part = (email.split('@', 1)[0] or fallback)
    base = re.sub(r'[^a-zA-Z0-9_\-]+', '_', local_part).strip('_-') or fallback
    if len(base) < 3:
        base = f'{base}_usr'
    base = base[:42]

    candidate = base
    suffix = 1
    while True:
        cur.execute("SELECT 1 FROM users WHERE LOWER(username) = LOWER(%s)", (candidate,))
        if not cur.fetchone():
            return candidate
        candidate = f'{base}_{suffix}'
        suffix += 1


def _resolve_status_for_role(raw_status, target_role: str, actor_role: str, university_active: bool = True) -> str:
    """Validate and resolve the status string according to target role and actor permissions."""
    role = (target_role or '').strip().lower()
    if role in PLATFORM_ROLES:
        if isinstance(raw_status, bool):
            return 'active' if raw_status else 'inactive'
        val = str(raw_status or 'active').strip().lower()
        if val not in PLATFORM_STATUS_VALUES:
            raise ValueError(f"Status for {role} must be 'active' or 'inactive'")
        return val

    # University-affiliated roles (hod, instructor, student)
    if isinstance(raw_status, bool):
        val = 'active' if raw_status else 'university_access_revork'
    else:
        val = str(raw_status or 'active').strip().lower()
        if val == 'inactive':
            val = 'university_access_revork'

    allowed = UNIVERSITY_STATUS_VALUES if actor_role == 'admin' else ('active', 'university_access_revork')
    if val not in allowed:
        raise ValueError(f"Status must be one of: {', '.join(allowed)}")

    if val == 'active' and not university_active:
        raise ValueError('Cannot activate user while their university is inactive')

    return val


@users_bp.route('', methods=['GET'])
@user_management_required
def list_users(current_user):
    """Return records from the users table only, scoped by the caller's role and university."""
    requested_table = (request.args.get('table') or 'users').strip().lower()
    if requested_table != 'users':
        return jsonify({
            'status': 'error',
            'message': 'Access denied: only the users table is accessible from this endpoint'
        }), 403

    actor_role = str(current_user.get('role') or '').strip().lower()
    actor_uni = current_user.get('university_id')

    if actor_role in ('hod', 'instructor') and not actor_uni:
        return jsonify({
            'status': 'error',
            'message': f'{actor_role.upper()} account is not assigned to any university'
        }), 403

    try:
        db = get_db()
        is_update_col = get_is_update_column(db)
        with db.cursor() as cur:
            if actor_role == 'admin':
                cur.execute(
                    f"""
                    SELECT id, username, email, full_name, avatar_url, role, is_active, university_id,
                           {is_update_col} AS "isUpdate", created_at, updated_at
                    FROM users
                    ORDER BY id ASC
                    """
                )
            elif actor_role == 'hod':
                cur.execute(
                    f"""
                    SELECT id, username, email, full_name, avatar_url, role, is_active, university_id,
                           {is_update_col} AS "isUpdate", created_at, updated_at
                    FROM users
                    WHERE university_id = %s AND LOWER(role) IN ('instructor', 'student')
                    ORDER BY id ASC
                    """,
                    (actor_uni,)
                )
            else:  # instructor
                cur.execute(
                    f"""
                    SELECT id, username, email, full_name, avatar_url, role, is_active, university_id,
                           {is_update_col} AS "isUpdate", created_at, updated_at
                    FROM users
                    WHERE university_id = %s AND LOWER(role) = 'student'
                    ORDER BY id ASC
                    """,
                    (actor_uni,)
                )
            rows = cur.fetchall()

        return jsonify({
            'status': 'ok',
            'table': 'users',
            'count': len(rows),
            'manageable_roles': list(_manageable_roles(actor_role)),
            'users': [_serialize_user(r) for r in rows]
        }), 200
    except Exception as exc:
        current_app.logger.error("List users error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@users_bp.route('/<int:user_id>/status', methods=['PATCH'])
@user_management_required
def update_user_status(current_user, user_id: int):
    """Update status for a user within the caller's role & university scope."""
    data = request.get_json(silent=True) or {}
    if 'is_active' not in data and 'status' not in data:
        return jsonify({'status': 'error', 'message': 'is_active status is required'}), 400

    raw_status = data.get('is_active') if 'is_active' in data else data.get('status')
    actor_role = str(current_user.get('role') or '').strip().lower()

    try:
        db = get_db()
        is_update_col = get_is_update_column(db)
        with db.cursor() as cur:
            cur.execute(
                f"""
                SELECT id, username, email, full_name, avatar_url, role, is_active, university_id,
                       {is_update_col} AS "isUpdate", created_at, updated_at
                FROM users
                WHERE id = %s
                """,
                (user_id,)
            )
            target = cur.fetchone()
            if not target:
                return jsonify({'status': 'error', 'message': 'User not found'}), 404

            if not _can_manage_target(current_user, target):
                return jsonify({'status': 'error', 'message': 'You are not permitted to manage this user'}), 403

            uni_active = True
            if target.get('university_id'):
                cur.execute("SELECT is_active FROM university WHERE id = %s", (target['university_id'],))
                uni_row = cur.fetchone()
                uni_active = bool(uni_row['is_active']) if uni_row else True

            try:
                next_status = _resolve_status_for_role(raw_status, target['role'], actor_role, uni_active)
            except ValueError as val_err:
                return jsonify({'status': 'error', 'message': str(val_err)}), 400

            if user_id == current_user['id'] and next_status != 'active':
                return jsonify({'status': 'error', 'message': 'You cannot deactivate your own account'}), 400

            cur.execute(
                f"""
                UPDATE users
                SET is_active = %s,
                    updated_at = NOW()
                WHERE id = %s
                RETURNING id, username, email, full_name, avatar_url, role, is_active, university_id,
                          {is_update_col} AS "isUpdate", created_at, updated_at
                """,
                (next_status, user_id)
            )
            updated = cur.fetchone()
        db.commit()

        return jsonify({
            'status': 'ok',
            'message': f'User status updated to {next_status}',
            'user': _serialize_user(updated)
        }), 200
    except Exception as exc:
        current_app.logger.error("Update user status error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@users_bp.route('', methods=['POST'])
@user_management_required
def create_user(current_user):
    """Create users in the users table within the caller's role & university scope."""
    data = request.get_json(silent=True) or {}
    actor_role = str(current_user.get('role') or '').strip().lower()
    actor_uni = current_user.get('university_id')
    role = (data.get('role') or '').strip().lower()

    allowed_roles = _manageable_roles(actor_role)
    if role not in allowed_roles:
        return jsonify({
            'status': 'error',
            'message': f"Your role ({actor_role}) can only create: {', '.join(allowed_roles)}"
        }), 403

    try:
        db = get_db()
        is_update_col = get_is_update_column(db)

        # Resolve university_id (NULL for admin & tester; required for university roles)
        target_uni_id = None
        uni_active = True
        if role in UNIVERSITY_ROLES:
            if actor_role == 'admin':
                raw_uni_id = data.get('university_id')
                if raw_uni_id in (None, ''):
                    return jsonify({'status': 'error', 'message': 'University is required for this role'}), 400
                try:
                    target_uni_id = int(raw_uni_id)
                except (TypeError, ValueError):
                    return jsonify({'status': 'error', 'message': 'Invalid university_id'}), 400
            else:
                if not actor_uni:
                    return jsonify({'status': 'error', 'message': 'Your account is not assigned to a university'}), 403
                if data.get('university_id') not in (None, '') and int(data.get('university_id')) != int(actor_uni):
                    return jsonify({'status': 'error', 'message': 'You can only create users for your own university'}), 403
                target_uni_id = int(actor_uni)

            with db.cursor() as cur:
                cur.execute("SELECT id, is_active FROM university WHERE id = %s", (target_uni_id,))
                uni_row = cur.fetchone()
                if not uni_row:
                    return jsonify({'status': 'error', 'message': 'Selected university does not exist'}), 400
                uni_active = bool(uni_row['is_active'])

        # Resolve initial status
        raw_status = data.get('is_active', 'active')
        if role in UNIVERSITY_ROLES and not uni_active:
            initial_status = 'university_inactive'
        else:
            try:
                initial_status = _resolve_status_for_role(raw_status, role, actor_role, uni_active)
            except ValueError as val_err:
                return jsonify({'status': 'error', 'message': str(val_err)}), 400

        # Batch student provisioning
        if role == 'student':
            start_enr = data.get('start_enrollment') or ''
            end_enr = data.get('end_enrollment') or ''
            raw_domain = (data.get('mail_domain') or data.get('mail_protocol') or data.get('email_domain') or '').strip().lstrip('@').lower()

            if not raw_domain or '@' in raw_domain or '.' not in raw_domain or ' ' in raw_domain:
                return jsonify({'status': 'error', 'message': 'A valid mail domain is required (e.g. university.edu)'}), 400

            try:
                enrollments = _expand_enrollment_range(start_enr, end_enr)
            except ValueError as val_err:
                return jsonify({'status': 'error', 'message': str(val_err)}), 400

            candidate_usernames = [e.lower() for e in enrollments]
            candidate_emails = [f'{e}@{raw_domain}'.lower() for e in enrollments]

            created_users = []
            skipped = []
            with db.cursor() as cur:
                cur.execute(
                    """
                    SELECT LOWER(username) AS uname, LOWER(email) AS uemail
                    FROM users
                    WHERE LOWER(username) = ANY(%s) OR LOWER(email) = ANY(%s)
                    """,
                    (candidate_usernames, candidate_emails)
                )
                existing_rows = cur.fetchall()
                existing_usernames = {r['uname'] for r in existing_rows}
                existing_emails = {r['uemail'] for r in existing_rows}

                for enr in enrollments:
                    email_val = f'{enr}@{raw_domain}'.lower()
                    if enr.lower() in existing_usernames or email_val in existing_emails:
                        skipped.append(enr)
                        continue

                    raw_password = f'DE_LAB_{enr}'
                    password_hash = generate_password_hash(raw_password)
                    cur.execute(
                        f"""
                        INSERT INTO users (username, email, password_hash, full_name, role, is_active, university_id, {is_update_col})
                        VALUES (%s, %s, %s, %s, 'student', %s, %s, FALSE)
                        RETURNING id, username, email, full_name, avatar_url, role, is_active, university_id,
                                  {is_update_col} AS "isUpdate", created_at, updated_at
                        """,
                        (enr, email_val, password_hash, '', initial_status, target_uni_id)
                    )
                    created_users.append(_serialize_user(cur.fetchone()))

            if not created_users:
                db.rollback()
                return jsonify({
                    'status': 'error',
                    'message': f"All enrollments already exist ({', '.join(skipped[:5])})"
                }), 400

            db.commit()
            return jsonify({
                'status': 'ok',
                'message': f'Created {len(created_users)} student account(s)' + (f' ({len(skipped)} skipped as duplicates)' if skipped else ''),
                'created_count': len(created_users),
                'skipped_count': len(skipped),
                'skipped': skipped,
                'users': created_users
            }), 201

        # 1-by-1 provisioning for instructor, hod, tester, admin
        full_name = (data.get('full_name') or '').strip()
        email = (data.get('email') or '').strip().lower()

        if not full_name or len(full_name) > 120:
            return jsonify({'status': 'error', 'message': 'Full name is required (max 120 characters)'}), 400

        if not email or '@' not in email or '.' not in email or ' ' in email:
            return jsonify({'status': 'error', 'message': 'A valid email address is required'}), 400

        prefix_char = full_name[0]
        raw_password = (data.get('password') or '').strip() if role in PLATFORM_ROLES else ''
        is_update_flag = bool(raw_password)
        if not raw_password:
            raw_password = f'DE_LAB_{prefix_char}'
        elif len(raw_password) < 6:
            return jsonify({'status': 'error', 'message': 'Password must be at least 6 characters long'}), 400

        password_hash = generate_password_hash(raw_password)
        explicit_username = (data.get('username') or '').strip() if role in PLATFORM_ROLES else ''

        with db.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE LOWER(email) = LOWER(%s)", (email,))
            if cur.fetchone():
                return jsonify({'status': 'error', 'message': 'Email is already registered'}), 400

            if explicit_username:
                if len(explicit_username) < 3 or len(explicit_username) > 50 or not re.match(r'^[a-zA-Z0-9_\-]+$', explicit_username):
                    return jsonify({'status': 'error', 'message': 'Invalid username format'}), 400
                cur.execute("SELECT id FROM users WHERE LOWER(username) = LOWER(%s)", (explicit_username,))
                if cur.fetchone():
                    return jsonify({'status': 'error', 'message': 'Username is already taken'}), 400
                username = explicit_username
            else:
                username = _generate_unique_username(cur, email, fallback=role)

            cur.execute(
                f"""
                INSERT INTO users (username, email, password_hash, full_name, role, is_active, university_id, {is_update_col})
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, username, email, full_name, avatar_url, role, is_active, university_id,
                          {is_update_col} AS "isUpdate", created_at, updated_at
                """,
                (username, email, password_hash, full_name, role, initial_status, target_uni_id, is_update_flag)
            )
            new_user = _serialize_user(cur.fetchone())

        db.commit()
        return jsonify({
            'status': 'ok',
            'message': f'{role.upper() if role == "hod" else role.capitalize()} created successfully (Password: {raw_password})',
            'default_password': raw_password,
            'user': new_user
        }), 201

    except Exception as exc:
        current_app.logger.error("Create user error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@users_bp.route('/<int:user_id>', methods=['PATCH'])
@user_management_required
def update_user(current_user, user_id: int):
    """Edit user details within caller's role & university permissions."""
    data = request.get_json(silent=True) or {}
    actor_role = str(current_user.get('role') or '').strip().lower()

    try:
        db = get_db()
        is_update_col = get_is_update_column(db)
        with db.cursor() as cur:
            cur.execute(
                f"""
                SELECT id, username, email, full_name, avatar_url, role, is_active, university_id,
                       {is_update_col} AS "isUpdate", created_at, updated_at
                FROM users
                WHERE id = %s
                """,
                (user_id,)
            )
            target = cur.fetchone()
            if not target:
                return jsonify({'status': 'error', 'message': 'User not found'}), 404

            if not _can_manage_target(current_user, target):
                return jsonify({'status': 'error', 'message': 'You are not permitted to edit this user'}), 403

            next_role = str(data.get('role') or target['role']).strip().lower()
            if next_role != target['role'].lower() and next_role not in _manageable_roles(actor_role):
                return jsonify({'status': 'error', 'message': f'Cannot assign role {next_role}'}), 403

            next_uni_id = target.get('university_id')
            if next_role in PLATFORM_ROLES:
                next_uni_id = None
            elif 'university_id' in data:
                if actor_role != 'admin':
                    if data['university_id'] not in (None, '') and int(data['university_id']) != int(current_user['university_id']):
                        return jsonify({'status': 'error', 'message': 'Cannot move user to another university'}), 403
                else:
                    raw_uni = data['university_id']
                    if raw_uni in (None, ''):
                        return jsonify({'status': 'error', 'message': 'University is required for this role'}), 400
                    next_uni_id = int(raw_uni)
                    cur.execute("SELECT id FROM university WHERE id = %s", (next_uni_id,))
                    if not cur.fetchone():
                        return jsonify({'status': 'error', 'message': 'Selected university does not exist'}), 400

            uni_active = True
            if next_uni_id:
                cur.execute("SELECT is_active FROM university WHERE id = %s", (next_uni_id,))
                u_row = cur.fetchone()
                uni_active = bool(u_row['is_active']) if u_row else True

            next_full_name = target['full_name'] if 'full_name' not in data else (data.get('full_name') or '').strip()
            next_username = target['username'] if 'username' not in data else (data.get('username') or '').strip()
            next_email = target['email'] if 'email' not in data else (data.get('email') or '').strip().lower()

            if not next_username or len(next_username) > 50 or not re.match(r'^[a-zA-Z0-9_\-]+$', next_username):
                return jsonify({'status': 'error', 'message': 'Invalid username'}), 400
            if not next_email or '@' not in next_email or '.' not in next_email:
                return jsonify({'status': 'error', 'message': 'Invalid email'}), 400

            cur.execute(
                "SELECT id FROM users WHERE (LOWER(username) = LOWER(%s) OR LOWER(email) = LOWER(%s)) AND id <> %s",
                (next_username, next_email, user_id)
            )
            if cur.fetchone():
                return jsonify({'status': 'error', 'message': 'Username or email already in use by another user'}), 400

            if 'is_active' in data or 'status' in data:
                raw_status = data.get('is_active') if 'is_active' in data else data.get('status')
                try:
                    next_status = _resolve_status_for_role(raw_status, next_role, actor_role, uni_active)
                except ValueError as val_err:
                    return jsonify({'status': 'error', 'message': str(val_err)}), 400
            else:
                next_status = normalize_is_active(target.get('is_active'))

            if user_id == current_user['id'] and next_status != 'active':
                return jsonify({'status': 'error', 'message': 'You cannot deactivate your own account'}), 400

            cur.execute(
                f"""
                UPDATE users
                SET full_name = %s,
                    username = %s,
                    email = %s,
                    role = %s,
                    university_id = %s,
                    is_active = %s,
                    updated_at = NOW()
                WHERE id = %s
                RETURNING id, username, email, full_name, avatar_url, role, is_active, university_id,
                          {is_update_col} AS "isUpdate", created_at, updated_at
                """,
                (next_full_name, next_username, next_email, next_role, next_uni_id, next_status, user_id)
            )
            updated = cur.fetchone()
        db.commit()

        return jsonify({
            'status': 'ok',
            'message': 'User updated successfully',
            'user': _serialize_user(updated)
        }), 200
    except Exception as exc:
        current_app.logger.error("Update user error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@users_bp.route('/<int:user_id>', methods=['DELETE'])
@user_management_required
def delete_user(current_user, user_id: int):
    """Delete a user within the caller's role & university permissions."""
    if user_id == current_user['id']:
        return jsonify({'status': 'error', 'message': 'You cannot delete your own account'}), 400

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute("SELECT id, role, university_id FROM users WHERE id = %s", (user_id,))
            target = cur.fetchone()
            if not target:
                return jsonify({'status': 'error', 'message': 'User not found'}), 404

            if not _can_manage_target(current_user, target):
                return jsonify({'status': 'error', 'message': 'You are not permitted to delete this user'}), 403

            cur.execute("DELETE FROM users WHERE id = %s RETURNING id", (user_id,))
            cur.fetchone()
        db.commit()

        return jsonify({'status': 'ok', 'message': 'User deleted successfully'}), 200
    except Exception as exc:
        current_app.logger.error("Delete user error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500
