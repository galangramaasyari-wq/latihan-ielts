import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';

const BAND_OPTIONS = ['4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'];

export function renderWritingView(container, appData) {
  const tasks = appData.writing || [];
  const rubric = appData.writingRubric || {};
  const criteria = rubric.criteria || [];
  const bandSamples = rubric.bandSamples || [];

  let tIdx = 0;
  let draftText = '';
  const selfScores = {
    taskAchievement: '6.5',
    coherenceCohesion: '6.5',
    lexicalResource: '6.5',
    grammaticalRange: '6.5'
  };

  const countWords = txt => (txt.trim() ? txt.trim().split(/\s+/).length : 0);

  function computeEstimatedWritingBand() {
    const vals = Object.values(selfScores).map(Number).filter(n => !Number.isNaN(n));
    if (!vals.length) return '6.5';
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return (Math.round(avg * 2) / 2).toFixed(1);
  }

  function loadSavedTaskState(taskId) {
    const saved = store.getState().progress.writingSubmissions?.[taskId];
    if (saved) {
      draftText = saved.text || '';
      if (saved.selfAssessment) {
        Object.assign(selfScores, saved.selfAssessment);
      }
    } else {
      draftText = '';
    }
  }

  if (tasks.length) {
    loadSavedTaskState(tasks[0].id);
  }

  function render() {
    if (!tasks.length) {
      container.innerHTML = `<div class="card"><p>Data tugas Writing belum tersedia.</p></div>`;
      return;
    }

    const task = tasks[tIdx];
    const words = countWords(draftText);
    const estBand = computeEstimatedWritingBand();

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <span class="badge-tag">${escapeHtml(task.taskType || 'Writing')}</span>
            <h2 class="card-title" style="margin-top:6px;">Writing Studio (${tIdx + 1}/${tasks.length})</h2>
          </div>
          <select id="writing-task-select" aria-label="Pilih Tugas Writing">
            ${tasks.map((t, i) => `<option value="${i}" ${i === tIdx ? 'selected' : ''}>${escapeHtml(t.title)}</option>`).join('')}
          </select>
        </div>

        <div style="padding:14px 16px;background:var(--color-surface-alt);border-radius:12px;border:1px solid var(--color-border);margin-bottom:14px;white-space:pre-line;">
          <strong>Prompt:</strong>
${escapeHtml(task.prompt)}
        </div>

        <details style="margin-bottom:12px;">
          <summary style="cursor:pointer;"><strong>📋 Panduan Rubrik Resmi IELTS Writing (4 Kriteria & Sample Band)</strong></summary>
          <div style="margin-top:12px;">
            <div class="rubric-grid">
              ${criteria.map(c => `
                <div class="rubric-card">
                  <h4>${escapeHtml(c.name)} (${escapeHtml(c.weight || '25%')})</h4>
                  <p style="font-size:0.9rem;margin-bottom:8px;">${escapeHtml(c.focusId || '')}</p>
                  <ul style="padding-left:16px;font-size:0.85rem;color:var(--color-text-muted);display:grid;gap:4px;">
                    ${Object.entries(c.bandDescriptors || {}).map(([b, desc]) => `
                      <li><strong>Band ${escapeHtml(b)}:</strong> ${escapeHtml(desc)}</li>
                    `).join('')}
                  </ul>
                </div>
              `).join('')}
            </div>

            ${bandSamples.length ? `
              <div style="margin-top:14px;display:grid;gap:10px;">
                <strong>Perbandingan Contoh Kalimat Antar-Band:</strong>
                ${bandSamples.map(s => `
                  <div class="rubric-card">
                    <span class="band-pill">${escapeHtml(s.band)}</span>
                    <p style="margin:8px 0 6px;font-style:italic;">"${escapeHtml(s.excerpt)}"</p>
                    <p style="font-size:0.88rem;color:var(--color-text-muted);"><strong>Catatan Penilai:</strong> ${escapeHtml(s.analysis)}</p>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </details>

        ${task.sampleAnswer ? `
          <details style="margin-bottom:14px;">
            <summary style="cursor:pointer;"><strong>✨ Lihat Model Sample Answer (${escapeHtml(task.sampleBand || 'Band 7.5')})</strong></summary>
            <div style="margin-top:8px;padding:14px;background:var(--color-surface-alt);border-radius:10px;border:1px solid var(--color-border);">
              <div style="white-space:pre-line;line-height:1.75;">${escapeHtml(task.sampleAnswer)}</div>
              ${task.examinerNotes ? `<p style="margin-top:10px;font-size:0.9rem;color:var(--color-text-muted);"><strong>Analisis Band:</strong> ${escapeHtml(task.examinerNotes)}</p>` : ''}
            </div>
          </details>
        ` : ''}

        <textarea id="writing-editor" rows="10" placeholder="Tulis esai atau laporan Anda di sini..." style="width:100%;padding:14px;">${escapeHtml(draftText)}</textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;flex-wrap:wrap;gap:8px;">
          <span id="word-count">Jumlah kata: <strong>${words}</strong> (Rekomendasi minimal: ${task.minWords} kata)</span>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Self-Assessment Rubrik Writing</h3>
          <span id="writing-est-band" class="band-pill">Estimasi Band: ${estBand}</span>
        </div>
        <p style="font-size:0.92rem;color:var(--color-text-muted);margin-bottom:12px;">
          Evaluasi tulisan Anda berdasarkan keempat kriteria resmi IELTS sebelum menyimpan draf.
        </p>
        <div style="display:grid;gap:10px;margin-bottom:16px;">
          ${criteria.map(c => `
            <div class="rubric-band-row">
              <div>
                <strong>${escapeHtml(c.name)}</strong>
                <div style="font-size:0.84rem;color:var(--color-text-muted);">${escapeHtml(c.focusId || '')}</div>
              </div>
              <select data-writing-criterion="${escapeHtml(c.key)}" aria-label="Skor ${escapeHtml(c.name)}">
                ${BAND_OPTIONS.map(b => `<option value="${b}" ${selfScores[c.key] === b ? 'selected' : ''}>Band ${b}</option>`).join('')}
              </select>
            </div>
          `).join('')}
        </div>
        <button id="save-writing" class="btn btn-primary" type="button">Simpan Draf & Self-Assessment (+25 XP)</button>
      </div>
    `;

    document.getElementById('writing-task-select')?.addEventListener('change', e => {
      tIdx = Number(e.target.value);
      loadSavedTaskState(tasks[tIdx].id);
      render();
    });

    document.getElementById('writing-editor')?.addEventListener('input', e => {
      draftText = e.target.value;
      const wcEl = document.getElementById('word-count');
      if (wcEl) {
        wcEl.innerHTML = `Jumlah kata: <strong>${countWords(draftText)}</strong> (Rekomendasi minimal: ${task.minWords} kata)`;
      }
    });

    container.querySelectorAll('[data-writing-criterion]').forEach(sel => {
      sel.addEventListener('change', e => {
        const key = e.target.getAttribute('data-writing-criterion');
        selfScores[key] = e.target.value;
        const badge = document.getElementById('writing-est-band');
        if (badge) badge.textContent = `Estimasi Band: ${computeEstimatedWritingBand()}`;
      });
    });

    document.getElementById('save-writing')?.addEventListener('click', () => {
      const currentWords = countWords(draftText);
      const estimatedBand = computeEstimatedWritingBand();
      store.update(s => {
        s.progress.writingSubmissions = s.progress.writingSubmissions || {};
        s.progress.writingSubmissions[task.id] = {
          text: draftText,
          words: currentWords,
          selfAssessment: { ...selfScores },
          estimatedBand,
          savedAt: Date.now()
        };
        s.gamification.xp = (s.gamification.xp || 0) + 25;
      });
      showToast(`Draf Writing & Self-Assessment (Band ${estimatedBand}) tersimpan (+25 XP)!`, 'success');
    });
  }

  render();
}
