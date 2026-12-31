const STORAGE_KEY = 'ielts_academy_state_v1';
const SCHEMA_VERSION = 2;

function createDefaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    profile: {
      displayName: 'Pelajar IELTS',
      track: 'Academic',
      targetBand: '7.0',
      currentLevel: 1,
      dailyMinutes: 30,
      onboarded: false
    },
    settings: {
      theme: 'light',
      fontScale: 'normal'
    },
    ai: {
      enabled: true,
      apiKey: '',
      model: 'gemini-3.5-flash-lite',
      customModel: '',
      responseLang: 'id'
    },
    gamification: {
      xp: 20,
      streak: 0,
      bestStreak: 0,
      lastActiveDate: '',
      unlockedAchievements: ['ach-first-step']
    },
    // Aktivitas harian: { 'YYYY-MM-DD': { xp, seconds } }
    activity: {},
    progress: {
      lessonsCompleted: {},
      vocabSrs: {},
      grammarCompleted: {},
      listeningCompleted: {},
      readingCompleted: {},
      placementResults: {},
      writingSubmissions: {},
      writingDrafts: {},
      speakingPracticed: 0,
      speakingAssessments: {},
      mockResults: []
    }
  };
}

function mergeWithDefaults(parsed) {
  const fresh = createDefaultState();
  const src = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    ...fresh,
    ...src,
    schemaVersion: SCHEMA_VERSION,
    profile: { ...fresh.profile, ...(src.profile || {}) },
    settings: { ...fresh.settings, ...(src.settings || {}) },
    ai: { ...fresh.ai, ...(src.ai || {}) },
    gamification: { ...fresh.gamification, ...(src.gamification || {}) },
    activity: src.activity && typeof src.activity === 'object' ? src.activity : {},
    progress: { ...fresh.progress, ...(src.progress || {}) }
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return mergeWithDefaults(JSON.parse(raw));
  } catch {
    return createDefaultState();
  }
}

let state = loadState();
const listeners = new Set();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
  listeners.forEach(fn => fn(state));
}

export const store = {
  getState() {
    return state;
  },
  update(mutator) {
    mutator(state);
    persist();
  },
  resetProgress({ keepProfile = true, keepAiKey = true } = {}) {
    const fresh = createDefaultState();
    const prevProfile = { ...state.profile };
    const prevSettings = { ...state.settings };
    const prevAi = { ...state.ai };

    state = fresh;
    state.settings = prevSettings;

    if (keepProfile) {
      state.profile = {
        ...prevProfile,
        currentLevel: 1
      };
    }
    if (keepAiKey) {
      state.ai = prevAi;
    }

    persist();
  },
  /** Ekspor seluruh progres sebagai objek (API key tidak ikut diekspor demi keamanan). */
  exportState() {
    const copy = JSON.parse(JSON.stringify(state));
    copy.ai = { ...copy.ai, apiKey: '' };
    return {
      app: 'ielts-academy',
      exportedAt: new Date().toISOString(),
      data: copy
    };
  },
  /** Impor progres dari hasil exportState(). Pengaturan AI/API key perangkat ini dipertahankan. */
  importState(payload) {
    const data = payload && payload.app === 'ielts-academy' ? payload.data : null;
    if (!data || typeof data !== 'object' || !data.profile || !data.progress) {
      throw new Error('Berkas cadangan tidak valid.');
    }
    const prevAi = { ...state.ai };
    state = mergeWithDefaults(data);
    state.ai = prevAi;
    persist();
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
};
