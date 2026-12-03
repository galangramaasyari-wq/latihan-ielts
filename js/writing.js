
import { store } from './storage.js';
import { showToast } from './utils.js';

export function renderWritingView(container, appData) {
  const tasks = appData.writing || [];
  let tIdx = 0;
  let draftText = '';

  const countWords = txt => (txt.trim() ? txt.trim().split(/\s+/).length : 0);

  function render() {
    if (!tasks.length) {
      container.innerHTML = `<div class="card"><p>Data tugas Writing belum tersedia.</p></div>`;
      return;
    }

    const task = tasks[tIdx];
    const words = countWords(draftText);

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Writing Studio (${tIdx + 1}/${tasks.length})</h2>
          <select id="writing-task-select" style="padding:6px;">
            ${tasks.map((t, i) => `<option value="${i}" ${i === tIdx ? 'selected' : ''}>${t.title}</option>`).join('')}
          </select>
        </div>

        <p style="margin-bottom:12px;">${task.prompt}</p>
        ${task.sampleAnswer ? `
          <details style="margin-bottom:14px;">
            <summary style="cursor:pointer;"><strong>Lihat Sample Answer & Struktur</strong></summary>
            <div style="margin-top:8px;padding:10px;background:var(--color-surface-alt);border-radius:8px;white-space:pre-line;">${task.sampleAnswer}</div>
          </details>
        ` : ''}

        <textarea id="writing-editor" rows="10" placeholder="Tulis esai atau laporan Anda di sini..." style="width:100%;padding:12px;">${draftText}</textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;flex-wrap:wrap;gap:8px;">
          <span id="word-count">Jumlah kata: <strong>${words}</strong> (Rekomendasi min: ${task.minWords})</span>
          <button id="save-writing" class="btn btn-primary">Simpan Draf (+25 XP)</button>
        </div>
      </div>
    `;

    document.getElementById('writing-task-select')?.addEventListener('change', e => { tIdx = Number(e.target.value); render(); });
    document.getElementById('writing-editor')?.addEventListener('input', e => {
      draftText = e.target.value;
      const wcEl = document.getElementById('word-count');
      if (wcEl) wcEl.innerHTML = `Jumlah kata: <strong>${countWords(draftText)}</strong> (Rekomendasi min: ${task.minWords})`;
    });

    document.getElementById('save-writing')?.addEventListener('click', () => {
      store.update(s => {
        s.progress.writingSubmissions = s.progress.writingSubmissions || {};
        s.progress.writingSubmissions[task.id] = { text: draftText, words: countWords(draftText), savedAt: Date.now() };
        s.gamification.xp = (s.gamification.xp || 0) + 25;
      });
      showToast('Draf Writing tersimpan (+25 XP)!', 'success');
    });
  }

  render();
}
