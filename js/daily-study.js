import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { dateKey, awardXp, bumpActivity } from './gamification.js';
import { aiAssistant } from './ai-assistant.js';
import { APP_CONFIG } from './config.js';
import { getAccessToken } from './supabase-sync.js';

const SKILL_ORDER = ['listening', 'writing', 'reading', 'speaking'];
const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const REVIEW_INTERVALS = [1, 3, 7, 14];
const SKILL_META = {
  listening: { label: 'Listening', icon: '🎧' },
  writing: { label: 'Writing', icon: '✍️' },
  reading: { label: 'Reading', icon: '📖' },
  speaking: { label: 'Speaking', icon: '🎙️' }
};

const SUBTABS = [
  { id: 'dashboard', labelId: 'Dashboard', labelEn: 'Dashboard', icon: '📊' },
  { id: 'listening', labelId: 'Listening', labelEn: 'Listening', icon: '🎧' },
  { id: 'writing', labelId: 'Writing', labelEn: 'Writing', icon: '✍️' },
  { id: 'reading', labelId: 'Reading', labelEn: 'Reading', icon: '📖' },
  { id: 'speaking', labelId: 'Speaking', labelEn: 'Speaking', icon: '🎙️' },
  { id: 'vocab', labelId: 'Vocabulary Bank', labelEn: 'Vocabulary Bank', icon: '📚' },
  { id: 'errors', labelId: 'Review Kesalahan', labelEn: 'Error Bank', icon: '🧩' },
  { id: 'weekly', labelId: 'Evaluasi Mingguan', labelEn: 'Weekly Review', icon: '📈' },
  { id: 'history', labelId: 'Progress & Riwayat', labelEn: 'Progress & History', icon: '🗂️' }
];

// Materi cadangan jika data/daily-content.json gagal dimuat (mis. offline pertama kali)
const FALLBACK_CONTENT = {
  themes: [{
    dayOfWeek: 1,
    themeKey: 'fallback-daily',
    themeTitleId: 'Percakapan Sehari-hari (Cadangan)',
    themeTitleEn: 'Daily Conversation (Fallback)',
    variants: [{
      variantId: 'fb-v1',
      listening: {
        title: 'Quick Daily Check-in',
        durationMin: 20,
        context: 'Fallback conversation used when offline content cannot be fetched.',
        transcript: 'Alex: Good morning! Are you ready for today\'s team meeting?\nNina: Almost ready. I just need five more minutes to print the agenda.',
        questions: [{
          id: 'fb-l1',
          type: 'mcq',
          prompt: 'How many more minutes does Nina need?',
          options: ['Five minutes', 'Ten minutes', 'Twenty minutes', 'One hour'],
          answer: 'Five minutes',
          explanation: 'Nina mengatakan "I just need five more minutes to print the agenda".'
        }]
      },
      writing: {
        title: 'Short Workplace Message',
        durationMin: 20,
        scramble: {
          prompt: 'Susun kalimat berikut:',
          tokens: ['please', 'send', 'me', 'the', 'notes', 'later.'],
          answer: 'Please send me the notes later.',
          explanation: 'Gunakan pola kalimat perintah sopan dengan "Please".'
        },
        translate: {
          promptId: 'Saya akan hadir di rapat pukul sepuluh pagi.',
          sample: 'I will attend the meeting at ten in the morning.',
          keyIdeas: ['attend', 'meeting', 'ten'],
          explanation: 'Gunakan "attend the meeting" untuk hadir rapat secara formal.'
        },
        promptTask: 'Write 50–90 words introducing your daily English study plan.',
        sampleAnswer: 'I study English every evening after dinner. First, I practice listening for twenty minutes, then I write a short paragraph to apply new vocabulary.',
        rubricNote: 'Fokus pada kejelasan ide dan struktur kalimat sederhana yang akurat.'
      },
      reading: {
        title: 'Building a Daily Routine',
        durationMin: 20,
        passage: 'Short daily habits are easier to maintain than intense weekend marathons. Even fifteen minutes of focused listening or reading helps keep vocabulary active in memory.',
        glossary: {
          maintain: 'mempertahankan secara konsisten',
          intense: 'sangat berat / intensif'
        },
        questions: [{
          id: 'fb-r1',
          type: 'mcq',
          skillTag: 'Ide Utama',
          prompt: 'Why are short daily habits recommended?',
          options: [
            'They are easier to maintain consistently',
            'They replace all exams',
            'They require five hours a day',
            'They work only on weekends'
          ],
          answer: 'They are easier to maintain consistently',
          explanation: 'Teks menyebut kebiasaan singkat harian lebih mudah dipertahankan.'
        }],
        summaryPrompt: 'Write one sentence about your favorite daily study habit.'
      },
      speaking: {
        title: 'Your Daily Routine',
        durationMin: 20,
        steps: [
          { stage: 'Warm-up', prompt: 'What is the first thing you usually do in the morning?' },
          { stage: 'Extended', prompt: 'Why is consistency helpful when learning a new language?' }
        ],
        usefulPhrases: ['Usually, I start my day by...', 'In my opinion, consistency helps because...']
      }
    }]
  }]
};

let activeAudioCleanup = null;
let reminderTimer = null;

/** Menghentikan audio TTS/rekaman Belajar Harian (dipanggil router saat pindah menu). */
export function stopDailyAudio() {
  if (typeof activeAudioCleanup === 'function') {
    activeAudioCleanup();
  } else if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

function getDefaultDailyState() {
  return {
    settings: {
      minutesPerSkill: 20,
      freeMode: false,
      uiLang: 'id', // 'id' | 'en'
      reminderEnabled: false,
      reminderTime: '19:30'
    },
    levels: {
      listening: 'B1',
      writing: 'B1',
      reading: 'B1',
      speaking: 'B1'
    },
    placementDone: false,
    sessions: {}, // { 'YYYY-MM-DD': sessionObj }
    vocabBank: [], // [{ id, word, meaning, example, source, intervalIdx, nextReviewDate, createdAt }]
    errorBank: [], // [{ id, skill, prompt, userAnswer, correction, reason, source, intervalIdx, nextReviewDate, createdAt }]
    activeDateKey: ''
  };
}

function ensureDailyState(s) {
  if (!s.dailyStudy || typeof s.dailyStudy !== 'object') {
    s.dailyStudy = getDefaultDailyState();
    return s.dailyStudy;
  }
  const def = getDefaultDailyState();
  s.dailyStudy.settings = { ...def.settings, ...(s.dailyStudy.settings || {}) };
  s.dailyStudy.levels = { ...def.levels, ...(s.dailyStudy.levels || {}) };
  s.dailyStudy.sessions = s.dailyStudy.sessions && typeof s.dailyStudy.sessions === 'object' ? s.dailyStudy.sessions : {};
  s.dailyStudy.vocabBank = Array.isArray(s.dailyStudy.vocabBank) ? s.dailyStudy.vocabBank : [];
  s.dailyStudy.errorBank = Array.isArray(s.dailyStudy.errorBank) ? s.dailyStudy.errorBank : [];
  return s.dailyStudy;
}

function getWeekNumber(d) {
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.floor((d - start) / (7 * 86400000));
}

function addDaysKey(baseDateKey, days) {
  const [y, m, d] = baseDateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return dateKey(dt);
}

function daysBetweenKeys(a, b) {
  if (!a || !b) return 999;
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

const LEVEL_INFO = [
  { level: 0, cefr: 'A1', label: 'Level 0 • A1 (Sangat Dasar / Perkenalan)' },
  { level: 1, cefr: 'A2', label: 'Level 1 • A2 (Dasar / Kalimat Pendek)' },
  { level: 2, cefr: 'B1', label: 'Level 2 • B1 (Menengah Awal)' },
  { level: 3, cefr: 'B1', label: 'Level 3 • B1+ (Menengah)' },
  { level: 4, cefr: 'B2', label: 'Level 4 • B2 (Menengah Atas)' },
  { level: 5, cefr: 'C1', label: 'Level 5 • C1 (Lanjut / Profesional)' },
  { level: 6, cefr: 'C2', label: 'Level 6 • C2 (Sangat Sulit / Akademik)' }
];

function getActivePlacementLevel() {
  const s = store.getState();
  const raw = s.profile?.currentLevel ?? s.dailyStudy?.placementLevel ?? 2;
  return Math.min(6, Math.max(0, Number(raw) || 0));
}

function getSkillLevelNums() {
  const s = store.getState();
  const base = getActivePlacementLevel();
  const saved = s.dailyStudy?.skillLevelsNum || {};
  const clamp = v => (typeof v === 'number' && !Number.isNaN(v)) ? Math.min(6, Math.max(0, Math.round(v))) : base;
  return {
    listening: clamp(saved.listening),
    writing: clamp(saved.writing),
    reading: clamp(saved.reading),
    speaking: clamp(saved.speaking)
  };
}

function computeAutoAdjustSuggestions() {
  const ds = store.getState().dailyStudy || {};
  const sessions = ds.sessions || {};
  const sortedKeys = Object.keys(sessions).sort().reverse();
  const curMap = getSkillLevelNums();
  const suggestions = [];
  for (const sk of ['listening', 'writing', 'reading', 'speaking']) {
    const recent = [];
    for (const dk of sortedKeys) {
      const ses = sessions[dk];
      const sc = ses?.scores?.[sk];
      if (typeof sc === 'number' && !Number.isNaN(sc) && ses?.submitted?.[sk]) {
        recent.push(sc);
        if (recent.length >= 5) break;
      }
    }
    if (recent.length < 3) continue;
    const avg = Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
    const curLv = curMap[sk] ?? 2;
    if (avg >= 80 && curLv < 6) {
      suggestions.push({ skill: sk, direction: 'up', avg, samples: recent.length, from: curLv, to: curLv + 1 });
    } else if (avg < 50 && curLv > 0) {
      suggestions.push({ skill: sk, direction: 'down', avg, samples: recent.length, from: curLv, to: curLv - 1 });
    }
  }
  return suggestions;
}

function skillLevelBadge(session, sk) {
  const lv = session.skillDifficultyLevels?.[sk] ?? session.difficultyLevel ?? 2;
  const info = LEVEL_INFO[lv] || LEVEL_INFO[2];
  return `Lv ${info.level} • ${info.cefr}`;
}

function tierKeyForLevel(lvNum) {
  if (lvNum <= 1) return '0-1';
  if (lvNum >= 6) return '6';
  if (lvNum >= 4) return '4-5';
  return '2-3';
}

function pickFromPoolByDay(pool, dateObj) {
  if (!pool) return null;
  if (Array.isArray(pool)) {
    const dow = dateObj.getDay();
    return pool.find(item => item.dayOfWeek === dow) || pool[dow % pool.length] || pool[0];
  }
  return pool;
}

function pickSkillContent(contentData, dateObj, skillKey, levelNum) {
  const pools = contentData?.adaptivePools || {};
  if (levelNum <= 1 && pools.tier0_1) {
    const p = pickFromPoolByDay(pools.tier0_1, dateObj);
    if (p && p[skillKey]) return { content: p[skillKey], tier: '0-1', themeTitleId: p.themeTitleId, themeTitleEn: p.themeTitleEn, variantId: `${p.variantId}-lv${levelNum}` };
  }
  if (levelNum >= 6 && pools.tier6) {
    const p = pickFromPoolByDay(pools.tier6, dateObj);
    if (p && p[skillKey]) return { content: p[skillKey], tier: '6', themeTitleId: p.themeTitleId, themeTitleEn: p.themeTitleEn, variantId: p.variantId };
  }
  if (levelNum >= 4 && pools.tier4_5) {
    const p = pickFromPoolByDay(pools.tier4_5, dateObj);
    if (p && p[skillKey]) return { content: p[skillKey], tier: '4-5', themeTitleId: p.themeTitleId, themeTitleEn: p.themeTitleEn, variantId: `${p.variantId}-lv${levelNum}` };
  }
  const themes = contentData?.themes?.length ? contentData.themes : FALLBACK_CONTENT.themes;
  const dow = dateObj.getDay();
  const theme = themes.find(t => t.dayOfWeek === dow) || themes[0];
  const variants = theme.variants?.length ? theme.variants : FALLBACK_CONTENT.themes[0].variants;
  const vIdx = getWeekNumber(dateObj) % variants.length;
  const variant = variants[vIdx];
  return { content: variant[skillKey], tier: '2-3', themeTitleId: theme.themeTitleId, themeTitleEn: theme.themeTitleEn, variantId: variant.variantId };
}

function pickPackForDate(contentData, dateObj, levelInput = 2) {
  const skillLevels = (typeof levelInput === 'object' && levelInput !== null)
    ? {
        listening: Math.min(6, Math.max(0, Number(levelInput.listening ?? 2))),
        writing: Math.min(6, Math.max(0, Number(levelInput.writing ?? 2))),
        reading: Math.min(6, Math.max(0, Number(levelInput.reading ?? 2))),
        speaking: Math.min(6, Math.max(0, Number(levelInput.speaking ?? 2)))
      }
    : { listening: levelInput, writing: levelInput, reading: levelInput, speaking: levelInput };

  const picked = {
    listening: pickSkillContent(contentData, dateObj, 'listening', skillLevels.listening),
    writing: pickSkillContent(contentData, dateObj, 'writing', skillLevels.writing),
    reading: pickSkillContent(contentData, dateObj, 'reading', skillLevels.reading),
    speaking: pickSkillContent(contentData, dateObj, 'speaking', skillLevels.speaking)
  };
  const avgLv = Math.round((skillLevels.listening + skillLevels.writing + skillLevels.reading + skillLevels.speaking) / 4);
  const allSame = new Set(Object.values(skillLevels).map(tierKeyForLevel)).size === 1;
  const primary = picked.reading;

  return {
    difficultyLevel: avgLv,
    difficultyTier: allSame ? primary.tier : 'mixed',
    skillDifficultyLevels: skillLevels,
    skillDifficultyTiers: {
      listening: picked.listening.tier,
      writing: picked.writing.tier,
      reading: picked.reading.tier,
      speaking: picked.speaking.tier
    },
    themeKey: allSame ? `adaptive-${primary.tier}` : 'adaptive-mixed',
    themeTitleId: allSame ? primary.themeTitleId : `Adaptif Per-Skill (L${skillLevels.listening}·W${skillLevels.writing}·R${skillLevels.reading}·S${skillLevels.speaking})`,
    themeTitleEn: allSame ? primary.themeTitleEn : `Per-Skill Adaptive (L${skillLevels.listening}·W${skillLevels.writing}·R${skillLevels.reading}·S${skillLevels.speaking})`,
    variantId: allSame ? primary.variantId : `mixed-L${skillLevels.listening}-W${skillLevels.writing}-R${skillLevels.reading}-S${skillLevels.speaking}`,
    listening: picked.listening.content,
    writing: picked.writing.content,
    reading: picked.reading.content,
    speaking: picked.speaking.content
  };
}

function normalizeContentSnapshot(snap) {
  if (!snap || typeof snap !== 'object') return snap;
  if (snap.listening && Array.isArray(snap.listening.questions)) {
    snap.listening.questions = snap.listening.questions.map((q, idx) => ({
      ...q,
      id: q?.id || `l-q${idx + 1}`,
      prompt: q?.prompt || q?.question || q?.text || `Soal Listening ${idx + 1}`,
      options: Array.isArray(q?.options) ? q.options : [],
      answer: q?.answer ?? '',
      explanation: q?.explanation || ''
    }));
  }
  if (snap.reading && Array.isArray(snap.reading.questions)) {
    snap.reading.questions = snap.reading.questions.map((q, idx) => ({
      ...q,
      id: q?.id || `r-q${idx + 1}`,
      prompt: q?.prompt || q?.question || q?.text || `Soal Reading ${idx + 1}`,
      options: Array.isArray(q?.options) ? q.options : [],
      answer: q?.answer ?? '',
      explanation: q?.explanation || ''
    }));
  }
  if (snap.writing && typeof snap.writing === 'object') {
    const sc = snap.writing.scramble;
    if (sc && typeof sc === 'object') {
      sc.prompt = sc.prompt || 'Susun potongan kata berikut menjadi kalimat bahasa Inggris yang tepat:';
      sc.tokens = Array.isArray(sc.tokens) ? sc.tokens : (Array.isArray(sc.parts) ? sc.parts : []);
      sc.explanation = sc.explanation || '';
    }
    const tr = snap.writing.translate;
    if (tr && typeof tr === 'object') {
      tr.promptId = tr.promptId || tr.id || '';
      tr.sample = tr.sample || tr.en || '';
      tr.explanation = tr.explanation || '';
    }
  }
  if (snap.speaking && Array.isArray(snap.speaking.steps)) {
    const defaultStages = ['Pemahaman Singkat', 'Pengembangan Ide', 'Pendapat / Refleksi'];
    snap.speaking.steps = snap.speaking.steps.map((st, idx) => {
      if (typeof st === 'string') {
        return { stage: defaultStages[idx] || `Langkah ${idx + 1}`, prompt: st };
      }
      return {
        stage: st?.stage || defaultStages[idx] || `Langkah ${idx + 1}`,
        prompt: st?.prompt || st?.question || st?.text || ''
      };
    });
  }
  return snap;
}

function getOrCreateTodaySession(contentData) {
  const today = dateKey();
  let session = null;
  store.update(s => {
    const ds = ensureDailyState(s);
    if (!ds.sessions[today]) {
      const skillLv = getSkillLevelNums();
      const pack = pickPackForDate(contentData, new Date(), skillLv);
      ds.sessions[today] = {
        date: today,
        themeKey: pack.themeKey,
        themeTitleId: pack.themeTitleId,
        themeTitleEn: pack.themeTitleEn,
        variantId: pack.variantId,
        difficultyLevel: pack.difficultyLevel,
        difficultyTier: pack.difficultyTier,
        skillDifficultyLevels: pack.skillDifficultyLevels,
        skillDifficultyTiers: pack.skillDifficultyTiers,
        levelsSnapshot: { ...ds.levels },
        contentSnapshot: pack, // Terkunci agar tidak berubah saat tanggal berganti di tengah sesi
        status: {
          listening: 'not_started',
          writing: 'not_started',
          reading: 'not_started',
          speaking: 'not_started'
        },
        scores: {
          listening: null,
          writing: null,
          reading: null,
          speaking: null
        },
        answers: {
          listening: {},
          writing: { scramble: '', translate: '', paragraph: '', aiEvaluation: null },
          reading: { choices: {}, summary: '' },
          speaking: { textResponse: '', transcript: '', aiEvaluation: null, audioAnalyzed: false, stepAnswers: {} }
        },
        submitted: {
          listening: false,
          writing: false,
          reading: false,
          speaking: false
        },
        studySeconds: 0,
        startedAt: Date.now(),
        updatedAt: Date.now()
      };
    }
    if (ds.sessions[today]?.contentSnapshot) {
      normalizeContentSnapshot(ds.sessions[today].contentSnapshot);
    }
    ds.activeDateKey = today;
    session = ds.sessions[today];
  });
  return session;
}

function calcDailyProgress(session) {
  if (!session?.status) return { done: 0, pct: 0 };
  const done = SKILL_ORDER.filter(k => session.status[k] === 'completed').length;
  return { done, pct: Math.round((done / 4) * 100) };
}

function calcStreaks(sessions) {
  const today = dateKey();
  const keys = Object.keys(sessions || {}).sort();
  let fullStreak = 0;
  let activeDays = 0;

  keys.forEach(k => {
    const st = sessions[k]?.status || {};
    if (SKILL_ORDER.some(sk => st[sk] === 'in_progress' || st[sk] === 'completed')) {
      activeDays += 1;
    }
  });

  // Hitung streak tuntas (4/4 skill selesai) mundur dari hari ini atau kemarin
  const isFull = k => {
    const st = sessions?.[k]?.status;
    return st && SKILL_ORDER.every(sk => st[sk] === 'completed');
  };
  let cursor = isFull(today) ? today : addDaysKey(today, -1);
  while (isFull(cursor)) {
    fullStreak += 1;
    cursor = addDaysKey(cursor, -1);
  }
  return { fullStreak, activeDays };
}

function normalizeAns(v) {
  return String(v || '').trim().toLowerCase().replace(/[.,!?;:]+$/g, '').replace(/\s+/g, ' ');
}

function adaptRecommendation(scoresList, currentLevel) {
  const recent = scoresList.filter(n => typeof n === 'number').slice(-3);
  const idx = CEFR_LEVELS.indexOf(currentLevel);
  if (recent.length < 1) return { avg: null, action: 'Pertahankan level saat ini sampai minimal 3 sesi tercatat.', nextLevel: currentLevel };
  const avg = Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
  if (recent.length >= 3 && avg >= 85) {
    const next = idx >= 0 && idx < CEFR_LEVELS.length - 1 ? CEFR_LEVELS[idx + 1] : currentLevel;
    return { avg, action: 'Naikkan tantangan (≥85 rata-rata 3 sesi)', nextLevel: next };
  }
  if (avg < 65) {
    return { avg, action: 'Latihan penguatan (<65)', nextLevel: currentLevel };
  }
  return { avg, action: 'Pertahankan level (65–84)', nextLevel: currentLevel };
}

async function callGeminiJson(promptText, audioBlob = null, audioMimeType = 'audio/webm') {
  const aiCfg = store.getState().ai || {};
  const useProxy = Boolean(APP_CONFIG.USE_GEMINI_PROXY) && !aiCfg.apiKey;
  if (!useProxy && !aiCfg.apiKey) {
    throw new Error('Silakan login atau isi Gemini API Key pribadi di panel ✨ Tanya AI (⚙️).');
  }

  const parts = [{ text: promptText }];
  let audioAttached = false;
  if (audioBlob) {
    const base64 = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onloadend = () => resolve(String(r.result || '').split(',')[1] || '');
      r.onerror = reject;
      r.readAsDataURL(audioBlob);
    });
    if (base64) {
      parts.push({ inlineData: { mimeType: audioMimeType || 'audio/webm', data: base64 } });
      audioAttached = true;
    }
  }

  const modelId = aiAssistant.getEffectiveModel();
  const reqPayload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 1400,
      responseMimeType: 'application/json'
    }
  };

  let targetUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
  let headers = { 'Content-Type': 'application/json', 'x-goog-api-key': aiCfg.apiKey };
  let bodyObj = reqPayload;

  if (useProxy) {
    const accessToken = await getAccessToken();
    if (!accessToken) {
      throw new Error('Silakan login terlebih dahulu untuk menggunakan evaluasi AI server.');
    }
    targetUrl = APP_CONFIG.GEMINI_PROXY_URL;
    headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}` };
    bodyObj = { model: modelId, ...reqPayload };
  }

  const res = await fetch(targetUrl, { method: 'POST', headers, body: JSON.stringify(bodyObj) });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `HTTP ${res.status} dari Gemini API`);
  }
  const raw = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim() || '';
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const parsed = JSON.parse(cleaned);
  return { parsed, audioAttached, modelId };
}

function scheduleReminderCheck() {
  if (reminderTimer) clearInterval(reminderTimer);
  reminderTimer = setInterval(() => {
    const ds = store.getState().dailyStudy;
    if (!ds?.settings?.reminderEnabled || !ds?.settings?.reminderTime) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const today = dateKey(now);
    if (hhmm === ds.settings.reminderTime && ds.settings.lastNotifiedDate !== today) {
      try {
        new Notification('Belajar Harian — IELTS Academy', {
          body: 'Waktunya sesi Belajar Harian Anda (Listening → Writing → Reading → Speaking).'
        });
        store.update(s => {
          ensureDailyState(s).settings.lastNotifiedDate = today;
        });
      } catch {}
    }
  }, 30000);
}


function numLevelToCefr(num) {
  const n = Math.max(0, Math.min(6, Number(num) || 0));
  if (n <= 1) return 'A2';
  if (n === 2) return 'B1';
  if (n === 3) return 'B1+';
  if (n === 4) return 'B2';
  if (n === 5) return 'C1';
  return 'C1+';
}

function getProfileSkillLevelNum(s, sk) {
  const bySkill = s?.profile?.skillLevelsNum?.[sk];
  if (typeof bySkill === 'number') return bySkill;
  return Number(s?.profile?.currentLevel ?? s?.dailyStudy?.placementLevel ?? 2);
}

export function renderDailyStudyView(container, appData) {
  const contentData = appData?.dailyContent?.themes?.length ? appData.dailyContent : FALLBACK_CONTENT;
  let activeTab = 'dashboard';
  let ttsRate = 1.0;
  let ttsStatus = 'idle'; // idle | playing | paused
  let aiBusy = false;
  let readAiBusy = false;
  let readAiError = null;
  let mediaRecorder = null;
  let recChunks = [];
  let recordingStepIdx = null; // null | number
  let aiBusyStep = null; // null | number
  const stepAudioBlobs = {}; // { [stepIdx]: Blob }
  const stepAudioUrls = {}; // { [stepIdx]: objectURL }
  const stepAudioMimes = {}; // { [stepIdx]: string }
  let recognition = null;
  let selectedWordInfo = null;
  let placementModalOpen = false;

  function autoSeedDailyVocab(todayKey) {
    const pool = Array.isArray(appData?.vocabulary) ? appData.vocabulary : [];
    if (!pool.length) return 0;
    let added = 0;
    store.update(s => {
      const ds = ensureDailyState(s);
      if (ds.lastAutoVocabDate === todayKey) return;
      const existing = new Set((ds.vocabBank || []).map(v => String(v.word || '').toLowerCase().trim()));
      const candidates = pool.filter(w => w?.word && !existing.has(String(w.word).toLowerCase().trim()));
      if (!candidates.length) {
        ds.lastAutoVocabDate = todayKey;
        return;
      }
      const seed = Number(String(todayKey).replace(/\D/g, '')) || 1;
      const picks = [];
      const idx1 = (seed * 7) % candidates.length;
      picks.push(candidates[idx1]);
      if (candidates.length > 1) {
        let idx2 = (idx1 + 1 + (seed % (candidates.length - 1))) % candidates.length;
        if (idx2 === idx1) idx2 = (idx1 + 1) % candidates.length;
        picks.push(candidates[idx2]);
      }
      picks.forEach((item, i) => {
        ds.vocabBank.unshift({
          id: `vb-auto-${todayKey}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          word: item.word,
          meaning: item.meaningId || item.definitionEn || '-',
          example: item.example || '',
          source: `Otomatis Harian (${todayKey})`,
          intervalIdx: 0,
          nextReviewDate: todayKey,
          createdAt: Date.now()
        });
        added++;
      });
      ds.lastAutoVocabDate = todayKey;
    });
    return added;
  }

  // Jalankan sinkronisasi otomatis level & kosakata harian saat dibuka
  {
    const stNow = store.getState();
    const dsNow = stNow.dailyStudy;
    if (dsNow?.settings?.autoSyncLevel !== false && stNow.profile) {
      store.update(s => {
        const ds = ensureDailyState(s);
        ds.settings = ds.settings || {};
        if (ds.settings.autoSyncLevel === undefined) ds.settings.autoSyncLevel = true;
        if (ds.settings.autoSyncLevel) {
          SKILL_ORDER.forEach(sk => {
            ds.levels[sk] = numLevelToCefr(getProfileSkillLevelNum(s, sk));
          });
        }
      });
    }
    const newlyAdded = autoSeedDailyVocab(dateKey());
    if (newlyAdded > 0) {
      setTimeout(() => showToast(`✨ +${newlyAdded} kosakata harian otomatis ditambahkan ke Vocabulary Bank!`, 'success'), 350);
    }
  }

  const t = (idText, enText) => {
    const lang = store.getState().dailyStudy?.settings?.uiLang || 'id';
    return lang === 'en' ? enText : idText;
  };

  function stopMedia() {
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    ttsStatus = 'idle';
    if (recognition) {
      try { recognition.stop(); } catch {}
      recognition = null;
    }
    if (mediaRecorder && recordingStepIdx !== null) {
      try { mediaRecorder.stop(); } catch {}
      recordingStepIdx = null;
    }
  }

  activeAudioCleanup = stopMedia;
  scheduleReminderCheck();

  function getSession() {
    return getOrCreateTodaySession(contentData);
  }

  function isSkillUnlocked(session, skill) {
    const freeMode = Boolean(store.getState().dailyStudy?.settings?.freeMode);
    if (freeMode) return true;
    const idx = SKILL_ORDER.indexOf(skill);
    if (idx <= 0) return true;
    return session.status[SKILL_ORDER[idx - 1]] === 'completed';
  }

  function addVocabItem({ word, meaning, example, source }) {
    const clean = String(word || '').trim();
    if (!clean) return false;
    const today = dateKey();
    let added = false;
    store.update(s => {
      const ds = ensureDailyState(s);
      if (ds.vocabBank.some(v => v.word.toLowerCase() === clean.toLowerCase())) return;
      ds.vocabBank.unshift({
        id: `vb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        word: clean,
        meaning: String(meaning || '-').trim(),
        example: String(example || '').trim(),
        source: source || today,
        intervalIdx: 0,
        nextReviewDate: addDaysKey(today, REVIEW_INTERVALS[0]),
        createdAt: Date.now()
      });
      added = true;
    });
    return added;
  }

  function addErrorItem({ skill, prompt, userAnswer, correction, reason, source }) {
    const today = dateKey();
    store.update(s => {
      const ds = ensureDailyState(s);
      const dup = ds.errorBank.some(e => e.prompt === prompt && e.source === source);
      if (dup) return;
      ds.errorBank.unshift({
        id: `eb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        skill,
        prompt,
        userAnswer: userAnswer || '(kosong)',
        correction,
        reason: reason || '',
        source: source || today,
        intervalIdx: 0,
        nextReviewDate: addDaysKey(today, REVIEW_INTERVALS[0]),
        createdAt: Date.now()
      });
    });
  }

  function updateSkillStatus(skill, statusVal, scoreVal = undefined) {
    const today = dateKey();
    store.update(s => {
      const ds = ensureDailyState(s);
      const ses = ds.sessions[today];
      if (!ses) return;
      ses.status[skill] = statusVal;
      if (scoreVal !== undefined) ses.scores[skill] = scoreVal;
      ses.updatedAt = Date.now();
      bumpActivity(s, { seconds: 0 });
    });
  }

  function statusBadge(st) {
    if (st === 'completed') return `<span class="badge-tag" style="color:var(--color-success);border-color:var(--color-success);">${t('Selesai', 'Completed')} ✓</span>`;
    if (st === 'in_progress') return `<span class="badge-tag" style="color:var(--color-warning);border-color:var(--color-warning);">${t('Berlangsung', 'In Progress')}</span>`;
    return `<span class="badge-tag" style="color:var(--color-text-muted);">${t('Belum mulai', 'Not Started')}</span>`;
  }

  function renderSubnav() {
    const ds = store.getState().dailyStudy;
    const dueVocab = (ds?.vocabBank || []).filter(v => v.nextReviewDate <= dateKey()).length;
    const dueErr = (ds?.errorBank || []).filter(e => e.nextReviewDate <= dateKey()).length;
    return `
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px;">
        ${SUBTABS.map(tab => {
          const isActive = activeTab === tab.id;
          const badge = tab.id === 'vocab' && dueVocab ? ` (${dueVocab})` : tab.id === 'errors' && dueErr ? ` (${dueErr})` : '';
          return `
            <button type="button" class="btn ${isActive ? 'btn-primary' : 'btn-secondary'}"
              data-ds-tab="${tab.id}" style="min-height:40px;padding:7px 12px;font-size:0.84rem;">
              ${tab.icon} ${escapeHtml(t(tab.labelId, tab.labelEn))}${badge}
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderDashboardTab(session) {
    const ds = store.getState().dailyStudy;
    const prog = calcDailyProgress(session);
    const { fullStreak, activeDays } = calcStreaks(ds.sessions);
    const mins = ds.settings.minutesPerSkill || 20;
    const totalMins = mins * 4;
    const nextSkill = SKILL_ORDER.find(k => session.status[k] !== 'completed') || 'listening';
    const themeTitle = t(session.themeTitleId, session.themeTitleEn);

    return `
      <div class="hero-banner" style="margin-bottom:16px;">
        <div class="hero-main">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <span style="font-size:0.84rem;opacity:0.9;">📅 ${escapeHtml(session.date)} • ${escapeHtml(session.variantId)}</span>
            ${Object.values(session.completed || {}).some(Boolean) ? `<button id="ds-retry-all-btn" class="btn btn-secondary" type="button" style="min-height:28px;padding:2px 10px;font-size:0.76rem;background:rgba(255,255,255,0.2);color:#fff;border-color:rgba(255,255,255,0.45);">🔁 Ulangi Sesi Hari Ini</button>` : ''}
          </div>
          <h1>${escapeHtml(themeTitle)}</h1>
          <p>${t(
            'Latihan terstruktur harian: Listening → Writing → Reading → Speaking. Anda dapat berhenti kapan saja dan melanjutkan tanpa kehilangan jawaban.',
            'Structured daily practice: Listening → Writing → Reading → Speaking. Pause anytime and resume without losing answers.'
          )}</p>
          <div class="hero-badges">
            <span class="hero-badge">🔥 ${t('Streak Tuntas (4/4)', 'Full Streak (4/4)')}: ${fullStreak}</span>
            <span class="hero-badge">📆 ${t('Hari Aktif', 'Active Days')}: ${activeDays}</span>
            <span class="hero-badge">⏱ ${t('Estimasi', 'Estimate')}: ${totalMins} ${t('menit', 'min')}</span>
          </div>
        </div>
        <div class="hero-focus-panel">
          <div class="hero-focus-head">
            <span>${t('Progress Hari Ini', 'Today\'s Progress')}</span>
            <strong>${prog.pct}%</strong>
          </div>
          <div class="hero-focus-bar"><div class="hero-focus-bar-fill" style="width:${prog.pct}%;background:#34d399;"></div></div>
          <div class="hero-focus-metric">
            <span>${prog.done}/4 ${t('skill selesai', 'skills completed')}</span>
            <span>${mins} ${t('mnt/skill', 'min/skill')}</span>
          </div>
          <button id="ds-continue-btn" class="btn btn-primary" type="button" style="width:100%;background:#ffffff;color:#1e3a8a;">
            ▶ ${prog.done === 4 ? t('Tinjau Sesi Hari Ini', 'Review Today\'s Session') : `${t('Lanjutkan', 'Continue')}: ${SKILL_META[nextSkill].label}`}
          </button>
        </div>
      </div>

      ${(() => {
        const curMap = getSkillLevelNums();
        const sesMap = session.skillDifficultyLevels || {
          listening: typeof session.difficultyLevel === 'number' ? session.difficultyLevel : 2,
          writing: typeof session.difficultyLevel === 'number' ? session.difficultyLevel : 2,
          reading: typeof session.difficultyLevel === 'number' ? session.difficultyLevel : 2,
          speaking: typeof session.difficultyLevel === 'number' ? session.difficultyLevel : 2
        };
        const changed = ['listening', 'writing', 'reading', 'speaking'].some(sk => curMap[sk] !== sesMap[sk]);
        if (!changed) return '';
        const summary = `L${curMap.listening} · W${curMap.writing} · R${curMap.reading} · S${curMap.speaking}`;
        return `
          <div class="card" style="margin-bottom:14px;border-color:var(--color-primary);background:var(--color-primary-soft);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div>
              <strong>🧭 ${t('Level Adaptif Berubah:', 'Adaptive Level Changed:')} ${summary}</strong>
              <div style="font-size:0.84rem;color:var(--color-text-muted);">${t('Sesi hari ini masih memakai level lama. Klik tombol untuk menyesuaikan soal per skill.', 'Today\'s session still uses the previous level. Tap to reload per-skill content.')}</div>
            </div>
            <button id="ds-reload-level-btn" class="btn btn-primary" type="button" style="min-height:40px;">🔄 ${t('Sesuaikan Soal Hari Ini', 'Reload for New Level')}</button>
          </div>
        `;
      })()}
            ${(() => {
        const sugs = computeAutoAdjustSuggestions();
        if (!sugs.length) return '';
        return `
          <div class="card" style="margin-bottom:14px;border-color:var(--color-success, #16a34a);background:rgba(22,163,74,0.08);">
            <strong style="display:block;margin-bottom:6px;">📈 ${t('Saran Penyesuaian Level Otomatis', 'Adaptive Level Suggestion')}</strong>
            <div style="display:grid;gap:8px;">
              ${sugs.map(sg => {
                const label = sg.skill.charAt(0).toUpperCase() + sg.skill.slice(1);
                const dirText = sg.direction === 'up'
                  ? t(`Rata-rata ${sg.avg}% dari ${sg.samples} sesi terakhir — siap naik ke Level ${sg.to}!`, `Avg ${sg.avg}% across last ${sg.samples} sessions — ready for Level ${sg.to}!`)
                  : t(`Rata-rata ${sg.avg}% dari ${sg.samples} sesi terakhir — disarankan turun ke Level ${sg.to} agar pondasi lebih kuat.`, `Avg ${sg.avg}% across last ${sg.samples} sessions — consider Level ${sg.to} to reinforce basics.`);
                const btnLabel = sg.direction === 'up' ? `⬆️ Naikkan ${label} ke Lv ${sg.to}` : `⬇️ Turunkan ${label} ke Lv ${sg.to}`;
                return `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:0.86rem;">
                    <span><strong>${label}</strong> (saat ini Lv ${sg.from}): ${escapeHtml(dirText)}</span>
                    <button type="button" class="btn btn-primary" data-ds-auto-lv="${sg.skill}" data-ds-auto-target="${sg.to}" style="min-height:36px;padding:4px 12px;font-size:0.82rem;">${btnLabel}</button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      })()}
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h3 class="card-title">${t('Urutan Belajar Hari Ini', 'Today\'s Learning Flow')}</h3>
          <label style="display:flex;align-items:center;gap:8px;font-size:0.88rem;cursor:pointer;">
            <input type="checkbox" id="ds-free-mode" ${ds.settings.freeMode ? 'checked' : ''} style="min-height:auto;width:18px;height:18px;" />
            <span>${t('Mode Bebas (buka semua skill)', 'Free Mode (unlock all skills)')}</span>
          </label>
        </div>
        <div class="rubric-grid">
          ${SKILL_ORDER.map((sk, idx) => {
            const unlocked = isSkillUnlocked(session, sk);
            const st = session.status[sk] || 'not_started';
            const sc = session.scores[sk];
            return `
              <div class="rubric-card" style="display:grid;gap:8px;opacity:${unlocked ? '1' : '0.68'};">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>${idx + 1}. ${SKILL_META[sk].icon} ${SKILL_META[sk].label}</strong>
                  ${statusBadge(st)}
                </div>
                <div style="font-size:0.84rem;color:var(--color-text-muted);">
                  Level: <strong>${escapeHtml(ds.levels[sk])}</strong> (perkiraan CEFR) • ±${mins} ${t('menit', 'min')}
                  ${typeof sc === 'number' ? ` • ${t('Skor', 'Score')}: <strong>${sc}%</strong>` : ''}
                </div>
                <button type="button" class="btn ${st === 'completed' ? 'btn-secondary' : 'btn-primary'}"
                  data-ds-open-skill="${sk}" ${unlocked ? '' : 'disabled'} style="width:100%;min-height:42px;">
                  ${!unlocked ? `🔒 ${t('Selesaikan tahap sebelumnya', 'Complete previous step')}` : st === 'completed' ? t('Buka / Tinjau', 'Open / Review') : st === 'in_progress' ? t('Lanjutkan', 'Resume') : t('Mulai', 'Start')}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${t('Pengaturan Belajar Harian', 'Daily Study Settings')}</h3>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;">
          <label style="display:grid;gap:4px;font-size:0.88rem;">
            <strong>${t('Level Semua Skill (Reset Cepat 0–6)', 'All Skills Level (Quick Set 0–6)')}</strong>
            <select id="ds-placement-level-select">
              ${LEVEL_INFO.map(info => `<option value="${info.level}" ${getActivePlacementLevel() === info.level ? 'selected' : ''}>${escapeHtml(info.label)}</option>`).join('')}
            </select>
          </label>
          <div style="grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;padding:10px;border-radius:10px;background:var(--color-surface-2, rgba(0,0,0,0.03));">
            ${['listening', 'writing', 'reading', 'speaking'].map(sk => {
              const skMap = getSkillLevelNums();
              const skLabel = sk.charAt(0).toUpperCase() + sk.slice(1);
              return `
                <label style="display:grid;gap:3px;font-size:0.84rem;">
                  <strong>Level ${skLabel}</strong>
                  <select data-ds-skill-lv="${sk}">
                    ${LEVEL_INFO.map(info => `<option value="${info.level}" ${skMap[sk] === info.level ? 'selected' : ''}>Lv ${info.level} (${info.cefr})</option>`).join('')}
                  </select>
                </label>
              `;
            }).join('')}
          </div>
          <label style="display:grid;gap:4px;font-size:0.88rem;">
            <strong>${t('Durasi per Skill (estimasi)', 'Duration per Skill (estimate)')}</strong>
            <select id="ds-minutes-select">
              ${[15, 20, 25, 30].map(m => `<option value="${m}" ${mins === m ? 'selected' : ''}>${m} ${t('menit', 'min')} (${m * 4} ${t('mnt/hari', 'min/day')})</option>`).join('')}
            </select>
          </label>
          <label style="display:grid;gap:4px;font-size:0.88rem;">
            <strong>${t('Bahasa Instruksi', 'Instruction Language')}</strong>
            <select id="ds-lang-select">
              <option value="id" ${ds.settings.uiLang !== 'en' ? 'selected' : ''}>Bahasa Indonesia (materi Inggris)</option>
              <option value="en" ${ds.settings.uiLang === 'en' ? 'selected' : ''}>Full English</option>
            </select>
          </label>
          <div style="display:grid;gap:4px;font-size:0.88rem;">
            <strong>${t('Pengingat Harian (Opsional)', 'Daily Reminder (Optional)')}</strong>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="ds-reminder-time" type="time" value="${escapeHtml(ds.settings.reminderTime || '19:30')}" style="flex:1;min-height:42px;" />
              <button id="ds-reminder-toggle" type="button" class="btn ${ds.settings.reminderEnabled ? 'btn-primary' : 'btn-secondary'}" style="min-height:42px;padding:6px 12px;">
                ${ds.settings.reminderEnabled ? t('Aktif', 'On') : t('Nonaktif', 'Off')}
              </button>
            </div>
          </div>
        </div>
        <p style="font-size:0.8rem;color:var(--color-text-muted);margin-top:10px;">
          ℹ️ ${t(
            'Level CEFR A1–C2 dan skor latihan bersifat perkiraan pembelajaran, bukan sertifikasi IELTS resmi. Fitur AI memerlukan koneksi internet; materi & kunci lokal tetap berjalan saat offline.',
            'CEFR A1–C2 levels and practice scores are learning estimates, not official IELTS certifications. AI feedback requires internet; local lessons & keys work offline.'
          )}
        </p>
      </div>
    `;
  }

  function renderListeningTab(session) {
    const pack = session.contentSnapshot.listening;
    const answers = session.answers.listening || {};
    const submitted = Boolean(session.submitted.listening);
    const hasTts = 'speechSynthesis' in window;

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <span class="badge-tag">🎧 Listening • ${skillLevelBadge(session, 'listening')} • ±${store.getState().dailyStudy.settings.minutesPerSkill} ${t('mnt', 'min')}</span>
            <h2 class="card-title" style="margin-top:6px;">${escapeHtml(pack.title)}</h2>
          </div>
          ${statusBadge(session.status.listening)}
        </div>
        <p style="font-size:0.9rem;color:var(--color-text-muted);margin-bottom:12px;">${escapeHtml(pack.context || '')}</p>

        <div class="audio-panel" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <strong>${hasTts ? t('Pemutar Audio TTS (EN-GB)', 'TTS Audio Player (EN-GB)') : t('Alternatif Teks (Audio tidak didukung browser)', 'Text Alternative (Audio unavailable)')}</strong>
            <div style="display:flex;align-items:center;gap:6px;">
              <small>${t('Kecepatan', 'Speed')}:</small>
              <select id="ds-tts-rate" style="min-height:36px;padding:4px 8px;font-size:0.84rem;">
                ${[0.75, 1.0, 1.25].map(r => `<option value="${r}" ${ttsRate === r ? 'selected' : ''}>${r}x</option>`).join('')}
              </select>
            </div>
          </div>
          ${hasTts ? `
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              <button id="ds-tts-play" class="btn btn-primary" type="button">▶ ${ttsStatus === 'paused' ? t('Lanjutkan', 'Resume') : t('Putar / Pause', 'Play / Pause')}</button>
              <button id="ds-tts-replay" class="btn btn-secondary" type="button">↺ ${t('Ulangi', 'Replay')}</button>
              <button id="ds-tts-stop" class="btn btn-secondary" type="button">⏹ Stop</button>
            </div>
          ` : `
            <div class="transcript-box">${escapeHtml(pack.transcript)}</div>
          `}
        </div>

        <div style="display:grid;gap:12px;margin-bottom:16px;">
          ${(pack.questions || []).map((q, idx) => {
            const val = answers[q.id] || '';
            const isCorrect = submitted && (q.type === 'fill'
              ? [q.answer, ...(q.alternatives || [])].some(a => normalizeAns(val) === normalizeAns(a))
              : normalizeAns(val) === normalizeAns(q.answer));
            return `
              <div class="exam-option ${submitted ? (isCorrect ? 'is-correct' : 'is-wrong') : ''}">
                <p><strong>${idx + 1}. ${escapeHtml(q.prompt || q.question || q.text || '')}</strong></p>
                ${q.type === 'fill' ? `
                  <input type="text" data-ds-lis-q="${escapeHtml(q.id)}" value="${escapeHtml(val)}"
                    placeholder="${t('Ketik jawaban singkat...', 'Type short answer...')}"
                    ${submitted ? 'disabled' : ''} style="width:100%;margin-top:8px;" />
                ` : `
                  <div style="display:grid;gap:6px;margin-top:8px;">
                    ${(q.options || []).map(opt => `
                      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                        <input type="radio" name="dsl-${escapeHtml(q.id)}" value="${escapeHtml(opt)}"
                          data-ds-lis-q="${escapeHtml(q.id)}" ${val === opt ? 'checked' : ''} ${submitted ? 'disabled' : ''}
                          style="min-height:auto;width:18px;height:18px;" />
                        <span>${escapeHtml(opt)}</span>
                      </label>
                    `).join('')}
                  </div>
                `}
                ${submitted ? `
                  <div class="q-explain" style="margin-top:8px;">
                    <strong>${isCorrect ? '✓ Benar' : `✕ Kunci: ${escapeHtml(q.answer)}`}</strong> — ${escapeHtml(q.explanation || '')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          ${!submitted
            ? `<button id="ds-lis-submit" class="btn btn-primary" type="button">✓ ${t('Periksa Jawaban & Lanjut', 'Check Answers & Save')}</button>`
            : `<button id="ds-go-writing" class="btn btn-primary" type="button">${t('Lanjut ke Writing →', 'Continue to Writing →')}</button>`}
        </div>

        ${submitted ? `
          <div style="margin-top:16px;">
            <strong>📜 ${t('Transkrip Lengkap (Terbuka setelah menjawab)', 'Full Transcript (Unlocked after answering)')}</strong>
            <div class="transcript-box" style="margin-top:6px;">${escapeHtml(pack.transcript)}</div>
          </div>
        ` : `
          <p style="font-size:0.84rem;color:var(--color-text-muted);margin-top:10px;">
            ℹ️ ${t('Transkrip akan muncul otomatis setelah Anda memeriksa jawaban.', 'The transcript will unlock automatically after you check your answers.')}
          </p>
        `}
      </div>
    `;
  }

  function renderWritingTab(session) {
    const pack = session.contentSnapshot.writing;
    const ans = session.answers.writing || {};
    const submitted = Boolean(session.submitted.writing);
    const aiEv = ans.aiEvaluation || null;

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <span class="badge-tag">✍️ Writing • ${skillLevelBadge(session, 'writing')} • ±${store.getState().dailyStudy.settings.minutesPerSkill} ${t('mnt', 'min')}</span>
            <h2 class="card-title" style="margin-top:6px;">${escapeHtml(pack.title)}</h2>
          </div>
          ${statusBadge(session.status.writing)}
        </div>

        <div class="rubric-card" style="margin-bottom:14px;">
          <strong>1. ${t('Menyusun Kalimat', 'Sentence Ordering')}</strong>
          <p style="font-size:0.9rem;color:var(--color-text-muted);margin:4px 0 8px;">${escapeHtml(pack.scramble.prompt || t('Susun potongan kata berikut menjadi kalimat bahasa Inggris yang tepat:', 'Arrange the words below into a correct English sentence:'))}</p>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
            ${pack.scramble.tokens.map(tok => `<span class="pill-badge">${escapeHtml(tok)}</span>`).join('')}
          </div>
          <input id="ds-wrt-scramble" type="text" value="${escapeHtml(ans.scramble || '')}" placeholder="Susun kalimat utuh..." style="width:100%;" />
          ${submitted ? `<div class="q-explain" style="margin-top:6px;"><strong>${t('Contoh tepat', 'Model')}:</strong> ${escapeHtml(pack.scramble.answer || '')}${pack.scramble.explanation ? ` — ${escapeHtml(pack.scramble.explanation)}` : ''}</div>` : ''}
        </div>

        <div class="rubric-card" style="margin-bottom:14px;">
          <strong>2. ${t('Terjemahan (ID → EN)', 'Translation (ID → EN)')}</strong>
          <p style="margin:6px 0;"><em>"${escapeHtml(pack.translate.promptId || pack.translate.id || '')}"</em></p>
          <textarea id="ds-wrt-translate" rows="2" placeholder="Terjemahkan ke bahasa Inggris..." style="width:100%;">${escapeHtml(ans.translate || '')}</textarea>
          ${submitted ? `<div class="q-explain" style="margin-top:6px;"><strong>${t('Contoh jawaban', 'Sample')}:</strong> ${escapeHtml(pack.translate.sample || pack.translate.en || '')}${pack.translate.explanation ? `<br/><small>${escapeHtml(pack.translate.explanation)}</small>` : ''}</div>` : ''}
        </div>

        <div class="rubric-card" style="margin-bottom:14px;">
          <strong>3. ${t('Menulis Respons / Paragraf', 'Response / Paragraph Writing')}</strong>
          <p style="margin:6px 0;">${escapeHtml(pack.promptTask)}</p>
          ${ans.retryTarget ? `<div style="margin-bottom:8px;padding:8px 12px;border-radius:8px;border-left:3px solid var(--color-primary);background:var(--color-primary-soft);font-size:0.84rem;"><strong>🎯 ${t('Target Perbaikan', 'Improvement Target')}</strong> (skor sebelumnya: ${escapeHtml(String(ans.retryTarget.prevScore ?? '-'))}): ${escapeHtml(ans.retryTarget.tip || t('Perbaiki struktur kalimat dan kolokasi.', 'Tighten sentence structure and collocations.'))}</div>` : ''}
            <textarea id="ds-wrt-paragraph" rows="5" placeholder="Tulis respons Anda di sini (tidak dinilai dari pencocokan kata persis)..." style="width:100%;">${escapeHtml(ans.paragraph || '')}</textarea>
          <div id="ds-wrt-wc" style="font-size:0.8rem;color:var(--color-text-muted);margin-top:4px;">${(ans.paragraph || '').trim() ? `${ans.paragraph.trim().split(/\s+/).length} kata` : '0 kata'}</div>
          ${submitted ? `
            <div class="q-explain" style="margin-top:8px;">
              <strong>${t('Contoh Jawaban', 'Sample Answer')}:</strong><br/>
              <span style="font-style:italic;">"${escapeHtml(pack.sampleAnswer)}"</span><br/>
              <small style="color:var(--color-text-muted);">${escapeHtml(pack.rubricNote || '')}</small>
            </div>
          ` : ''}
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button id="ds-wrt-save" class="btn btn-primary" type="button">✓ ${t('Simpan & Lihat Pembahasan', 'Save & View Feedback')}</button>
          <button id="ds-wrt-ai" class="btn btn-secondary" type="button" ${aiBusy ? 'disabled' : ''}>
            ${aiBusy ? '⏳ Menganalisis...' : `✨ ${t('Koreksi & Nilai dengan AI (Opsional)', 'AI Grammar & Rubric Check')}`}
          </button>
          ${submitted ? `<button id="ds-go-reading" class="btn btn-secondary" type="button">${t('Lanjut ke Reading →', 'Continue to Reading →')}</button>` : ''}
        </div>

        ${aiEv ? `
          <div class="rubric-card" style="margin-top:14px;border-color:var(--color-primary);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
              <strong>✨ ${t('Hasil Koreksi AI', 'AI Feedback')}</strong>
              <span class="band-pill">${t('Skor Latihan', 'Practice Score')}: ${escapeHtml(String(aiEv.score ?? '-'))}/100</span>
            </div>
            ${aiEv.scrambleFeedback ? `<p style="font-size:0.88rem;margin-bottom:6px;"><strong>1. Susun Kalimat:</strong> ${escapeHtml(aiEv.scrambleFeedback)}</p>` : ''}
            ${aiEv.translateFeedback ? `<p style="font-size:0.88rem;margin-bottom:6px;"><strong>2. Terjemahan:</strong> ${escapeHtml(aiEv.translateFeedback)}</p>` : ''}
            ${aiEv.paragraphFeedback ? `<p style="font-size:0.88rem;margin-bottom:6px;"><strong>3. Paragraf Singkat:</strong> ${escapeHtml(aiEv.paragraphFeedback)}</p>` : ''}
            <p style="font-size:0.9rem;margin-bottom:6px;"><strong>Grammar:</strong> ${escapeHtml(aiEv.grammarFeedback || '-')}</p>
            <p style="font-size:0.9rem;margin-bottom:6px;"><strong>Vocabulary:</strong> ${escapeHtml(aiEv.vocabFeedback || '-')}</p>
            ${aiEv.reason ? `<p style="font-size:0.88rem;color:var(--color-text-muted);margin-bottom:6px;"><strong>${t('Alasan Koreksi', 'Reason')}:</strong> ${escapeHtml(aiEv.reason)}</p>` : ''}
            ${aiEv.improvedSample ? `<div style="background:var(--color-surface-alt);padding:10px;border-radius:8px;"><strong style="display:block;font-size:0.82rem;margin-bottom:4px;color:var(--color-text-muted);">Contoh Perbaikan Paragraf (Estimasi Band 7.5+):</strong><p style="font-size:0.9rem;font-style:italic;margin:0;">"${escapeHtml(aiEv.improvedSample)}"</p></div>` : ''}
            ${ans.retryTarget && typeof ans.retryTarget.prevScore === 'number' && typeof aiEv.score === 'number' ? `<p style="font-size:0.84rem;margin:8px 0 0;color:${aiEv.score >= ans.retryTarget.prevScore ? 'var(--color-success, #16a34a)' : 'var(--color-warning)'};"><strong>📈 ${t('Perbandingan Percobaan', 'Retry Comparison')}:</strong> ${ans.retryTarget.prevScore} → <strong>${aiEv.score}</strong> (${aiEv.score - ans.retryTarget.prevScore >= 0 ? '+' : ''}${aiEv.score - ans.retryTarget.prevScore})</p>` : ''}
            <div style="margin-top:10px;">
              <button type="button" id="ds-wrt-retry-btn" class="btn btn-secondary" style="min-height:36px;padding:6px 12px;font-size:0.84rem;">🔁 ${t('Coba Ulang & Perbaiki Jawaban', 'Retry & Improve')}</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderReadingTab(session) {
    const pack = session.contentSnapshot.reading;
    const ans = session.answers.reading || { choices: {}, summary: '' };
    const submitted = Boolean(session.submitted.reading);
    const glossary = pack.glossary || {};
    const glossaryKeys = Object.keys(glossary);

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <span class="badge-tag">📖 Reading • ${skillLevelBadge(session, 'reading')} • ±${store.getState().dailyStudy.settings.minutesPerSkill} ${t('mnt', 'min')}</span>
            <h2 class="card-title" style="margin-top:6px;">${escapeHtml(pack.title)}</h2>
          </div>
          ${statusBadge(session.status.reading)}
        </div>

        <div class="passage-text" style="white-space:pre-line;padding:14px;background:var(--color-surface-alt);border-radius:12px;border:1px solid var(--color-border);margin-bottom:12px;line-height:1.75;">
          ${escapeHtml(pack.passage)}
        </div>

        ${glossaryKeys.length ? `
          <div style="margin-bottom:14px;">
            <strong style="font-size:0.9rem;">${t('Klik kata kunci untuk arti & simpan ke Vocabulary Bank:', 'Tap key words for meaning & save to Vocabulary Bank:')}</strong>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              ${glossaryKeys.map(w => `<button type="button" class="pill-badge" style="cursor:pointer;" data-ds-word="${escapeHtml(w)}">🔎 ${escapeHtml(w)}</button>`).join('')}
            </div>
            ${selectedWordInfo ? `
              <div class="rubric-card" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <div>
                  <strong>${escapeHtml(selectedWordInfo.word)}</strong>: ${escapeHtml(selectedWordInfo.meaning)}
                </div>
                <button type="button" id="ds-save-word-btn" class="btn btn-primary" style="min-height:36px;padding:6px 12px;font-size:0.84rem;">
                  + ${t('Simpan ke Vocabulary Bank', 'Save to Vocab Bank')}
                </button>
              </div>
            ` : ''}
          </div>
        ` : ''}

        <div style="display:grid;gap:12px;margin-bottom:14px;">
          ${(pack.questions || []).map((q, idx) => {
            const val = ans.choices?.[q.id] || '';
            const ok = submitted && normalizeAns(val) === normalizeAns(q.answer);
            return `
              <div class="exam-option ${submitted ? (ok ? 'is-correct' : 'is-wrong') : ''}">
                <p><span class="badge-tag" style="margin-right:6px;">${escapeHtml(q.skillTag || 'Reading')}</span><strong>${idx + 1}. ${escapeHtml(q.prompt || q.question || q.text || '')}</strong></p>
                <div style="display:grid;gap:6px;margin-top:8px;">
                  ${(q.options || []).map(opt => `
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                      <input type="radio" name="dsr-${escapeHtml(q.id)}" value="${escapeHtml(opt)}"
                        data-ds-read-q="${escapeHtml(q.id)}" ${val === opt ? 'checked' : ''} ${submitted ? 'disabled' : ''}
                        style="min-height:auto;width:18px;height:18px;" />
                      <span>${escapeHtml(opt)}</span>
                    </label>
                  `).join('')}
                </div>
                ${submitted ? `<div class="q-explain" style="margin-top:6px;"><strong>${ok ? '✓ Benar' : `✕ Kunci: ${escapeHtml(q.answer)}`}</strong> — ${escapeHtml(q.explanation || '')}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>

        <div class="rubric-card" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <strong>${t('Ringkasan Singkat', 'Short Summary')}</strong>
            <button id="ds-read-ai-btn" class="btn btn-secondary" type="button" style="min-height:32px;padding:4px 11px;font-size:0.8rem;" ${readAiBusy ? 'disabled' : ''}>
              ${readAiBusy ? '⏳ Menilai...' : '✨ Nilai Ringkasan dengan AI'}
            </button>
          </div>
          <p style="font-size:0.88rem;color:var(--color-text-muted);margin:4px 0 6px;">${escapeHtml(pack.summaryPrompt || '')}</p>
          <textarea id="ds-read-summary" rows="2" placeholder="Tulis ringkasan 1–2 kalimat..." style="width:100%;">${escapeHtml(ans.summary || '')}</textarea>
          ${readAiError ? `<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:var(--color-danger-soft);color:var(--color-danger);font-size:0.84rem;">⚠️ ${escapeHtml(readAiError)}</div>` : ''}
          ${ans.summaryAiEvaluation ? `
            <div style="margin-top:10px;padding:12px;border-radius:10px;background:var(--color-primary-soft);border:1px solid var(--color-primary);display:grid;gap:6px;font-size:0.86rem;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>✨ Evaluasi AI Ringkasan Reading</strong>
                <span class="band-pill" style="font-size:0.8rem;">Skor Latihan: ${escapeHtml(String(ans.summaryAiEvaluation.score ?? '-'))}/100</span>
              </div>
              ${ans.summaryAiEvaluation.mcqFeedback ? `<div><strong>Analisis Semua Soal PG:</strong> ${escapeHtml(ans.summaryAiEvaluation.mcqFeedback)}</div>` : ''}
              <div><strong>Akurasi Ide:</strong> ${escapeHtml(ans.summaryAiEvaluation.accuracyFeedback || '-')}</div>
              <div><strong>Bahasa & Grammar:</strong> ${escapeHtml(ans.summaryAiEvaluation.languageFeedback || '-')}</div>
              ${ans.summaryAiEvaluation.sampleUpgrade ? `<div style="font-style:italic;padding:8px;border-radius:8px;background:var(--color-surface);"><strong>Contoh Ringkasan Lebih Kuat:</strong> "${escapeHtml(ans.summaryAiEvaluation.sampleUpgrade)}"</div>` : ''}
              <small style="color:var(--color-text-muted);font-size:0.75rem;">Skor AI adalah estimasi latihan mandiri, bukan skor IELTS resmi.</small>
            </div>
          ` : ''}
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          ${!submitted
            ? `<button id="ds-read-submit" class="btn btn-primary" type="button">✓ ${t('Periksa Jawaban Reading', 'Check Reading Answers')}</button>`
            : `<button id="ds-go-speaking" class="btn btn-primary" type="button">${t('Lanjut ke Speaking →', 'Continue to Speaking →')}</button>
               <button id="ds-read-retry-btn" class="btn btn-secondary" type="button">🔁 ${t('Ulangi Reading', 'Retry Reading')}</button>`}
        </div>
      </div>
    `;
  }

  function renderSpeakingTab(session) {
    const pack = session.contentSnapshot.speaking;
    const ans = session.answers.speaking || {};
    const stepAnswers = ans.stepAnswers || {};
    const steps = pack.steps || [];

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <span class="badge-tag">🎙️ Speaking • ${skillLevelBadge(session, 'speaking')} • ±${store.getState().dailyStudy.settings.minutesPerSkill} ${t('mnt', 'min')}</span>
            <h2 class="card-title" style="margin-top:6px;">${escapeHtml(pack.title)}</h2>
          </div>
          ${statusBadge(session.status.speaking)}
        </div>

        <p style="font-size:0.88rem;color:var(--color-text-muted);margin-bottom:12px;">
          ${t(
            'Jawab setiap pertanyaan satu per satu dengan merekam suara atau mengetik transkrip agar penilaian AI lebih akurat dan sesuai konteks tiap soal.',
            'Answer each question individually by recording audio or typing a response so AI evaluation matches each specific prompt.'
          )}
        </p>

        ${pack.usefulPhrases?.length ? `
          <div style="margin-bottom:14px;font-size:0.88rem;color:var(--color-text-muted);">
            <strong>${t('Frasa Pendukung:', 'Useful Phrases:')}</strong> ${pack.usefulPhrases.map(p => `<span class="pill-badge" style="margin:2px;">${escapeHtml(p)}</span>`).join('')}
          </div>
        ` : ''}

        <div style="display:grid;gap:14px;margin-bottom:16px;">
          ${steps.map((st, idx) => {
            const sa = stepAnswers[idx] || {};
            const textVal = sa.text || '';
            const wc = textVal.trim() ? textVal.trim().split(/\s+/).length : 0;
            const isRecThis = recordingStepIdx === idx;
            const otherRec = recordingStepIdx !== null && recordingStepIdx !== idx;
            const audioUrl = stepAudioUrls[idx] || null;
            const ev = sa.aiEvaluation || null;
            const isAiThis = aiBusyStep === idx;

            return `
              <div class="rubric-card" style="display:grid;gap:10px;border-color:${isRecThis ? 'var(--color-danger)' : ev ? 'var(--color-primary)' : 'var(--color-border)'};">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="badge-tag">${idx + 1}. ${escapeHtml(typeof st === 'string' ? `Langkah ${idx + 1}` : (st?.stage || `Langkah ${idx + 1}`))}</span>
                  ${ev ? `<span class="band-pill">${t('Skor', 'Score')}: ${escapeHtml(String(ev.score ?? '-'))}/100</span>` : ''}
                </div>
                <p style="margin:0;"><strong>${escapeHtml(typeof st === 'string' ? st : (st?.prompt || st?.question || ''))}</strong></p>

                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                  <button type="button" class="btn btn-primary" data-ds-spk-rec="${idx}" ${isRecThis || otherRec ? 'disabled' : ''} style="min-height:40px;padding:6px 12px;font-size:0.86rem;">
                    🎙️ ${isRecThis ? t('Merekam...', 'Recording...') : t('Rekam Jawaban', 'Record')}
                  </button>
                  <button type="button" class="btn btn-secondary" data-ds-spk-stop="${idx}" ${!isRecThis ? 'disabled' : ''} style="min-height:40px;padding:6px 12px;font-size:0.86rem;">
                    ⏹ ${t('Stop', 'Stop')}
                  </button>
                  <button type="button" class="btn btn-secondary" data-ds-spk-ai-step="${idx}" ${isAiThis || recordingStepIdx !== null ? 'disabled' : ''} style="min-height:40px;padding:6px 12px;font-size:0.86rem;">
                    ${isAiThis ? '⏳ Menganalisis...' : `✨ ${t('Nilai Jawaban Ini', 'Evaluate Answer')}`}
                  </button>
                </div>

                ${isRecThis ? `<div style="padding:8px 10px;border-radius:8px;background:var(--color-danger-soft);color:var(--color-danger);font-size:0.86rem;font-weight:600;">🔴 ${t('Sedang merekam soal ini... klik Stop saat selesai.', 'Recording this question... click Stop when done.')}</div>` : ''}

                ${audioUrl ? `
                  <div style="display:grid;gap:6px;">
                    <audio controls src="${audioUrl}" style="width:100%;"></audio>
                    <div>
                      <button type="button" class="btn btn-secondary" data-ds-spk-del="${idx}" style="min-height:34px;padding:3px 10px;font-size:0.8rem;color:var(--color-danger);">
                        🗑 ${t('Hapus Rekaman', 'Delete Recording')}
                      </button>
                    </div>
                  </div>
                ` : ''}

                <div>
                  <textarea rows="3" data-ds-spk-step-text="${idx}" placeholder="${t('Transkrip otomatis atau ketik jawaban bahasa Inggris Anda untuk soal ini...', 'Auto-transcript or type your English answer for this question...')}" style="width:100%;">${escapeHtml(textVal)}</textarea>
                  <div data-ds-spk-wc="${idx}" style="font-size:0.78rem;color:var(--color-text-muted);margin-top:2px;">${wc} ${t('kata', 'words')}</div>
                </div>

                ${ev ? `
                  <div style="padding:12px;border-radius:10px;background:var(--color-surface-alt);border:1px solid var(--color-border);display:grid;gap:4px;font-size:0.88rem;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                      <strong>✨ ${t('Penilaian Objektif AI', 'Objective AI Feedback')}</strong>
                      <span class="badge-tag">${t('Skor', 'Score')}: <strong>${escapeHtml(String(ev.score ?? '-'))}/100</strong></span>
                    </div>
                    <p><strong>Fluency & Relevance:</strong> ${escapeHtml(ev.fluency || '-')}</p>
                    <p><strong>Grammar:</strong> ${escapeHtml(ev.grammar || '-')}</p>
                    <p><strong>Vocabulary:</strong> ${escapeHtml(ev.vocabulary || '-')}</p>
                    <p><strong>Pronunciation:</strong> ${escapeHtml(ev.audioAnalyzed ? (ev.pronunciation || '-') : t('Tidak dinilai karena tidak ada rekaman audio yang dikirim.', 'Not assessed because no audio recording was attached.'))}</p>
                    ${ev.correction ? `<p style="color:var(--color-warning);"><strong>${t('Contoh Perbaikan', 'Suggested Revision')}:</strong> <em>"${escapeHtml(ev.correction)}"</em></p>` : ''}
                    ${sa.retryTarget && sa.retryTarget.prevBand ? `<p style="font-size:0.82rem;margin:6px 0 0;color:var(--color-text-muted);"><strong>📈 ${t('Percobaan Sebelumnya', 'Previous Attempt')}:</strong> Band ${escapeHtml(String(sa.retryTarget.prevBand))} → <strong>Band ${escapeHtml(String(ev.band || ev.overallBand || '-'))}</strong></p>` : ''}
                    <div style="margin-top:8px;">
                      <button type="button" class="btn btn-secondary" data-ds-spk-retry="${idx}" style="min-height:34px;padding:5px 10px;font-size:0.8rem;">🔁 ${t('Coba Ulang & Perbaiki', 'Retry & Improve')}</button>
                    </div>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
          <button id="ds-spk-done" class="btn btn-primary" type="button">✓ ${t('Tandai Speaking Selesai', 'Mark Speaking Complete')}</button>
          <span style="font-size:0.84rem;color:var(--color-text-muted);">
            ${typeof session.scores.speaking === 'number' ? `${t('Skor rata-rata sesi:', 'Session average:')} <strong>${session.scores.speaking}%</strong>` : t('Nilai minimal 1 soal atau isi jawaban sebelum menyelesaikan.', 'Evaluate or answer at least 1 question before completing.')}
          </span>
        </div>

        <p style="font-size:0.8rem;color:var(--color-text-muted);margin-top:10px;">
          ℹ️ ${t(
            'Izin mikrofon hanya diminta saat Anda menekan tombol rekam. AI menilai secara ketat dan objektif; pelafalan hanya dinilai bila rekaman audio benar-benar dilampirkan.',
            'Microphone permission is only requested when you tap Record. AI grades strictly and objectively; pronunciation is only assessed when real audio is attached.'
          )}
        </p>
      </div>
    `;
  }

  function renderVocabBankTab() {
    const list = store.getState().dailyStudy?.vocabBank || [];
    const today = dateKey();
    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">📚 Vocabulary Bank (${list.length})</h2>
            <small style="color:var(--color-text-muted);font-size:0.78rem;">✨ Otomatis menambah <strong>2 kata berbeda</strong> setiap hari dari bank kosakata IELTS.</small>
          </div>
          <span class="badge-tag">${t('Pengulangan: 1, 3, 7, 14 hari', 'Spaced: 1, 3, 7, 14 days')}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:14px;">
          <input id="ds-vb-word" type="text" placeholder="Kata / frasa..." />
          <input id="ds-vb-meaning" type="text" placeholder="Arti..." />
          <input id="ds-vb-example" type="text" placeholder="Contoh kalimat (opsional)..." />
          <button id="ds-vb-add" class="btn btn-primary" type="button">+ ${t('Tambah Kata', 'Add Word')}</button>
        </div>
        ${!list.length ? `<p style="color:var(--color-text-muted);">${t('Belum ada kata tersimpan. Klik kata kunci di Reading atau tambah manual di atas.', 'No saved words yet. Tap glossary words in Reading or add manually above.')}</p>` : `
          <div style="display:grid;gap:10px;">
            ${list.map(v => {
              const due = v.nextReviewDate <= today;
              return `
                <div class="rubric-card" style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
                  <div style="flex:1;min-width:200px;">
                    <strong>${escapeHtml(v.word)}</strong> ${due ? `<span class="badge-tag" style="color:var(--color-warning);">${t('Jatuh tempo', 'Due')}</span>` : `<span class="badge-tag">${escapeHtml(v.nextReviewDate)}</span>`}
                    <div style="font-size:0.9rem;">${escapeHtml(v.meaning)}</div>
                    ${v.example ? `<div style="font-size:0.84rem;font-style:italic;color:var(--color-text-muted);">"${escapeHtml(v.example)}"</div>` : ''}
                    <small style="color:var(--color-text-muted);">${t('Sumber', 'Source')}: ${escapeHtml(v.source || '-')}</small>
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-secondary" data-ds-vb-review="${escapeHtml(v.id)}" style="min-height:36px;padding:4px 10px;font-size:0.82rem;">✓ ${t('Sudah Diulas', 'Reviewed')}</button>
                    <button type="button" class="btn btn-secondary" data-ds-vb-del="${escapeHtml(v.id)}" style="min-height:36px;padding:4px 10px;font-size:0.82rem;">🗑</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  }

  function renderErrorBankTab() {
    const list = store.getState().dailyStudy?.errorBank || [];
    const today = dateKey();
    const skillCounts = { listening: 0, writing: 0, reading: 0, speaking: 0 };
    for (const item of list) {
      const k = String(item.skill || '').toLowerCase();
      if (k in skillCounts) skillCounts[k] += 1;
    }
    const rankedSkills = Object.entries(skillCounts)
      .filter(([, cnt]) => cnt > 0)
      .sort((a, b) => b[1] - a[1]);
    const topSkill = rankedSkills[0] || null;
    const tipBySkill = {
      listening: t('Fokus pada kata kunci angka, waktu, dan sinonim saat mendengarkan.', 'Focus on keyword numbers, times, and synonyms while listening.'),
      writing: t('Ulangi latihan struktur kalimat, grammar dasar, dan kolokasi alami.', 'Repeat sentence structure, core grammar, and natural collocation drills.'),
      reading: t('Latih teknik skimming & scanning serta verifikasi klaim langsung di paragraf.', 'Practice skimming & scanning and verify claims directly in the passage.'),
      speaking: t('Perpanjang jawaban dengan contoh konkret dan perbaiki grammar kalimat sederhana.', 'Extend answers with concrete examples and tighten core grammar.')
    };
    const patternHtml = topSkill ? `
      <div style="margin-bottom:14px;padding:12px 14px;border-radius:12px;background:var(--color-surface-alt, rgba(148,163,184,0.12));display:grid;gap:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong>📊 ${t('Pola Kesalahan Terbanyak', 'Top Error Pattern')}</strong>
          <span style="font-size:0.82rem;color:var(--color-text-muted);">${list.length} ${t('total catatan', 'total items')}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${rankedSkills.map(([sk, cnt]) => {
            const pct = Math.round((cnt / list.length) * 100);
            const label = sk.charAt(0).toUpperCase() + sk.slice(1);
            return `<span class="badge-tag">${label}: <strong>${cnt}</strong> (${pct}%)</span>`;
          }).join('')}
        </div>
        <p style="margin:0;font-size:0.85rem;color:var(--color-text-muted);">
          💡 <strong>${t('Rekomendasi fokus', 'Suggested focus')}:</strong> ${topSkill[0].charAt(0).toUpperCase() + topSkill[0].slice(1)} (${topSkill[1]}) — ${tipBySkill[topSkill[0]] || ''}
        </p>
      </div>
    ` : '';
    return `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🧩 ${t('Review Kesalahan', 'Error Bank')} (${list.length})</h2>
          <span class="badge-tag">${t('Pengulangan: 1, 3, 7, 14 hari', 'Spaced: 1, 3, 7, 14 days')}</span>
        </div>
        ${patternHtml}
        ${!list.length ? `<p style="color:var(--color-text-muted);">${t('Bagus! Belum ada kesalahan tercatat. Jawaban salah di Listening & Reading otomatis masuk ke sini.', 'Nice! No errors logged yet. Wrong answers from Listening & Reading appear here automatically.')}</p>` : `
          <div style="display:grid;gap:10px;">
            ${list.map(e => {
              const due = e.nextReviewDate <= today;
              return `
                <div class="rubric-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                    <span class="badge-tag">${escapeHtml(e.skill)} • ${escapeHtml(e.source)}</span>
                    ${due ? `<span class="badge-tag" style="color:var(--color-warning);">${t('Perlu diulang hari ini', 'Review today')}</span>` : `<span class="badge-tag">${escapeHtml(e.nextReviewDate)}</span>`}
                  </div>
                  <p><strong>${escapeHtml(e.prompt)}</strong></p>
                  <p style="font-size:0.88rem;color:var(--color-danger);">${t('Jawaban Anda', 'Your answer')}: ${escapeHtml(e.userAnswer)}</p>
                  <p style="font-size:0.88rem;color:var(--color-success);">${t('Koreksi', 'Correction')}: ${escapeHtml(e.correction)}</p>
                  ${e.reason ? `<p style="font-size:0.84rem;color:var(--color-text-muted);margin-top:4px;">${escapeHtml(e.reason)}</p>` : ''}
                  <div style="display:flex;gap:6px;margin-top:8px;">
                    <button type="button" class="btn btn-secondary" data-ds-eb-review="${escapeHtml(e.id)}" style="min-height:36px;padding:4px 10px;font-size:0.82rem;">✓ ${t('Sudah Paham', 'Mastered Step')}</button>
                    <button type="button" class="btn btn-secondary" data-ds-eb-del="${escapeHtml(e.id)}" style="min-height:36px;padding:4px 10px;font-size:0.82rem;">🗑</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  }

  function renderWeeklyTab() {
    const ds = store.getState().dailyStudy;
    const today = dateKey();
    const recentKeys = Object.keys(ds.sessions || {}).filter(k => daysBetweenKeys(k, today) >= 0 && daysBetweenKeys(k, today) < 7).sort();

    const perSkill = {};
    SKILL_ORDER.forEach(sk => {
      const vals = recentKeys.map(k => ds.sessions[k]?.scores?.[sk]).filter(v => typeof v === 'number');
      perSkill[sk] = {
        vals,
        avg: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null,
        rec: adaptRecommendation(vals, ds.levels[sk])
      };
    });

    const ranked = SKILL_ORDER.filter(sk => perSkill[sk].avg !== null).sort((a, b) => perSkill[b].avg - perSkill[a].avg);
    const strongest = ranked[0] ? `${SKILL_META[ranked[0]].label} (${perSkill[ranked[0]].avg}%)` : '-';
    const weakest = ranked.length > 1 ? `${SKILL_META[ranked[ranked.length - 1]].label} (${perSkill[ranked[ranked.length - 1]].avg}%)` : '-';

    return `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h2 class="card-title">📈 ${t('Evaluasi Mingguan (7 Hari Terakhir)', 'Weekly Evaluation (Last 7 Days)')}</h2>
          <button id="ds-placement-toggle" class="btn btn-secondary" type="button" style="min-height:38px;">
            🧭 ${t('Atur Level CEFR Awal', 'Set CEFR Levels')}
          </button>
        </div>

        <div class="rubric-card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <strong>⚙️ ${t('Pengaturan Belajar Harian', 'Daily Study Settings')}</strong>
            <div style="font-size:0.84rem;color:var(--color-text-muted);margin-top:2px;">
              ${ds.settings?.autoSyncLevel !== false
                ? t('Mode: <strong>Otomatis</strong> mengikuti Level Profil / Hasil Placement Test.', 'Mode: <strong>Auto</strong> synced from Profile / Placement Test.')
                : t('Mode: <strong>Manual</strong> per skill (diatur sendiri).', 'Mode: <strong>Manual</strong> per skill.')}
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.85rem;cursor:pointer;">
              <input id="ds-auto-sync-toggle" type="checkbox" ${ds.settings?.autoSyncLevel !== false ? 'checked' : ''} />
              <span>${t('Otomatis sesuai Placement Test', 'Auto-sync Placement Test')}</span>
            </label>
            <button id="ds-sync-now-btn" class="btn btn-secondary" type="button" style="min-height:34px;padding:4px 10px;font-size:0.8rem;">🔄 ${t('Sinkronkan Sekarang', 'Sync Now')}</button>
          </div>
        </div>

        ${placementModalOpen ? `
          <div class="rubric-card" style="margin-bottom:14px;border-color:var(--color-primary);">
            <strong>${t('Perkiraan Level Awal CEFR per Skill (bukan sertifikasi IELTS)', 'Initial CEFR Level Estimate per Skill')}</strong>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:10px 0;">
              ${SKILL_ORDER.map(sk => `
                <label style="display:grid;gap:4px;font-size:0.86rem;">
                  <span>${SKILL_META[sk].icon} ${SKILL_META[sk].label}</span>
                  <select data-ds-cefr="${sk}">
                    ${CEFR_LEVELS.map(lv => `<option value="${lv}" ${ds.levels[sk] === lv ? 'selected' : ''}>${lv}</option>`).join('')}
                  </select>
                </label>
              `).join('')}
            </div>
            <button id="ds-cefr-save" class="btn btn-primary" type="button">${t('Simpan Level', 'Save Levels')}</button>
          </div>
        ` : ''}

        <div class="rubric-grid" style="margin-bottom:14px;">
          <div class="rubric-card"><strong>💪 ${t('Kekuatan Utama', 'Strongest')}</strong><div style="font-size:1.1rem;margin-top:4px;">${escapeHtml(strongest)}</div></div>
          <div class="rubric-card"><strong>🎯 ${t('Perlu Fokus', 'Needs Focus')}</strong><div style="font-size:1.1rem;margin-top:4px;">${escapeHtml(weakest)}</div></div>
        </div>

        <div class="rubric-grid">
          ${SKILL_ORDER.map(sk => {
            const p = perSkill[sk];
            return `
              <div class="rubric-card">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong>${SKILL_META[sk].icon} ${SKILL_META[sk].label}</strong>
                  <span class="badge-tag">${escapeHtml(ds.levels[sk])}</span>
                </div>
                <div style="font-size:0.9rem;margin:6px 0;">${t('Rata-rata 7 hari', '7-day avg')}: <strong>${p.avg !== null ? `${p.avg}%` : '-'}</strong> (${p.vals.length} ${t('sesi', 'sessions')})</div>
                <div style="font-size:0.82rem;color:var(--color-text-muted);">${escapeHtml(p.rec.action)}</div>
                ${p.rec.nextLevel !== ds.levels[sk] ? `<button type="button" class="btn btn-primary" data-ds-apply-lvl="${sk}" data-ds-next-lvl="${p.rec.nextLevel}" style="margin-top:8px;min-height:36px;font-size:0.82rem;">Naik ke ${p.rec.nextLevel}</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
        <p style="font-size:0.8rem;color:var(--color-text-muted);margin-top:12px;">
          ℹ️ ${t('Aturan adaptasi: rata-rata 3 sesi ≥85 naikkan level; 65–84 pertahankan; <65 latihan penguatan. Skor latihan tidak setara dengan skor IELTS resmi.', 'Adaptation rule: 3-session avg ≥85 level up; 65–84 maintain; <65 reinforce. Practice scores are not official IELTS scores.')}
        </p>
      </div>
    `;
  }

  function renderHistoryTab() {
    const ds = store.getState().dailyStudy;
    const today = dateKey();
    const allKeys = Object.keys(ds.sessions || {}).sort().reverse();
    const last30 = allKeys.filter(k => daysBetweenKeys(k, today) >= 0 && daysBetweenKeys(k, today) < 30);
    const fullDays = last30.filter(k => SKILL_ORDER.every(sk => ds.sessions[k]?.status?.[sk] === 'completed')).length;
    const totalMinutes = last30.reduce((sum, k) => {
      const doneCount = SKILL_ORDER.filter(sk => ds.sessions[k]?.status?.[sk] === 'completed').length;
      return sum + doneCount * (ds.settings.minutesPerSkill || 20);
    }, 0);

    return `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🗂️ ${t('Laporan 30 Hari & Riwayat Sesi', '30-Day Report & Session History')}</h2>
          <button id="ds-clear-data" class="btn btn-secondary" type="button" style="min-height:38px;color:var(--color-danger);">
            🗑 ${t('Hapus Data Belajar Harian', 'Clear Daily Study Data')}
          </button>
        </div>

        <div class="rubric-grid" style="margin-bottom:16px;">
          <div class="rubric-card"><strong>${t('Hari Tuntas (4/4)', 'Full Days (4/4)')}</strong><div style="font-size:1.3rem;margin-top:4px;">${fullDays} / 30</div></div>
          <div class="rubric-card"><strong>${t('Estimasi Waktu Belajar', 'Estimated Study Time')}</strong><div style="font-size:1.3rem;margin-top:4px;">${totalMinutes} ${t('menit', 'min')}</div></div>
          <div class="rubric-card"><strong>Vocabulary Bank</strong><div style="font-size:1.3rem;margin-top:4px;">${(ds.vocabBank || []).length} ${t('kata', 'words')}</div></div>
        </div>
        <div class="rubric-grid" style="margin-bottom:16px;">
          ${SKILL_ORDER.map(sk => {
            const vals = last30.map(k => ds.sessions[k]?.scores?.[sk]).filter(v => typeof v === 'number');
            const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
            return `<div class="rubric-card"><strong>${SKILL_META[sk].icon} ${SKILL_META[sk].label}</strong><div style="font-size:1.15rem;margin-top:4px;">${avg !== null ? `${avg}%` : '-'}</div><small style="color:var(--color-text-muted);">${vals.length} ${t('sesi (30 hr)', 'sessions (30d)')}</small></div>`;
          }).join('')}
        </div>
        <div class="rubric-card" style="margin-bottom:16px;">
          <strong style="font-size:0.9rem;">${t('Tren Penyelesaian 14 Hari Terakhir', 'Last 14 Days Completion Trend')}</strong>
          <div style="display:grid;grid-template-columns:repeat(14,1fr);gap:4px;align-items:end;height:76px;margin-top:10px;">
            ${Array.from({ length: 14 }, (_, i) => {
              const k = addDaysKey(today, -(13 - i));
              const pct = calcDailyProgress(ds.sessions[k]).pct;
              const h = Math.max(8, Math.round((pct / 100) * 60));
              const col = pct === 100 ? 'var(--color-success)' : pct > 0 ? 'var(--color-primary)' : 'var(--color-border)';
              return `<div title="${k}: ${pct}%" style="display:flex;flex-direction:column;align-items:center;gap:3px;">
                <div style="width:100%;height:${h}px;background:${col};border-radius:4px;"></div>
                <small style="font-size:0.65rem;color:var(--color-text-muted);">${k.slice(-2)}</small>
              </div>`;
            }).join('')}
          </div>
        </div>

        ${!allKeys.length ? `<p style="color:var(--color-text-muted);">${t('Belum ada riwayat sesi.', 'No session history yet.')}</p>` : `
          <div style="display:grid;gap:8px;">
            ${allKeys.slice(0, 30).map(k => {
              const s = ds.sessions[k];
              const prog = calcDailyProgress(s);
              return `
                <div class="rubric-card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                  <div>
                    <strong>${escapeHtml(k)}</strong> — ${escapeHtml(t(s.themeTitleId, s.themeTitleEn))}
                    <div style="font-size:0.82rem;color:var(--color-text-muted);">
                      ${SKILL_ORDER.map(sk => `${SKILL_META[sk].icon} ${s.scores[sk] ?? '-'}`).join(' • ')}
                    </div>
                  </div>
                  <span class="badge-tag">${prog.done}/4 (${prog.pct}%)</span>
                </div>
              `;
            }).join('')}
          </div>
        `}
        <p style="font-size:0.8rem;color:var(--color-text-muted);margin-top:12px;">
          ℹ️ ${t('Skor latihan adalah indikator progres harian, bukan skor resmi IELTS.', 'Practice scores reflect daily progress and are not official IELTS scores.')}
        </p>
      </div>
    `;
  }

  function render() {
    const session = getSession();
    let body = '';
    if (activeTab === 'dashboard') body = renderDashboardTab(session);
    else if (activeTab === 'listening') body = renderListeningTab(session);
    else if (activeTab === 'writing') body = renderWritingTab(session);
    else if (activeTab === 'reading') body = renderReadingTab(session);
    else if (activeTab === 'speaking') body = renderSpeakingTab(session);
    else if (activeTab === 'vocab') body = renderVocabBankTab();
    else if (activeTab === 'errors') body = renderErrorBankTab();
    else if (activeTab === 'weekly') body = renderWeeklyTab();
    else if (activeTab === 'history') body = renderHistoryTab();

    container.innerHTML = renderSubnav() + body;
    bindEvents(session);
  }

  function bindEvents(session) {
    // Subnav tabs
    container.querySelectorAll('[data-ds-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-ds-tab');
        if (activeTab !== next && (activeTab === 'listening' || activeTab === 'speaking')) stopMedia();
        if (next !== 'reading') selectedWordInfo = null;
        activeTab = next;
        render();
      });
    });

    // Dashboard controls
    document.getElementById('ds-continue-btn')?.addEventListener('click', () => {
      const next = SKILL_ORDER.find(k => session.status[k] !== 'completed') || 'listening';
      activeTab = next;
      if (session.status[next] === 'not_started') updateSkillStatus(next, 'in_progress');
      render();
    });
    container.querySelectorAll('[data-ds-open-skill]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sk = btn.getAttribute('data-ds-open-skill');
        activeTab = sk;
        if (session.status[sk] === 'not_started') updateSkillStatus(sk, 'in_progress');
        render();
      });
    });
    function reloadTodayForLevels(skillLvMap, changedLabel = null) {
      const today = dateKey();
      const pack = pickPackForDate(contentData, new Date(), skillLvMap);
      const cefrMap = {
        listening: (LEVEL_INFO[skillLvMap.listening] || LEVEL_INFO[2]).cefr,
        writing: (LEVEL_INFO[skillLvMap.writing] || LEVEL_INFO[2]).cefr,
        reading: (LEVEL_INFO[skillLvMap.reading] || LEVEL_INFO[2]).cefr,
        speaking: (LEVEL_INFO[skillLvMap.speaking] || LEVEL_INFO[2]).cefr
      };
      const avgLv = Math.round((skillLvMap.listening + skillLvMap.writing + skillLvMap.reading + skillLvMap.speaking) / 4);
      store.update(s => {
        s.profile.currentLevel = avgLv;
        const ds = ensureDailyState(s);
        ds.placementLevel = avgLv;
        ds.skillLevelsNum = { ...skillLvMap };
        ds.levels = { ...cefrMap };
        ds.sessions[today] = {
          date: today,
          themeKey: pack.themeKey,
          themeTitleId: pack.themeTitleId,
          themeTitleEn: pack.themeTitleEn,
          variantId: pack.variantId,
          difficultyLevel: pack.difficultyLevel,
          difficultyTier: pack.difficultyTier,
          skillDifficultyLevels: pack.skillDifficultyLevels,
          skillDifficultyTiers: pack.skillDifficultyTiers,
          levelsSnapshot: { ...cefrMap },
          contentSnapshot: pack,
          status: { listening: 'not_started', writing: 'not_started', reading: 'not_started', speaking: 'not_started' },
          scores: { listening: null, writing: null, reading: null, speaking: null },
          answers: {
            listening: {},
            writing: { scramble: '', translate: '', paragraph: '', aiEvaluation: null },
            reading: { choices: {}, summary: '' },
            speaking: { textResponse: '', transcript: '', aiEvaluation: null, audioAnalyzed: false, stepAnswers: {} }
          },
          submitted: { listening: false, writing: false, reading: false, speaking: false },
          studySeconds: 0,
          startedAt: Date.now(),
          updatedAt: Date.now()
        };
      });
      showToast(changedLabel ? `${changedLabel}` : `Soal hari ini disesuaikan (L${skillLvMap.listening}·W${skillLvMap.writing}·R${skillLvMap.reading}·S${skillLvMap.speaking})!`, 'success');
      render();
    }
    document.getElementById('ds-reload-level-btn')?.addEventListener('click', () => {
      reloadTodayForLevels(getSkillLevelNums());
    });
    document.getElementById('ds-placement-level-select')?.addEventListener('change', e => {
      const lvNum = Number(e.target.value);
      const cefr = (LEVEL_INFO[lvNum] || LEVEL_INFO[2]).cefr;
      reloadTodayForLevels({ listening: lvNum, writing: lvNum, reading: lvNum, speaking: lvNum }, `Semua skill disesuaikan ke Level ${lvNum} (${cefr})!`);
    });
    container.querySelectorAll('[data-ds-skill-lv]').forEach(sel => {
      sel.addEventListener('change', e => {
        const sk = e.target.getAttribute('data-ds-skill-lv');
        const lvNum = Number(e.target.value);
        const cur = getSkillLevelNums();
        cur[sk] = lvNum;
        const cefr = (LEVEL_INFO[lvNum] || LEVEL_INFO[2]).cefr;
        const label = sk.charAt(0).toUpperCase() + sk.slice(1);
        reloadTodayForLevels(cur, `Level ${label} diubah ke Level ${lvNum} (${cefr})!`);
      });
    container.querySelectorAll('[data-ds-auto-lv]').forEach(btn => {
      btn.addEventListener('click', e => {
        const sk = e.currentTarget.getAttribute('data-ds-auto-lv');
        const targetLv = Number(e.currentTarget.getAttribute('data-ds-auto-target'));
        const cur = getSkillLevelNums();
        cur[sk] = Math.min(6, Math.max(0, targetLv));
        const cefr = (LEVEL_INFO[cur[sk]] || LEVEL_INFO[2]).cefr;
        const label = sk.charAt(0).toUpperCase() + sk.slice(1);
        reloadTodayForLevels(cur, `Level ${label} disesuaikan ke Level ${cur[sk]} (${cefr}) berdasarkan performa terakhirmu!`);
      });
    document.getElementById('ds-wrt-retry-btn')?.addEventListener('click', () => {
      const today = dateKey();
      store.update(s => {
        const ses = ensureDailyState(s).sessions[today];
        if (!ses) return;
        const wAns = ses.answers.writing || {};
        const ev = wAns.aiEvaluation || {};
        wAns.retryTarget = {
          prevScore: typeof ev.score === 'number' ? ev.score : (ev.score ?? '-'),
          tip: String(ev.reason || ev.grammarFeedback || ev.vocabFeedback || 'Perbaiki grammar dan variasi kosakata.').slice(0, 180)
        };
        ses.answers.writing = wAns;
        ses.submitted.writing = false;
      });
      showToast(t('Target perbaikan tersimpan! Silakan perbaiki lalu nilai ulang.', 'Target saved! Edit your response and re-evaluate.'), 'info');
      render();
      document.getElementById('ds-wrt-paragraph')?.focus();
    });
    container.querySelectorAll('[data-ds-spk-retry]').forEach(btn => {
      btn.addEventListener('click', e => {
        const stepIdx = Number(e.currentTarget.getAttribute('data-ds-spk-retry'));
        const today = dateKey();
        store.update(s => {
          const ses = ensureDailyState(s).sessions[today];
          if (!ses) return;
          ses.answers.speaking.stepAnswers = ses.answers.speaking.stepAnswers || {};
          const sa = ses.answers.speaking.stepAnswers[stepIdx] || {};
          const ev = sa.aiEvaluation || {};
          sa.retryTarget = {
            prevBand: ev.band || ev.overallBand || '-',
            tip: String(ev.grammar || ev.vocabulary || ev.correction || 'Perpanjang jawaban dan perbaiki kejelasan kalimat.').slice(0, 180)
          };
          ses.answers.speaking.stepAnswers[stepIdx] = sa;
        });
        showToast(t('Target perbaikan dipasang! Rekam/ketik ulang jawaban soal ini.', 'Improvement target set! Retry this question.'), 'info');
        render();
        container.querySelector(`[data-ds-spk-text="${stepIdx}"]`)?.focus();
      });
    });
    });
    });
    document.getElementById('ds-free-mode')?.addEventListener('change', e => {
      store.update(s => { ensureDailyState(s).settings.freeMode = e.target.checked; });
      render();
    });
    document.getElementById('ds-minutes-select')?.addEventListener('change', e => {
      store.update(s => { ensureDailyState(s).settings.minutesPerSkill = Number(e.target.value); });
      render();
    });
    document.getElementById('ds-lang-select')?.addEventListener('change', e => {
      store.update(s => { ensureDailyState(s).settings.uiLang = e.target.value; });
      render();
    });
    document.getElementById('ds-reminder-time')?.addEventListener('change', e => {
      store.update(s => { ensureDailyState(s).settings.reminderTime = e.target.value; });
    });
    document.getElementById('ds-reminder-toggle')?.addEventListener('click', async () => {
      const currentlyOn = Boolean(store.getState().dailyStudy?.settings?.reminderEnabled);
      if (!currentlyOn && 'Notification' in window && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch {}
      }
      store.update(s => { ensureDailyState(s).settings.reminderEnabled = !currentlyOn; });
      showToast(!currentlyOn ? 'Pengingat Belajar Harian diaktifkan.' : 'Pengingat dimatikan.', 'info');
      render();
    });

    // Listening
    document.getElementById('ds-tts-rate')?.addEventListener('change', e => {
      ttsRate = Number(e.target.value) || 1.0;
    });
    document.getElementById('ds-tts-play')?.addEventListener('click', () => {
      if (!('speechSynthesis' in window)) return;
      if (ttsStatus === 'playing') {
        window.speechSynthesis.pause();
        ttsStatus = 'paused';
        render();
        return;
      }
      if (ttsStatus === 'paused') {
        window.speechSynthesis.resume();
        ttsStatus = 'playing';
        render();
        return;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(session.contentSnapshot.listening.transcript);
      u.lang = 'en-GB';
      u.rate = ttsRate;
      u.onend = () => { ttsStatus = 'idle'; render(); };
      ttsStatus = 'playing';
      window.speechSynthesis.speak(u);
      render();
    });
    document.getElementById('ds-tts-replay')?.addEventListener('click', () => {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(session.contentSnapshot.listening.transcript);
      u.lang = 'en-GB';
      u.rate = ttsRate;
      u.onend = () => { ttsStatus = 'idle'; render(); };
      ttsStatus = 'playing';
      window.speechSynthesis.speak(u);
      render();
    });
    document.getElementById('ds-tts-stop')?.addEventListener('click', () => { stopMedia(); render(); });

    container.querySelectorAll('[data-ds-lis-q]').forEach(el => {
      const evt = el.type === 'radio' ? 'change' : 'input';
      el.addEventListener(evt, e => {
        const qid = e.target.getAttribute('data-ds-lis-q');
        store.update(s => {
          const ses = ensureDailyState(s).sessions[dateKey()];
          if (ses) ses.answers.listening[qid] = e.target.value;
        });
      });
    });

    document.getElementById('ds-lis-submit')?.addEventListener('click', () => {
      const qs = session.contentSnapshot.listening.questions || [];
      let ok = 0;
      const today = dateKey();
      qs.forEach(q => {
        const val = store.getState().dailyStudy.sessions[today]?.answers?.listening?.[q.id] || '';
        const pass = q.type === 'fill'
          ? [q.answer, ...(q.alternatives || [])].some(a => normalizeAns(val) === normalizeAns(a))
          : normalizeAns(val) === normalizeAns(q.answer);
        if (pass) ok += 1;
        else addErrorItem({ skill: 'Listening', prompt: q.prompt, userAnswer: val, correction: q.answer, reason: q.explanation, source: `${session.themeTitleId} (${today})` });
      });
      const pct = Math.round((ok / Math.max(1, qs.length)) * 100);
      store.update(s => {
        const ses = ensureDailyState(s).sessions[today];
        if (ses) {
          ses.submitted.listening = true;
          ses.status.listening = 'completed';
          ses.scores.listening = pct;
        }
      });
      awardXp(20);
      showToast(`Listening selesai! Skor: ${pct}% (+20 XP)`, 'success');
      render();
    });
    document.getElementById('ds-go-writing')?.addEventListener('click', () => { stopMedia(); activeTab = 'writing'; render(); });

    // Writing
    const syncWrt = (field, val) => store.update(s => {
      const ses = ensureDailyState(s).sessions[dateKey()];
      if (ses) ses.answers.writing[field] = val;
    });
    document.getElementById('ds-wrt-scramble')?.addEventListener('input', e => syncWrt('scramble', e.target.value));
    document.getElementById('ds-wrt-translate')?.addEventListener('input', e => syncWrt('translate', e.target.value));
    document.getElementById('ds-wrt-paragraph')?.addEventListener('input', e => {
      syncWrt('paragraph', e.target.value);
      const wc = document.getElementById('ds-wrt-wc');
      if (wc) wc.textContent = `${e.target.value.trim() ? e.target.value.trim().split(/\s+/).length : 0} kata`;
    });

    document.getElementById('ds-wrt-save')?.addEventListener('click', () => {
      const today = dateKey();
      const ans = store.getState().dailyStudy.sessions[today]?.answers?.writing || {};
      const wordCount = (ans.paragraph || '').trim() ? ans.paragraph.trim().split(/\s+/).length : 0;
      const scrambleOk = normalizeAns(ans.scramble) === normalizeAns(session.contentSnapshot.writing.scramble.answer);
      if (ans.scramble?.trim() && !scrambleOk) {
        addErrorItem({
          skill: 'Writing',
          prompt: session.contentSnapshot.writing.scramble.prompt,
          userAnswer: ans.scramble,
          correction: session.contentSnapshot.writing.scramble.answer,
          reason: session.contentSnapshot.writing.scramble.explanation,
          source: `${session.themeTitleId} (${today})`
        });
      }
      const baseScore = Math.min(100, Math.round(
        (scrambleOk ? 25 : (ans.scramble?.trim() ? 10 : 0)) +
        (ans.translate?.trim() ? 25 : 0) +
        Math.min(50, Math.round((wordCount / 50) * 50))
      ));
      store.update(s => {
        const ses = ensureDailyState(s).sessions[today];
        if (ses) {
          ses.submitted.writing = true;
          ses.status.writing = 'completed';
          ses.scores.writing = Math.max(ses.scores.writing || 0, baseScore);
        }
      });
      awardXp(20);
      showToast('Writing tersimpan & pembahasan dibuka! (+20 XP)', 'success');
      render();
    });

    document.getElementById('ds-wrt-ai')?.addEventListener('click', async () => {
      const today = dateKey();
      const ses = store.getState().dailyStudy.sessions[today];
      const ans = ses?.answers?.writing || {};
      const wPack = ses?.contentSnapshot?.writing || {};
      if (!(ans.scramble || ans.paragraph || ans.translate || '').trim()) {
        showToast('Isi minimal satu soal Writing terlebih dahulu.', 'warning');
        return;
      }
      aiBusy = true; render();
      try {
        const prompt = `Evaluasi SELURUH 3 soal latihan Writing harian berikut dalam Bahasa Indonesia secara jujur dan ketat. Kembalikan JSON valid tanpa markdown:
{"score": 78, "scrambleFeedback": "Analisis jawaban Susun Kalimat vs kunci", "translateFeedback": "Analisis terjemahan vs kalimat Indonesia & makna target", "paragraphFeedback": "Analisis khusus jawaban Paragraf Singkat (kesesuaian instruksi, alur ide, dan hal yang kurang)", "grammarFeedback": "Analisis grammar semua jawaban", "vocabFeedback": "Analisis variasi & ketepatan kosakata", "reason": "Ringkasan kekurangan utama agar pengguna tahu bagian mana yang harus diperbaiki", "improvedSample": "Contoh perbaikan paragraf alami Band 7.5+"}

1) Susun Kalimat
Kunci benar: "${wPack.scramble?.answer || ''}"
Jawaban pengguna: "${ans.scramble || '(kosong)'}"

2) Terjemahan
Kalimat Indonesia: "${wPack.translate?.promptId || wPack.translate?.id || ''}"
Contoh rujukan: "${wPack.translate?.sample || wPack.translate?.en || ''}"
Jawaban pengguna: "${ans.translate || '(kosong)'}"

3) Paragraf Singkat
Instruksi: "${wPack.promptTask || ''}"
Jawaban pengguna: "${ans.paragraph || '(kosong)'}"`;
        const { parsed } = await callGeminiJson(prompt);
        store.update(s => {
          const ses = ensureDailyState(s).sessions[today];
          if (ses) {
            ses.answers.writing.aiEvaluation = parsed;
            if (typeof parsed.score === 'number') ses.scores.writing = parsed.score;
          }
        });
        showToast('Koreksi AI Writing selesai!', 'success');
      } catch (err) {
        showToast(err.message || 'Gagal menghubungi layanan AI.', 'error');
      } finally {
        aiBusy = false; render();
      }
    });
    document.getElementById('ds-go-reading')?.addEventListener('click', () => { activeTab = 'reading'; render(); });

    // Reading glossary
    container.querySelectorAll('[data-ds-word]').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = btn.getAttribute('data-ds-word');
        const g = session.contentSnapshot.reading.glossary || {};
        selectedWordInfo = { word: w, meaning: g[w] || '-' };
        render();
      });
    });
    document.getElementById('ds-save-word-btn')?.addEventListener('click', () => {
      if (!selectedWordInfo) return;
      const ok = addVocabItem({
        word: selectedWordInfo.word,
        meaning: selectedWordInfo.meaning,
        example: `Dari bacaan: ${session.contentSnapshot.reading.title}`,
        source: `${session.themeTitleId} (${dateKey()})`
      });
      showToast(ok ? `"${selectedWordInfo.word}" disimpan ke Vocabulary Bank!` : 'Kata sudah ada di Vocabulary Bank.', ok ? 'success' : 'info');
      render();
    });

    container.querySelectorAll('[data-ds-read-q]').forEach(el => {
      el.addEventListener('change', e => {
        const qid = e.target.getAttribute('data-ds-read-q');
        store.update(s => {
          const ses = ensureDailyState(s).sessions[dateKey()];
          if (ses) ses.answers.reading.choices[qid] = e.target.value;
        });
      });
    });
    document.getElementById('ds-read-summary')?.addEventListener('input', e => {
      store.update(s => {
        const ses = ensureDailyState(s).sessions[dateKey()];
        if (ses) ses.answers.reading.summary = e.target.value;
      });
    });
    document.getElementById('ds-read-submit')?.addEventListener('click', () => {
      const today = dateKey();
      const qs = session.contentSnapshot.reading.questions || [];
      let ok = 0;
      const wrongItems = [];
      qs.forEach(q => {
        const val = store.getState().dailyStudy.sessions[today]?.answers?.reading?.choices?.[q.id] || '';
        if (normalizeAns(val) === normalizeAns(q.answer)) ok += 1;
        else {
          addErrorItem({ skill: 'Reading', prompt: q.prompt, userAnswer: val, correction: q.answer, reason: q.explanation, source: `${session.themeTitleId} (${today})` });
          wrongItems.push({
            prompt: q.prompt || 'Soal Reading',
            userAnswer: val || '(belum dijawab)',
            correctAnswer: String(q.answer),
            explanation: q.explanation || ''
          });
        }
      });
      const pct = Math.round((ok / Math.max(1, qs.length)) * 100);
      store.update(s => {
        const ses = ensureDailyState(s).sessions[today];
        if (ses) {
          ses.submitted.reading = true;
          ses.status.reading = 'completed';
          ses.scores.reading = pct;
        }
      });
      awardXp(20);
      showToast(`Reading selesai! Skor: ${pct}% (+20 XP)`, 'success');
      render();
      try {
        window.dispatchEvent(new CustomEvent('ielts:quiz-submitted', {
          detail: { module: 'reading', title: session.themeTitleId || 'Belajar Harian Reading', correct: ok, total: qs.length, wrongItems }
        }));
      } catch {}
    });
    document.getElementById('ds-go-speaking')?.addEventListener('click', () => { activeTab = 'speaking'; render(); });

    // Speaking (per-question)
    container.querySelectorAll('[data-ds-spk-step-text]').forEach(ta => {
      ta.addEventListener('input', e => {
        const sIdx = Number(e.target.getAttribute('data-ds-spk-step-text'));
        const val = e.target.value;
        store.update(s => {
          const ses = ensureDailyState(s).sessions[dateKey()];
          if (!ses) return;
          ses.answers.speaking.stepAnswers = ses.answers.speaking.stepAnswers || {};
          ses.answers.speaking.stepAnswers[sIdx] = ses.answers.speaking.stepAnswers[sIdx] || {};
          ses.answers.speaking.stepAnswers[sIdx].text = val;
        });
        const wcEl = container.querySelector(`[data-ds-spk-wc="${sIdx}"]`);
        if (wcEl) wcEl.textContent = `${val.trim() ? val.trim().split(/\s+/).length : 0} ${t('kata', 'words')}`;
      });
    });

    container.querySelectorAll('[data-ds-spk-rec]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sIdx = Number(btn.getAttribute('data-ds-spk-rec'));
        if (!navigator.mediaDevices?.getUserMedia) {
          showToast('Mikrofon tidak tersedia. Gunakan kolom jawaban teks.', 'warning');
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          recChunks = [];
          mediaRecorder = new MediaRecorder(stream);
          stepAudioMimes[sIdx] = mediaRecorder.mimeType || 'audio/webm';
          mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recChunks.push(e.data); };
          mediaRecorder.onstop = () => {
            const blob = new Blob(recChunks, { type: stepAudioMimes[sIdx] });
            stepAudioBlobs[sIdx] = blob;
            if (stepAudioUrls[sIdx]) URL.revokeObjectURL(stepAudioUrls[sIdx]);
            stepAudioUrls[sIdx] = URL.createObjectURL(blob);
            stream.getTracks().forEach(tr => tr.stop());
            recordingStepIdx = null;
            render();
          };
          mediaRecorder.start();
          recordingStepIdx = sIdx;

          const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
          if (SpeechRec) {
            try {
              recognition = new SpeechRec();
              recognition.lang = 'en-US';
              recognition.continuous = true;
              recognition.onresult = ev => {
                let txt = '';
                for (let i = ev.resultIndex; i < ev.results.length; i++) {
                  if (ev.results[i].isFinal) txt += ev.results[i][0].transcript + ' ';
                }
                if (txt) {
                  let updatedText = '';
                  store.update(s => {
                    const ses = ensureDailyState(s).sessions[dateKey()];
                    if (!ses) return;
                    ses.answers.speaking.stepAnswers = ses.answers.speaking.stepAnswers || {};
                    const prev = ses.answers.speaking.stepAnswers[sIdx]?.text || '';
                    updatedText = `${prev} ${txt}`.trim();
                    ses.answers.speaking.stepAnswers[sIdx] = {
                      ...(ses.answers.speaking.stepAnswers[sIdx] || {}),
                      text: updatedText
                    };
                  });
                  const ta = container.querySelector(`[data-ds-spk-step-text="${sIdx}"]`);
                  if (ta) ta.value = updatedText;
                  const wcEl = container.querySelector(`[data-ds-spk-wc="${sIdx}"]`);
                  if (wcEl) wcEl.textContent = `${updatedText ? updatedText.split(/\s+/).length : 0} ${t('kata', 'words')}`;
                }
              };
              recognition.start();
            } catch {}
          }
          render();
        } catch {
          showToast('Izin mikrofon ditolak. Anda tetap bisa menjawab lewat teks.', 'warning');
        }
      });
    });

    container.querySelectorAll('[data-ds-spk-stop]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (recognition) { try { recognition.stop(); } catch {} recognition = null; }
        if (mediaRecorder && recordingStepIdx !== null) mediaRecorder.stop();
      });
    });

    container.querySelectorAll('[data-ds-spk-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sIdx = Number(btn.getAttribute('data-ds-spk-del'));
        if (stepAudioUrls[sIdx]) { URL.revokeObjectURL(stepAudioUrls[sIdx]); delete stepAudioUrls[sIdx]; }
        delete stepAudioBlobs[sIdx];
        showToast('Rekaman lokal soal ini dihapus.', 'info');
        render();
      });
    });

    container.querySelectorAll('[data-ds-spk-ai-step]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sIdx = Number(btn.getAttribute('data-ds-spk-ai-step'));
        const today = dateKey();
        const rawStepObj = session.contentSnapshot.speaking.steps?.[sIdx]; const stepObj = typeof rawStepObj === 'string' ? { stage: `Langkah ${sIdx + 1}`, prompt: rawStepObj } : (rawStepObj || {});
        const stepAns = store.getState().dailyStudy.sessions[today]?.answers?.speaking?.stepAnswers?.[sIdx] || {};
        const textVal = (stepAns.text || '').trim();
        const blobVal = stepAudioBlobs[sIdx] || null;
        if (!blobVal && !textVal) {
          showToast('Rekam suara atau isi jawaban teks untuk soal ini terlebih dahulu.', 'warning');
          return;
        }
        const wc = textVal ? textVal.split(/\s+/).length : 0;
        aiBusyStep = sIdx;
        render();
        try {
          const strictPrompt = [
            'Anda adalah Penguji Speaking Bahasa Inggris yang KETAT, OBJEKTIF, dan JUJUR. JANGAN memanjakan pengguna atau memberi nilai tinggi secara sopan.',
            'ATURAN SKOR (0–100):\n'
            + '- 0–39: jawaban sangat pendek/tidak lengkap (<15 kata atau 1 kalimat sederhana), salah konteks, atau terlalu banyak campur Bahasa Indonesia.\n'
            + '- 40–54: masih sangat dasar, banyak kesalahan grammar pokok (tenses/verb/preposisi), jeda/filler berat, kosakata sangat terbatas.\n'
            + '- 55–69: dapat dipahami tetapi masih kaku, kurang elaborasi, ada beberapa kesalahan grammar nyata dan pengulangan kata.\n'
            + '- 70–84: jawaban cukup panjang, relevan, lancar, hanya sedikit kesalahan kecil.\n'
            + '- 85–100: HANYA jika sangat lancar, terstruktur, akurat, dan kosakata bervariasi secara alami.',
            `Tahap: ${stepObj.stage || 'Speaking'}`,
            `Pertanyaan: ${stepObj.prompt || ''}`,
            `Input: ${blobVal ? 'Audio rekaman dilampirkan' : 'HANYA TEKS (tanpa audio)'}${textVal ? ` • ${wc} kata` : ''}`,
            textVal ? `Transkrip / Jawaban: "${textVal}"` : 'Catatan: kandidat hanya mengirimkan audio.',
            blobVal
              ? 'Nilai pelafalan berdasarkan kejelasan bunyi, stress, dan intonasi yang benar-benar terdengar di audio.'
              : 'PENTING: Karena tidak ada audio, tulis pronunciation: "Tidak dinilai (tidak ada rekaman audio)". Jangan pernah menebak pelafalan dari teks.',
            'Kembalikan JSON valid tanpa markdown code block:',
            '{"score": <integer 0-100>, "fluency": "<kritik jujur relevansi, panjang, dan kelancaran>", "grammar": "<kutip kesalahan nyata & perbaiki>", "vocabulary": "<kritik jujur variasi kosakata>", "pronunciation": "<penilaian audio atau tidak dinilai>", "correction": "<contoh versi jawaban lebih baik 2-3 kalimat>"}'
          ].join('\n\n');

          const { parsed, audioAttached } = await callGeminiJson(strictPrompt, blobVal, stepAudioMimes[sIdx] || 'audio/webm');
          store.update(s => {
            const ses = ensureDailyState(s).sessions[today];
            if (!ses) return;
            ses.answers.speaking.stepAnswers = ses.answers.speaking.stepAnswers || {};
            ses.answers.speaking.stepAnswers[sIdx] = {
              ...(ses.answers.speaking.stepAnswers[sIdx] || {}),
              aiEvaluation: { ...parsed, audioAnalyzed: audioAttached }
            };
            const scores = Object.values(ses.answers.speaking.stepAnswers)
              .map(x => Number(x?.aiEvaluation?.score))
              .filter(n => Number.isFinite(n));
            if (scores.length) {
              ses.scores.speaking = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
            }
          });
          showToast('Penilaian objektif AI selesai!', 'success');
        } catch (err) {
          showToast(err.message || 'Gagal menghubungi layanan AI.', 'error');
        } finally {
          aiBusyStep = null;
          render();
        }
      });
    });

    document.getElementById('ds-spk-done')?.addEventListener('click', () => {
      const today = dateKey();
      const sesNow = store.getState().dailyStudy.sessions[today];
      const stepAnswers = sesNow?.answers?.speaking?.stepAnswers || {};
      const answeredCount = Object.keys(stepAnswers).filter(k => (stepAnswers[k]?.text || '').trim() || stepAudioBlobs[k]).length;
      if (!answeredCount) {
        showToast('Jawab atau rekam minimal 1 pertanyaan Speaking terlebih dahulu.', 'warning');
        return;
      }
      store.update(s => {
        const ses = ensureDailyState(s).sessions[today];
        if (!ses) return;
        ses.submitted.speaking = true;
        ses.status.speaking = 'completed';
      });
      awardXp(20);
      showToast('Speaking selesai! (+20 XP)', 'success');
      render();
    });

    // Vocab Bank
    document.getElementById('ds-vb-add')?.addEventListener('click', () => {
      const w = document.getElementById('ds-vb-word')?.value || '';
      const m = document.getElementById('ds-vb-meaning')?.value || '';
      const ex = document.getElementById('ds-vb-example')?.value || '';
      if (!w.trim()) return;
      const ok = addVocabItem({ word: w, meaning: m, example: ex, source: `Manual (${dateKey()})` });
      showToast(ok ? 'Kata ditambahkan ke Vocabulary Bank.' : 'Kata sudah ada.', ok ? 'success' : 'info');
      render();
    });
    container.querySelectorAll('[data-ds-vb-review]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-ds-vb-review');
        const today = dateKey();
        store.update(s => {
          const v = ensureDailyState(s).vocabBank.find(x => x.id === id);
          if (!v) return;
          v.intervalIdx = Math.min(REVIEW_INTERVALS.length - 1, (v.intervalIdx || 0) + 1);
          v.nextReviewDate = addDaysKey(today, REVIEW_INTERVALS[v.intervalIdx]);
        });
        showToast('Jadwal pengulangan diperbarui.', 'success');
        render();
      });
    });
    container.querySelectorAll('[data-ds-vb-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-ds-vb-del');
        store.update(s => { ensureDailyState(s).vocabBank = ensureDailyState(s).vocabBank.filter(x => x.id !== id); });
        render();
      });
    });

    // Error Bank
    container.querySelectorAll('[data-ds-eb-review]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-ds-eb-review');
        const today = dateKey();
        store.update(s => {
          const e = ensureDailyState(s).errorBank.find(x => x.id === id);
          if (!e) return;
          e.intervalIdx = Math.min(REVIEW_INTERVALS.length - 1, (e.intervalIdx || 0) + 1);
          e.nextReviewDate = addDaysKey(today, REVIEW_INTERVALS[e.intervalIdx]);
        });
        showToast('Dijadwalkan ulang untuk pengulangan berikutnya.', 'success');
        render();
      });
    });
    container.querySelectorAll('[data-ds-eb-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-ds-eb-del');
        store.update(s => { ensureDailyState(s).errorBank = ensureDailyState(s).errorBank.filter(x => x.id !== id); });
        render();
      });
    });

    // Reading Summary AI Evaluation
    document.getElementById('ds-read-ai-btn')?.addEventListener('click', async () => {
      const ses = store.getState().dailyStudy?.sessions?.[dateKey()];
      const summaryText = (document.getElementById('ds-read-summary')?.value || ses?.answers?.reading?.summary || '').trim();
      if (!summaryText) {
        showToast('Tulis ringkasan singkat Anda terlebih dahulu.', 'warning');
        return;
      }
      readAiBusy = true;
      readAiError = null;
      render();
      try {
        const pack = ses.contentSnapshot.reading;
        const choices = ses.answers?.reading?.choices || {};
        const mcqSummary = (pack.questions || []).map((q, qi) => (
          `Soal ${qi + 1}: "${q.prompt || q.question || q.text || ''}" | Jawaban pengguna: "${choices[q.id] || '(belum dijawab)'}" | Kunci: "${q.answer}"`
        )).join('\n');
        const prompt = [
          'Anda adalah Penguji Bahasa Inggris IELTS yang ketat dan objektif. Evaluasi SELURUH soal Reading (pilihan ganda DAN ringkasan singkat) dalam format JSON valid tanpa markdown.',
          `Bacaan:\n${pack.passage}`,
          `Daftar Soal & Jawaban Pengguna:\n${mcqSummary || '(tidak ada soal MCQ)'}`,
          `Instruksi Ringkasan:\n${pack.summaryPrompt || 'Summarize the passage in 1-2 sentences.'}`,
          `Ringkasan Kandidat:\n"${summaryText}"`,
          `Kembalikan JSON persis seperti ini:
{
  "score": 78,
  "mcqFeedback": "Analisis singkat seluruh jawaban pilihan ganda (mana yang kurang tepat & kenapa berdasarkan teks)",
  "accuracyFeedback": "Analisis apakah ide utama bacaan sudah tertangkap akurat tanpa menyimpang (Bahasa Indonesia)",
  "languageFeedback": "Analisis grammar, ejaan, dan ketepatan kosakata (Bahasa Indonesia)",
  "sampleUpgrade": "Contoh ringkasan 1-2 kalimat Band 8.0+ dalam Bahasa Inggris alami"
}`
        ].join('\n\n');
        const { parsed: evalData } = await callGeminiJson(prompt);
        store.update(s => {
          const cur = ensureDailyState(s).sessions?.[dateKey()];
          if (cur) {
            cur.answers.reading = cur.answers.reading || { choices: {}, summary: '' };
            cur.answers.reading.summary = summaryText;
            cur.answers.reading.summaryAiEvaluation = evalData;
          }
        });
        showToast(`Penilaian AI Reading selesai! Skor: ${evalData.score ?? '-'}/100`, 'success');
      } catch (err) {
        readAiError = err.message || 'Gagal menilai ringkasan dengan AI.';
        showToast('Gagal menilai ringkasan dengan AI.', 'error');
      } finally {
        readAiBusy = false;
        render();
      }
    });

    // Retry Reading
    document.getElementById('ds-read-retry-btn')?.addEventListener('click', () => {
      store.update(s => {
        const cur = ensureDailyState(s).sessions?.[dateKey()];
        if (!cur) return;
        cur.completed.reading = false;
        cur.scores.reading = null;
        cur.answers.reading = { choices: {}, summary: '' };
      });
      readAiError = null;
      showToast('Reading direset — silakan kerjakan ulang untuk hasil lebih baik!', 'info');
      render();
    });

    // Retry Entire Daily Study Session
    document.getElementById('ds-retry-all-btn')?.addEventListener('click', () => {
      if (!confirm('Ulangi seluruh modul Belajar Harian hari ini? (Vocabulary Bank & Error Bank tetap aman tersimpan)')) return;
      store.update(s => {
        const cur = ensureDailyState(s).sessions?.[dateKey()];
        if (!cur) return;
        SKILL_ORDER.forEach(sk => {
          cur.completed[sk] = false;
          cur.scores[sk] = null;
        });
        cur.answers = {
          listening: { choices: {}, fills: {} },
          writing: { scramble: '', translate: '', paragraph: '', aiEvaluation: null },
          reading: { choices: {}, summary: '' },
          speaking: { stepAnswers: {}, stepEvaluations: {}, transcript: '', aiEvaluation: null }
        };
      });
      readAiError = null;
      showToast('Sesi Belajar Harian direset. Semangat mencoba lagi!', 'success');
      render();
    });

    // Settings: Auto-sync toggle & Sync Now button
    document.getElementById('ds-auto-sync-toggle')?.addEventListener('change', e => {
      const checked = Boolean(e.target.checked);
      store.update(s => {
        const ds = ensureDailyState(s);
        ds.settings = ds.settings || {};
        ds.settings.autoSyncLevel = checked;
        if (checked) {
          SKILL_ORDER.forEach(sk => {
            ds.levels[sk] = numLevelToCefr(getProfileSkillLevelNum(s, sk));
          });
        }
      });
      showToast(checked ? 'Level Belajar Harian kini otomatis mengikuti Placement Test.' : 'Mode level diubah ke Manual per skill.', 'success');
      render();
    });
    document.getElementById('ds-sync-now-btn')?.addEventListener('click', () => {
      store.update(s => {
        const ds = ensureDailyState(s);
        SKILL_ORDER.forEach(sk => {
          ds.levels[sk] = numLevelToCefr(getProfileSkillLevelNum(s, sk));
        });
      });
      showToast('Level disinkronkan dari Profil / hasil Placement Test!', 'success');
      render();
    });

    // Weekly / CEFR
    document.getElementById('ds-placement-toggle')?.addEventListener('click', () => {
      placementModalOpen = !placementModalOpen;
      render();
    });
    document.getElementById('ds-cefr-save')?.addEventListener('click', () => {
      store.update(s => {
        const ds = ensureDailyState(s);
        SKILL_ORDER.forEach(sk => {
          const sel = container.querySelector(`[data-ds-cefr="${sk}"]`);
          if (sel) ds.levels[sk] = sel.value;
        });
        ds.placementDone = true;
      });
      placementModalOpen = false;
      showToast('Level CEFR per skill disimpan.', 'success');
      render();
    });
    container.querySelectorAll('[data-ds-apply-lvl]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sk = btn.getAttribute('data-ds-apply-lvl');
        const nxt = btn.getAttribute('data-ds-next-lvl');
        store.update(s => { ensureDailyState(s).levels[sk] = nxt; });
        showToast(`Level ${SKILL_META[sk].label} naik ke ${nxt}!`, 'success');
        render();
      });
    });

    // History clear
    document.getElementById('ds-clear-data')?.addEventListener('click', () => {
      if (!confirm('Hapus seluruh riwayat, Vocabulary Bank, dan Error Bank Belajar Harian?')) return;
      Object.keys(stepAudioUrls).forEach(k => { URL.revokeObjectURL(stepAudioUrls[k]); delete stepAudioUrls[k]; delete stepAudioBlobs[k]; });
      store.update(s => { s.dailyStudy = getDefaultDailyState(); });
      showToast('Data Belajar Harian telah dihapus.', 'info');
      render();
    });
  }

  render();
}
