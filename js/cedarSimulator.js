/**
 * DE VIRTUAL LAB — CEDAR LOGIC SIMULATOR ENGINE (cedarSimulator.js)
 * Powered by jQuery & jQuery UI for drag, drop, rearrange, resize, select,
 * SVG wire routing, real-time digital logic evaluation & cloud DB project sync.
 */

import { CedarGates } from './cedarGates.js';
import { StorageEngine } from './storage.js';
import { UIEngine } from './ui.js';

export const CedarSimulator = {
  // Simulator State Model
  state: {
    currentProjectId: null,
    projectTitle: 'Untitled Circuit',
    components: [], // [{ id, type, inputs, x, y, width, height, state: {} }]
    wires: [],      // [{ id, fromComp, fromPin, toComp, toPin, points: [] }]
    selectedComponentIds: new Set(),
    selectedWireIds: new Set(),
    selectedComponentId: null,
    selectedWireId: null,
    clipboard: null, // { components: [], wires: [] }
    isSimulating: true,
    clockFreq: 2, // Hz
    clockInterval: null,
    snapGrid: true,
    zoom: 1,
    connectingWire: null, // { fromComp, fromPin, startX, startY }
    history: [],
    redoStack: []
  },

  /**
   * Initialize Cedar Logic Simulator
   */
  init() {
    this.renderCategorySidebar();
    this.renderBasicGatesPalette(2);
    this.initResizableSidebar();
    this.applyCanvasZoom(1);
    this.bindCanvasEvents();
    this.bindToolbarEvents();
    this.loadUserProjectsList();
    this.startSimulationLoop();

    // Default sample circuit if canvas empty
    if (this.state.components.length === 0) {
      this.loadSampleCircuit();
    } else {
      setTimeout(() => this.pushHistoryState(), 200);
    }
  },

  applyCanvasZoom(zoom) {
    const $wrap = $('.circuit-canvas-wrap');
    const oldZoom = this.state.zoom;
    const centerBaseX = ($wrap.scrollLeft() + $wrap.width() / 2) / oldZoom;
    const centerBaseY = ($wrap.scrollTop() + $wrap.height() / 2) / oldZoom;

    this.state.zoom = Math.min(2, Math.max(0.5, zoom));
    const $canvas = $('#circuit-canvas-workspace');
    const $viewport = $('#circuit-canvas-viewport');
    const baseWidth = 3200;
    const baseHeight = 2400;

    $canvas.css('transform', `scale(${this.state.zoom})`);
    $viewport.css({
      width: `${baseWidth * this.state.zoom}px`,
      height: `${baseHeight * this.state.zoom}px`
    });
    $('#btn-zoom-reset').text(`${Math.round(this.state.zoom * 100)}%`);

    if ($wrap.length) {
      $wrap.scrollLeft(centerBaseX * this.state.zoom - $wrap.width() / 2);
      $wrap.scrollTop(centerBaseY * this.state.zoom - $wrap.height() / 2);
    }
  },

  getCanvasPoint(pageX, pageY) {
    const offset = $('#circuit-canvas-workspace').offset();
    return {
      x: (pageX - offset.left) / this.state.zoom,
      y: (pageY - offset.top) / this.state.zoom
    };
  },

  getElementCanvasPosition($el) {
    const canvasOffset = $('#circuit-canvas-workspace').offset();
    const elOffset = $el.offset();
    return {
      left: (elOffset.left - canvasOffset.left) / this.state.zoom,
      top: (elOffset.top - canvasOffset.top) / this.state.zoom
    };
  },

  /**
   * Position (canvas coordinates) of a placed component while it is being dragged.
   * = start position + (pointer movement + canvas auto-scroll) / zoom,
   *   snapped to the 10px grid and kept inside the 3200 x 2400 canvas.
   */
  getDraggedCompPosition(comp, $el, e) {
    const zoom = this.state.zoom;
    const start = this._dragPointerStart;
    const $wrap = $('.circuit-canvas-wrap');

    let left = this._dragOrigin.x + ((e.pageX - start.x) + ($wrap.scrollLeft() - start.scrollLeft)) / zoom;
    let top = this._dragOrigin.y + ((e.pageY - start.y) + ($wrap.scrollTop() - start.scrollTop)) / zoom;

    if (this.state.snapGrid) {
      left = Math.round(left / 10) * 10;
      top = Math.round(top / 10) * 10;
    }

    // offsetWidth/offsetHeight = size before the zoom transform (canvas units)
    const width = $el[0].offsetWidth || comp.width || 90;
    const height = $el[0].offsetHeight || comp.height || 60;
    left = Math.max(0, Math.min(left, 3200 - width));
    top = Math.max(0, Math.min(top, 2400 - height));

    return { left, top };
  },

  /**
   * Enable resizable sidebar width so user can expand it as wide as desired
   */
  initResizableSidebar() {
    const $sidebar = $('#cedar-sidebar');
    if ($sidebar.length === 0) return;

    $sidebar.resizable({
      handles: 'e',
      minWidth: 260,
      maxWidth: 650,
      resize: (e, ui) => {
        ui.element.css({
          'max-width': 'none',
          'flex': `0 0 ${ui.size.width}px`
        });
      }
    });
  },

  /**
   * Render top 10 Cedar Logic categories
   */
  renderCategorySidebar() {
    const container = document.getElementById('cedar-categories-list');
    if (!container) return;

    container.innerHTML = CedarGates.categories.map(cat => `
      <div class="cedar-cat-item ${cat.num === 1 ? 'active' : ''}" data-cat="${cat.num}">
        <span class="cedar-cat-num">${cat.num}</span>
        <span class="cedar-cat-name">${cat.name}</span>
        <i class="bi bi-chevron-right ms-auto cedar-cat-arrow"></i>
      </div>
    `).join('');

    // Category click listener
    $('#cedar-categories-list .cedar-cat-item').on('click', (e) => {
      const el = $(e.currentTarget);
      $('#cedar-categories-list .cedar-cat-item').removeClass('active');
      el.addClass('active');

      const catNum = parseInt(el.data('cat'), 10);
      this.switchCategory(catNum);
    });
  },

  /**
   * Switch displayed category palette
   */
  switchCategory(catNum) {
    const palette = document.getElementById('cedar-palette-items');
    if (!palette) return;

    // Update the active category name badge in the sidebar
    const catNameEl = document.getElementById('csb-active-cat-name');
    const catObj = CedarGates.categories.find(c => c.num === catNum);
    if (catNameEl && catObj) catNameEl.textContent = catObj.name;

    if (catNum === 1) {
      // Basic Gates (2 to 8 inputs)
      this.renderBasicGatesPalette(2);
    } else if (catNum === 2) {
      // Invert & Connect
      palette.innerHTML = `
        <div class="palette-grid">
          ${this.createPaletteItemHTML('NOT', 1, 'Inverter (NOT)')}
          ${this.createPaletteItemHTML('BUFFER', 1, 'Buffer')}
        </div>
      `;
      this.initDraggablePalette();
    } else if (catNum === 3) {
      // Input & Output
      palette.innerHTML = `
        <div class="palette-grid">
          ${this.createPaletteItemHTML('SWITCH', 1, 'Toggle Switch')}
          ${this.createPaletteItemHTML('CLOCK', 1, 'Clock Pulse')}
          ${this.createPaletteItemHTML('LED', 1, 'LED Output')}
          ${this.createPaletteItemHTML('DISPLAY_7SEG', 1, '7-Segment Display')}
        </div>
      `;
      this.initDraggablePalette();
    } else {
      const catName = catObj ? catObj.name : `Category ${catNum}`;
      palette.innerHTML = `
        <div class="projects-empty-state" style="padding: 2rem 1rem;">
          <i class="bi bi-cpu" style="font-size: 2rem; color: #0ea5e9;"></i>
          <p style="color: #64748b; font-size: 0.8rem; margin: 0;">
            <strong>${catName}</strong><br>
            Modules coming soon.
          </p>
        </div>
      `;
    }
  },

  /**
   * Render Basic Gates with inputs selection (2 to 8 inputs grid)
   */
  renderBasicGatesPalette(activeInputCount = 2) {
    const palette = document.getElementById('cedar-palette-items');
    if (!palette) return;

    const gateTypes = ['AND', 'OR', 'XOR', 'XNOR', 'NAND', 'NOR', 'BUBBLE_AND', 'BUBBLE_OR'];

    // Cedar Logic Gate Palette: displays all gates for the selected input count (e.g. all 2-input gates)
    let html = `
      <!-- Inputs Filter Bar -->
      <div class="cedar-inputs-bar">
        <span class="cedar-inputs-label">Inputs:</span>
        <div class="cedar-inputs-btn-group" role="group">
          ${[2, 3, 4, 5, 6, 7, 8].map(n => `
            <button type="button" class="cedar-input-pill-btn btn-inputs-filter ${n === activeInputCount ? 'active' : ''}" data-inputs="${n}">${n}</button>
          `).join('')}
        </div>
      </div>

      <!-- Gates Grid for Selected Input Count -->
      <div class="cedar-gate-grid">
    `;

    gateTypes.forEach(type => {
      const svg = CedarGates.generateSVG(type, activeInputCount);
      html += `
        <div class="cedar-palette-gate-card" data-type="${type}" data-inputs="${activeInputCount}" title="${activeInputCount}-Input ${type} Gate">
          <div class="cedar-gate-card-type">${type}</div>
          ${svg}
          <span class="gate-card-tag">${activeInputCount}-in</span>
        </div>
      `;
    });

    html += `</div>`;
    palette.innerHTML = html;

    // Filter clicks
    $('.btn-inputs-filter').on('click', (e) => {
      const n = parseInt($(e.currentTarget).data('inputs'), 10);
      this.renderBasicGatesPalette(n);
    });

    this.initDraggablePalette();
  },

  createPaletteItemHTML(type, inputs, label) {
    const svg = CedarGates.generateSVG(type, inputs);
    return `
      <div class="cedar-palette-gate-card w-100 mb-2 p-2 text-center" data-type="${type}" data-inputs="${inputs}" title="${label}">
        ${svg}
        <div class="small font-mono mt-1 text-white">${label}</div>
      </div>
    `;
  },

  /**
   * Palette → Canvas drag & drop (Pointer Events instead of jQuery UI helper:'clone').
   *
   * Why: the old jQuery UI clone helper was appended inside the sidebar, which has
   * overflow:hidden, so the dragged item disappeared as soon as it left the sidebar.
   * The drop also placed the gate's top-left corner at the cursor tip, not where the item was.
   *
   * How it works now (same logic as a simple "drag into box" demo):
   * 1. pointerdown on a palette card -> remember WHERE on the gate it was grabbed (as a ratio).
   * 2. pointermove (after a 4px threshold) -> a "ghost" that is the REAL gate (same SVG, same size
   *    as on the canvas at the current zoom) is attached to <body> with position:fixed and follows
   *    the cursor, keeping the grab point under the cursor. It can never be clipped.
   * 3. pointerup over the canvas -> the gate is added exactly where the ghost was
   *    (converted to canvas coordinates: (screen - canvasRect) / zoom).
   *    Released outside the canvas or Esc pressed -> nothing is added.
   *
   * The listener is delegated on document and bound once, so it works for every palette re-render.
   */
  initDraggablePalette() {
    if (this._paletteDragBound) return;
    this._paletteDragBound = true;

    const DRAG_THRESHOLD = 4;  // px the pointer must move before a drag starts (so a click is not a drag)
    let pending = null;        // pointer is down on a card, drag not started yet
    let drag = null;           // drag in progress: { ghost, type, inputs, offsetX, offsetY }

    const getWrap = () => document.querySelector('.circuit-canvas-wrap');

    // Is the cursor over the VISIBLE canvas area?
    const isOverCanvas = (x, y) => {
      const wrap = getWrap();
      if (!wrap) return false;
      const r = wrap.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };

    const setCanvasHighlight = (on) => {
      const wrap = getWrap();
      if (!wrap) return;
      wrap.style.outline = on ? '2px dashed #0ea5e9' : '';
      wrap.style.outlineOffset = on ? '-2px' : '';
    };

    // Create the ghost: the real gate, drawn exactly as it will look on the canvas
    const startDrag = () => {
      const zoom = this.state.zoom;
      const layout = CedarGates.getLayout(pending.inputs);

      const ghost = document.createElement('div');
      ghost.className = 'circuit-placed-comp cedar-drag-ghost';
      ghost.innerHTML = `<div class="comp-svg-wrap">${CedarGates.generateSVG(pending.type, pending.inputs, { value: 0 })}</div>`;
      Object.assign(ghost.style, {
        position: 'fixed',
        left: '0px',
        top: '0px',
        width: `${layout.width}px`,
        height: `${layout.height}px`,
        transform: `scale(${zoom})`,   // same scale as the canvas
        transformOrigin: '0 0',
        zIndex: '10000',
        pointerEvents: 'none',         // never blocks the elements under the cursor
        borderColor: '#0ea5e9',
        borderStyle: 'dashed',
        background: 'rgba(11, 17, 32, 0.85)',
        boxShadow: '0 8px 20px rgba(0, 0, 0, 0.35)',
        opacity: '0.6',
        transition: 'none'
      });
      document.body.appendChild(ghost);

      drag = {
        ghost,
        type: pending.type,
        inputs: pending.inputs,
        // grab point inside the ghost (visual pixels)
        offsetX: pending.grabRatioX * layout.width * zoom,
        offsetY: pending.grabRatioY * layout.height * zoom
      };
      document.body.style.cursor = 'grabbing';
    };

    const endDrag = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      document.removeEventListener('keydown', onKey, true);
      setCanvasHighlight(false);
      document.body.style.cursor = '';
      if (drag) drag.ghost.remove();
      pending = null;
      drag = null;
    };

    const onMove = (e) => {
      if (!pending) return;
      if (!drag) {
        const moved = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (moved < DRAG_THRESHOLD) return;
        startDrag();
      }

      // Ghost follows the cursor, keeping the same grab point under it
      drag.ghost.style.left = `${e.clientX - drag.offsetX}px`;
      drag.ghost.style.top = `${e.clientY - drag.offsetY}px`;

      const over = isOverCanvas(e.clientX, e.clientY);
      drag.ghost.style.opacity = over ? '0.95' : '0.6';
      setCanvasHighlight(over);
    };

    const onUp = (e) => {
      if (drag && e.type === 'pointerup' && isOverCanvas(e.clientX, e.clientY)) {
        // Top-left of the ghost on screen -> canvas coordinates
        const wsRect = document.getElementById('circuit-canvas-workspace').getBoundingClientRect();
        const zoom = this.state.zoom;
        const x = (e.clientX - drag.offsetX - wsRect.left) / zoom;
        const y = (e.clientY - drag.offsetY - wsRect.top) / zoom;
        this.addComponent(drag.type, drag.inputs, x, y);
      }
      endDrag();
    };

    // Esc cancels the drag (captured so the canvas Esc shortcut does not also fire)
    const onKey = (e) => {
      if (e.key === 'Escape' && drag) {
        e.stopPropagation();
        endDrag();
      }
    };

    document.addEventListener('pointerdown', (e) => {
      const card = e.target.closest('.cedar-palette-gate-card');
      if (!card || e.button !== 0) return;
      e.preventDefault(); // no text selection / native image drag

      // Grab point as a ratio of the gate drawing inside the card (0..1)
      const target = card.querySelector('svg') || card;
      const r = target.getBoundingClientRect();
      const clamp01 = (v) => Math.min(1, Math.max(0, v));

      pending = {
        type: card.dataset.type || 'AND',
        inputs: parseInt(card.dataset.inputs, 10) || 2,
        startX: e.clientX,
        startY: e.clientY,
        grabRatioX: r.width ? clamp01((e.clientX - r.left) / r.width) : 0.5,
        grabRatioY: r.height ? clamp01((e.clientY - r.top) / r.height) : 0.5
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onUp);
      document.addEventListener('keydown', onKey, true);
    });
  },

  /**
   * Bind Canvas Workspace Droppable, Selection, and Wire Events
   */
  bindCanvasEvents() {
    const $canvas = $('#circuit-canvas-workspace');

    // (Palette drops are handled in initDraggablePalette() with Pointer Events,
    //  so the old jQuery UI droppable is no longer needed here.)

    // Selection box marquee state
    let isMarquee = false;
    let marqueeStart = null;
    let $marquee = null;

    // Deselect or start marquee when mousedown on canvas background
    $canvas.on('mousedown', (e) => {
      if (e.target.id === 'circuit-canvas-workspace' || e.target.id === 'wires-svg-layer') {
        if (this.state.connectingWire) {
          this.cancelConnectingWire();
        }
        if (!e.shiftKey) {
          this.clearSelection();
        }
        marqueeStart = this.getCanvasPoint(e.pageX, e.pageY);
        isMarquee = true;
      }
    });

    // Wire drawing, wire tap hover & marquee mousemove
    $(document).on('mousemove', (e) => {
      // Wire drawing
      if (this.state.connectingWire) {
        const point = this.getCanvasPoint(e.pageX, e.pageY);
        const cw = this.state.connectingWire;

        if (cw.mode === 'from-target') {
          const hoverTap = this.findWireTapNearPoint(point.x, point.y, 14);
          if (hoverTap && hoverTap.wire.fromComp !== cw.toComp) {
            this.showWireHoverDot(hoverTap.x, hoverTap.y, Boolean(hoverTap.wire.value));
            this.renderTemporaryWire(cw.startX, cw.startY, hoverTap.x, hoverTap.y, {
              reverseFromTarget: true,
              tapOrientation: hoverTap.orientation
            });
          } else {
            this.hideWireHoverDot();
            this.renderTemporaryWire(cw.startX, cw.startY, point.x, point.y, {
              reverseFromTarget: true
            });
          }
        } else {
          this.hideWireHoverDot();
          this.renderTemporaryWire(cw.startX, cw.startY, point.x, point.y, {
            tapType: cw.tapType,
            tapOrientation: cw.tapOrientation
          });
        }
      } else {
        // Show junction preview dot when hovering over any existing wire
        const wireTarget = e.target && e.target.closest ? e.target.closest('.cedar-wire-hit, .cedar-wire-path') : null;
        if (wireTarget && wireTarget.id !== 'temp-wire-path') {
          const wireId = wireTarget.dataset.wireId || wireTarget.id;
          const point = this.getCanvasPoint(e.pageX, e.pageY);
          const hoverTap = this.findWireTapNearPoint(point.x, point.y, 16, wireId);
          if (hoverTap) {
            this.showWireHoverDot(hoverTap.x, hoverTap.y, Boolean(hoverTap.wire.value));
          } else {
            this.hideWireHoverDot();
          }
        } else {
          this.hideWireHoverDot();
        }
      }

      // Marquee selection
      if (isMarquee && marqueeStart) {
        const point = this.getCanvasPoint(e.pageX, e.pageY);
        const curX = point.x;
        const curY = point.y;

        const left = Math.min(marqueeStart.x, curX);
        const top = Math.min(marqueeStart.y, curY);
        const width = Math.abs(curX - marqueeStart.x);
        const height = Math.abs(curY - marqueeStart.y);

        if (width > 4 || height > 4) {
          if (!$marquee || $marquee.length === 0) {
            $marquee = $('<div id="circuit-marquee-box"></div>').css({
              position: 'absolute',
              border: '1.5px dashed #00e5ff',
              background: 'rgba(0, 229, 255, 0.08)',
              pointerEvents: 'none',
              zIndex: 99
            });
            $canvas.append($marquee);
          }

          $marquee.css({
            left: `${left}px`,
            top: `${top}px`,
            width: `${width}px`,
            height: `${height}px`
          });

          const right = left + width;
          const bottom = top + height;

          this.state.components.forEach(c => {
            const compEl = document.getElementById(c.id);
            if (!compEl) return;
            const cWidth = c.width || compEl.offsetWidth || 80;
            const cHeight = c.height || compEl.offsetHeight || 60;
            const cRight = c.x + cWidth;
            const cBottom = c.y + cHeight;

            const intersects = !(c.x > right || cRight < left || c.y > bottom || cBottom < top);
            if (intersects) {
              this.state.selectedComponentIds.add(c.id);
              $(compEl).addClass('selected');
            } else if (!e.shiftKey) {
              this.state.selectedComponentIds.delete(c.id);
              $(compEl).removeClass('selected');
            }
          });

          this.state.selectedComponentId = Array.from(this.state.selectedComponentIds).pop() || null;
        }
      }
    });

    $(document).on('mouseup', (e) => {
      if (isMarquee) {
        isMarquee = false;
        marqueeStart = null;
        if ($marquee) {
          $marquee.remove();
          $marquee = null;
        }
      }

      if (this.state.connectingWire && this.state.connectingWire.justStartedOnMouseDown) {
        const origin = this.state.connectingWire.dragOriginPage || { x: e.pageX, y: e.pageY };
        const dist = Math.hypot(e.pageX - origin.x, e.pageY - origin.y);
        if (dist <= 8) {
          // Simple click: stay in click-to-complete wiring mode
          this.state.connectingWire.justStartedOnMouseDown = false;
        } else {
          // Drag-to-connect: complete if released over a valid target pin or wire
          const pinEl = e.target && e.target.closest ? e.target.closest('.pin-terminal') : null;
          if (pinEl) {
            const compEl = pinEl.closest('.circuit-placed-comp');
            const targetCompId = compEl ? compEl.id : null;
            const targetPinId = $(pinEl).data('pin');
            if (targetCompId && targetPinId) {
              this.handlePinInteraction(targetCompId, targetPinId, $(pinEl), e);
            } else {
              this.cancelConnectingWire();
            }
          } else if (this.state.connectingWire.mode === 'from-target') {
            const point = this.getCanvasPoint(e.pageX, e.pageY);
            const tap = this.findWireTapNearPoint(point.x, point.y, 16);
            if (tap && tap.wire.fromComp !== this.state.connectingWire.toComp) {
              this.completeConnectionToWireTap(tap);
            } else {
              this.cancelConnectingWire();
            }
          } else {
            this.cancelConnectingWire();
          }
        }
      }
    });

    // Keyboard Shortcuts: Ctrl+X, Y, Z, C, V, A, S and Shift Selection, Delete, Escape
    $(document).on('keydown', (e) => {
      const activeEl = document.activeElement;
      const targetTag = (activeEl?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA'].includes(targetTag) || activeEl?.isContentEditable) {
        return;
      }

      const isCtrl = e.ctrlKey || e.metaKey;
      const key = (e.key || '').toLowerCase();

      if (isCtrl) {
        // Ctrl + S: Save
        if (key === 's') {
          e.preventDefault();
          this.quickSaveProject();
          return;
        }

        // Ctrl + Z: Undo (or Redo if Shift also held)
        if (key === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            this.redo();
          } else {
            this.undo();
          }
          return;
        }

        // Ctrl + Y: Redo
        if (key === 'y') {
          e.preventDefault();
          this.redo();
          return;
        }

        // Ctrl + C: Copy
        if (key === 'c') {
          e.preventDefault();
          this.copy();
          return;
        }

        // Ctrl + X: Cut
        if (key === 'x') {
          e.preventDefault();
          this.cut();
          return;
        }

        // Ctrl + V: Paste
        if (key === 'v') {
          e.preventDefault();
          this.paste();
          return;
        }

        // Ctrl + A: Select All
        if (key === 'a') {
          e.preventDefault();
          this.selectAll();
          return;
        }
      }

      // Delete selected components or wires
      if (e.key === 'Delete' || e.key === 'Backspace') {
        this.deleteSelected();
        return;
      }

      if (e.key === 'Escape') {
        this.cancelConnectingWire();
        this.clearSelection();
        return;
      }
    });
  },

  /**
   * Add new component to workspace
   */
  addComponent(type, inputCount = 2, x = 100, y = 100) {
    const id = `comp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const layout = CedarGates.getLayout(inputCount);

    const comp = {
      id,
      type,
      inputs: inputCount,
      x: Math.max(10, Math.round(x / 10) * 10),
      y: Math.max(10, Math.round(y / 10) * 10),
      width: layout.width,
      height: layout.height,
      state: { value: type === 'SWITCH' ? 0 : 0 }
    };

    this.state.components.push(comp);
    this.renderComponentDOM(comp);
    this.selectComponent(comp.id);
    this.evaluateCircuit();
    this.pushHistoryState();
  },

  /**
   * Render Component Element in DOM with jQuery UI draggable & resizable
   */
  renderComponentDOM(comp) {
    const $canvas = $('#circuit-canvas-workspace');
    const svgMarkup = CedarGates.generateSVG(comp.type, comp.inputs, comp.state);

    const $el = $(`
      <div id="${comp.id}" class="circuit-placed-comp" style="left: ${comp.x}px; top: ${comp.y}px;">
        <div class="comp-svg-wrap">
          ${svgMarkup}
        </div>
      </div>
    `);

    $canvas.append($el);

    // jQuery UI Draggable on placed component (supports multi-selection dragging).
    // NOTE: jQuery UI's own "containment" and "grid" options give wrong positions when the
    // canvas is CSS-scaled (zoom != 100%): the gate runs ahead of / behind the cursor.
    // So the position is calculated here: pointer movement / zoom (+ canvas auto-scroll),
    // then snapped to the 10px grid and kept inside the canvas, and written to ui.position.
    $el.draggable({
      cancel: '.pin-terminal, .ui-resizable-handle',
      start: (e, ui) => {
        if (!e.shiftKey && !this.state.selectedComponentIds.has(comp.id)) {
          this.selectComponent(comp.id, false);
        } else if (!this.state.selectedComponentIds.has(comp.id)) {
          this.selectComponent(comp.id, true);
        }

        this._dragInitialPositions = {};
        this.state.selectedComponentIds.forEach(id => {
          const c = this.state.components.find(item => item.id === id);
          if (c) {
            this._dragInitialPositions[id] = { x: c.x, y: c.y };
          }
        });
        const origin = this.getElementCanvasPosition($el);
        this._dragOrigin = { x: origin.left, y: origin.top };

        const $wrap = $('.circuit-canvas-wrap');
        this._dragPointerStart = {
          x: e.pageX,
          y: e.pageY,
          scrollLeft: $wrap.scrollLeft(),
          scrollTop: $wrap.scrollTop()
        };
      },
      drag: (e, ui) => {
        const position = this.getDraggedCompPosition(comp, $el, e);
        ui.position.left = position.left;   // jQuery UI applies this value
        ui.position.top = position.top;
        $el.css({ left: position.left + 'px', top: position.top + 'px' }); // apply now so wires do not lag

        const dx = position.left - this._dragOrigin.x;
        const dy = position.top - this._dragOrigin.y;
        comp.x = position.left;
        comp.y = position.top;

        // Move all other selected components in parallel
        this.state.selectedComponentIds.forEach(id => {
          if (id !== comp.id && this._dragInitialPositions && this._dragInitialPositions[id]) {
            const initPos = this._dragInitialPositions[id];
            const otherComp = this.state.components.find(item => item.id === id);
            if (otherComp) {
              const newX = Math.max(10, initPos.x + dx);
              const newY = Math.max(10, initPos.y + dy);
              otherComp.x = newX;
              otherComp.y = newY;
              $(`#${id}`).css({ left: newX + 'px', top: newY + 'px' });
            }
          }
        });

        this.renderWires();
      },
      stop: (e, ui) => {
        const position = this.getElementCanvasPosition($el);
        comp.x = position.left;
        comp.y = position.top;

        if (this._dragInitialPositions) {
          const dx = position.left - this._dragOrigin.x;
          const dy = position.top - this._dragOrigin.y;
          this.state.selectedComponentIds.forEach(id => {
            if (id !== comp.id && this._dragInitialPositions[id]) {
              const initPos = this._dragInitialPositions[id];
              const otherComp = this.state.components.find(item => item.id === id);
              if (otherComp) {
                otherComp.x = Math.max(10, initPos.x + dx);
                otherComp.y = Math.max(10, initPos.y + dy);
                $(`#${id}`).css({ left: otherComp.x + 'px', top: otherComp.y + 'px' });
              }
            }
          });
        }

        this.renderWires();
        this.pushHistoryState();
      }
    });

    // jQuery UI Resizable on placed component to make it bigger/smaller
    $el.resizable({
      aspectRatio: true,
      handles: 'se, ne, sw, nw',
      minWidth: 70,
      minHeight: 45,
      maxWidth: 400,
      maxHeight: 300,
      start: () => {
        this.selectComponent(comp.id);
      },
      resize: (e, ui) => {
        comp.width = ui.size.width / this.state.zoom;
        comp.height = ui.size.height / this.state.zoom;
        this.updateWiresForComponent(comp.id);
      },
      stop: (e, ui) => {
        comp.width = ui.size.width / this.state.zoom;
        comp.height = ui.size.height / this.state.zoom;
        this.updateWiresForComponent(comp.id);
        this.pushHistoryState();
      }
    });

    // Restore saved custom dimensions if present
    if (comp.width && comp.height) {
      $el.css({
        width: comp.width + 'px',
        height: comp.height + 'px'
      });
    }

    // Component Click Selection / Toggle (Shift-click toggles multi-selection)
    $el.on('click', (e) => {
      e.stopPropagation();
      if (this.state.connectingWire) {
        this.cancelConnectingWire();
      }
      this.selectComponent(comp.id, e.shiftKey);

      // If switch clicked and NOT shift-click, toggle its state
      if (comp.type === 'SWITCH' && !e.shiftKey) {
        comp.state.value = comp.state.value ? 0 : 1;
        this.refreshComponentVisual(comp);
        this.evaluateCircuit();
        this.pushHistoryState();
      }
    });

    // Wire connection terminal events
    this.bindComponentPinEvents($el, comp);
  },

  bindComponentPinEvents($el, comp) {
    $el.find('.pin-terminal')
      .off('mousedown click')
      .on('mousedown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        const pinId = $(e.currentTarget).data('pin');
        this.handlePinInteraction(comp.id, pinId, $(e.currentTarget), e);
      })
      .on('click', (e) => {
        e.stopPropagation();
      });
  },

  getPinCenterFromElement($pin) {
    const wsEl = document.getElementById('circuit-canvas-workspace');
    if (!wsEl || !$pin || $pin.length === 0) return null;
    const wsRect = wsEl.getBoundingClientRect();
    const pinRect = $pin[0].getBoundingClientRect();
    const cx = (pinRect.left + pinRect.right) / 2;
    const cy = (pinRect.top + pinRect.bottom) / 2;
    return {
      x: (cx - wsRect.left) / this.state.zoom,
      y: (cy - wsRect.top) / this.state.zoom
    };
  },

  /**
   * Handle connecting wires from output pins, existing wires, or already-connected input pins
   */
  handlePinInteraction(compId, pinId, $pinEl, e = null) {
    const isOut = pinId.startsWith('out');
    const isIn = pinId.startsWith('in');
    const pinCoords = this.getPinCenterFromElement($pinEl) || this.getPinAbsoluteCoords(compId, pinId);
    if (!pinCoords) return;

    const pinX = pinCoords.x;
    const pinY = pinCoords.y;
    const existingIncomingWire = isIn
      ? this.state.wires.find(w => w.toComp === compId && w.toPin === pinId)
      : null;

    if (!this.state.connectingWire) {
      if (isOut) {
        // Start from output pin
        this.state.connectingWire = {
          mode: 'from-source',
          tapType: null,
          fromComp: compId,
          fromPin: pinId,
          startX: pinX,
          startY: pinY,
          dragOriginPage: e ? { x: e.pageX, y: e.pageY } : null,
          justStartedOnMouseDown: Boolean(e && e.type === 'mousedown')
        };
        UIEngine.showToast('Click an input pin to complete connection', 'info');
      } else if (isIn && existingIncomingWire) {
        // Branch directly from an already-connected input pin (connection sorting/shorting)
        this.state.connectingWire = {
          mode: 'from-source',
          tapType: 'input',
          tapComp: compId,
          tapPin: pinId,
          fromComp: existingIncomingWire.fromComp,
          fromPin: existingIncomingWire.fromPin,
          startX: pinX,
          startY: pinY,
          dragOriginPage: e ? { x: e.pageX, y: e.pageY } : null,
          justStartedOnMouseDown: Boolean(e && e.type === 'mousedown')
        };
        UIEngine.showToast('Branching from input pin — click another input pin to connect', 'info');
      } else if (isIn) {
        // Reverse start: click unconnected input pin, then click output pin, wire, or connected input pin
        this.state.connectingWire = {
          mode: 'from-target',
          toComp: compId,
          toPin: pinId,
          startX: pinX,
          startY: pinY,
          dragOriginPage: e ? { x: e.pageX, y: e.pageY } : null,
          justStartedOnMouseDown: Boolean(e && e.type === 'mousedown')
        };
        UIEngine.showToast('Click an output pin, existing wire, or connected input pin', 'info');
      }
      return;
    }

    const cw = this.state.connectingWire;

    if (cw.mode === 'from-source') {
      if (isIn) {
        if (compId === cw.fromComp) {
          UIEngine.showToast('Cannot connect a component output to its own input', 'warning');
          this.cancelConnectingWire();
          return;
        }
        if (cw.tapType === 'input' && compId === cw.tapComp && pinId === cw.tapPin) {
          this.cancelConnectingWire();
          return;
        }
        if (existingIncomingWire) {
          UIEngine.showToast('Input pin already has an active connection', 'warning');
          this.cancelConnectingWire();
          return;
        }

        const wireSpec = {
          fromComp: cw.fromComp,
          fromPin: cw.fromPin,
          toComp: compId,
          toPin: pinId
        };
        if (cw.tapType === 'wire') {
          wireSpec.tapType = 'wire';
          wireSpec.tapWireId = cw.tapWireId;
          wireSpec.tapSegIndex = cw.tapSegIndex;
          wireSpec.tapRatio = cw.tapRatio;
        } else if (cw.tapType === 'input') {
          wireSpec.tapType = 'input';
          wireSpec.tapComp = cw.tapComp;
          wireSpec.tapPin = cw.tapPin;
        }
        this.createWireConnection(wireSpec);
      } else {
        this.cancelConnectingWire();
      }
    } else if (cw.mode === 'from-target') {
      if (isOut) {
        if (compId === cw.toComp) {
          UIEngine.showToast('Cannot connect a component output to its own input', 'warning');
          this.cancelConnectingWire();
          return;
        }
        this.createWireConnection({
          fromComp: compId,
          fromPin: pinId,
          toComp: cw.toComp,
          toPin: cw.toPin
        });
      } else if (isIn && existingIncomingWire) {
        if (existingIncomingWire.fromComp === cw.toComp) {
          UIEngine.showToast('Cannot connect a component output to its own input', 'warning');
          this.cancelConnectingWire();
          return;
        }
        if (compId === cw.toComp && pinId === cw.toPin) {
          this.cancelConnectingWire();
          return;
        }
        this.createWireConnection({
          fromComp: existingIncomingWire.fromComp,
          fromPin: existingIncomingWire.fromPin,
          tapType: 'input',
          tapComp: compId,
          tapPin: pinId,
          toComp: cw.toComp,
          toPin: cw.toPin
        });
      } else {
        if (isIn && !existingIncomingWire && !(compId === cw.toComp && pinId === cw.toPin)) {
          UIEngine.showToast('Target input pin has no signal yet — click an output pin or connected wire', 'warning');
        }
        this.cancelConnectingWire();
      }
    }
  },

  handleWireMouseDown(wireId, e) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    const point = this.getCanvasPoint(e.pageX, e.pageY);
    const tap = this.findWireTapNearPoint(point.x, point.y, 24, wireId);

    if (this.state.connectingWire) {
      const cw = this.state.connectingWire;
      if (cw.mode === 'from-target' && tap) {
        this.completeConnectionToWireTap(tap);
      } else {
        this.cancelConnectingWire();
      }
      return;
    }

    // Select wire (Shift+Click toggles multi-select without starting branch wire)
    this.selectWire(wireId, e.shiftKey);

    if (!e.shiftKey && tap) {
      this.state.connectingWire = {
        mode: 'from-source',
        tapType: 'wire',
        tapWireId: tap.wire.id,
        tapSegIndex: tap.segIndex,
        tapRatio: tap.ratio,
        tapOrientation: tap.orientation,
        fromComp: tap.wire.fromComp,
        fromPin: tap.wire.fromPin,
        startX: tap.x,
        startY: tap.y,
        dragOriginPage: { x: e.pageX, y: e.pageY },
        justStartedOnMouseDown: true
      };
      UIEngine.showToast('Click an input pin to connect from wire (or press Delete)', 'info');
    }
  },

  completeConnectionToWireTap(tap) {
    const cw = this.state.connectingWire;
    if (!cw || cw.mode !== 'from-target' || !tap) {
      this.cancelConnectingWire();
      return;
    }
    if (tap.wire.fromComp === cw.toComp) {
      UIEngine.showToast('Cannot connect a component output back to its own input', 'warning');
      this.cancelConnectingWire();
      return;
    }
    this.createWireConnection({
      fromComp: tap.wire.fromComp,
      fromPin: tap.wire.fromPin,
      tapType: 'wire',
      tapWireId: tap.wire.id,
      tapSegIndex: tap.segIndex,
      tapRatio: tap.ratio,
      toComp: cw.toComp,
      toPin: cw.toPin
    });
  },

  createWireConnection(wireSpec) {
    const exists = this.state.wires.some(w => w.toComp === wireSpec.toComp && w.toPin === wireSpec.toPin);
    if (exists) {
      UIEngine.showToast('Input pin already has an active connection', 'warning');
      this.cancelConnectingWire();
      return;
    }

    const wireId = `wire-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const wire = {
      id: wireId,
      fromComp: wireSpec.fromComp,
      fromPin: wireSpec.fromPin,
      toComp: wireSpec.toComp,
      toPin: wireSpec.toPin,
      value: 0
    };
    if (wireSpec.tapType === 'wire' && wireSpec.tapWireId) {
      wire.tapType = 'wire';
      wire.tapWireId = wireSpec.tapWireId;
      wire.tapSegIndex = wireSpec.tapSegIndex ?? 0;
      wire.tapRatio = wireSpec.tapRatio ?? 0.5;
    } else if (wireSpec.tapType === 'input' && wireSpec.tapComp && wireSpec.tapPin) {
      wire.tapType = 'input';
      wire.tapComp = wireSpec.tapComp;
      wire.tapPin = wireSpec.tapPin;
    }

    this.state.wires.push(wire);
    this.cancelConnectingWire();
    this.renderWires();
    this.evaluateCircuit();
    this.pushHistoryState();
    UIEngine.showToast('Wire connected', 'success');
  },

  cancelConnectingWire() {
    this.state.connectingWire = null;
    $('#temp-wire-path').remove();
    this.hideWireHoverDot();
  },

  showWireHoverDot(x, y, isHigh = false) {
    const $svg = $('#wires-svg-layer');
    if ($svg.length === 0) return;
    let dot = document.getElementById('wire-hover-dot');
    if (!dot) {
      dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('id', 'wire-hover-dot');
      dot.setAttribute('r', '5');
      dot.setAttribute('stroke', '#ffffff');
      dot.setAttribute('stroke-width', '1.5');
      $svg.append(dot);
    }
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('fill', isHigh ? '#00ff66' : '#38bdf8');
    dot.style.display = '';
    // Keep hover dot above wires
    $svg[0].appendChild(dot);
  },

  hideWireHoverDot() {
    const dot = document.getElementById('wire-hover-dot');
    if (dot) dot.style.display = 'none';
  },

  findWireTapNearPoint(px, py, maxDist = 14, preferredWireId = null) {
    if (!this._renderedWirePoints || this._renderedWirePoints.size === 0) return null;

    let best = null;
    let bestDist = maxDist;

    const inspectWire = (wire) => {
      const pts = this._renderedWirePoints.get(wire.id);
      if (!pts || pts.length < 2) return;

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        if (lenSq < 1) continue;

        let t = ((px - a.x) * dx + (py - a.y) * dy) / lenSq;
        t = Math.max(0, Math.min(1, t));

        // Keep tap slightly away from exact corner vertices when segment is long enough
        const len = Math.sqrt(lenSq);
        if (len > 16) {
          const margin = 6 / len;
          t = Math.max(margin, Math.min(1 - margin, t));
        }

        let projX = a.x + dx * t;
        let projY = a.y + dy * t;
        const isHorizontal = Math.abs(dy) <= Math.abs(dx);

        if (this.state.snapGrid && len > 20) {
          if (isHorizontal) {
            const minX = Math.min(a.x, b.x) + 6;
            const maxX = Math.max(a.x, b.x) - 6;
            projX = Math.max(minX, Math.min(maxX, Math.round(projX / 10) * 10));
            t = (projX - a.x) / dx;
          } else {
            const minY = Math.min(a.y, b.y) + 6;
            const maxY = Math.max(a.y, b.y) - 6;
            projY = Math.max(minY, Math.min(maxY, Math.round(projY / 10) * 10));
            t = (projY - a.y) / dy;
          }
        }

        const dist = Math.hypot(px - projX, py - projY);
        if (dist < bestDist) {
          bestDist = dist;
          best = {
            wire,
            segIndex: i,
            ratio: Math.max(0, Math.min(1, t)),
            x: projX,
            y: projY,
            orientation: isHorizontal ? 'horizontal' : 'vertical'
          };
        }
      }
    };

    if (preferredWireId) {
      const prefWire = this.state.wires.find(w => w.id === preferredWireId);
      if (prefWire) inspectWire(prefWire);
      if (best) return best;
    }

    for (const wire of this.state.wires) {
      inspectWire(wire);
    }

    return best;
  },

  renderTemporaryWire(x1, y1, x2, y2, options = {}) {
    let $svg = $('#wires-svg-layer');
    if ($svg.length === 0) return;

    let $temp = $('#temp-wire-path');
    if ($temp.length === 0) {
      $svg.append('<path id="temp-wire-path" class="cedar-wire-path temp" stroke="#00e5ff" stroke-width="2.5" stroke-dasharray="5,4" stroke-linejoin="round" fill="none" />');
      $temp = $('#temp-wire-path');
    }

    let pts;
    if (options.reverseFromTarget) {
      // Starting from target input pin (x1,y1) toward source (x2,y2)
      if (options.tapOrientation === 'horizontal') {
        pts = this.buildWireTapPoints(x2, y2, x1, y1, 'horizontal').reverse();
      } else if (options.tapOrientation === 'vertical') {
        pts = this.buildWireTapPoints(x2, y2, x1, y1, 'vertical').reverse();
      } else {
        pts = this.buildStandardOrthogonalPoints(x2, y2, x1, y1).reverse();
      }
    } else if (options.tapType === 'wire') {
      pts = this.buildWireTapPoints(x1, y1, x2, y2, options.tapOrientation || 'horizontal');
    } else if (options.tapType === 'input') {
      pts = this.buildInputTapPoints(x1, y1, x2, y2, null);
    } else {
      pts = this.buildStandardOrthogonalPoints(x1, y1, x2, y2);
    }

    $temp.attr('d', this.pointsToSvgPath(pts));
    $svg[0].appendChild($temp[0]);
  },

  sortWiresTopologically(wires) {
    const wireMap = new Map(wires.map(w => [w.id, w]));
    const visited = new Set();
    const visiting = new Set();
    const sorted = [];

    const visit = (wire) => {
      if (!wire || visited.has(wire.id)) return;
      if (visiting.has(wire.id)) {
        // Cycle guard
        visited.add(wire.id);
        sorted.push(wire);
        return;
      }
      visiting.add(wire.id);
      if (wire.tapType === 'wire' && wire.tapWireId && wireMap.has(wire.tapWireId)) {
        visit(wireMap.get(wire.tapWireId));
      }
      visiting.delete(wire.id);
      visited.add(wire.id);
      sorted.push(wire);
    };

    // Process direct & input-tap wires first, then wire-tapped wires
    wires.forEach(w => { if (w.tapType !== 'wire') visit(w); });
    wires.forEach(w => visit(w));
    return sorted;
  },

  pointsToSvgPath(points) {
    if (!points || points.length === 0) return '';
    const cleaned = [];
    for (const p of points) {
      const rx = Math.round(p.x * 100) / 100;
      const ry = Math.round(p.y * 100) / 100;
      if (cleaned.length === 0 || Math.hypot(rx - cleaned[cleaned.length - 1].x, ry - cleaned[cleaned.length - 1].y) > 0.25) {
        cleaned.push({ x: rx, y: ry });
      }
    }
    if (cleaned.length === 1) {
      return `M ${cleaned[0].x},${cleaned[0].y}`;
    }
    return cleaned.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' ');
  },

  snapCoord(val) {
    return this.state.snapGrid ? Math.round(val / 10) * 10 : Math.round(val);
  },

  /**
   * Standard 90-degree Manhattan path from an output pin (x1,y1) to an input pin (x2,y2)
   */
  buildStandardOrthogonalPoints(x1, y1, x2, y2, opts = {}) {
    const fromComp = opts.fromComp;
    const toComp = opts.toComp;

    if (x2 >= x1 + 2 || (x2 > x1 && Math.abs(y1 - y2) < 1.5)) {
      const gap = x2 - x1;
      const localStub = Math.min(16, Math.max(1, gap * 0.25));
      let turnX = opts.preferredTurnX !== undefined ? opts.preferredTurnX : this.snapCoord((x1 + x2) / 2);
      const minX = x1 + localStub;
      const maxX = Math.max(minX, x2 - localStub);
      if (turnX < minX || turnX > maxX) {
        turnX = Math.round(((x1 + x2) / 2) * 100) / 100;
      }

      return [
        { x: x1, y: y1 },
        { x: turnX, y: y1 },
        { x: turnX, y: y2 },
        { x: x2, y: y2 }
      ];
    }

    // Backward or vertically stacked connection: 5-segment orthogonal C/S-loop avoiding gate bodies
    const backStub = 12;
    const exitX = x1 + backStub + (opts.exitOffset || 0);
    const entryX = x2 - backStub - (opts.entryOffset || 0);

    const topA = fromComp ? fromComp.y : y1 - 24;
    const botA = fromComp ? fromComp.y + (fromComp.height || 48) : y1 + 24;
    const topB = toComp ? toComp.y : y2 - 24;
    const botB = toComp ? toComp.y + (toComp.height || 48) : y2 + 24;

    let midY;
    if (opts.preferredMidY !== undefined) {
      midY = opts.preferredMidY;
    } else if (botB <= topA + 6) {
      midY = this.snapCoord((botB + topA) / 2);
    } else if (botA <= topB + 6) {
      midY = this.snapCoord((botA + topB) / 2);
    } else if (Math.abs(y2 - y1) >= 48) {
      midY = this.snapCoord((y1 + y2) / 2);
    } else {
      const aboveY = this.snapCoord(Math.min(topA, topB) - 18);
      const belowY = this.snapCoord(Math.max(botA, botB) + 18);
      midY = aboveY >= 12 ? aboveY : belowY;
    }

    return [
      { x: x1, y: y1 },
      { x: exitX, y: y1 },
      { x: exitX, y: midY },
      { x: entryX, y: midY },
      { x: entryX, y: y2 },
      { x: x2, y: y2 }
    ];
  },

  /**
   * 90-degree path branching off a tap point (tx, ty) on an existing wire segment
   */
  buildWireTapPoints(tx, ty, x2, y2, parentOrientation = 'horizontal', toComp = null) {
    const stub = 12;

    if (parentOrientation === 'horizontal') {
      // Leave horizontal wire vertically (90-degree T-junction)
      if (x2 >= tx + 2) {
        if (Math.abs(ty - y2) < 1.5) {
          return [{ x: tx, y: ty }, { x: x2, y: y2 }];
        }
        return [
          { x: tx, y: ty },
          { x: tx, y: y2 },
          { x: x2, y: y2 }
        ];
      }

      // Target input pin is to the left of tap X
      const entryX = x2 - stub;
      const topB = toComp ? toComp.y : y2 - 24;
      const botB = toComp ? toComp.y + (toComp.height || 48) : y2 + 24;
      let midY;
      if (botB <= ty - 4 || topB >= ty + 4 || Math.abs(y2 - ty) >= 40) {
        midY = this.snapCoord((ty + y2) / 2);
      } else {
        const aboveY = this.snapCoord(Math.min(topB, ty) - 18);
        const belowY = this.snapCoord(Math.max(botB, ty) + 18);
        midY = aboveY >= 12 ? aboveY : belowY;
      }

      return [
        { x: tx, y: ty },
        { x: tx, y: midY },
        { x: entryX, y: midY },
        { x: entryX, y: y2 },
        { x: x2, y: y2 }
      ];
    }

    // Leave vertical wire horizontally (90-degree T-junction)
    if (x2 >= tx + 2) {
      if (Math.abs(ty - y2) < 1.5) {
        return [{ x: tx, y: ty }, { x: x2, y: y2 }];
      }
      if (x2 - tx >= 24) {
        const turnX = Math.max(tx + 8, Math.min(x2 - 8, this.snapCoord((tx + x2) / 2)));
        return [
          { x: tx, y: ty },
          { x: turnX, y: ty },
          { x: turnX, y: y2 },
          { x: x2, y: y2 }
        ];
      }
      const turnX = Math.round(((tx + x2) / 2) * 100) / 100;
      return [
        { x: tx, y: ty },
        { x: turnX, y: ty },
        { x: turnX, y: y2 },
        { x: x2, y: y2 }
      ];
    }

    // Target is to the left of vertical wire
    const exitX = tx - stub;
    const entryX = x2 - stub;
    const topB = toComp ? toComp.y : y2 - 24;
    const botB = toComp ? toComp.y + (toComp.height || 48) : y2 + 24;
    let midY;
    if (botB <= ty - 4 || topB >= ty + 4 || Math.abs(y2 - ty) >= 40) {
      midY = this.snapCoord((ty + y2) / 2);
    } else {
      const aboveY = this.snapCoord(Math.min(topB, ty) - 18);
      const belowY = this.snapCoord(Math.max(botB, ty) + 18);
      midY = aboveY >= 12 ? aboveY : belowY;
    }

    return [
      { x: tx, y: ty },
      { x: exitX, y: ty },
      { x: exitX, y: midY },
      { x: entryX, y: midY },
      { x: entryX, y: y2 },
      { x: x2, y: y2 }
    ];
  },

  /**
   * 90-degree path branching off an already-connected input pin (x1, y1) of tapComp
   */
  buildInputTapPoints(x1, y1, x2, y2, tapComp = null, tapPin = null) {
    const stub = 14;
    const compTop = tapComp ? tapComp.y : y1 - 24;
    const compBot = tapComp ? tapComp.y + (tapComp.height || 48) : y1 + 24;
    const compRight = tapComp ? tapComp.x + (tapComp.width || 90) : x1 + 90;

    // Check if going straight vertically along x1 would cross sibling input pins on tapComp
    let crossesSiblingPin = false;
    if (tapComp && tapPin && (tapComp.inputs || 1) > 1) {
      const pinIdx = parseInt(String(tapPin).replace('in-', ''), 10);
      if (!Number.isNaN(pinIdx)) {
        if (y2 < y1 && pinIdx > 0) crossesSiblingPin = true;
        if (y2 > y1 && pinIdx < (tapComp.inputs - 1)) crossesSiblingPin = true;
      }
    }

    const exitX = crossesSiblingPin ? x1 - 12 : x1;

    if (x2 >= x1 - 4) {
      const yClearsTapComp = y2 < compTop - 8 || y2 > compBot + 8;
      if (yClearsTapComp) {
        if (exitX === x1 && x2 >= x1 + 8) {
          return [
            { x: x1, y: y1 },
            { x: x1, y: y2 },
            { x: x2, y: y2 }
          ];
        }
        const safeExitX = exitX === x1 ? x1 - 12 : exitX;
        return [
          { x: x1, y: y1 },
          { x: safeExitX, y: y1 },
          { x: safeExitX, y: y2 },
          { x: x2, y: y2 }
        ];
      }

      // Target Y is inside tapComp's height band -> route cleanly above or below tapComp
      const centerY = (compTop + compBot) / 2;
      const clearY = y1 <= centerY ? this.snapCoord(compTop - 16) : this.snapCoord(compBot + 16);
      const safeClearY = clearY >= 10 ? clearY : this.snapCoord(compBot + 16);
      const entryX = x2 >= compRight + 20 ? this.snapCoord((compRight + x2) / 2) : x2 - stub;
      const safeExitX = exitX === x1 ? x1 - 12 : exitX;

      return [
        { x: x1, y: y1 },
        { x: safeExitX, y: y1 },
        { x: safeExitX, y: safeClearY },
        { x: entryX, y: safeClearY },
        { x: entryX, y: y2 },
        { x: x2, y: y2 }
      ];
    }

    // Target is to the left of tapComp
    const leftStep = x1 - 12;
    const entryX = x2 - stub;
    const midY = Math.abs(y2 - y1) >= 40
      ? this.snapCoord((y1 + y2) / 2)
      : (compTop - 18 >= 12 ? this.snapCoord(compTop - 18) : this.snapCoord(compBot + 18));

    return [
      { x: x1, y: y1 },
      { x: leftStep, y: y1 },
      { x: leftStep, y: midY },
      { x: entryX, y: midY },
      { x: entryX, y: y2 },
      { x: x2, y: y2 }
    ];
  },

  /**
   * Compute sorted 90-degree wire polylines and junction dots for all wires
   */
  computeAllWireLayouts() {
    const wireOrder = this.sortWiresTopologically(this.state.wires);
    const wirePointsMap = new Map();
    const junctions = [];

    // Resolve coordinates for every wire first
    const wireCoords = new Map();
    for (const wire of wireOrder) {
      const fromPos = this.getPinAbsoluteCoords(wire.fromComp, wire.fromPin);
      const toPos = this.getPinAbsoluteCoords(wire.toComp, wire.toPin);
      if (fromPos && toPos) {
        wireCoords.set(wire.id, { fromPos, toPos });
      }
    }

    // Group direct output-pin wires by source pin to sort parallel fan-out tracks cleanly
    const directFanoutGroups = new Map();
    for (const wire of wireOrder) {
      if (wire.tapType) continue;
      const coords = wireCoords.get(wire.id);
      if (!coords) continue;
      const key = `${wire.fromComp}::${wire.fromPin}`;
      if (!directFanoutGroups.has(key)) directFanoutGroups.set(key, []);
      directFanoutGroups.get(key).push({ wire, ...coords });
    }

    const assignedTurnX = new Map();
    const assignedLoopOffset = new Map();
    const usedVerticals = []; // { x, yMin, yMax, netKey }

    const isVerticalFree = (x, yMin, yMax, netKey) => {
      for (const seg of usedVerticals) {
        if (seg.netKey === netKey) continue;
        if (Math.abs(seg.x - x) < 6 && !(yMax < seg.yMin + 2 || yMin > seg.yMax - 2)) {
          return false;
        }
      }
      return true;
    };

    const pickClearVerticalX = (desiredX, minX, maxX, y1, y2, netKey) => {
      const yMin = Math.min(y1, y2);
      const yMax = Math.max(y1, y2);
      if (Math.abs(yMax - yMin) < 2) return desiredX;

      const clampedDesired = Math.max(minX, Math.min(maxX, desiredX));
      const offsets = [0, 8, -8, 16, -16, 24, -24, 34, -34, 46, -46, 60, -60];
      for (const off of offsets) {
        const cand = clampedDesired + off;
        if (cand >= minX && cand <= maxX && isVerticalFree(cand, yMin, yMax, netKey)) {
          usedVerticals.push({ x: cand, yMin, yMax, netKey });
          return cand;
        }
      }
      usedVerticals.push({ x: clampedDesired, yMin, yMax, netKey });
      return clampedDesired;
    };

    // Sort fan-out lanes per output pin so branches never cross or overlap
    for (const [netKey, group] of directFanoutGroups.entries()) {
      const forward = group.filter(item => item.toPos.x >= item.fromPos.x + 2);
      const backward = group.filter(item => item.toPos.x < item.fromPos.x + 2);

      const up = forward
        .filter(item => item.toPos.y < item.fromPos.y - 1.5)
        .sort((a, b) => a.toPos.y - b.toPos.y); // highest target turns earliest
      const down = forward
        .filter(item => item.toPos.y > item.fromPos.y + 1.5)
        .sort((a, b) => b.toPos.y - a.toPos.y); // lowest target turns earliest
      const flat = forward.filter(item => Math.abs(item.toPos.y - item.fromPos.y) <= 1.5);

      const assignLane = (list) => {
        const n = list.length;
        list.forEach((item, idx) => {
          const { fromPos, toPos } = item;
          const gap = toPos.x - fromPos.x;
          const localStub = Math.min(16, Math.max(1, gap * 0.25));
          const minX = fromPos.x + localStub;
          const maxX = Math.max(minX, toPos.x - localStub);
          const baseMid = gap >= 20 ? this.snapCoord((fromPos.x + toPos.x) / 2) : Math.round((fromPos.x + toPos.x) / 2);
          const spacing = Math.min(12, Math.max(4, (maxX - minX) / Math.max(1, n)));
          const offset = n > 1 ? (idx - (n - 1) / 2) * spacing : 0;
          const turnX = pickClearVerticalX(Math.round(baseMid + offset), minX, maxX, fromPos.y, toPos.y, netKey);
          assignedTurnX.set(item.wire.id, turnX);
        });
      };

      assignLane(up);
      assignLane(down);
      flat.forEach(item => {
        const { fromPos, toPos } = item;
        const gap = toPos.x - fromPos.x;
        const localStub = Math.min(16, Math.max(1, gap * 0.25));
        const minX = fromPos.x + localStub;
        const maxX = Math.max(minX, toPos.x - localStub);
        const baseMid = gap >= 20 ? this.snapCoord((fromPos.x + toPos.x) / 2) : Math.round((fromPos.x + toPos.x) / 2);
        assignedTurnX.set(item.wire.id, Math.max(minX, Math.min(maxX, baseMid)));
      });

      backward.forEach((item, idx) => {
        assignedLoopOffset.set(item.wire.id, idx * 10);
      });
    }

    // Build polylines in topological order
    for (const wire of wireOrder) {
      const coords = wireCoords.get(wire.id);
      if (!coords) continue;
      const { fromPos, toPos } = coords;
      const toComp = this.state.components.find(c => c.id === wire.toComp);
      const fromComp = this.state.components.find(c => c.id === wire.fromComp);

      let pts = null;

      if (wire.tapType === 'wire' && wire.tapWireId && wirePointsMap.has(wire.tapWireId)) {
        const parentPts = wirePointsMap.get(wire.tapWireId);
        if (parentPts && parentPts.length >= 2) {
          const segIdx = Math.max(0, Math.min(wire.tapSegIndex ?? 0, parentPts.length - 2));
          const pA = parentPts[segIdx];
          const pB = parentPts[segIdx + 1];
          const t = Math.max(0, Math.min(1, wire.tapRatio ?? 0.5));
          const tx = pA.x + (pB.x - pA.x) * t;
          const ty = pA.y + (pB.y - pA.y) * t;
          const parentOrientation = Math.abs(pB.y - pA.y) <= Math.abs(pB.x - pA.x) ? 'horizontal' : 'vertical';

          pts = this.buildWireTapPoints(tx, ty, toPos.x, toPos.y, parentOrientation, toComp);
          junctions.push({ x: tx, y: ty, value: wire.value, wireId: wire.id });
        }
      } else if (wire.tapType === 'input' && wire.tapComp && wire.tapPin) {
        const tapPos = this.getPinAbsoluteCoords(wire.tapComp, wire.tapPin);
        const tapComp = this.state.components.find(c => c.id === wire.tapComp);
        if (tapPos) {
          pts = this.buildInputTapPoints(tapPos.x, tapPos.y, toPos.x, toPos.y, tapComp, wire.tapPin);
          junctions.push({ x: tapPos.x, y: tapPos.y, value: wire.value, wireId: wire.id });
        }
      }

      if (!pts) {
        const loopOff = assignedLoopOffset.get(wire.id) || 0;
        pts = this.buildStandardOrthogonalPoints(fromPos.x, fromPos.y, toPos.x, toPos.y, {
          fromComp,
          toComp,
          preferredTurnX: assignedTurnX.get(wire.id),
          exitOffset: loopOff,
          entryOffset: loopOff
        });
      }

      wirePointsMap.set(wire.id, pts);
    }

    // Detect trunk-split junction dots where multiple direct wires from the same output diverge
    for (const [, group] of directFanoutGroups.entries()) {
      if (group.length < 2) continue;
      const forwardPtsList = group
        .map(item => ({ wire: item.wire, pts: wirePointsMap.get(item.wire.id), fromPos: item.fromPos }))
        .filter(item => item.pts && item.pts.length >= 4 && item.pts[1].x > item.fromPos.x + 2);

      if (forwardPtsList.length < 2) continue;
      const maxTrunkX = Math.max(...forwardPtsList.map(item => item.pts[1].x));
      for (const item of forwardPtsList) {
        const turnX = item.pts[1].x;
        const trunkY = item.pts[0].y;
        const hasVerticalTurn = Math.abs(item.pts[2].y - item.pts[1].y) > 1.5;
        if (hasVerticalTurn && turnX < maxTrunkX - 1) {
          junctions.push({ x: turnX, y: trunkY, value: item.wire.value, wireId: item.wire.id });
        }
      }
    }

    // Deduplicate junction dots at identical positions
    const uniqueJunctions = [];
    for (const j of junctions) {
      const dup = uniqueJunctions.find(u => Math.hypot(u.x - j.x, u.y - j.y) < 2);
      if (!dup) {
        uniqueJunctions.push(j);
      } else if (j.value) {
        dup.value = j.value;
      }
    }

    return { wireOrder, wirePointsMap, junctions: uniqueJunctions };
  },

  /**
   * Render all SVG wires and junction dots on the canvas
   */
  renderWires() {
    const $svg = $('#wires-svg-layer');
    $svg.find('.cedar-wire-path:not(#temp-wire-path), .cedar-wire-hit, .cedar-wire-junction').remove();

    const { wireOrder, wirePointsMap, junctions } = this.computeAllWireLayouts();
    this._renderedWirePoints = wirePointsMap;
    this._renderedJunctions = junctions;

    wireOrder.forEach(wire => {
      const pts = wirePointsMap.get(wire.id);
      if (!pts || pts.length < 2) return;

      const d = this.pointsToSvgPath(pts);
      const isHigh = Boolean(wire.value);
      const isSelected = this.state.selectedWireIds.has(wire.id) || this.state.selectedWireId === wire.id;

      // Invisible wide hit area for effortless wire clicking/tapping
      const hitEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      hitEl.setAttribute('d', d);
      hitEl.setAttribute('data-wire-id', wire.id);
      hitEl.setAttribute('class', 'cedar-wire-hit');
      hitEl.setAttribute('stroke', 'transparent');
      hitEl.setAttribute('stroke-width', '14');
      hitEl.setAttribute('stroke-linejoin', 'round');
      hitEl.setAttribute('fill', 'none');

      const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      pathEl.setAttribute('id', wire.id);
      pathEl.setAttribute('d', d);
      pathEl.setAttribute('class', `cedar-wire-path ${isHigh ? 'wire-high' : 'wire-low'} ${isSelected ? 'selected' : ''}`);
      pathEl.setAttribute('stroke', isHigh ? '#00c853' : '#64748b');
      pathEl.setAttribute('stroke-width', isSelected ? '4' : '2.5');
      pathEl.setAttribute('stroke-linejoin', 'round');
      pathEl.setAttribute('stroke-linecap', 'round');
      pathEl.setAttribute('fill', 'none');

      const onMouseEnter = () => pathEl.classList.add('wire-hover');
      const onMouseLeave = () => pathEl.classList.remove('wire-hover');
      const onMouseDown = (e) => this.handleWireMouseDown(wire.id, e);
      const onClick = (e) => e.stopPropagation();

      hitEl.addEventListener('mouseenter', onMouseEnter);
      hitEl.addEventListener('mouseleave', onMouseLeave);
      hitEl.addEventListener('mousedown', onMouseDown);
      hitEl.addEventListener('click', onClick);

      pathEl.addEventListener('mousedown', onMouseDown);
      pathEl.addEventListener('click', onClick);

      $svg.append(hitEl);
      $svg.append(pathEl);
    });

    // Render junction dots at wire branches and input-pin taps
    junctions.forEach(j => {
      const isHigh = Boolean(j.value);
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', String(Math.round(j.x * 100) / 100));
      dot.setAttribute('cy', String(Math.round(j.y * 100) / 100));
      dot.setAttribute('r', '4');
      dot.setAttribute('class', `cedar-wire-junction ${isHigh ? 'wire-high' : 'wire-low'}`);
      dot.setAttribute('fill', isHigh ? '#00c853' : '#94a3b8');
      $svg.append(dot);
    });

    // Keep temp wire and hover dot on top
    const tempPath = document.getElementById('temp-wire-path');
    if (tempPath && $svg[0]) $svg[0].appendChild(tempPath);
    const hoverDot = document.getElementById('wire-hover-dot');
    if (hoverDot && $svg[0]) $svg[0].appendChild(hoverDot);
  },

  updateWiresForComponent(compId) {
    this.renderWires();
  },

  getPinAbsoluteCoords(compId, pinId) {
    const comp = this.state.components.find(c => c.id === compId);
    if (!comp) return null;

    const $el = $(`#${compId}`);
    const $pin = $el.find(`[data-pin="${pinId}"]`);
    if ($pin.length === 0) return null;

    return this.getPinCenterFromElement($pin);
  },

  calculateWirePath(x1, y1, x2, y2) {
    return this.pointsToSvgPath(this.buildStandardOrthogonalPoints(x1, y1, x2, y2));
  },

  selectComponent(compId, isShift = false) {
    if (!compId) {
      if (!isShift) {
        this.clearSelection();
      }
      return;
    }

    if (isShift) {
      if (this.state.selectedComponentIds.has(compId)) {
        this.state.selectedComponentIds.delete(compId);
        $(`#${compId}`).removeClass('selected');
        if (this.state.selectedComponentId === compId) {
          this.state.selectedComponentId = Array.from(this.state.selectedComponentIds).pop() || null;
        }
      } else {
        this.state.selectedComponentIds.add(compId);
        $(`#${compId}`).addClass('selected');
        this.state.selectedComponentId = compId;
      }
    } else {
      this.clearSelection();
      this.state.selectedComponentIds.add(compId);
      this.state.selectedComponentId = compId;
      $(`#${compId}`).addClass('selected');
    }
  },

  selectWire(wireId, isShift = false) {
    if (!wireId) {
      if (!isShift) {
        this.clearSelection();
      }
      return;
    }

    if (isShift) {
      if (this.state.selectedWireIds.has(wireId)) {
        this.state.selectedWireIds.delete(wireId);
        $(`#${wireId}`).removeClass('selected');
        const wire = this.state.wires.find(w => w.id === wireId);
        if (wire) {
          const pathEl = document.getElementById(wireId);
          if (pathEl) {
            pathEl.setAttribute('stroke-width', '2.5');
            pathEl.setAttribute('stroke', wire.value ? '#00c853' : '#64748b');
          }
        }
        if (this.state.selectedWireId === wireId) {
          this.state.selectedWireId = Array.from(this.state.selectedWireIds).pop() || null;
        }
      } else {
        this.state.selectedWireIds.add(wireId);
        $(`#${wireId}`).addClass('selected');
        const pathEl = document.getElementById(wireId);
        if (pathEl) {
          pathEl.setAttribute('stroke-width', '4');
        }
        this.state.selectedWireId = wireId;
      }
    } else {
      this.clearSelection();
      this.state.selectedWireIds.add(wireId);
      this.state.selectedWireId = wireId;
      $(`#${wireId}`).addClass('selected');
      const pathEl = document.getElementById(wireId);
      if (pathEl) {
        pathEl.setAttribute('stroke-width', '4');
      }
    }
  },

  clearSelection() {
    this.state.selectedComponentIds.clear();
    this.state.selectedWireIds.clear();
    this.state.selectedComponentId = null;
    this.state.selectedWireId = null;
    $('.circuit-placed-comp').removeClass('selected');
    $('.cedar-wire-path').removeClass('selected').attr('stroke-width', '2.5');
  },

  selectAll() {
    this.clearSelection();
    this.state.components.forEach(c => {
      this.state.selectedComponentIds.add(c.id);
      $(`#${c.id}`).addClass('selected');
    });
    this.state.wires.forEach(w => {
      this.state.selectedWireIds.add(w.id);
      $(`#${w.id}`).addClass('selected');
      const pathEl = document.getElementById(w.id);
      if (pathEl) {
        pathEl.setAttribute('stroke-width', '4');
      }
    });
    this.state.selectedComponentId = this.state.components[this.state.components.length - 1]?.id || null;
    UIEngine.showToast(`Selected all items (${this.state.components.length} components, ${this.state.wires.length} wires)`, 'info');
  },

  deleteSelected() {
    this.cancelConnectingWire();

    const compIds = Array.from(this.state.selectedComponentIds);
    if (this.state.selectedComponentId && !compIds.includes(this.state.selectedComponentId)) {
      compIds.push(this.state.selectedComponentId);
    }
    const wireIds = Array.from(this.state.selectedWireIds);
    if (this.state.selectedWireId && !wireIds.includes(this.state.selectedWireId)) {
      wireIds.push(this.state.selectedWireId);
    }

    if (compIds.length === 0 && wireIds.length === 0) return;

    const compIdSet = new Set(compIds);
    const wireMap = new Map(this.state.wires.map(w => [w.id, w]));
    const removedWireIdSet = new Set(
      this.state.wires
        .filter(w => wireIds.includes(w.id) || compIdSet.has(w.fromComp) || compIdSet.has(w.toComp))
        .map(w => w.id)
    );

    // Promote surviving branch wires whose parent wire or tapped input pin was removed
    const survivingWires = this.state.wires.filter(w => !removedWireIdSet.has(w.id));
    survivingWires.forEach(w => {
      if (w.tapType === 'wire' && w.tapWireId && removedWireIdSet.has(w.tapWireId)) {
        let cur = wireMap.get(w.tapWireId);
        const seen = new Set([w.id]);
        while (cur && removedWireIdSet.has(cur.id) && !seen.has(cur.id)) {
          seen.add(cur.id);
          if (cur.tapType === 'wire' && cur.tapWireId) {
            cur = wireMap.get(cur.tapWireId);
          } else if (cur.tapType === 'input' && cur.tapComp && !compIdSet.has(cur.tapComp)) {
            const feeder = this.state.wires.find(fw => fw.toComp === cur.tapComp && fw.toPin === cur.tapPin);
            if (feeder && !removedWireIdSet.has(feeder.id)) {
              w.tapType = 'input';
              w.tapComp = cur.tapComp;
              w.tapPin = cur.tapPin;
              delete w.tapWireId;
              delete w.tapSegIndex;
              delete w.tapRatio;
              return;
            }
            cur = feeder;
          } else {
            cur = null;
          }
        }
        if (cur && !removedWireIdSet.has(cur.id)) {
          w.tapWireId = cur.id;
        } else {
          delete w.tapType;
          delete w.tapWireId;
          delete w.tapSegIndex;
          delete w.tapRatio;
        }
      } else if (w.tapType === 'input') {
        const feederRemoved = compIdSet.has(w.tapComp) ||
          !survivingWires.some(sw => sw.toComp === w.tapComp && sw.toPin === w.tapPin);
        if (feederRemoved) {
          delete w.tapType;
          delete w.tapComp;
          delete w.tapPin;
        }
      }
    });

    // Filter out components and removed wires
    this.state.components = this.state.components.filter(c => !compIdSet.has(c.id));
    this.state.wires = survivingWires;

    // Remove DOM elements
    compIds.forEach(id => $(`#${id}`).remove());

    this.clearSelection();
    this.renderWires();
    this.evaluateCircuit();
    this.pushHistoryState();

    const count = compIds.length + wireIds.length;
    UIEngine.showToast(`Deleted ${count} item(s)`, 'info');
  },

  deleteComponent(compId) {
    this.state.selectedComponentIds.add(compId);
    this.deleteSelected();
  },

  deleteWire(wireId) {
    this.state.selectedWireIds.add(wireId);
    this.deleteSelected();
  },

  copy() {
    const compIds = Array.from(this.state.selectedComponentIds);
    if (this.state.selectedComponentId && !compIds.includes(this.state.selectedComponentId)) {
      compIds.push(this.state.selectedComponentId);
    }
    const wireIds = Array.from(this.state.selectedWireIds);
    if (this.state.selectedWireId && !wireIds.includes(this.state.selectedWireId)) {
      wireIds.push(this.state.selectedWireId);
    }

    if (compIds.length === 0 && wireIds.length === 0) {
      UIEngine.showToast('No items selected to copy', 'warning');
      return;
    }

    const compsToCopy = this.state.components.filter(c => compIds.includes(c.id));
    const wiresToCopy = this.state.wires.filter(w =>
      wireIds.includes(w.id) ||
      (compIds.includes(w.fromComp) && compIds.includes(w.toComp))
    );

    this.state.clipboard = {
      components: JSON.parse(JSON.stringify(compsToCopy)),
      wires: JSON.parse(JSON.stringify(wiresToCopy))
    };

    UIEngine.showToast(`Copied ${compsToCopy.length} component(s)`, 'info');
  },

  cut() {
    this.copy();
    if (this.state.selectedComponentIds.size > 0 || this.state.selectedWireIds.size > 0 || this.state.selectedComponentId || this.state.selectedWireId) {
      this.deleteSelected();
      UIEngine.showToast('Cut selected item(s)', 'info');
    }
  },

  paste() {
    if (!this.state.clipboard || !this.state.clipboard.components || this.state.clipboard.components.length === 0) {
      UIEngine.showToast('Clipboard is empty', 'warning');
      return;
    }

    const idMap = {};
    const newComps = [];
    const offset = 30;

    this.clearSelection();

    this.state.clipboard.components.forEach(srcComp => {
      const newId = `comp-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      idMap[srcComp.id] = newId;

      const newComp = {
        id: newId,
        type: srcComp.type,
        inputs: srcComp.inputs,
        x: Math.max(10, (srcComp.x || 100) + offset),
        y: Math.max(10, (srcComp.y || 100) + offset),
        width: srcComp.width,
        height: srcComp.height,
        state: { ...(srcComp.state || { value: 0 }) }
      };

      this.state.components.push(newComp);
      newComps.push(newComp);
      this.renderComponentDOM(newComp);
      this.selectComponent(newId, true);
    });

    // Recreate wires connecting pasted components (topologically preserving wire/input taps)
    const wireIdMap = {};
    const pastedWires = [];
    const orderedClipboardWires = this.sortWiresTopologically(this.state.clipboard.wires || []);
    orderedClipboardWires.forEach(srcWire => {
      if (idMap[srcWire.fromComp] && idMap[srcWire.toComp]) {
        const newWireId = `wire-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        wireIdMap[srcWire.id] = newWireId;
        const newWire = {
          id: newWireId,
          fromComp: idMap[srcWire.fromComp],
          fromPin: srcWire.fromPin,
          toComp: idMap[srcWire.toComp],
          toPin: srcWire.toPin,
          value: srcWire.value || 0
        };
        if (srcWire.tapType === 'wire' && srcWire.tapWireId && wireIdMap[srcWire.tapWireId]) {
          newWire.tapType = 'wire';
          newWire.tapWireId = wireIdMap[srcWire.tapWireId];
          newWire.tapSegIndex = srcWire.tapSegIndex ?? 0;
          newWire.tapRatio = srcWire.tapRatio ?? 0.5;
        } else if (srcWire.tapType === 'input' && srcWire.tapComp && idMap[srcWire.tapComp]) {
          newWire.tapType = 'input';
          newWire.tapComp = idMap[srcWire.tapComp];
          newWire.tapPin = srcWire.tapPin;
        }
        pastedWires.push(newWire);
        this.state.wires.push(newWire);
        this.selectWire(newWireId, true);
      }
    });

    // Cascade offset for subsequent pastes
    this.state.clipboard.components.forEach(c => {
      c.x = (c.x || 100) + offset;
      c.y = (c.y || 100) + offset;
    });

    this.renderWires();
    this.evaluateCircuit();
    this.pushHistoryState();
    UIEngine.showToast(`Pasted ${newComps.length} component(s)`, 'success');
  },

  saveStateSnapshot() {
    return JSON.stringify({
      components: this.state.components,
      wires: this.state.wires
    });
  },

  pushHistoryState() {
    const snap = this.saveStateSnapshot();
    if (this.state.history.length > 0 && this.state.history[this.state.history.length - 1] === snap) {
      return;
    }
    this.state.history.push(snap);
    if (this.state.history.length > 50) {
      this.state.history.shift();
    }
    this.state.redoStack = [];
  },

  undo() {
    if (this.state.history.length <= 1) {
      UIEngine.showToast('Nothing to undo', 'info');
      return;
    }
    const current = this.state.history.pop();
    this.state.redoStack.push(current);
    const prevSnap = this.state.history[this.state.history.length - 1];
    this.restoreStateFromSnapshot(prevSnap);
    UIEngine.showToast('Undo', 'info');
  },

  redo() {
    if (this.state.redoStack.length === 0) {
      UIEngine.showToast('Nothing to redo', 'info');
      return;
    }
    const nextSnap = this.state.redoStack.pop();
    this.state.history.push(nextSnap);
    this.restoreStateFromSnapshot(nextSnap);
    UIEngine.showToast('Redo', 'info');
  },

  restoreStateFromSnapshot(jsonStr) {
    try {
      const data = JSON.parse(jsonStr);
      $('#circuit-canvas-workspace .circuit-placed-comp').remove();
      $('#wires-svg-layer').empty();

      this.state.components = [];
      this.state.wires = [];
      this.clearSelection();

      (data.components || []).forEach(c => {
        this.state.components.push(c);
        this.renderComponentDOM(c);
      });

      this.state.wires = data.wires || [];
      this.renderWires();
      this.evaluateCircuit();
    } catch (err) {
      console.warn('Error restoring state snapshot:', err);
    }
  },

  refreshComponentVisual(comp) {
    const $el = $(`#${comp.id}`);
    if ($el.length === 0) return;
    const svgMarkup = CedarGates.generateSVG(comp.type, comp.inputs, comp.state);
    $el.find('.comp-svg-wrap').html(svgMarkup);

    // Reattach pin wiring events
    this.bindComponentPinEvents($el, comp);
  },

  /**
   * Digital Logic Simulation Evaluator
   */
  evaluateCircuit() {
    if (!this.state.isSimulating) return;

    // Multi-pass evaluation for propagation through gates
    const maxPasses = 8;
    for (let pass = 0; pass < maxPasses; pass++) {
      let changed = false;

      // 1. For each wire, carry signal from output to input
      this.state.wires.forEach(wire => {
        const sourceComp = this.state.components.find(c => c.id === wire.fromComp);
        if (sourceComp) {
          const outVal = sourceComp.state.value !== undefined ? sourceComp.state.value : 0;
          if (wire.value !== outVal) {
            wire.value = outVal;
            changed = true;
          }
        }
      });

      // 2. For each gate component, calculate output from incoming wires
      this.state.components.forEach(comp => {
        if (['SWITCH', 'CLOCK'].includes(comp.type)) return;

        // Gather input values from wires
        const inputs = [];
        for (let i = 0; i < comp.inputs; i++) {
          const wire = this.state.wires.find(w => w.toComp === comp.id && w.toPin === `in-${i}`);
          inputs.push(wire ? wire.value : 0);
        }

        const calculated = CedarGates.evaluate(comp.type, inputs);
        if (comp.state.value !== calculated) {
          comp.state.value = calculated;
          changed = true;
          this.refreshComponentVisual(comp);
        }
      });

      if (!changed) break;
    }

    this.renderWires();
  },

  startSimulationLoop() {
    if (this.state.clockInterval) clearInterval(this.state.clockInterval);

    this.state.clockInterval = setInterval(() => {
      if (!this.state.isSimulating) return;

      // Pulse all CLOCK components
      this.state.components.forEach(comp => {
        if (comp.type === 'CLOCK') {
          comp.state.value = comp.state.value ? 0 : 1;
          this.refreshComponentVisual(comp);
        }
      });

      this.evaluateCircuit();
    }, 1000 / this.state.clockFreq);
  },

  /**
   * Toolbar & Project Actions
   */
  bindToolbarEvents() {
    // Run / Pause Simulation
    $('#btn-sim-run').on('click', () => {
      this.state.isSimulating = !this.state.isSimulating;
      const isRunning = this.state.isSimulating;
      $('#btn-sim-run').html(`<i class="bi ${isRunning ? 'bi-pause-fill' : 'bi-play-fill'} me-1"></i>${isRunning ? 'Pause' : 'Run'}`);
      $('#sim-status-badge').text(isRunning ? 'SIMULATION ACTIVE' : 'PAUSED').attr('class', `badge ${isRunning ? 'de-badge-green' : 'bg-warning text-dark'} font-mono`);
    });

    // // Step Simulation
    // $('#btn-sim-step').on('click', () => {
    //   this.state.components.forEach(comp => {
    //     if (comp.type === 'CLOCK') comp.state.value = comp.state.value ? 0 : 1;
    //   });
    //   this.evaluateCircuit();
    // });

    // Clear Canvas
    $('#btn-clear-canvas').on('click', () => {
      if (confirm('Clear the entire circuit workspace?')) {
        this.clearCanvas();
      }
    });

    // New Project
    $('#btn-new-project').on('click', () => {
      if (confirm('Create a new project? Unsaved changes will be cleared.')) {
        this.clearCanvas();
        this.state.currentProjectId = null;
        this.state.projectTitle = 'Untitled Circuit';
        $('#project-title-display').text('Untitled Circuit');
      }
    });

    // Undo / Redo Buttons
    $('#btn-undo').on('click', () => this.undo());
    $('#btn-redo').on('click', () => this.redo());

    // Save Project Button (opens modal or calls API)
    $('#btn-save-project').on('click', () => {
      this.openSaveProjectModal();
    });

    // Quick Save — in-place PUT update for the current project
    $('#btn-quick-save').on('click', () => this.quickSaveProject());

    // Fullscreen Simulator Toggle Button
    $('#btn-fullscreen').on('click', () => this.toggleFullscreen());
    $(document).on('fullscreenchange webkitfullscreenchange mozfullscreenchange MSFullscreenChange', () => this.updateFullscreenUI());

    $('#btn-zoom-in').on('click', () => {
      this.applyCanvasZoom(this.state.zoom + 0.1);
    });
    $('#btn-zoom-out').on('click', () => {
      this.applyCanvasZoom(this.state.zoom - 0.1);
    });
    $('#btn-zoom-reset').on('click', () => {
      this.applyCanvasZoom(1);
    });
    $('.circuit-canvas-wrap').on('wheel', (e) => {
      if (!e.originalEvent.ctrlKey) return;
      e.preventDefault();
      const direction = e.originalEvent.deltaY < 0 ? 0.1 : -0.1;
      this.applyCanvasZoom(this.state.zoom + direction);
    });

    // Export SVG
    $('#btn-export-svg').on('click', () => {
      this.exportCircuitSVG();
    });
  },

  clearCanvas() {
    this.state.components = [];
    this.state.wires = [];
    this.clearSelection();
    $('#circuit-canvas-workspace .circuit-placed-comp').remove();
    $('#wires-svg-layer').empty();
  },

  /**
   * Cloud Project Database Sync: List, Save, Load, Delete
   */
  async loadUserProjectsList() {
    const listContainer = document.getElementById('user-projects-list');
    if (!listContainer) return;

    listContainer.innerHTML = `<div class="p-2 text-center text-secondary small font-mono"><span class="spinner-border spinner-border-sm me-1"></span>Loading projects...</div>`;

    try {
      const res = await fetch('/api/circuits', {
        headers: StorageEngine.getAuthHeaders(),
        credentials: 'include'
      });
      const data = await res.json();

      if (data.status === 'ok' && data.circuits && data.circuits.length > 0) {
        if (!this.state.currentProjectId) {
          this.state.currentProjectId = data.circuits[0].id;
          if (this.state.projectTitle === 'Untitled Circuit' && data.circuits[0].title) {
            this.state.projectTitle = data.circuits[0].title;
            $('#project-title-display').text(data.circuits[0].title);
          }
        }
        listContainer.innerHTML = data.circuits.map(p => {
          const dateStr = p.updated_at
            ? new Date(p.updated_at).toLocaleDateString('en-GB')
            : 'Draft';
          const gateCount = p.component_count || 0;
          const isActive = this.state.currentProjectId === p.id;
          return `
            <div class="user-project-item ${isActive ? 'active' : ''}" data-id="${p.id}">
              <div class="user-project-row-top">
                <span class="user-project-title" title="${p.title}">${p.title}</span>
                <div class="user-project-actions">
                  <button class="proj-btn proj-btn--load btn-load-proj" data-id="${p.id}" title="Load circuit">Load</button>
                  <button class="proj-btn proj-btn--del btn-del-proj" data-id="${p.id}" title="Delete project"><i class="bi bi-trash"></i></button>
                </div>
              </div>
              <div class="user-project-meta">
                <span class="user-project-date">${dateStr}</span>
                <div class="user-project-chips">
                  <span class="user-project-chip"><i class="bi bi-diagram-2"></i> ${gateCount} gates</span>
                </div>
              </div>
            </div>
          `;
        }).join('');

        // Attach listeners
        $('.btn-load-proj').on('click', (e) => {
          e.stopPropagation();
          const id = parseInt($(e.currentTarget).data('id'), 10);
          this.loadProjectFromDB(id);
        });

        $('.btn-del-proj').on('click', (e) => {
          e.stopPropagation();
          const id = parseInt($(e.currentTarget).data('id'), 10);
          this.deleteProjectFromDB(id);
        });
      } else {
        listContainer.innerHTML = `
          <div class="projects-empty-state">
            <i class="bi bi-folder2-open"></i>
            <p>No saved projects yet.<br>Build a circuit and hit <strong>Save</strong>.</p>
            <button class="csb-btn csb-btn--save" id="btn-save-first-proj">
              <i class="bi bi-cloud-arrow-up"></i> Save Current
            </button>
          </div>
        `;
        $('#btn-save-first-proj').on('click', () => this.openSaveProjectModal());
      }
    } catch (err) {
      console.warn('Projects list fetch error:', err);
      listContainer.innerHTML = `
        <div class="projects-empty-state">
          <i class="bi bi-wifi-off"></i>
          <p>Offline mode — projects sync when back online.</p>
        </div>
      `;
    }
  },

  async saveCurrentProject(title, description = '') {
    const circuitPayload = {
      title,
      description,
      circuit_json: {
        title,
        components: this.state.components,
        wires: this.state.wires,
        view: { width: 1400, height: 900 }
      }
    };

    try {
      const isUpdate = Boolean(this.state.currentProjectId);
      const url = isUpdate ? `/api/circuits/${this.state.currentProjectId}` : '/api/circuits';
      const method = isUpdate ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: StorageEngine.getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(circuitPayload)
      });
      const data = await res.json();

      if (res.ok && data.status === 'ok') {
        if (!isUpdate && data.circuit?.id) {
          this.state.currentProjectId = data.circuit.id;
        }
        this.state.projectTitle = title;
        $('#project-title-display').text(title);
        UIEngine.showToast('Circuit saved successfully', 'success');
        this.loadUserProjectsList();
      } else {
        // Fallback save to localStorage if not logged in
        localStorage.setItem(`de_local_circuit_${this.state.currentProjectId || 'latest'}`, JSON.stringify(circuitPayload));
        UIEngine.showToast('Circuit saved successfully', 'success');
      }
    } catch (err) {
      localStorage.setItem(`de_local_circuit_${this.state.currentProjectId || 'latest'}`, JSON.stringify(circuitPayload));
      UIEngine.showToast('Circuit saved successfully', 'success');
    }
  },

  async loadProjectFromDB(projectId) {
    try {
      const res = await fetch(`/api/circuits/${projectId}`, {
        headers: StorageEngine.getAuthHeaders(),
        credentials: 'include'
      });
      const data = await res.json();

      if (res.ok && data.circuit?.circuit_json) {
        const cJson = data.circuit.circuit_json;
        this.clearCanvas();

        this.state.currentProjectId = projectId;
        this.state.projectTitle = data.circuit.title;
        $('#project-title-display').text(data.circuit.title);

        // Restore components
        (cJson.components || []).forEach(c => {
          this.state.components.push(c);
          this.renderComponentDOM(c);
        });

        // Restore wires
        this.state.wires = cJson.wires || [];
        this.renderWires();
        this.evaluateCircuit();
        this.state.history = [];
        this.state.redoStack = [];
        this.pushHistoryState();

        this.loadUserProjectsList();
        UIEngine.showToast(`Loaded "${data.circuit.title}"`, 'success');
      }
    } catch (err) {
      UIEngine.showToast('Failed to load project from database', 'danger');
    }
  },

  async deleteProjectFromDB(projectId) {
    if (!confirm('Are you sure you want to delete this project?')) return;

    try {
      const res = await fetch(`/api/circuits/${projectId}`, {
        method: 'DELETE',
        headers: StorageEngine.getAuthHeaders(),
        credentials: 'include'
      });
      if (res.ok) {
        if (this.state.currentProjectId === projectId) {
          this.state.currentProjectId = null;
          this.state.projectTitle = 'Untitled Circuit';
          $('#project-title-display').text('Untitled Circuit');
        }
        UIEngine.showToast('Project deleted', 'info');
        this.loadUserProjectsList();
      }
    } catch (err) {
      UIEngine.showToast('Error deleting project', 'danger');
    }
  },

  openSaveProjectModal() {
    const title = prompt('Enter a name for your circuit project:', this.state.projectTitle || 'My Digital Circuit');
    if (title && title.trim()) {
      this.saveCurrentProject(title.trim());
    }
  },

  /**
   * Quick Save — updates the CURRENT project in-place via PUT (not insert/POST).
   * Does not ask user to rewrite name or anything.
   * Only displays toast message: "Circuit saved successfully".
   */
  async quickSaveProject() {
    const title = this.state.projectTitle || 'Untitled Circuit';
    const circuitPayload = {
      title,
      description: '',
      circuit_json: {
        title,
        components: this.state.components,
        wires: this.state.wires,
        view: { width: 1400, height: 900 }
      }
    };

    try {
      const url = this.state.currentProjectId
        ? `/api/circuits/${this.state.currentProjectId}`
        : '/api/circuits';

      const res = await fetch(url, {
        method: 'PUT',
        headers: StorageEngine.getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(circuitPayload)
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.status === 'ok') {
        if (data.circuit?.id) {
          this.state.currentProjectId = data.circuit.id;
        }
        UIEngine.showToast('Circuit saved successfully', 'success');
        this.loadUserProjectsList();
      } else {
        localStorage.setItem(`de_local_circuit_${this.state.currentProjectId || 'latest'}`, JSON.stringify(circuitPayload));
        UIEngine.showToast('Circuit saved successfully', 'success');
      }
    } catch (err) {
      localStorage.setItem(`de_local_circuit_${this.state.currentProjectId || 'latest'}`, JSON.stringify(circuitPayload));
      UIEngine.showToast('Circuit saved successfully', 'success');
    }
  },

  loadSampleCircuit() {
    // 2-Input AND gate driven by two Switches to an LED
    this.addComponent('SWITCH', 1, 80, 100);
    this.addComponent('SWITCH', 1, 80, 200);
    this.addComponent('AND', 2, 280, 140);
    this.addComponent('LED', 1, 460, 145);

    // Initial values
    if (this.state.components[0]) this.state.components[0].state.value = 1;
    if (this.state.components[1]) this.state.components[1].state.value = 1;
    this.refreshComponentVisual(this.state.components[0]);
    this.refreshComponentVisual(this.state.components[1]);

    setTimeout(() => {
      const c1 = this.state.components[0];
      const c2 = this.state.components[1];
      const c3 = this.state.components[2];
      const c4 = this.state.components[3];

      if (c1 && c2 && c3 && c4) {
        this.state.wires.push({ id: 'w1', fromComp: c1.id, fromPin: 'out-0', toComp: c3.id, toPin: 'in-0', value: 1 });
        this.state.wires.push({ id: 'w2', fromComp: c2.id, fromPin: 'out-0', toComp: c3.id, toPin: 'in-1', value: 1 });
        this.state.wires.push({ id: 'w3', fromComp: c3.id, fromPin: 'out-0', toComp: c4.id, toPin: 'in-0', value: 1 });
        this.renderWires();
        this.evaluateCircuit();
        this.pushHistoryState();
      }
    }, 150);
  },

  exportCircuitSVG() {
    if (this.state.components.length === 0 && this.state.wires.length === 0) {
      UIEngine.showToast('No circuit components to export', 'warning');
      return;
    }

    // 1. Calculate dynamic bounding box encompassing all components and wires
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    this.state.components.forEach(comp => {
      const layout = CedarGates.getLayout(comp.inputs || 2);
      const w = comp.width || layout.width || 85;
      const h = comp.height || layout.height || 50;
      minX = Math.min(minX, comp.x);
      minY = Math.min(minY, comp.y);
      maxX = Math.max(maxX, comp.x + w);
      maxY = Math.max(maxY, comp.y + h);
    });

    const { wireOrder, wirePointsMap, junctions } = this.computeAllWireLayouts();

    wireOrder.forEach(wire => {
      const pts = wirePointsMap.get(wire.id);
      if (pts && pts.length > 0) {
        pts.forEach(p => {
          minX = Math.min(minX, p.x);
          minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x);
          maxY = Math.max(maxY, p.y);
        });
      }
    });

    if (minX === Infinity) {
      minX = 40; minY = 40; maxX = 640; maxY = 400;
    }

    const padding = 60;
    const boxX = Math.max(0, Math.floor(minX - padding));
    const boxY = Math.max(0, Math.floor(minY - padding));
    const boxW = Math.ceil(maxX - minX + padding * 2);
    const boxH = Math.ceil(maxY - minY + padding * 2);

    // 2. Generate vector SVG markup for 90-degree orthogonal wires & junction dots
    let wiresSvg = '';
    wireOrder.forEach(wire => {
      const pts = wirePointsMap.get(wire.id);
      if (pts && pts.length >= 2) {
        const d = this.pointsToSvgPath(pts);
        const isHigh = Boolean(wire.value);
        const strokeColor = isHigh ? '#00c853' : '#64748b';
        const first = pts[0];
        const last = pts[pts.length - 1];
        wiresSvg += `
        <path d="${d}" stroke="${strokeColor}" stroke-width="2.8" fill="none" stroke-linejoin="round" stroke-linecap="round" />
        <circle cx="${first.x}" cy="${first.y}" r="3" fill="${strokeColor}" />
        <circle cx="${last.x}" cy="${last.y}" r="3" fill="${strokeColor}" />
        `;
      }
    });

    junctions.forEach(j => {
      const fillColor = j.value ? '#00c853' : '#94a3b8';
      wiresSvg += `<circle cx="${j.x}" cy="${j.y}" r="4" fill="${fillColor}" />\n`;
    });

    // 3. Generate pure vector SVG markup for components
    let componentsSvg = '';
    this.state.components.forEach(comp => {
      const layout = CedarGates.getLayout(comp.inputs || 2);
      const baseW = layout.width || 85;
      const baseH = layout.height || 50;
      const compW = comp.width || baseW;
      const compH = comp.height || baseH;

      let gateSvg = CedarGates.generateSVG(comp.type, comp.inputs, comp.state);

      // Replace CSS variables and dynamic colors with standalone high-contrast colors
      gateSvg = gateSvg
        .replace(/stroke="currentColor"/g, 'stroke="#00e5ff"')
        .replace(/fill="currentColor"/g, 'fill="#00e5ff"')
        .replace(/fill="var\(--bg-card,\s*#1e293b\)"/g, 'fill="#1e293b"')
        .replace(/fill="var\(--bg-card\)"/g, 'fill="#1e293b"');

      // Extract inner content from <svg ...>...</svg>
      const innerMatch = gateSvg.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
      const innerContent = innerMatch ? innerMatch[1] : gateSvg;

      // Extract viewBox
      const viewBoxMatch = gateSvg.match(/viewBox="([^"]+)"/i);
      const viewBox = viewBoxMatch ? viewBoxMatch[1] : `0 0 ${baseW} ${baseH}`;

      componentsSvg += `
      <g id="${comp.id}" transform="translate(${comp.x}, ${comp.y})">
        <svg x="0" y="0" width="${compW}" height="${compH}" viewBox="${viewBox}" overflow="visible">
          ${innerContent}
        </svg>
      </g>
      `;
    });

    // 4. Assemble complete standalone SVG with background grid & project header
    const projectTitle = this.state.projectTitle || 'Digital Circuit';
    const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const fullSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${boxX} ${boxY} ${boxW} ${boxH}" width="${boxW}" height="${boxH}">
  <defs>
    <!-- Circuit Blueprint Dot Grid Pattern -->
    <pattern id="circuit-dot-grid" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="10" cy="10" r="1" fill="#334155" opacity="0.4" />
    </pattern>
  </defs>

  <!-- Canvas Background -->
  <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" fill="#0b1120" />
  <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" fill="url(#circuit-dot-grid)" />
  <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" fill="none" stroke="#1e293b" stroke-width="1.5" />

  <!-- Circuit Title Header -->
  <text x="${boxX + 24}" y="${boxY + 28}" font-family="Inter, -apple-system, sans-serif" font-size="13" font-weight="700" fill="#f8fafc">${projectTitle}</text>
  <text x="${boxX + 24}" y="${boxY + 42}" font-family="JetBrains Mono, monospace" font-size="9" fill="#64748b">Digital Electronics Virtual Lab • ${dateStr}</text>

  <!-- Wires Layer -->
  <g id="wires-layer">
    ${wiresSvg}
  </g>

  <!-- Components Layer -->
  <g id="components-layer">
    ${componentsSvg}
  </g>
</svg>`;

    const blob = new Blob([fullSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectTitle.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    UIEngine.showToast('Circuit exported as SVG', 'success');
  },

  /**
   * Toggle Fullscreen Simulator Mode
   */
  toggleFullscreen() {
    const mainEl = document.getElementById('cedar-main-layout') || document.querySelector('.cedar-layout') || document.documentElement;
    const isFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);

    if (!isFullscreen) {
      if (mainEl.requestFullscreen) {
        mainEl.requestFullscreen().catch(err => console.warn('Fullscreen request failed:', err));
      } else if (mainEl.webkitRequestFullscreen) {
        mainEl.webkitRequestFullscreen();
      } else if (mainEl.mozRequestFullScreen) {
        mainEl.mozRequestFullScreen();
      } else if (mainEl.msRequestFullscreen) {
        mainEl.msRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(err => console.warn('Exit fullscreen failed:', err));
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      } else if (document.mozCancelFullScreen) {
        document.mozCancelFullScreen();
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen();
      }
    }
  },

  updateFullscreenUI() {
    const isFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
    const $btn = $('#btn-fullscreen');
    if ($btn.length === 0) return;

    if (isFullscreen) {
      $btn.html('<i class="bi bi-fullscreen-exit me-1"></i><span>Exit Fullscreen</span>');
      $btn.addClass('active btn-info text-dark').removeClass('btn-outline-info');
      $btn.attr('title', 'Exit Fullscreen (Esc)');
    } else {
      $btn.html('<i class="bi bi-arrows-fullscreen me-1"></i><span>Fullscreen</span>');
      $btn.removeClass('active btn-info text-dark').addClass('btn-outline-info');
      $btn.attr('title', 'Simulate in Fullscreen');
    }
  }
};
