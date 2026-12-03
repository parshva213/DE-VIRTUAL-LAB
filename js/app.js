/**
 * DE VIRTUAL LAB — APP BOOTSTRAPPER (app.js)
 * Global initializations, page detection, header/footer rendering
 */

import { UIEngine } from './ui.js';
import { StorageEngine } from './storage.js';
import { ThemeEngine } from './theme.js';

// ─── Backend API Base URL (matches current hostname on port 5000) ────────────
export const API_BASE_URL = `${window.location.protocol}//${window.location.hostname}:5000`;
window.API_BASE_URL = API_BASE_URL;

// ─── Auth Guard for Protected Frontend Routes ───────────────────────────────
const PROTECTED_ROUTES = new Set([
  'basic/learn/quiz',
  'progress',
  'experiments',
  'lab/hardware',
  'lab/simulator',
  'users',
  'universities',
  'qa-management',
  'complete-profile'
]);

const ADMIN_ROUTES = new Set([
  'universities',
  'qa-management'
]);

const USER_MANAGE_ROUTES = new Set([
  'users'
]);

const ONBOARDING_EXEMPT_ROUTES = new Set([
  'login',
  'signup',
  'complete-profile'
]);

(function enforceAuthGuard() {
  const normalized = (window.location.pathname || '/')
    .toLowerCase()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.html$/, '');

  const isProtected = PROTECTED_ROUTES.has(normalized);
  const isAdminRoute = ADMIN_ROUTES.has(normalized);
  const isUserManageRoute = USER_MANAGE_ROUTES.has(normalized);
  const isExemptFromOnboarding = ONBOARDING_EXEMPT_ROUTES.has(normalized);

  if (isProtected && !StorageEngine.isLoggedIn()) {
    const nextUrl = window.location.pathname + window.location.search;
    window.location.replace(`/login?next=${encodeURIComponent(nextUrl)}`);
    return;
  }

  if (StorageEngine.isLoggedIn()) {
    const localUser = StorageEngine.getUser();
    const localRole = String(localUser?.role || '').trim().toLowerCase();
    if (!isExemptFromOnboarding && localUser && localUser.isUpdate === false) {
      window.location.replace('/complete-profile');
      return;
    }
    if (isAdminRoute && localRole !== 'admin') {
      window.location.replace('/');
      return;
    }
    if (isUserManageRoute && !['admin', 'hod', 'instructor'].includes(localRole)) {
      window.location.replace('/');
      return;
    }

    StorageEngine.checkAuthAPI().then(({ authenticated, user }) => {
      if (!authenticated) {
        if (isProtected) {
          const nextUrl = window.location.pathname + window.location.search;
          window.location.replace(`/login?next=${encodeURIComponent(nextUrl)}`);
        }
        return;
      }
      const verifiedRole = String(user?.role || '').trim().toLowerCase();
      if (!isExemptFromOnboarding && user && user.isUpdate === false) {
        window.location.replace('/complete-profile');
        return;
      }
      if (isAdminRoute && verifiedRole !== 'admin') {
        window.location.replace('/');
        return;
      }
      if (isUserManageRoute && !['admin', 'hod', 'instructor'].includes(verifiedRole)) {
        window.location.replace('/');
      }
    });
  }
})();

// ─── Apply saved theme IMMEDIATELY (before DOMContentLoaded) ───────────────
// This prevents a flash of the wrong theme on page load.
ThemeEngine.init();

// ─── Detect Active Page Helper ─────────────────────────────────────────────
export function detectActivePage(rawPath = window.location.pathname) {
  const path = (rawPath || '/').toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '') || '/';
  const filename = path.split('/').pop().replace(/\.html$/, '');

  // Handle /login, /signup, and /complete-profile
  if (path.includes('complete-profile')) return 'complete-profile';
  if (path.includes('login')) return 'login';
  if (path.includes('signup')) return 'signup';

  // Exact / specific module checks (checked BEFORE folder names like 'learn')
  if (path.includes('qa-management')) return 'qa-management';
  if (path.includes('universities')) return 'universities';
  if (path.includes('users')) return 'users';
  if (path.includes('gates')) return 'gates';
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
  // console.log(`[DE Virtual Lab] Bootstrapped page: ${activePage} | Theme: ${savedMode} → ${ThemeEngine.resolveMode(savedMode)}`);
});


