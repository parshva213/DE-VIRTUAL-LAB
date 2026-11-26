/**
 * DE VIRTUAL LAB — APP BOOTSTRAPPER (app.js)
 * Global initializations, page detection, header/footer rendering
 */

import { UIEngine } from './ui.js';
// import { StorageEngine } from './storage.js';
import { ThemeEngine } from './theme.js';

// ─── Backend API Base URL (matches current hostname on port 5000) ────────────
export const API_BASE_URL = `${window.location.protocol}//${window.location.hostname}:5000`;
window.API_BASE_URL = API_BASE_URL;

// ─── Apply saved theme IMMEDIATELY (before DOMContentLoaded) ───────────────
// This prevents a flash of the wrong theme on page load.
ThemeEngine.init();

// ─── Detect Active Page Helper ─────────────────────────────────────────────
export function detectActivePage(rawPath = window.location.pathname) {
  const path = (rawPath || '/').toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '') || '/';
  const filename = path.split('/').pop().replace(/\.html$/, '');

  // Handle /login with ?next= param
  if (path.includes('login')) {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    if (next) {
      const target = next.replace(/^\/+/, '').toLowerCase();
      if (['hardware', 'qa', 'quiz'].includes(target)) {
        return target === 'qa' ? 'quiz' : target;
      }
    }
    return 'login';
  }

  // Exact / specific module checks (checked BEFORE folder names like 'learn')
  if (path.includes('simulator')) return 'simulator';
  if (path.includes('hardware')) return 'hardware';
  if (path.includes('truth-table')) return 'truth-table';
  if (path.includes('boolean')) return 'boolean';
  if (path.includes('kmap')) return 'kmap';
  if (path.includes('quiz') || path.includes('qa')) return 'quiz';
  if (path.includes('hub') || filename === 'learn') return 'hub';
  if (path.includes('experiment')) return 'experiments';
  if (path.includes('progress')) return 'progress';
  if (path.includes('combinational')) return 'combinational';
  if (path.includes('sequential')) return 'sequential';

  // Fallbacks for home or learn folder root
  if (path === '' || path === '/' || filename === 'index' || filename === '') return 'home';
  if (path.includes('learn')) return 'hub';

  return 'home';
}

document.addEventListener('DOMContentLoaded', () => {
  // 1. Detect current active page
  const activePage = detectActivePage(window.location.pathname);

  // 2. Render Header & Footer
  UIEngine.renderNavbar(activePage);
  UIEngine.renderFooter();

  // 3. Sync the theme toggle UI to the already-applied saved mode
  const savedMode = ThemeEngine.getSavedMode();
  ThemeEngine._syncUI(savedMode);

  // Also update the label text in the trigger button
  const labelEl = document.getElementById('theme-label-text');
  if (labelEl) {
    const labels = { light: 'Light', dark: 'Dark', auto: 'Auto' };
    labelEl.textContent = labels[savedMode] ?? 'Theme';
  }

  // 4. Log startup
  console.log(`[DE Virtual Lab] Bootstrapped page: ${activePage} | Theme: ${savedMode} → ${ThemeEngine.resolveMode(savedMode)}`);
});
