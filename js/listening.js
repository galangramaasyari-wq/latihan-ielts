
import { store } from './storage.js';
import { showToast } from './utils.js';

export function renderListeningView(container, appData) {
  const sets = appData.listening || [];
  let sIdx = 0;
  const answers = {};

  function render() {
    if (!sets.length) {
      container.innerHTML = `<div class="card"><p>Data latihan Listening belum tersedia.</p></div>`;
      return;
    }

    const set = sets[sIdx];
    answers[set.id] = answers[set.id] || {};
    const questions = set.questions || [];

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h2 class="card-title">Listening Lab (${sIdx + 1}/${sets.length}): ${set.title}</h2>
          <select id="listening-set-select" style="padding:6px;">
            ${sets.map((item, i) => `<option value="${i}" ${i === sIdx ? 'selected' : ''}>${item.title}</option>`).join('')}
          </select>
        </div>

        ${set.audioSrc ? `<audio controls src="${set.audioSrc}" style="width:100%;margin-bottom:10px;"></audio>` : ''}
        <div style="display:flex;gap:8px;margin-bottom:10px;">
          <button id="tts-play-btn" class="btn btn-secondary">Putar Suara Transkrip (EN-GB)</button>
          <button id="tts-stop-btn" class="btn btn-secondary">Hentikan Suara</button>
        </div>

        ${set.transcript ? `
          <details>
            <summary style="cursor:pointer;"><strong>Tampilkan / Sembunyikan Transkrip</strong></summary>
            <div style="margin-top:8px;padding:12px;background:var(--color-surface-alt);border-radius:8px;white-space:pre-line;">${set.transcript}</div>
          </details>
        ` : ''}
      </div>

      <div class="card">
        <h3>Soal Latihan (${questions.length})</h3>
        <div style="display:grid;gap:12px;margin-top:12px;">
          ${questions.map((q, qIdx) => {
            const val = answers[set.id][qIdx] || '';
            return `
              <div class="exam-option">
                <p><strong>${qIdx + 1}. ${q.question}</strong></p>
                <div style="display:grid;gap:6px;margin-top:6px;">
                  ${q.options.map(opt => `
                    <label>
                      <input type="radio" name="lq-${qIdx}" value="${opt}" ${val === opt ? 'checked' : ''} data-qidx="${qIdx}" />
                      <span style="margin-left:6px;">${opt}</span>
                    </label>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
        <button id="submit-listening" class="btn btn-primary" style="margin-top:16px;">Periksa Jawaban Listening</button>
        <div id="listening-feedback" style="margin-top:12px;"></div>
      </div>
    `;

    document.getElementById('listening-set-select')?.addEventListener('change', e => {
      window.speechSynthesis?.cancel();
      sIdx = Number(e.target.value);
      render();
    });

    document.getElementById('tts-play-btn')?.addEventListener('click', () => {
      if (!('speechSynthesis' in window) || !set.transcript) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(set.transcript);
      u.lang = 'en-GB';
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
    });

    document.getElementById('tts-stop-btn')?.addEventListener('click', () => window.speechSynthesis?.cancel());

    container.querySelectorAll('[data-qidx]').forEach(el => {
      el.addEventListener('change', e => { answers[set.id][Number(e.target.getAttribute('data-qidx'))] = e.target.value; });
    });

    document.getElementById('submit-listening')?.addEventListener('click', () => {
      let correct = 0;
      const listHtml = questions.map((q, qIdx) => {
        const ok = (answers[set.id][qIdx] || '').trim().toLowerCase() === String(q.answer).trim().toLowerCase();
        if (ok) correct += 1;
        return `<li>Soal ${qIdx + 1}: <strong>${ok ? 'Benar' : 'Kurang tepat'}</strong> (Kunci: <em>${q.answer}</em>) — ${q.explanation}</li>`;
      });

      store.update(s => {
        s.progress.listeningCompleted = s.progress.listeningCompleted || {};
        s.progress.listeningCompleted[set.id] = { correct, total: questions.length, updatedAt: Date.now() };
        s.gamification.xp = (s.gamification.xp || 0) + correct * 10;
      });

      const fb = document.getElementById('listening-feedback');
      if (fb) fb.innerHTML = `<div class="card"><strong>Skor: ${correct}/${questions.length}</strong><ul style="margin-top:8px;padding-left:18px;">${listHtml.join('')}</ul></div>`;
      showToast(`Listening selesai: ${correct}/${questions.length} benar!`, 'success');
    });
  }

  render();
}
