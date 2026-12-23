import threading

from collections import deque
from datetime import datetime


# ==========================================
# THREAD LOCKS
# ==========================================

state_lock = threading.Lock()
log_lock = threading.Lock()

# Prevent simultaneous connect, disconnect
# and firmware upload operations.

operation_lock = threading.RLock()


# ==========================================
# HARDWARE STATE
# ==========================================

state = {
    "connected": False,
    "port": "",
    "signature": "",
    "gate": "Waiting for readings",
    "chip": "",
    "error": "",
}


# ==========================================
# TERMINAL LOGS
# ==========================================

LOG_LIMIT = 700

log_entries = deque(maxlen=LOG_LIMIT)

next_log_id = 1


# ==========================================
# ADD TERMINAL LOG
# ==========================================

def add_log(message, kind="system"):

    global next_log_id

    message = str(message).rstrip()

    if not message:
        return

    timestamp = datetime.now().strftime("%H:%M:%S")

    print(
        f"[HARDWARE] [{timestamp}] {message}",
        flush=True
    )

    with log_lock:

        log_entries.append({
            "id": next_log_id,
            "time": timestamp,
            "message": message,
            "kind": kind,
        })

        next_log_id += 1


# ==========================================
# UPDATE HARDWARE STATE
# ==========================================

def update_state(**kwargs):

    with state_lock:
        state.update(kwargs)


# ==========================================
# GET HARDWARE STATE
# ==========================================

def get_state():

    with state_lock:
        return dict(state)


# ==========================================
# GET TERMINAL LOGS
# ==========================================

def get_logs(after_id=0):

    with log_lock:

        return [
            dict(entry)
            for entry in log_entries
            if entry["id"] > after_id
        ]