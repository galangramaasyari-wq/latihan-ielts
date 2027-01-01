// Service worker: membuat IELTS Academy bisa dibuka offline setelah kunjungan pertama.
// Naikkan CACHE_VERSION setiap kali Anda merilis perubahan berkas statis.
const CACHE_VERSION = 'ielts-academy-v46';
const CORE = [
  './', 'index.html', 'manifest.webmanifest',
  'css/style.css', 'css/tokens.css', 'css/base.css', 'css/layout.css', 'css/components.css',
  'assets/icons/logo.svg', 'assets/illustrations/study-hero.svg', 'assets/illustrations/achievement-crest.svg',
  'assets/audio/listening-intro.wav', 'assets/audio/section-chime.wav',
  'js/config.js', 'js/app.js', 'js/router.js', 'js/storage.js', 'js/utils.js', 'js/navigation.js',
  'js/data-adapter.js', 'js/progress.js', 'js/achievements.js', 'js/gamification.js', 'js/quests.js',
  'js/dashboard.js', 'js/daily-study.js', 'js/quiz-ui.js', 'js/scoring.js', 'js/curriculum.js', 'js/onboarding.js',
  'js/placement.js', 'js/vocabulary.js', 'js/grammar.js', 'js/listening.js', 'js/reading.js',
  'js/writing.js', 'js/speaking.js', 'js/mock-test.js', 'js/ai-assistant.js',
  'js/supabase-sync.js', 'js/auth-ui.js',
  'data/curriculum.json', 'data/lessons.json', 'data/vocabulary.json', 'data/grammar.json', 'data/listening.json',
  'data/reading.json', 'data/writing.json', 'data/speaking.json', 'data/quizzes.json', 'data/mock-tests.json',
  'data/achievements.json', 'data/daily-content.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => Promise.all(CORE.map(url => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first untuk berkas aplikasi sendiri (selalu terbaru saat online), fallback ke cache saat offline.
// Permintaan lintas-origin (mis. Supabase, Gemini API) tidak pernah disentuh.
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || caches.match('index.html')))
  );
});
