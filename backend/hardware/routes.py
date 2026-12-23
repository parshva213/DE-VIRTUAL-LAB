import os
from flask import Blueprint, jsonify, request, current_app
from backend.auth.utils import get_current_user_from_request

from .arduino import (
    available_ports,
    start_serial,
    stop_serial,
)

from .firmware import upload_firmware

from .state import (
    add_log,
    get_state,
    get_logs,
    update_state,
    operation_lock,
)

from functools import wraps
from urllib.parse import urlsplit

hardware_bp = Blueprint('hardware', __name__, url_prefix='/api/hardware')

# Hardware components catalog and kit configuration
HARDWARE_BOARDS = [
    {
        'id': 'de-trainer-kit-v1',
        'name': 'Digital Electronics IC Trainer Kit V1',
        'type': 'trainer_kit',
        'status': 'available',
        'features': [
            'Regulated +5V / GND power supply',
            '8-Bit Input Data Switches (Logic 0 / 1)',
            '8-Bit Output Monitoring LEDs',
            'Manual Clock Pulser & Variable Clock Generator (1Hz - 100kHz)',
            'Dual 7-Segment Common Cathode / Anode Displays',
            'Breadboard socket strip for 14-pin & 16-pin TTL DIP ICs'
        ]
    },
    {
        'id': 'fpga-board-de10',
        'name': 'DE10-Lite FPGA Education Board',
        'type': 'fpga',
        'status': 'simulation_ready',
        'features': [
            'MAX 10 10M50DAF484C7G FPGA',
            '10 Toggle Switches & 2 Pushbuttons',
            '10 User LEDs & Six 7-Segment Displays',
            'Arduino UNO R3 expansion header'
        ]
    }
]

TTL_IC_CATALOG = [
    {'ic_number': '7400', 'name': 'Quad 2-Input NAND Gate', 'pins': 14, 'category': 'Basic Gates'},
    {'ic_number': '7402', 'name': 'Quad 2-Input NOR Gate', 'pins': 14, 'category': 'Basic Gates'},
    {'ic_number': '7404', 'name': 'Hex Inverter (NOT)', 'pins': 14, 'category': 'Basic Gates'},
    {'ic_number': '7408', 'name': 'Quad 2-Input AND Gate', 'pins': 14, 'category': 'Basic Gates'},
    {'ic_number': '7432', 'name': 'Quad 2-Input OR Gate', 'pins': 14, 'category': 'Basic Gates'},
    {'ic_number': '7486', 'name': 'Quad 2-Input XOR Gate', 'pins': 14, 'category': 'Basic Gates'},
    {'ic_number': '7473', 'name': 'Dual JK Flip-Flop with Clear', 'pins': 14, 'category': 'Flip Flops'},
    {'ic_number': '7474', 'name': 'Dual D-Type Positive-Edge-Triggered Flip-Flop', 'pins': 14, 'category': 'Flip Flops'},
    {'ic_number': '7483', 'name': '4-Bit Binary Full Adder', 'pins': 16, 'category': 'Add & Compare'},
    {'ic_number': '74138', 'name': '3-to-8 Line Decoder / Demultiplexer', 'pins': 16, 'category': 'MUX and Decoder'},
    {'ic_number': '74151', 'name': '8-Line to 1-Line Data Selector / Multiplexer', 'pins': 16, 'category': 'MUX and Decoder'},
    {'ic_number': '74193', 'name': 'Synchronous 4-Bit Up/Down Binary Counter', 'pins': 16, 'category': 'Registers & Counters'}
]

# Active mock device sessions state
_active_hardware_sessions = {}


@hardware_bp.route('/boards', methods=['GET'])
def get_hardware_boards():
    """Retrieve available hardware boards and trainer kits."""
    return jsonify({
        'status': 'ok',
        'boards': HARDWARE_BOARDS
    }), 200


@hardware_bp.route('/ics', methods=['GET'])
def get_ic_catalog():
    """Retrieve catalog of TTL IC chips available for hardware simulation and pinouts."""
    category = request.args.get('category')
    ics = TTL_IC_CATALOG
    if category:
        ics = [ic for ic in ics if ic['category'].lower() == category.lower()]

    return jsonify({
        'status': 'ok',
        'count': len(ics),
        'ics': ics
    }), 200


@hardware_bp.route('/status', methods=['GET'])
def get_hardware_status():
    """Get connected hardware kit connection status (USB/Serial / WebUSB / Mock)."""
    user = get_current_user_from_request()
    session_id = str(user['id']) if user else 'guest'
    current_state = _active_hardware_sessions.get(session_id, {
        'connected': False,
        'board': 'de-trainer-kit-v1',
        'inputs': [0] * 8,
        'outputs': [0] * 8,
        'vcc': 5.0,
        'clock_hz': 1.0
    })

    return jsonify({
        'status': 'ok',
        'session_id': session_id,
        'hardware_state': current_state
    }), 200


@hardware_bp.route('/control', methods=['POST'])
def update_hardware_control():
    """Control hardware trainer switch inputs and signals."""
    user = get_current_user_from_request()
    session_id = str(user['id']) if user else 'guest'

    data = request.get_json(silent=True) or {}
    inputs = data.get('inputs')  # e.g., [1, 0, 1, 0, 0, 0, 0, 0]
    clock_pulse = bool(data.get('clock_pulse', False))

    if session_id not in _active_hardware_sessions:
        _active_hardware_sessions[session_id] = {
            'connected': True,
            'board': 'de-trainer-kit-v1',
            'inputs': [0] * 8,
            'outputs': [0] * 8,
            'vcc': 5.0,
            'clock_hz': 1.0
        }

    session_state = _active_hardware_sessions[session_id]
    if isinstance(inputs, list) and len(inputs) == 8:
        session_state['inputs'] = [1 if bool(x) else 0 for x in inputs]

    # Calculate logic output response based on simulated trainer kit
    # For demonstration / testing: outputs mirror inputs or IC operations
    session_state['outputs'] = [x for x in session_state['inputs']]
    session_state['last_pulse'] = clock_pulse

    return jsonify({
        'status': 'ok',
        'message': 'Hardware state updated',
        'hardware_state': session_state
    }), 200

# ==========================================
# PHYSICAL ARDUINO HARDWARE
# ==========================================


def local_hardware_only(view):

    @wraps(view)
    def wrapped(*args, **kwargs):

        # Physical hardware belongs to the
        # computer running the Python server.

        if request.remote_addr not in {
            "127.0.0.1",
            "::1",
        }:

            return jsonify(
                ok=False,
                error="Local hardware access only."
            ), 403

        origin = request.headers.get("Origin")

        if origin:

            try:
                parsed = urlsplit(origin)

                allowed = (
                    parsed.scheme == "http"
                    and parsed.hostname in {
                        "localhost",
                        "127.0.0.1",
                        "::1",
                    }
                    and parsed.port in {
                        int(os.getenv("FRONTEND_PORT", 8000)),
                        int(os.getenv("BACKEND_PORT", 5000)),
                    }
                )

            except ValueError:
                allowed = False

            if not allowed:

                return jsonify(
                    ok=False,
                    error="Hardware origin denied."
                ), 403

        if (
            request.method == "POST"
            and not request.is_json
        ):

            return jsonify(
                ok=False,
                error="JSON requests are required."
            ), 415

        return view(*args, **kwargs)

    return wrapped


# ==========================================
# GET ARDUINO STATUS
# ==========================================

@hardware_bp.route(
    "/arduino/status",
    methods=["GET"]
)
@local_hardware_only
def arduino_status():

    result = get_state()

    result["ports"] = available_ports()
    result["ok"] = True

    return jsonify(result), 200


# ==========================================
# GET ARDUINO TERMINAL LOGS
# ==========================================

@hardware_bp.route(
    "/arduino/logs",
    methods=["GET"]
)
@local_hardware_only
def arduino_logs():

    try:

        after_id = int(
            request.args.get("after", "0")
        )

    except ValueError:

        after_id = 0

    return jsonify(
        ok=True,
        logs=get_logs(after_id)
    ), 200


# ==========================================
# CONNECT ARDUINO
# ==========================================

@hardware_bp.route(
    "/arduino/connect",
    methods=["POST"]
)
@local_hardware_only
def arduino_connect():

    data = request.get_json(silent=True) or {}

    if not isinstance(data, dict):

        return jsonify(
            ok=False,
            error="Invalid request body."
        ), 400

    port = str(
        data.get("port", "")
    ).strip()

    valid_ports = {
        item["device"]
        for item in available_ports()
    }

    if port not in valid_ports:

        return jsonify(
            ok=False,
            error="Select a valid connected Arduino COM port."
        ), 400

    ok, message = start_serial(port)

    if not ok:

        return jsonify(
            ok=False,
            error=message
        ), 500

    return jsonify(
        ok=True,
        message=message
    ), 200


# ==========================================
# DISCONNECT ARDUINO
# ==========================================

@hardware_bp.route(
    "/arduino/disconnect",
    methods=["POST"]
)
@local_hardware_only
def arduino_disconnect():

    with operation_lock:

        stop_serial()

        update_state(
            connected=False,
            gate="Disconnected",
            signature="",
            chip="",
            error="",
        )

        add_log(
            "Arduino disconnected."
        )

    return jsonify(
        ok=True,
        message="Disconnected."
    ), 200


# ==========================================
# UPLOAD ARDUINO FIRMWARE
# ==========================================

@hardware_bp.route(
    "/arduino/upload",
    methods=["POST"]
)
@local_hardware_only
def arduino_upload():

    data = request.get_json(silent=True) or {}

    if not isinstance(data, dict):

        return jsonify(
            ok=False,
            error="Invalid request body."
        ), 400

    port = str(
        data.get("port", "")
    ).strip()

    valid_ports = {
        item["device"]
        for item in available_ports()
    }

    if port not in valid_ports:

        return jsonify(
            ok=False,
            error="Select a valid connected Arduino COM port."
        ), 400


    with operation_lock:

        # Arduino CLI needs exclusive access.

        stop_serial()

        update_state(
            connected=False,
            port=port,
            gate="Uploading firmware...",
            signature="",
            chip="",
            error="",
        )

        add_log(
            f"Starting firmware upload to {port}."
        )

        ok, message = upload_firmware(port)

        if ok:

            update_state(
                port=port,
                connected=False,
                gate="Firmware uploaded — click Connect",
                signature="",
                chip="",
                error="",
            )

            return jsonify(
                ok=True,
                message=message
            ), 200


        update_state(
            connected=False,
            error=message,
            gate="Upload failed"
        )

        add_log(
            message,
            "error"
        )

        return jsonify(
            ok=False,
            error=message
        ), 500