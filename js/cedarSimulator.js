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
        if (!e.shiftKey) {
          this.clearSelection();
        }
        marqueeStart = this.getCanvasPoint(e.pageX, e.pageY);
        isMarquee = true;
      }
    });

    // Wire drawing & marquee mousemove
    $(document).on('mousemove', (e) => {
      // Wire drawing
      if (this.state.connectingWire) {
        const point = this.getCanvasPoint(e.pageX, e.pageY);
        this.renderTemporaryWire(this.state.connectingWire.startX, this.state.connectingWire.startY, point.x, point.y);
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
      this.selectComponent(comp.id, e.shiftKey);

      // If switch clicked and NOT shift-click, toggle its state
      if (comp.type === 'SWITCH' && !e.shiftKey) {
        comp.state.value = comp.state.value ? 0 : 1;
        this.refreshComponentVisual(comp);
        this.evaluateCircuit();
        this.pushHistoryState();
      }
    });

    // Wire connection terminal clicks
    $el.find('.pin-terminal').on('click', (e) => {
      e.stopPropagation();
      const pinId = $(e.currentTarget).data('pin');
      this.handlePinClick(comp.id, pinId, $(e.currentTarget));
    });
  },

  /**
   * Handle connecting wires between output and input pins
   */
  handlePinClick(compId, pinId, $pinEl) {
    const isOut = pinId.startsWith('out');
    const isIn = pinId.startsWith('in');

    const canvasOffset = $('#circuit-canvas-workspace').offset();
    const pinOffset = $pinEl.offset();
    const pinX = (pinOffset.left - canvasOffset.left) / this.state.zoom + 3.5;
    const pinY = (pinOffset.top - canvasOffset.top) / this.state.zoom + 3.5;

    if (!this.state.connectingWire) {
      // Start wire from Output Pin
      if (isOut) {
        this.state.connectingWire = {
          fromComp: compId,
          fromPin: pinId,
          startX: pinX,
          startY: pinY
        };
        UIEngine.showToast('Click an input pin to complete connection', 'info');
      } else {
        UIEngine.showToast('Start connection from an output terminal (green dot)', 'warning');
      }
    } else {
      // Complete wire connection at Input Pin
      if (isIn && compId !== this.state.connectingWire.fromComp) {
        // Prevent duplicate input connection
        const exists = this.state.wires.some(w => w.toComp === compId && w.toPin === pinId);
        if (!exists) {
          const wireId = `wire-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const wire = {
            id: wireId,
            fromComp: this.state.connectingWire.fromComp,
            fromPin: this.state.connectingWire.fromPin,
            toComp: compId,
            toPin: pinId,
            value: 0
          };
          this.state.wires.push(wire);
          this.cancelConnectingWire();
          this.renderWires();
          this.evaluateCircuit();
          this.pushHistoryState();
          UIEngine.showToast('Wire connected', 'success');
        } else {
          UIEngine.showToast('Input pin already has an active connection', 'warning');
          this.cancelConnectingWire();
        }
      } else {
        this.cancelConnectingWire();
      }
    }
  },

  cancelConnectingWire() {
    this.state.connectingWire = null;
    $('#temp-wire-path').remove();
  },

  renderTemporaryWire(x1, y1, x2, y2) {
    let $svg = $('#wires-svg-layer');
    if ($svg.length === 0) return;

    let $temp = $('#temp-wire-path');
    if ($temp.length === 0) {
      $svg.append('<path id="temp-wire-path" class="cedar-wire-path temp" stroke="#00e5ff" stroke-width="2.5" stroke-dasharray="4,4" fill="none" />');
      $temp = $('#temp-wire-path');
    }

    const pathD = this.calculateWirePath(x1, y1, x2, y2);
    $temp.attr('d', pathD);
  },

  /**
   * Render all SVG wires on the canvas
   */
  renderWires() {
    const $svg = $('#wires-svg-layer');
    $svg.find('.cedar-wire-path:not(#temp-wire-path)').remove();

    this.state.wires.forEach(wire => {
      const fromPos = this.getPinAbsoluteCoords(wire.fromComp, wire.fromPin);
      const toPos = this.getPinAbsoluteCoords(wire.toComp, wire.toPin);

      if (fromPos && toPos) {
        const d = this.calculateWirePath(fromPos.x, fromPos.y, toPos.x, toPos.y);
        const isHigh = Boolean(wire.value);
        const isSelected = this.state.selectedWireIds.has(wire.id) || this.state.selectedWireId === wire.id;

        const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        pathEl.setAttribute('id', wire.id);
        pathEl.setAttribute('d', d);
        pathEl.setAttribute('class', `cedar-wire-path ${isHigh ? 'wire-high' : 'wire-low'} ${isSelected ? 'selected' : ''}`);
        pathEl.setAttribute('stroke', isHigh ? '#00c853' : '#64748b');
        pathEl.setAttribute('stroke-width', isSelected ? '4' : '2.5');
        pathEl.setAttribute('fill', 'none');

        // Wire selection (Shift-click toggles multi-selection)
        pathEl.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectWire(wire.id, e.shiftKey);
        });

        $svg.append(pathEl);
      }
    });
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

    const canvasOffset = $('#circuit-canvas-workspace').offset();
    const pinOffset = $pin.offset();
    return {
      x: (pinOffset.left - canvasOffset.left) / this.state.zoom + 3.5,
      y: (pinOffset.top - canvasOffset.top) / this.state.zoom + 3.5
    };
  },

  calculateWirePath(x1, y1, x2, y2) {
    // Orthogonal bezier wire routing (Cedar Logic style)
    const midX = (x1 + x2) / 2;
    return `M ${x1},${y1} C ${midX},${y1} ${midX},${y2} ${x2},${y2}`;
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
    const compIds = Array.from(this.state.selectedComponentIds);
    if (this.state.selectedComponentId && !compIds.includes(this.state.selectedComponentId)) {
      compIds.push(this.state.selectedComponentId);
    }
    const wireIds = Array.from(this.state.selectedWireIds);
    if (this.state.selectedWireId && !wireIds.includes(this.state.selectedWireId)) {
      wireIds.push(this.state.selectedWireId);
    }

    if (compIds.length === 0 && wireIds.length === 0) return;

    // Filter out components
    this.state.components = this.state.components.filter(c => !compIds.includes(c.id));

    // Filter out wires that are directly selected OR attached to deleted components
    this.state.wires = this.state.wires.filter(w =>
      !wireIds.includes(w.id) &&
      !compIds.includes(w.fromComp) &&
      !compIds.includes(w.toComp)
    );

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

    // Recreate wires connecting pasted components
    (this.state.clipboard.wires || []).forEach(srcWire => {
      if (idMap[srcWire.fromComp] && idMap[srcWire.toComp]) {
        const newWireId = `wire-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        const newWire = {
          id: newWireId,
          fromComp: idMap[srcWire.fromComp],
          fromPin: srcWire.fromPin,
          toComp: idMap[srcWire.toComp],
          toPin: srcWire.toPin,
          value: srcWire.value || 0
        };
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

    // Reattach pin click
    $el.find('.pin-terminal').off('click').on('click', (e) => {
      e.stopPropagation();
      const pinId = $(e.currentTarget).data('pin');
      this.handlePinClick(comp.id, pinId, $(e.currentTarget));
    });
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

    this.state.wires.forEach(wire => {
      const fromPos = this.getPinAbsoluteCoords(wire.fromComp, wire.fromPin);
      const toPos = this.getPinAbsoluteCoords(wire.toComp, wire.toPin);
      if (fromPos && toPos) {
        minX = Math.min(minX, fromPos.x, toPos.x);
        minY = Math.min(minY, fromPos.y, toPos.y);
        maxX = Math.max(maxX, fromPos.x, toPos.x);
        maxY = Math.max(maxY, fromPos.y, toPos.y);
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

    // 2. Generate vector SVG markup for wires
    let wiresSvg = '';
    this.state.wires.forEach(wire => {
      const fromPos = this.getPinAbsoluteCoords(wire.fromComp, wire.fromPin);
      const toPos = this.getPinAbsoluteCoords(wire.toComp, wire.toPin);
      if (fromPos && toPos) {
        const d = this.calculateWirePath(fromPos.x, fromPos.y, toPos.x, toPos.y);
        const isHigh = Boolean(wire.value);
        const strokeColor = isHigh ? '#00c853' : '#64748b';
        wiresSvg += `
        <path d="${d}" stroke="${strokeColor}" stroke-width="2.8" fill="none" stroke-linecap="round" />
        <circle cx="${fromPos.x}" cy="${fromPos.y}" r="3" fill="${strokeColor}" />
        <circle cx="${toPos.x}" cy="${toPos.y}" r="3" fill="${strokeColor}" />
        `;
      }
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
