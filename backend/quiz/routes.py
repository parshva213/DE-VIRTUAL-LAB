from flask import Blueprint, jsonify, request, current_app
from backend.db import get_db
from backend.auth.utils import (
    get_current_user_from_request,
    is_quiz_manager,
    quiz_management_required,
)

quiz_bp = Blueprint('quiz', __name__, url_prefix='/api/quiz')

VALID_CORRECT_OPTIONS = ('A', 'B', 'C', 'D')
_INDEX_TO_OPTION = {'0': 'A', '1': 'B', '2': 'C', '3': 'D'}


def _serialize_question(row: dict) -> dict:
    """Serialize a quiz_questions row into a JSON-friendly dictionary."""
    correct_opt = str(row['correct_option'] or '').strip().upper()
    return {
        'id': row['id'],
        'question': row['question'],
        'option_a': row['option_a'],
        'option_b': row['option_b'],
        'option_c': row['option_c'],
        'option_d': row['option_d'],
        'options': [row['option_a'], row['option_b'], row['option_c'], row['option_d']],
        'correct_option': correct_opt,
        'answer': VALID_CORRECT_OPTIONS.index(correct_opt) if correct_opt in VALID_CORRECT_OPTIONS else 0,
        'topic': row.get('topic') or 'general',
        'explanation': row.get('explanation') or '',
        'created_by': row.get('created_by'),
        'created_by_username': row.get('created_by_username'),
        'created_at': row['created_at'].isoformat() if row.get('created_at') else None,
        'updated_at': row['updated_at'].isoformat() if row.get('updated_at') else None,
    }


def _normalize_correct_option(raw_value) -> str | None:
    """Normalize 'A'-'D' or 0-3 index into canonical 'A'|'B'|'C'|'D'."""
    if raw_value is None:
        return None
    if isinstance(raw_value, int) and not isinstance(raw_value, bool):
        return _INDEX_TO_OPTION.get(str(raw_value))
    text = str(raw_value).strip().upper()
    if text in VALID_CORRECT_OPTIONS:
        return text
    if text in _INDEX_TO_OPTION:
        return _INDEX_TO_OPTION[text]
    return None


@quiz_bp.route('/questions', methods=['GET'])
def list_quiz_questions():
    """List quiz questions from the quiz_questions table."""
    user = get_current_user_from_request()
    topic_filter = (request.args.get('topic') or '').strip().lower()

    try:
        db = get_db()
        with db.cursor() as cur:
            if topic_filter and topic_filter != 'all':
                cur.execute(
                    """
                    SELECT q.id, q.question, q.option_a, q.option_b, q.option_c, q.option_d,
                           q.correct_option, q.topic, q.explanation, q.created_by,
                           u.username AS created_by_username, q.created_at, q.updated_at
                    FROM quiz_questions q
                    LEFT JOIN users u ON u.id = q.created_by
                    WHERE LOWER(q.topic) = %s
                    ORDER BY q.id ASC
                    """,
                    (topic_filter,)
                )
            else:
                cur.execute(
                    """
                    SELECT q.id, q.question, q.option_a, q.option_b, q.option_c, q.option_d,
                           q.correct_option, q.topic, q.explanation, q.created_by,
                           u.username AS created_by_username, q.created_at, q.updated_at
                    FROM quiz_questions q
                    LEFT JOIN users u ON u.id = q.created_by
                    ORDER BY q.id ASC
                    """
                )
            rows = cur.fetchall()

        return jsonify({
            'status': 'ok',
            'can_manage': is_quiz_manager(user),
            'questions': [_serialize_question(row) for row in rows],
        }), 200
    except Exception as exc:
        current_app.logger.error("List quiz questions error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@quiz_bp.route('/questions', methods=['POST'])
@quiz_management_required
def create_quiz_question(actor):
    """Create a new quiz question with 4 options and 1 correct answer (HOD or Instructor only)."""
    data = request.get_json(silent=True) or {}

    question = (data.get('question') or '').strip()
    options_list = data.get('options') if isinstance(data.get('options'), list) else None

    option_a = (data.get('option_a') if data.get('option_a') is not None else (options_list[0] if options_list and len(options_list) > 0 else '')).strip()
    option_b = (data.get('option_b') if data.get('option_b') is not None else (options_list[1] if options_list and len(options_list) > 1 else '')).strip()
    option_c = (data.get('option_c') if data.get('option_c') is not None else (options_list[2] if options_list and len(options_list) > 2 else '')).strip()
    option_d = (data.get('option_d') if data.get('option_d') is not None else (options_list[3] if options_list and len(options_list) > 3 else '')).strip()

    raw_correct = data.get('correct_option')
    if raw_correct is None:
        raw_correct = data.get('answer')
    correct_option = _normalize_correct_option(raw_correct)

    topic = (data.get('topic') or 'general').strip() or 'general'
    explanation = (data.get('explanation') or '').strip()

    if not question:
        return jsonify({'status': 'error', 'message': 'Question text is required'}), 400
    if not all([option_a, option_b, option_c, option_d]):
        return jsonify({'status': 'error', 'message': 'All 4 options (A, B, C, D) are required'}), 400
    if correct_option not in VALID_CORRECT_OPTIONS:
        return jsonify({'status': 'error', 'message': 'Correct option must be A, B, C, or D'}), 400

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                INSERT INTO quiz_questions (
                    question, option_a, option_b, option_c, option_d,
                    correct_option, topic, explanation, created_by
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, question, option_a, option_b, option_c, option_d,
                          correct_option, topic, explanation, created_by, created_at, updated_at
                """,
                (question, option_a, option_b, option_c, option_d, correct_option, topic, explanation, actor['id'])
            )
            created = cur.fetchone()
        db.commit()

        created['created_by_username'] = actor.get('username')
        return jsonify({
            'status': 'ok',
            'message': 'Quiz question added successfully',
            'question': _serialize_question(created),
        }), 201
    except Exception as exc:
        current_app.logger.error("Create quiz question error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500


@quiz_bp.route('/questions/<int:question_id>', methods=['DELETE'])
@quiz_management_required
def delete_quiz_question(actor, question_id: int):
    """Remove a quiz question by ID (HOD or Instructor only)."""
    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                "DELETE FROM quiz_questions WHERE id = %s RETURNING id",
                (question_id,)
            )
            deleted = cur.fetchone()
        db.commit()

        if not deleted:
            return jsonify({'status': 'error', 'message': 'Quiz question not found'}), 404

        return jsonify({
            'status': 'ok',
            'message': 'Quiz question removed successfully',
            'deleted_id': deleted['id'],
        }), 200
    except Exception as exc:
        current_app.logger.error("Delete quiz question error: %s", exc)
        return jsonify({'status': 'error', 'message': f'Database error: {str(exc)}'}), 500
