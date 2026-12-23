import os
import subprocess

from pathlib import Path
from shutil import which

from .state import add_log


# ==========================================
# PROJECT DIRECTORIES
# ==========================================

PROJECT_ROOT = Path(__file__).resolve().parents[2]

FIRMWARE_DIR = (
    PROJECT_ROOT
    / "firmware"
    / "logic_gate_tester"
)

CLI_NAME = (
    "arduino-cli.exe"
    if os.name == "nt"
    else "arduino-cli"
)

CLI_LOCAL = (
    PROJECT_ROOT
    / "tools"
    / CLI_NAME
)


# ==========================================
# ARDUINO BOARD CONFIGURATION
# ==========================================

BOARD_FQBN = "arduino:avr:uno"


# ==========================================
# FIND ARDUINO CLI
# ==========================================

def cli_path():

    if CLI_LOCAL.is_file():
        return str(CLI_LOCAL)

    return which(CLI_NAME)


# ==========================================
# UPLOAD FIRMWARE
# ==========================================

def upload_firmware(port):

    cli = cli_path()

    if not cli:

        return (
            False,
            "Arduino CLI not found. "
            "Place arduino-cli.exe inside the tools folder."
        )

    if not FIRMWARE_DIR.exists():

        return (
            False,
            f"Firmware folder not found: {FIRMWARE_DIR}"
        )


    # ======================================
    # ARDUINO CLI COMMANDS
    # ======================================

    commands = [

        [
            cli,
            "compile",
            "--fqbn",
            BOARD_FQBN,
            str(FIRMWARE_DIR),
        ],

        [
            cli,
            "upload",
            "-p",
            port,
            "--fqbn",
            BOARD_FQBN,
            str(FIRMWARE_DIR),
        ],

    ]


    # ======================================
    # EXECUTE COMMANDS
    # ======================================

    for command in commands:

        add_log(
            "Running: " + " ".join(command)
        )

        try:

            process = subprocess.Popen(
                command,
                cwd=str(PROJECT_ROOT),
                text=True,
                errors="replace",
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                bufsize=1,
            )

            assert process.stdout is not None

            for output_line in process.stdout:

                add_log(
                    output_line.rstrip(),
                    "system"
                )

            return_code = process.wait(timeout=180)

        except (
            OSError,
            subprocess.TimeoutExpired
        ) as exc:

            add_log(
                f"Upload command failed: {exc}",
                "error"
            )

            return False, str(exc)

        if return_code != 0:

            return (
                False,
                "Arduino CLI failed. "
                "See terminal output above."
            )


    # ======================================
    # SUCCESS
    # ======================================

    add_log(
        "Firmware uploaded successfully."
    )

    return (
        True,
        "Firmware uploaded. Click Connect to read results."
    )