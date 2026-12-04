import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { recordScore } from './gamification.js';
import { gradeAnswers, questionsHtml, bindAnswerInputs, scoreBanner } from './quiz-ui.js';

export function renderGrammarView(container, appData) {
  const topics = appData.grammar || [];
  let tIdx = 0;
  const userAnswers = {};
  const graded = {};

  function render() {
    if (!topics.length) {
      container.innerHTML = `<div class="card"><p>Data topik Grammar belum tersedia.</p></div>`;
      return;
    }

    const topic = topics[tIdx];
    userAnswers[topic.id] = userAnswers[topic.id] || {};
    const questions = topic.questions || [];
    const result = graded[topic.id] || null;
    const done = store.getState().progress.grammarCompleted || {};

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h2 class="card-title">Grammar Lab (${tIdx + 1}/${topics.length})</h2>
          <select id="grammar-topic-select" aria-label="Pilih topik Grammar" style="padding:6px;">
            ${topics.map((item, i) => `<option value="${i}" ${i === tIdx ? 'selected' : ''}>${done[item.id] ? '✅ ' : ''}${escapeHtml(item.title)}</option>`).join('')}
          </select>
        </div>
        <p style="margin-bottom:8px;"><strong>${escapeHtml(topic.title)}</strong> ${topic.level ? `• ${escapeHtml(topic.level)}` : ''}</p>
        <p style="white-space:pre-line;">${escapeHtml(topic.explanation)}</p>
      </div>

      <div class="card">
        <h3>Latihan Soal (${questions.length})</h3>
        <div style="display:grid;gap:12px;margin-top:12px;">
          ${questionsHtml(questions, { prefix: 'gq', answers: userAnswers[topic.id], graded: result })}
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
          ${result
            ? `<button id="retry-grammar" class="btn btn-secondary" type="button">↺ Coba Lagi</button>
               ${tIdx < topics.length - 1 ? `<button id="next-grammar" class="btn btn-primary" type="button">Topik Berikutnya →</button>` : ''}`
            : `<button id="submit-grammar" class="btn btn-primary" type="button">Periksa Latihan Grammar</button>`}
        </div>
        <div id="grammar-feedback" style="margin-top:12px;">${result ? scoreBanner(result.correct, result.total, result.gained) : ''}</div>
      </div>
    `;

    document.getElementById('grammar-topic-select')?.addEventListener('change', e => { tIdx = Number(e.target.value); render(); });
    bindAnswerInputs(container, userAnswers[topic.id]);

    document.getElementById('submit-grammar')?.addEventListener('click', () => {
      const g = gradeAnswers(questions, userAnswers[topic.id]);
      const gained = recordScore('grammarCompleted', topic.id, { correct: g.correct, total: g.total, completedAt: Date.now() });
      graded[topic.id] = { ...g, gained };
      showToast(`Grammar: ${g.correct}/${g.total} benar${gained ? ` (+${gained} XP)` : ''}`, 'success');
      render();
    });

    document.getElementById('retry-grammar')?.addEventListener('click', () => {
      userAnswers[topic.id] = {};
      delete graded[topic.id];
      render();
    });
    document.getElementById('next-grammar')?.addEventListener('click', () => {
      tIdx += 1;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  render();
}
