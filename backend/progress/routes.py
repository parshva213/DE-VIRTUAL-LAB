from flask import Blueprint, jsonify, request, current_app
from backend.db import get_db
from backend.auth.utils import get_current_user_from_request

progress_bp = Blueprint('progress', __name__, url_prefix='/api/progress')

# Total expected targets for progress calculation
# (These defaults can be dynamically adapted as the curriculum expands)
DEFAULT_TARGET_EXPERIMENTS = 10
DEFAULT_TARGET_QUIZZES = 5
DEFAULT_TARGET_CIRCUITS = 3


def calculate_user_progress(user_id: int):
    """
    Calculate learning progress metrics for a user across multiple dimensions:
    1. Completed experiments (experiment_progress table)
    2. Attempted and passed quizzes (quiz_attempts table)
    3. Designed circuits / projects (saved_circuits table)
    4. Active learning engagements (learning_activity table)
    """
    db = get_db()
    with db.cursor() as cur:
        # 1. Experiments Progress
        cur.execute(
            """
            SELECT 
                COUNT(*) as total_records,
                COUNT(*) FILTER (WHERE status = 'completed') as completed_count,
                COALESCE(AVG(score) FILTER (WHERE status = 'completed'), 0) as avg_score
            FROM experiment_progress
            WHERE user_id = %s
            """,
            (user_id,)
        )
        exp_row = cur.fetchone() or {'total_records': 0, 'completed_count': 0, 'avg_score': 0}
        exp_completed = exp_row['completed_count'] or 0
        exp_avg_score = float(exp_row['avg_score'] or 0)

        # 2. Quiz Attempts Progress
        cur.execute(
            """
            SELECT 
                COUNT(*) as attempts_count,
                COALESCE(AVG(CASE WHEN total_questions > 0 THEN (score * 100.0 / total_questions) ELSE 0 END), 0) as avg_percentage,
                COUNT(DISTINCT topic) as distinct_topics
            FROM quiz_attempts
            WHERE user_id = %s
            """,
            (user_id,)
        )
        quiz_row = cur.fetchone() or {'attempts_count': 0, 'avg_percentage': 0, 'distinct_topics': 0}
        quiz_attempts = quiz_row['attempts_count'] or 0
        quiz_avg = float(quiz_row['avg_percentage'] or 0)
        quiz_topics = quiz_row['distinct_topics'] or 0

        # 3. Saved Circuits / Projects
        cur.execute(
            """
            SELECT COUNT(*) as circuit_count
            FROM saved_circuits
            WHERE user_id = %s
            """,
            (user_id,)
        )
        circ_row = cur.fetchone() or {'circuit_count': 0}
        circuit_count = circ_row['circuit_count'] or 0

        # 4. Learning Activity Count
        cur.execute(
            """
            SELECT COUNT(*) as activity_count
            FROM learning_activity
            WHERE user_id = %s
            """,
            (user_id,)
        )
        act_row = cur.fetchone() or {'activity_count': 0}
        activity_count = act_row['activity_count'] or 0

    # Weighted calculation (total 100%):
    # - Experiments: 50% (capped at DEFAULT_TARGET_EXPERIMENTS)
    # - Quizzes: 30% (capped at DEFAULT_TARGET_QUIZZES)
    # - Simulator circuits: 20% (capped at DEFAULT_TARGET_CIRCUITS)
    exp_factor = min(1.0, exp_completed / max(1, DEFAULT_TARGET_EXPERIMENTS))
    quiz_factor = min(1.0, quiz_topics / max(1, DEFAULT_TARGET_QUIZZES))
    circuit_factor = min(1.0, circuit_count / max(1, DEFAULT_TARGET_CIRCUITS))

    overall_progress = round(
        (exp_factor * 50.0) +
        (quiz_factor * 30.0) +
        (circuit_factor * 20.0),
        1
    )

    return {
        'overall_progress_percent': min(100.0, overall_progress),
        'experiments': {
            'completed': exp_completed,
            'target': DEFAULT_TARGET_EXPERIMENTS,
            'avg_score': round(exp_avg_score, 1),
            'progress_percent': round(exp_factor * 100.0, 1)
        },
        'quizzes': {
            'attempts': quiz_attempts,
            'distinct_topics': quiz_topics,
            'target_topics': DEFAULT_TARGET_QUIZZES,
            'avg_percentage': round(quiz_avg, 1),
            'progress_percent': round(quiz_factor * 100.0, 1)
        },
        'circuits': {
            'created': circuit_count,
            'target': DEFAULT_TARGET_CIRCUITS,
            'progress_percent': round(circuit_factor * 100.0, 1)
        },
        'activity_count': activity_count
    }


@progress_bp.route('', methods=['GET'])
def get_user_progress():
    """Retrieve overall progress metrics for the logged-in user."""
    user = get_current_user_from_request()
    if not user:
        # If unauthenticated, return 0% progress as required for visitor state
        return jsonify({
            'status': 'ok',
            'authenticated': False,
            'overall_progress_percent': 0,
            'experiments': {'completed': 0, 'target': DEFAULT_TARGET_EXPERIMENTS, 'progress_percent': 0},
            'quizzes': {'attempts': 0, 'distinct_topics': 0, 'target_topics': DEFAULT_TARGET_QUIZZES, 'progress_percent': 0},
            'circuits': {'created': 0, 'target': DEFAULT_TARGET_CIRCUITS, 'progress_percent': 0},
            'activity_count': 0
        }), 200

    try:
        metrics = calculate_user_progress(user['id'])
        return jsonify({
            'status': 'ok',
            'authenticated': True,
            'user_id': user['id'],
            **metrics
        }), 200
    except Exception as exc:
        current_app.logger.error("Progress fetch error: %s", exc)
        return jsonify({'status': 'error', 'message': str(exc)}), 500


@progress_bp.route('/experiment', methods=['POST'])
def record_experiment_progress():
    """Record completion or update progress for a specific experiment."""
    user = get_current_user_from_request()
    if not user:
        return jsonify({'status': 'error', 'message': 'Authentication required'}), 401

    data = request.get_json(silent=True) or {}
    experiment_id = data.get('experiment_id')
    status = (data.get('status') or 'completed').strip().lower()
    score = data.get('score', 100)
    notes = data.get('notes', '')

    if not experiment_id:
        return jsonify({'status': 'error', 'message': 'experiment_id is required'}), 400

    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                INSERT INTO experiment_progress (user_id, experiment_id, status, score, notes, completed_at)
                VALUES (%s, %s, %s, %s, %s, NOW())
                ON CONFLICT (id) DO NOTHING
                RETURNING id, status, completed_at
                """,
                (user['id'], experiment_id, status, score, notes)
            )
            record = cur.fetchone()
        db.commit()

        # Recalculate updated progress
        metrics = calculate_user_progress(user['id'])
        return jsonify({
            'status': 'ok',
            'message': 'Experiment progress updated successfully',
            'progress': metrics
        }), 200
    except Exception as exc:
        current_app.logger.error("Record experiment error: %s", exc)
        return jsonify({'status': 'error', 'message': str(exc)}), 500


@progress_bp.route('/activity', methods=['POST'])
def log_learning_activity():
    """Log an activity event (e.g. gates viewed, k-map solved, tutorial read)."""
    user = get_current_user_from_request()
    if not user:
        return jsonify({'status': 'error', 'message': 'Authentication required'}), 401

    data = request.get_json(silent=True) or {}
    module = (data.get('module') or 'general').strip()
    action = (data.get('action') or 'view').strip()
    metadata = data.get('metadata') or {}

    try:
        import json
        db = get_db()
        with db.cursor() as cur:
            cur.execute(
                """
                INSERT INTO learning_activity (user_id, module, action, metadata_json, created_at)
                VALUES (%s, %s, %s, %s::jsonb, NOW())
                RETURNING id, created_at
                """,
                (user['id'], module, action, json.dumps(metadata))
            )
            log_record = cur.fetchone()
        db.commit()

        return jsonify({
            'status': 'ok',
            'message': 'Activity recorded',
            'activity_id': log_record['id'] if log_record else None
        }), 201
    except Exception as exc:
        current_app.logger.error("Log activity error: %s", exc)
        return jsonify({'status': 'error', 'message': str(exc)}), 500
