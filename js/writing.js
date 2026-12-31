import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { awardXp } from './gamification.js';

const BAND_OPTIONS = ['4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'];

const LINKERS = ['however', 'moreover', 'furthermore', 'in addition', 'therefore', 'consequently', 'nevertheless', 'although', 'whereas', 'while', 'for example', 'for instance', 'in contrast', 'on the other hand', 'as a result', 'in conclusion', 'to conclude', 'overall', 'firstly', 'secondly', 'finally', 'despite', 'in spite of', 'because of', 'due to', 'similarly', 'by contrast'];
const STOP = new Set('the a an and or but of to in on at for with by from as is are was were be been it this that these those they their there which who has have had not can will would should may might more most than also into over under such very much many'.split(' '));

export function analyzeText(text) {
  const clean = text.trim();
  const words = clean ? clean.split(/\s+/) : [];
  const sentences = clean ? clean.split(/[.!?]+(?:\s|$)/).filter(x => x.trim()).length : 0;
  const paragraphs = clean ? clean.split(/\n\s*\n/).filter(x => x.trim()).length : 0;
  const lower = clean.toLowerCase();
  const linkersUsed = LINKERS.filter(l => new RegExp(`\\b${l}\\b`).test(lower));
  const tokens = (lower.match(/[a-z']+/g) || []);
  const unique = new Set(tokens).size;
  const freq = {};
  tokens.forEach(t => { if (t.length > 3 && !STOP.has(t)) freq[t] = (freq[t] || 0) + 1; });
  const repeated = Object.entries(freq).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return {
    words: words.length,
    sentences,
    paragraphs,
    avgSentence: sentences ? Math.round((words.length / sentences) * 10) / 10 : 0,
    lexicalVariety: tokens.length ? Math.round((unique / tokens.length) * 100) : 0,
    linkersUsed,
    repeated
  };
}

function insightsHtml(text, minWords) {
  const a = analyzeText(text);
  if (!a.words) return '<p style="font-size:0.85rem;color:var(--color-text-muted);margin-top:8px;">Mulai menulis untuk melihat analisis cepat (jumlah kalimat, kata hubung, variasi kosakata).</p>';
  const tips = [];
  if (a.words < minWords) tips.push(`Tambahkan ±${minWords - a.words} kata lagi untuk mencapai batas minimum.`);
  if (a.avgSentence && a.avgSentence < 12) tips.push('Kalimat cenderung pendek — coba gabungkan dengan klausa kompleks (although, which, while).');
  if (a.avgSentence > 30) tips.push('Kalimat sangat panjang — pecah agar mudah dipahami.');
  if (a.linkersUsed.length < 3) tips.push('Gunakan lebih banyak kata hubung (however, moreover, as a result) untuk Coherence & Cohesion.');
  if (a.paragraphs && a.paragraphs < 3) tips.push('Pisahkan esai menjadi minimal 3–4 paragraf (pendahuluan, isi, kesimpulan).');
  if (a.repeated.length) tips.push(`Kata sering berulang: ${a.repeated.map(([w, n]) => `${escapeHtml(w)} (${n}×)`).join(', ')} — cari sinonim.`);
  return `
    <div class="text-insights">
      <div class="text-insight"><strong>${a.sentences}</strong>kalimat</div>
      <div class="text-insight"><strong>${a.paragraphs}</strong>paragraf</div>
      <div class="text-insight"><strong>${a.avgSentence}</strong>kata / kalimat</div>
      <div class="text-insight"><strong>${a.lexicalVariety}%</strong>variasi kosakata</div>
      <div class="text-insight"><strong>${a.linkersUsed.length}</strong>kata hubung</div>
    </div>
    ${tips.length ? `<ul style="margin-top:8px;padding-left:18px;font-size:0.86rem;color:var(--color-text-muted);display:grid;gap:3px;">${tips.map(t => `<li>${t}</li>`).join('')}</ul>` : '<p class="word-ok" style="margin-top:8px;font-size:0.86rem;">Struktur dasar terlihat baik — fokus sekarang pada akurasi grammar dan ketepatan kosakata.</p>'}`;
}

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
    const st = store.getState().progress;
    const saved = st.writingSubmissions?.[taskId];
    const autosaved = st.writingDrafts?.[taskId];
    draftText = typeof autosaved === 'string' ? autosaved : (saved?.text || '');
    if (saved?.selfAssessment) {
      Object.assign(selfScores, saved.selfAssessment);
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
          <span id="word-count">Jumlah kata: <strong class="${words >= task.minWords ? 'word-ok' : 'word-low'}">${words}</strong> (Rekomendasi minimal: ${task.minWords} kata)</span>
          <small id="autosave-status" style="color:var(--color-text-muted);">Draf tersimpan otomatis</small>
        </div>
        <div id="writing-insights">${insightsHtml(draftText, task.minWords)}</div>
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
        <button id="save-writing" class="btn btn-primary" type="button">Simpan Draf & Self-Assessment (+25 XP pertama kali)</button>
      </div>
    `;

    document.getElementById('writing-task-select')?.addEventListener('change', e => {
      tIdx = Number(e.target.value);
      loadSavedTaskState(tasks[tIdx].id);
      render();
    });

    let autosaveTimer = null;
    let insightTimer = null;
    document.getElementById('writing-editor')?.addEventListener('input', e => {
      draftText = e.target.value;
      const n = countWords(draftText);
      const wcEl = document.getElementById('word-count');
      if (wcEl) {
        wcEl.innerHTML = `Jumlah kata: <strong class="${n >= task.minWords ? 'word-ok' : 'word-low'}">${n}</strong> (Rekomendasi minimal: ${task.minWords} kata)`;
      }
      const status = document.getElementById('autosave-status');
      if (status) status.textContent = 'Menyimpan…';
      clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(() => {
        const text = draftText;
        store.update(s => {
          s.progress.writingDrafts = s.progress.writingDrafts || {};
          s.progress.writingDrafts[task.id] = text;
        });
        const st = document.getElementById('autosave-status');
        if (st) st.textContent = 'Draf tersimpan otomatis ✓';
      }, 700);
      clearTimeout(insightTimer);
      insightTimer = setTimeout(() => {
        const box = document.getElementById('writing-insights');
        if (box) box.innerHTML = insightsHtml(draftText, task.minWords);
      }, 400);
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
      const firstSave = !store.getState().progress.writingSubmissions?.[task.id];
      store.update(s => {
        s.progress.writingSubmissions = s.progress.writingSubmissions || {};
        s.progress.writingSubmissions[task.id] = {
          text: draftText,
          words: currentWords,
          selfAssessment: { ...selfScores },
          estimatedBand,
          savedAt: Date.now()
        };
        s.progress.writingDrafts = s.progress.writingDrafts || {};
        s.progress.writingDrafts[task.id] = draftText;
      });
      const gained = firstSave && currentWords >= Math.round(task.minWords * 0.5) ? awardXp(25) : 0;
      showToast(`Draf Writing (Band ${estimatedBand}) tersimpan${gained ? ` (+${gained} XP)` : ''}!`, 'success');
    });
  }

  render();
}
