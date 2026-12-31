import { store } from './storage.js';
import { dateKey } from './gamification.js';

const DAILY_REWARD_XP = 50;
const WEEKLY_TARGET_XP = 250;
const WEEKLY_REWARD_XP = 150;

function getWeekKey(refDate = new Date()) {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const day = d.getDay(); // 0 (Minggu) .. 6 (Sabtu)
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return dateKey(d);
}

function isSameLocalDay(value, today) {
  if (!value) return false;
  if (typeof value === 'string') {
    if (value.startsWith(today)) return true;
    const parsed = new Date(value);
    return !Number.isNaN(parsed.getTime()) && dateKey(parsed) === today;
  }
  if (typeof value === 'number') {
    const parsed = new Date(value);
    return !Number.isNaN(parsed.getTime()) && dateKey(parsed) === today;
  }
  return false;
}

function countTodayCompletedItems(state, today) {
  const p = state.progress || {};
  let count = 0;

  for (const v of Object.values(p.lessonsCompleted || {})) {
    const dt = typeof v === 'object' && v !== null ? v.completedAt || v.updatedAt || v.date : v;
    if (isSameLocalDay(dt, today)) count += 1;
  }
  for (const v of Object.values(p.grammarCompleted || {})) {
    const dt = typeof v === 'object' && v !== null ? v.completedAt || v.updatedAt || v.date : v;
    if (isSameLocalDay(dt, today)) count += 1;
  }
  for (const v of Object.values(p.listeningCompleted || {})) {
    const dt = typeof v === 'object' && v !== null ? v.completedAt || v.updatedAt || v.date : v;
    if (isSameLocalDay(dt, today)) count += 1;
  }
  for (const v of Object.values(p.readingCompleted || {})) {
    const dt = typeof v === 'object' && v !== null ? v.completedAt || v.updatedAt || v.date : v;
    if (isSameLocalDay(dt, today)) count += 1;
  }
  for (const v of Object.values(p.writingSubmissions || {})) {
    const dt = typeof v === 'object' && v !== null ? v.submittedAt || v.updatedAt || v.date : v;
    if (isSameLocalDay(dt, today)) count += 1;
  }
  for (const v of Object.values(p.speakingAssessments || {})) {
    const dt = typeof v === 'object' && v !== null ? v.assessedAt || v.updatedAt || v.date : v;
    if (isSameLocalDay(dt, today)) count += 1;
  }
  for (const m of p.mockResults || []) {
    const dt = typeof m === 'object' && m !== null ? m.completedAt || m.updatedAt || m.date : m;
    if (isSameLocalDay(dt, today)) count += 1;
  }
  const dsStatus = state.dailyStudy?.sessions?.[today]?.status;
  if (dsStatus && typeof dsStatus === 'object') {
    count += ['listening', 'writing', 'reading', 'speaking'].filter(k => dsStatus[k] === 'completed').length;
  }
  return count;
}

function countTodayVocabReviewed(state, today) {
  const vocabSrs = state.progress?.vocabSrs || {};
  let reviewed = 0;
  for (const entry of Object.values(vocabSrs)) {
    if (!entry || typeof entry !== 'object') continue;
    const lastRev = entry.lastReviewed || entry.updatedAt || entry.lastReviewDate || '';
    if (isSameLocalDay(lastRev, today)) {
      reviewed += 1;
    }
  }
  return reviewed;
}

function sumWeeklyXp(state) {
  const activity = state.activity || {};
  const now = new Date();
  const currentWeek = getWeekKey(now);
  let total = 0;

  for (const [k, stat] of Object.entries(activity)) {
    if (!stat || typeof stat !== 'object') continue;
    const parts = k.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) continue;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    if (getWeekKey(d) === currentWeek) {
      total += Number(stat.xp) || 0;
    }
  }
  return total;
}

function buildDailyQuests(state, today) {
  const todayAct = state.activity?.[today] || { xp: 0, seconds: 0 };
  const minutesToday = Math.floor((Number(todayAct.seconds) || 0) / 60);
  const vocabToday = countTodayVocabReviewed(state, today);
  const sessionsToday = countTodayCompletedItems(state, today);

  return [
    {
      id: 'dq-vocab-5',
      icon: '🔤',
      title: 'Review / Pelajari 5 Kosakata',
      route: 'vocabulary',
      actionLabel: 'Buka Vocabulary →',
      current: Math.min(5, vocabToday),
      target: 5,
      rewardXp: DAILY_REWARD_XP,
      claimed: false
    },
    {
      id: 'dq-session-1',
      icon: '📘',
      title: 'Selesaikan 1 Latihan atau Materi',
      route: 'curriculum',
      actionLabel: 'Buka Kurikulum →',
      current: Math.min(1, sessionsToday),
      target: 1,
      rewardXp: DAILY_REWARD_XP,
      claimed: false
    },
    {
      id: 'dq-daily-2',
      icon: '📅',
      title: 'Selesaikan 2 Skill di Belajar Harian',
      route: 'daily-study',
      actionLabel: 'Buka Belajar Harian →',
      current: Math.min(2, ['listening', 'writing', 'reading', 'speaking'].filter(k => state.dailyStudy?.sessions?.[today]?.status?.[k] === 'completed').length),
      target: 2,
      rewardXp: DAILY_REWARD_XP,
      claimed: false
    },
    {
      id: 'dq-minutes-15',
      icon: '⏱️',
      title: 'Belajar Aktif 15 Menit Hari Ini',
      route: 'daily-study',
      actionLabel: 'Mulai Latihan →',
      current: Math.min(15, minutesToday),
      target: 15,
      rewardXp: DAILY_REWARD_XP,
      claimed: false
    }
  ];
}

export function ensureQuestsState() {
  const today = dateKey();
  const weekKey = getWeekKey();
  const current = store.getState();
  const prevQuests = current.quests || {};

  const freshDaily = buildDailyQuests(current, today);
  let nextDaily;
  if (prevQuests.dailyDate !== today) {
    nextDaily = freshDaily;
  } else {
    const prevMap = new Map((prevQuests.daily || []).map(q => [q.id, q]));
    nextDaily = freshDaily.map(item => {
      const prev = prevMap.get(item.id);
      return { ...item, claimed: Boolean(prev?.claimed) };
    });
  }

  const weeklyXp = sumWeeklyXp(current);
  const prevWeekly = prevQuests.weekly || {};
  const nextWeekly = prevQuests.weeklyWeekKey !== weekKey
    ? {
        targetXp: WEEKLY_TARGET_XP,
        currentXp: weeklyXp,
        rewardXp: WEEKLY_REWARD_XP,
        claimed: false
      }
    : {
        targetXp: WEEKLY_TARGET_XP,
        currentXp: weeklyXp,
        rewardXp: WEEKLY_REWARD_XP,
        claimed: Boolean(prevWeekly.claimed)
      };

  const dailyChanged =
    prevQuests.dailyDate !== today ||
    JSON.stringify(prevQuests.daily || []) !== JSON.stringify(nextDaily);

  const weeklyChanged =
    prevQuests.weeklyWeekKey !== weekKey ||
    prevWeekly.currentXp !== nextWeekly.currentXp ||
    prevWeekly.claimed !== nextWeekly.claimed ||
    prevWeekly.targetXp !== nextWeekly.targetXp;

  const changed = dailyChanged || weeklyChanged;

  // Hanya memanggil store.update() saat benar-benar ada perubahan agar tidak memicu auto-sync sia-sia
  if (changed) {
    store.update(draft => {
      draft.quests = {
        dailyDate: today,
        daily: nextDaily,
        weeklyWeekKey: weekKey,
        weekly: nextWeekly
      };
    });
  }

  return { changed, quests: store.getState().quests };
}

export function claimDailyQuest(questId) {
  ensureQuestsState();
  const today = dateKey();
  let reward = 0;

  store.update(draft => {
    const qList = draft.quests?.daily || [];
    const targetQuest = qList.find(q => q.id === questId);
    if (!targetQuest || targetQuest.claimed || targetQuest.current < targetQuest.target) return;

    targetQuest.claimed = true;
    reward = Number(targetQuest.rewardXp) || DAILY_REWARD_XP;

    draft.gamification.xp = (Number(draft.gamification.xp) || 0) + reward;
    if (!draft.activity[today]) {
      draft.activity[today] = { xp: 0, seconds: 0 };
    }
    draft.activity[today].xp = (Number(draft.activity[today].xp) || 0) + reward;
  });

  if (reward > 0) {
    ensureQuestsState();
  }
  return reward;
}

export function claimWeeklyQuest() {
  ensureQuestsState();
  const today = dateKey();
  let reward = 0;

  store.update(draft => {
    const w = draft.quests?.weekly;
    if (!w || w.claimed || (Number(w.currentXp) || 0) < (Number(w.targetXp) || WEEKLY_TARGET_XP)) {
      return;
    }
    w.claimed = true;
    reward = Number(w.rewardXp) || WEEKLY_REWARD_XP;

    draft.gamification.xp = (Number(draft.gamification.xp) || 0) + reward;
    if (!draft.activity[today]) {
      draft.activity[today] = { xp: 0, seconds: 0 };
    }
    draft.activity[today].xp = (Number(draft.activity[today].xp) || 0) + reward;
  });

  if (reward > 0) {
    ensureQuestsState();
  }
  return reward;
}
