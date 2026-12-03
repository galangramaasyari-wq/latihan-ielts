import { injectIcons, fetchJSON, openModal, closeModal, showToast } from './utils.js';
import { store } from './storage.js';
import { Router } from './router.js';
import { initNavigation, setActiveNav } from './navigation.js';
import { evaluateAchievements, renderAchievementsView } from './achievements.js';
import { computeAnalytics } from './progress.js';
import { normalizeAppData } from './data-adapter.js';
import { renderCurriculumView } from './curriculum.js';
import { renderOnboardingModal } from './onboarding.js';
import { renderPlacementView } from './placement.js';
import { renderVocabularyView } from './vocabulary.js';
import { renderGrammarView } from './grammar.js';
import { renderListeningView } from './listening.js';
import { renderReadingView } from './reading.js';
import { renderWritingView } from './writing.js';
import { renderSpeakingView } from './speaking.js';
import { renderMockTestView } from './mock-test.js';
import { aiAssistant } from './ai-assistant.js';

let APP_DATA = {};
let activeRouter = null;

async function loadAllData() {
  const [curr, les, voc, gram, lis, read, wrt, spk, qz, mock, ach] = await Promise.all([
    fetchJSON('data/curriculum.json'),
    fetchJSON('data/lessons.json'),
    fetchJSON('data/vocabulary.json'),
    fetchJSON('data/grammar.json'),
    fetchJSON('data/listening.json'),
    fetchJSON('data/reading.json'),
    fetchJSON('data/writing.json'),
    fetchJSON('data/speaking.json'),
    fetchJSON('data/quizzes.json'),
    fetchJSON('data/mock-tests.json'),
    fetchJSON('data/achievements.json')
  ]);

  APP_DATA = normalizeAppData({
    curriculum: curr?.levels,
    lessons: les?.lessons,
    vocabulary: voc?.vocabulary,
    grammar: gram?.topics,
    listening: lis?.sets,
    reading: read?.passages,
    writing: wrt?.tasks,
    writingRubric: wrt?.rubric,
    speaking: spk?.questions,
    cueCards: spk?.cueCards,
    speakingRubric: spk?.rubric,
    placement: qz?.placement,
    moduleQuizzes: qz?.moduleQuizzes,
    mockPackages: mock?.packages,
    achievements: ach?.achievements
  });
}

function renderOverviewDashboard(container) {
  const state = store.getState();
  const analytics = computeAnalytics(APP_DATA);

  const quickModules = [
    { route: 'listening', icon: '🎧', title: 'Listening Lab', sub: 'Audio & Transkrip' },
    { route: 'reading', icon: '📖', title: 'Reading Lab', sub: 'Teks & Analisis' },
    { route: 'writing', icon: '✍️', title: 'Writing Studio', sub: 'Esai & Rubrik' },
    { route: 'speaking', icon: '🎙️', title: 'Speaking Studio', sub: 'Rekam & Cue Card' },
    { route: 'vocabulary', icon: '🔤', title: 'Vocabulary', sub: 'Kartu SRS' },
    { route: 'grammar', icon: '📐', title: 'Grammar Lab', sub: 'Tata Bahasa' },
    { route: 'placement', icon: '🧭', title: 'Placement Test', sub: 'Cek Level Awal' },
    { route: 'mock-test', icon: '🎯', title: 'Mock Test', sub: 'Simulasi Skor' }
  ];

  container.innerHTML = `
    <div class="hero-banner">
      <div>
        <h1>Selamat datang, ${state.profile.displayName}!</h1>
        <p>Jalur persiapan <strong>IELTS ${state.profile.track}</strong> menuju <strong>Band ${state.profile.targetBand}</strong>. Target belajar harian Anda: ${state.profile.dailyMinutes} menit/hari.</p>
        <div class="hero-badges">
          <span class="hero-badge">Level ${state.profile.currentLevel}</span>
          <span class="hero-badge">🔥 Streak ${state.gamification.streak} Hari</span>
          <span class="hero-badge">⭐ ${state.gamification.xp} XP</span>
        </div>
      </div>
      <img class="hero-illustration" src="assets/illustrations/study-hero.svg" alt="IELTS Study Progress" />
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
        <div class="kpi-top"><span>Mock Test</span><span>🎯</span></div>
        <div class="kpi-value">${state.progress.mockResults.length}</div>
        <div class="kpi-sub">Simulasi ujian selesai</div>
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
          ['Vocabulary Builder', analytics.vocabPct],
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
          <h3 class="card-title">Pengaturan Akun & Reset Progres</h3>
          <p style="font-size:0.88rem;color:var(--color-text-muted);margin-top:4px;">
            Ubah target belajar atau atur ulang progres latihan, XP, lencana, dan riwayat Mock Test Anda dari awal.
          </p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button id="edit-profile-btn" class="btn btn-secondary" type="button">⚙️ Edit Target Profil</button>
          <button id="open-reset-progress-btn" class="btn btn-secondary" type="button" style="border-color:var(--color-danger);color:var(--color-danger);">🔄 Reset Progres Belajar</button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-quick-route]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-quick-route');
      if (target && activeRouter) activeRouter.navigate(target);
    });
  });

  document.getElementById('edit-profile-btn')?.addEventListener('click', () => {
    renderOnboardingModal(() => {
      if (activeRouter) activeRouter.resolve();
    });
  });

  document.getElementById('open-reset-progress-btn')?.addEventListener('click', () => {
    openModal('Reset Progres Belajar', `
      <div style="display:grid;gap:12px;">
        <p style="font-size:0.94rem;">
          Tindakan ini akan menghapus seluruh riwayat latihan Anda (<strong>Kurikulum, Kosakata SRS, Grammar, Listening, Reading, draf Writing, Speaking, Mock Test, XP, dan Lencana</strong>).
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
      let evaluatingAch = false;
  evaluateAchievements(APP_DATA.achievements);
  store.subscribe(() => {
    if (evaluatingAch) return;
    evaluatingAch = true;
    try {
      evaluateAchievements(APP_DATA.achievements);
    } finally {
      evaluatingAch = false;
    }
  });
      closeModal();
      showToast('Seluruh progres belajar berhasil di-reset ke awal!', 'success');
      if (!keepProfile) {
        renderOnboardingModal(() => activeRouter?.resolve());
      } else {
        activeRouter?.resolve();
      }
    });
  });
}

async function bootstrap() {
  injectIcons();
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);

  const main = document.getElementById('main-content');
  try {
    await loadAllData();
  } catch (err) {
    main.innerHTML = `
      <div class="card">
        <h2>Jalankan Melalui Local HTTP Server</h2>
        <p>Aplikasi ini memuat modul ES6 dan database JSON secara modular. Jalankan perintah berikut di folder <code>IELTS-Academy</code>:</p>
        <pre style="background:var(--color-surface-alt);padding:12px;border-radius:8px;margin:10px 0;overflow-x:auto;">python -m http.server 8000</pre>
        <p>Lalu buka <strong>http://localhost:8000</strong> di browser Anda.</p>
      </div>
    `;
    return;
  }

  let evaluatingAch = false;
  evaluateAchievements(APP_DATA.achievements);
  store.subscribe(() => {
    if (evaluatingAch) return;
    evaluatingAch = true;
    try {
      evaluateAchievements(APP_DATA.achievements);
    } finally {
      evaluatingAch = false;
    }
  });

  const routes = {
    dashboard: { title: 'Dashboard', render: c => renderOverviewDashboard(c) },
    curriculum: { title: 'Kurikulum & Materi', render: c => renderCurriculumView(c, APP_DATA) },
    placement: { title: 'Placement Test', render: c => renderPlacementView(c, APP_DATA) },
    vocabulary: { title: 'Vocabulary Builder', render: c => renderVocabularyView(c, APP_DATA) },
    grammar: { title: 'Grammar Lab', render: c => renderGrammarView(c, APP_DATA) },
    listening: { title: 'Listening Lab', render: c => renderListeningView(c, APP_DATA) },
    reading: { title: 'Reading Lab', render: c => renderReadingView(c, APP_DATA) },
    writing: { title: 'Writing Studio', render: c => renderWritingView(c, APP_DATA) },
    speaking: { title: 'Speaking Studio', render: c => renderSpeakingView(c, APP_DATA) },
    'mock-test': { title: 'Mock Test Center', render: c => renderMockTestView(c, APP_DATA) },
    achievements: { title: 'Achievements & XP', render: c => renderAchievementsView(c, APP_DATA) }
  };

  aiAssistant.init();

  activeRouter = new Router(routes, (route, def) => {
    setActiveNav(route, def.title);
    aiAssistant.setRoute(route);
    def.render(main);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  initNavigation(route => activeRouter.navigate(route));

  if (!store.getState().profile?.onboarded) {
    renderOnboardingModal(() => activeRouter.resolve());
  } else {
    activeRouter.resolve();
  }

  showToast('IELTS Academy siap digunakan!', 'success');
}

bootstrap();
