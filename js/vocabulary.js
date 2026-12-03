
import { store } from './storage.js';
import { showToast } from './utils.js';

function reviewSM2(item, quality) {
  let ease = item.ease ?? 2.5;
  let interval = item.interval ?? 0;
  let reps = item.reps ?? 0;

  if (quality < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.round(interval * ease);
    reps += 1;
  }

  ease = Math.max(1.3, ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  return { ease, interval, reps, nextReview: Date.now() + interval * 86400000, mastered: reps >= 2 && quality >= 3 };
}

export function renderVocabularyView(container, appData) {
  const vocabList = appData.vocabulary || [];
  let idx = 0;
  let revealed = false;

  function render() {
    if (!vocabList.length) {
      container.innerHTML = `<div class="card"><p>Data kosakata kosong.</p></div>`;
      return;
    }

    const word = vocabList[idx];
    const cardState = store.getState().progress.vocabSrs?.[word.id] || {};

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Vocabulary Builder (${idx + 1}/${vocabList.length})</h2>
          <span class="badge-tag">${word.category}</span>
        </div>
        <div style="padding:20px;border-radius:12px;background:var(--color-surface-alt);margin-bottom:16px;">
          <div style="font-size:1.6rem;font-weight:700;">${word.word}</div>
          ${word.ipa ? `<div style="opacity:0.75;margin-top:4px;">${word.ipa}</div>` : ''}
          ${revealed ? `
            <hr style="margin:14px 0;opacity:0.2;" />
            <p><strong>Arti (ID):</strong> ${word.meaningId}</p>
            <p><strong>Definisi (EN):</strong> ${word.definitionEn}</p>
            ${word.example ? `<p><strong>Contoh:</strong> <em>"${word.example}"</em></p>` : ''}
            ${cardState.interval ? `<p style="font-size:0.85rem;opacity:0.75;">Jadwal review berikutnya: ${cardState.interval} hari lagi</p>` : ''}
          ` : `
            <button id="reveal-btn" class="btn btn-primary" style="margin-top:14px;">Tampilkan Arti & Contoh</button>
          `}
        </div>

        ${revealed ? `
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
            <button class="btn btn-secondary" data-q="1">Lupa (1)</button>
            <button class="btn btn-secondary" data-q="3">Sulit (3)</button>
            <button class="btn btn-primary" data-q="4">Baik (4)</button>
            <button class="btn btn-primary" data-q="5">Mudah (5)</button>
          </div>
        ` : ''}

        <div style="display:flex;justify-content:space-between;">
          <button id="prev-vocab" class="btn btn-secondary">Sebelumnya</button>
          <button id="next-vocab" class="btn btn-secondary">Berikutnya</button>
        </div>
      </div>
    `;

    document.getElementById('reveal-btn')?.addEventListener('click', () => { revealed = true; render(); });

    container.querySelectorAll('[data-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = Number(btn.getAttribute('data-q'));
        const updated = reviewSM2(cardState, q);
        store.update(s => {
          s.progress.vocabSrs = s.progress.vocabSrs || {};
          s.progress.vocabSrs[word.id] = updated;
          if (q >= 3) s.gamification.xp = (s.gamification.xp || 0) + 5;
        });
        showToast(`SRS diperbarui (+${q >= 3 ? 5 : 0} XP)`, 'info');
        revealed = false;
        idx = (idx + 1) % vocabList.length;
        render();
      });
    });

    document.getElementById('prev-vocab')?.addEventListener('click', () => { revealed = false; idx = (idx - 1 + vocabList.length) % vocabList.length; render(); });
    document.getElementById('next-vocab')?.addEventListener('click', () => { revealed = false; idx = (idx + 1) % vocabList.length; render(); });
  }

  render();
}
