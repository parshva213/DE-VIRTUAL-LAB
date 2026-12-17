/**
 * DE VIRTUAL LAB — STORAGE SYSTEM (storage.js)
 * Manages LocalStorage (Progress, Completed Experiments, Quiz Scores, Settings)
 * & SessionStorage (Simulator State, Active Circuit, Active Experiment)
 */

const STORAGE_KEYS = {
  // LocalStorage Keys
  AUTH_USER: 'de_auth_user',
  USER_PROGRESS: 'de_user_progress',
  COMPLETED_EXPERIMENTS: 'de_completed_experiments',
  QUIZ_SCORES: 'de_quiz_scores',
  SETTINGS: 'de_user_settings',

  // SessionStorage Keys
  SIMULATOR_STATE: 'de_simulator_state',
  ACTIVE_CIRCUIT: 'de_active_circuit',
  ACTIVE_EXPERIMENT: 'de_active_experiment',
  AUTH_CHECK_CACHE: 'de_auth_check_cache'
};

const AUTH_CHECK_TTL_MS = 30 * 60 * 1000; // 30 minutes
let _pendingAuthCheck = null;

export const StorageEngine = {
  // --- AUTH METHODS ---

  getUser() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.AUTH_USER);
      return data ? JSON.parse(data) : null;
    } catch (e) {
      return null;
    }
  },

  isLoggedIn() {
    return Boolean(this.getUser());
  },

  getToken() {
    const user = this.getUser();
    return user ? (user.token || null) : null;
  },

  getAuthHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-Auth-Token'] = token;
    }
    return headers;
  },

  login(userData) {
    if (!userData) return null;
    const token = userData.token || this.getToken();
    const user = {
      id: userData.id,
      username: (userData.username || '').trim(),
      email: (userData.email || '').trim(),
      name: (userData.name || userData.full_name || userData.username || 'Student').trim(),
      rollNo: (userData.rollNo || userData.roll_no || '').trim(),
      role: userData.role || 'student',
      university_id: userData.university_id ?? null,
      is_active: userData.is_active || 'active',
      isUpdate: userData.isUpdate !== undefined ? Boolean(userData.isUpdate) : true,
      avatarUrl: userData.avatar_url || userData.avatarUrl || '/assets/icons/profile_avatar.png',
      token
    };
    localStorage.setItem(STORAGE_KEYS.AUTH_USER, JSON.stringify(user));
    this._setAuthCheckCache(true, user);
    return user;
  },

  _getAuthCheckCache() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEYS.AUTH_CHECK_CACHE);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.expiresAt !== 'number' || Date.now() >= parsed.expiresAt) {
        sessionStorage.removeItem(STORAGE_KEYS.AUTH_CHECK_CACHE);
        return null;
      }
      const localUser = this.getUser();
      if (parsed.authenticated && !localUser) return null;
      if (!parsed.authenticated && localUser) return null;
      return {
        authenticated: Boolean(parsed.authenticated),
        user: parsed.authenticated ? (parsed.user || localUser) : null
      };
    } catch (e) {
      return null;
    }
  },

  _setAuthCheckCache(authenticated, user) {
    try {
      sessionStorage.setItem(
        STORAGE_KEYS.AUTH_CHECK_CACHE,
        JSON.stringify({
          authenticated: Boolean(authenticated),
          user: authenticated ? user : null,
          expiresAt: Date.now() + AUTH_CHECK_TTL_MS
        })
      );
    } catch (e) {
      // Ignore sessionStorage errors (e.g. private browsing restrictions)
    }
  },

  _clearAuthCheckCache() {
    _pendingAuthCheck = null;
    try {
      sessionStorage.removeItem(STORAGE_KEYS.AUTH_CHECK_CACHE);
    } catch (e) {
      // Ignore sessionStorage errors
    }
  },

  async logout() {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        credentials: 'include'
      });
    } catch (err) {
      console.warn('Backend logout call error:', err);
    }
    localStorage.removeItem(STORAGE_KEYS.AUTH_USER);
    this._clearAuthCheckCache();
  },

  /**
   * Query the /api/auth/check endpoint to verify if device is logged in.
   * Caches the verified session state in sessionStorage for 30 minutes
   * so the API is not called repeatedly on every page navigation.
   */
  async checkAuthAPI(forceRefresh = false) {
    if (!forceRefresh) {
      const cached = this._getAuthCheckCache();
      if (cached) {
        return cached;
      }
      if (_pendingAuthCheck) {
        return _pendingAuthCheck;
      }
    }

    const runCheck = async () => {
      try {
        const res = await fetch('/api/auth/check', {
          method: 'GET',
          headers: this.getAuthHeaders(),
          credentials: 'include'
        });
        if (res.ok) {
          const data = await res.json();
          if (data.authenticated && data.user) {
            const updated = this.login({ ...data.user, token: this.getToken() });
            return { authenticated: true, user: updated };
          } else {
            localStorage.removeItem(STORAGE_KEYS.AUTH_USER);
            this._setAuthCheckCache(false, null);
            return { authenticated: false, user: null };
          }
        }
      } catch (err) {
        console.warn('Auth check API unavailable:', err);
      }
      // Fallback to local storage if API is temporarily unreachable
      const local = this.getUser();
      return { authenticated: Boolean(local), user: local };
    };

    _pendingAuthCheck = runCheck().finally(() => {
      _pendingAuthCheck = null;
    });
    return _pendingAuthCheck;
  },

  // --- LOCAL STORAGE METHODS ---

  /**
   * Get user overall progress object
   */
  getUserProgress() {
    const defaultProgress = {
      labsCompleted: 0,
      quizzesTaken: 0,
      totalScore: 0,
      badges: [],
      lastActive: new Date().toISOString()
    };
    try {
      const data = localStorage.getItem(STORAGE_KEYS.USER_PROGRESS);
      return data ? JSON.parse(data) : defaultProgress;
    } catch (e) {
      console.warn('LocalStorage access failed:', e);
      return defaultProgress;
    }
  },

  /**
   * Save user progress object
   */
  saveUserProgress(progress) {
    try {
      localStorage.setItem(STORAGE_KEYS.USER_PROGRESS, JSON.stringify(progress));
    } catch (e) {
      console.error('Failed to save user progress:', e);
    }
  },

  /**
   * Get array of completed experiment IDs
   */
  getCompletedExperiments() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.COMPLETED_EXPERIMENTS);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  /**
   * Mark experiment as completed
   */
  markExperimentCompleted(expId, score = 100) {
    const completed = this.getCompletedExperiments();
    if (!completed.includes(expId)) {
      completed.push(expId);
      localStorage.setItem(STORAGE_KEYS.COMPLETED_EXPERIMENTS, JSON.stringify(completed));
    }

    // Update overall progress
    const progress = this.getUserProgress();
    progress.labsCompleted = completed.length;
    progress.lastActive = new Date().toISOString();
    this.saveUserProgress(progress);
  },

  /**
   * Get Quiz Scores history
   */
  getQuizScores() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.QUIZ_SCORES);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  /**
   * Save a new quiz result
   */
  saveQuizScore(scoreResult) {
    const scores = this.getQuizScores();
    scores.push({
      ...scoreResult,
      date: new Date().toISOString()
    });
    localStorage.setItem(STORAGE_KEYS.QUIZ_SCORES, JSON.stringify(scores));

    // Update progress
    const progress = this.getUserProgress();
    progress.quizzesTaken = scores.length;
    progress.totalScore += scoreResult.score || 0;
    this.saveUserProgress(progress);
  },

  // --- SESSION STORAGE METHODS ---

  /**
   * Get temporary simulator state from SessionStorage
   */
  getSimulatorState() {
    const defaultState = {
      inputs: { A: 0, B: 0, C: 0, D: 0 },
      selectedGate: 'AND',
      output: 0
    };
    try {
      const data = sessionStorage.getItem(STORAGE_KEYS.SIMULATOR_STATE);
      return data ? JSON.parse(data) : defaultState;
    } catch (e) {
      return defaultState;
    }
  },

  /**
   * Save current simulator state to SessionStorage
   */
  saveSimulatorState(state) {
    try {
      sessionStorage.setItem(STORAGE_KEYS.SIMULATOR_STATE, JSON.stringify(state));
    } catch (e) {
      console.warn('SessionStorage failed:', e);
    }
  },

  /**
   * Clear all user storage reset
   */
  clearAll() {
    localStorage.removeItem(STORAGE_KEYS.USER_PROGRESS);
    localStorage.removeItem(STORAGE_KEYS.COMPLETED_EXPERIMENTS);
    localStorage.removeItem(STORAGE_KEYS.QUIZ_SCORES);
    sessionStorage.clear();
  }
};
