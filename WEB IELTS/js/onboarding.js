
import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';

export function renderOnboardingModal(onComplete) {
  const overlay = document.getElementById('onboarding-overlay');
  if (!overlay) return;

  const state = store.getState();
  let step = 1;
  const draft = {
    displayName: state.profile.displayName || 'Pelajar IELTS',
    track: state.profile.track || 'Academic',
    targetBand: state.profile.targetBand || '7.0',
    currentLevel: state.profile.currentLevel || 1,
    dailyMinutes: state.profile.dailyMinutes || 30
  };

  function draw() {
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="card modal-card">
        <div class="card-header">
          <h2 class="card-title">Pengaturan Awal IELTS Academy (${step}/2)</h2>
        </div>
        ${step === 1 ? `
          <div style="display:grid;gap:14px;">
            <label>
              <strong>Nama Tampilan</strong>
              <input id="ob-name" type="text" maxlength="40" value="${escapeHtml(draft.displayName)}" style="width:100%;padding:8px;margin-top:4px;" />
            </label>
            <label>
              <strong>Jalur IELTS</strong>
              <select id="ob-track" style="width:100%;padding:8px;margin-top:4px;">
                <option value="Academic" ${draft.track === 'Academic' ? 'selected' : ''}>Academic</option>
                <option value="General Training" ${draft.track === 'General Training' ? 'selected' : ''}>General Training</option>
              </select>
            </label>
            <label>
              <strong>Target Band</strong>
              <select id="ob-target" style="width:100%;padding:8px;margin-top:4px;">
                ${['5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5'].map(b => `
                  <option value="${b}" ${String(draft.targetBand) === b ? 'selected' : ''}>Band ${b}</option>
                `).join('')}
              </select>
            </label>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
              <button id="ob-next" class="btn btn-primary">Lanjut</button>
            </div>
          </div>
        ` : `
          <div style="display:grid;gap:14px;">
            <label>
              <strong>Perkiraan Level Awal (0–6)</strong>
              <input id="ob-level" type="number" min="0" max="6" value="${draft.currentLevel}" style="width:100%;padding:8px;margin-top:4px;" />
            </label>
            <label>
              <strong>Target Belajar Harian (menit)</strong>
              <input id="ob-minutes" type="number" min="10" max="240" step="5" value="${draft.dailyMinutes}" style="width:100%;padding:8px;margin-top:4px;" />
            </label>
            <div style="display:flex;justify-content:space-between;gap:8px;margin-top:8px;">
              <button id="ob-back" class="btn btn-secondary">Kembali</button>
              <button id="ob-save" class="btn btn-primary">Simpan & Mulai</button>
            </div>
          </div>
        `}
      </div>
    `;

    document.getElementById('ob-next')?.addEventListener('click', () => {
      draft.displayName = document.getElementById('ob-name')?.value.trim() || 'Pelajar IELTS';
      draft.track = document.getElementById('ob-track')?.value || 'Academic';
      draft.targetBand = document.getElementById('ob-target')?.value || '7.0';
      step = 2;
      draw();
    });

    document.getElementById('ob-back')?.addEventListener('click', () => {
      draft.currentLevel = Number(document.getElementById('ob-level')?.value ?? draft.currentLevel);
      draft.dailyMinutes = Number(document.getElementById('ob-minutes')?.value ?? draft.dailyMinutes);
      step = 1;
      draw();
    });

    document.getElementById('ob-save')?.addEventListener('click', () => {
      draft.currentLevel = Math.min(6, Math.max(0, Number(document.getElementById('ob-level')?.value ?? draft.currentLevel)));
      draft.dailyMinutes = Math.max(10, Number(document.getElementById('ob-minutes')?.value ?? draft.dailyMinutes));

      store.update(s => {
        s.profile = { ...s.profile, ...draft, onboarded: true };
      });
      overlay.classList.add('hidden');
      showToast('Preferensi belajar tersimpan!', 'success');
      onComplete?.();
    });
  }

  draw();
}
