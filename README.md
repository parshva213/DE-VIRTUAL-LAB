# DE Virtual Lab — Digital Electronics Virtual Lab

A full-stack web application for learning Digital Electronics through interactive logic gate schematics, a drag-and-drop circuit simulator, Boolean algebra & Karnaugh Map minimization tools, guided lab experiments, physical logic-gate detection, and student progress tracking.

---

## Key Features

### Interactive Learning & Minimization

- **Home & Live Gate Demo** (`/`) — Interactive AND-gate SVG circuit schematic synced in real time with input switches and a live-highlighted truth table.
- **Learn Hub** (`/learn` or `/hub`) — Interactive Number Systems & Complement Converter (Decimal, Binary, Octal, Hexadecimal, 8-bit 1's and 2's Complement) alongside core digital electronics lessons.
- **Boolean Logic & Canonical Solver** (`/boolean`) — Canonical Sum of Products (`SOP Σm`) derivation for primitive gates (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR`) and a Boolean algebra laws reference table.
- **Karnaugh Map (K-Map) Solver** (`/kmap`) — Interactive 2-, 3-, and 4-variable K-Map grid with cell toggles and a generalized Quine–McCluskey minimal SOP solver.
- **Truth Table Generator** (`/truth-table`) — Generates $2^n$ row truth tables (2 to 4 inputs) with live bit switches and CSV export.
- **Q&A Forum** (`/quiz` or `/qa`) — Searchable, category-filtered digital electronics Q&A discussion board (authentication required).

### Virtual & Hardware Labs

- **Logic Gates & Schematics** (`/gates`) — Real-time SVG signal propagation stage for `AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, and `XNOR` gates with truth table preview and CSV export.
- **Digital Circuit Simulator** (`/simulator`) — Full-screen Cedar Logic-style drag-and-drop workspace (`1024px+` desktop screen guard, authentication required) supporting:
  - Multi-input gates (2 to 8 inputs), wire routing, zoom, grid snapping, and undo/redo history
  - Real-time digital signal evaluation and clock pulse simulation
  - Cloud project save, load, update, and delete backed by PostgreSQL (`/api/circuits`)
- **Hardware Gate Detection** (`/hardware`) — Arduino Uno dashboard with COM port selection, firmware upload, connection controls, live gate detection, likely IC number, output signature, highlighted truth table, wiring reminder and serial terminal (`1024px+`, authentication required).
- **Virtual Experiments Manual** (`/experiments`) — 6 syllabus-aligned digital electronics experiments with guided procedures, verification checks, and completion tracking (authentication required).

### Accounts, Progress & UI

- **Authentication** (`/login`, `/signup`) — User registration and sign-in backed by PostgreSQL, Werkzeug password hashing, Flask sessions, and signed `itsdangerous` bearer tokens (`X-Auth-Token` / `Authorization: Bearer`).
- **Progress Dashboard** (`/progress`) — Tracks completed experiments, quiz history, learning points, and JSON progress report export (authentication required).
- **Theme Engine** — Cyber Dark, Clean Light, and System Auto modes persisted in `localStorage`.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.10+, Flask 3.1, Flask-CORS, Werkzeug, `itsdangerous`, `python-dotenv` |
| **Physical hardware** | Arduino Uno, pySerial at 9600 baud, Arduino CLI, optional SSD1306 OLED (Adafruit GFX and SSD1306 libraries) |
| **Database** | PostgreSQL (`psycopg` 3 with `dict_row`) |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (ES Modules), Bootstrap 5.3, Bootstrap Icons |
| **Simulator / Lab UI** | Custom SVG Vector Renderer, jQuery UI (drag/drop workspace), React 18 & Babel Standalone (`hardware.html`) |
| **Dev Proxy & Runner** | Unified dual-server launcher (`server.py`) with colored request logs and `/api/*` proxy (`frontend_server.py`, `requests`) |

---

## Project Structure

```text
DE-V/
├── server.py                      # Unified dev runner (frontend :8000 + backend :5000)
├── frontend_server.py             # Serves frontend HTML/CSS/JS/assets & proxies /api/*
├── requirements.txt               # Python dependencies
├── .env.example                   # Environment variable template
├── database/
│   ├── migrations/               # Versioned SQL migrations
│   └── schema.sql                 # PostgreSQL schema (tables & indexes)
├── backend/
│   ├── app.py                     # Flask application factory & /api/health endpoints
│   ├── db.py                      # PostgreSQL connection management via psycopg
│   ├── logger.py                 # Request and error logs
│   ├── migrations.py             # Startup migration runner
│   ├── auth/
│   │   ├── routes.py              # /api/auth (check, register, login, logout)
│   │   └── utils.py               # Signed token & session user resolution
│   ├── simulator/
│   │   └── routes.py              # /api/circuits CRUD endpoints
│   ├── progress/
│   │   └── routes.py              # /api/progress metrics, experiment & activity logging
│   ├── qa/
│   ├── quiz/
│   ├── universities/
│   ├── users/
│   └── hardware/
│       ├── __init__.py           # Hardware Blueprint export
│       ├── routes.py             # Catalog, simulated trainer and physical Arduino APIs
│       ├── arduino.py            # Serial reader and gate detection
│       ├── firmware.py           # Compile and upload the sketch
│       └── state.py              # Shared state, locks and terminal logs
├── firmware/
│   └── logic_gate_tester/
│       └── logic_gate_tester.ino # Arduino Uno sketch
├── tools/
│   └── arduino-cli.exe           # Optional local CLI on Windows
├── frontend/
│   ├── index.html                 # Home page & live AND-gate demo
│   ├── login.html                 # Sign in page
│   ├── signup.html                # Registration page
│   ├── experiments.html           # Guided virtual experiments manual
│   ├── progress.html              # Student progress dashboard
│   ├── basic/
│   │   ├── learn/
│   │   │   ├── hub.html           # Learn Hub & number system converter
│   │   │   └── quiz.html          # Q&A Forum page
│   │   └── minimization/
│   │       ├── boolean.html       # Boolean Logic & Canonical SOP solver
│   │       ├── kmap.html          # 2/3/4-variable K-Map solver
│   │       └── truth-table.html   # Truth table generator & CSV export
│   └── lab/
│       ├── gates.html             # Logic gates & signal propagation schematic
│       ├── simulator.html         # Full-screen circuit simulator workspace
│       └── hardware.html          # Arduino gate tester dashboard
├── css/                           # Core, navbar, hardware, simulator, responsive & screen-guard styles
├── js/                            # Modular frontend engines (app, auth, gates, hardware, kmap, cedarSimulator, etc.)
└── assets/
    └── icons/                     # App logo and avatar icons
```

---

## Getting Started

### 1. Prerequisites

- **Python 3.10+**
- **PostgreSQL** (running locally or accessible via network)

### 2. Clone & Create Virtual Environment

Replace `YOUR_REPOSITORY_URL` with the repository URL.

```powershell
git clone "YOUR_REPOSITORY_URL" DE-V
cd DE-V
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

> On Linux/macOS, activate with `source .venv/bin/activate`.

### 3. Install Dependencies

```powershell
pip install --upgrade pip
pip install -r requirements.txt
```

### 4. Configure Environment Variables

Copy `.env.example` to `.env` and update it with your PostgreSQL connection string:

```powershell
Copy-Item .env.example .env
```

`.env` variables:

```env
DATABASE_URL=postgresql://user_name:password@localhost:5432/digital_electronics
FLASK_SECRET_KEY=your-secret-key
FRONTEND_PORT=8000
BACKEND_PORT=5000
BACKEND_HOST=127.0.0.1
```

### 5. Initialize the PostgreSQL Database

For a fresh database, use an existing PostgreSQL login with permission to create a database, or ask your administrator to create it with that login as owner. Replace `user_name` with the role in `DATABASE_URL`.

```powershell
createdb -h localhost -U user_name digital_electronics
```

The backend runs pending migrations on startup unless `SKIP_AUTO_MIGRATIONS=1`. Check the startup log for migration warnings. If you manage the schema manually, the original schema import command is available below. Use it only on an empty database and coordinate it with migration history.

```powershell
psql -h localhost -U user_name -d digital_electronics -v ON_ERROR_STOP=1 -f database/schema.sql
```

---

## Running the Application

### Option A: Unified Development Server (Recommended)

`server.py` starts both the backend API server (port `5000`) and the frontend server (port `8000`) in one process, proxying `/api/*` requests from the frontend to the backend:

```powershell
python server.py
```

Open **`http://localhost:8000`** in your browser.

### Option B: Run Frontend and Backend Separately

Terminal 1 (Backend API):

```powershell
python -m backend.app
```

Terminal 2 (Frontend + `/api/*` proxy):

```powershell
python frontend_server.py
```

### Verify Health

- Backend health: `GET http://localhost:5000/api/health`
- Database connectivity: `GET http://localhost:5000/api/health/db`

---

## Arduino setup

Connect an **Arduino Uno** by USB to the computer running Flask. The backend opens the serial port at **9600 baud**. Open [the hardware dashboard](http://localhost:8000/hardware) on that same computer using localhost. The physical board and terminal are shared across tabs in the backend process.

### Prepare the firmware

If the correct sketch is already on the Uno, skip to [Connect and test](#connect-and-test). Uploads use the following paths relative to the project root.

| Path | Purpose |
|---|---|
| `firmware/logic_gate_tester/logic_gate_tester.ino` | Sketch for the Uno |
| `tools/arduino-cli.exe` | Windows CLI executable. The backend also checks PATH. |

Install the board core and display libraries once. If the CLI is on PATH, replace `.\tools\arduino-cli.exe` with `arduino-cli`.

```powershell
.\tools\arduino-cli.exe core update-index
.\tools\arduino-cli.exe core install arduino:avr
.\tools\arduino-cli.exe lib install "Adafruit GFX Library"
.\tools\arduino-cli.exe lib install "Adafruit SSD1306"
.\tools\arduino-cli.exe board list
```

The sketch targets `arduino:avr:uno`. It can run without the optional 128×64 SSD1306 OLED at I²C address `0x3C`. Compilation still requires the display libraries.

### Connect and test

1. Verify the tester wiring against the sketch and the exact IC pinout before powering the circuit. The dashboard wiring reminder is incomplete. The sketch also uses D5 as an input with a pull-up for IC pin 11.
2. Close Arduino IDE Serial Monitor and any other program using the port.
3. Open **Hardware → Refresh ports** and select the Uno’s COM port.
4. If needed, choose **Upload firmware** and wait for the success message in the terminal.
5. Click **Connect**. The Uno may reset briefly. Check the gate, output signature and truth table.
6. Click **Disconnect** before opening the port in another application.

### Interpret a reading

For two-input gates, read the four output bits in input order `00`, `01`, `10`, `11`. For example, `0001` means only the last input pair produced a HIGH output.

| Gate | Signature | Example IC |
|---|---|---|
| AND | `0001` | 74HC08 |
| OR | `0111` | 74HC32 |
| NAND | `1110` | 74HC00 |
| NOR | `1000` | 74LS02 |
| XOR | `0110` | 74HC86 |
| NOT | `1010` | U74HC04L |

The NOT test repeats the input sequence `0, 1` twice and checks pin 10 separately. The dashboard highlights reference rows whose output is HIGH. The IC label is an estimate. For NOT, the Python mapping displays `74LS04` while the sketch reports `U74HC04L`. XNOR is available in the virtual tools, but the supplied sketch does not detect it.

---

## Routes & API Reference

### Frontend Routes (`frontend_server.py` on port `8000`)

| Route | Target Page | Auth Guard |
|---|---|---|
| `/` | `frontend/index.html` | Public |
| `/learn`, `/hub` | `frontend/basic/learn/hub.html` | Public |
| `/quiz`, `/qa` | `frontend/basic/learn/quiz.html` | Protected |
| `/boolean` | `frontend/basic/minimization/boolean.html` | Public |
| `/kmap` | `frontend/basic/minimization/kmap.html` | Public |
| `/truth-table` | `frontend/basic/minimization/truth-table.html` | Public |
| `/gates` | `frontend/lab/gates.html` | Public |
| `/simulator` | `frontend/lab/simulator.html` | Protected (`≥ 1024px` screen) |
| `/hardware` | `frontend/lab/hardware.html` | Protected (`≥ 1024px` screen) |
| `/experiments` | `frontend/experiments.html` | Protected |
| `/progress` | `frontend/progress.html` | Protected |
| `/login`, `/signup` | `frontend/login.html`, `frontend/signup.html` | Public |

### Backend API Endpoints (`backend/app.py` on port `5000`)

#### Health

- `GET /api/health` — Service status
- `GET /api/health/db` — PostgreSQL connectivity check

#### Authentication (`/api/auth`)

- `GET /api/auth/check` — Check current session or token authentication
- `POST /api/auth/register` — Register a new user (`username`, `email`, `password`, optional `full_name`, `role`)
- `POST /api/auth/login` — Sign in with username/email and password; returns signed token & sets session
- `POST /api/auth/logout` (`GET` also supported) — Clear session

#### Circuit Simulator (`/api/circuits`)

- `GET /api/circuits` — List saved circuits for the authenticated user
- `GET /api/circuits/<id>` — Retrieve a saved circuit (owner or public)
- `POST /api/circuits` — Save a new circuit (`title`, `description`, `circuit_json`, `is_public`)
- `PUT` / `PATCH /api/circuits` or `/api/circuits/<id>` — Update an existing circuit
- `DELETE /api/circuits/<id>` — Delete a user-owned circuit

#### Progress (`/api/progress`)

- `GET /api/progress` — Retrieve overall weighted progress (`experiments`, `quizzes`, `circuits`, `activity_count`)
- `POST /api/progress/experiment` — Record experiment completion/status
- `POST /api/progress/activity` — Log a learning activity event

#### Hardware (`/api/hardware`)

The dashboard uses the physical Arduino endpoints below. Send POST bodies as JSON and replace `COM3` with the selected port.

| Method | Path | Result or request body |
|---|---|---|
| GET | `/api/hardware/arduino/status` | Physical connection, port list, gate, chip, signature and error |
| GET | `/api/hardware/arduino/logs?after=0` | Entries after the supplied log ID. Use the last received ID for the next request. |
| POST | `/api/hardware/arduino/connect` | `{"port":"COM3"}` |
| POST | `/api/hardware/arduino/disconnect` | `{}` |
| POST | `/api/hardware/arduino/upload` | `{"port":"COM3"}`. Releases the port before compiling and uploading. |

The original catalog and simulated trainer endpoints remain available separately.

- `GET /api/hardware/boards` — List hardware board metadata (`de-trainer-kit-v1`, `fpga-board-de10`)
- `GET /api/hardware/ics` — List 74xx TTL IC catalog (supports `?category=...` filter)
- `GET /api/hardware/status` — Get simulated trainer session state
- `POST /api/hardware/control` — Legacy mock input/output state endpoint

---

## Database Schema

Defined in [`database/schema.sql`](database/schema.sql):

- `users` — User accounts, hashed passwords, roles (`student`, `instructor`, `tester`, `admin`), and profile metadata
- `experiments` — Experiment catalog (`slug`, `title`, `category`, `description`)
- `experiment_progress` — Per-user experiment status and scores
- `saved_circuits` — User circuit designs stored as `JSONB`
- `quiz_attempts` — Quiz score records and answers (`JSONB`)
- `qa_questions`, `qa_replies`, `qa_reports` — Schema for community Q&A questions, nested replies, and moderation reports
- `learning_activity` — Timestamped user activity log (`JSONB` metadata)

---

## Troubleshooting

| Symptom | What to check |
|---|---|
| Registration fails with `permission denied for table users` or `sequence users_id_seq` | Check which role owns the objects and which role appears in `DATABASE_URL`. In pgAdmin, inspect the table and sequence privileges separately. The registration role needs the relevant table permissions and sequence usage. |
| No COM ports appear | Run `python -m serial.tools.list_ports` in the active environment. Check the USB data cable and Windows Device Manager. |
| Port access is denied | Close Serial Monitor, disconnect other serial clients and retry. |
| Dashboard receives `hardware_state` instead of `ports` | Check that the JavaScript targets `/api/hardware/arduino/status`. The shorter status route serves the simulator. |
| Arduino requests return 403 | Use `http://localhost:8000/hardware` on the server computer. Check the configured ports and JSON request headers. |
| Upload fails | Check the sketch folder, CLI path, AVR core and display libraries. Read the dashboard terminal before retrying. |
| Backend returns 502 through the proxy | Check the backend process, `BACKEND_HOST`, `BACKEND_PORT` and the project logs in `logs/app.log` and `logs/errors.log`. |
| Page asks for a bigger screen | Increase the browser viewport to at least 1024 px. |

---

## Current Module Notes

- **Combinational & Sequential Navbar Groups:** Currently displayed in the top navigation bar as upcoming/configuring module placeholders (`frontend/combinational/` and `frontend/sequential/`).
- **Q&A Forum:** The UI at `/quiz` (`/qa`) currently renders sample client-side Q&A threads; the corresponding `qa_questions`, `qa_replies`, and `qa_reports` tables are already defined in `database/schema.sql` for backend API integration.
