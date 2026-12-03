const STORAGE_KEY = 'ielts_academy_state_v1';

function createDefaultState() {
  return {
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
      streak: 1,
      lastActiveDate: new Date().toISOString().slice(0, 10),
      unlockedAchievements: ['ach-first-step']
    },
    progress: {
      lessonsCompleted: {},
      vocabSrs: {},
      grammarCompleted: {},
      listeningCompleted: {},
      readingCompleted: {},
      writingSubmissions: {},
      speakingPracticed: 0,
      speakingAssessments: {},
      mockResults: []
    }
  };
}

function loadState() {
  const fresh = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw);
    return {
      ...fresh,
      ...parsed,
      profile: { ...fresh.profile, ...(parsed.profile || {}) },
      settings: { ...fresh.settings, ...(parsed.settings || {}) },
      ai: { ...fresh.ai, ...(parsed.ai || {}) },
      gamification: { ...fresh.gamification, ...(parsed.gamification || {}) },
      progress: { ...fresh.progress, ...(parsed.progress || {}) }
    };
  } catch {
    return fresh;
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
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
};
