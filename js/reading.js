
import { store } from './storage.js';
import { showToast } from './utils.js';

export function renderReadingView(container, appData) {
  const passages = appData.reading || [];
  let pIdx = 0;
  const userAnswers = {};

  function render() {
    if (!passages.length) {
      container.innerHTML = `<div class="card"><p>Data bacaan Reading belum tersedia.</p></div>`;
      return;
    }

    const passage = passages[pIdx];
    userAnswers[passage.id] = userAnswers[passage.id] || {};
    const questions = passage.questions || [];

    container.innerHTML = `
      <div class="card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <strong>Bacaan ${pIdx + 1}/${passages.length}: ${passage.title}</strong>
        <div style="display:flex;gap:8px;">
          <button id="prev-p" class="btn btn-secondary">Prev</button>
          <button id="next-p" class="btn btn-secondary">Next</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;">
        <div class="card" style="max-height:70vh;overflow-y:auto;">
          <h3>Teks Bacaan</h3>
          <p style="white-space:pre-line;line-height:1.7;margin-top:8px;">${passage.text}</p>
        </div>

        <div class="card" style="max-height:70vh;overflow-y:auto;">
          <h3>Pertanyaan (${questions.length})</h3>
          <div style="display:grid;gap:12px;margin-top:8px;">
            ${questions.map((q, qIdx) => {
              const val = userAnswers[passage.id][qIdx] || '';
              return `
                <div class="exam-option">
                  <p><strong>${qIdx + 1}. ${q.question}</strong></p>
                  <div style="display:grid;gap:6px;margin-top:6px;">
                    ${q.options.map(opt => `
                      <label>
                        <input type="radio" name="rq-${qIdx}" value="${opt}" ${val === opt ? 'checked' : ''} data-qidx="${qIdx}" />
                        <span style="margin-left:6px;">${opt}</span>
                      </label>
                    `).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <button id="submit-reading" class="btn btn-primary" style="margin-top:16px;">Periksa Jawaban</button>
          <div id="reading-feedback" style="margin-top:12px;"></div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-qidx]').forEach(el => {
      el.addEventListener('change', e => { userAnswers[passage.id][Number(e.target.getAttribute('data-qidx'))] = e.target.value; });
    });

    document.getElementById('submit-reading')?.addEventListener('click', () => {
      let correct = 0;
      const details = questions.map((q, qIdx) => {
        const isCorrect = (userAnswers[passage.id][qIdx] || '').trim().toLowerCase() === String(q.answer).trim().toLowerCase();
        if (isCorrect) correct += 1;
        return `<li>Soal ${qIdx + 1}: <strong>${isCorrect ? 'Benar' : 'Kurang tepat'}</strong> (Kunci: <em>${q.answer}</em>) — ${q.explanation}</li>`;
      });

      store.update(s => {
        s.progress.readingCompleted = s.progress.readingCompleted || {};
        s.progress.readingCompleted[passage.id] = { correct, total: questions.length, updatedAt: Date.now() };
        s.gamification.xp = (s.gamification.xp || 0) + correct * 10;
      });

      const fb = document.getElementById('reading-feedback');
      if (fb) fb.innerHTML = `<div class="card"><strong>Skor: ${correct}/${questions.length}</strong><ul style="margin-top:8px;padding-left:18px;">${details.join('')}</ul></div>`;
      showToast(`Reading selesai: ${correct}/${questions.length} benar!`, 'success');
    });

    document.getElementById('prev-p')?.addEventListener('click', () => { pIdx = (pIdx - 1 + passages.length) % passages.length; render(); });
    document.getElementById('next-p')?.addEventListener('click', () => { pIdx = (pIdx + 1) % passages.length; render(); });
  }

  render();
}
