const STORAGE_KEY = 'ielts_academy_state_v1';
const SCHEMA_VERSION = 3;

function createDefaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: null,
    profile: {
      displayName: 'Pelajar IELTS',
      track: 'Academic',
      targetBand: '7.0',
      currentLevel: 1,
      dailyMinutes: 30,
      examDate: '',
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
      responseLang: 'id',
      autoSpeak: false,
      voiceUri: ''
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
    quests: {
      dailyDate: '',
      daily: [],
      weeklyWeekKey: '',
      weekly: {
        targetXp: 250,
        currentXp: 0,
        rewardXp: 150,
        claimed: false
      }
    },
    progress: {
      lessonsCompleted: {},
      vocabSrs: {},
      vocabBookmarks: {},
      grammarCompleted: {},
      listeningCompleted: {},
      readingCompleted: {},
      placementResults: {},
      writingSubmissions: {},
      writingDrafts: {},
      speakingAssessments: {},
      mockResults: []
    },
    dailyStudy: {
      settings: {
        minutesPerSkill: 20,
        freeMode: false,
        uiLang: 'id',
        reminderEnabled: false,
        reminderTime: '19:30'
      },
      levels: {
        listening: 'B1',
        writing: 'B1',
        reading: 'B1',
        speaking: 'B1'
      },
      skillLevelsNum: {
        listening: 2,
        writing: 2,
        reading: 2,
        speaking: 2
      },
      placementDone: false,
      sessions: {},
      vocabBank: [],
      errorBank: [],
      activeDateKey: ''
    }
  };
}

export function mergeWithDefaults(parsed) {
  const fresh = createDefaultState();
  const src = parsed && typeof parsed === 'object' ? parsed : {};
  const srcQuests = src.quests && typeof src.quests === 'object' ? src.quests : {};
  const srcProgress = src.progress && typeof src.progress === 'object' ? { ...src.progress } : {};

  // Bersihkan field usang dari schema lama
  delete srcProgress.speakingPracticed;

  return {
    ...fresh,
    ...src,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : fresh.updatedAt,
    profile: { ...fresh.profile, ...(src.profile || {}) },
    settings: { ...fresh.settings, ...(src.settings || {}) },
    ai: { ...fresh.ai, ...(src.ai || {}) },
    gamification: { ...fresh.gamification, ...(src.gamification || {}) },
    activity: src.activity && typeof src.activity === 'object' ? src.activity : {},
    quests: {
      ...fresh.quests,
      ...srcQuests,
      daily: Array.isArray(srcQuests.daily) ? srcQuests.daily : fresh.quests.daily,
      weekly: { ...fresh.quests.weekly, ...(srcQuests.weekly || {}) }
    },
    progress: { ...fresh.progress, ...srcProgress },
    dailyStudy: src.dailyStudy && typeof src.dailyStudy === 'object'
      ? {
          ...fresh.dailyStudy,
          ...src.dailyStudy,
          settings: { ...fresh.dailyStudy.settings, ...(src.dailyStudy.settings || {}) },
          levels: { ...fresh.dailyStudy.levels, ...(src.dailyStudy.levels || {}) },
          skillLevelsNum: { ...fresh.dailyStudy.skillLevelsNum, ...(src.dailyStudy.skillLevelsNum || {}) },
          sessions: src.dailyStudy.sessions && typeof src.dailyStudy.sessions === 'object' ? src.dailyStudy.sessions : {},
          vocabBank: Array.isArray(src.dailyStudy.vocabBank) ? src.dailyStudy.vocabBank : [],
          errorBank: Array.isArray(src.dailyStudy.errorBank) ? src.dailyStudy.errorBank : []
        }
      : fresh.dailyStudy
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
  update(mutator, { touchUpdatedAt = true } = {}) {
    mutator(state);
    if (touchUpdatedAt) {
      state.updatedAt = new Date().toISOString();
    }
    persist();
  },
  /**
   * Terapkan state dari cloud secara aman dengan mergeWithDefaults(),
   * sambil mempertahankan pengaturan AI/API key & preferensi tampilan lokal bila cloud kosong.
   */
  applyRemoteState(remoteState, remoteUpdatedAt = null) {
    const prevAiKey = state.ai?.apiKey || '';
    const prevTheme = state.settings?.theme;
    const prevScale = state.settings?.fontScale;

    state = mergeWithDefaults(remoteState);
    state.updatedAt = remoteUpdatedAt || state.updatedAt || new Date().toISOString();
    state.ai = {
      ...state.ai,
      apiKey: prevAiKey
    };
    state.settings = {
      ...state.settings,
      theme: state.settings?.theme || prevTheme || 'light',
      fontScale: state.settings?.fontScale || prevScale || 'normal'
    };
    persist();
  },
  resetProgress({ keepProfile = true, keepAiKey = true } = {}) {
    const fresh = createDefaultState();
    const prevProfile = { ...state.profile };
    const prevSettings = { ...state.settings };
    const prevAi = { ...state.ai };

    state = fresh;
    state.settings = prevSettings;
    state.updatedAt = new Date().toISOString();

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
    state.updatedAt = new Date().toISOString();
    persist();
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
};
