
import { store } from './storage.js';
import { showToast } from './utils.js';

export function renderSpeakingView(container, appData) {
  const allItems = [
    ...(appData.speaking || []).map(q => ({ type: q.part || 'Part 1 / Part 3', prompt: q.question })),
    ...(appData.cueCards || []).map(c => ({ type: 'Part 2 Cue Card', prompt: `${c.topic}\n${c.bullets.map(b => `• ${b}`).join('\n')}` }))
  ];

  let idx = 0;
  let mediaRecorder = null;
  let chunks = [];
  let audioUrl = null;
  let recording = false;

  function render() {
    if (!allItems.length) {
      container.innerHTML = `<div class="card"><p>Data pertanyaan Speaking belum tersedia.</p></div>`;
      return;
    }

    const item = allItems[idx];

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Speaking Studio (${idx + 1}/${allItems.length})</h2>
          <span class="badge-tag">${item.type}</span>
        </div>

        <div style="padding:16px;border-radius:10px;background:var(--color-surface-alt);margin-bottom:16px;white-space:pre-line;">
          <strong>${item.prompt}</strong>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <button id="rec-start" class="btn btn-primary" ${recording ? 'disabled' : ''}>Mulai Rekam</button>
          <button id="rec-stop" class="btn btn-secondary" ${!recording ? 'disabled' : ''}>Berhenti Rekam</button>
          <button id="spk-done" class="btn btn-secondary">Tandai Selesai (+15 XP)</button>
        </div>

        ${audioUrl ? `<audio controls src="${audioUrl}" style="width:100%;margin-bottom:14px;"></audio>` : ''}

        <div style="display:flex;justify-content:space-between;">
          <button id="spk-prev" class="btn btn-secondary">Sebelumnya</button>
          <button id="spk-next" class="btn btn-secondary">Berikutnya</button>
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

    document.getElementById('spk-done')?.addEventListener('click', () => {
      store.update(s => {
        s.progress.speakingPracticed = (s.progress.speakingPracticed || 0) + 1;
        s.gamification.xp = (s.gamification.xp || 0) + 15;
      });
      showToast('Latihan Speaking tercatat (+15 XP)!', 'success');
    });

    document.getElementById('spk-prev')?.addEventListener('click', () => { idx = (idx - 1 + allItems.length) % allItems.length; render(); });
    document.getElementById('spk-next')?.addEventListener('click', () => { idx = (idx + 1) % allItems.length; render(); });
  }

  render();
}
