import React, { useState, useEffect, useRef } from 'react';

export default function HardwareInterface() {
  const [connected, setConnected] = useState(false);
  const [port, setPort] = useState(null);
  const [baudRate, setBaudRate] = useState(9600);
  const [boardType, setBoardType] = useState('Arduino Uno (ATmega328P)');
  const [pins, setPins] = useState({
    D2: 0, // Input A
    D3: 0, // Input B
    D4: 0, // Clock
    D5: 0, // Enable / Reset
    D13: 0 // Built-in LED / Output
  });
  const [gateType, setGateType] = useState('AND');
  const [logs, setLogs] = useState([
    { time: new Date().toLocaleTimeString(), type: 'system', text: 'Hardware interface initialized. Ready to connect via Web Serial API.' }
  ]);
  const [customCommand, setCustomCommand] = useState('');
  const [txActive, setTxActive] = useState(false);
  const [rxActive, setRxActive] = useState(false);

  const logsEndRef = useRef(null);

  // Auto-scroll serial console
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const addLog = (type, text) => {
    setLogs(prev => [...prev.slice(-99), {
      time: new Date().toLocaleTimeString(),
      type,
      text
    }]);
  };

  // Evaluate output based on pins D2, D3 and gateType
  const calculateOutput = (pA, pB, gate) => {
    switch (gate) {
      case 'AND': return (pA && pB) ? 1 : 0;
      case 'OR': return (pA || pB) ? 1 : 0;
      case 'NOT': return (!pA) ? 1 : 0;
      case 'NAND': return !(pA && pB) ? 1 : 0;
      case 'NOR': return !(pA || pB) ? 1 : 0;
      case 'XOR': return (pA ^ pB) ? 1 : 0;
      case 'XNOR': return !(pA ^ pB) ? 1 : 0;
      default: return (pA && pB) ? 1 : 0;
    }
  };

  // Toggle Pin value
  const togglePin = (pinName) => {
    const newVal = pins[pinName] ? 0 : 1;
    const updatedPins = { ...pins, [pinName]: newVal };
    
    // Auto calculate output on D13
    const out = calculateOutput(updatedPins.D2, updatedPins.D3, gateType);
    updatedPins.D13 = out;

    setPins(updatedPins);

    // TX pulse
    setTxActive(true);
    setTimeout(() => setTxActive(false), 200);

    addLog('tx', `SET ${pinName}=${newVal} -> Board Output D13=${out}`);

    // If real serial port open, write to it
    if (port && port.writable) {
      sendSerialData(`${pinName}:${newVal}\n`);
    }
  };

  // Connect Web Serial API
  const handleConnect = async () => {
    if (connected) {
      // Disconnect
      if (port) {
        try {
          await port.close();
        } catch (err) {
          console.warn('Port close error:', err);
        }
      }
      setPort(null);
      setConnected(false);
      addLog('system', 'Disconnected from hardware device.');
      return;
    }

    if (!('serial' in navigator)) {
      addLog('error', 'Web Serial API is not supported in this browser. Running in simulated hardware mode.');
      setConnected(true);
      return;
    }

    try {
      const selectedPort = await navigator.serial.requestPort();
      await selectedPort.open({ baudRate: parseInt(baudRate, 10) });
      setPort(selectedPort);
      setConnected(true);
      addLog('system', `Connected to serial port at ${baudRate} baud.`);
      readSerialData(selectedPort);
    } catch (err) {
      addLog('error', `Connection failed or canceled: ${err.message}. Entering hardware simulation mode.`);
      setConnected(true);
    }
  };

  const sendSerialData = async (text) => {
    if (!port || !port.writable) return;
    try {
      const writer = port.writable.getWriter();
      const encoder = new TextEncoder();
      await writer.write(encoder.encode(text));
      writer.releaseLock();
    } catch (err) {
      addLog('error', `Serial TX Error: ${err.message}`);
    }
  };

  const readSerialData = async (activePort) => {
    while (activePort && activePort.readable) {
      const reader = activePort.readable.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            const str = decoder.decode(value).trim();
            setRxActive(true);
            setTimeout(() => setRxActive(false), 200);
            addLog('rx', str);
          }
        }
      } catch (err) {
        addLog('error', `Serial RX Error: ${err.message}`);
        break;
      } finally {
        reader.releaseLock();
      }
    }
  };

  const handleSendCustom = (e) => {
    e.preventDefault();
    if (!customCommand.trim()) return;
    addLog('tx', customCommand);
    setTxActive(true);
    setTimeout(() => setTxActive(false), 200);
    if (port) sendSerialData(customCommand + '\n');
    setCustomCommand('');
  };

  return (
    <div className="hardware-jsx-container container-fluid px-3 px-md-4 py-3">
      {/* Top Banner Header */}
      <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 pb-2 border-bottom border-secondary border-opacity-25">
        <div>
          <h2 className="fw-bold text-white mb-1 d-flex align-items-center gap-2">
            <i className="bi bi-cpu-fill text-cyan"></i>
            Physical & Emulated Hardware Interface
            <span className="badge bg-primary bg-opacity-25 text-cyan border border-info border-opacity-25 fs-6 font-mono ms-2">
              React JSX
            </span>
          </h2>
          <p className="text-secondary small mb-0">
            Control microcontroller GPIO pins, sync physical inputs via Web Serial API, and stream telemetry in real time.
          </p>
        </div>

        {/* Connection controls */}
        <div className="d-flex align-items-center gap-2 mt-2 mt-md-0">
          <select 
            className="form-select form-select-sm de-select font-mono"
            style={{ width: '130px' }}
            value={baudRate}
            onChange={(e) => setBaudRate(e.target.value)}
            disabled={connected}
          >
            <option value="9600">9600 baud</option>
            <option value="19200">19200 baud</option>
            <option value="38400">38400 baud</option>
            <option value="57600">57600 baud</option>
            <option value="115200">115200 baud</option>
          </select>

          <button 
            onClick={handleConnect}
            className={`btn btn-sm rounded-pill font-mono px-3 ${connected ? 'btn-danger' : 'btn-de-primary'}`}
          >
            <i className={`bi ${connected ? 'bi-power' : 'bi-usb-symbol'} me-1`}></i>
            {connected ? 'Disconnect' : 'Connect Hardware'}
          </button>
        </div>
      </div>

      <div className="row g-4">
        {/* Left Column: Board Visualizer & Pin Controls */}
        <div className="col-lg-7">
          <div className="de-glass-card p-4 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <h5 className="fw-bold text-white mb-0">
                  <i className="bi bi-hdd-network text-info me-2"></i>
                  Microcontroller Board View
                </h5>
                <span className="small text-muted font-mono">{boardType}</span>
              </div>
              <div className="d-flex align-items-center gap-2">
                <span className={`badge ${connected ? 'bg-success' : 'bg-secondary'} font-mono`}>
                  {connected ? 'CONNECTED (ONLINE)' : 'STANDBY'}
                </span>
                <span className={`badge font-mono ${txActive ? 'bg-warning text-dark' : 'bg-dark text-muted'}`}>TX</span>
                <span className={`badge font-mono ${rxActive ? 'bg-info text-dark' : 'bg-dark text-muted'}`}>RX</span>
              </div>
            </div>

            {/* Interactive Arduino Board Schematic Mockup */}
            <div className="board-mockup p-4 rounded mb-4" style={{ background: '#092532', border: '2px solid #00e5ff33', position: 'relative' }}>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <div className="fw-bold text-cyan font-mono fs-5">ARDUINO UNO R3</div>
                <div className="d-flex gap-2">
                  <span className="badge bg-info text-dark font-mono">USB Serial COM</span>
                  <span className="badge bg-secondary font-mono">5V logic</span>
                </div>
              </div>

              {/* Pin Headers Layout */}
              <div className="row g-2 text-center font-mono small mb-3">
                <div className="col-12 text-start text-secondary mb-1">DIGITAL PIN HEADERS (I/O)</div>
                {['D2', 'D3', 'D4', 'D5', 'D13'].map(pin => (
                  <div key={pin} className="col">
                    <button
                      onClick={() => togglePin(pin)}
                      className={`btn w-100 p-2 font-mono border ${pins[pin] ? 'btn-success text-white' : 'btn-dark text-secondary'}`}
                      style={{ transition: 'all 0.15s ease' }}
                    >
                      <div className="fw-bold">{pin}</div>
                      <div className="fs-6 mt-1">{pins[pin] ? 'HIGH (1)' : 'LOW (0)'}</div>
                      <div className="small opacity-75">{pin === 'D2' ? 'PIN A' : pin === 'D3' ? 'PIN B' : pin === 'D13' ? 'OUTPUT' : 'GPIO'}</div>
                    </button>
                  </div>
                ))}
              </div>

              {/* Board Chips & Power LED */}
              <div className="d-flex justify-content-between align-items-center p-3 rounded" style={{ background: '#051923', border: '1px solid #144256' }}>
                <div className="d-flex align-items-center gap-3">
                  <div className="d-flex align-items-center gap-2">
                    <div style={{ width: 12, height: 12, borderRadius: '50%', background: connected ? '#00e5ff' : '#475569', boxShadow: connected ? '0 0 10px #00e5ff' : 'none' }}></div>
                    <span className="text-secondary small font-mono">ON LED</span>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <div style={{ width: 12, height: 12, borderRadius: '50%', background: pins.D13 ? '#00c853' : '#475569', boxShadow: pins.D13 ? '0 0 10px #00c853' : 'none' }}></div>
                    <span className="text-secondary small font-mono">PIN 13 (OUTPUT LED)</span>
                  </div>
                </div>
                <div className="font-mono text-cyan small">ATmega328P [16 MHz]</div>
              </div>
            </div>

            {/* Quick Logic Gate Processing Selector */}
            <div className="row g-3 align-items-center">
              <div className="col-sm-6">
                <label className="form-label text-secondary small font-mono mb-1">Hardware Gate Filter</label>
                <select 
                  className="form-select de-select font-mono"
                  value={gateType}
                  onChange={(e) => {
                    const g = e.target.value;
                    setGateType(g);
                    const out = calculateOutput(pins.D2, pins.D3, g);
                    setPins(prev => ({ ...prev, D13: out }));
                    addLog('system', `Changed board gate logic to: ${g} -> Output D13=${out}`);
                  }}
                >
                  <option value="AND">AND Gate (D2 · D3)</option>
                  <option value="OR">OR Gate (D2 + D3)</option>
                  <option value="NOT">NOT Gate (Invert D2)</option>
                  <option value="NAND">NAND Gate</option>
                  <option value="NOR">NOR Gate</option>
                  <option value="XOR">XOR Gate</option>
                  <option value="XNOR">XNOR Gate</option>
                </select>
              </div>

              <div className="col-sm-6 text-end">
                <div className="p-2 px-3 rounded font-mono d-inline-block text-start border border-secondary" style={{ background: 'rgba(0,0,0,0.3)' }}>
                  <span className="text-secondary small d-block">Resulting Logic Level:</span>
                  <span className={`fs-5 fw-bold ${pins.D13 ? 'text-success' : 'text-danger'}`}>
                    D13 = {pins.D13} ({pins.D13 ? '5.0V HIGH' : '0.0V LOW'})
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Serial Communication Stream & Telemetry */}
        <div className="col-lg-5">
          <div className="de-glass-card p-4 h-100 d-flex flex-column">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="fw-bold text-white mb-0">
                <i className="bi bi-terminal-fill text-cyan me-2"></i>
                Serial Monitor & Stream
              </h5>
              <button 
                onClick={() => setLogs([])}
                className="btn btn-outline-secondary btn-sm rounded-pill font-mono px-2 py-0"
              >
                Clear
              </button>
            </div>

            {/* Terminal Window */}
            <div 
              className="terminal-body flex-grow-1 p-3 rounded font-mono small mb-3 overflow-auto"
              style={{
                background: '#040d1a',
                border: '1px solid rgba(0, 229, 255, 0.25)',
                minHeight: '320px',
                maxHeight: '440px',
                color: '#e2e8f0',
                lineHeight: '1.5'
              }}
            >
              {logs.map((log, i) => (
                <div key={i} className="mb-1">
                  <span className="text-muted me-2">[{log.time}]</span>
                  {log.type === 'tx' && <span className="text-warning fw-bold me-2">TX &gt;</span>}
                  {log.type === 'rx' && <span className="text-info fw-bold me-2">RX &lt;</span>}
                  {log.type === 'system' && <span className="text-success fw-bold me-2">SYS:</span>}
                  {log.type === 'error' && <span className="text-danger fw-bold me-2">ERR:</span>}
                  <span className={log.type === 'error' ? 'text-danger' : log.type === 'tx' ? 'text-warning' : ''}>
                    {log.text}
                  </span>
                </div>
              ))}
              <div ref={logsEndRef} />
            </div>

            {/* Command Send Bar */}
            <form onSubmit={handleSendCustom} className="d-flex gap-2">
              <input
                type="text"
                className="form-control form-control-sm font-mono de-input"
                placeholder="Send serial command (e.g. GET_PINS)..."
                value={customCommand}
                onChange={(e) => setCustomCommand(e.target.value)}
              />
              <button type="submit" className="btn btn-sm btn-outline-info font-mono px-3">
                Send
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
