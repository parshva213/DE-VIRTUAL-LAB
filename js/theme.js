/**
 * DE VIRTUAL LAB — THEME ENGINE (theme.js)
 * Manages Light / Dark / Auto theme modes.
 * - Persists preference in localStorage
 * - Applies data-theme attribute on <html>
 * - Respects system preference in Auto mode
 * - Dispatches 'de:themechange' custom event when theme changes
 */

const STORAGE_KEY = 'de-theme-mode';

/** @type {'light' | 'dark' | 'auto'} */
const VALID_MODES = ['light', 'dark', 'auto'];

export const ThemeEngine = {
  /**
   * Get the saved user preference (never 'resolved').
   * @returns {'light'|'dark'|'auto'}
   */
  getSavedMode() {
    const stored = localStorage.getItem(STORAGE_KEY);
    return VALID_MODES.includes(stored) ? stored : 'dark';
  },

  /**
   * Resolve the ACTUAL theme that should be applied,
   * accounting for system preference in Auto mode.
   * @param {'light'|'dark'|'auto'} [mode]
   * @returns {'light'|'dark'}
   */
  resolveMode(mode) {
    const m = mode ?? this.getSavedMode();
    if (m === 'auto') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return m;
  },

  /**
   * Apply a theme mode: saves preference, sets data-theme on <html>,
   * and fires the custom event.
   * @param {'light'|'dark'|'auto'} mode
   */
  apply(mode) {
    if (!VALID_MODES.includes(mode)) return;
    localStorage.setItem(STORAGE_KEY, mode);

    const resolved = this.resolveMode(mode);
    document.documentElement.setAttribute('data-theme', resolved);

    // Keep Bootstrap's data-bs-theme in sync for BS5 components
    document.documentElement.setAttribute('data-bs-theme', resolved);

    // Fire custom event so other modules can react
    document.dispatchEvent(new CustomEvent('de:themechange', {
      detail: { mode, resolved }
    }));

    // Update any theme toggle UI that may be on the page
    this._syncUI(mode);
  },

  /**
   * Initialise on page load: apply saved mode and register system listener.
   */
  init() {
    const saved = this.getSavedMode();
    this.apply(saved);

    // React to OS-level dark/light changes when in Auto mode
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (this.getSavedMode() === 'auto') {
        this.apply('auto');
      }
    });
  },

  /**
   * Sync the visual state of theme toggle buttons / pills.
   * @param {'light'|'dark'|'auto'} mode
   */
  _syncUI(mode) {
    document.querySelectorAll('[data-theme-btn]').forEach(btn => {
      const isActive = btn.dataset.themeBtn === mode;
      btn.classList.toggle('theme-btn--active', isActive);
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    // Update the compact indicator icon in the navbar trigger button
    const indicator = document.getElementById('theme-indicator-icon');
    if (indicator) {
      const icons = { light: 'bi-sun-fill text-warning', dark: 'bi-moon-stars-fill text-info', auto: 'bi-circle-half text-secondary' };
      indicator.className = `bi ${icons[mode] ?? icons.dark}`;
    }
  }
};
