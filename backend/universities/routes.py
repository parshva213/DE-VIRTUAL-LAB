from flask import Blueprint, jsonify, request, current_app
from backend.db import get_db
from backend.auth.utils import admin_required, user_management_required

universities_bp = Blueprint('universities', __name__, url_prefix='/api/universities')


def _serialize_university(row: dict) -> dict:
    return {
        'id': row['id'],
        'name': row['name'],
        'is_active': bool(row['is_active']),
        'created_at': row['created_at'].isoformat() if row.get('created_at') else None,
        'updated_at': row['updated_at'].isoformat() if row.get('updated_at') else None,
    }


@universities_bp.route('', methods=['GET'])
@user_management_required
def list_universities(current_user):
    """Admin sees all universities; HOD/instructor see only their own university."""
    role = str(current_user.get('role') or '').strip().lower()
    try:
        db = get_db()
        with db.cursor() as cur:
            if role == 'admin':
                cur.execute(
                    """
                    SELECT id, name, is_active, created_at, updated_at
                    FROM university
                    ORDER BY id ASC
                    """
                )
            else:
                uni_id = current_user.get('university_id')
                if not uni_id:
                    return jsonify({'status': 'ok', 'universities': []}), 200
                cur.execute(
                    """
                    SELECT id, name, is_active, created_at, updated_at
                    FROM university
                    WHERE id = %s
                    """,
                    (uni_id,)
                )
            rows = cur.fetchall()

        return jsonify({
            'status': 'ok',
            'count': len(rows),
            'universities': [_serialize_university(r) for r in rows]
        }), 200
    except Exception as exc:
        current_app.logger.error("List universities error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@universities_bp.route('', methods=['POST'])
@admin_required
def create_university(admin_user):
    """Create a new university (admin-only)."""
    data = request.get_json(silent=True) or {}
    name = (data.get('name') or '').strip()
    is_active = True if data.get('is_active') is None else bool(data.get('is_active'))

    if not name or len(name) > 200:
        return jsonify({'status': 'error', 'message': 'University name is required (max 200 characters)'}), 400

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute("SELECT id FROM university WHERE LOWER(name) = LOWER(%s)", (name,))
            if cur.fetchone():
                return jsonify({'status': 'error', 'message': 'University with this name already exists'}), 400

            cur.execute(
                """
                INSERT INTO university (name, is_active)
                VALUES (%s, %s)
                RETURNING id, name, is_active, created_at, updated_at
                """,
                (name, is_active)
            )
            created = cur.fetchone()
        db.commit()

        return jsonify({
            'status': 'ok',
            'message': 'University created successfully',
            'university': _serialize_university(created)
        }), 201
    except Exception as exc:
        current_app.logger.error("Create university error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@universities_bp.route('/<int:university_id>', methods=['PATCH'])
@admin_required
def update_university(admin_user, university_id: int):
    """Update university name or is_active status (admin-only) and cascade university_inactive to its users."""
    data = request.get_json(silent=True) or {}
    updates = []
    params = []

    if 'name' in data:
        name = (data.get('name') or '').strip()
        if not name or len(name) > 200:
            return jsonify({'status': 'error', 'message': 'University name must be 1-200 characters'}), 400
        updates.append("name = %s")
        params.append(name)

    has_status_change = 'is_active' in data
    new_is_active = bool(data['is_active']) if has_status_change else None
    if has_status_change:
        updates.append("is_active = %s")
        params.append(new_is_active)

    if not updates:
        return jsonify({'status': 'error', 'message': 'No valid fields provided'}), 400

    updates.append("updated_at = NOW()")
    params.append(university_id)

    try:
        db = get_db()
        with db.cursor() as cur:
            if 'name' in data:
                cur.execute(
                    "SELECT id FROM university WHERE LOWER(name) = LOWER(%s) AND id <> %s",
                    (data['name'].strip(), university_id)
                )
                if cur.fetchone():
                    return jsonify({'status': 'error', 'message': 'Another university already uses this name'}), 400

            cur.execute(
                f"""
                UPDATE university
                SET {', '.join(updates)}
                WHERE id = %s
                RETURNING id, name, is_active, created_at, updated_at
                """,
                tuple(params)
            )
            updated = cur.fetchone()
            if not updated:
                db.rollback()
                return jsonify({'status': 'error', 'message': 'University not found'}), 404

            # Sync university users' status when university active state changes
            if has_status_change:
                if not new_is_active:
                    cur.execute(
                        """
                        UPDATE users
                        SET is_active = 'university_inactive', updated_at = NOW()
                        WHERE university_id = %s AND LOWER(is_active::text) = 'active'
                        """,
                        (university_id,)
                    )
                else:
                    cur.execute(
                        """
                        UPDATE users
                        SET is_active = 'active', updated_at = NOW()
                        WHERE university_id = %s AND LOWER(is_active::text) = 'university_inactive'
                        """,
                        (university_id,)
                    )

        db.commit()
        return jsonify({
            'status': 'ok',
            'message': 'University updated successfully',
            'university': _serialize_university(updated)
        }), 200
    except Exception as exc:
        current_app.logger.error("Update university error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@universities_bp.route('/<int:university_id>', methods=['DELETE'])
@admin_required
def delete_university(admin_user, university_id: int):
    """Delete a university if no users remain assigned (or unlink and mark inactive)."""
    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM users WHERE university_id = %s", (university_id,))
            count_row = cur.fetchone()
            if count_row and (count_row.get('cnt') or 0) > 0:
                return jsonify({
                    'status': 'error',
                    'message': 'Cannot delete university while users are still assigned to it. Deactivate it or reassign/delete its users first.'
                }), 400

            cur.execute("DELETE FROM university WHERE id = %s RETURNING id", (university_id,))
            deleted = cur.fetchone()
        db.commit()

        if not deleted:
            return jsonify({'status': 'error', 'message': 'University not found'}), 404

        return jsonify({'status': 'ok', 'message': 'University deleted successfully'}), 200
    except Exception as exc:
        current_app.logger.error("Delete university error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500
