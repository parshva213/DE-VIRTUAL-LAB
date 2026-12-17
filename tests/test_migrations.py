import pytest
import backend.migrations as migrations_mod
import backend.app as app_mod


class _FakeMigrationCursor:
    def __init__(self, state: dict):
        self.state = state
        self._rows = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, query, params=None):
        q = " ".join(query.split()).lower()
        if q.startswith("select to_regclass('public.migrations')"):
            self._row = {"exists": self.state["table_created"]}
        elif q.startswith("create table if not exists migrations"):
            self.state["table_created"] = True
        elif q.startswith("select migration from migrations"):
            self._rows = [{"migration": name} for name in self.state["applied"]]
        elif q.startswith("insert into migrations"):
            name = params[0]
            if name not in self.state["applied"]:
                self.state["applied"].append(name)
        else:
            if "raise_error" in q:
                raise RuntimeError("Simulated SQL error")
            self.state["executed_sql"].append(query)

    def fetchone(self):
        return getattr(self, "_row", None)

    def fetchall(self):
        return self._rows


class _FakeMigrationConn:
    def __init__(self, state: dict):
        self.state = state
        self.commits = 0
        self.rollbacks = 0

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def cursor(self):
        return _FakeMigrationCursor(self.state)

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1


def test_run_migrations_executes_only_pending(tmp_path, monkeypatch):
    (tmp_path / "001_init.sql").write_text("CREATE TABLE t1 (id INT);", encoding="utf-8")
    (tmp_path / "002_quiz.sql").write_text("CREATE TABLE t2 (id INT);", encoding="utf-8")
    (tmp_path / "notes.txt").write_text("ignore non-sql", encoding="utf-8")

    state = {
        "table_created": False,
        "applied": ["001_init.sql"],
        "executed_sql": [],
    }
    conn = _FakeMigrationConn(state)
    monkeypatch.setattr(migrations_mod, "ensure_database_exists", lambda logger=None: None)
    monkeypatch.setattr(migrations_mod, "_get_migration_database_url", lambda: "postgresql://u:p@localhost:5432/db")
    monkeypatch.setattr(migrations_mod.psycopg, "connect", lambda *a, **kw: conn)

    newly_applied = migrations_mod.run_migrations(migrations_dir=tmp_path)

    assert state["table_created"] is True
    assert newly_applied == ["002_quiz.sql"]
    assert state["executed_sql"] == ["CREATE TABLE t2 (id INT);"]
    assert state["applied"] == ["001_init.sql", "002_quiz.sql"]


def test_run_migrations_rolls_back_on_error(tmp_path, monkeypatch):
    (tmp_path / "001_bad.sql").write_text("SELECT raise_error;", encoding="utf-8")

    state = {
        "table_created": False,
        "applied": [],
        "executed_sql": [],
    }
    conn = _FakeMigrationConn(state)
    monkeypatch.setattr(migrations_mod, "ensure_database_exists", lambda logger=None: None)
    monkeypatch.setattr(migrations_mod, "_get_migration_database_url", lambda: "postgresql://u:p@localhost:5432/db")
    monkeypatch.setattr(migrations_mod.psycopg, "connect", lambda *a, **kw: conn)

    with pytest.raises(RuntimeError, match="Simulated SQL error"):
        migrations_mod.run_migrations(migrations_dir=tmp_path)

    assert conn.rollbacks == 1
    assert state["applied"] == []


def test_create_app_calls_run_migrations_on_startup(monkeypatch):
    called = {"count": 0}
    monkeypatch.delenv("SKIP_AUTO_MIGRATIONS", raising=False)

    def fake_run_migrations(logger=None):
        called["count"] += 1
        return ["002_quiz_questions.sql"]

    monkeypatch.setattr(app_mod, "run_migrations", fake_run_migrations)
    app_mod.create_app()

    assert called["count"] == 1


def test_real_migration_files_ordered_from_initial_to_quiz():
    files = [p.name for p in migrations_mod.get_migration_files()]
    assert files[:3] == [
        "000_initial_schema.sql",
        "001_university_and_user_status.sql",
        "002_quiz_questions.sql",
    ]

