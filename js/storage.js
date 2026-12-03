
const STORAGE_KEY = 'ielts_academy_state_v1';

const defaultState = {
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
    mockResults: []
  }
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(defaultState);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(defaultState),
      ...parsed,
      profile: { ...defaultState.profile, ...(parsed.profile || {}) },
      settings: { ...defaultState.settings, ...(parsed.settings || {}) },
      ai: { ...defaultState.ai, ...(parsed.ai || {}) },
      gamification: { ...defaultState.gamification, ...(parsed.gamification || {}) },
      progress: { ...defaultState.progress, ...(parsed.progress || {}) }
    };
  } catch {
    return structuredClone(defaultState);
  }
}

let state = loadState();
const listeners = new Set();

export const store = {
  getState() {
    return state;
  },
  update(mutator) {
    mutator(state);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
    listeners.forEach(fn => fn(state));
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
};
