
import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { recordScore } from './gamification.js';

export function renderPlacementView(container, appData) {
  const questions = appData.placement || [];
  let index = 0;
  const answers = {};
  let finished = false;

  function estimateLevel(ratio) {
    if (ratio >= 0.9) return 6;
    if (ratio >= 0.75) return 5;
    if (ratio >= 0.6) return 4;
    if (ratio >= 0.45) return 3;
    if (ratio >= 0.3) return 2;
    if (ratio >= 0.15) return 1;
    return 0;
  }

  function render() {
    if (!questions.length) {
      container.innerHTML = `<div class="card"><p>Soal Placement Test belum tersedia.</p></div>`;
      return;
    }

    if (finished) {
      const correctCount = questions.reduce((acc, q, idx) => acc + (answers[idx] === q.answer ? 1 : 0), 0);
      const ratio = correctCount / questions.length;
      const suggestedLevel = estimateLevel(ratio);

      container.innerHTML = `
        <div class="card">
          <h2>Hasil Placement Test</h2>
          <p>Skor Anda: <strong>${correctCount} / ${questions.length}</strong> (${Math.round(ratio * 100)}%)</p>
          <p>Rekomendasi Level Awal: <strong>Level ${suggestedLevel}</strong></p>
          <div style="display:flex;gap:10px;margin-top:16px;">
            <button id="apply-level-btn" class="btn btn-primary">Terapkan ke Profil Saya</button>
            <button id="retake-placement-btn" class="btn btn-secondary">Ulangi Tes</button>
          </div>
        </div>
      `;

      document.getElementById('apply-level-btn')?.addEventListener('click', () => {
        store.update(s => { s.profile.currentLevel = suggestedLevel; });
        const gained = recordScore('placementResults', 'placement', { correct: correctCount, total: questions.length, suggestedLevel });
        showToast(`Level awal diperbarui ke Level ${suggestedLevel}!${gained ? ` (+${gained} XP)` : ''}`, 'success');
      });

      document.getElementById('retake-placement-btn')?.addEventListener('click', () => {
        index = 0;
        Object.keys(answers).forEach(k => delete answers[k]);
        finished = false;
        render();
      });
      return;
    }

    const q = questions[index];
    const selected = answers[index];

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Placement Test (${index + 1}/${questions.length})</h2>
        </div>
        <p style="margin-bottom:14px;"><strong>${escapeHtml(q.question)}</strong></p>
        <div style="display:grid;gap:8px;margin-bottom:18px;">
          ${q.options.map(opt => `
            <label class="exam-option">
              <input type="radio" name="placement-opt" value="${escapeHtml(opt)}" ${selected === opt ? 'checked' : ''} />
              <span style="margin-left:8px;">${escapeHtml(opt)}</span>
            </label>
          `).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;">
          <button id="prev-q" class="btn btn-secondary" ${index === 0 ? 'disabled' : ''}>Sebelumnya</button>
          ${index < questions.length - 1
            ? `<button id="next-q" class="btn btn-primary">Berikutnya</button>`
            : `<button id="finish-q" class="btn btn-primary">Selesai & Hitung Level</button>`}
        </div>
      </div>
    `;

    container.querySelectorAll('input[name="placement-opt"]').forEach(input => {
      input.addEventListener('change', e => {
        answers[index] = e.target.value;
      });
    });

    document.getElementById('prev-q')?.addEventListener('click', () => { index = Math.max(0, index - 1); render(); });
    document.getElementById('next-q')?.addEventListener('click', () => { index = Math.min(questions.length - 1, index + 1); render(); });
    document.getElementById('finish-q')?.addEventListener('click', () => { finished = true; render(); });
  }

  render();
}
