
import { injectIcons, fetchJSON, closeModal, showToast } from './utils.js';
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
      <img src="assets/illustrations/study-hero.svg" alt="IELTS Study Progress" style="width:220px;border-radius:12px;" />
    </div>

    <div class="grid-4" style="margin-bottom:24px;">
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

    <div class="card">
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
  `;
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
        <pre style="background:var(--color-surface-alt);padding:12px;border-radius:8px;margin:10px 0;">python -m http.server 8000</pre>
        <p>Lalu buka <strong>http://localhost:8000</strong> di browser Anda.</p>
      </div>
    `;
    return;
  }

  evaluateAchievements(APP_DATA.achievements);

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

  const router = new Router(routes, (route, def) => {
    setActiveNav(route, def.title);
    aiAssistant.setRoute(route);
    def.render(main);
  });

  initNavigation(route => router.navigate(route));

  if (!store.getState().profile?.onboarded) {
    renderOnboardingModal(() => router.resolve());
  } else {
    router.resolve();
  }

  showToast('IELTS Academy siap digunakan!', 'success');
}

bootstrap();
