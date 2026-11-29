from flask import Blueprint, jsonify, request, current_app
from backend.auth.utils import get_current_user_from_request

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
