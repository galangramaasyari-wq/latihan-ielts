import { escapeHtml } from './utils.js';

export const norm = v => String(v ?? '').trim().toLowerCase();

export function gradeAnswers(questions, answers) {
  let correct = 0;
  const results = questions.map((q, i) => {
    const chosen = answers[i] || '';
    const ok = norm(chosen) === norm(q.answer);
    if (ok) correct += 1;
    return { ok, chosen, answer: q.answer, explanation: q.explanation };
  });
  return { correct, total: questions.length, results };
}

/**
 * Render daftar soal pilihan ganda. Bila `graded` diberikan (hasil gradeAnswers),
 * jawaban benar/salah ditandai dan pembahasan ditampilkan per soal.
 */
export function questionsHtml(questions, { prefix, answers, graded = null }) {
  return questions.map((q, qIdx) => {
    const res = graded?.results[qIdx];
    const cls = res ? (res.ok ? 'is-correct' : 'is-wrong') : '';
    const chosen = answers[qIdx] || '';
    return `
      <div class="exam-option ${cls}">
        <p><strong>${qIdx + 1}. ${escapeHtml(q.question)}</strong></p>
        <div style="display:grid;gap:6px;margin-top:6px;">
          ${q.options.map(opt => {
            const isKey = res && norm(opt) === norm(q.answer);
            const isWrongPick = res && !res.ok && opt === chosen;
            return `
              <label class="${isKey ? 'opt-key' : ''} ${isWrongPick ? 'opt-wrong' : ''}">
                <input type="radio" name="${prefix}-${qIdx}" value="${escapeHtml(opt)}"
                  ${chosen === opt ? 'checked' : ''} ${res ? 'disabled' : ''} data-qidx="${qIdx}" />
                <span>${escapeHtml(opt)}${isKey ? ' ✓' : ''}</span>
              </label>`;
          }).join('')}
        </div>
        ${res ? `
          <div class="q-explain">
            <span class="${res.ok ? 'feedback-item-ok' : 'feedback-item-err'}">${res.ok ? '✓ Benar' : chosen ? '✕ Kurang tepat' : '✕ Belum dijawab'}</span>
            ${res.ok ? '' : `• Kunci: <strong>${escapeHtml(q.answer)}</strong>`}
            ${q.explanation ? `<div>${escapeHtml(q.explanation)}</div>` : ''}
          </div>` : ''}
      </div>`;
  }).join('');
}

export function bindAnswerInputs(container, answers) {
  container.querySelectorAll('input[data-qidx]').forEach(el => {
    el.addEventListener('change', e => {
      answers[Number(e.target.getAttribute('data-qidx'))] = e.target.value;
    });
  });
}

export function scoreBanner(correct, total, gained, extra = '') {
  const pct = Math.round((correct / Math.max(1, total)) * 100);
  return `
    <div class="feedback-banner">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <strong style="font-size:1.05rem;">Skor: ${correct}/${total} (${pct}%) ${extra}</strong>
        <span class="band-pill">${gained > 0 ? `+${gained} XP` : 'XP hanya untuk skor baru yang lebih tinggi'}</span>
      </div>
    </div>`;
}
