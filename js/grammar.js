
import { store } from './storage.js';
import { showToast } from './utils.js';

export function renderGrammarView(container, appData) {
  const topics = appData.grammar || [];
  let tIdx = 0;
  const userAnswers = {};

  function render() {
    if (!topics.length) {
      container.innerHTML = `<div class="card"><p>Data topik Grammar belum tersedia.</p></div>`;
      return;
    }

    const topic = topics[tIdx];
    userAnswers[topic.id] = userAnswers[topic.id] || {};
    const questions = topic.questions || [];

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h2 class="card-title">Grammar Lab (${tIdx + 1}/${topics.length})</h2>
          <select id="grammar-topic-select" style="padding:6px;">
            ${topics.map((item, i) => `<option value="${i}" ${i === tIdx ? 'selected' : ''}>${item.title}</option>`).join('')}
          </select>
        </div>
        <p style="margin-bottom:8px;"><strong>${topic.title}</strong> ${topic.level ? `• ${topic.level}` : ''}</p>
        <p style="white-space:pre-line;">${topic.explanation}</p>
      </div>

      <div class="card">
        <h3>Latihan Soal (${questions.length})</h3>
        <div style="display:grid;gap:12px;margin-top:12px;">
          ${questions.map((q, qIdx) => {
            const val = userAnswers[topic.id][qIdx] || '';
            return `
              <div class="exam-option">
                <p><strong>${qIdx + 1}. ${q.question}</strong></p>
                <div style="display:grid;gap:6px;margin-top:6px;">
                  ${q.options.map(opt => `
                    <label>
                      <input type="radio" name="gq-${qIdx}" value="${opt}" ${val === opt ? 'checked' : ''} data-qidx="${qIdx}" />
                      <span style="margin-left:6px;">${opt}</span>
                    </label>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
        <button id="submit-grammar" class="btn btn-primary" style="margin-top:16px;">Periksa Latihan Grammar</button>
        <div id="grammar-feedback" style="margin-top:12px;"></div>
      </div>
    `;

    document.getElementById('grammar-topic-select')?.addEventListener('change', e => { tIdx = Number(e.target.value); render(); });
    container.querySelectorAll('[data-qidx]').forEach(el => {
      el.addEventListener('change', e => { userAnswers[topic.id][Number(e.target.getAttribute('data-qidx'))] = e.target.value; });
    });

    document.getElementById('submit-grammar')?.addEventListener('click', () => {
      let correct = 0;
      const items = questions.map((q, qIdx) => {
        const ok = (userAnswers[topic.id][qIdx] || '').trim().toLowerCase() === String(q.answer).trim().toLowerCase();
        if (ok) correct += 1;
        return `<li>Soal ${qIdx + 1}: <strong>${ok ? 'Benar' : 'Kurang tepat'}</strong> (Kunci: <em>${q.answer}</em>) — ${q.explanation}</li>`;
      });

      store.update(s => {
        s.progress.grammarCompleted = s.progress.grammarCompleted || {};
        s.progress.grammarCompleted[topic.id] = { correct, total: questions.length, completedAt: Date.now() };
        s.gamification.xp = (s.gamification.xp || 0) + correct * 10;
      });

      const fb = document.getElementById('grammar-feedback');
      if (fb) fb.innerHTML = `<div class="card"><strong>Skor: ${correct}/${questions.length}</strong><ul style="margin-top:8px;padding-left:18px;">${items.join('')}</ul></div>`;
      showToast(`Grammar tersimpan: ${correct}/${questions.length} benar!`, 'success');
    });
  }

  render();
}
