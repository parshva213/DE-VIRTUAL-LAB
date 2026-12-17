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
- **Hardware Gate Detection** (`/hardware`) — Dedicated physical hardware status page displaying only which logic gate is currently detected (not a virtual/emulated hardware simulator), designed for desktop display (`1024px+`, authentication required).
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
│   └── schema.sql                 # PostgreSQL schema (tables & indexes)
├── backend/
│   ├── app.py                     # Flask application factory & /api/health endpoints
│   ├── db.py                      # PostgreSQL connection management via psycopg
│   ├── auth/
│   │   ├── routes.py              # /api/auth (check, register, login, logout)
│   │   └── utils.py               # Signed token & session user resolution
│   ├── simulator/
│   │   └── routes.py              # /api/circuits CRUD endpoints
│   ├── progress/
│   │   └── routes.py              # /api/progress metrics, experiment & activity logging
│   └── hardware/
│       └── routes.py              # /api/hardware routes (planned for detected logic gate display; currently mock endpoints)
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
│       └── hardware.html          # Detected logic gate hardware display page
├── css/                           # Core, navbar, simulator, responsive & screen-guard styles
├── js/                            # Modular frontend engines (app, auth, gates, kmap, cedarSimulator, etc.)
└── assets/
    └── icons/                     # App logo and avatar icons
```

---

## Getting Started

### 1. Prerequisites
- **Python 3.10+**
- **PostgreSQL** (running locally or accessible via network)

### 2. Clone & Create Virtual Environment

```powershell
git clone <your-repo-url> DE-V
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

Create the database and apply `database/schema.sql`:

```powershell
createdb digital_electronics
psql -d digital_electronics -f database/schema.sql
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
> **Note:** The `/hardware` page is intended solely to display which physical logic gate is detected (not a virtual hardware simulator). `backend/hardware/routes.py` currently contains legacy mock endpoints and is pending alignment with physical gate-detection data:
- `GET /api/hardware/boards` — List hardware board metadata (`de-trainer-kit-v1`, `fpga-board-de10`)
- `GET /api/hardware/ics` — List 74xx TTL IC catalog (supports `?category=...` filter)
- `GET /api/hardware/status` — Get current hardware session state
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

## Current Module Notes

- **Combinational & Sequential Navbar Groups:** Currently displayed in the top navigation bar as upcoming/configuring module placeholders (`frontend/combinational/` and `frontend/sequential/`).
- **Q&A Forum:** The UI at `/quiz` (`/qa`) currently renders sample client-side Q&A threads; the corresponding `qa_questions`, `qa_replies`, and `qa_reports` tables are already defined in `database/schema.sql` for backend API integration.
