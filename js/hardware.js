/* ==========================================
   SCREEN SIZE GUARD
========================================== */

function updateWidth() {
  document.getElementById("sg-live-width").textContent =
    window.innerWidth;
}

updateWidth();

window.addEventListener("resize", updateWidth);


/* ==========================================
   GLOBAL VARIABLES
========================================== */

const $ = id => document.getElementById(id);

let lastLogId = 0;
let autoScroll = true;
let shownLines = 0;


/* ==========================================
   LOGIC GATE TRUTH TABLES
========================================== */

const truthTables = {

  NOT: {
    inputs: ["A", "Y"],

    rows: [
      ["0", "1"],
      ["1", "0"]
    ],

    note: "NOT uses one input. The output is the inverse of A."
  },

  AND: {
    rows: [
      ["0", "0", "0"],
      ["0", "1", "0"],
      ["1", "0", "0"],
      ["1", "1", "1"]
    ],

    note: "AND is HIGH only when both inputs are HIGH."
  },

  OR: {
    rows: [
      ["0", "0", "0"],
      ["0", "1", "1"],
      ["1", "0", "1"],
      ["1", "1", "1"]
    ],

    note: "OR is HIGH when at least one input is HIGH."
  },

  NAND: {
    rows: [
      ["0", "0", "1"],
      ["0", "1", "1"],
      ["1", "0", "1"],
      ["1", "1", "0"]
    ],

    note: "NAND is the inverse of AND."
  },

  NOR: {
    rows: [
      ["0", "0", "1"],
      ["0", "1", "0"],
      ["1", "0", "0"],
      ["1", "1", "0"]
    ],

    note: "NOR is HIGH only when both inputs are LOW."
  },

  XOR: {
    rows: [
      ["0", "0", "0"],
      ["0", "1", "1"],
      ["1", "0", "1"],
      ["1", "1", "0"]
    ],

    note: "XOR is HIGH when the inputs are different."
  },

  XNOR: {
    rows: [
      ["0", "0", "1"],
      ["0", "1", "0"],
      ["1", "0", "0"],
      ["1", "1", "1"]
    ],

    note: "XNOR is HIGH when the inputs are the same."
  }

};


/* ==========================================
   HARDWARE API CONFIGURATION
========================================== */

const HARDWARE_API = "/api/hardware/arduino";


/* ==========================================
   API REQUEST HANDLER
========================================== */

async function api(url, method = "GET", body = null) {

  const endpoint = url.replace(/^\/api\//, "/");

  const targetUrl = HARDWARE_API + endpoint;

  const options = {
    method,
    headers: {
      "Content-Type": "application/json"
    }
  };

  if (body !== null) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(targetUrl, options);

  let data;

  try {

    data = await response.json();

  } catch {

    throw new Error(
      `Server returned invalid response (${response.status}).`
    );

  }

  if (!response.ok || data.ok === false) {

    throw new Error(
      data.error || "Request failed."
    );

  }

  return data;
}


/* ==========================================
   REFRESH AVAILABLE COM PORTS
========================================== */

async function refreshPorts() {

  try {

    const data = await api("/api/status");

    const select = $("port");
    const previous = select.value;

    select.innerHTML = "";

    if (!data.ports.length) {

      select.add(
        new Option("No COM ports found", "")
      );

      return;
    }

    data.ports.forEach(port => {

      select.add(
        new Option(
          `${port.device} — ${port.description}`,
          port.device
        )
      );

    });

    if (data.ports.some(p => p.device === previous)) {
      select.value = previous;
    }

  } catch (error) {

    showMessage(error.message);

  }

}


/* ==========================================
   UPLOAD ARDUINO FIRMWARE
========================================== */

async function uploadFirmware() {

  const port = $("port").value;

  if (!port) {
    return showMessage(
      "Select the Arduino COM port first."
    );
  }

  $("uploadButton").disabled = true;

  showMessage("Compiling and uploading firmware...");

  try {

    const data = await api(
      "/api/upload",
      "POST",
      { port }
    );

    showMessage(data.message);

    await updateStatus();

  } catch (error) {

    showMessage(
      "Upload failed: " + error.message
    );

  } finally {

    $("uploadButton").disabled = false;

  }

}


/* ==========================================
   CONNECT ARDUINO
========================================== */

async function connectArduino() {

  const port = $("port").value;

  if (!port) {
    return showMessage("Select a COM port first.");
  }

  showMessage("Connecting to Arduino...");

  try {

    const data = await api(
      "/api/connect",
      "POST",
      { port }
    );

    showMessage(data.message);

    await updateStatus();

  } catch (error) {

    showMessage(
      "Connection failed: " + error.message
    );

  }

}


/* ==========================================
   DISCONNECT ARDUINO
========================================== */

async function disconnectArduino() {

  try {

    const data = await api(
      "/api/disconnect",
      "POST"
    );

    showMessage(data.message);

    await updateStatus();

  } catch (error) {

    showMessage(
      "Disconnect failed: " + error.message
    );

  }

}


/* ==========================================
   RENDER TRUTH TABLE
========================================== */

function renderTruthTable(gate) {

  const body = $("truthBody");

  const info = truthTables[gate];

  $("truthGate").textContent = info
    ? gate + " truth table"
    : "No gate selected";


  // No gate detected

  if (!info) {

    body.innerHTML = `
      <tr>
        <td colspan="3" class="empty">
          Truth table appears when a gate is detected.
        </td>
      </tr>
    `;

    $("truthNote").textContent =
      "The active gate's output rows are highlighted in green.";

    return;
  }


  // Generate table headings

  const isNot = gate === "NOT";

  const headings = isNot
    ? ["Input A", "Output Y"]
    : ["Input A", "Input B", "Output Y"];

  document.querySelector(
    "#hardware thead tr"
  ).innerHTML = headings
    .map(heading => `<th>${heading}</th>`)
    .join("");


  // Generate truth table rows

  body.innerHTML = info.rows.map(row => {

    const output = row[row.length - 1];

    return `
      <tr class="${output === "1" ? "active" : ""}">
        ${row.map(value => `<td>${value}</td>`).join("")}
      </tr>
    `;

  }).join("");


  // Update gate explanation

  $("truthNote").textContent =
    info.note + " Rows with output 1 are highlighted.";

}


/* ==========================================
   UPDATE HARDWARE STATUS
========================================== */

async function updateStatus() {

  try {

    const data = await api("/api/status");


    // Connection status

    $("connection").innerHTML = `
      <i class="dot"></i>
      ${
        data.connected
          ? "Connected · " + escapeHtml(data.port || "")
          : "Not connected"
      }
    `;

    $("connection").className = data.connected
      ? "pill ok"
      : "pill";


    // Detected gate

    $("gate").textContent =
      data.gate || "Waiting for Arduino";


    // IC number

    $("chip").textContent = data.chip
      ? "Likely IC: " + data.chip
      : "";


    // Output signature

    $("signature").textContent =
      data.signature || "----";


    // Update truth table

    renderTruthTable(data.gate);


    // Display backend errors

    if (data.error) {
      showMessage(data.error);
    }

  } catch (error) {

    $("connection").textContent =
      "Flask server unavailable";

    $("connection").className = "pill";

    showMessage(error.message);

  }

}


/* ==========================================
   HTML ESCAPING
========================================== */

function escapeHtml(value) {

  return String(value).replace(
    /[&<>"']/g,
    ch => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[ch]
  );

}


/* ==========================================
   DISPLAY STATUS MESSAGE
========================================== */

function showMessage(message) {
  $("message").textContent = message;
}


/* ==========================================
   FETCH SERIAL TERMINAL LOGS
========================================== */

async function pollLogs() {

  try {

    const data = await api(
      `/api/logs?after=${lastLogId}`
    );

    for (const entry of data.logs) {

      appendLog(entry);

      lastLogId = Math.max(
        lastLogId,
        entry.id
      );

    }

  } catch (_) {

    // Status polling reports server availability.

  }

}


/* ==========================================
   APPEND TERMINAL LOG
========================================== */

function appendLog(entry) {

  const terminal = $("terminal");

  if (shownLines === 0) {
    terminal.innerHTML = "";
  }

  const line = document.createElement("span");

  line.className =
    "log-line " + (entry.kind || "system");

  line.textContent =
    `[${entry.time}] ${entry.message}`;

  terminal.appendChild(line);

  shownLines++;

  $("logCount").textContent =
    `${shownLines} lines`;


  // Keep only the latest 500 lines in the DOM

  while (terminal.children.length > 500) {
    terminal.removeChild(terminal.firstChild);
  }


  // Automatically scroll to the latest log

  if (autoScroll) {
    terminal.scrollTop = terminal.scrollHeight;
  }

}


/* ==========================================
   CLEAR TERMINAL
========================================== */

function clearTerminal() {

  $("terminal").innerHTML =
    '<span class="empty">Terminal cleared. Waiting for new messages...</span>';

  shownLines = 0;

  $("logCount").textContent = "0 lines";

}


/* ==========================================
   TOGGLE AUTO SCROLL
========================================== */

function toggleAutoScroll() {

  autoScroll = !autoScroll;

  $("scrollButton").textContent =
    "Auto-scroll: " + (autoScroll ? "ON" : "OFF");

}


/* ==========================================
   BUTTON EVENT LISTENERS
========================================== */

document
  .querySelector('#hardware [data-action="refreshPorts"]')
  .addEventListener("click", refreshPorts);

document
  .querySelector('#hardware [data-action="uploadFirmware"]')
  .addEventListener("click", uploadFirmware);

document
  .querySelector('#hardware [data-action="connectArduino"]')
  .addEventListener("click", connectArduino);

document
  .querySelector('#hardware [data-action="disconnectArduino"]')
  .addEventListener("click", disconnectArduino);

document
  .querySelector('#hardware [data-action="clearTerminal"]')
  .addEventListener("click", clearTerminal);

document
  .querySelector('#hardware [data-action="toggleAutoScroll"]')
  .addEventListener("click", toggleAutoScroll);


/* ==========================================
   INITIALIZATION
========================================== */

// Fetch available COM ports

refreshPorts();


// Fetch current Arduino status

updateStatus();


// Fetch terminal logs

pollLogs();


// Update hardware status every 1.2 seconds

setInterval(updateStatus, 1200);


// Update terminal logs every 700 milliseconds

setInterval(pollLogs, 700);