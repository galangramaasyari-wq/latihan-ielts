import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';

export function renderCurriculumView(container, appData) {
  const levels = appData.curriculum || [];
  const lessons = appData.lessons || [];
  const skills = ['ALL', ...Array.from(new Set(lessons.map(l => l.skill).filter(Boolean)))];

  let selectedLevel = 'ALL';
  let selectedSkill = 'ALL';
  let statusFilter = 'ALL'; // 'ALL' | 'PENDING' | 'DONE'

  function render() {
    const completed = store.getState().progress.lessonsCompleted || {};

    const filteredLessons = lessons.filter(les => {
      if (selectedLevel !== 'ALL' && String(les.level) !== String(selectedLevel)) return false;
      if (selectedSkill !== 'ALL' && les.skill !== selectedSkill) return false;
      const isDone = Boolean(completed[les.id]);
      if (statusFilter === 'DONE' && !isDone) return false;
      if (statusFilter === 'PENDING' && isDone) return false;
      return true;
    });

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h2 class="card-title">Peta Kurikulum 7 Level</h2>
          <span class="badge-tag">Klik kartu level untuk memfilter modul</span>
        </div>
        <div class="lesson-grid" style="margin-top:12px;">
          ${levels.map(lv => {
            const isSelected = String(selectedLevel) === String(lv.level);
            const countInLevel = lessons.filter(l => l.level === lv.level).length;
            return `
              <div class="card" data-pick-level="${lv.level}" style="padding:14px;cursor:pointer;border:2px solid ${isSelected ? 'var(--color-primary)' : 'var(--color-border)'};background:${isSelected ? 'var(--color-primary-soft)' : 'var(--color-surface)'};">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span class="badge-tag">Target Band ${escapeHtml(lv.bandRange)}</span>
                  <small style="color:var(--color-text-muted);font-weight:600;">${countInLevel} modul</small>
                </div>
                <h3 style="margin:8px 0 4px;">${escapeHtml(lv.title)}</h3>
                <p style="font-size:0.9rem;color:var(--color-text-muted);">${escapeHtml(lv.focus)}</p>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Modul Pembelajaran Interaktif (${filteredLessons.length}/${lessons.length})</h2>
            <p style="font-size:0.86rem;color:var(--color-text-muted);margin-top:2px;">
              Selesai: <strong>${Object.keys(completed).length}/${lessons.length}</strong> modul
            </p>
          </div>
          ${(selectedLevel !== 'ALL' || selectedSkill !== 'ALL' || statusFilter !== 'ALL')
            ? `<button id="curr-reset-filters" class="btn btn-secondary" type="button" style="min-height:38px;padding:6px 12px;font-size:0.84rem;">Reset Filter</button>`
            : ''}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin:12px 0 16px;">
          <div>
            <label for="curr-level-filter" style="display:block;font-size:0.82rem;font-weight:600;margin-bottom:4px;">Filter Level (0–6):</label>
            <select id="curr-level-filter" style="width:100%;">
              <option value="ALL" ${selectedLevel === 'ALL' ? 'selected' : ''}>Semua Level (0–6)</option>
              ${levels.map(lv => `<option value="${lv.level}" ${String(selectedLevel) === String(lv.level) ? 'selected' : ''}>Level ${lv.level} (Band ${escapeHtml(lv.bandRange)})</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="curr-skill-filter" style="display:block;font-size:0.82rem;font-weight:600;margin-bottom:4px;">Filter Keterampilan (Skill):</label>
            <select id="curr-skill-filter" style="width:100%;">
              ${skills.map(sk => `<option value="${escapeHtml(sk)}" ${selectedSkill === sk ? 'selected' : ''}>${sk === 'ALL' ? 'Semua Skill' : escapeHtml(sk)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="curr-status-filter" style="display:block;font-size:0.82rem;font-weight:600;margin-bottom:4px;">Status Belajar:</label>
            <select id="curr-status-filter" style="width:100%;">
              <option value="ALL" ${statusFilter === 'ALL' ? 'selected' : ''}>Semua Modul</option>
              <option value="PENDING" ${statusFilter === 'PENDING' ? 'selected' : ''}>Belum Selesai</option>
              <option value="DONE" ${statusFilter === 'DONE' ? 'selected' : ''}>Sudah Selesai</option>
            </select>
          </div>
        </div>

        ${!filteredLessons.length ? `
          <div style="padding:16px;border-radius:10px;background:var(--color-surface-alt);">
            <p>Tidak ada modul pembelajaran untuk kombinasi filter Level dan Skill ini.</p>
          </div>
        ` : `
          <div style="display:grid;gap:14px;">
            ${filteredLessons.map(les => {
              const isDone = Boolean(completed[les.id]);
              return `
                <div class="card" style="padding:14px;">
                  <div class="card-header">
                    <div>
                      <span class="badge-tag">Level ${les.level} • ${escapeHtml(les.skill)}</span>
                      ${isDone ? `<span class="badge-tag">✅ Selesai</span>` : ''}
                      <h3 style="margin-top:6px;">${escapeHtml(les.title)}</h3>
                    </div>
                    <button class="btn btn-primary" type="button" data-complete-lesson="${escapeHtml(les.id)}">${isDone ? 'Tersimpan' : 'Tandai Selesai (+20 XP)'}</button>
                  </div>
                  <p style="margin-bottom:8px;">${escapeHtml(les.explanationId)}</p>
                  ${(les.examplesEn || []).map(ex => `<p style="font-size:0.9rem;"><em>• ${escapeHtml(ex)}</em></p>`).join('')}
                  ${les.quiz ? `
                    <details style="margin-top:10px;padding:10px;background:var(--color-surface-alt);border-radius:8px;">
                      <summary style="cursor:pointer;"><strong>Latihan Pemahaman Modul</strong></summary>
                      <p style="margin:8px 0 6px;"><strong>${escapeHtml(les.quiz.question)}</strong></p>
                      <div style="display:grid;gap:4px;">
                        ${les.quiz.options.map(opt => `
                          <label style="cursor:pointer;">
                            <input type="radio" name="lquiz-${escapeHtml(les.id)}" value="${escapeHtml(opt)}" data-lesson-quiz="${escapeHtml(les.id)}" data-answer="${escapeHtml(les.quiz.answer)}" />
                            <span style="margin-left:6px;">${escapeHtml(opt)}</span>
                          </label>
                        `).join('')}
                      </div>
                      <div id="lquiz-fb-${escapeHtml(les.id)}" style="margin-top:6px;font-size:0.9rem;"></div>
                    </details>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;

    container.querySelectorAll('[data-pick-level]').forEach(card => {
      card.addEventListener('click', () => {
        const lv = card.getAttribute('data-pick-level');
        selectedLevel = String(selectedLevel) === String(lv) ? 'ALL' : lv;
        render();
      });
    });

    document.getElementById('curr-level-filter')?.addEventListener('change', e => {
      selectedLevel = e.target.value;
      render();
    });

    document.getElementById('curr-skill-filter')?.addEventListener('change', e => {
      selectedSkill = e.target.value;
      render();
    });

    document.getElementById('curr-status-filter')?.addEventListener('change', e => {
      statusFilter = e.target.value;
      render();
    });

    document.getElementById('curr-reset-filters')?.addEventListener('click', () => {
      selectedLevel = 'ALL';
      selectedSkill = 'ALL';
      statusFilter = 'ALL';
      render();
    });

    container.querySelectorAll('[data-lesson-quiz]').forEach(radio => {
      radio.addEventListener('change', e => {
        const id = e.target.getAttribute('data-lesson-quiz');
        const ans = e.target.getAttribute('data-answer');
        const fb = document.getElementById(`lquiz-fb-${id}`);
        if (!fb) return;
        if (e.target.value === ans) {
          fb.innerHTML = `<span style="color:green;">✅ Benar! Kunci jawaban: <strong>${escapeHtml(ans)}</strong></span>`;
        } else {
          fb.innerHTML = `<span style="color:#c0392b;">❌ Kurang tepat. Kunci jawaban: <strong>${escapeHtml(ans)}</strong></span>`;
        }
      });
    });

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
        render();
      });
    });
  }

  render();
}
