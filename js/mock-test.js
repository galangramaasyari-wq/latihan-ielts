
import { store } from './storage.js';
import { rawScoreToBand } from './scoring.js';
import { showToast } from './utils.js';

export function renderMockTestView(container, appData) {
  const packages = appData.mockPackages || [];
  const history = store.getState().progress.mockResults || [];

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <h2 class="card-title">Mock Test Center</h2>
      <p>Pilih paket simulasi ujian untuk mencatat skor dan estimasi Band IELTS.</p>
      <div style="display:grid;gap:12px;margin-top:14px;">
        ${packages.map((pkg, i) => `
          <div class="card" style="padding:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <strong>${pkg.title}</strong>
              <div style="font-size:0.9rem;color:var(--color-text-muted);">${pkg.track} • Durasi: ${pkg.durationMinutes} menit</div>
            </div>
            <button class="btn btn-primary" data-mock-idx="${i}">Catat Simulasi (+50 XP)</button>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <h3>Riwayat Mock Test (${history.length})</h3>
      ${history.length ? `
        <ul style="padding-left:18px;margin-top:8px;">
          ${history.map(item => `<li>${item.title}: <strong>Band ${item.estimatedBand}</strong> (${item.correct}/${item.total})</li>`).join('')}
        </ul>
      ` : `<p style="color:var(--color-text-muted);margin-top:6px;">Belum ada riwayat mock test.</p>`}
    </div>
  `;

  container.querySelectorAll('[data-mock-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const pkg = packages[Number(btn.getAttribute('data-mock-idx'))];
      const total = pkg.totalQuestions || 40;
      const correct = Math.round(total * 0.72);
      const estimatedBand = rawScoreToBand(correct, total);

      store.update(s => {
        s.progress.mockResults = s.progress.mockResults || [];
        s.progress.mockResults.push({
          id: pkg.id,
          title: pkg.title,
          correct,
          total,
          estimatedBand,
          completedAt: Date.now()
        });
        s.gamification.xp = (s.gamification.xp || 0) + 50;
      });
      showToast(`Simulasi tersimpan! Estimasi Band ${estimatedBand} (+50 XP)`, 'success');
      renderMockTestView(container, appData);
    });
  });
}
