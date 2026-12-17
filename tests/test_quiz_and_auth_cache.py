from datetime import datetime, timezone
from pathlib import Path
import pytest

from backend.app import create_app
import backend.quiz.routes as quiz_routes


class _FakeCursor:
    def __init__(self, store: list[dict]):
        self.store = store
        self._result = None
        self._results = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, query, params=None):
        q = " ".join(query.split()).lower()
        params = params or ()
        if q.startswith("select q.id, q.question"):
            if params:
                topic = params[0].lower()
                self._results = [dict(r) for r in self.store if r["topic"].lower() == topic]
            else:
                self._results = [dict(r) for r in self.store]
        elif q.startswith("insert into quiz_questions"):
            new_id = (max((r["id"] for r in self.store), default=0) + 1)
            now = datetime.now(timezone.utc)
            row = {
                "id": new_id,
                "question": params[0],
                "option_a": params[1],
                "option_b": params[2],
                "option_c": params[3],
                "option_d": params[4],
                "correct_option": params[5],
                "topic": params[6],
                "explanation": params[7],
                "created_by": params[8],
                "created_by_username": None,
                "created_at": now,
                "updated_at": now,
            }
            self.store.append(row)
            self._result = dict(row)
        elif q.startswith("delete from quiz_questions where id = %s"):
            target_id = params[0]
            idx = next((i for i, r in enumerate(self.store) if r["id"] == target_id), None)
            if idx is not None:
                removed = self.store.pop(idx)
                self._result = {"id": removed["id"]}
            else:
                self._result = None

    def fetchall(self):
        return self._results

    def fetchone(self):
        return self._result


class _FakeDB:
    def __init__(self, store: list[dict]):
        self.store = store
        self.committed = False

    def cursor(self):
        return _FakeCursor(self.store)

    def commit(self):
        self.committed = True


@pytest.fixture
def quiz_client(monkeypatch):
    monkeypatch.setenv("SKIP_AUTO_MIGRATIONS", "1")
    app = create_app()
    app.config["TESTING"] = True
    store = []
    fake_db = _FakeDB(store)

    monkeypatch.setattr(quiz_routes, "get_db", lambda: fake_db)
    return app.test_client(), store


def test_quiz_permissions_and_crud(quiz_client, monkeypatch):
    client, store = quiz_client
    current_user = {"value": None}

    monkeypatch.setattr(quiz_routes, "get_current_user_from_request", lambda: current_user["value"])
    import backend.auth.utils as auth_utils
    monkeypatch.setattr(auth_utils, "get_current_user_from_request", lambda: current_user["value"])

    payload = {
        "question": "Which gate outputs 1 only when all inputs are 1?",
        "option_a": "OR",
        "option_b": "AND",
        "option_c": "XOR",
        "option_d": "NOR",
        "correct_option": "B",
        "topic": "gates",
    }

    # Unauthenticated cannot add or delete
    assert client.post("/api/quiz/questions", json=payload).status_code == 401
    assert client.delete("/api/quiz/questions/1").status_code == 401

    # Student cannot add or delete
    current_user["value"] = {"id": 10, "username": "stud1", "role": "student"}
    assert client.post("/api/quiz/questions", json=payload).status_code == 403
    assert client.delete("/api/quiz/questions/1").status_code == 403

    # Admin cannot add or delete (only hod / instructor)
    current_user["value"] = {"id": 1, "username": "admin1", "role": "admin"}
    assert client.post("/api/quiz/questions", json=payload).status_code == 403

    # HOD can add
    current_user["value"] = {"id": 2, "username": "hod1", "role": "hod"}
    res_hod = client.post("/api/quiz/questions", json=payload)
    assert res_hod.status_code == 201
    q1 = res_hod.get_json()["question"]
    assert q1["correct_option"] == "B"
    assert len(q1["options"]) == 4

    # Instructor can add
    current_user["value"] = {"id": 3, "username": "inst1", "role": "instructor"}
    res_inst = client.post("/api/quiz/questions", json={**payload, "correct_option": "a"})
    assert res_inst.status_code == 201
    q2 = res_inst.get_json()["question"]
    assert q2["correct_option"] == "A"

    # Validation checks
    bad_res = client.post("/api/quiz/questions", json={"question": "Missing opts"})
    assert bad_res.status_code == 400
    bad_opt = client.post("/api/quiz/questions", json={**payload, "correct_option": "E"})
    assert bad_opt.status_code == 400

    # List questions as student -> can_manage is False
    current_user["value"] = {"id": 10, "username": "stud1", "role": "student"}
    list_res = client.get("/api/quiz/questions")
    assert list_res.status_code == 200
    list_data = list_res.get_json()
    assert len(list_data["questions"]) == 2
    assert list_data["can_manage"] is False

    # Instructor can delete
    current_user["value"] = {"id": 3, "username": "inst1", "role": "instructor"}
    del_res = client.delete(f"/api/quiz/questions/{q1['id']}")
    assert del_res.status_code == 200
    assert del_res.get_json()["deleted_id"] == q1["id"]

    # HOD can delete
    current_user["value"] = {"id": 2, "username": "hod1", "role": "hod"}
    del_res2 = client.delete(f"/api/quiz/questions/{q2['id']}")
    assert del_res2.status_code == 200

    # Deleting missing returns 404
    assert client.delete("/api/quiz/questions/9999").status_code == 404


def test_schema_and_auth_cache_files():
    schema = Path("database/schema.sql").read_text(encoding="utf-8")
    assert "CREATE TABLE IF NOT EXISTS quiz_questions" in schema
    assert "option_a" in schema and "option_d" in schema
    assert "correct_option" in schema

    migration = Path("database/migrations/002_quiz_questions.sql").read_text(encoding="utf-8")
    assert "CREATE TABLE IF NOT EXISTS quiz_questions" in migration

    storage_js = Path("js/storage.js").read_text(encoding="utf-8")
    assert "30 * 60 * 1000" in storage_js
    assert "sessionStorage" in storage_js
    assert "de_auth_check_cache" in storage_js
