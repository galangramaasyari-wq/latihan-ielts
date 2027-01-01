import { showToast, escapeHtml } from './utils.js';
import { recordScore } from './gamification.js';
import { gradeAnswers, questionsHtml, bindAnswerInputs, scoreBanner } from './quiz-ui.js';

const formatClock = secs => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

export function renderReadingView(container, appData) {
  const passages = appData.reading || [];
  let pIdx = 0;
  let mobileTab = 'passage'; // 'passage' | 'questions'
  const userAnswers = {};
  const graded = {};
  const elapsed = {}; // detik per passage (stopwatch)
  let ticker = null;

  function startTicker(passageId) {
    clearInterval(ticker);
    ticker = setInterval(() => {
      const el = document.getElementById('reading-timer');
      if (!el || !container.contains(el)) { clearInterval(ticker); return; }
      if (graded[passageId]) return;
      elapsed[passageId] = (elapsed[passageId] || 0) + 1;
      el.textContent = formatClock(elapsed[passageId]);
      el.classList.toggle('word-low', elapsed[passageId] > 20 * 60);
    }, 1000);
  }

  function render() {
    if (!passages.length) {
      container.innerHTML = `<div class="card"><p>Data bacaan Reading belum tersedia.</p></div>`;
      return;
    }

    const passage = passages[pIdx];
    userAnswers[passage.id] = userAnswers[passage.id] || {};
    const questions = passage.questions || [];
    const result = graded[passage.id] || null;

    container.innerHTML = `
      <div class="card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <strong>Bacaan ${pIdx + 1}/${passages.length}: ${escapeHtml(passage.title)}</strong>
        <span class="pill-badge" title="Waktu ujian resmi: ±20 menit per passage">⏱ <span id="reading-timer">${formatClock(elapsed[passage.id] || 0)}</span> / 20:00</span>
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
          <p class="passage-text" style="white-space:pre-line;">${escapeHtml(passage.text)}</p>
        </div>

        <div class="card reading-pane reading-questions-pane">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <h3>Pertanyaan (${questions.length})</h3>
            <button type="button" class="btn btn-secondary mobile-tablet-only" data-rtab="passage" style="min-height:38px;padding:6px 12px;font-size:0.84rem;">← Lihat Teks</button>
          </div>
          <div style="display:grid;gap:12px;margin-top:10px;">
            ${questionsHtml(questions, { prefix: 'rq', answers: userAnswers[passage.id], graded: result })}
          </div>
          ${result
            ? `<button id="retry-reading" class="btn btn-secondary" type="button" style="margin-top:16px;width:100%;">↺ Coba Lagi</button>`
            : `<button id="submit-reading" class="btn btn-primary" type="button" style="margin-top:16px;width:100%;">Periksa Jawaban</button>`}
          <div id="reading-feedback" style="margin-top:12px;">${result ? scoreBanner(result.correct, result.total, result.gained, `• ${formatClock(result.seconds)}`) : ''}</div>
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

    bindAnswerInputs(container, userAnswers[passage.id]);
    if (!result) startTicker(passage.id);

    document.getElementById('submit-reading')?.addEventListener('click', () => {
      const g = gradeAnswers(questions, userAnswers[passage.id]);
      const seconds = elapsed[passage.id] || 0;
      const gained = recordScore('readingCompleted', passage.id, { correct: g.correct, total: g.total, seconds });
      graded[passage.id] = { ...g, gained, seconds };
      showToast(`Reading: ${g.correct}/${g.total} benar${gained ? ` (+${gained} XP)` : ''}`, 'success');
      mobileTab = 'questions';
      render();
      try {
        const wrongItems = [];
        questions.forEach((q, qIdx) => {
          const itemRes = g.items?.[qIdx] ?? g.details?.[qIdx] ?? g.results?.[qIdx];
          const chosen = String(userAnswers[passage.id][q.id] ?? userAnswers[passage.id][qIdx] ?? '').trim();
          const ans = String(q.answer ?? '').trim();
          const isWrong = itemRes && typeof itemRes.ok === 'boolean'
            ? !itemRes.ok
            : (itemRes && typeof itemRes.correct === 'boolean'
                ? !itemRes.correct
                : chosen.toLowerCase() !== ans.toLowerCase());
          if (isWrong) {
            wrongItems.push({
              prompt: q.question || q.prompt || `Soal ${qIdx + 1}`,
              userAnswer: chosen || '(belum dijawab)',
              correctAnswer: ans,
              explanation: q.explanation || ''
            });
          }
        });
        window.dispatchEvent(new CustomEvent('ielts:quiz-submitted', {
          detail: { module: 'reading', title: passage.title || 'Reading Lab', correct: g.correct, total: g.total, wrongItems }
        }));
      } catch {}
    });

    document.getElementById('retry-reading')?.addEventListener('click', () => {
      userAnswers[passage.id] = {};
      delete graded[passage.id];
      elapsed[passage.id] = 0;
      render();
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
