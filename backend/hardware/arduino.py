import re
import time
import threading

import serial

from serial.tools import list_ports

from .state import (
    add_log,
    update_state,
    operation_lock,
)


# ==========================================
# ARDUINO CONFIGURATION
# ==========================================

BAUD = 9600

serial_connection = None
reader_thread = None

stop_event = threading.Event()


# ==========================================
# LOGIC GATE IC MAPPING
# ==========================================

CHIPS = {
    "AND": "74HC08",
    "OR": "74HC32",
    "NAND": "74HC00",
    "XOR": "74HC86",
    "NOR": "74LS02",
    "NOT": "74LS04",
    "XNOR": "74HC266",
}


# ==========================================
# AVAILABLE SERIAL PORTS
# ==========================================

def available_ports():

    return [
        {
            "device": port.device,
            "description": port.description,
        }

        for port in list_ports.comports()
    ]


# ==========================================
# SERIAL READER
# ==========================================

def serial_reader(ser, reader_stop):

    last_gate = None

    while not reader_stop.is_set():

        if not ser.is_open:
            break

        try:

            line = (
                ser.readline()
                .decode("utf-8", errors="ignore")
                .strip()
            )

        except (serial.SerialException, OSError) as exc:

            if reader_stop.is_set():
                break

            update_state(
                connected=False,
                error=str(exc),
                gate="Connection error",
            )

            add_log(
                f"Arduino connection error: {exc}",
                "error"
            )

            break

        if reader_stop.is_set():
            break

        if not line:
            continue

        add_log(
            "Arduino: " + line,
            "serial"
        )


        # ==================================
        # READ OUTPUT SIGNATURE
        # ==================================

        signature_match = re.match(
            r"Signature:\s*([01-]{4})$",
            line,
            re.I
        )

        if signature_match:

            update_state(
                signature=signature_match.group(1)
            )

            continue


        # ==================================
        # READ DETECTED GATE
        # ==================================

        gate_match = re.match(
            r"Gate detected:\s*(.+)$",
            line,
            re.I
        )

        if not gate_match:
            continue

        gate = gate_match.group(1).strip().upper()


        # ==================================
        # UPDATE GATE INFORMATION
        # ==================================

        if gate in CHIPS:

            update_state(
                connected=True,
                gate=gate,
                chip=CHIPS[gate],
                error="",
            )

        else:

            update_state(
                connected=True,
                gate="Unknown gate — check wiring",
                chip="",
                signature="",
            )


        # Log changes only

        if gate != last_gate:

            add_log(
                f"Detected gate: {gate}",
                "system"
            )

            last_gate = gate


# ==========================================
# STOP SERIAL CONNECTION
# ==========================================

def stop_serial():

    global serial_connection
    global reader_thread

    with operation_lock:

        stop_event.set()

        ser = serial_connection

        serial_connection = None

        if ser is not None:

            try:

                if ser.is_open:
                    ser.close()

            except (serial.SerialException, OSError):

                pass

        if reader_thread and reader_thread.is_alive():

            reader_thread.join(timeout=1.5)

        reader_thread = None

        update_state(
            connected=False
        )


# ==========================================
# START SERIAL CONNECTION
# ==========================================

def start_serial(port):

    global serial_connection
    global reader_thread
    global stop_event

    with operation_lock:

        stop_serial()

        ser = None

        try:

            ser = serial.Serial(
                port,
                BAUD,
                timeout=1
            )

            # Arduino Uno normally resets
            # when the serial port opens.

            time.sleep(2)

            ser.reset_input_buffer()

        except (serial.SerialException, OSError) as exc:

            if ser is not None:

                try:
                    ser.close()
                except (serial.SerialException, OSError):
                    pass

            update_state(
                connected=False,
                port=port,
                error=str(exc),
                gate="Connection failed",
                signature="",
                chip="",
            )

            add_log(
                f"Could not connect to {port}: {exc}",
                "error"
            )

            return False, str(exc)


        # Save connection

        serial_connection = ser

        stop_event = threading.Event()

        update_state(
            connected=True,
            port=port,
            error="",
            gate="Connected — waiting for readings",
            signature="",
            chip="",
        )


        # Start background serial reader

        reader_thread = threading.Thread(
            target=serial_reader,
            args=(ser, stop_event),
            daemon=True,
            name="ArduinoSerialReader"
        )

        reader_thread.start()

        add_log(
            f"Connected to Arduino on {port}"
        )

        return True, f"Connected to {port}"