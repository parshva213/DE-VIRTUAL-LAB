import os
import re
from pathlib import Path
from urllib.parse import urlparse, urlunparse
import psycopg
from psycopg.rows import dict_row
from backend.db import get_database_url

MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / 'database' / 'migrations'


def _get_migration_database_url() -> str:
    """Use MIGRATION_DATABASE_URL if configured, otherwise fall back to DATABASE_URL."""
    return os.getenv('MIGRATION_DATABASE_URL') or get_database_url()


def ensure_database_exists(logger=None) -> None:
    """Create the target PostgreSQL database if it does not exist yet."""
    db_url = _get_migration_database_url()
    try:
        with psycopg.connect(db_url, connect_timeout=5):
            return
    except psycopg.OperationalError as exc:
        msg = str(exc).lower()
        if 'does not exist' not in msg:
            raise

    parsed = urlparse(db_url)
    db_name = parsed.path.lstrip('/')
    if not db_name or not re.match(r'^[a-zA-Z0-9_\-]+$', db_name):
        raise ValueError(f"Invalid database name in DATABASE_URL: {db_name!r}")

    admin_url = urlunparse(parsed._replace(path='/postgres'))
    with psycopg.connect(admin_url, autocommit=True, row_factory=dict_row, connect_timeout=5) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (db_name,))
            if not cur.fetchone():
                cur.execute(f'CREATE DATABASE "{db_name}"')
                if logger:
                    logger.info("Migrations: created database %s", db_name)
                else:
                    print(f"[MIGRATIONS] Created database: {db_name}", flush=True)


def ensure_migrations_table(conn) -> None:
    """Create the migrations tracking table if it does not already exist."""
    with conn.cursor() as cur:
        cur.execute("SELECT to_regclass('public.migrations') IS NOT NULL AS exists")
        row = cur.fetchone()
        already_exists = row['exists'] if isinstance(row, dict) else row[0]
        if already_exists:
            return
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS migrations (
                id          SERIAL PRIMARY KEY,
                migration   VARCHAR(255) NOT NULL UNIQUE,
                applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
    conn.commit()


def get_applied_migrations(conn) -> set[str]:
    """Return the set of migration filenames already recorded in the database."""
    with conn.cursor() as cur:
        cur.execute("SELECT migration FROM migrations")
        rows = cur.fetchall()
    applied = set()
    for row in rows:
        name = row['migration'] if isinstance(row, dict) else row[0]
        if name:
            applied.add(name)
    return applied


def get_migration_files(migrations_dir: Path | str = MIGRATIONS_DIR) -> list[Path]:
    """Return all .sql migration files sorted lexicographically by filename."""
    directory = Path(migrations_dir)
    if not directory.exists() or not directory.is_dir():
        return []
    return sorted(
        (p for p in directory.iterdir() if p.is_file() and p.suffix.lower() == '.sql'),
        key=lambda p: p.name.lower(),
    )


def run_migrations(migrations_dir: Path | str = MIGRATIONS_DIR, logger=None) -> list[str]:
    """
    Ensure the database exists, check database/migrations/*.sql against the
    `migrations` table, and execute any unapplied migration files in order.
    Returns list of newly applied filenames.
    """
    files = get_migration_files(migrations_dir)
    if not files:
        return []

    ensure_database_exists(logger=logger)
    db_url = _get_migration_database_url()

    newly_applied: list[str] = []
    try:
        with psycopg.connect(db_url, row_factory=dict_row, connect_timeout=5) as conn:
            ensure_migrations_table(conn)
            applied = get_applied_migrations(conn)
            pending = [f for f in files if f.name not in applied]

            if not pending:
                if logger:
                    logger.info("Migrations: all %d migration(s) already applied.", len(files))
                return []

            for file_path in pending:
                sql_text = file_path.read_text(encoding='utf-8').strip()
                try:
                    with conn.cursor() as cur:
                        if sql_text:
                            cur.execute(sql_text)
                        conn.commit()
                        cur.execute(
                            "INSERT INTO migrations (migration) VALUES (%s) ON CONFLICT (migration) DO NOTHING",
                            (file_path.name,),
                        )
                    conn.commit()
                    newly_applied.append(file_path.name)
                    if logger:
                        logger.info("Migrations: applied %s", file_path.name)
                    else:
                        print(f"[MIGRATIONS] Applied: {file_path.name}", flush=True)
                except Exception as exc:
                    conn.rollback()
                    if logger:
                        logger.error("Migrations: failed %s: %s", file_path.name, exc)
                    raise
    except psycopg.errors.InsufficientPrivilege as exc:
        parsed = urlparse(db_url)
        db_user = parsed.username or '<db_user>'
        db_name = parsed.path.lstrip('/') or '<db_name>'
        hint = (
            f"Permission denied on schema public for user '{db_user}' in database '{db_name}'. "
            f"Run as PostgreSQL superuser (postgres): "
            f"GRANT ALL ON SCHEMA public TO {db_user}; "
            f"GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO {db_user}; "
            f"GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO {db_user};"
        )
        if logger:
            logger.error("Migrations: %s", hint)
        raise PermissionError(hint) from exc

    return newly_applied
