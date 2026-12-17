/**
 * DE VIRTUAL LAB — KARNAUGH MAP (K-MAP) SOLVER (kmap.js)
 * Interactive 2, 3, 4 Variable Karnaugh Map grid generator & minimal SOP solver
 * Supports 2-Var (4 cells), 3-Var (8 cells), and 4-Var (16 cells) with Don't Care (X)
 */

export const KMapEngine = {
  grayCode: [0, 1, 3, 2],

  groupPalette: [
    '#06b6d4', // Cyan
    '#ec4899', // Pink
    '#8b5cf6', // Violet
    '#f59e0b', // Amber
    '#10b981', // Emerald
    '#3b82f6', // Blue
    '#f97316', // Orange
    '#14b8a6'  // Teal
  ],

  layouts: {
    2: {
      corner: 'A \\ B',
      overflowClass: '',
      grid: [
        [0, 1],
        [2, 3]
      ],
      rowLabels: ["A' = 0", "A = 1"],
      colLabels: ["B' = 0", "B = 1"]
    },
    3: {
      corner: 'A \\ BC',
      overflowClass: 'overflow-auto',
      grid: [
        [0, 1, 3, 2],
        [4, 5, 7, 6]
      ],
      rowLabels: ["A = 0", "A = 1"],
      colLabels: ["00<br>(B'C')", "01<br>(B'C)", "11<br>(BC)", "10<br>(BC')"]
    },
    4: {
      corner: 'AB \\ CD',
      overflowClass: 'overflow-auto',
      grid: [
        [0, 1, 3, 2],
        [4, 5, 7, 6],
        [12, 13, 15, 14],
        [8, 9, 11, 10]
      ],
      rowLabels: ["00<br>(A'B')", "01<br>(A'B)", "11<br>(AB)", "10<br>(AB')"],
      colLabels: ["00<br>(C'D')", "01<br>(C'D)", "11<br>(CD)", "10<br>(CD')"]
    }
  },

  /**
   * Normalize a cell value into 0, 1, or 'X' (Don't Care)
   * @param {number|string|boolean} val
   * @returns {0|1|'X'}
   */
  normalizeValue(val) {
    if (val === 1 || val === '1' || val === true) return 1;
    if (val === 'X' || val === 'x' || val === 'd' || val === 'D' || val === 2 || val === '2') return 'X';
    return 0;
  },

  /**
   * Cycle a cell value through 0 -> 1 -> 'X' -> 0
   * @param {number|string|boolean} val
   * @returns {0|1|'X'}
   */
  nextValue(val) {
    const norm = this.normalizeValue(val);
    if (norm === 0) return 1;
    if (norm === 1) return 'X';
    return 0;
  },

  /**
   * Human-readable K-Map group name for power-of-2 sizes
   * @param {number} size
   * @returns {string}
   */
  getGroupTypeName(size) {
    switch (size) {
      case 1: return 'Single';
      case 2: return 'Pair';
      case 4: return 'Quad';
      case 8: return 'Octet';
      case 16: return 'Full Map';
      default: return `Group (${size})`;
    }
  },

  /**
   * Convert an implicant pattern (e.g. "0-1-") into a Boolean term string
   */
  termToLabel(term, numVars) {
    const varNames = ['A', 'B', 'C', 'D'].slice(0, numVars);
    let s = '';
    for (let i = 0; i < numVars; i++) {
      if (term[i] === '1') s += varNames[i];
      else if (term[i] === '0') s += varNames[i] + "'";
    }
    return s || '1';
  },

  /**
   * List all cell indices (0..2^numVars-1) matched by an implicant pattern
   */
  termToCells(term, numVars) {
    const total = 1 << numVars;
    const matched = [];
    for (let m = 0; m < total; m++) {
      const bin = m.toString(2).padStart(numVars, '0');
      let ok = true;
      for (let k = 0; k < numVars; k++) {
        if (term[k] !== '-' && term[k] !== bin[k]) {
          ok = false;
          break;
        }
      }
      if (ok) matched.push(m);
    }
    return matched;
  },

  /**
   * Generalized Quine-McCluskey minimal SOP solver returning expression + chosen pairings
   * @param {Array<number|string>} cellValues - Array of 0/1/'X' values of length 2^numVars
   * @param {number} numVars - 2, 3, or 4
   * @returns {{ expression: string, groups: Array<object>, requiredMinterms: number[], dontCares: number[] }}
   */
  solveDetailed(cellValues = [], numVars = 2) {
    const totalCells = 1 << numVars;
    const cells = Array.from({ length: totalCells }, (_, i) => this.normalizeValue(cellValues[i]));
    const requiredMinterms = [];
    const dontCares = [];
    cells.forEach((val, idx) => {
      if (val === 1) requiredMinterms.push(idx);
      else if (val === 'X') dontCares.push(idx);
    });

    if (requiredMinterms.length === 0) {
      return { expression: 'Y = 0', groups: [], requiredMinterms, dontCares };
    }

    if (requiredMinterms.length + dontCares.length === totalCells) {
      const allCells = Array.from({ length: totalCells }, (_, i) => i);
      return {
        expression: 'Y = 1',
        groups: [{
          index: 0,
          term: '-'.repeat(numVars),
          label: '1',
          type: this.getGroupTypeName(totalCells),
          size: totalCells,
          cells: allCells,
          requiredCells: [...requiredMinterms],
          dontCareCells: [...dontCares],
          color: this.groupPalette[0]
        }],
        requiredMinterms,
        dontCares
      };
    }

    const toBin = (num) => num.toString(2).padStart(numVars, '0');

    // Terms map: term string -> Set of original indices (1s and Xs) covered
    let currentTerms = new Map();
    [...requiredMinterms, ...dontCares].forEach(m => {
      currentTerms.set(toBin(m), new Set([m]));
    });

    const primeImplicants = new Map();

    while (currentTerms.size > 0) {
      const nextTerms = new Map();
      const combined = new Set();
      const termList = Array.from(currentTerms.entries());

      for (let i = 0; i < termList.length; i++) {
        const [t1, mSet1] = termList[i];
        for (let j = i + 1; j < termList.length; j++) {
          const [t2, mSet2] = termList[j];

          let diffCount = 0;
          let diffIdx = -1;
          for (let k = 0; k < numVars; k++) {
            if (t1[k] !== t2[k]) {
              if (t1[k] === '-' || t2[k] === '-') {
                diffCount = 999;
                break;
              }
              diffCount++;
              diffIdx = k;
            }
          }

          if (diffCount === 1) {
            combined.add(t1);
            combined.add(t2);
            const newTerm = t1.substring(0, diffIdx) + '-' + t1.substring(diffIdx + 1);
            const mergedMinterms = new Set([...mSet1, ...mSet2]);
            if (nextTerms.has(newTerm)) {
              const existing = nextTerms.get(newTerm);
              mergedMinterms.forEach(m => existing.add(m));
            } else {
              nextTerms.set(newTerm, mergedMinterms);
            }
          }
        }
      }

      // Any term not combined is a prime implicant
      termList.forEach(([term, mSet]) => {
        if (!combined.has(term)) {
          primeImplicants.set(term, mSet);
        }
      });

      currentTerms = nextTerms;
    }

    // Restrict prime implicant coverage to required minterms (1s); drop pure don't-care PIs
    const requiredSet = new Set(requiredMinterms);
    const dontCareSet = new Set(dontCares);
    const piList = [];
    primeImplicants.forEach((mSet, term) => {
      const reqCovered = new Set([...mSet].filter(m => requiredSet.has(m)));
      if (reqCovered.size > 0) {
        piList.push({
          term,
          minterms: reqCovered,
          literals: numVars - (term.match(/-/g) || []).length
        });
      }
    });

    const uncovered = new Set(requiredMinterms);
    const chosenPIs = [];

    // 1. Essential Prime Implicants (covering a required minterm uniquely)
    requiredMinterms.forEach(m => {
      const covering = piList.filter(pi => pi.minterms.has(m));
      if (covering.length === 1) {
        const epi = covering[0];
        if (!chosenPIs.includes(epi)) {
          chosenPIs.push(epi);
          epi.minterms.forEach(c => uncovered.delete(c));
        }
      }
    });

    // 2. Exact minimal cover (branch-and-bound) for remaining uncovered minterms
    if (uncovered.size > 0) {
      const remainingPIs = piList.filter(pi =>
        !chosenPIs.includes(pi) && Array.from(pi.minterms).some(m => uncovered.has(m))
      );

      let bestExtra = null;
      let bestLiteralSum = Infinity;

      const searchCover = (remUncovered, currentChosen, currentLiterals) => {
        if (remUncovered.size === 0) {
          if (
            bestExtra === null ||
            currentChosen.length < bestExtra.length ||
            (currentChosen.length === bestExtra.length && currentLiterals < bestLiteralSum)
          ) {
            bestExtra = [...currentChosen];
            bestLiteralSum = currentLiterals;
          }
          return;
        }

        if (bestExtra !== null) {
          if (currentChosen.length + 1 > bestExtra.length) return;
          if (currentChosen.length + 1 === bestExtra.length && currentLiterals + 1 >= bestLiteralSum) return;
        }

        // MRV: pick uncovered minterm covered by fewest PIs
        let bestOptions = null;
        for (const m of remUncovered) {
          const opts = remainingPIs.filter(pi => pi.minterms.has(m));
          if (bestOptions === null || opts.length < bestOptions.length) {
            bestOptions = opts;
            if (opts.length <= 1) break;
          }
        }
        if (!bestOptions || bestOptions.length === 0) return;

        bestOptions.sort((a, b) => {
          const covA = Array.from(a.minterms).filter(m => remUncovered.has(m)).length;
          const covB = Array.from(b.minterms).filter(m => remUncovered.has(m)).length;
          if (covB !== covA) return covB - covA;
          return a.literals - b.literals;
        });

        for (const pi of bestOptions) {
          const nextUncovered = new Set(remUncovered);
          pi.minterms.forEach(m => nextUncovered.delete(m));
          currentChosen.push(pi);
          searchCover(nextUncovered, currentChosen, currentLiterals + pi.literals);
          currentChosen.pop();
        }
      };

      searchCover(uncovered, [], 0);
      if (bestExtra) {
        chosenPIs.push(...bestExtra);
      }
    }

    const groups = chosenPIs
      .map(({ term }) => {
        const label = this.termToLabel(term, numVars);
        const allCells = this.termToCells(term, numVars);
        return {
          term,
          label,
          type: this.getGroupTypeName(allCells.length),
          size: allCells.length,
          cells: allCells,
          requiredCells: allCells.filter(m => requiredSet.has(m)),
          dontCareCells: allCells.filter(m => dontCareSet.has(m))
        };
      })
      .sort((a, b) => (a.label < b.label ? -1 : (a.label > b.label ? 1 : 0)))
      .map((g, idx) => ({
        ...g,
        index: idx,
        color: this.groupPalette[idx % this.groupPalette.length]
      }));

    const expression = 'Y = ' + groups.map(g => g.label).join(' + ');
    return { expression, groups, requiredMinterms, dontCares };
  },

  /**
   * Generalized Quine-McCluskey minimal SOP solver for 2, 3, and 4 variables
   * Supports minterms (1) and Don't Cares ('X' / 'd' / 2)
   * @param {Array<number|string>} cellValues - Array of 0/1/'X' values of length 2^numVars
   * @param {number} numVars - 2, 3, or 4
   * @returns {string} Minimal simplified expression (e.g. "Y = A'B + C'D")
   */
  solve(cellValues = [], numVars = 2) {
    return this.solveDetailed(cellValues, numVars).expression;
  },

  /**
   * Backward-compatible 2-variable solver
   */
  solve2Var(cellValues = [0, 0, 0, 0]) {
    return this.solve(cellValues, 2);
  },

  /**
   * Get minterm and don't-care list formatted as Σm(...) + Σd(...)
   */
  getMintermNotation(cellValues = []) {
    const minterms = [];
    const dontCares = [];
    cellValues.forEach((val, idx) => {
      const norm = this.normalizeValue(val);
      if (norm === 1) minterms.push(idx);
      else if (norm === 'X') dontCares.push(idx);
    });
    if (minterms.length === 0 && dontCares.length === 0) return "F = 0";
    if (minterms.length === 0) return `F = 0 (Σd(${dontCares.join(', ')}))`;
    if (dontCares.length === 0) return `Σm(${minterms.join(', ')})`;
    return `Σm(${minterms.join(', ')}) + Σd(${dontCares.join(', ')})`;
  },

  /**
   * Split sorted row/column indices into contiguous segments with wrap-around flags
   * @param {number[]} indices - Sorted indices (e.g. [0, 3] or [1, 2])
   * @param {number} maxLen - Total rows or columns in the grid
   */
  _getContiguousRuns(indices, maxLen) {
    if (indices.length === 0) return [];
    if (indices.length === maxLen) {
      return [{ start: 0, end: maxLen - 1, wrapStart: false, wrapEnd: false }];
    }
    if (maxLen === 4 && indices.length === 2 && indices[0] === 0 && indices[1] === 3) {
      return [
        { start: 0, end: 0, wrapStart: true, wrapEnd: false },
        { start: 3, end: 3, wrapStart: false, wrapEnd: true }
      ];
    }
    return [{
      start: indices[0],
      end: indices[indices.length - 1],
      wrapStart: false,
      wrapEnd: false
    }];
  },

  /**
   * Build fill and stroke SVG path strings for a rectangular segment with optional open wrap edges
   */
  _buildGroupSegmentPaths(x1, y1, x2, y2, wrapLeft, wrapRight, wrapTop, wrapBottom) {
    const w = Math.max(4, x2 - x1);
    const h = Math.max(4, y2 - y1);
    const r = Math.max(2, Math.min(10, w / 3, h / 3));

    const rTL = (!wrapLeft && !wrapTop) ? r : 0;
    const rTR = (!wrapRight && !wrapTop) ? r : 0;
    const rBR = (!wrapRight && !wrapBottom) ? r : 0;
    const rBL = (!wrapLeft && !wrapBottom) ? r : 0;

    const fillPath = [
      `M ${x1 + rTL} ${y1}`,
      `L ${x2 - rTR} ${y1}`,
      rTR ? `Q ${x2} ${y1} ${x2} ${y1 + rTR}` : '',
      `L ${x2} ${y2 - rBR}`,
      rBR ? `Q ${x2} ${y2} ${x2 - rBR} ${y2}` : '',
      `L ${x1 + rBL} ${y2}`,
      rBL ? `Q ${x1} ${y2} ${x1} ${y2 - rBL}` : '',
      `L ${x1} ${y1 + rTL}`,
      rTL ? `Q ${x1} ${y1} ${x1 + rTL} ${y1}` : '',
      'Z'
    ].filter(Boolean).join(' ');

    const segs = [];
    let penDown = false;

    if (!wrapTop) {
      segs.push(`M ${x1 + rTL} ${y1} L ${x2 - rTR} ${y1}`);
      if (!wrapRight && rTR) segs.push(`Q ${x2} ${y1} ${x2} ${y1 + rTR}`);
      penDown = !wrapRight;
    } else {
      penDown = false;
    }

    if (!wrapRight) {
      if (!penDown) segs.push(`M ${x2} ${y1 + rTR}`);
      segs.push(`L ${x2} ${y2 - rBR}`);
      if (!wrapBottom && rBR) segs.push(`Q ${x2} ${y2} ${x2 - rBR} ${y2}`);
      penDown = !wrapBottom;
    } else {
      penDown = false;
    }

    if (!wrapBottom) {
      if (!penDown) segs.push(`M ${x2 - rBR} ${y2}`);
      segs.push(`L ${x1 + rBL} ${y2}`);
      if (!wrapLeft && rBL) segs.push(`Q ${x1} ${y2} ${x1} ${y2 - rBL}`);
      penDown = !wrapLeft;
    } else {
      penDown = false;
    }

    if (!wrapLeft) {
      if (!penDown) segs.push(`M ${x1} ${y2 - rBL}`);
      segs.push(`L ${x1} ${y1 + rTL}`);
      if (!wrapTop && rTL) segs.push(`Q ${x1} ${y1} ${x1 + rTL} ${y1}`);
    }

    return { fillPath, strokePath: segs.join(' ') };
  },

  /**
   * Draw SVG pairing loops over the rendered K-Map table
   */
  _drawGroupOverlays(stage, layout, groups) {
    const svg = stage?.querySelector('.kmap-groups-svg');
    if (!svg) return;
    if (!groups || groups.length === 0) {
      svg.innerHTML = '';
      return;
    }
    if (typeof stage.getBoundingClientRect !== 'function') return;

    const stageRect = stage.getBoundingClientRect();
    if (!stageRect || stageRect.width === 0 || stageRect.height === 0) return;

    const numRows = layout.grid.length;
    const numCols = layout.grid[0].length;
    const cellRects = new Map();
    stage.querySelectorAll('.kmap-cell').forEach(td => {
      const idx = parseInt(td.getAttribute('data-index'), 10);
      if (typeof td.getBoundingClientRect === 'function') {
        cellRects.set(idx, td.getBoundingClientRect());
      }
    });

    svg.setAttribute('viewBox', `0 0 ${stageRect.width} ${stageRect.height}`);

    const parts = [];
    groups.forEach((group, gIdx) => {
      const cellSet = new Set(group.cells);
      const matchedRows = [];
      for (let r = 0; r < numRows; r++) {
        if (layout.grid[r].some(m => cellSet.has(m))) matchedRows.push(r);
      }
      const matchedCols = [];
      for (let c = 0; c < numCols; c++) {
        if (layout.grid.some(row => cellSet.has(row[c]))) matchedCols.push(c);
      }

      const rowRuns = this._getContiguousRuns(matchedRows, numRows);
      const colRuns = this._getContiguousRuns(matchedCols, numCols);

      const firstRect = cellRects.get(layout.grid[0][0]);
      const maxPad = firstRect ? Math.min(firstRect.width, firstRect.height) * 0.28 : 14;
      const pad = Math.min(maxPad, 4 + (gIdx % 4) * 3.5);

      const segmentEls = [];
      rowRuns.forEach(rRun => {
        colRuns.forEach(cRun => {
          const tlRect = cellRects.get(layout.grid[rRun.start][cRun.start]);
          const brRect = cellRects.get(layout.grid[rRun.end][cRun.end]);
          if (!tlRect || !brRect) return;

          const baseLeft = tlRect.left - stageRect.left;
          const baseTop = tlRect.top - stageRect.top;
          const baseRight = brRect.right - stageRect.left;
          const baseBottom = brRect.bottom - stageRect.top;

          const x1 = cRun.wrapStart ? baseLeft : baseLeft + pad;
          const x2 = cRun.wrapEnd ? baseRight : baseRight - pad;
          const y1 = rRun.wrapStart ? baseTop : baseTop + pad;
          const y2 = rRun.wrapEnd ? baseBottom : baseBottom - pad;

          const { fillPath, strokePath } = this._buildGroupSegmentPaths(
            x1, y1, x2, y2,
            cRun.wrapStart, cRun.wrapEnd, rRun.wrapStart, rRun.wrapEnd
          );

          segmentEls.push(
            `<path d="${fillPath}" fill="${group.color}" fill-opacity="0.12" stroke="none" />`,
            `<path d="${strokePath}" fill="none" stroke="${group.color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />`
          );
        });
      });

      parts.push(`<g class="kmap-group-shape" data-group-index="${gIdx}">${segmentEls.join('')}</g>`);
    });

    svg.innerHTML = parts.join('');
  },

  /**
   * Highlight a specific pairing group on the rendered K-Map grid (pass null to reset)
   */
  highlightGroup(containerId, groupIndex = null) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.querySelectorAll('.kmap-group-shape').forEach(g => {
      const idx = parseInt(g.getAttribute('data-group-index'), 10);
      if (groupIndex === null) {
        g.classList.remove('is-active', 'is-dimmed');
      } else if (idx === groupIndex) {
        g.classList.add('is-active');
        g.classList.remove('is-dimmed');
      } else {
        g.classList.add('is-dimmed');
        g.classList.remove('is-active');
      }
    });
  },

  /**
   * Render Interactive K-Map Grid HTML for 2, 3, or 4 variables
   */
  renderGridHTML(containerId, numVars = 2, cellValues = [], onToggleCallback = null, options = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const total = 1 << numVars;
    while (cellValues.length < total) cellValues.push(0);

    const layout = this.layouts[numVars];
    if (!layout) return;

    const showGroups = options.showGroups !== false;
    const groups = showGroups
      ? (options.groups ?? this.solveDetailed(cellValues, numVars).groups)
      : [];

    const cellGroupColors = new Map();
    groups.forEach(g => {
      g.cells.forEach(m => {
        if (!cellGroupColors.has(m)) cellGroupColors.set(m, []);
        cellGroupColors.get(m).push(g.color);
      });
    });

    const renderCell = (mIdx) => {
      const norm = this.normalizeValue(cellValues[mIdx]);
      const stateClass = norm === 1 ? 'active' : (norm === 'X' ? 'dontcare' : '');
      const valClass = norm === 1 ? 'text-success' : (norm === 'X' ? 'text-warning' : 'text-slate');
      const title = norm === 'X' ? `Don't Care d${mIdx} (X)` : `Minterm m${mIdx} (${norm})`;
      const dots = (cellGroupColors.get(mIdx) || [])
        .map(color => `<span class="kmap-dot" style="background:${color};"></span>`)
        .join('');

      return `
        <td class="kmap-cell ${stateClass}" data-index="${mIdx}" title="${title}">
          <div class="kmap-m-label">m${mIdx}</div>
          <div class="kmap-val-label ${valClass}">${norm}</div>
          ${dots ? `<div class="kmap-cell-dots">${dots}</div>` : ''}
        </td>
      `;
    };

    const html = `
      <div class="kmap-wrapper text-center ${layout.overflowClass}">
        <div class="kmap-grid-stage position-relative d-inline-block">
          <table class="table table-bordered de-table kmap-grid text-center mb-0">
            <thead>
              <tr>
                <th class="kmap-header-cell kmap-corner-cell">${layout.corner}</th>
                ${layout.colLabels.map(cl => `<th class="kmap-header-cell">${cl}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${layout.grid.map((row, rIdx) => `
                <tr>
                  <th class="kmap-header-cell kmap-row-header align-middle">${layout.rowLabels[rIdx]}</th>
                  ${row.map(mIdx => renderCell(mIdx)).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
          ${showGroups ? '<svg class="kmap-groups-svg" aria-hidden="true"></svg>' : ''}
        </div>
      </div>
    `;

    if (container._kmapResizeObserver) {
      container._kmapResizeObserver.disconnect();
      container._kmapResizeObserver = null;
    }

    container.innerHTML = html;

    if (showGroups) {
      const stage = container.querySelector('.kmap-grid-stage');
      if (stage) {
        const redraw = () => this._drawGroupOverlays(stage, layout, groups);
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(redraw);
        } else {
          redraw();
        }
        if (typeof ResizeObserver === 'function') {
          const ro = new ResizeObserver(redraw);
          ro.observe(stage);
          container._kmapResizeObserver = ro;
        }
      }
    }

    const clickMode = options.clickMode ?? 'cycle';

    // Attach click & right-click listeners to all cells
    container.querySelectorAll('.kmap-cell').forEach(cell => {
      cell.addEventListener('click', () => {
        const idx = parseInt(cell.getAttribute('data-index'), 10);
        if (clickMode === 0 || clickMode === 1 || clickMode === 'X') {
          cellValues[idx] = clickMode;
        } else {
          cellValues[idx] = this.nextValue(cellValues[idx]);
        }
        if (onToggleCallback) onToggleCallback(cellValues);
      });

      cell.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const idx = parseInt(cell.getAttribute('data-index'), 10);
        const norm = this.normalizeValue(cellValues[idx]);
        cellValues[idx] = norm === 'X' ? 0 : 'X';
        if (onToggleCallback) onToggleCallback(cellValues);
      });
    });
  },

  /**
   * Render interactive summary chips for the pairings chosen by the solver
   */
  renderGroupsSummaryHTML(summaryContainerId, gridContainerId, groups = []) {
    const summaryEl = document.getElementById(summaryContainerId);
    if (!summaryEl) return;

    if (!groups || groups.length === 0) {
      summaryEl.innerHTML = `<span class="text-secondary small font-mono">No pairings formed (output is constant 0).</span>`;
      return;
    }

    summaryEl.innerHTML = groups.map((g, idx) => {
      const dcSet = new Set(g.dontCareCells || []);
      const cellTags = g.cells.map(m => (dcSet.has(m) ? `d${m}(X)` : `m${m}`)).join(', ');
      return `
        <div class="kmap-pair-chip" data-group-index="${idx}" style="--pair-color: ${g.color};">
          <span class="kmap-pair-swatch" style="background:${g.color};"></span>
          <span class="kmap-pair-type">${g.type}</span>
          <span class="kmap-pair-cells">{ ${cellTags} }</span>
          <span class="kmap-pair-arrow">→</span>
          <span class="kmap-pair-term">${g.label}</span>
        </div>
      `;
    }).join('');

    summaryEl.querySelectorAll('.kmap-pair-chip').forEach(chip => {
      const idx = parseInt(chip.getAttribute('data-group-index'), 10);
      chip.addEventListener('mouseenter', () => this.highlightGroup(gridContainerId, idx));
      chip.addEventListener('mouseleave', () => this.highlightGroup(gridContainerId, null));
    });
  }
};
