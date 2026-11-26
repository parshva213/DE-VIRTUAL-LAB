import os
import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv
from flask import g

# Load environment variables from the project root .env file
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
load_dotenv(os.path.join(BASE_DIR, '.env'))


def get_database_url() -> str:
    """Return the PostgreSQL connection URL from environment variables."""
    database_url = os.getenv('DATABASE_URL')
    if not database_url:
        raise RuntimeError(
            "DATABASE_URL is not set. Please configure it in the .env file."
        )
    return database_url


def get_connection(row_factory=dict_row) -> psycopg.Connection:
    """Create and return a new standalone PostgreSQL connection."""
    return psycopg.connect(get_database_url(), row_factory=row_factory)


def get_db() -> psycopg.Connection:
    """Return a per-request PostgreSQL connection stored on Flask's `g` object."""
    if 'db' not in g or g.db.closed:
        g.db = get_connection()
    return g.db


def close_db(exception=None) -> None:
    """Close the per-request PostgreSQL connection at the end of the request."""
    db = g.pop('db', None)
    if db is not None and not db.closed:
        db.close()


def check_db_connection() -> tuple[bool, str | None]:
    """Verify PostgreSQL connectivity by executing a lightweight test query."""
    try:
        with get_connection() as conn:
            conn.execute("SELECT 1")
        return True, None
    except Exception as exc:
        return False, str(exc)


def init_db(app) -> None:
    """Register database configuration and request teardown with the Flask app."""
    app.config.setdefault('DATABASE_URL', os.getenv('DATABASE_URL'))
    app.teardown_appcontext(close_db)
