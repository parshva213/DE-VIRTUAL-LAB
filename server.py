# e:\DE-V\server.py
import os
import sys

# BASE_DIR = os.path.abspath(os.path.dirname(__file__))
# BACKEND_DIR = os.path.abspath(os.path.join(BASE_DIR, 'backend'))
# sys.path.insert(0, BACKEND_DIR)

from backend.app import app as flask_app  

HOST = "127.0.0.1"
PORT = 8000

if __name__ == "__main__":
    flask_app.run(host=HOST, port=PORT, debug=True)
