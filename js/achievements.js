import { store } from './storage.js';
import { escapeHtml, showToast } from './utils.js';
import { bumpActivity } from './gamification.js';

export function getLearnerRank(xp) {
  if (xp >= 1500) return { title: 'IELTS Grand Scholar', progress: 100 };
  if (xp >= 1000) return { title: 'IELTS Scholar', progress: Math.round(((xp - 1000) / 500) * 100) };
  if (xp >= 500) return { title: 'Band Builder', progress: Math.round(((xp - 500) / 500) * 100) };
  if (xp >= 200) return { title: 'Focused Learner', progress: Math.round(((xp - 200) / 300) * 100) };
  return { title: 'Starter', progress: Math.min(100, Math.round((xp / 200) * 100)) };
}

function isConditionMet(condition, s) {
  const count = obj => Object.keys(obj || {}).length;
  switch (condition) {
    case 'always': return true;
    case 'vocab_5': return count(s.progress.vocabSrs) >= 5;
    case 'vocab_25': return count(s.progress.vocabSrs) >= 25;
    case 'vocab_50': return count(s.progress.vocabSrs) >= 50;
    case 'lesson_5': return count(s.progress.lessonsCompleted) >= 5;
    case 'grammar_5': return count(s.progress.grammarCompleted) >= 5;
    case 'reading_3': return count(s.progress.readingCompleted) >= 3;
    case 'listening_3': return count(s.progress.listeningCompleted) >= 3;
    case 'writing_1': return count(s.progress.writingSubmissions) >= 1;
    case 'speaking_3': return count(s.progress.speakingAssessments) >= 3;
    case 'mock_1': return (s.progress.mockResults || []).length >= 1;
    case 'mock_3': return (s.progress.mockResults || []).length >= 3;
    case 'streak_3': return (s.gamification.bestStreak || 0) >= 3;
    case 'streak_7': return (s.gamification.bestStreak || 0) >= 7;
    default: return false;
  }
}

let evaluating = false;

/**
 * Evaluasi lencana. Aman dipanggil dari subscriber store (dijaga dari rekursi).
 * Hadiah XP lencana dibayarkan sekali saat lencana terbuka, lalu muncul toast.
 */
export function evaluateAchievements(achievements = []) {
  if (evaluating || !achievements.length) return;
  evaluating = true;
  try {
    let progressed = true;
    while (progressed) {
      progressed = false;
      const s = store.getState();
      const unlocked = new Set(s.gamification.unlockedAchievements || []);
      const newly = achievements.filter(a => !unlocked.has(a.id) && isConditionMet(a.condition, s));
      if (!newly.length) break;

      const reward = newly.reduce((sum, a) => sum + (a.xpReward || 0), 0);
      store.update(st => {
        const set = new Set(st.gamification.unlockedAchievements || []);
        newly.forEach(a => set.add(a.id));
        st.gamification.unlockedAchievements = Array.from(set);
        st.gamification.xp = (st.gamification.xp || 0) + reward;
        bumpActivity(st, { xp: reward });
      });
      newly.forEach(a => showToast(`🏆 Lencana terbuka: ${a.title} (+${a.xpReward} XP)`, 'success'));
      progressed = true;
    }
  } finally {
    evaluating = false;
  }
}

export function renderAchievementsView(container, appData) {
  evaluateAchievements(appData.achievements);
  const state = store.getState();
  const unlocked = new Set(state.gamification.unlockedAchievements || []);
  const list = appData.achievements || [];

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;display:flex;align-items:center;gap:16px;">
      <img src="assets/illustrations/achievement-crest.svg" alt="Crest" width="64" height="64" />
      <div>
        <h2>Pencapaian & XP (${state.gamification.xp} XP)</h2>
        <p>Terbuka: <strong>${unlocked.size} / ${list.length}</strong> lencana • Streak terbaik: <strong>${state.gamification.bestStreak || 0}</strong> hari</p>
      </div>
    </div>
    <div class="lesson-grid">
      ${list.map(a => {
        const isOpen = unlocked.has(a.id);
        return `
          <div class="card" style="opacity:${isOpen ? '1' : '0.6'};">
            <div class="card-header">
              <strong>${isOpen ? '🏆' : '🔒'} ${escapeHtml(a.title)}</strong>
              <span class="badge-tag">+${a.xpReward} XP</span>
            </div>
            <p>${escapeHtml(a.description)}</p>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
