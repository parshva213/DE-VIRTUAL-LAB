/**
 * DE VIRTUAL LAB — CEDAR LOGIC GATE ENGINE (cedarGates.js)
 * ANSI/IEEE Standard SVG vector generator & digital logic evaluator
 * Supports 2-input through 8-input gates and Cedar Logic components
 */

export const CedarGates = {
  /**
   * Component categories matching Cedar Logic reference
   */
  categories: [
    { id: 'cat-1', num: 1, name: 'Basic Gates', icon: 'bi-cpu' },
    { id: 'cat-2', num: 2, name: 'Invert & Connect', icon: 'bi-arrow-left-right' },
    { id: 'cat-3', num: 3, name: 'Input and Output', icon: 'bi-toggles' },
    { id: 'cat-4', num: 4, name: 'Decorations', icon: 'bi-bounding-box' },
    { id: 'cat-5', num: 5, name: 'MUX and Decoder', icon: 'bi-diagram-3' },
    { id: 'cat-6', num: 6, name: 'Add & Compare', icon: 'bi-calculator' },
    { id: 'cat-7', num: 7, name: 'Flip Flops', icon: 'bi-clock-history' },
    { id: 'cat-8', num: 8, name: 'Registers', icon: 'bi-memory' },
    { id: 'cat-9', num: 9, name: 'RAM and ROM', icon: 'bi-device-hdd' },
    { id: 'cat-10', num: 10, name: 'Chips', icon: 'bi-motherboard' }
  ],

  /**
   * Calculate height and pin Y offsets based on number of inputs
   */
  getLayout(inputCount = 2) {
    const n = Math.max(1, Math.min(8, inputCount));
    const pinSpacing = 14;
    const bodyHeight = Math.max(48, (n - 1) * pinSpacing + 28);
    const width = 90;
    const centerY = bodyHeight / 2;

    const inputOffsets = [];
    if (n === 1) {
      inputOffsets.push(centerY);
    } else {
      const totalSpan = (n - 1) * pinSpacing;
      const startY = (bodyHeight - totalSpan) / 2;
      for (let i = 0; i < n; i++) {
        inputOffsets.push(startY + i * pinSpacing);
      }
    }

    return {
      width,
      height: bodyHeight,
      centerY,
      inputOffsets,
      outputOffset: centerY
    };
  },

  /**
   * Generate SVG vector markup for any gate or component
   */
  generateSVG(type = 'AND', inputCount = 2, state = {}) {
    const layout = this.getLayout(inputCount);
    const { width, height, centerY, inputOffsets, outputOffset } = layout;

    const strokeColor = 'currentColor';
    const strokeWidth = 2;
    const fillColor = 'none';

    // Lead wires for inputs
    const inputLeads = inputOffsets.map((y, idx) => `
      <line x1="0" y1="${y}" x2="18" y2="${y}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
      <circle cx="0" cy="${y}" r="3.5" class="pin-terminal in-pin" data-pin="in-${idx}" fill="#00e5ff" />
    `).join('');

    let bodyPath = '';
    let outputPinX = width;
    let extraElements = '';

    const topY = 6;
    const bottomY = height - 6;
    const radius = centerY - topY;

    switch (type.toUpperCase()) {
      case 'AND': {
        // Flat back at x=18, straight top/bottom, semicircular front
        bodyPath = `M 18,${topY} L 45,${topY} A ${radius} ${radius} 0 0 1 45,${bottomY} L 18,${bottomY} Z`;
        outputPinX = 45 + radius;
        break;
      }

      case 'NAND': {
        // AND body + bubble at nose
        bodyPath = `M 18,${topY} L 45,${topY} A ${radius} ${radius} 0 0 1 45,${bottomY} L 18,${bottomY} Z`;
        const bubbleX = 45 + radius + 4;
        extraElements += `<circle cx="${bubbleX}" cy="${centerY}" r="4" stroke="${strokeColor}" stroke-width="${strokeWidth}" fill="var(--bg-card, #1e293b)" />`;
        outputPinX = bubbleX + 4;
        break;
      }

      case 'OR': {
        // Curved back at x=18, pointed nose at x=75
        bodyPath = `M 18,${topY} Q 28,${centerY} 18,${bottomY} Q 50,${bottomY} 75,${centerY} Q 50,${topY} 18,${topY} Z`;
        outputPinX = 75;
        break;
      }

      case 'NOR': {
        // OR body + bubble
        bodyPath = `M 18,${topY} Q 28,${centerY} 18,${bottomY} Q 50,${bottomY} 72,${centerY} Q 50,${topY} 18,${topY} Z`;
        const bubbleX = 72 + 4;
        extraElements += `<circle cx="${bubbleX}" cy="${centerY}" r="4" stroke="${strokeColor}" stroke-width="${strokeWidth}" fill="var(--bg-card, #1e293b)" />`;
        outputPinX = bubbleX + 4;
        break;
      }

      case 'XOR': {
        // Dual curved back + pointed nose
        extraElements += `<path d="M 12,${topY} Q 22,${centerY} 12,${bottomY}" stroke="${strokeColor}" stroke-width="${strokeWidth}" fill="none" />`;
        bodyPath = `M 18,${topY} Q 28,${centerY} 18,${bottomY} Q 50,${bottomY} 75,${centerY} Q 50,${topY} 18,${topY} Z`;
        outputPinX = 75;
        break;
      }

      case 'XNOR': {
        // XOR body + bubble
        extraElements += `<path d="M 12,${topY} Q 22,${centerY} 12,${bottomY}" stroke="${strokeColor}" stroke-width="${strokeWidth}" fill="none" />`;
        bodyPath = `M 18,${topY} Q 28,${centerY} 18,${bottomY} Q 50,${bottomY} 72,${centerY} Q 50,${topY} 18,${topY} Z`;
        const bubbleX = 72 + 4;
        extraElements += `<circle cx="${bubbleX}" cy="${centerY}" r="4" stroke="${strokeColor}" stroke-width="${strokeWidth}" fill="var(--bg-card, #1e293b)" />`;
        outputPinX = bubbleX + 4;
        break;
      }

      case 'BUBBLE_AND': {
        // AND gate with inversion bubbles on each input
        bodyPath = `M 24,${topY} L 50,${topY} A ${radius} ${radius} 0 0 1 50,${bottomY} L 24,${bottomY} Z`;
        inputOffsets.forEach(y => {
          extraElements += `<circle cx="20" cy="${y}" r="3.5" stroke="${strokeColor}" stroke-width="${strokeWidth}" fill="var(--bg-card, #1e293b)" />`;
        });
        outputPinX = 50 + radius;
        break;
      }

      case 'BUBBLE_OR': {
        // OR gate with inversion bubbles on each input
        bodyPath = `M 24,${topY} Q 34,${centerY} 24,${bottomY} Q 54,${bottomY} 78,${centerY} Q 54,${topY} 24,${topY} Z`;
        inputOffsets.forEach(y => {
          extraElements += `<circle cx="18" cy="${y}" r="3.5" stroke="${strokeColor}" stroke-width="${strokeWidth}" fill="var(--bg-card, #1e293b)" />`;
        });
        outputPinX = 78;
        break;
      }

      case 'NOT': {
        // Triangle + bubble
        bodyPath = `M 18,${topY + 6} L 54,${centerY} L 18,${bottomY - 6} Z`;
        const bubbleX = 58;
        extraElements += `<circle cx="${bubbleX}" cy="${centerY}" r="4" stroke="${strokeColor}" stroke-width="${strokeWidth}" fill="var(--bg-card, #1e293b)" />`;
        outputPinX = bubbleX + 4;
        break;
      }

      case 'BUFFER': {
        bodyPath = `M 18,${topY + 6} L 58,${centerY} L 18,${bottomY - 6} Z`;
        outputPinX = 58;
        break;
      }

      case 'SWITCH': {
        const val = state.value ? 1 : 0;
        return `
          <svg viewBox="0 0 84 46" width="84" height="46" class="gate-svg-element" xmlns="http://www.w3.org/2000/svg">
            <rect x="12" y="8" width="46" height="30" rx="4" fill="var(--bg-card, #1e293b)" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
            <text x="35" y="28" font-family="JetBrains Mono, monospace" font-size="16" font-weight="800" text-anchor="middle" fill="${val ? '#00c853' : '#94a3b8'}">${val}</text>
            <line x1="58" y1="23" x2="80" y2="23" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
            <circle cx="80" cy="23" r="3.5" class="pin-terminal out-pin" data-pin="out-0" fill="#00c853" />
          </svg>
        `;
      }

      case 'CLOCK': {
        const val = state.value ? 1 : 0;
        return `
          <svg viewBox="0 0 84 46" width="84" height="46" class="gate-svg-element" xmlns="http://www.w3.org/2000/svg">
            <rect x="10" y="8" width="48" height="30" rx="4" fill="var(--bg-card, #1e293b)" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
            <!-- Square wave icon -->
            <path d="M 22,28 L 22,17 L 34,17 L 34,28 L 46,28" stroke="${val ? '#00e5ff' : '#94a3b8'}" stroke-width="2" fill="none" />
            <line x1="58" y1="23" x2="80" y2="23" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
            <circle cx="80" cy="23" r="3.5" class="pin-terminal out-pin" data-pin="out-0" fill="#00c853" />
          </svg>
        `;
      }

      case 'LED': {
        const val = state.value ? 1 : 0;
        return `
          <svg viewBox="0 0 80 46" width="80" height="46" class="gate-svg-element" xmlns="http://www.w3.org/2000/svg">
            <line x1="0" y1="23" x2="22" y2="23" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
            <circle cx="0" cy="23" r="3.5" class="pin-terminal in-pin" data-pin="in-0" fill="#00e5ff" />
            <circle cx="42" cy="23" r="16" fill="${val ? '#00c853' : '#334155'}" stroke="${strokeColor}" stroke-width="${strokeWidth}" style="${val ? 'filter: drop-shadow(0 0 8px #00c853);' : ''}" />
            <circle cx="42" cy="23" r="8" fill="${val ? '#86efac' : '#1e293b'}" />
          </svg>
        `;
      }

      case 'DISPLAY_7SEG': {
        return `
          <svg viewBox="0 0 90 90" width="90" height="90" class="gate-svg-element" xmlns="http://www.w3.org/2000/svg">
            <rect x="15" y="8" width="60" height="74" rx="6" fill="#0a0f1d" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
            <text x="45" y="58" font-family="JetBrains Mono, monospace" font-size="38" font-weight="800" text-anchor="middle" fill="#00e5ff">${state.value !== undefined ? state.value : '0'}</text>
            <circle cx="15" cy="45" r="3.5" class="pin-terminal in-pin" data-pin="in-0" fill="#00e5ff" />
          </svg>
        `;
      }

      default: {
        bodyPath = `M 18,${topY} L 45,${topY} A ${radius} ${radius} 0 0 1 45,${bottomY} L 18,${bottomY} Z`;
        outputPinX = 45 + radius;
      }
    }

    // Output lead wire & terminal pin
    const outputLead = `
      <line x1="${outputPinX}" y1="${outputOffset}" x2="${width}" y2="${outputOffset}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
      <circle cx="${width}" cy="${outputOffset}" r="3.5" class="pin-terminal out-pin" data-pin="out-0" fill="#00c853" />
    `;

    return `
      <svg viewBox="0 0 ${width + 5} ${height}" width="${width + 5}" height="${height}" class="gate-svg-element" xmlns="http://www.w3.org/2000/svg">
        ${inputLeads}
        <path d="${bodyPath}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" />
        ${extraElements}
        ${outputLead}
      </svg>
    `;
  },

  /**
   * Evaluate logic output for any gate given input array [0, 1, ...]
   */
  evaluate(type = 'AND', inputs = [0, 0]) {
    const vals = inputs.map(v => v ? 1 : 0);

    switch (type.toUpperCase()) {
      case 'AND':
        return vals.every(v => v === 1) ? 1 : 0;

      case 'NAND':
        return vals.every(v => v === 1) ? 0 : 1;

      case 'OR':
        return vals.some(v => v === 1) ? 1 : 0;

      case 'NOR':
        return vals.every(v => v === 0) ? 1 : 0;

      case 'XOR': {
        const ones = vals.filter(v => v === 1).length;
        return ones % 2 === 1 ? 1 : 0;
      }

      case 'XNOR': {
        const ones = vals.filter(v => v === 1).length;
        return ones % 2 === 0 ? 1 : 0;
      }

      case 'BUBBLE_AND': {
        // AND with all inverted inputs: (NOT A) AND (NOT B)...
        return vals.every(v => v === 0) ? 1 : 0;
      }

      case 'BUBBLE_OR': {
        // OR with all inverted inputs: (NOT A) OR (NOT B)...
        return vals.some(v => v === 0) ? 1 : 0;
      }

      case 'NOT':
        return vals[0] ? 0 : 1;

      case 'BUFFER':
        return vals[0] ? 1 : 0;

      default:
        return vals.every(v => v === 1) ? 1 : 0;
    }
  }
};
