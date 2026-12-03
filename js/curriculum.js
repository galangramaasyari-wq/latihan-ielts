
import { store } from './storage.js';
import { showToast } from './utils.js';

export function renderCurriculumView(container, appData) {
  const levels = appData.curriculum || [];
  const lessons = appData.lessons || [];
  const completed = store.getState().progress.lessonsCompleted || {};

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <h2 class="card-title">Peta Kurikulum 7 Level</h2>
      <div class="lesson-grid" style="margin-top:12px;">
        ${levels.map(lv => `
          <div class="card" style="padding:14px;">
            <span class="badge-tag">Target Band ${lv.bandRange}</span>
            <h3 style="margin:8px 0 4px;">${lv.title}</h3>
            <p style="font-size:0.9rem;color:var(--color-text-muted);">${lv.focus}</p>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <h2 class="card-title">Modul Pembelajaran Interaktif (${lessons.length})</h2>
      <div style="display:grid;gap:14px;margin-top:12px;">
        ${lessons.map(les => {
          const isDone = Boolean(completed[les.id]);
          return `
            <div class="card" style="padding:14px;">
              <div class="card-header">
                <div>
                  <span class="badge-tag">Level ${les.level} • ${les.skill}</span>
                  ${isDone ? `<span class="badge-tag">✅ Selesai</span>` : ''}
                  <h3 style="margin-top:6px;">${les.title}</h3>
                </div>
                <button class="btn btn-primary" data-complete-lesson="${les.id}">${isDone ? 'Tersimpan' : 'Tandai Selesai (+20 XP)'}</button>
              </div>
              <p style="margin-bottom:8px;">${les.explanationId}</p>
              ${(les.examplesEn || []).map(ex => `<p style="font-size:0.9rem;"><em>• ${ex}</em></p>`).join('')}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-complete-lesson]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-complete-lesson');
      if (store.getState().progress.lessonsCompleted?.[id]) return;
      store.update(s => {
        s.progress.lessonsCompleted = s.progress.lessonsCompleted || {};
        s.progress.lessonsCompleted[id] = { completedAt: Date.now() };
        s.gamification.xp = (s.gamification.xp || 0) + 20;
      });
      showToast('Materi selesai (+20 XP)!', 'success');
      renderCurriculumView(container, appData);
    });
  });
}
