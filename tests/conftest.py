import os

# Prevent create_app() at module import time in backend/app.py from attempting
# a live PostgreSQL connection during offline unit test collection.
os.environ.setdefault("SKIP_AUTO_MIGRATIONS", "1")
