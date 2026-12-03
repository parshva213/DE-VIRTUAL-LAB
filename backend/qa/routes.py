from flask import Blueprint, jsonify, request, current_app
from backend.db import get_db
from backend.auth.utils import admin_required

qa_bp = Blueprint('qa', __name__, url_prefix='/api/qa-management')

ALLOWED_REPORT_STATUSES = ('open', 'reviewed', 'dismissed')


@qa_bp.route('', methods=['GET'])
@admin_required
def get_qa_overview(admin_user):
    """Fetch QA questions, replies, and reports for admin QA management."""
    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                SELECT q.id, q.user_id, u.username AS author_username, q.title, q.body,
                       q.topic, q.is_resolved, q.upvotes, q.created_at, q.updated_at,
                       (SELECT COUNT(*) FROM qa_replies r WHERE r.question_id = q.id) AS reply_count
                FROM qa_questions q
                LEFT JOIN users u ON u.id = q.user_id
                ORDER BY q.created_at DESC, q.id DESC
                """
            )
            questions = cur.fetchall()

            cur.execute(
                """
                SELECT r.id, r.question_id, q.title AS question_title, r.user_id,
                       u.username AS author_username, r.parent_reply_id, r.body,
                       r.is_accepted, r.upvotes, r.created_at, r.updated_at
                FROM qa_replies r
                LEFT JOIN users u ON u.id = r.user_id
                LEFT JOIN qa_questions q ON q.id = r.question_id
                ORDER BY r.created_at DESC, r.id DESC
                """
            )
            replies = cur.fetchall()

            cur.execute(
                """
                SELECT rp.id, rp.reporter_id, u.username AS reporter_username,
                       rp.question_id, q.title AS question_title,
                       rp.reply_id, r.body AS reply_body,
                       rp.reason, rp.status, rp.created_at
                FROM qa_reports rp
                LEFT JOIN users u ON u.id = rp.reporter_id
                LEFT JOIN qa_questions q ON q.id = rp.question_id
                LEFT JOIN qa_replies r ON r.id = rp.reply_id
                ORDER BY rp.created_at DESC, rp.id DESC
                """
            )
            reports = cur.fetchall()

        return jsonify({
            'status': 'ok',
            'questions': [
                {
                    'id': q['id'],
                    'user_id': q['user_id'],
                    'author_username': q['author_username'] or f"User #{q['user_id']}",
                    'title': q['title'],
                    'body': q['body'],
                    'topic': q['topic'],
                    'is_resolved': bool(q['is_resolved']),
                    'upvotes': q['upvotes'] or 0,
                    'reply_count': q['reply_count'] or 0,
                    'created_at': q['created_at'].isoformat() if q['created_at'] else None,
                    'updated_at': q['updated_at'].isoformat() if q['updated_at'] else None,
                }
                for q in questions
            ],
            'replies': [
                {
                    'id': r['id'],
                    'question_id': r['question_id'],
                    'question_title': r['question_title'] or f"Question #{r['question_id']}",
                    'user_id': r['user_id'],
                    'author_username': r['author_username'] or f"User #{r['user_id']}",
                    'parent_reply_id': r['parent_reply_id'],
                    'body': r['body'],
                    'is_accepted': bool(r['is_accepted']),
                    'upvotes': r['upvotes'] or 0,
                    'created_at': r['created_at'].isoformat() if r['created_at'] else None,
                    'updated_at': r['updated_at'].isoformat() if r['updated_at'] else None,
                }
                for r in replies
            ],
            'reports': [
                {
                    'id': rp['id'],
                    'reporter_id': rp['reporter_id'],
                    'reporter_username': rp['reporter_username'] or f"User #{rp['reporter_id']}",
                    'question_id': rp['question_id'],
                    'question_title': rp['question_title'],
                    'reply_id': rp['reply_id'],
                    'reply_body': rp['reply_body'],
                    'reason': rp['reason'],
                    'status': rp['status'],
                    'created_at': rp['created_at'].isoformat() if rp['created_at'] else None,
                }
                for rp in reports
            ]
        }), 200
    except Exception as exc:
        current_app.logger.error("QA overview error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@qa_bp.route('/questions', methods=['POST'])
@admin_required
def create_qa_question(admin_user):
    """Create a new QA question entry as admin."""
    data = request.get_json(silent=True) or {}
    title = (data.get('title') or '').strip()
    body = (data.get('body') or '').strip()
    topic = (data.get('topic') or 'general').strip() or 'general'
    is_resolved = bool(data.get('is_resolved', False))

    if not title or len(title) > 200:
        return jsonify({'status': 'error', 'message': 'Title is required (max 200 characters)'}), 400
    if not body:
        return jsonify({'status': 'error', 'message': 'Question body is required'}), 400

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                INSERT INTO qa_questions (user_id, title, body, topic, is_resolved)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id, user_id, title, body, topic, is_resolved, upvotes, created_at, updated_at
                """,
                (admin_user['id'], title, body, topic[:80], is_resolved)
            )
            created = cur.fetchone()
        db.commit()

        return jsonify({
            'status': 'ok',
            'message': 'Question added successfully',
            'question': {
                'id': created['id'],
                'user_id': created['user_id'],
                'author_username': admin_user['username'],
                'title': created['title'],
                'body': created['body'],
                'topic': created['topic'],
                'is_resolved': bool(created['is_resolved']),
                'upvotes': created['upvotes'] or 0,
                'reply_count': 0,
                'created_at': created['created_at'].isoformat() if created['created_at'] else None,
                'updated_at': created['updated_at'].isoformat() if created['updated_at'] else None,
            }
        }), 201
    except Exception as exc:
        current_app.logger.error("Create QA question error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@qa_bp.route('/questions/<int:question_id>', methods=['PATCH'])
@admin_required
def update_qa_question(admin_user, question_id: int):
    """Update resolution status or fields of a QA question."""
    data = request.get_json(silent=True) or {}
    updates = []
    params = []

    if 'is_resolved' in data:
        updates.append("is_resolved = %s")
        params.append(bool(data['is_resolved']))
    if 'title' in data and (data.get('title') or '').strip():
        updates.append("title = %s")
        params.append(data['title'].strip()[:200])
    if 'body' in data and (data.get('body') or '').strip():
        updates.append("body = %s")
        params.append(data['body'].strip())
    if 'topic' in data and (data.get('topic') or '').strip():
        updates.append("topic = %s")
        params.append(data['topic'].strip()[:80])

    if not updates:
        return jsonify({'status': 'error', 'message': 'No valid fields provided'}), 400

    updates.append("updated_at = NOW()")
    params.append(question_id)

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                f"UPDATE qa_questions SET {', '.join(updates)} WHERE id = %s RETURNING id, is_resolved",
                tuple(params)
            )
            updated = cur.fetchone()
        db.commit()

        if not updated:
            return jsonify({'status': 'error', 'message': 'Question not found'}), 404

        return jsonify({
            'status': 'ok',
            'message': 'Question updated',
            'question_id': updated['id'],
            'is_resolved': bool(updated['is_resolved'])
        }), 200
    except Exception as exc:
        current_app.logger.error("Update QA question error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@qa_bp.route('/questions/<int:question_id>', methods=['DELETE'])
@admin_required
def delete_qa_question(admin_user, question_id: int):
    """Delete a QA question."""
    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute("DELETE FROM qa_questions WHERE id = %s RETURNING id", (question_id,))
            deleted = cur.fetchone()
        db.commit()

        if not deleted:
            return jsonify({'status': 'error', 'message': 'Question not found'}), 404

        return jsonify({'status': 'ok', 'message': 'Question deleted'}), 200
    except Exception as exc:
        current_app.logger.error("Delete QA question error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@qa_bp.route('/replies/<int:reply_id>', methods=['PATCH'])
@admin_required
def update_qa_reply(admin_user, reply_id: int):
    """Toggle accepted state or update a QA reply."""
    data = request.get_json(silent=True) or {}
    if 'is_accepted' not in data:
        return jsonify({'status': 'error', 'message': 'is_accepted field is required'}), 400

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                "UPDATE qa_replies SET is_accepted = %s, updated_at = NOW() WHERE id = %s RETURNING id, is_accepted",
                (bool(data['is_accepted']), reply_id)
            )
            updated = cur.fetchone()
        db.commit()

        if not updated:
            return jsonify({'status': 'error', 'message': 'Reply not found'}), 404

        return jsonify({
            'status': 'ok',
            'message': 'Reply updated',
            'reply_id': updated['id'],
            'is_accepted': bool(updated['is_accepted'])
        }), 200
    except Exception as exc:
        current_app.logger.error("Update QA reply error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@qa_bp.route('/replies/<int:reply_id>', methods=['DELETE'])
@admin_required
def delete_qa_reply(admin_user, reply_id: int):
    """Delete a QA reply."""
    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute("DELETE FROM qa_replies WHERE id = %s RETURNING id", (reply_id,))
            deleted = cur.fetchone()
        db.commit()

        if not deleted:
            return jsonify({'status': 'error', 'message': 'Reply not found'}), 404

        return jsonify({'status': 'ok', 'message': 'Reply deleted'}), 200
    except Exception as exc:
        current_app.logger.error("Delete QA reply error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@qa_bp.route('/reports/<int:report_id>', methods=['PATCH'])
@admin_required
def update_qa_report(admin_user, report_id: int):
    """Update status of a QA report ('open', 'reviewed', 'dismissed')."""
    data = request.get_json(silent=True) or {}
    status = (data.get('status') or '').strip().lower()
    if status not in ALLOWED_REPORT_STATUSES:
        return jsonify({
            'status': 'error',
            'message': f"Status must be one of: {', '.join(ALLOWED_REPORT_STATUSES)}"
        }), 400

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                "UPDATE qa_reports SET status = %s WHERE id = %s RETURNING id, status",
                (status, report_id)
            )
            updated = cur.fetchone()
        db.commit()

        if not updated:
            return jsonify({'status': 'error', 'message': 'Report not found'}), 404

        return jsonify({
            'status': 'ok',
            'message': 'Report status updated',
            'report_id': updated['id'],
            'report_status': updated['status']
        }), 200
    except Exception as exc:
        current_app.logger.error("Update QA report error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500
