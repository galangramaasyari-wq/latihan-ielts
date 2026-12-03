import { store } from './storage.js';
import { showToast, escapeHtml, checkQuestionAnswer } from './utils.js';

export function renderReadingView(container, appData) {
  const passages = appData.reading || [];
  let pIdx = 0;
  let mobileTab = 'passage'; // 'passage' | 'questions'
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
      <div class="card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <strong>Bacaan ${pIdx + 1}/${passages.length}: ${escapeHtml(passage.title)}</strong>
        <div class="action-btn-group" style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="prev-p" class="btn btn-secondary" type="button">← Sebelumnya</button>
          <button id="next-p" class="btn btn-secondary" type="button">Berikutnya →</button>
        </div>
      </div>

      <div class="reading-mobile-tabs" role="tablist" aria-label="Tampilan Bacaan dan Pertanyaan">
        <button type="button" class="reading-tab-btn ${mobileTab === 'passage' ? 'active' : ''}" data-rtab="passage">📄 Teks Bacaan</button>
        <button type="button" class="reading-tab-btn ${mobileTab === 'questions' ? 'active' : ''}" data-rtab="questions">❓ Soal (${questions.length})</button>
      </div>

      <div id="reading-split-box" class="reading-split" data-mobile-view="${mobileTab}">
        <div class="card reading-pane reading-passage-pane">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <h3>Teks Bacaan</h3>
            <button type="button" class="btn btn-secondary mobile-tablet-only" data-rtab="questions" style="min-height:38px;padding:6px 12px;font-size:0.84rem;">Lanjut ke Soal →</button>
          </div>
          <p class="passage-text">${escapeHtml(passage.text)}</p>
        </div>

        <div class="card reading-pane reading-questions-pane">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <h3>Pertanyaan (${questions.length})</h3>
            <button type="button" class="btn btn-secondary mobile-tablet-only" data-rtab="passage" style="min-height:38px;padding:6px 12px;font-size:0.84rem;">← Lihat Teks</button>
          </div>
          <div style="display:grid;gap:12px;margin-top:10px;">
            ${questions.map((q, qIdx) => {
              const val = userAnswers[passage.id][qIdx] || '';
              const isCompletion = q.type === 'completion' || !(q.options && q.options.length);
              return `
                <div class="exam-option">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <p><strong>${qIdx + 1}. ${escapeHtml(q.question)}</strong></p>
                    ${isCompletion ? `<span class="badge-tag">${escapeHtml(q.wordLimit || 'NO MORE THAN TWO WORDS')}</span>` : ''}
                  </div>
                  ${isCompletion ? `
                    <div style="margin-top:8px;">
                      <input type="text" value="${escapeHtml(val)}" placeholder="Ketik jawaban singkat sesuai teks..." data-qidx-text="${qIdx}" style="width:100%;" />
                    </div>
                  ` : `
                    <div style="display:grid;gap:6px;margin-top:6px;">
                      ${q.options.map(opt => `
                        <label>
                          <input type="radio" name="rq-${qIdx}" value="${escapeHtml(opt)}" ${val === opt ? 'checked' : ''} data-qidx="${qIdx}" />
                          <span>${escapeHtml(opt)}</span>
                        </label>
                      `).join('')}
                    </div>
                  `}
                </div>
              `;
            }).join('')}
          </div>
          <button id="submit-reading" class="btn btn-primary" type="button" style="margin-top:16px;width:100%;">Periksa Jawaban</button>
          <div id="reading-feedback" style="margin-top:12px;"></div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-rtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        mobileTab = btn.getAttribute('data-rtab');
        const splitBox = document.getElementById('reading-split-box');
        if (splitBox) splitBox.setAttribute('data-mobile-view', mobileTab);
        container.querySelectorAll('.reading-tab-btn').forEach(tb => {
          tb.classList.toggle('active', tb.getAttribute('data-rtab') === mobileTab);
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    container.querySelectorAll('[data-qidx]').forEach(el => {
      el.addEventListener('change', e => {
        userAnswers[passage.id][Number(e.target.getAttribute('data-qidx'))] = e.target.value;
      });
    });

    container.querySelectorAll('[data-qidx-text]').forEach(el => {
      el.addEventListener('input', e => {
        userAnswers[passage.id][Number(e.target.getAttribute('data-qidx-text'))] = e.target.value;
      });
    });

    document.getElementById('submit-reading')?.addEventListener('click', () => {
      let correct = 0;
      const details = questions.map((q, qIdx) => {
        const isCorrect = checkQuestionAnswer(q, userAnswers[passage.id][qIdx]);
        if (isCorrect) correct += 1;
        return `<li>Soal ${qIdx + 1}: <strong>${isCorrect ? 'Benar' : 'Kurang tepat'}</strong> (Kunci: <em>${escapeHtml(q.answer)}</em>) — ${escapeHtml(q.explanation)}</li>`;
      });

      store.update(s => {
        s.progress.readingCompleted = s.progress.readingCompleted || {};
        s.progress.readingCompleted[passage.id] = { correct, total: questions.length, updatedAt: Date.now() };
        s.gamification.xp = (s.gamification.xp || 0) + correct * 10;
      });

      const fb = document.getElementById('reading-feedback');
      if (fb) fb.innerHTML = `<div class="feedback-banner"><strong>Skor: ${correct}/${questions.length}</strong><ul style="margin-top:8px;padding-left:18px;">${details.join('')}</ul></div>`;
      showToast(`Reading selesai: ${correct}/${questions.length} benar!`, 'success');
    });

    document.getElementById('prev-p')?.addEventListener('click', () => {
      pIdx = (pIdx - 1 + passages.length) % passages.length;
      mobileTab = 'passage';
      render();
    });
    document.getElementById('next-p')?.addEventListener('click', () => {
      pIdx = (pIdx + 1) % passages.length;
      mobileTab = 'passage';
      render();
    });
  }

  render();
}
