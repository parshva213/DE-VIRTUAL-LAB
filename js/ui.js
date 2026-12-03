/**
 * DE VIRTUAL LAB — UI HELPERS & NOTIFICATION SYSTEM (ui.js)
 * Modern Top Navigation Bar with NavGroups, Profile & Theme Toggle
 * Prefix: de-
 */

import { StorageEngine } from './storage.js';

export const UIEngine = {
  /**
   * Display a floating Toast Notification
   */
  showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'position-fixed bottom-0 end-0 p-3';
      container.style.zIndex = '9999';
      document.body.appendChild(container);
    }

    const typeClasses = {
      success: 'bg-success text-white',
      danger: 'bg-danger text-white',
      warning: 'bg-warning text-dark',
      info: 'bg-primary text-white'
    };

    const toastEl = document.createElement('div');
    toastEl.className = `toast align-items-center ${typeClasses[type] || typeClasses.info} border-0 show`;
    toastEl.setAttribute('role', 'alert');
    toastEl.setAttribute('aria-live', 'assertive');
    toastEl.setAttribute('aria-atomic', 'true');

    toastEl.innerHTML = `
      <div class="d-flex">
        <div class="toast-body font-mono">
          <i class="bi bi-info-circle me-2"></i> ${message}
        </div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
      </div>
    `;

    container.appendChild(toastEl);
    setTimeout(() => {
      toastEl.classList.remove('show');
      setTimeout(() => toastEl.remove(), 300);
    }, 3000);
  },

  /**
   * Resolve navigation links across HTTP and file:// protocols
   */
  getLink(section, page) {
    const isFile = window.location.protocol === 'file:';
    const currentPath = window.location.pathname.replace(/\\/g, '/');

    if (!section || section === 'home') {
      if (!isFile) return '/';
      if (currentPath.includes('/basic/learn/') || currentPath.includes('/basic/minimization/')) return '../../index.html';
      if (currentPath.includes('/lab/') || currentPath.includes('/combinational/') || currentPath.includes('/sequential/')) return '../index.html';
      return 'index.html';
    }

    if (section === 'basic') {
      if (!isFile) return `/basic/${page}`;
      if (currentPath.includes('/basic/learn/')) {
        return page.startsWith('learn/') ? `${page.split('/')[1]}.html` : `../${page}.html`;
      }
      if (currentPath.includes('/basic/minimization/')) {
        return page.startsWith('minimization/') ? `${page.split('/')[1]}.html` : `../${page}.html`;
      }
    }

    if (section === 'lab') {
      if (!isFile) return `/lab/${page}`;
      if (currentPath.includes('/lab/')) return `${page}.html`;
      if (currentPath.includes('/basic/learn/') || currentPath.includes('/basic/minimization/')) return `../../lab/${page}.html`;
      return `lab/${page}.html`;
    }

    if (section === 'root') {
      if (!isFile) return `/${page}`;
      if (currentPath.includes('/basic/learn/') || currentPath.includes('/basic/minimization/')) return `../../${page}.html`;
      if (currentPath.includes('/lab/')) return `../${page}.html`;
      return `${page}.html`;
    }

    return !isFile ? `/${section}/${page}` : `${section}/${page}.html`;
  },

  /**
   * Render dynamic Top Navigation Bar with groups:
   * 1. Brand logo & name (redirects to home)
   * 2. Basic (Learn: Hub, Quiz | Minimization: Boolean Function, K-map, Truth Table)
   * 3. Combinational
   * 4. Sequential
   * 5. Lab (Simulator, Hardware Connection)
   * Theme Toggle & Profile
   */
  renderNavbar(activePage = 'home') {
    const navbarMount = document.getElementById('navbar-mount');
    if (!navbarMount) return;

    const isFile = window.location.protocol === 'file:';
    
    // Determine path depth if opened via file://
    const currentPath = window.location.pathname.replace(/\\/g, '/');
    let assetBase = '/assets';
    if (isFile) {
      if (currentPath.includes('/basic/learn/') || currentPath.includes('/basic/minimization/')) {
        assetBase = '../../../assets';
      } else if (currentPath.includes('/lab/') || currentPath.includes('/combinational/') || currentPath.includes('/sequential/')) {
        assetBase = '../../assets';
      } else {
        assetBase = '../assets';
      }
    }

    const getLink = (section, page) => this.getLink(section, page);

    const isBasicActive = ['hub', 'quiz', 'boolean', 'kmap', 'truth-table', 'learn'].includes(activePage);
    const isLabActive = ['gates', 'simulator', 'hardware'].includes(activePage);
    const isManageActive = ['users', 'universities', 'qa-management'].includes(activePage);

    // User authentication state for profile header
    const currentUser = StorageEngine.getUser();
    const isLoggedIn = Boolean(currentUser);
    const normalizedRole = isLoggedIn ? String(currentUser.role || '').trim().toLowerCase() : '';
    const isAdmin = normalizedRole === 'admin';
    const canManageUsers = ['admin', 'hod', 'instructor'].includes(normalizedRole);
    const userRole = isLoggedIn ? (currentUser.role || 'DE Student') : 'Visitor';
    const userName = isLoggedIn ? (currentUser.name || currentUser.username || 'Student') : 'Visitor';
    const userRollNo = (isLoggedIn && currentUser.rollNo) ? `Roll #${currentUser.rollNo}` : '';
    const userProgressObj = isLoggedIn ? StorageEngine.getUserProgress() : null;
    const progressPercent = isLoggedIn
      ? Math.min(100, Math.max(10, Math.round(((userProgressObj?.labsCompleted || 0) * 15) + ((userProgressObj?.quizzesTaken || 0) * 10) + 20)))
      : 0;

    navbarMount.innerHTML = `
      <header class="de-header" id="de-header">
        <div class="de-nav-container">
          
          <!-- ── 1st: Left Side Brand Logo & Name (Redirects to Home) ── -->
          <a class="de-brand" href="${getLink('home')}">
            <div class="de-brand-logo-wrap">
              <img src="${assetBase}/icons/logo1.png" onerror="this.onerror=null; this.src='/assets/icons/logo1.png';" alt="DE Virtual Lab Logo" class="de-brand-logo">
            </div>
            <div class="de-brand-text">
            <span class="de-brand-title">DIGITAL ELECTRONICS</span>
              <span class="de-brand-badge">DE VIRTUAL LAB</span>
            </div>
          </a>

          <!-- ── Center: Desktop Navigation Groups ── -->
          <ul class="de-nav-menu">
            
            <!-- ── 2nd: Basic (Learn + Minimization Groups) ── -->
            <li class="de-nav-item de-has-dropdown" id="nav-item-basic">
              <a class="de-nav-link ${isBasicActive ? 'active' : ''}" href="javascript:void(0)" id="nav-trigger-basic" role="button" aria-expanded="false">
                <i class="bi bi-layers-fill"></i> Basic <i class="bi bi-chevron-down de-caret"></i>
              </a>
              <div class="de-dropdown-menu de-dropdown-menu--multi" id="dropdown-basic">
                
                <!-- Group 1: Learn -->
                <div class="de-dropdown-group">
                  <div class="de-dropdown-group-title">
                    <i class="bi bi-book-half"></i> Learn
                  </div>

                  <a class="de-dropdown-item ${activePage === 'hub' || activePage === 'learn' ? 'active' : ''}" href="${getLink('basic', 'learn/hub')}">
                    <div class="de-dropdown-icon de-icon-cyan"><i class="bi bi-compass"></i></div>
                    <div class="de-dropdown-content">
                      <span class="de-dropdown-title">Hub</span>
                      <span class="de-dropdown-desc">Concepts, theory, and digital logic tutorials</span>
                    </div>
                  </a>

                  <a class="de-dropdown-item ${activePage === 'quiz' || activePage === 'qa' ? 'active' : ''}" href="${getLink('basic', 'learn/quiz')}">
                    <div class="de-dropdown-icon de-icon-green"><i class="bi bi-patch-question-fill"></i></div>
                    <div class="de-dropdown-content">
                      <span class="de-dropdown-title">Quiz</span>
                      <span class="de-dropdown-desc">Self assessment quiz with instant feedback</span>
                    </div>
                  </a>
                </div>

                <!-- Group 2: Minimization -->
                <div class="de-dropdown-group">
                  <div class="de-dropdown-group-title">
                    <i class="bi bi-diagram-2"></i> Minimization
                  </div>

                  <a class="de-dropdown-item ${activePage === 'boolean' ? 'active' : ''}" href="${getLink('basic', 'minimization/boolean')}">
                    <div class="de-dropdown-icon de-icon-amber"><i class="bi bi-calculator"></i></div>
                    <div class="de-dropdown-content">
                      <span class="de-dropdown-title">Boolean Function</span>
                      <span class="de-dropdown-desc">Canonical SOP (Σm), POS, and theorem simplification</span>
                    </div>
                  </a>

                  <a class="de-dropdown-item ${activePage === 'kmap' ? 'active' : ''}" href="${getLink('basic', 'minimization/kmap')}">
                    <div class="de-dropdown-icon de-icon-purple"><i class="bi bi-grid-3x3"></i></div>
                    <div class="de-dropdown-content">
                      <span class="de-dropdown-title">K-map</span>
                      <span class="de-dropdown-desc">2, 3 & 4-variable interactive cell toggle minimizer</span>
                    </div>
                  </a>

                  <a class="de-dropdown-item ${activePage === 'truth-table' ? 'active' : ''}" href="${getLink('basic', 'minimization/truth-table')}">
                    <div class="de-dropdown-icon de-icon-cyan"><i class="bi bi-table"></i></div>
                    <div class="de-dropdown-content">
                      <span class="de-dropdown-title">Truth Table</span>
                      <span class="de-dropdown-desc">Auto-generate 2^n row truth tables with CSV export</span>
                    </div>
                  </a>
                </div>

              </div>
            </li>

            <!-- ── 3rd: Combinational (Items given afterwards) ── -->
            <li class="de-nav-item de-has-dropdown" id="nav-item-combinational">
              <a class="de-nav-link ${activePage === 'combinational' ? 'active' : ''}" href="javascript:void(0)" id="nav-trigger-combinational" role="button" aria-expanded="false">
                <i class="bi bi-diagram-3-fill"></i> Combinational <i class="bi bi-chevron-down de-caret"></i>
              </a>
              <div class="de-dropdown-menu" id="dropdown-combinational">
                <div class="de-dropdown-header">Combinational Circuits</div>
                <div class="de-dropdown-placeholder-box">
                  <i class="bi bi-gear-wide-connected text-info fs-4 d-block mb-2"></i>
                  <p class="fw-semibold text-white mb-1">Combinational Modules</p>
                  <p class="small text-secondary mb-2">Adders, Subtractors, MUX, DEMUX, Encoders & Decoders</p>
                  <span class="badge de-badge-cyan font-mono">Configuring Modules</span>
                </div>
              </div>
            </li>

            <!-- ── 4th: Sequential (Items given afterwards) ── -->
            <li class="de-nav-item de-has-dropdown" id="nav-item-sequential">
              <a class="de-nav-link ${activePage === 'sequential' ? 'active' : ''}" href="javascript:void(0)" id="nav-trigger-sequential" role="button" aria-expanded="false">
                <i class="bi bi-arrow-repeat"></i> Sequential <i class="bi bi-chevron-down de-caret"></i>
              </a>
              <div class="de-dropdown-menu" id="dropdown-sequential">
                <div class="de-dropdown-header">Sequential Circuits</div>
                <div class="de-dropdown-placeholder-box">
                  <i class="bi bi-clock-history text-info fs-4 d-block mb-2"></i>
                  <p class="fw-semibold text-white mb-1">Sequential Modules</p>
                  <p class="small text-secondary mb-2">Latches, Flip-Flops, Shift Registers & Synchronous Counters</p>
                  <span class="badge de-badge-cyan font-mono">Configuring Modules</span>
                </div>
              </div>
            </li>

            <!-- ── 5th: Lab (Gates, Simulator & Hardware) ── -->
            <li class="de-nav-item de-has-dropdown" id="nav-item-lab">
              <a class="de-nav-link ${isLabActive ? 'active' : ''}" href="javascript:void(0)" id="nav-trigger-lab" role="button" aria-expanded="false">
                <i class="bi bi-flask-fill"></i> Lab <i class="bi bi-chevron-down de-caret"></i>
              </a>
              <div class="de-dropdown-menu" id="dropdown-lab">
                <div class="de-dropdown-header">Virtual & Physical Labs</div>
                
                <a class="de-dropdown-item ${activePage === 'gates' ? 'active' : ''}" href="${getLink('lab', 'gates')}">
                  <div class="de-dropdown-icon de-icon-cyan"><i class="bi bi-cpu-fill"></i></div>
                  <div class="de-dropdown-content">
                    <span class="de-dropdown-title">Gates</span>
                    <span class="de-dropdown-desc">Interactive logic gate circuit schematic with live signal propagation</span>
                  </div>
                </a>

                <a class="de-dropdown-item ${activePage === 'simulator' ? 'active' : ''}" href="${getLink('lab', 'simulator')}">
                  <div class="de-dropdown-icon de-icon-purple"><i class="bi bi-sliders"></i></div>
                  <div class="de-dropdown-content">
                    <span class="de-dropdown-title">Simulator</span>
                    <span class="de-dropdown-desc">Interactive breadboard circuit builder and drag-and-drop workspace</span>
                  </div>
                </a>

                <a class="de-dropdown-item ${activePage === 'hardware' ? 'active' : ''}" href="${getLink('lab', 'hardware')}">
                  <div class="de-dropdown-icon de-icon-green"><i class="bi bi-usb-symbol"></i></div>
                  <div class="de-dropdown-content">
                    <span class="de-dropdown-title">Hardware</span>
                    <span class="de-dropdown-desc">Microcontroller serial console, pin monitors & hardware interface</span>
                  </div>
                </a>
              </div>
            </li>

            <!-- ── 6th: Manage (Admin / HOD / Instructor) ── -->
            <li class="de-nav-item de-has-dropdown ${canManageUsers ? '' : 'd-none'}" id="nav-item-manage">
              <a class="de-nav-link ${isManageActive ? 'active' : ''}" href="javascript:void(0)" id="nav-trigger-manage" role="button" aria-expanded="false">
                <i class="bi bi-shield-lock-fill"></i> Manage <i class="bi bi-chevron-down de-caret"></i>
              </a>
              <div class="de-dropdown-menu" id="dropdown-manage">
                <div class="de-dropdown-header">Management</div>

                <a class="de-dropdown-item ${activePage === 'users' ? 'active' : ''}" id="nav-manage-users" href="${getLink('root', 'users')}">
                  <div class="de-dropdown-icon de-icon-cyan"><i class="bi bi-people-fill"></i></div>
                  <div class="de-dropdown-content">
                    <span class="de-dropdown-title">Users</span>
                    <span class="de-dropdown-desc">Manage user accounts within your role scope</span>
                  </div>
                </a>

                <a class="de-dropdown-item ${activePage === 'universities' ? 'active' : ''} ${isAdmin ? '' : 'd-none'}" id="nav-manage-universities" href="${getLink('root', 'universities')}">
                  <div class="de-dropdown-icon de-icon-purple"><i class="bi bi-building-fill"></i></div>
                  <div class="de-dropdown-content">
                    <span class="de-dropdown-title">Universities</span>
                    <span class="de-dropdown-desc">Create universities and toggle university active status</span>
                  </div>
                </a>

                <a class="de-dropdown-item ${activePage === 'qa-management' ? 'active' : ''} ${isAdmin ? '' : 'd-none'}" id="nav-manage-qa" href="${getLink('root', 'qa-management')}">
                  <div class="de-dropdown-icon de-icon-amber"><i class="bi bi-chat-square-text-fill"></i></div>
                  <div class="de-dropdown-content">
                    <span class="de-dropdown-title">QA Management</span>
                    <span class="de-dropdown-desc">Manage forum questions, replies, and moderation reports</span>
                  </div>
                </a>
              </div>
            </li>

          </ul>

          <!-- ── Right: Theme Toggle & Profile ── -->
          <div class="de-nav-actions">
            
            <!-- Theme Toggle Component -->
            <div class="de-theme-wrapper" id="de-theme-wrapper">
              <button type="button" class="de-theme-trigger" id="theme-trigger-btn" aria-label="Toggle Theme" title="Theme Mode">
                <i id="theme-indicator-icon" class="bi bi-moon-stars-fill"></i>
              </button>
              
              <div class="de-theme-panel" id="theme-panel">
                <div class="de-dropdown-header">Select Appearance</div>
                <button type="button" class="de-theme-option" data-theme-btn="dark">
                  <span><i class="bi bi-moon-stars-fill text-info"></i> Cyber Dark</span>
                  <i class="bi bi-check2 de-theme-check"></i>
                </button>
                <button type="button" class="de-theme-option" data-theme-btn="light">
                  <span><i class="bi bi-sun-fill text-warning"></i> Clean Light</span>
                  <i class="bi bi-check2 de-theme-check"></i>
                </button>
                <button type="button" class="de-theme-option" data-theme-btn="auto">
                  <span><i class="bi bi-circle-half text-secondary"></i> System Auto</span>
                  <i class="bi bi-check2 de-theme-check"></i>
                </button>
              </div>
            </div>

            <!-- Profile Dropdown Component -->
            <div class="de-profile-wrapper" id="de-profile-wrapper">
              <button type="button" class="de-profile-btn" id="de-profile-btn" aria-label="User Profile" aria-expanded="false">
                <div class="de-avatar-container">
                  <img src="${assetBase}/icons/profile_avatar.png" onerror="this.onerror=null; this.src='/assets/icons/profile_avatar.png';" alt="Avatar" class="de-avatar-img">
                  <span class="de-avatar-status" title="Status: ${isLoggedIn ? 'Online' : 'Visitor'}"></span>
                </div>
                <span class="de-profile-name">${isLoggedIn ? userName : 'Visitor'}</span>
                <i class="bi bi-chevron-down de-caret"></i>
              </button>

              <div class="de-profile-panel" id="de-profile-panel">
                <!-- Profile Header -->
                <div class="de-profile-card-header">
                  <img src="${assetBase}/icons/profile_avatar.png" onerror="this.onerror=null; this.src='/assets/icons/profile_avatar.png';" alt="Profile" class="de-profile-card-avatar">
                  <div class="de-profile-card-info">
                    ${isLoggedIn ? `
                      <span class="de-profile-card-name">${userName}</span>
                      <span class="de-profile-card-role">${userRole}${userRollNo ? ' • ' + userRollNo : ''}</span>
                    ` : `
                      <span class="de-profile-card-role text-info fw-bold">Visitor</span>
                    `}
                  </div>
                </div>

                <!-- Progress Metric -->
                <div class="de-profile-progress-bar">
                  <div class="de-progress-label">
                    <span>Curriculum Progress</span>
                    <span class="text-info font-mono">${progressPercent}%</span>
                  </div>
                  <div class="de-progress-track">
                    <div class="de-progress-fill" style="width: ${progressPercent}%;"></div>
                  </div>
                </div>

                <!-- Profile Menu Links -->
                <ul class="de-profile-menu" id="de-profile-menu-items">
                  ${isLoggedIn ? `
                    <li>
                      <a href="${getLink('root', 'progress')}" class="de-profile-menu-link">
                        <i class="bi bi-graph-up-arrow"></i> My Progress & Badges
                      </a>
                    </li>
                    <li>
                      <a href="${getLink('root', 'experiments')}" class="de-profile-menu-link">
                        <i class="bi bi-journal-check"></i> Lab Manual Experiments
                      </a>
                    </li>
                    <li>
                      <a href="${getLink('basic', 'learn/quiz')}" class="de-profile-menu-link">
                        <i class="bi bi-patch-question-fill"></i> Self Assessment Quiz
                      </a>
                    </li>
                    <li>
                      <a href="${getLink('lab', 'hardware')}" class="de-profile-menu-link">
                        <i class="bi bi-usb-plug-fill"></i> Hardware Device Link
                      </a>
                    </li>
                    <li class="de-profile-divider"></li>
                    <li>
                      <a href="javascript:void(0)" id="de-profile-signout-btn" class="de-profile-menu-link de-profile-signout">
                        <i class="bi bi-box-arrow-right"></i> Sign Out
                      </a>
                    </li>
                  ` : `
                    <li>
                      <a href="${getLink('root', 'login')}" class="de-profile-menu-link">
                        <i class="bi bi-box-arrow-in-right"></i> Sign In
                      </a>
                    </li>
                  `}
                </ul>
              </div>
            </div>

            <!-- Mobile Hamburger Toggle Button -->
            <button type="button" class="de-hamburger" id="de-hamburger" aria-label="Toggle Navigation Menu">
              <i class="bi bi-list"></i>
            </button>

          </div>
        </div>
      </header>

      <!-- ── Mobile Slide-out Drawer & Overlay ── -->
      <div class="de-mobile-overlay" id="de-mobile-overlay"></div>
      
      <div class="de-mobile-drawer" id="de-mobile-drawer">
        <div class="de-mobile-header">
          <div class="d-flex align-items-center gap-2">
            <img src="${assetBase}/icons/logo1.png" onerror="this.onerror=null; this.src='/assets/icons/logo1.png';" alt="Logo" style="width: 28px; height: 28px; object-fit: contain;">
            <span class="fw-bold text-white small">DE VIRTUAL LAB</span>
          </div>
          <button type="button" class="de-mobile-close" id="de-mobile-close" aria-label="Close menu">
            <i class="bi bi-x-lg"></i>
          </button>
        </div>

        <nav class="de-mobile-nav">
          <!-- Home -->
          <a class="de-mobile-link ${activePage === 'home' ? 'active' : ''}" href="${getLink('home')}">
            <i class="bi bi-house-door text-info"></i> Home
          </a>

          <!-- Basic Accordion -->
          <button type="button" class="de-mobile-accordion-toggle" id="de-mobile-basic-toggle">
            <span class="d-flex align-items-center gap-2">
              <i class="bi bi-layers-fill text-info"></i> Basic
            </span>
            <i class="bi bi-chevron-down de-caret"></i>
          </button>
          
          <div class="de-mobile-subnav" id="de-mobile-basic-subnav">
            <div class="de-mobile-section-title">Learn</div>
            <a class="de-mobile-sublink ${activePage.includes('hub') ? 'active' : ''}" href="${getLink('basic', 'learn/hub')}">
              <i class="bi bi-compass text-cyan"></i> Hub
            </a>
            <a class="de-mobile-sublink ${activePage.includes('quiz') ? 'active' : ''}" href="${getLink('basic', 'learn/quiz')}">
              <i class="bi bi-patch-question-fill text-green"></i> Quiz
            </a>

            <div class="de-mobile-section-title mt-2">Minimization</div>
            <a class="de-mobile-sublink ${activePage.includes('boolean') ? 'active' : ''}" href="${getLink('basic', 'minimization/boolean')}">
              <i class="bi bi-calculator text-warning"></i> Boolean Function
            </a>
            <a class="de-mobile-sublink ${activePage.includes('kmap') ? 'active' : ''}" href="${getLink('basic', 'minimization/kmap')}">
              <i class="bi bi-grid-3x3 text-purple"></i> K-map
            </a>
            <a class="de-mobile-sublink ${activePage.includes('truth-table') ? 'active' : ''}" href="${getLink('basic', 'minimization/truth-table')}">
              <i class="bi bi-table text-cyan"></i> Truth Table
            </a>
          </div>

          <!-- Combinational Accordion -->
          <button type="button" class="de-mobile-accordion-toggle" id="de-mobile-comb-toggle">
            <span class="d-flex align-items-center gap-2">
              <i class="bi bi-diagram-3-fill text-info"></i> Combinational
            </span>
            <i class="bi bi-chevron-down de-caret"></i>
          </button>
          <div class="de-mobile-subnav" id="de-mobile-comb-subnav">
            <span class="small text-secondary px-3 py-2">Adders, MUX, DEMUX, Decoders (Coming Soon)</span>
          </div>

          <!-- Sequential Accordion -->
          <button type="button" class="de-mobile-accordion-toggle" id="de-mobile-seq-toggle">
            <span class="d-flex align-items-center gap-2">
              <i class="bi bi-arrow-repeat text-info"></i> Sequential
            </span>
            <i class="bi bi-chevron-down de-caret"></i>
          </button>
          <div class="de-mobile-subnav" id="de-mobile-seq-subnav">
            <span class="small text-secondary px-3 py-2">Latches, Flip-Flops, Counters, Registers (Coming Soon)</span>
          </div>

          <!-- Lab Accordion -->
          <button type="button" class="de-mobile-accordion-toggle" id="de-mobile-lab-toggle">
            <span class="d-flex align-items-center gap-2">
              <i class="bi bi-flask-fill text-info"></i> Lab
            </span>
            <i class="bi bi-chevron-down de-caret"></i>
          </button>
          <div class="de-mobile-subnav" id="de-mobile-lab-subnav">
            <a class="de-mobile-sublink ${activePage.includes('gates') ? 'active' : ''}" href="${getLink('lab', 'gates')}">
              <i class="bi bi-cpu-fill text-cyan"></i> Gates
            </a>
            <a class="de-mobile-sublink ${activePage.includes('simulator') ? 'active' : ''}" href="${getLink('lab', 'simulator')}">
              <i class="bi bi-sliders text-purple"></i> Simulator
            </a>
            <a class="de-mobile-sublink ${activePage.includes('hardware') ? 'active' : ''}" href="${getLink('lab', 'hardware')}">
              <i class="bi bi-usb-symbol text-green"></i> Hardware
            </a>
          </div>

          <a class="de-mobile-link ${activePage === 'progress' ? 'active' : ''}" href="${getLink('root', 'progress')}">
            <i class="bi bi-graph-up-arrow text-info"></i> My Progress & Badges
          </a>

          <!-- Manage Accordion (Admin / HOD / Instructor) -->
          <div id="de-mobile-manage-section" class="${canManageUsers ? '' : 'd-none'}">
            <button type="button" class="de-mobile-accordion-toggle" id="de-mobile-manage-toggle">
              <span class="d-flex align-items-center gap-2">
                <i class="bi bi-shield-lock-fill text-info"></i> Manage
              </span>
              <i class="bi bi-chevron-down de-caret"></i>
            </button>
            <div class="de-mobile-subnav" id="de-mobile-manage-subnav">
              <a class="de-mobile-sublink ${activePage === 'users' ? 'active' : ''}" id="de-mobile-manage-users" href="${getLink('root', 'users')}">
                <i class="bi bi-people-fill text-cyan"></i> Users
              </a>
              <a class="de-mobile-sublink ${activePage === 'universities' ? 'active' : ''} ${isAdmin ? '' : 'd-none'}" id="de-mobile-manage-universities" href="${getLink('root', 'universities')}">
                <i class="bi bi-building-fill text-purple"></i> Universities
              </a>
              <a class="de-mobile-sublink ${activePage === 'qa-management' ? 'active' : ''} ${isAdmin ? '' : 'd-none'}" id="de-mobile-manage-qa" href="${getLink('root', 'qa-management')}">
                <i class="bi bi-chat-square-text-fill text-warning"></i> QA Management
              </a>
            </div>
          </div>
        </nav>

        <div class="de-mobile-footer">
          <!-- Mobile Theme Switcher Row -->
          <div class="d-flex align-items-center justify-content-between p-2 rounded" style="background: rgba(255,255,255,0.05); border: 1px solid var(--glass-border);">
            <span class="small text-secondary fw-semibold">Appearance</span>
            <div class="d-flex gap-1">
              <button class="btn btn-sm btn-outline-info rounded-pill px-2 py-1" data-theme-btn="dark" title="Dark">
                <i class="bi bi-moon-stars-fill"></i>
              </button>
              <button class="btn btn-sm btn-outline-warning rounded-pill px-2 py-1" data-theme-btn="light" title="Light">
                <i class="bi bi-sun-fill"></i>
              </button>
              <button class="btn btn-sm btn-outline-secondary rounded-pill px-2 py-1" data-theme-btn="auto" title="Auto">
                <i class="bi bi-circle-half"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Wire up all event handlers
    this._initNavbarEvents();
  },

  /**
   * Setup all navbar interaction events:
   * - Scroll detection for elevated navbar style
   * - Dropdown menus (Basic, Combinational, Sequential, Lab)
   * - Theme toggle panel & theme button changes
   * - Profile card dropdown
   * - Mobile slide-out drawer & overlay
   */
  _initNavbarEvents() {
    // 1. Scroll shadow
    const header = document.getElementById('de-header');
    if (header) {
      window.addEventListener('scroll', () => {
        if (window.scrollY > 20) {
          header.classList.add('de-scrolled');
        } else {
          header.classList.remove('de-scrolled');
        }
      }, { passive: true });
    }

    // 2. Dropdowns setup (Basic, Combinational, Sequential, Lab, Manage)
    const dropdownConfigs = [
      { item: 'nav-item-basic', trigger: 'nav-trigger-basic' },
      { item: 'nav-item-combinational', trigger: 'nav-trigger-combinational' },
      { item: 'nav-item-sequential', trigger: 'nav-trigger-sequential' },
      { item: 'nav-item-lab', trigger: 'nav-trigger-lab' },
      { item: 'nav-item-manage', trigger: 'nav-trigger-manage' }
    ];

    const themeWrapper = document.getElementById('de-theme-wrapper');
    const themeTrigger = document.getElementById('theme-trigger-btn');
    const profileWrapper = document.getElementById('de-profile-wrapper');
    const profileBtn = document.getElementById('de-profile-btn');

    function closeAllDropdowns(exceptItem = null) {
      dropdownConfigs.forEach(cfg => {
        const el = document.getElementById(cfg.item);
        if (el && el !== exceptItem) {
          el.classList.remove('show');
          const trg = document.getElementById(cfg.trigger);
          if (trg) trg.setAttribute('aria-expanded', 'false');
        }
      });
      if (themeWrapper && themeWrapper !== exceptItem) themeWrapper.classList.remove('show');
      if (profileWrapper && profileWrapper !== exceptItem) {
        profileWrapper.classList.remove('show');
        if (profileBtn) profileBtn.setAttribute('aria-expanded', 'false');
      }
    }

    dropdownConfigs.forEach(cfg => {
      const el = document.getElementById(cfg.item);
      const trg = document.getElementById(cfg.trigger);
      if (el && trg) {
        trg.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const willOpen = !el.classList.contains('show');
          closeAllDropdowns(willOpen ? el : null);
          el.classList.toggle('show', willOpen);
          trg.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        });
      }
    });

    // 3. Theme Toggle Dropdown
    if (themeWrapper && themeTrigger) {
      themeTrigger.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const willOpen = !themeWrapper.classList.contains('show');
        closeAllDropdowns(willOpen ? themeWrapper : null);
        themeWrapper.classList.toggle('show', willOpen);
      });
    }

    // 4. Profile Dropdown
    if (profileWrapper && profileBtn) {
      profileBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const willOpen = !profileWrapper.classList.contains('show');
        closeAllDropdowns(willOpen ? profileWrapper : null);
        profileWrapper.classList.toggle('show', willOpen);
        profileBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });
    }

    const getLink = (section, page) => this.getLink(section, page);

    // Sign out button handler
    const attachSignoutListener = () => {
      const btn = document.getElementById('de-profile-signout-btn');
      if (btn) {
        btn.onclick = async (e) => {
          e.preventDefault();
          await StorageEngine.logout();
          window.location.href = getLink('root', 'login');
        };
      }
    };
    attachSignoutListener();

    // Verify auth status with backend API and sync profile menu & Manage section
    StorageEngine.checkAuthAPI().then(({ authenticated, user }) => {
      const roleNow = (authenticated && user) ? String(user.role || '').trim().toLowerCase() : '';
      const isAdminNow = roleNow === 'admin';
      const canManageNow = ['admin', 'hod', 'instructor'].includes(roleNow);

      const manageNavItem = document.getElementById('nav-item-manage');
      const mobileManageSection = document.getElementById('de-mobile-manage-section');
      if (manageNavItem) manageNavItem.classList.toggle('d-none', !canManageNow);
      if (mobileManageSection) mobileManageSection.classList.toggle('d-none', !canManageNow);

      document.getElementById('nav-manage-universities')?.classList.toggle('d-none', !isAdminNow);
      document.getElementById('nav-manage-qa')?.classList.toggle('d-none', !isAdminNow);
      document.getElementById('de-mobile-manage-universities')?.classList.toggle('d-none', !isAdminNow);
      document.getElementById('de-mobile-manage-qa')?.classList.toggle('d-none', !isAdminNow);

      const menuList = document.getElementById('de-profile-menu-items');
      const profileName = document.querySelector('.de-profile-name');
      const cardInfo = document.querySelector('.de-profile-card-info');
      const progressLabel = document.querySelector('.de-profile-progress-bar .de-progress-label .text-info');
      const progressFill = document.querySelector('.de-profile-progress-bar .de-progress-fill');
      const avatarStatus = document.querySelector('.de-avatar-status');

      if (authenticated && user) {
        if (profileName) profileName.textContent = user.name || user.username || 'Student';
        if (avatarStatus) avatarStatus.title = 'Status: Online';
        if (cardInfo) {
          const roleDisplay = user.role || 'DE Student';
          const rollDisplay = user.rollNo ? ` • Roll #${user.rollNo}` : '';
          cardInfo.innerHTML = `
            <span class="de-profile-card-name">${user.name || user.username}</span>
            <span class="de-profile-card-role">${roleDisplay}${rollDisplay}</span>
          `;
        }
        if (progressLabel && progressFill) {
          const prog = StorageEngine.getUserProgress();
          const pct = Math.min(100, Math.max(10, Math.round(((prog?.labsCompleted || 0) * 15) + ((prog?.quizzesTaken || 0) * 10) + 20)));
          progressLabel.textContent = `${pct}%`;
          progressFill.style.width = `${pct}%`;
        }
        if (menuList) {
          menuList.innerHTML = `
            <li>
              <a href="${getLink('root', 'progress')}" class="de-profile-menu-link">
                <i class="bi bi-graph-up-arrow"></i> My Progress & Badges
              </a>
            </li>
            <li>
              <a href="${getLink('root', 'experiments')}" class="de-profile-menu-link">
                <i class="bi bi-journal-check"></i> Lab Manual Experiments
              </a>
            </li>
            <li>
              <a href="${getLink('basic', 'learn/quiz')}" class="de-profile-menu-link">
                <i class="bi bi-patch-question-fill"></i> Self Assessment Quiz
              </a>
            </li>
            <li>
              <a href="${getLink('lab', 'hardware')}" class="de-profile-menu-link">
                <i class="bi bi-usb-plug-fill"></i> Hardware Device Link
              </a>
            </li>
            <li class="de-profile-divider"></li>
            <li>
              <a href="javascript:void(0)" id="de-profile-signout-btn" class="de-profile-menu-link de-profile-signout">
                <i class="bi bi-box-arrow-right"></i> Sign Out
              </a>
            </li>
          `;
          attachSignoutListener();
        }
      } else {
        if (profileName) profileName.textContent = 'Visitor';
        if (avatarStatus) avatarStatus.title = 'Status: Visitor';
        if (cardInfo) {
          cardInfo.innerHTML = `<span class="de-profile-card-role text-info fw-bold">Visitor</span>`;
        }
        if (progressLabel && progressFill) {
          progressLabel.textContent = '0%';
          progressFill.style.width = '0%';
        }
        if (menuList) {
          menuList.innerHTML = `
            <li>
              <a href="${getLink('root', 'login')}" class="de-profile-menu-link">
                <i class="bi bi-box-arrow-in-right"></i> Sign In
              </a>
            </li>
          `;
        }
      }
    });

    // Close on outside click
    document.addEventListener('click', () => {
      closeAllDropdowns();
    });

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllDropdowns();
        closeMobileDrawer();
      }
    });

    // Prevent clicks inside panels from bubbling to document
    document.querySelectorAll('.de-dropdown-menu, .de-theme-panel, .de-profile-panel').forEach(panel => {
      panel.addEventListener('click', (e) => e.stopPropagation());
    });

    // 5. Connect Theme Buttons
    document.querySelectorAll('[data-theme-btn]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = btn.dataset.themeBtn;
        import('./theme.js').then(({ ThemeEngine }) => {
          ThemeEngine.apply(mode);
        });
        if (themeWrapper) themeWrapper.classList.remove('show');
      });
    });

    // 6. Mobile Drawer Handlers
    const hamburger = document.getElementById('de-hamburger');
    const mobileDrawer = document.getElementById('de-mobile-drawer');
    const mobileOverlay = document.getElementById('de-mobile-overlay');
    const mobileClose = document.getElementById('de-mobile-close');

    function openMobileDrawer() {
      if (mobileDrawer) mobileDrawer.classList.add('show');
      if (mobileOverlay) mobileOverlay.classList.add('show');
      document.body.style.overflow = 'hidden';
    }

    function closeMobileDrawer() {
      if (mobileDrawer) mobileDrawer.classList.remove('show');
      if (mobileOverlay) mobileOverlay.classList.remove('show');
      document.body.style.overflow = '';
    }

    if (hamburger) hamburger.addEventListener('click', openMobileDrawer);
    if (mobileClose) mobileClose.addEventListener('click', closeMobileDrawer);
    if (mobileOverlay) mobileOverlay.addEventListener('click', closeMobileDrawer);

    // Mobile Accordions
    const accordionPairs = [
      { toggle: 'de-mobile-basic-toggle', subnav: 'de-mobile-basic-subnav' },
      { toggle: 'de-mobile-comb-toggle', subnav: 'de-mobile-comb-subnav' },
      { toggle: 'de-mobile-seq-toggle', subnav: 'de-mobile-seq-subnav' },
      { toggle: 'de-mobile-lab-toggle', subnav: 'de-mobile-lab-subnav' },
      { toggle: 'de-mobile-manage-toggle', subnav: 'de-mobile-manage-subnav' }
    ];

    accordionPairs.forEach(pair => {
      const toggle = document.getElementById(pair.toggle);
      const subnav = document.getElementById(pair.subnav);
      if (toggle && subnav) {
        toggle.addEventListener('click', () => {
          toggle.classList.toggle('expanded');
          subnav.classList.toggle('show');
        });
      }
    });
  },

  /**
   * Render dynamic global Footer if empty
   */
  renderFooter() {
    const footerMount = document.getElementById('footer-mount');
    if (!footerMount) return;

    footerMount.innerHTML = `
      <footer class="de-footer">
        <div class="container px-2">
          <div class="d-flex flex-column">
            <div class="d-flex flex-column flex-md-row justify-content-between align-items-start gap-4">
              <div class="flex-grow-1 w-md-25 w-100">
                <h5 class="d-flex align-items-center gap-2">
                  <i class="bi bi-cpu-fill text-info"></i> Digital Electronics Virtual Lab
                </h5>
                <p class="small text-secondary">
                  Hardware Input → Digital Circuit Visualization System. Learn logic gates, combinational & sequential circuits visually with hardware synchronization.
                </p>
              </div>
              <div class="flex-grow-1 w-md-25">
                <h5>Course Details</h5>
                <ul class="small">
                  <li><strong>Course:</strong> Digital Electronics (DE)</li>
                  <li><strong>Technologies:</strong> HTML5, CSS3, ES6 JS, SVG, Web Serial API, Flask, jQuery</li>
                </ul>
              </div>
              <div class="flex-grow-1 w-md-25">
                <h5>Contact & Support</h5>
                <ul class="small">
                  <li><strong>Website:</strong> <a href="https://digital-electronics-lab.com" target="_blank" rel="noopener noreferrer">digital-electronics-lab.com</a></li>
                  <li><strong>Email:</strong> <a href="mailto:support@digital-electronics-lab.com">support@digital-electronics-lab.com</a></li>
                </ul>
              </div>  
            </div>

            <div class="d-flex flex-column flex-md-row justify-content-between align-items-center mt-3">
              <div class="flex-grow-1 w-md-25">
                <h5>Supported By</h5>
                <p class="small text-secondary mb-0">Department of Artificial Intelligence & Data Science</p>
                <p class="small text-secondary mb-0">LJ Institute of Engineering & Technology, Ahmedabad, India</p>
              </div>
              <div class="flex-grow-1 w-md-25">
                <h5>Mentored By</h5>
                <p class="small text-secondary mb-0 d-flex align-items-center justify-content-between">
                  <span>Digital Electronics:</span>
                  <a href="https://www.linkedin.com/in/ronak-gadariya-8102882a/" target="_blank" rel="noopener noreferrer" class="w-50">Mr. Ronak Gadariya</a>
                </p>
                <p class="small text-secondary mb-0 d-flex align-items-center justify-content-between">
                  <span>Frontend:</span>
                  <a href="https://www.linkedin.com/in/dhruvi-bhatt-288956288/" target="_blank" rel="noopener noreferrer" class="w-50">Ms. Dhruvi Bhatt</a>
                </p>
                <p class="small text-secondary mb-0 d-flex align-items-center justify-content-between">
                  <span>Backend:</span>
                  <a href="https://www.linkedin.com/in/kavit-shah-a960525b/" target="_blank" rel="noopener noreferrer" class="w-50">Mr. Kavit Shah</a>
                </p>
              </div>
              <div class="flex-grow-1 w-md-25">
                <h5>Created by</h5>
                <p class="small text-secondary mb-0">Digital Electronics Virtual Lab Team</p>
                <p class="small text-secondary mb-0 d-flex align-items-center justify-content-between">
                  <span>Software Engineer:</span>
                  <a href="https://www.linkedin.com/in/parshvashah21/" target="_blank" rel="noopener noreferrer" class="w-50">Mr. Parshva Shah</a>
                </p>
                <p class="small text-secondary mb-0 d-flex align-items-center justify-content-between">
                  <span>Hardware Engineer:</span>
                  <a href="https://www.linkedin.com/in/jeet-ambolikar-b3a025289/" target="_blank" rel="noopener noreferrer" class="w-50">Mr. Jeet Ambolker</a>
                </p>
              </div>
            </div>
          </div>
          <hr class="my-4 border-secondary opacity-25">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-center small text-secondary px-5">
            <div>&copy; 2026 Digital Electronics Virtual Lab Team. All rights reserved.</div>
            <div class="mt-2 mt-md-0">Digital Circuit Visualization Engine v1.0.0</div>
          </div>
        </div>
      </footer>
    `;
  }
};
