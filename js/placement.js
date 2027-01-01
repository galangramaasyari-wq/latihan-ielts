import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { recordScore } from './gamification.js';

export function renderPlacementView(container, appData) {
  const questions = appData.placement || [];
  let index = 0;
  const answers = {};
  let finished = false;

  const LEVEL_MAP = [
    { cefr: 'A1', label: 'Sangat Dasar / Perkenalan', desc: 'Soal mudah: perkenalan diri, kosakata harian, kalimat pendek.' },
    { cefr: 'A2', label: 'Dasar', desc: 'Soal mudah: rutinitas harian, pesan singkat, pemahaman langsung.' },
    { cefr: 'B1', label: 'Menengah Awal', desc: 'Soal menengah: komunikasi sehari-hari & konteks kerja ringan.' },
    { cefr: 'B1', label: 'Menengah', desc: 'Soal menengah: percakapan kerja, travel, dan dasar IELTS.' },
    { cefr: 'B2', label: 'Menengah Atas', desc: 'Soal lanjut: diskusi profesional, argumen seimbang, inferensi.' },
    { cefr: 'C1', label: 'Lanjut', desc: 'Soal lanjut: teks analitik panjang, opini kompleks, gaya IELTS tinggi.' },
    { cefr: 'C2', label: 'Sangat Sulit', desc: 'Soal sangat sulit: teks akademik padat, inferensi tersirat, sintesis kritis.' }
  ];

  function estimateLevel(ratio) {
    if (ratio >= 0.9) return 6;
    if (ratio >= 0.75) return 5;
    if (ratio >= 0.6) return 4;
    if (ratio >= 0.45) return 3;
    if (ratio >= 0.3) return 2;
    if (ratio >= 0.15) return 1;
    return 0;
  }

  function render() {
    if (!questions.length) {
      container.innerHTML = `<div class="card"><p>Soal Placement Test belum tersedia.</p></div>`;
      return;
    }

    if (finished) {
      const correctCount = questions.reduce((acc, q, idx) => acc + (answers[idx] === q.answer ? 1 : 0), 0);
      const ratio = correctCount / questions.length;
      const suggestedLevel = estimateLevel(ratio);
      const info = LEVEL_MAP[suggestedLevel] || LEVEL_MAP[0];
      const optsHtml = (selectedLv) => LEVEL_MAP.map((m, lv) =>
        `<option value="${lv}" ${lv === selectedLv ? 'selected' : ''}>Level ${lv} — ${m.cefr} (${m.label})</option>`
      ).join('');

      container.innerHTML = `
        <div class="card">
          <h2>Hasil Placement Test</h2>
          <p>Skor Tes Tertulis: <strong>${correctCount} / ${questions.length}</strong> (${Math.round(ratio * 100)}%)</p>
          <p>Rekomendasi Level Awal: <strong>Level ${suggestedLevel} (${info.cefr} — ${info.label})</strong></p>
          <p style="font-size:0.9rem;color:var(--color-text-muted);margin-top:6px;">
            Penyesuaian soal adaptif <strong>Belajar Harian</strong>: ${escapeHtml(info.desc)}
          </p>

          <div style="margin-top:16px;padding:14px;border-radius:12px;background:var(--color-surface-2, rgba(0,0,0,0.03));">
            <strong style="display:block;margin-bottom:4px;">Sesuaikan Level per Skill (Opsional)</strong>
            <p style="font-size:0.84rem;color:var(--color-text-muted);margin:0 0 12px 0;">
              Tes di atas mengukur kemampuan tertulis/membaca. Jika merasa Listening, Writing, atau Speaking kamu berbeda level, ubah langsung di bawah ini.
            </p>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
              <label style="display:grid;gap:4px;font-size:0.88rem;">
                <span><strong>Reading</strong> (dari skor tes)</span>
                <select id="pl-rdg-lv">${optsHtml(suggestedLevel)}</select>
              </label>
              <label style="display:grid;gap:4px;font-size:0.88rem;">
                <span><strong>Listening</strong></span>
                <select id="pl-lis-lv">${optsHtml(suggestedLevel)}</select>
              </label>
              <label style="display:grid;gap:4px;font-size:0.88rem;">
                <span><strong>Writing</strong></span>
                <select id="pl-wrt-lv">${optsHtml(suggestedLevel)}</select>
              </label>
              <label style="display:grid;gap:4px;font-size:0.88rem;">
                <span><strong>Speaking</strong></span>
                <select id="pl-spk-lv">${optsHtml(suggestedLevel)}</select>
              </label>
            </div>
          </div>

          <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap;">
            <button id="apply-level-btn" class="btn btn-primary">Terapkan ke Profil & Belajar Harian</button>
            <button id="retake-placement-btn" class="btn btn-secondary">Ulangi Tes</button>
          </div>
        </div>
      `;

      document.getElementById('apply-level-btn')?.addEventListener('click', () => {
        const readLv = (id) => Math.min(6, Math.max(0, Number(document.getElementById(id)?.value ?? suggestedLevel)));
        const skillLevelsNum = {
          reading: readLv('pl-rdg-lv'),
          listening: readLv('pl-lis-lv'),
          writing: readLv('pl-wrt-lv'),
          speaking: readLv('pl-spk-lv')
        };
        const avgLevel = Math.round((skillLevelsNum.reading + skillLevelsNum.listening + skillLevelsNum.writing + skillLevelsNum.speaking) / 4);
        const cefrFor = (lv) => (LEVEL_MAP[lv] || LEVEL_MAP[0]).cefr;
        const levels = {
          reading: cefrFor(skillLevelsNum.reading),
          listening: cefrFor(skillLevelsNum.listening),
          writing: cefrFor(skillLevelsNum.writing),
          speaking: cefrFor(skillLevelsNum.speaking)
        };
        store.update(s => {
          s.profile.currentLevel = avgLevel;
          s.dailyStudy = s.dailyStudy || {};
          s.dailyStudy.skillLevelsNum = { ...skillLevelsNum };
          s.dailyStudy.levels = { ...levels };
          s.dailyStudy.placementDone = true;
          s.dailyStudy.placementLevel = avgLevel;
        });
        const gained = recordScore('placementResults', 'placement', {
          correct: correctCount,
          total: questions.length,
          suggestedLevel,
          skillLevelsNum,
          cefr: cefrFor(avgLevel)
        });
        showToast(
          `Level diterapkan! L${skillLevelsNum.listening} · W${skillLevelsNum.writing} · R${skillLevelsNum.reading} · S${skillLevelsNum.speaking}.${gained ? ` (+${gained} XP)` : ''}`,
          'success'
        );
      });

      document.getElementById('retake-placement-btn')?.addEventListener('click', () => {
        index = 0;
        Object.keys(answers).forEach(k => delete answers[k]);
        finished = false;
        render();
      });
      return;
    }

    const q = questions[index];
    const selected = answers[index];

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Placement Test (${index + 1}/${questions.length})</h2>
        </div>
        <p style="margin-bottom:14px;"><strong>${escapeHtml(q.question)}</strong></p>
        <div style="display:grid;gap:8px;margin-bottom:18px;">
          ${q.options.map(opt => `
            <label class="exam-option">
              <input type="radio" name="placement-opt" value="${escapeHtml(opt)}" ${selected === opt ? 'checked' : ''} />
              <span style="margin-left:8px;">${escapeHtml(opt)}</span>
            </label>
          `).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;">
          <button id="prev-q" class="btn btn-secondary" ${index === 0 ? 'disabled' : ''}>Sebelumnya</button>
          ${index < questions.length - 1
            ? `<button id="next-q" class="btn btn-primary">Berikutnya</button>`
            : `<button id="finish-q" class="btn btn-primary">Selesai & Hitung Level</button>`}
        </div>
      </div>
    `;

    container.querySelectorAll('input[name="placement-opt"]').forEach(input => {
      input.addEventListener('change', e => {
        answers[index] = e.target.value;
      });
    });

    document.getElementById('prev-q')?.addEventListener('click', () => { index = Math.max(0, index - 1); render(); });
    document.getElementById('next-q')?.addEventListener('click', () => { index = Math.min(questions.length - 1, index + 1); render(); });
    document.getElementById('finish-q')?.addEventListener('click', () => { finished = true; render(); });
  }

  render();
}
