import { store } from './storage.js';

/** Tanggal lokal (bukan UTC) dalam format YYYY-MM-DD. */
export function dateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysBetween(a, b) {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  const da = Date.UTC(pa[0], pa[1] - 1, pa[2]);
  const db = Date.UTC(pb[0], pb[1] - 1, pb[2]);
  return Math.round((db - da) / 86400000);
}

/** Streak yang ditampilkan: 0 jika terakhir aktif lebih dari kemarin. */
export function effectiveStreak(state = store.getState()) {
  const g = state.gamification;
  if (!g.lastActiveDate) return 0;
  const gap = daysBetween(g.lastActiveDate, dateKey());
  return gap <= 1 ? g.streak || 0 : 0;
}

/** Catat aktivitas hari ini (dipanggil di dalam store.update). Mengelola streak otomatis. */
export function bumpActivity(s, { xp = 0, seconds = 0 } = {}) {
  const today = dateKey();
  s.activity = s.activity || {};
  const day = s.activity[today] || { xp: 0, seconds: 0 };
  day.xp += xp;
  day.seconds += seconds;
  s.activity[today] = day;

  const g = s.gamification;
  if (g.lastActiveDate !== today) {
    const gap = g.lastActiveDate ? daysBetween(g.lastActiveDate, today) : Infinity;
    g.streak = gap === 1 ? (g.streak || 0) + 1 : 1;
    g.lastActiveDate = today;
  }
  g.bestStreak = Math.max(g.bestStreak || 0, g.streak || 0);

  // Simpan hanya 120 hari terakhir agar penyimpanan tetap ramping.
  const keys = Object.keys(s.activity).sort();
  if (keys.length > 120) keys.slice(0, keys.length - 120).forEach(k => delete s.activity[k]);
}

/** Tambah XP (satu pintu agar streak & aktivitas harian ikut tercatat). */
export function awardXp(amount) {
  const gained = Math.max(0, Math.round(amount));
  store.update(s => {
    s.gamification.xp = (s.gamification.xp || 0) + gained;
    bumpActivity(s, { xp: gained });
  });
  return gained;
}

/**
 * Simpan hasil latihan & beri XP hanya untuk PENINGKATAN skor terbaik.
 * Mencegah XP farming dengan mengirim ulang jawaban yang sama.
 * @returns {number} XP yang diperoleh kali ini
 */
export function recordScore(bucket, id, payload, xpPerCorrect = 10) {
  let gained = 0;
  store.update(s => {
    s.progress[bucket] = s.progress[bucket] || {};
    const prev = s.progress[bucket][id] || null;
    const prevBest = prev ? (prev.bestCorrect ?? prev.correct ?? 0) : 0;
    const best = Math.max(prevBest, payload.correct || 0);
    gained = (best - prevBest) * xpPerCorrect;
    s.progress[bucket][id] = {
      ...(prev || {}),
      ...payload,
      bestCorrect: best,
      attempts: (prev?.attempts || 0) + 1,
      updatedAt: Date.now()
    };
    s.gamification.xp = (s.gamification.xp || 0) + gained;
    bumpActivity(s, { xp: gained });
  });
  return gained;
}

/** Timer waktu belajar aktif: hanya berjalan saat tab terlihat dan ada interaksi < 90 dtk. */
let timerStarted = false;
export function startStudyTimer() {
  if (timerStarted) return;
  timerStarted = true;
  const TICK = 15;
  let lastInteraction = 0;
  const mark = () => { lastInteraction = Date.now(); };
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(evt =>
    window.addEventListener(evt, mark, { passive: true })
  );
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastInteraction > 90000) return;
    store.update(s => bumpActivity(s, { seconds: TICK }));
  }, TICK * 1000);
}

export function todayStats(state = store.getState()) {
  const day = state.activity?.[dateKey()] || { xp: 0, seconds: 0 };
  return { xp: day.xp || 0, minutes: Math.floor((day.seconds || 0) / 60), seconds: day.seconds || 0 };
}

/** 7 hari terakhir (terlama → terbaru). */
export function lastDays(n = 7, state = store.getState()) {
  const out = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = dateKey(d);
    const day = state.activity?.[key] || { xp: 0, seconds: 0 };
    out.push({
      key,
      label: d.toLocaleDateString('id-ID', { weekday: 'short' }),
      minutes: Math.round((day.seconds || 0) / 60),
      xp: day.xp || 0,
      isToday: i === 0
    });
  }
  return out;
}
