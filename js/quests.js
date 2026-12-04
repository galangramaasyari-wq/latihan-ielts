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

function countTodayCompletedItems(state, today) {
  const p = state.progress || {};
  const matchDate = val => typeof val === 'string' && val.startsWith(today);

  let count = 0;
  for (const v of Object.values(p.lessonsCompleted || {})) {
    if (matchDate(v) || v === true) count += 1;
  }
  for (const v of Object.values(p.grammarCompleted || {})) {
    if (matchDate(v) || v === true) count += 1;
  }
  for (const v of Object.values(p.listeningCompleted || {})) {
    if (matchDate(v) || v === true) count += 1;
  }
  for (const v of Object.values(p.readingCompleted || {})) {
    if (matchDate(v) || v === true) count += 1;
  }
  for (const v of Object.values(p.writingSubmissions || {})) {
    const dt = typeof v === 'string' ? v : v?.submittedAt || v?.date || '';
    if (matchDate(dt)) count += 1;
  }
  for (const v of Object.values(p.speakingAssessments || {})) {
    const dt = typeof v === 'string' ? v : v?.assessedAt || v?.date || '';
    if (matchDate(dt)) count += 1;
  }
  for (const m of p.mockResults || []) {
    const dt = typeof m === 'string' ? m : m?.completedAt || m?.date || '';
    if (matchDate(dt)) count += 1;
  }
  return count;
}

function countTodayVocabReviewed(state, today) {
  const vocabSrs = state.progress?.vocabSrs || {};
  let reviewed = 0;
  for (const entry of Object.values(vocabSrs)) {
    if (!entry || typeof entry !== 'object') continue;
    const lastRev = entry.lastReviewed || entry.updatedAt || entry.lastReviewDate || '';
    if (typeof lastRev === 'string' && lastRev.startsWith(today)) {
      reviewed += 1;
    } else if ((entry.reps || entry.reviews || 0) > 0 && !lastRev) {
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
      id: 'dq-minutes-15',
      icon: '⏱️',
      title: 'Belajar Aktif 15 Menit Hari Ini',
      route: 'listening',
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
  let changed = false;

  store.update(draft => {
    if (!draft.quests || typeof draft.quests !== 'object') {
      draft.quests = {};
      changed = true;
    }

    if (draft.quests.dailyDate !== today) {
      draft.quests.dailyDate = today;
      draft.quests.daily = buildDailyQuests(draft, today);
      changed = true;
    } else {
      const fresh = buildDailyQuests(draft, today);
      const prevMap = new Map((draft.quests.daily || []).map(q => [q.id, q]));
      draft.quests.daily = fresh.map(item => {
        const prev = prevMap.get(item.id);
        const claimed = Boolean(prev?.claimed);
        if (claimed !== Boolean(prev?.claimed)) changed = true;
        return { ...item, claimed };
      });
    }

    const weeklyXp = sumWeeklyXp(draft);
    if (draft.quests.weeklyWeekKey !== weekKey) {
      draft.quests.weeklyWeekKey = weekKey;
      draft.quests.weekly = {
        targetXp: WEEKLY_TARGET_XP,
        currentXp: weeklyXp,
        rewardXp: WEEKLY_REWARD_XP,
        claimed: false
      };
      changed = true;
    } else {
      const prevWeekly = draft.quests.weekly || {};
      const nextWeekly = {
        targetXp: WEEKLY_TARGET_XP,
        currentXp: weeklyXp,
        rewardXp: WEEKLY_REWARD_XP,
        claimed: Boolean(prevWeekly.claimed)
      };
      if (
        prevWeekly.currentXp !== nextWeekly.currentXp ||
        prevWeekly.claimed !== nextWeekly.claimed ||
        prevWeekly.targetXp !== nextWeekly.targetXp
      ) {
        draft.quests.weekly = nextWeekly;
        changed = true;
      }
    }
  });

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
