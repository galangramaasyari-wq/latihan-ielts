import { store } from './storage.js';
import { computeAnalytics } from './progress.js';
import { openModal, closeModal, showToast, escapeHtml } from './utils.js';
import { evaluateAchievements } from './achievements.js';
import { renderOnboardingModal } from './onboarding.js';
import { effectiveStreak, todayStats, lastDays, dateKey } from './gamification.js';
import { countDueVocab } from './vocabulary.js';
import { ensureQuestsState, claimDailyQuest, claimWeeklyQuest } from './quests.js';

function recommendNext(appData, analytics) {
  const state = store.getState();
  const due = countDueVocab(appData.vocabulary || []);
  if (due > 0) {
    return { route: 'vocabulary', icon: '🔤', title: `Review ${due} kartu kosakata yang jatuh tempo`, sub: 'Menjaga hafalan tetap kuat — hanya ±3 menit.' };
  }
  const doneToday = analytics.dailyDoneToday || 0;
  if (doneToday < 4) {
    return {
      route: 'daily-study',
      icon: '📅',
      title: `Lanjutkan Belajar Harian (${doneToday}/4 skill selesai)`,
      sub: 'Sesi adaptif harian Listening, Writing, Reading, dan Speaking sesuai levelmu.'
    };
  }
  const done = state.progress.lessonsCompleted || {};
  const level = state.profile.currentLevel ?? 1;
  const nextLesson = (appData.lessons || []).find(l => l.level >= level && !done[l.id]);
  if (nextLesson) {
    return { route: 'curriculum', icon: '🗺️', title: `Lanjutkan materi: ${nextLesson.title}`, sub: `Level ${nextLesson.level} • ${nextLesson.skill}` };
  }
  const skills = [
    ['listening', '🎧', 'Listening Lab', analytics.listeningPct],
    ['reading', '📖', 'Reading Lab', analytics.readingPct],
    ['writing', '✍️', 'Writing Studio', analytics.writingPct],
    ['speaking', '🎙️', 'Speaking Studio', analytics.speakingPct]
  ].sort((a, b) => a[3] - b[3]);
  const [route, icon, label, pct] = skills[0];
  return { route, icon, title: `Perkuat ${label}`, sub: `Keterampilan dengan progres terendah (${pct}%).` };
}

export function renderDashboard(container, appData, { navigate, refresh }) {
  ensureQuestsState();
  const state = store.getState();
  const analytics = computeAnalytics(appData);
  const streak = effectiveStreak(state);
  const today = todayStats(state);
  const goal = Math.max(1, Number(state.profile.dailyMinutes) || 30);
  const goalPct = Math.min(100, Math.round((today.minutes / goal) * 100));
  const week = lastDays(7, state);
  const maxMin = Math.max(goal, ...week.map(d => d.minutes), 1);
  const next = recommendNext(appData, analytics);
  const lastMock = (state.progress.mockResults || [])[0];
  const prevMock = (state.progress.mockResults || [])[1];
  const name = escapeHtml(state.profile.displayName);
  const targetBandLabel = escapeHtml(state.profile.targetBand);
  const estBandLabel = lastMock ? Number(lastMock.estimatedBand).toFixed(1) : '—';
  const totalSkillPct = Math.round(
    (analytics.listeningPct + analytics.readingPct + analytics.writingPct + analytics.speakingPct) / 4
  );

  const dailyQuests = state.quests?.daily || [];
  const weeklyQuest = state.quests?.weekly || { targetXp: 250, currentXp: 0, rewardXp: 150, claimed: false };
  const weeklyPct = Math.min(100, Math.round(((Number(weeklyQuest.currentXp) || 0) / Math.max(1, Number(weeklyQuest.targetXp) || 250)) * 100));
  const weeklyDone = (Number(weeklyQuest.currentXp) || 0) >= (Number(weeklyQuest.targetXp) || 250);

  const quickModules = [
    { route: 'daily-study', icon: '📅', title: 'Belajar Harian', sub: `${analytics.dailyDoneToday || 0}/4 Skill Hari Ini` },
    { route: 'listening', icon: '🎧', title: 'Listening Lab', sub: 'Audio & Transkrip' },
    { route: 'reading', icon: '📖', title: 'Reading Lab', sub: 'Teks & Analisis' },
    { route: 'writing', icon: '✍️', title: 'Writing Studio', sub: 'Esai & Rubrik' },
    { route: 'speaking', icon: '🎙️', title: 'Speaking Studio', sub: 'Rekam & Cue Card' },
    { route: 'vocabulary', icon: '🃏', title: 'Flashcards', sub: 'Flip & Kuis SRS' },
    { route: 'grammar', icon: '📐', title: 'Grammar Lab', sub: 'Tata Bahasa' },
    { route: 'placement', icon: '🧭', title: 'Placement Test', sub: 'Cek Level Awal' },
    { route: 'mock-test', icon: '🎯', title: 'Mock Test', sub: 'Simulasi Skor' }
  ];

  container.innerHTML = `
    <div class="hero-banner">
      <div class="hero-main">
        <h1>Selamat datang, ${name}!</h1>
        <p>Jalur persiapan <strong>IELTS ${escapeHtml(state.profile.track)}</strong> menuju <strong>Band ${targetBandLabel}</strong>. Target belajar harian Anda: ${goal} menit/hari.</p>
        <div class="hero-badges">
          <span class="hero-badge">Level ${state.profile.currentLevel}</span>
          ${(() => {
            const sk = state.dailyStudy?.skillLevelsNum;
            if (!sk) return '';
            return `<span class="hero-badge">L${sk.listening ?? 2}·W${sk.writing ?? 2}·R${sk.reading ?? 2}·S${sk.speaking ?? 2}</span>`;
          })()}
          <span class="hero-badge">🔥 Streak ${streak} Hari</span>
          <span class="hero-badge">⭐ ${state.gamification.xp} XP</span>
        </div>
      </div>
      <div class="hero-focus-panel" aria-label="Ringkasan Target dan Aksi Cepat">
        <div class="hero-focus-head">
          <span>Target Band ${targetBandLabel}</span>
          <strong>Est. ${estBandLabel}</strong>
        </div>
        <div class="hero-focus-metric">
          <span>4 Skill Rata-rata: <strong>${totalSkillPct}%</strong></span>
          <span>Hari ini: <strong>${goalPct}%</strong></span>
        </div>
        <div class="hero-focus-bar">
          <div class="hero-focus-bar-fill" style="width:${goalPct}%"></div>
        </div>
        <div class="hero-focus-actions">
          <button type="button" class="hero-cta-btn" data-quick-route="${next.route}">Lanjut Belajar</button>
          <button type="button" class="hero-ghost-btn" data-quick-route="mock-test">Mock Test</button>
        </div>
      </div>
    </div>

    <div class="card next-step-card" style="margin-bottom:16px;">
      <div style="flex:1;min-width:0;">
        <small style="color:var(--color-text-muted);">Langkah berikutnya untuk Anda</small>
        <h3 style="margin-top:2px;">${next.icon} ${escapeHtml(next.title)}</h3>
        <p style="font-size:0.9rem;color:var(--color-text-muted);">${escapeHtml(next.sub)}</p>
      </div>
      <button class="btn btn-primary" type="button" data-quick-route="${next.route}">Mulai Sekarang →</button>
    </div>

    <div class="card" style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
      <div>
        <h3 class="card-title" style="margin-bottom:4px;">📅 Belajar Harian Hari Ini</h3>
        <div style="font-size:0.88rem;color:var(--color-text-muted);">
          <strong>${analytics.dailyDoneToday || 0}/4</strong> skill selesai • Level adaptif per skill:
          ${(() => {
            const base = state.profile.currentLevel ?? 2;
            const sk = state.dailyStudy?.skillLevelsNum || {};
            return `L${sk.listening ?? base} · W${sk.writing ?? base} · R${sk.reading ?? base} · S${sk.speaking ?? base}`;
          })()}
        </div>
      </div>
      <button class="btn btn-secondary" type="button" data-quick-route="daily-study">${(analytics.dailyDoneToday || 0) >= 4 ? 'Lihat Rekap' : 'Buka Belajar Harian →'}</button>
    </div>

        ${(() => {
      const examDateStr = state.profile.examDate || '';
      let infoHtml = `<span style="color:var(--color-text-muted);font-size:0.86rem;">Atur tanggal ujianmu untuk melihat hitung mundur dan fase belajar yang disarankan.</span>`;
      if (examDateStr) {
        const parts = examDateStr.split('-').map(Number);
        if (parts.length === 3) {
          const examD = new Date(parts[0], parts[1] - 1, parts[2]);
          const now = new Date();
          const todayD = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          const daysLeft = Math.ceil((examD - todayD) / 86400000);
          let phase, phaseTip;
          if (daysLeft < 0) {
            phase = 'Tanggal ujian sudah lewat';
            phaseTip = 'Perbarui tanggal jika kamu menjadwalkan ujian berikutnya.';
          } else if (daysLeft === 0) {
            phase = 'Hari H Ujian!';
            phaseTip = 'Istirahat cukup, percaya diri, dan fokus pada instruksi soal.';
          } else if (daysLeft <= 7) {
            phase = 'Fase Simulasi & Pemulihan';
            phaseTip = 'Fokus Mock Test berbatas waktu, review Error Bank, dan jaga stamina.';
          } else if (daysLeft <= 21) {
            phase = 'Fase Latihan Berbatas Waktu';
            phaseTip = 'Latih esai & reading dengan timer ketat serta ulangi jawaban Speaking.';
          } else {
            phase = 'Fase Penguatan Fondasi';
            phaseTip = 'Bangun konsistensi Belajar Harian 4 skill, kosakata SRS, dan grammar inti.';
          }
          const badgeText = daysLeft >= 0 ? `H-${daysLeft}` : 'Selesai';
          infoHtml = `
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:0.88rem;">
              <span class="band-pill" style="font-size:0.82rem;padding:4px 10px;">⏳ ${badgeText}</span>
              <span><strong>${phase}</strong> — <span style="color:var(--color-text-muted);">${phaseTip}</span></span>
            </div>
          `;
        }
      }
      return `
        <div class="card" style="margin-bottom:16px;display:grid;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <h3 class="card-title" style="margin:0;">🗓️ Hitung Mundur Ujian IELTS</h3>
            <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;">
              <span>Tanggal Ujian:</span>
              <input id="dash-exam-date-input" type="date" value="${escapeHtml(examDateStr)}" style="padding:5px 8px;border-radius:8px;border:1px solid var(--color-border);background:var(--color-surface);color:var(--color-text);" />
            </label>
          </div>
          ${infoHtml}
        </div>
      `;
    })()}

    <div class="today-grid">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Target Hari Ini</h3>
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
          <div class="goal-ring" style="--pct:${goalPct}" role="img" aria-label="Progres target harian ${goalPct} persen">
            <div class="goal-ring-inner"><div><strong>${today.minutes}</strong><br><small>/ ${goal} mnt</small></div></div>
          </div>
          <div style="font-size:0.9rem;display:grid;gap:4px;">
            <span>⭐ +${today.xp} XP hari ini</span>
            <span>🔥 Streak: <strong>${streak}</strong> hari (terbaik ${state.gamification.bestStreak || 0})</span>
            <span style="color:var(--color-text-muted);">${goalPct >= 100 ? '🎉 Target harian tercapai!' : 'Waktu dihitung saat Anda aktif belajar.'}</span>
          </div>
        </div>
      </div>
      <div class="card">
        <h3 class="card-title">Aktivitas 7 Hari (menit belajar)</h3>
        <div class="week-bars" role="img" aria-label="Grafik menit belajar 7 hari terakhir">
          ${week.map(d => `
            <div class="week-bar ${d.isToday ? 'is-today' : ''}" title="${d.key}: ${d.minutes} menit, ${d.xp} XP">
              <span>${d.minutes}</span>
              <div class="week-bar-fill" style="height:${Math.max(3, Math.round((d.minutes / maxMin) * 70))}px"></div>
              <span>${escapeHtml(d.label)}</span>
            </div>`).join('')}
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <div class="card-header" style="margin-bottom:12px;">
        <div>
          <h2 class="card-title">🎯 Daily Quest & Target Mingguan</h2>
          <p style="font-size:0.88rem;color:var(--color-text-muted);margin-top:2px;">
            Klik misi untuk langsung menuju modul latihannya dan klaim bonus XP setelah selesai.
          </p>
        </div>
      </div>

      <div style="display:grid;gap:10px;margin-bottom:16px;">
        ${dailyQuests.map(q => {
          const done = (Number(q.current) || 0) >= (Number(q.target) || 1);
          const pct = Math.min(100, Math.round(((Number(q.current) || 0) / Math.max(1, Number(q.target) || 1)) * 100));
          const targetRoute = q.route || 'dashboard';
          const actionText = q.actionLabel || 'Mulai →';

          let actionHtml = `
            <button type="button" class="btn btn-secondary" data-quick-route="${escapeHtml(targetRoute)}" style="min-height:38px;padding:6px 12px;font-size:0.84rem;">
              ${escapeHtml(actionText)} (+${q.rewardXp} XP)
            </button>
          `;
          if (q.claimed) {
            actionHtml = `<span style="font-size:0.82rem;font-weight:600;color:var(--color-success, #16a34a);">✓ Diklaim (+${q.rewardXp} XP)</span>`;
          } else if (done) {
            actionHtml = `<button type="button" class="btn btn-primary" data-claim-daily="${escapeHtml(q.id)}" style="min-height:38px;padding:6px 12px;font-size:0.84rem;">Klaim +${q.rewardXp} XP</button>`;
          }

          return `
            <div style="padding:12px;border:1px solid var(--color-border, #e2e8f0);border-radius:12px;display:grid;gap:10px;">
              <div style="cursor:pointer;" data-quick-route="${escapeHtml(targetRoute)}" title="Klik untuk menuju modul">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
                  <strong style="font-size:0.92rem;line-height:1.35;">${escapeHtml(q.icon)} ${escapeHtml(q.title)}</strong>
                  <span style="font-size:0.82rem;color:var(--color-text-muted);flex-shrink:0;">${q.current}/${q.target}</span>
                </div>
                <div class="progress-track" style="height:7px;">
                  <div class="progress-fill" style="width:${pct}%"></div>
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;">${actionHtml}</div>
            </div>
          `;
        }).join('')}
      </div>

      <div style="padding:12px 14px;border-radius:12px;background:var(--color-surface-alt, rgba(148,163,184,0.1));display:grid;gap:10px;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
            <strong style="font-size:0.94rem;line-height:1.35;">🏆 Target Mingguan: Kumpulkan ${weeklyQuest.targetXp} XP</strong>
            <span style="font-size:0.84rem;color:var(--color-text-muted);flex-shrink:0;">${weeklyQuest.currentXp} / ${weeklyQuest.targetXp} XP</span>
          </div>
          <div class="progress-track" style="height:8px;">
            <div class="progress-fill" style="width:${weeklyPct}%"></div>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;">
          ${weeklyQuest.claimed
            ? `<span style="font-size:0.84rem;font-weight:600;color:var(--color-success, #16a34a);">✓ Bonus +${weeklyQuest.rewardXp} XP Diklaim</span>`
            : weeklyDone
              ? `<button type="button" id="claim-weekly-btn" class="btn btn-primary" style="min-height:38px;padding:6px 12px;font-size:0.85rem;">Klaim +${weeklyQuest.rewardXp} XP</button>`
              : `<button type="button" class="btn btn-secondary" data-quick-route="${escapeHtml(next.route)}" style="min-height:38px;padding:6px 12px;font-size:0.84rem;">Kejar XP → (+${weeklyQuest.rewardXp} XP)</button>`
          }
        </div>
      </div>
    </div>

    <div class="quick-modules-grid" aria-label="Akses Cepat Modul Latihan">
      ${quickModules.map(m => `
        <button type="button" class="quick-module-card" data-quick-route="${m.route}">
          <span class="qm-icon">${m.icon}</span>
          <span class="qm-info">
            <strong>${m.title}</strong>
            <small>${m.sub}</small>
          </span>
        </button>
      `).join('')}
    </div>

    <div class="grid-4" style="margin-bottom:20px;">
      <div class="card kpi-card">
        <div class="kpi-top"><span>Kurikulum Selesai</span><span>📘</span></div>
        <div class="kpi-value">${analytics.completedLessons}/${analytics.totalLessons}</div>
        <div class="kpi-sub">${analytics.lessonPct}% materi selesai</div>
      </div>
      <div class="card kpi-card">
        <div class="kpi-top"><span>Kosakata Dikuasai</span><span>🔤</span></div>
        <div class="kpi-value">${analytics.masteredVocab}/${analytics.totalVocab}</div>
        <div class="kpi-sub">${analytics.vocabPct}% bank kosakata</div>
      </div>
      <div class="card kpi-card">
        <div class="kpi-top"><span>Grammar Lab</span><span>📐</span></div>
        <div class="kpi-value">${analytics.completedGrammar}/${analytics.totalGrammar}</div>
        <div class="kpi-sub">${analytics.grammarPct}% topik dikuasai</div>
      </div>
      <div class="card kpi-card">
        <div class="kpi-top"><span>Estimasi Band (Mock)</span><span>🎯</span></div>
        <div class="kpi-value">${lastMock ? Number(lastMock.estimatedBand).toFixed(1) : '—'}</div>
        <div class="kpi-sub">${lastMock
          ? `${state.progress.mockResults.length} simulasi${prevMock ? ` • ${lastMock.estimatedBand >= prevMock.estimatedBand ? '▲' : '▼'} dari ${Number(prevMock.estimatedBand).toFixed(1)}` : ''} • target ${escapeHtml(state.profile.targetBand)}`
          : 'Belum ada simulasi ujian'}</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <div class="card-header">
        <h2 class="card-title">Progres 4 Keterampilan & Fondasi</h2>
      </div>
      <div class="skill-meter-list">
        ${[
          ['Listening Lab', analytics.listeningPct],
          ['Reading Lab', analytics.readingPct],
          ['Writing Studio', analytics.writingPct],
          ['Speaking Studio', analytics.speakingPct],
          ['Flashcards Kosakata', analytics.vocabPct],
          ['Grammar Lab', analytics.grammarPct]
        ].map(([label, pct]) => `
          <div class="skill-meter-row">
            <div class="skill-meter-head"><span>${label}</span><span>${pct}%</span></div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Pengaturan Akun, Cadangan & Reset</h3>
          <p style="font-size:0.88rem;color:var(--color-text-muted);margin-top:4px;">
            Progres tersinkronisasi otomatis ke cloud Supabase saat Anda masuk. Anda juga dapat mengunduh cadangan JSON lokal sebagai salinan tambahan (API key Gemini tidak ikut dicadangkan).
          </p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button id="edit-profile-btn" class="btn btn-secondary" type="button">⚙️ Edit Target Profil</button>
          <button id="export-progress-btn" class="btn btn-secondary" type="button">⬇️ Unduh Cadangan</button>
          <button id="import-progress-btn" class="btn btn-secondary" type="button">⬆️ Pulihkan Cadangan</button>
          <input id="import-progress-input" type="file" accept="application/json,.json" class="hidden" />
          <button id="open-reset-progress-btn" class="btn btn-secondary" type="button" style="border-color:var(--color-danger);color:var(--color-danger);">🔄 Reset Progres Belajar</button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-quick-route]').forEach(el => {
    el.addEventListener('click', () => navigate(el.getAttribute('data-quick-route')));
  });

  container.querySelectorAll('[data-claim-daily]').forEach(btn => {
    btn.addEventListener('click', () => {
      const qId = btn.getAttribute('data-claim-daily');
      const gained = claimDailyQuest(qId);
      if (gained > 0) {
        evaluateAchievements(appData.achievements);
        showToast(`Misi harian selesai! +${gained} XP ditambahkan.`, 'success');
        refresh();
      }
    });
  });

  document.getElementById('claim-weekly-btn')?.addEventListener('click', () => {
    const gained = claimWeeklyQuest();
    if (gained > 0) {
      evaluateAchievements(appData.achievements);
      showToast(`Target mingguan tercapai! Bonus +${gained} XP ditambahkan.`, 'success');
      refresh();
    }
  });

  document.getElementById('edit-profile-btn')?.addEventListener('click', () => {
    renderOnboardingModal(() => refresh());
  });

  document.getElementById('export-progress-btn')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(store.exportState(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ielts-academy-backup-${dateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Cadangan progres diunduh.', 'success');
  });

  const importInput = document.getElementById('import-progress-input');
  document.getElementById('import-progress-btn')?.addEventListener('click', () => importInput?.click());
  importInput?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      if (!window.confirm('Pulihkan cadangan? Progres saat ini di browser ini akan DITIMPA.')) return;
      store.importState(payload);
      evaluateAchievements(appData.achievements);
      showToast('Progres berhasil dipulihkan.', 'success');
      refresh();
    } catch (err) {
      showToast(err.message || 'Berkas cadangan tidak dapat dibaca.', 'error');
    } finally {
      importInput.value = '';
    }
  });

  document.getElementById('open-reset-progress-btn')?.addEventListener('click', () => {
    openModal('Reset Progres Belajar', `
      <div style="display:grid;gap:12px;">
        <p style="font-size:0.94rem;">
          Tindakan ini akan menghapus seluruh riwayat latihan Anda (<strong>Kurikulum, Kosakata SRS, Grammar, Listening, Reading, draf Writing, Speaking, Mock Test, XP, streak, dan Lencana</strong>). Tips: unduh cadangan terlebih dahulu.
        </p>
        <label style="display:flex;align-items:center;gap:8px;font-size:0.9rem;cursor:pointer;">
          <input id="reset-keep-profile" type="checkbox" checked style="width:18px;height:18px;" />
          <span>Pertahankan Nama, Jalur IELTS, & Target Band profil saya</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:0.9rem;cursor:pointer;">
          <input id="reset-keep-ai" type="checkbox" checked style="width:18px;height:18px;" />
          <span>Pertahankan pengaturan & API Key IELTS AI Coach</span>
        </label>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px;">
          <button id="cancel-reset-progress" class="btn btn-secondary" type="button">Batal</button>
          <button id="confirm-reset-progress" class="btn btn-primary" type="button" style="background:var(--color-danger);">Ya, Reset Semua Progres</button>
        </div>
      </div>
    `);

    document.getElementById('cancel-reset-progress')?.addEventListener('click', closeModal);
    document.getElementById('confirm-reset-progress')?.addEventListener('click', () => {
      const keepProfile = Boolean(document.getElementById('reset-keep-profile')?.checked);
      const keepAiKey = Boolean(document.getElementById('reset-keep-ai')?.checked);
      store.resetProgress({ keepProfile, keepAiKey });
      evaluateAchievements(appData.achievements);
      closeModal();
      showToast('Seluruh progres belajar berhasil di-reset ke awal!', 'success');
      if (!keepProfile) {
        renderOnboardingModal(() => refresh());
      } else {
        refresh();
      }
    });
  });

  document.getElementById('dash-exam-date-input')?.addEventListener('change', e => {
    const val = e.target.value || '';
    store.update(s => {
      s.profile.examDate = val;
    });
    showToast(val ? `Tanggal ujian disimpan: ${val}` : 'Tanggal ujian dikosongkan.', 'success');
    refresh();
  });
}
