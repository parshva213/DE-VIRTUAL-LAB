/**
 * DE VIRTUAL LAB — KARNAUGH MAP (K-MAP) SOLVER (kmap.js)
 * Interactive 2, 3, 4 Variable Karnaugh Map grid generator & minimal SOP solver
 * Supports 2-Var (4 cells), 3-Var (8 cells), and 4-Var (16 cells)
 */

export const KMapEngine = {
  grayCode: [0, 1, 3, 2],

  /**
   * Generalized Quine-McCluskey minimal SOP solver for 2, 3, and 4 variables
   * @param {number[]} cellValues - Array of 0/1 values of length 2^numVars
   * @param {number} numVars - 2, 3, or 4
   * @returns {string} Minimal simplified expression (e.g. "Y = A'B + C'D")
   */
  solve(cellValues = [], numVars = 2) {
    const totalCells = 1 << numVars;
    const cells = Array.from({ length: totalCells }, (_, i) => cellValues[i] ? 1 : 0);
    const activeMinterms = [];
    cells.forEach((val, idx) => {
      if (val === 1) activeMinterms.push(idx);
    });

    if (activeMinterms.length === 0) return "Y = 0";
    if (activeMinterms.length === totalCells) return "Y = 1";

    const varNames = ['A', 'B', 'C', 'D'].slice(0, numVars);
    const toBin = (num) => num.toString(2).padStart(numVars, '0');

    // Terms map: term string -> Set of original minterms covered
    let currentTerms = new Map();
    activeMinterms.forEach(m => {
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

    // Find minimal cover
    const piList = Array.from(primeImplicants.entries()).map(([term, mSet]) => ({
      term,
      minterms: mSet
    }));

    const uncovered = new Set(activeMinterms);
    const chosenPIs = [];

    // 1. Essential Prime Implicants
    activeMinterms.forEach(m => {
      const covering = piList.filter(pi => pi.minterms.has(m));
      if (covering.length === 1) {
        const epi = covering[0];
        if (!chosenPIs.includes(epi)) {
          chosenPIs.push(epi);
          epi.minterms.forEach(c => uncovered.delete(c));
        }
      }
    });

    // 2. Greedy cover for remaining minterms
    while (uncovered.size > 0) {
      const remainingPIs = piList.filter(pi => !chosenPIs.includes(pi));
      if (remainingPIs.length === 0) break;

      remainingPIs.sort((a, b) => {
        const countA = Array.from(a.minterms).filter(m => uncovered.has(m)).length;
        const countB = Array.from(b.minterms).filter(m => uncovered.has(m)).length;
        if (countB !== countA) return countB - countA;
        const dashesA = (a.term.match(/-/g) || []).length;
        const dashesB = (b.term.match(/-/g) || []).length;
        return dashesB - dashesA;
      });

      const best = remainingPIs[0];
      chosenPIs.push(best);
      best.minterms.forEach(m => uncovered.delete(m));
    }

    // Convert terms to Boolean notation
    const termStrings = chosenPIs.map(({ term }) => {
      let s = '';
      for (let i = 0; i < numVars; i++) {
        if (term[i] === '1') s += varNames[i];
        else if (term[i] === '0') s += varNames[i] + "'";
      }
      return s || '1';
    });

    termStrings.sort();
    return "Y = " + termStrings.join(" + ");
  },

  /**
   * Backward-compatible 2-variable solver
   */
  solve2Var(cellValues = [0, 0, 0, 0]) {
    return this.solve(cellValues, 2);
  },

  /**
   * Get minterm list formatted as Σm(...)
   */
  getMintermNotation(cellValues = []) {
    const list = [];
    cellValues.forEach((val, idx) => {
      if (val === 1) list.push(idx);
    });
    if (list.length === 0) return "F = 0";
    return `Σm(${list.join(', ')})`;
  },

  /**
   * Render Interactive K-Map Grid HTML for 2, 3, or 4 variables
   */
  renderGridHTML(containerId, numVars = 2, cellValues = [], onToggleCallback = null) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const total = 1 << numVars;
    while (cellValues.length < total) cellValues.push(0);

    let html = '';

    if (numVars === 2) {
      // 2x2 grid (A vertical, B horizontal)
      const grid = [
        [0, 1],
        [2, 3]
      ];
      const rowLabels = ["A' = 0", "A = 1"];
      const colLabels = ["B' = 0", "B = 1"];

      html = `
        <div class="kmap-wrapper text-center">
          <table class="table table-bordered de-table kmap-grid text-center mx-auto" style="max-width: 360px;">
            <thead>
              <tr>
                <th class="kmap-header-cell">A \\ B</th>
                ${colLabels.map(cl => `<th class="kmap-header-cell">${cl}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${grid.map((row, rIdx) => `
                <tr>
                  <th class="kmap-header-cell align-middle">${rowLabels[rIdx]}</th>
                  ${row.map(mIdx => `
                    <td class="kmap-cell ${cellValues[mIdx] ? 'active' : ''}" data-index="${mIdx}" title="Minterm m${mIdx}">
                      <div class="kmap-m-label">m${mIdx}</div>
                      <div class="kmap-val-label ${cellValues[mIdx] ? 'text-success' : 'text-slate'}">${cellValues[mIdx]}</div>
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (numVars === 3) {
      // 2 rows (A=0, A=1) x 4 cols (BC=00, 01, 11, 10)
      const grid = [
        [0, 1, 3, 2],
        [4, 5, 7, 6]
      ];
      const rowLabels = ["A = 0", "A = 1"];
      const colLabels = ["00 (B'C')", "01 (B'C)", "11 (BC)", "10 (BC')"];

      html = `
        <div class="kmap-wrapper text-center overflow-auto">
          <table class="table table-bordered de-table kmap-grid text-center mx-auto" style="max-width: 600px;">
            <thead>
              <tr>
                <th class="kmap-header-cell">A \\ BC</th>
                ${colLabels.map(cl => `<th class="kmap-header-cell">${cl}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${grid.map((row, rIdx) => `
                <tr>
                  <th class="kmap-header-cell align-middle">${rowLabels[rIdx]}</th>
                  ${row.map(mIdx => `
                    <td class="kmap-cell ${cellValues[mIdx] ? 'active' : ''}" data-index="${mIdx}" title="Minterm m${mIdx}">
                      <div class="kmap-m-label">m${mIdx}</div>
                      <div class="kmap-val-label ${cellValues[mIdx] ? 'text-success' : 'text-slate'}">${cellValues[mIdx]}</div>
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (numVars === 4) {
      // 4 rows (AB=00, 01, 11, 10) x 4 cols (CD=00, 01, 11, 10)
      const grid = [
        [0, 1, 3, 2],
        [4, 5, 7, 6],
        [12, 13, 15, 14],
        [8, 9, 11, 10]
      ];
      const rowLabels = ["00 (A'B')", "01 (A'B)", "11 (AB)", "10 (AB')"];
      const colLabels = ["00 (C'D')", "01 (C'D)", "11 (CD)", "10 (CD')"];

      html = `
        <div class="kmap-wrapper text-center overflow-auto">
          <table class="table table-bordered de-table kmap-grid text-center mx-auto" style="max-width: 640px;">
            <thead>
              <tr>
                <th class="kmap-header-cell">AB \\ CD</th>
                ${colLabels.map(cl => `<th class="kmap-header-cell">${cl}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${grid.map((row, rIdx) => `
                <tr>
                  <th class="kmap-header-cell align-middle">${rowLabels[rIdx]}</th>
                  ${row.map(mIdx => `
                    <td class="kmap-cell ${cellValues[mIdx] ? 'active' : ''}" data-index="${mIdx}" title="Minterm m${mIdx}">
                      <div class="kmap-m-label">m${mIdx}</div>
                      <div class="kmap-val-label ${cellValues[mIdx] ? 'text-success' : 'text-slate'}">${cellValues[mIdx]}</div>
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    container.innerHTML = html;

    // Attach click listeners to all cells
    container.querySelectorAll('.kmap-cell').forEach(cell => {
      cell.addEventListener('click', () => {
        const idx = parseInt(cell.getAttribute('data-index'), 10);
        cellValues[idx] = cellValues[idx] === 1 ? 0 : 1;
        if (onToggleCallback) onToggleCallback(cellValues);
      });
    });
  }
};
