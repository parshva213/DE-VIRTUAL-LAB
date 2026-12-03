# DE Virtual Lab — Application Pages Guide

This document explains every page in the **Digital Electronics Virtual Lab (DE Virtual Lab)** application: how it is routed, what happens under the hood, and what functionality it performs for the user.

---

## 1. Application Architecture & Shared Page Lifecycle

- **Unified Server (`server.py`):** Runs both the frontend server (`frontend_server.py` on port `8000`) and the Flask backend API (`backend/app.py` on port `5000`).
- **Routing & API Proxy (`frontend_server.py`):** Serves HTML pages from `frontend/`, static assets from `css/`, `js/`, and `assets/`, maps clean URL aliases (e.g., `/simulator` → `frontend/lab/simulator.html`), and proxies `/api/*` requests to the Flask backend.
- **Global Bootstrap (`js/app.js`):** Loaded as an ES module on every page. On load, it:
  1. Enforces client-side/API authentication guards for protected routes (`basic/learn/quiz`, `progress`, `experiments`, `lab/hardware`, `lab/simulator`), redirecting unauthenticated users to `/login?next=<path>`.
  2. Applies the saved appearance theme (`dark`, `light`, or `auto`) immediately via `ThemeEngine` (`js/theme.js`) to avoid theme flicker.
  3. Detects the active page and dynamically injects the shared top navigation bar (`#navbar-mount`) and footer (`#footer-mount`) via `UIEngine` (`js/ui.js`).

---

## 2. Page & Route Summary

| Page | Route(s) | Source File | Auth Guard | Screen Guard | Primary Modules / APIs |
|---|---|---|---|---|---|
| Home & Live Gate Demo | `/` | `frontend/index.html` | Public | None | `svgRenderer.js`, `gates.js`, `truthTable.js` |
| Learn Hub & Converter | `/learn`, `/hub` | `frontend/basic/learn/hub.html` | Public | None | Inline converter script, Bootstrap Accordion |
| Q&A Forum | `/quiz`, `/qa` | `frontend/basic/learn/quiz.html` | Protected | None | Inline Q&A filter/search script |
| Boolean Logic & SOP Solver | `/boolean` | `frontend/basic/minimization/boolean.html` | Public | None | `boolean.js` |
| Karnaugh Map (K-Map) Solver | `/kmap` | `frontend/basic/minimization/kmap.html` | Public | None | `kmap.js` |
| Truth Table Generator | `/truth-table` | `frontend/basic/minimization/truth-table.html` | Public | None | `truthTable.js`, `ui.js` |
| Logic Gates & Schematics | `/gates` | `frontend/lab/gates.html` | Public | None | `simulator.js`, `svgRenderer.js`, `gates.js`, `truthTable.js`, `boolean.js` |
| Digital Circuit Simulator | `/simulator` | `frontend/lab/simulator.html` | Protected | `≥ 1024px` | `cedarSimulator.js`, `cedarGates.js`, jQuery UI, `/api/circuits` |
| Hardware Interface | `/hardware` | `frontend/lab/hardware.html` | Protected | `≥ 1024px` | `app.js`, `/api/hardware/*` (backend ready; UI scaffolded) |
| Virtual Experiments Manual | `/experiments` | `frontend/experiments.html` | Protected | None | `experiments.js`, `storage.js`, `ui.js` |
| Progress Dashboard | `/progress` | `frontend/progress.html` | Protected | None | `storage.js`, `ui.js` |
| Sign In | `/login` | `frontend/login.html` | Public | None | `storage.js`, `POST /api/auth/login` |
| Sign Up | `/signup` | `frontend/signup.html` | Public | None | `storage.js`, `POST /api/auth/register` |

---

## 3. Detailed Page-by-Page Breakdown

### 3.1 Landing Page

#### Home & Live Gate Demo (`/`)
- **File:** `frontend/index.html`
- **Access:** Public
- **What is happening:**
  - On `DOMContentLoaded`, imports `SVGRenderer`, `GateLogic`, and `TruthTableEngine`.
  - Attaches `change` listeners to `#demo-switch-a` and `#demo-switch-b`.
  - Whenever either switch changes, evaluates `GateLogic.AND(a, b)`, re-renders the SVG schematic inside `#home-demo-svg`, and highlights the active row in the truth table mounted at `#tt-mount-container`.
- **What it performs:**
  - Presents the main hero banner with quick-action links to `/simulator`, `/learn`, and `/experiments`.
  - Provides an interactive live **AND-gate** hardware input demonstration synced with a live truth table.
  - Displays an 8-card **Platform Features** overview linking to the Simulator, Truth Tables, Boolean Logic, K-Maps, Hardware Input, Experiments, Quiz/Q&A, and Progress pages.

---

### 3.2 Basic — Learn Section

#### Learn Hub (`/learn`, `/hub`)
- **File:** `frontend/basic/learn/hub.html`
- **Access:** Public
- **What is happening:**
  - Listens to `input` events on `#num-input-decimal` (range `0`–`255`) and computes base conversions and 8-bit complements on every keystroke.
  - Uses Bootstrap 5 Accordion (`#learnAccordion`) for collapsible lesson panels.
- **What it performs:**
  - **Interactive Number Systems & Complement Converter:** Converts any decimal input (`0`–`255`) in real time to 8-bit **Binary**, **Octal**, **Hexadecimal**, **8-bit 1's Complement**, and **8-bit 2's Complement**.
  - **Core Theory Lessons & Cards:** Covers Basic Logic Gates (`AND`, `OR`, `NOT`), Universal Gates (`NAND`, `NOR`), and Boolean Algebra / De Morgan's Theorems.

#### Q&A Forum (`/quiz`, `/qa`)
- **File:** `frontend/basic/learn/quiz.html`
- **Access:** Protected (requires login)
- **What is happening:**
  - Renders a client-side array of 7 sample Q&A threads (`questions`) into `#qa-questions-mount`.
  - Filters threads by category button (`all`, `gates`, `kmap`, `boolean`, `hardware`) and live search input (`#qa-search`).
- **What it performs:**
  - Lets authenticated students search and browse topic-tagged Digital Electronics Q&A threads with answer counts, view counts, and answered badges.
  - Displays sidebar **Community Stats** and **Popular Topics** tags.
  - *Implementation note:* `js/quiz.js` contains a 5-question `QuizEngine` for scored assessments, while `quiz.html` currently renders the client-side Q&A forum UI and shows a `"Ask Question feature coming soon!"` alert on **Ask a Question**.

---

### 3.3 Basic — Minimization Section

#### Boolean Logic & Canonical Solver (`/boolean`)
- **File:** `frontend/basic/minimization/boolean.html`
- **Access:** Public
- **What is happening:**
  - Imports `BooleanEngine` (`js/boolean.js`).
  - Listens to `change` on `#select-gate-sop` and calls `BooleanEngine.getMintermsSOP(gate)` to update `#sop-expr-output` and `#sop-minterm-output`.
  - Calls `BooleanEngine.getLawsList()` on load to populate `#laws-table-body`.
- **What it performs:**
  - **Gate SOP Derivation:** Displays the canonical Sum of Products expression (e.g., `Y = A · B`) and Sigma minterm notation (e.g., `Σm(3)`) for `AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, and `XNOR`.
  - **Boolean Algebra Laws Reference:** Presents a reference table of 10 fundamental laws (Identity, Null/Dominance, Idempotent, Complement, Double Negation, Commutative, Associative, Distributive, and De Morgan's Theorems 1 & 2).

#### Karnaugh Map (K-Map) Solver (`/kmap`)
- **File:** `frontend/basic/minimization/kmap.html`
- **Access:** Public
- **What is happening:**
  - Imports `KMapEngine` (`js/kmap.js`), which builds Gray-code K-Map grids and runs a Quine–McCluskey prime-implicant minimization algorithm (`KMapEngine.solve(cells, numVars)`).
  - Maintains independent cell state arrays for 2-variable (`4` cells), 3-variable (`8` cells), and 4-variable (`16` cells) maps.
- **What it performs:**
  - Lets users switch between **2, 3, and 4 variables** (`A, B`, `A, B, C`, `A, B, C, D`).
  - Clicking any minterm cell (`m0..m15`) toggles its value between `0` and `1` (with **Clear All (0)** and **Set All (1)** shortcuts).
  - Updates **Canonical Minterms** (`F = Σm(...)`) and the **Minimal Simplified Expression** (`#kmap-result-expr`) in real time.

#### Truth Table Generator (`/truth-table`)
- **File:** `frontend/basic/minimization/truth-table.html`
- **Access:** Public
- **What is happening:**
  - Imports `TruthTableEngine` (`js/truthTable.js`) and `UIEngine` (`js/ui.js`).
  - Syncs gate selection (`#tt-gate-select`), input count (`#tt-inputs-select`: 2, 3, or 4 inputs; disabled/locked to 1 input for `NOT`), and live bit switches (`#bit-switch-a` through `#bit-switch-d`).
- **What it performs:**
  - Generates $2^n$-row truth tables (`2`, `4`, `8`, or `16` rows) for all 7 primitive logic gates.
  - Highlights the truth table row matching the current `Bit A`–`Bit D` toggle switch states.
  - Exports the active truth table to a downloadable `.csv` file via **Export CSV**.

---

### 3.4 Lab Section

#### Logic Gates & Signal Propagation (`/gates`)
- **File:** `frontend/lab/gates.html`
- **Access:** Public
- **What is happening:**
  - Initializes `SimulatorController` (`js/simulator.js`), which manages input/gate state, persists session state in `sessionStorage`, renders the SVG stage (`SVGRenderer`), updates the truth table (`TruthTableEngine`), and displays the Boolean expression (`BooleanEngine`).
  - Supports toggling inputs by clicking the schematic pins or pressing keyboard keys `A` / `B`.
- **What it performs:**
  - Displays a live vector SVG schematic (`#circuit-svg-stage`) of the selected gate (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR`) with real-time signal propagation coloring.
  - Shows a synchronized **Truth Table Preview** with **Export CSV** and a **Boolean Expression** box.
  - Provides a **Reset** button (`#btn-reset-simulator`) to restore the default `AND` gate state.

#### Digital Circuit Simulator (`/simulator`)
- **File:** `frontend/lab/simulator.html`
- **Access:** Protected (requires login) + Screen Guard (`≥ 1024px` viewport width)
- **What is happening:**
  - On screens narrower than `1024px`, `#screen-guard` hides the workspace and prompts the user to use a laptop/desktop display.
  - On desktop screens, initializes `CedarSimulator` (`js/cedarSimulator.js`) with `CedarGates` (`js/cedarGates.js`) and jQuery UI draggable/resizable interactions.
  - Connects to the backend `/api/circuits` endpoints (`backend/simulator/routes.py`) for cloud project CRUD operations.
- **What it performs:**
  - **Component Sidebar:** Provides a resizable left panel with 10 Cedar Logic categories. Populated categories include **Basic Gates** (`AND`, `OR`, `XOR`, `XNOR`, `NAND`, `NOR`, `BUBBLE_AND`, `BUBBLE_OR` with `2`–`8` inputs), **Invert & Connect** (`NOT`, `BUFFER`), and **Input and Output** (`SWITCH`, `CLOCK`, `LED`, `DISPLAY_7SEG`), while categories 4–10 display `"Modules coming soon"`.
  - **Interactive Canvas & Wiring:** Supports drag-and-drop placement, pin-to-pin SVG wire routing, grid snapping, zoom (`50%`–`200%`), simulation pause/resume, and clock pulsing.
  - **Workspace Tools:** Includes **Undo/Redo** (`Ctrl+Z` / `Ctrl+Y`), **Quick Save** (`Ctrl+S`), **Fullscreen**, **Export SVG**, and **Clear Canvas**.
  - **Cloud Projects (`My Projects`):** Lists, loads, saves, updates, and deletes circuit designs stored as `JSONB` in PostgreSQL (`saved_circuits` table).

#### Hardware Interface (`/hardware`)
- **File:** `frontend/lab/hardware.html`
- **Access:** Protected (requires login) + Screen Guard (`≥ 1024px` viewport width)
- **What is happening:**
  - Loads React 18, Babel Standalone, `js/app.js`, and the `< 1024px` screen-guard overlay (`#screen-guard`).
  - On the backend, `backend/hardware/routes.py` exposes `/api/hardware/boards`, `/api/hardware/ics`, `/api/hardware/status`, and `/api/hardware/control`.
- **What it performs (Current State):**
  - Currently acts as a UI shell/placeholder: `<main></main>` is empty and no page-specific React/JS controller is mounted in `hardware.html` yet, so only the navbar, footer, and small-screen guard render.

---

### 3.5 Experiments & Progress Tracking

#### Virtual Experiments Manual (`/experiments`)
- **File:** `frontend/experiments.html`
- **Access:** Protected (requires login)
- **What is happening:**
  - Reads `ExperimentsEngine.experimentsList` (`js/experiments.js`) and `StorageEngine.getCompletedExperiments()` (`js/storage.js`) to render 6 experiment cards inside `#experiments-mount`.
- **What it performs:**
  - Displays a static **Physical Hardware Monitor (Breadboard Simulation)** status bar (`PIN A`–`PIN D`).
  - Lists 6 structured lab experiments (Basic Logic Gates, Universal Gates, Half/Full Adder, 4:1 MUX, D Flip-Flop, and 4-Bit Binary Counter) with objectives, step-by-step procedures, and an **Open in Simulator** button.
  - Lets users click **Mark as Complete** to record completion in `localStorage` via `StorageEngine.markExperimentCompleted()`. *(Note: the `.btn-verify-exp` **Verify Results** click handler is currently commented out in `experiments.html`.)*

#### Student Progress Dashboard (`/progress`)
- **File:** `frontend/progress.html`
- **Access:** Protected (requires login)
- **What is happening:**
  - Reads `StorageEngine.getUserProgress()`, `getCompletedExperiments()`, and `getQuizScores()` from `localStorage` on `DOMContentLoaded`.
- **What it performs:**
  - Shows 3 summary stat cards: **Experiments Completed** (`X / 6`), **Quizzes Attempted**, and **Total Learning Points**.
  - Renders a **Quiz History Log** table showing timestamp, question count, and percentage score.
  - Provides **Export JSON Progress** (downloads `de_virtual_lab_progress.json`) and **Reset Data** (`StorageEngine.clearAll()`). *(Note: `backend/progress/routes.py` provides `/api/progress` for PostgreSQL-backed metrics, while `progress.html` currently reads from `localStorage`.)*

---

### 3.6 Authentication Pages

#### Sign In (`/login`)
- **File:** `frontend/login.html`
- **Access:** Public
- **What is happening:**
  - Reads the optional `?next=...` query parameter (and displays `#login-redirect-alert` when redirected from a protected page).
  - Submits username/email and password via `POST /api/auth/login` (`backend/auth/routes.py`).
- **What it performs:**
  - Verifies credentials against PostgreSQL (`users` table with Werkzeug password hashing), sets the Flask session, returns a signed `itsdangerous` token, persists session details via `StorageEngine.login()`, and redirects to the target `next` URL (or `/`).

#### Sign Up (`/signup`)
- **File:** `frontend/signup.html`
- **Access:** Public
- **What is happening:**
  - Validates client-side that `password === confirmPassword` and length is at least 6 characters, then sends a `POST /api/auth/register` request with `full_name`, `username`, `email`, `password`, and `role: 'tester'`.
- **What it performs:**
  - Registers a new user in PostgreSQL, checks for duplicate username/email, hashes the password, creates a session and auth token, stores the logged-in user via `StorageEngine.login()`, and redirects to the `next` URL (or `/`).

---

## 4. Planned / Placeholder Navigation Modules

In `js/ui.js`, the top navbar includes **Combinational** (Adders, Subtractors, MUX, DEMUX, Encoders & Decoders) and **Sequential** (Latches, Flip-Flops, Shift Registers & Synchronous Counters) dropdown menus marked as **Configuring Modules / Coming Soon**. The corresponding folders (`frontend/combinational/` and `frontend/sequential/`) currently contain no HTML pages.
