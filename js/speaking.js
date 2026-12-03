import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';

const BAND_OPTIONS = ['4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'];

export function renderSpeakingView(container, appData) {
  const allItems = [
    ...(appData.speaking || []).map(q => ({
      id: q.id,
      type: q.part || 'Part 1 / Part 3',
      prompt: q.question
    })),
    ...(appData.cueCards || []).map(c => ({
      id: c.id,
      type: 'Part 2 Cue Card',
      prompt: `${c.topic}\n${(c.bullets || []).map(b => `• ${b}`).join('\n')}`
    }))
  ];

  const rubric = appData.speakingRubric || {};
  const criteria = rubric.criteria || [];
  const bandSamples = rubric.bandSamples || [];

  let idx = 0;
  let mediaRecorder = null;
  let chunks = [];
  let audioUrl = null;
  let recording = false;

  const selfScores = {
    fluencyCoherence: '6.5',
    lexicalResource: '6.5',
    grammaticalRange: '6.5',
    pronunciation: '6.5'
  };

  function computeEstimatedSpeakingBand() {
    const vals = Object.values(selfScores).map(Number).filter(n => !Number.isNaN(n));
    if (!vals.length) return '6.5';
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return (Math.round(avg * 2) / 2).toFixed(1);
  }

  function render() {
    if (!allItems.length) {
      container.innerHTML = `<div class="card"><p>Data pertanyaan Speaking belum tersedia.</p></div>`;
      return;
    }

    const item = allItems[idx];
    const estBand = computeEstimatedSpeakingBand();

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h2 class="card-title">Speaking Studio (${idx + 1}/${allItems.length})</h2>
          <span class="badge-tag">${escapeHtml(item.type)}</span>
        </div>

        <div style="padding:16px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);margin-bottom:16px;white-space:pre-line;">
          <strong>${escapeHtml(item.prompt)}</strong>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <button id="rec-start" class="btn btn-primary" type="button" ${recording ? 'disabled' : ''}>🎙️ Mulai Rekam</button>
          <button id="rec-stop" class="btn btn-secondary" type="button" ${!recording ? 'disabled' : ''}>⏹ Berhenti Rekam</button>
          <button id="spk-done" class="btn btn-secondary" type="button">✅ Tandai Selesai (+15 XP)</button>
        </div>

        ${audioUrl ? `
          <div style="margin-bottom:14px;">
            <small style="display:block;color:var(--color-text-muted);margin-bottom:4px;">Putar ulang rekaman Anda untuk evaluasi Fluency & Pronunciation:</small>
            <audio controls src="${audioUrl}" style="width:100%;"></audio>
          </div>
        ` : ''}

        <details style="margin-bottom:16px;">
          <summary style="cursor:pointer;"><strong>📋 Panduan Rubrik Resmi IELTS Speaking & Sample Band</strong></summary>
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
                <strong>Perbandingan Sample Jawaban Speaking Antar-Band:</strong>
                ${bandSamples.map(s => `
                  <div class="rubric-card">
                    <span class="band-pill">${escapeHtml(s.band)}</span>
                    ${s.question ? `<p style="margin-top:8px;font-size:0.9rem;"><strong>Pertanyaan:</strong> ${escapeHtml(s.question)}</p>` : ''}
                    <p style="margin:6px 0;font-style:italic;">"${escapeHtml(s.response)}"</p>
                    <p style="font-size:0.88rem;color:var(--color-text-muted);"><strong>Analisis Penilai:</strong> ${escapeHtml(s.analysis)}</p>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </details>

        <div style="display:flex;justify-content:space-between;">
          <button id="spk-prev" class="btn btn-secondary" type="button">Sebelumnya</button>
          <button id="spk-next" class="btn btn-secondary" type="button">Berikutnya</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Self-Assessment Rubrik Speaking</h3>
          <span id="speaking-est-band" class="band-pill">Estimasi Band: ${estBand}</span>
        </div>
        <p style="font-size:0.92rem;color:var(--color-text-muted);margin-bottom:12px;">
          Dengarkan hasil rekaman Anda dan nilai keempat kriteria penilaian Speaking IELTS berikut.
        </p>
        <div style="display:grid;gap:10px;">
          ${criteria.map(c => `
            <div class="rubric-band-row">
              <div>
                <strong>${escapeHtml(c.name)}</strong>
                <div style="font-size:0.84rem;color:var(--color-text-muted);">${escapeHtml(c.focusId || '')}</div>
              </div>
              <select data-speaking-criterion="${escapeHtml(c.key)}" aria-label="Skor ${escapeHtml(c.name)}">
                ${BAND_OPTIONS.map(b => `<option value="${b}" ${selfScores[c.key] === b ? 'selected' : ''}>Band ${b}</option>`).join('')}
              </select>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    document.getElementById('rec-start')?.addEventListener('click', async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Browser tidak mendukung perekaman audio.', 'error');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        chunks = [];
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
        mediaRecorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'audio/webm' });
          if (audioUrl) URL.revokeObjectURL(audioUrl);
          audioUrl = URL.createObjectURL(blob);
          stream.getTracks().forEach(t => t.stop());
          recording = false;
          render();
        };
        mediaRecorder.start();
        recording = true;
        render();
      } catch {
        showToast('Izin mikrofon ditolak atau tidak tersedia.', 'error');
      }
    });

    document.getElementById('rec-stop')?.addEventListener('click', () => {
      if (mediaRecorder && recording) mediaRecorder.stop();
    });

    container.querySelectorAll('[data-speaking-criterion]').forEach(sel => {
      sel.addEventListener('change', e => {
        const key = e.target.getAttribute('data-speaking-criterion');
        selfScores[key] = e.target.value;
        const badge = document.getElementById('speaking-est-band');
        if (badge) badge.textContent = `Estimasi Band: ${computeEstimatedSpeakingBand()}`;
      });
    });

    document.getElementById('spk-done')?.addEventListener('click', () => {
      const estimatedBand = computeEstimatedSpeakingBand();
      store.update(s => {
        s.progress.speakingPracticed = (s.progress.speakingPracticed || 0) + 1;
        s.progress.speakingAssessments = s.progress.speakingAssessments || {};
        s.progress.speakingAssessments[item.id] = {
          selfAssessment: { ...selfScores },
          estimatedBand,
          practicedAt: Date.now()
        };
        s.gamification.xp = (s.gamification.xp || 0) + 15;
      });
      showToast(`Latihan Speaking (Band ${estimatedBand}) tercatat (+15 XP)!`, 'success');
    });

    document.getElementById('spk-prev')?.addEventListener('click', () => { idx = (idx - 1 + allItems.length) % allItems.length; render(); });
    document.getElementById('spk-next')?.addEventListener('click', () => { idx = (idx + 1) % allItems.length; render(); });
  }

  render();
}
