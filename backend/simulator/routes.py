import json
from flask import Blueprint, jsonify, request, current_app
from backend.db import get_db
from backend.auth.utils import get_current_user_from_request

simulator_bp = Blueprint('simulator', __name__, url_prefix='/api/circuits')


@simulator_bp.route('', methods=['GET'])
def list_circuits():
    """List all saved circuit projects for the authenticated user."""
    user = get_current_user_from_request()
    if not user:
        return jsonify({'status': 'ok', 'circuits': [], 'authenticated': False}), 200

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                SELECT id, title, description, is_public, created_at, updated_at,
                       jsonb_array_length(COALESCE(circuit_json->'components', '[]'::jsonb)) as component_count
                FROM saved_circuits
                WHERE user_id = %s
                ORDER BY updated_at DESC
                """,
                (user['id'],)
            )
            circuits = cur.fetchall()

        return jsonify({
            'status': 'ok',
            'authenticated': True,
            'circuits': [
                {
                    'id': c['id'],
                    'title': c['title'],
                    'description': c['description'],
                    'is_public': c['is_public'],
                    'component_count': c['component_count'] or 0,
                    'created_at': c['created_at'].isoformat() if c['created_at'] else None,
                    'updated_at': c['updated_at'].isoformat() if c['updated_at'] else None
                }
                for c in circuits
            ]
        }), 200
    except Exception as exc:
        current_app.logger.error("List circuits error: %s", exc)
        return jsonify({'status': 'error', 'message': str(exc)}), 500


@simulator_bp.route('/<int:circuit_id>', methods=['GET'])
def get_circuit(circuit_id: int):
    """Retrieve full circuit JSON details for editing."""
    user = get_current_user_from_request()
    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                SELECT id, user_id, title, description, circuit_json, is_public, created_at, updated_at
                FROM saved_circuits
                WHERE id = %s
                """,
                (circuit_id,)
            )
            circuit = cur.fetchone()

        if not circuit:
            return jsonify({'status': 'error', 'message': 'Circuit project not found'}), 404

        # If not public and user doesn't own it
        if not circuit['is_public'] and (not user or user['id'] != circuit['user_id']):
            return jsonify({'status': 'error', 'message': 'Unauthorized to view this circuit'}), 403

        return jsonify({
            'status': 'ok',
            'circuit': {
                'id': circuit['id'],
                'user_id': circuit['user_id'],
                'title': circuit['title'],
                'description': circuit['description'],
                'circuit_json': circuit['circuit_json'],
                'is_public': circuit['is_public'],
                'created_at': circuit['created_at'].isoformat() if circuit['created_at'] else None,
                'updated_at': circuit['updated_at'].isoformat() if circuit['updated_at'] else None
            }
        }), 200
    except Exception as exc:
        current_app.logger.error("Get circuit error: %s", exc)
        return jsonify({'status': 'error', 'message': str(exc)}), 500


@simulator_bp.route('', methods=['POST'])
def save_new_circuit():
    """Save a new circuit project (components, wires, svg points)."""
    user = get_current_user_from_request()
    if not user:
        return jsonify({'status': 'error', 'message': 'Authentication required to save circuit to cloud'}), 401

    data = request.get_json(silent=True) or {}
    title = (data.get('title') or 'Untitled Project').strip()
    description = (data.get('description') or '').strip()
    circuit_json = data.get('circuit_json') or {}
    is_public = bool(data.get('is_public', False))

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                INSERT INTO saved_circuits (user_id, title, description, circuit_json, is_public, created_at, updated_at)
                VALUES (%s, %s, %s, %s::jsonb, %s, NOW(), NOW())
                RETURNING id, title, description, created_at, updated_at
                """,
                (user['id'], title, description, json.dumps(circuit_json), is_public)
            )
            saved = cur.fetchone()
        db.commit()

        return jsonify({
            'status': 'ok',
            'message': 'Circuit project saved successfully',
            'circuit': {
                'id': saved['id'],
                'title': saved['title'],
                'description': saved['description'],
                'created_at': saved['created_at'].isoformat(),
                'updated_at': saved['updated_at'].isoformat()
            }
        }), 201
    except Exception as exc:
        current_app.logger.error("Save circuit error: %s", exc)
        return jsonify({'status': 'error', 'message': str(exc)}), 500


@simulator_bp.route('', methods=['PUT', 'PATCH'])
@simulator_bp.route('/<int:circuit_id>', methods=['PUT', 'PATCH'])
def update_circuit(circuit_id: int = None):
    """Update an existing circuit project."""
    user = get_current_user_from_request()
    if not user:
        return jsonify({'status': 'error', 'message': 'Authentication required'}), 401

    data = request.get_json(silent=True) or {}
    title = data.get('title')
    description = data.get('description')
    circuit_json = data.get('circuit_json')
    is_public = data.get('is_public')

    try:
        db = get_db()
        with db.cursor() as cur:
            if circuit_id is None:
                # Find user's latest circuit to update
                cur.execute(
                    "SELECT id FROM saved_circuits WHERE user_id = %s ORDER BY updated_at DESC LIMIT 1",
                    (user['id'],)
                )
                existing = cur.fetchone()
                if existing:
                    circuit_id = existing['id']
                else:
                    cur.execute(
                        """
                        INSERT INTO saved_circuits (user_id, title, description, circuit_json, is_public, created_at, updated_at)
                        VALUES (%s, %s, %s, %s::jsonb, %s, NOW(), NOW())
                        RETURNING id, title, updated_at
                        """,
                        (user['id'], (title or 'Untitled Circuit').strip(), (description or '').strip(), json.dumps(circuit_json or {}), False)
                    )
                    saved = cur.fetchone()
                    db.commit()
                    return jsonify({
                        'status': 'ok',
                        'message': 'Circuit saved successfully',
                        'circuit': {
                            'id': saved['id'],
                            'title': saved['title'],
                            'updated_at': saved['updated_at'].isoformat()
                        }
                    }), 200

            # Check ownership
            cur.execute("SELECT id, user_id FROM saved_circuits WHERE id = %s", (circuit_id,))
            existing = cur.fetchone()
            if not existing:
                return jsonify({'status': 'error', 'message': 'Circuit not found'}), 404
            if existing['user_id'] != user['id']:
                return jsonify({'status': 'error', 'message': 'You can only edit your own circuits'}), 403

            # Update fields
            fields = ["updated_at = NOW()"]
            params = []
            if title is not None:
                fields.append("title = %s")
                params.append(title.strip())
            if description is not None:
                fields.append("description = %s")
                params.append(description.strip())
            if circuit_json is not None:
                fields.append("circuit_json = %s::jsonb")
                params.append(json.dumps(circuit_json))
            if is_public is not None:
                fields.append("is_public = %s")
                params.append(bool(is_public))

            params.append(circuit_id)
            query = f"UPDATE saved_circuits SET {', '.join(fields)} WHERE id = %s RETURNING id, title, updated_at"
            cur.execute(query, tuple(params))
            updated = cur.fetchone()
        db.commit()

        return jsonify({
            'status': 'ok',
            'message': 'Circuit saved successfully',
            'circuit': {
                'id': updated['id'],
                'title': updated['title'],
                'updated_at': updated['updated_at'].isoformat()
            }
        }), 200
    except Exception as exc:
        current_app.logger.error("Update circuit error: %s", exc)
        return jsonify({'status': 'error', 'message': str(exc)}), 500


@simulator_bp.route('/<int:circuit_id>', methods=['DELETE'])
def delete_circuit(circuit_id: int):
    """Delete a circuit project."""
    user = get_current_user_from_request()
    if not user:
        return jsonify({'status': 'error', 'message': 'Authentication required'}), 401

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute("SELECT id, user_id FROM saved_circuits WHERE id = %s", (circuit_id,))
            existing = cur.fetchone()
            if not existing:
                return jsonify({'status': 'error', 'message': 'Circuit not found'}), 404
            if existing['user_id'] != user['id']:
                return jsonify({'status': 'error', 'message': 'Unauthorized'}), 403

            cur.execute("DELETE FROM saved_circuits WHERE id = %s", (circuit_id,))
        db.commit()

        return jsonify({'status': 'ok', 'message': 'Project deleted successfully'}), 200
    except Exception as exc:
        current_app.logger.error("Delete circuit error: %s", exc)
        return jsonify({'status': 'error', 'message': str(exc)}), 500
