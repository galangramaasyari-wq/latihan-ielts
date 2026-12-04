import { injectIcons, fetchJSON, closeModal, showToast } from './utils.js';
import { store } from './storage.js';
import { Router } from './router.js';
import { initNavigation, setActiveNav } from './navigation.js';
import { evaluateAchievements, renderAchievementsView } from './achievements.js';
import { renderDashboard } from './dashboard.js';
import { startStudyTimer } from './gamification.js';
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

async function bootstrap() {
  injectIcons();
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('app-modal')?.addEventListener('click', e => { if (e.target.id === 'app-modal') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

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

  // Lencana dievaluasi otomatis setiap state berubah (dijaga dari rekursi di achievements.js).
  store.subscribe(() => evaluateAchievements(APP_DATA.achievements));
  evaluateAchievements(APP_DATA.achievements);
  startStudyTimer();

  const routes = {
    dashboard: { title: 'Dashboard', render: c => renderDashboard(c, APP_DATA, { navigate: r => activeRouter.navigate(r), refresh: () => activeRouter.resolve() }) },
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

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('[SW] gagal didaftarkan:', err));
  }
}

bootstrap();
