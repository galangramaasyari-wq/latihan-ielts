import { store } from './storage.js';

export function getLearnerRank(xp) {
  if (xp >= 1500) return { title: 'IELTS Grand Scholar', progress: 100 };
  if (xp >= 1000) return { title: 'IELTS Scholar', progress: Math.round(((xp - 1000) / 500) * 100) };
  if (xp >= 500) return { title: 'Band Builder', progress: Math.round(((xp - 500) / 500) * 100) };
  if (xp >= 200) return { title: 'Focused Learner', progress: Math.round(((xp - 200) / 300) * 100) };
  return { title: 'Starter', progress: Math.min(100, Math.round((xp / 200) * 100)) };
}

export function evaluateAchievements(achievements = []) {
  const s = store.getState();
  const unlocked = new Set(s.gamification.unlockedAchievements || []);
  const vocabCount = Object.keys(s.progress.vocabSrs || {}).length;
  const lessonCount = Object.keys(s.progress.lessonsCompleted || {}).length;
  const grammarCount = Object.keys(s.progress.grammarCompleted || {}).length;
  const readingCount = Object.keys(s.progress.readingCompleted || {}).length;
  const listeningCount = Object.keys(s.progress.listeningCompleted || {}).length;
  const writingCount = Object.keys(s.progress.writingSubmissions || {}).length;
  const speakingCount = Math.max(
    Number(s.progress.speakingPracticed || 0),
    Object.keys(s.progress.speakingAssessments || {}).length
  );
  const placementDone = Boolean(s.progress.placementCompleted);
  const mockCount = (s.progress.mockResults || []).length;

  let changed = false;
  let bonusXp = 0;

  for (const ach of achievements) {
    if (unlocked.has(ach.id)) continue;
    let ok = false;
    if (ach.condition === 'always') ok = true;
    if (ach.condition === 'placement_1' && placementDone) ok = true;
    if (ach.condition === 'vocab_5' && vocabCount >= 5) ok = true;
    if (ach.condition === 'vocab_25' && vocabCount >= 25) ok = true;
    if (ach.condition === 'vocab_50' && vocabCount >= 50) ok = true;
    if (ach.condition === 'lesson_5' && lessonCount >= 5) ok = true;
    if (ach.condition === 'lesson_15' && lessonCount >= 15) ok = true;
    if (ach.condition === 'grammar_5' && grammarCount >= 5) ok = true;
    if (ach.condition === 'reading_3' && readingCount >= 3) ok = true;
    if (ach.condition === 'listening_3' && listeningCount >= 3) ok = true;
    if (ach.condition === 'writing_1' && writingCount >= 1) ok = true;
    if (ach.condition === 'speaking_5' && speakingCount >= 5) ok = true;
    if (ach.condition === 'mock_1' && mockCount >= 1) ok = true;
    if (ach.condition === 'mock_3' && mockCount >= 3) ok = true;

    if (ok) {
      unlocked.add(ach.id);
      bonusXp += Number(ach.xpReward || 0);
      changed = true;
    }
  }

  if (changed) {
    store.update(st => {
      st.gamification.unlockedAchievements = Array.from(unlocked);
      st.gamification.xp = (st.gamification.xp || 0) + bonusXp;
    });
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
        <p>Terbuka: <strong>${unlocked.size} / ${list.length}</strong> lencana</p>
      </div>
    </div>
    <div class="lesson-grid">
      ${list.map(a => {
        const isOpen = unlocked.has(a.id);
        return `
          <div class="card" style="opacity:${isOpen ? '1' : '0.6'};">
            <div class="card-header">
              <strong>${isOpen ? '🏆' : '🔒'} ${a.title}</strong>
              <span class="badge-tag">+${a.xpReward} XP</span>
            </div>
            <p>${a.description}</p>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
