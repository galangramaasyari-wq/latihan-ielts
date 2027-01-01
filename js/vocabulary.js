import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { awardXp } from './gamification.js';

const NEW_PER_SESSION = 10;
const QUIZ_SIZE = 5;

function injectFlashcardStyles() {
  if (document.getElementById('fc-styles')) return;
  const style = document.createElement('style');
  style.id = 'fc-styles';
  style.textContent = `
    .fc-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
    .fc-tab { border: 1px solid var(--color-border, #e2e8f0); background: var(--color-surface, #fff); color: var(--color-text, #0f172a); padding: 7px 14px; border-radius: 999px; font-size: 0.86rem; font-weight: 600; cursor: pointer; transition: all 0.15s ease; }
    .fc-tab.is-active { background: var(--color-primary, #2563eb); border-color: var(--color-primary, #2563eb); color: #fff; }
    .fc-progress-wrap { margin-bottom: 14px; }
    .fc-progress-meta { display: flex; justify-content: space-between; font-size: 0.82rem; color: var(--color-text-muted, #64748b); margin-bottom: 5px; }
    .fc-progress-track { height: 7px; border-radius: 999px; background: var(--color-surface-alt, #e2e8f0); overflow: hidden; }
    .fc-progress-fill { height: 100%; border-radius: 999px; background: var(--color-primary, #2563eb); transition: width 0.25s ease; }
    .fc-scene { perspective: 1100px; margin: 14px 0 16px; }
    .fc-card { position: relative; width: 100%; min-height: 250px; transform-style: preserve-3d; transition: transform 0.45s cubic-bezier(.22,.68,0,1.2); cursor: pointer; }
    .fc-card.is-flipped { transform: rotateY(180deg); }
    .fc-face { position: relative; width: 100%; min-height: 250px; padding: 24px 20px; border-radius: 18px; border: 1px solid var(--color-border, #e2e8f0); background: var(--color-surface-alt, #f8fafc); backface-visibility: hidden; -webkit-backface-visibility: hidden; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06); box-sizing: border-box; }
    .fc-face-back { position: absolute; inset: 0; transform: rotateY(180deg); background: var(--color-surface, #fff); overflow-y: auto; }
    .fc-top-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .fc-word-center { text-align: center; padding: 18px 0; }
    .fc-word { font-size: clamp(1.7rem, 5vw, 2.3rem); font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; }
    .fc-ipa { opacity: 0.72; margin-top: 6px; font-size: 1rem; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .fc-hint { text-align: center; font-size: 0.82rem; color: var(--color-text-muted, #64748b); }
    .fc-rate-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 14px; }
    .fc-rate-btn { min-height: 48px; border-radius: 12px; border: 1px solid transparent; font-weight: 700; font-size: 0.92rem; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; transition: transform 0.12s ease; }
    .fc-rate-btn:active { transform: scale(0.97); }
    .fc-rate-btn small { font-weight: 500; font-size: 0.72rem; opacity: 0.85; }
    .fc-rate-again { background: #fee2e2; color: #991b1b; border-color: #fecaca; }
    .fc-rate-hard { background: #fef3c7; color: #92400e; border-color: #fde68a; }
    .fc-rate-good { background: #dcfce7; color: #166534; border-color: #bbf7d0; }
    .fc-list-item { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; padding: 12px; border: 1px solid var(--color-border, #e2e8f0); border-radius: 12px; }
  `;
  document.head.appendChild(style);
}

function reviewSM2(item, quality) {
  let ease = item.ease ?? 2.5;
  let interval = item.interval ?? 0;
  let reps = item.reps ?? 0;

  if (quality < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.round(interval * ease);
    reps += 1;
  }

  ease = Math.max(1.3, ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  return {
    ease,
    interval,
    reps,
    nextReview: Date.now() + interval * 86400000,
    mastered: reps >= 2 && quality >= 3,
    lastReviewed: Date.now()
  };
}

export function countDueVocab(vocabList) {
  const srs = store.getState().progress.vocabSrs || {};
  const now = Date.now();
  return (vocabList || []).filter(w => srs[w.id] && (srs[w.id].nextReview || 0) <= now).length;
}

function speak(text, lang = 'en-GB') {
  if (!('speechSynthesis' in window)) {
    showToast('Browser ini tidak mendukung suara.', 'error');
    return;
  }
  if (!text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.92;
  window.speechSynthesis.speak(u);
}

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getDailyBankWords() {
  const bank = store.getState().dailyStudy?.vocabBank || [];
  return bank.map((item, i) => ({
    id: item.id || `ds-vb-${i}-${(item.word || '').toLowerCase()}`,
    word: item.word || '',
    ipa: item.ipa || '',
    category: 'Belajar Harian',
    meaningId: item.meaning || item.meaningId || '-',
    definitionEn: item.definitionEn || item.note || 'Kosakata yang kamu simpan dari sesi Belajar Harian.',
    example: item.example || ''
  })).filter(w => w.word);
}

export function renderVocabularyView(container, appData) {
  injectFlashcardStyles();

  let activeTab = 'flashcards'; // 'flashcards' | 'quiz' | 'list'
  let deckMode = 'review'; // 'review' | 'unmastered' | 'bookmarked' | 'daily' | 'all'
  let category = 'all';
  let searchQuery = '';

  let queue = [];
  let idx = 0;
  let flipped = false;
  let sessionDone = 0;
  let sessionTotal = 0;
  let keyHandler = null;

  // Quiz state
  let quizItems = [];
  let quizIdx = 0;
  let quizScore = 0;
  let quizPicked = null;

  // Hands-Free Vocab Radio (Audio Komuter) state
  let radioActive = false;
  let radioPaused = false;
  let radioLoop = true;
  let radioRate = 0.95;
  let radioStep = 'idle'; // 'idle' | 'word' | 'meaning' | 'example' | 'pause'
  let radioTimer = null;
  let radioRunId = 0;

  function cancelRadioAudio() {
    if (radioTimer) { clearTimeout(radioTimer); radioTimer = null; }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  }

  function stopRadio(silent = false) {
    radioActive = false;
    radioPaused = false;
    radioStep = 'idle';
    radioRunId += 1;
    cancelRadioAudio();
    if (!silent) showToast('Audio Komuter dihentikan.', 'info');
  }

  function updateRadioStatusLabel(text) {
    const el = document.getElementById('fc-radio-status');
    if (el) el.textContent = text;
  }

  function speakAsync(text, lang, rateVal, runId) {
    return new Promise(resolve => {
      if (!text || !('speechSynthesis' in window) || runId !== radioRunId || !container.isConnected) {
        resolve();
        return;
      }
      try { window.speechSynthesis.cancel(); } catch {}
      const u = new SpeechSynthesisUtterance(String(text));
      u.lang = lang;
      u.rate = rateVal;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      // Pengaman jika browser tidak memicu onend pada beberapa device
      const fallbackMs = Math.max(2500, Math.min(12000, String(text).length * 95));
      const guard = setTimeout(finish, fallbackMs);
      u.onend = () => { clearTimeout(guard); finish(); };
      u.onerror = () => { clearTimeout(guard); finish(); };
      try {
        window.speechSynthesis.speak(u);
      } catch {
        clearTimeout(guard);
        finish();
      }
    });
  }

  function waitRadio(ms, runId) {
    return new Promise(resolve => {
      if (runId !== radioRunId || !container.isConnected) { resolve(); return; }
      radioTimer = setTimeout(() => { radioTimer = null; resolve(); }, ms);
    });
  }

  async function runRadioCard() {
    if (!radioActive || radioPaused || !queue.length || !container.isConnected) return;
    if (!('speechSynthesis' in window)) {
      stopRadio(true);
      showToast('Browser Anda belum mendukung fitur suara (Speech Synthesis).', 'warning');
      render();
      return;
    }

    const myRun = ++radioRunId;
    const word = queue[idx];
    if (!word) return;

    // 1. Kata (sisi depan)
    radioStep = 'word';
    flipped = false;
    document.getElementById('fc-card-el')?.classList.remove('is-flipped');
    updateRadioStatusLabel(`🔊 Kata (${idx + 1}/${queue.length}): ${word.word}`);
    await speakAsync(word.word, 'en-GB', radioRate, myRun);
    if (myRun !== radioRunId || !radioActive || radioPaused || !container.isConnected) return;

    await waitRadio(550, myRun);
    if (myRun !== radioRunId || !radioActive || radioPaused || !container.isConnected) return;

    // 2. Balik kartu & bacakan arti Bahasa Indonesia
    flipped = true;
    document.getElementById('fc-card-el')?.classList.add('is-flipped');
    if (word.meaningId) {
      radioStep = 'meaning';
      updateRadioStatusLabel(`🇮🇩 Arti: ${word.meaningId}`);
      await speakAsync(word.meaningId, 'id-ID', radioRate, myRun);
      if (myRun !== radioRunId || !radioActive || radioPaused || !container.isConnected) return;
      await waitRadio(550, myRun);
      if (myRun !== radioRunId || !radioActive || radioPaused || !container.isConnected) return;
    }

    // 3. Bacakan contoh kalimat
    if (word.example) {
      radioStep = 'example';
      updateRadioStatusLabel('💬 Contoh kalimat...');
      await speakAsync(word.example, 'en-GB', radioRate, myRun);
      if (myRun !== radioRunId || !radioActive || radioPaused || !container.isConnected) return;
    }

    // 4. Jeda serap & lanjut otomatis ke kartu berikutnya
    radioStep = 'pause';
    updateRadioStatusLabel('⏳ Jeda sebentar — lanjut otomatis...');
    await waitRadio(1800, myRun);
    if (myRun !== radioRunId || !radioActive || radioPaused || !container.isConnected) return;

    if (idx + 1 < queue.length) {
      idx += 1;
    } else if (radioLoop) {
      idx = 0;
    } else {
      stopRadio(true);
      showToast('📻 Audio Komuter selesai memutar semua kartu!', 'success');
      render();
      return;
    }
    flipped = false;
    render();
    runRadioCard();
  }

  function getAllWords() {
    const base = appData.vocabulary || [];
    if (deckMode === 'daily') return getDailyBankWords();
    return base;
  }

  function getCategories() {
    return [...new Set((appData.vocabulary || []).map(w => w.category))].sort();
  }

  function getBookmarks() {
    return store.getState().progress?.vocabBookmarks || {};
  }

  function toggleBookmark(wordId) {
    let added = false;
    store.update(s => {
      s.progress.vocabBookmarks = s.progress.vocabBookmarks || {};
      if (s.progress.vocabBookmarks[wordId]) {
        delete s.progress.vocabBookmarks[wordId];
        added = false;
      } else {
        s.progress.vocabBookmarks[wordId] = true;
        added = true;
      }
    });
    showToast(added ? 'Disimpan ke Bookmark ⭐' : 'Dihapus dari Bookmark', 'info');
    render();
  }

  function filteredBase() {
    const words = getAllWords();
    if (deckMode === 'daily') return words;
    return words.filter(w => category === 'all' || w.category === category);
  }

  function buildQueue() {
    const list = filteredBase();
    const srs = store.getState().progress.vocabSrs || {};
    const bm = getBookmarks();
    const now = Date.now();
    if (deckMode === 'all' || deckMode === 'daily') return shuffle(list);
    if (deckMode === 'bookmarked') return list.filter(w => bm[w.id]);
    if (deckMode === 'unmastered') return list.filter(w => !srs[w.id]?.mastered).slice(0, 20);
    // 'review' -> jatuh tempo + maksimal 10 kata baru
    const due = list.filter(w => srs[w.id] && (srs[w.id].nextReview || 0) <= now);
    const fresh = list.filter(w => !srs[w.id]).slice(0, NEW_PER_SESSION);
    return [...due, ...fresh];
  }

  function resetQueue() {
    queue = buildQueue();
    idx = 0;
    flipped = false;
    sessionDone = 0;
    sessionTotal = queue.length;
  }

  function startQuiz() {
    const basePool = filteredBase().length >= 4 ? filteredBase() : (appData.vocabulary || []);
    const allPool = appData.vocabulary || [];
    const chosen = shuffle(basePool).slice(0, Math.min(QUIZ_SIZE, basePool.length));
    quizItems = chosen.map(target => {
      const distractors = shuffle(allPool.filter(w => w.id !== target.id)).slice(0, 3);
      const options = shuffle([target, ...distractors]).map(o => ({ id: o.id, text: o.meaningId }));
      return { word: target, options };
    });
    quizIdx = 0;
    quizScore = 0;
    quizPicked = null;
  }

  function cleanup() {
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }

  function statsHtml() {
    const srs = store.getState().progress.vocabSrs || {};
    const bm = getBookmarks();
    const list = filteredBase();
    const now = Date.now();
    const learned = list.filter(w => srs[w.id]).length;
    const mastered = list.filter(w => srs[w.id]?.mastered).length;
    const due = list.filter(w => srs[w.id] && (srs[w.id].nextReview || 0) <= now).length;
    const saved = list.filter(w => bm[w.id]).length;
    return `
      <div class="srs-stats" style="margin-bottom:12px;">
        <span class="pill-badge">📚 Total: ${list.length}</span>
        <span class="pill-badge">🌱 Baru: ${Math.max(0, list.length - learned)}</span>
        <span class="pill-badge">⏰ Jatuh tempo: ${due}</span>
        <span class="pill-badge">🏅 Dikuasai: ${mastered}</span>
        <span class="pill-badge">⭐ Bookmark: ${saved}</span>
      </div>`;
  }

  function headerTabsHtml() {
    return `
      <div class="fc-tabs" role="tablist" aria-label="Tab Flashcards Kosakata">
        <button type="button" class="fc-tab ${activeTab === 'flashcards' ? 'is-active' : ''}" data-fc-tab="flashcards">🃏 Flashcards</button>
        <button type="button" class="fc-tab ${activeTab === 'quiz' ? 'is-active' : ''}" data-fc-tab="quiz">⚡ Kuis Cepat</button>
        <button type="button" class="fc-tab ${activeTab === 'list' ? 'is-active' : ''}" data-fc-tab="list">📋 Daftar Kata</button>
      </div>`;
  }

  function toolbarHtml() {
    const dailyCount = getDailyBankWords().length;
    return `
      <div class="vocab-toolbar">
        <select id="vocab-mode" aria-label="Pilih dek kartu">
          <option value="review" ${deckMode === 'review' ? 'selected' : ''}>Jatuh Tempo & Baru (10 kartu)</option>
          <option value="unmastered" ${deckMode === 'unmastered' ? 'selected' : ''}>Belum Dikuasai</option>
          <option value="bookmarked" ${deckMode === 'bookmarked' ? 'selected' : ''}>Tersimpan (Bookmark)</option>
          <option value="all" ${deckMode === 'all' ? 'selected' : ''}>Semua Kartu (Acak)</option>
          ${dailyCount > 0 ? `<option value="daily" ${deckMode === 'daily' ? 'selected' : ''}>Bank Belajar Harian (${dailyCount})</option>` : ''}
        </select>
        ${deckMode !== 'daily' ? `
          <select id="vocab-category" aria-label="Filter kategori">
            <option value="all">Semua kategori</option>
            ${getCategories().map(c => `<option value="${escapeHtml(c)}" ${c === category ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select>` : ''}
      </div>`;
  }

  function bindCommon() {
    container.querySelectorAll('[data-fc-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-fc-tab');
        if (nextTab !== 'flashcards' && radioActive) stopRadio(true);
        activeTab = nextTab;
        if (activeTab === 'quiz' && !quizItems.length) startQuiz();
        render();
      });
    });
    document.getElementById('vocab-mode')?.addEventListener('change', e => {
      if (radioActive) stopRadio(true);
      deckMode = e.target.value;
      resetQueue();
      if (activeTab === 'quiz') startQuiz();
      render();
    });
    document.getElementById('vocab-category')?.addEventListener('change', e => {
      if (radioActive) stopRadio(true);
      category = e.target.value;
      resetQueue();
      if (activeTab === 'quiz') startQuiz();
      render();
    });
  }

  function rate(word, q) {
    const prev = store.getState().progress.vocabSrs?.[word.id] || {};
    const wasDueOrNew = !prev.nextReview || prev.nextReview <= Date.now();
    const updated = reviewSM2(prev, q);
    store.update(s => {
      s.progress.vocabSrs = s.progress.vocabSrs || {};
      s.progress.vocabSrs[word.id] = updated;
    });
    const gained = wasDueOrNew && q >= 3 ? awardXp(5) : 0;
    const msg = q < 3
      ? 'Akan diulang di akhir sesi ini'
      : `Review berikutnya ${updated.interval} hari lagi${gained ? ` (+${gained} XP)` : ''}`;
    showToast(msg, 'info');

    sessionDone += 1;
    flipped = false;

    if (deckMode === 'review' || deckMode === 'unmastered') {
      const [done] = queue.splice(idx, 1);
      if (q < 3) queue.push(done);
      if (idx >= queue.length) idx = 0;
    } else {
      idx = (idx + 1) % queue.length;
    }
    render();
  }

  function renderFlashcardsTab() {
    if (!queue.length) {
      return `
        ${statsHtml()}
        ${toolbarHtml()}
        <div style="padding:26px 18px;border-radius:16px;background:var(--color-surface-alt);text-align:center;">
          <div style="font-size:2.2rem;">🎉</div>
          <h3 style="margin:8px 0;">${sessionDone ? `Sesi selesai! ${sessionDone} kartu sudah direview.` : 'Tidak ada kartu pada filter ini.'}</h3>
          <p style="color:var(--color-text-muted);font-size:0.9rem;margin-bottom:14px;">
            ${deckMode === 'bookmarked' ? 'Ketuk ikon ⭐ pada kartu untuk menyimpannya di sini.' : 'Lanjutkan ke Kuis Cepat untuk menguji hafalan atau acak semua kartu.'}
          </p>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
            <button id="fc-go-quiz" class="btn btn-primary" type="button">⚡ Kuis Cepat 5 Soal</button>
            <button id="fc-browse-all" class="btn btn-secondary" type="button">Acak Semua Kartu</button>
          </div>
        </div>`;
    }

    const word = queue[idx];
    const cardState = store.getState().progress.vocabSrs?.[word.id] || {};
    const isBm = Boolean(getBookmarks()[word.id]);
    const progressPct = sessionTotal ? Math.min(100, Math.round((sessionDone / Math.max(1, sessionTotal)) * 100)) : 0;

    return `
      ${statsHtml()}
      ${toolbarHtml()}
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 12px;margin-bottom:12px;border-radius:12px;background:${radioActive ? 'rgba(13,148,136,0.12)' : 'var(--color-surface-alt, #f8fafc)'};border:1px solid ${radioActive ? 'rgba(13,148,136,0.45)' : 'var(--color-border, #e2e8f0)'};">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button id="fc-radio-toggle" class="btn ${radioActive ? 'btn-primary' : 'btn-secondary'}" type="button" style="min-height:34px;padding:4px 12px;font-size:0.84rem;font-weight:700;">
            ${radioActive ? '⏹ Stop Radio' : '📻 Audio Komuter'}
          </button>
          ${radioActive ? `
            <button id="fc-radio-pause" class="btn btn-secondary" type="button" style="min-height:34px;padding:4px 10px;font-size:0.82rem;">${radioPaused ? '▶ Lanjut' : '⏸ Jeda'}</button>
            <button id="fc-radio-next" class="btn btn-secondary" type="button" style="min-height:34px;padding:4px 10px;font-size:0.82rem;">⏭ Lewati</button>
            <button id="fc-radio-loop" class="btn btn-secondary" type="button" style="min-height:34px;padding:4px 10px;font-size:0.82rem;opacity:${radioLoop ? '1' : '0.6'};" title="Ulang dari awal setelah kartu terakhir">${radioLoop ? '🔁 Loop ON' : '🔁 Loop OFF'}</button>
          ` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.8rem;color:var(--color-text-muted);">
          <span id="fc-radio-status">${radioActive ? (radioPaused ? '⏸ Dijeda' : '📻 Memutar...') : 'Hands-free: Kata → Arti → Contoh otomatis'}</span>
          <select id="fc-radio-rate" aria-label="Kecepatan Audio Komuter" style="min-height:28px;padding:2px 6px;font-size:0.78rem;">
            <option value="0.8" ${radioRate === 0.8 ? 'selected' : ''}>0.8x</option>
            <option value="0.95" ${radioRate === 0.95 ? 'selected' : ''}>0.95x</option>
            <option value="1.1" ${radioRate === 1.1 ? 'selected' : ''}>1.1x</option>
          </select>
        </div>
      </div>
      <div class="fc-progress-wrap">
        <div class="fc-progress-meta">
          <span>Kartu <strong>${idx + 1}</strong> dari <strong>${queue.length}</strong></span>
          <span>Selesai sesi ini: <strong>${sessionDone}</strong></span>
        </div>
        <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${progressPct}%"></div></div>
      </div>

      <div class="fc-scene">
        <div id="fc-card-el" class="fc-card ${flipped ? 'is-flipped' : ''}" role="button" tabindex="0" aria-label="Ketuk untuk membalik kartu">
          <div class="fc-face fc-face-front">
            <div class="fc-top-row">
              <span class="badge-tag">${escapeHtml(word.category)}</span>
              <div style="display:flex;gap:6px;">
                <button id="fc-bm-btn" class="icon-btn" type="button" title="Simpan Bookmark (B)" aria-label="Bookmark">${isBm ? '⭐' : '☆'}</button>
                <button id="fc-speak-btn" class="icon-btn" type="button" title="Dengar kata (P)" aria-label="Dengarkan kata">🔊</button>
              </div>
            </div>
            <div class="fc-word-center">
              <div class="fc-word">${escapeHtml(word.word)}</div>
              ${word.ipa ? `<div class="fc-ipa">${escapeHtml(word.ipa)}</div>` : ''}
            </div>
            <div class="fc-hint">Ketuk kartu atau tekan <kbd>Spasi</kbd> untuk melihat arti</div>
          </div>

          <div class="fc-face fc-face-back">
            <div class="fc-top-row" style="margin-bottom:8px;">
              <strong style="font-size:1.05rem;">${escapeHtml(word.word)}</strong>
              <div style="display:flex;gap:6px;">
                ${word.example ? `<button id="fc-speak-ex-btn" class="icon-btn" type="button" title="Dengar contoh kalimat (S)" aria-label="Dengarkan contoh">🔊</button>` : ''}
                <button id="fc-bm-back-btn" class="icon-btn" type="button" title="Bookmark">${isBm ? '⭐' : '☆'}</button>
              </div>
            </div>
            <div style="display:grid;gap:8px;font-size:0.94rem;">
              <p style="margin:0;"><strong>Arti (ID):</strong> <span style="font-size:1.08rem;font-weight:700;color:var(--color-primary, #2563eb);">${escapeHtml(word.meaningId)}</span></p>
              <p style="margin:0;"><strong>Definisi:</strong> ${escapeHtml(word.definitionEn)}</p>
              ${word.example ? `<p style="margin:0;padding:10px;border-radius:10px;background:var(--color-surface-alt, #f1f5f9);font-style:italic;">"${escapeHtml(word.example)}"</p>` : ''}
            </div>
            <div class="fc-hint" style="margin-top:8px;">
              ${cardState.interval ? `Interval terakhir: ${cardState.interval} hari • ` : ''}Ketuk kartu untuk kembali ke depan
            </div>
          </div>
        </div>
      </div>

      ${flipped ? `
        <div class="fc-rate-grid">
          <button class="fc-rate-btn fc-rate-again" type="button" data-q="1">Ulang <small>(1) • akhir sesi</small></button>
          <button class="fc-rate-btn fc-rate-hard" type="button" data-q="3">Ragu <small>(2) • ingat tipis</small></button>
          <button class="fc-rate-btn fc-rate-good" type="button" data-q="5">Paham <small>(3) • mantap</small></button>
        </div>
      ` : `
        <button id="fc-flip-btn" class="btn btn-primary" type="button" style="width:100%;min-height:46px;margin-bottom:14px;">Balik Kartu & Cek Arti (Spasi)</button>
      `}

      <div style="display:flex;justify-content:space-between;gap:8px;">
        <button id="prev-vocab" class="btn btn-secondary" type="button">← Sebelumnya</button>
        <button id="next-vocab" class="btn btn-secondary" type="button">Lewati →</button>
      </div>
      <p class="kbd-hint" style="margin-top:10px;">Pintasan: <kbd>Spasi</kbd> balik • <kbd>1</kbd> Ulang • <kbd>2</kbd> Ragu • <kbd>3</kbd> Paham • <kbd>P</kbd> audio • <kbd>B</kbd> bookmark</p>`;
  }

  function renderQuizTab() {
    if (!quizItems.length) startQuiz();
    if (!quizItems.length) return `<p style="color:var(--color-text-muted);">Belum cukup kosakata untuk membuat kuis.</p>`;

    if (quizIdx >= quizItems.length) {
      const pct = Math.round((quizScore / quizItems.length) * 100);
      return `
        <div style="padding:24px;border-radius:16px;background:var(--color-surface-alt);text-align:center;">
          <div style="font-size:2.2rem;">${pct >= 80 ? '🏆' : '💪'}</div>
          <h3 style="margin:8px 0;">Skor Kuis Cepat: ${quizScore}/${quizItems.length} (${pct}%)</h3>
          <p style="color:var(--color-text-muted);margin-bottom:14px;">Ulangi kuis dengan kata acak lain untuk memperkuat ingatan.</p>
          <button id="fc-quiz-restart" class="btn btn-primary" type="button">Ulangi Kuis Baru</button>
        </div>`;
    }

    const item = quizItems[quizIdx];
    return `
      ${toolbarHtml()}
      <div class="fc-progress-wrap">
        <div class="fc-progress-meta">
          <span>Soal <strong>${quizIdx + 1}/${quizItems.length}</strong></span>
          <span>Benar: <strong>${quizScore}</strong></span>
        </div>
        <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${Math.round((quizIdx / quizItems.length) * 100)}%"></div></div>
      </div>
      <div style="padding:18px;border-radius:16px;background:var(--color-surface-alt);margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span class="badge-tag">${escapeHtml(item.word.category)}</span>
          <button id="fc-quiz-speak" class="icon-btn" type="button" title="Dengar kata">🔊</button>
        </div>
        <div style="font-size:1.7rem;font-weight:800;margin:12px 0 4px;">${escapeHtml(item.word.word)}</div>
        ${item.word.ipa ? `<div style="opacity:0.7;font-size:0.9rem;">${escapeHtml(item.word.ipa)}</div>` : ''}
        <p style="margin:12px 0 0;font-size:0.9rem;color:var(--color-text-muted);">Pilih arti bahasa Indonesia yang paling tepat:</p>
      </div>
      <div style="display:grid;gap:8px;margin-bottom:14px;">
        ${item.options.map(opt => {
          let style = '';
          if (quizPicked !== null) {
            if (opt.id === item.word.id) style = 'background:#dcfce7;border-color:#16a34a;color:#166534;';
            else if (opt.id === quizPicked) style = 'background:#fee2e2;border-color:#dc2626;color:#991b1b;';
          }
          return `<button type="button" class="btn btn-secondary" data-quiz-opt="${escapeHtml(opt.id)}" ${quizPicked !== null ? 'disabled' : ''} style="justify-content:flex-start;text-align:left;min-height:46px;${style}">${escapeHtml(opt.text)}</button>`;
        }).join('')}
      </div>
      ${quizPicked !== null ? `
        <div style="padding:10px 12px;border-radius:10px;background:var(--color-surface-alt);font-size:0.86rem;margin-bottom:12px;">
          <strong>${quizPicked === item.word.id ? '✓ Tepat!' : `✕ Kurang tepat.`}</strong> ${escapeHtml(item.word.definitionEn)}
          ${item.word.example ? `<br/><em>"${escapeHtml(item.word.example)}"</em>` : ''}
        </div>
        <button id="fc-quiz-next" class="btn btn-primary" type="button" style="width:100%;min-height:44px;">${quizIdx + 1 < quizItems.length ? 'Soal Berikutnya →' : 'Lihat Hasil Kuis'}</button>
      ` : ''}`;
  }

  function renderListTab() {
    const q = searchQuery.trim().toLowerCase();
    const bm = getBookmarks();
    const srs = store.getState().progress.vocabSrs || {};
    const rows = filteredBase().filter(w =>
      !q ||
      w.word.toLowerCase().includes(q) ||
      (w.meaningId || '').toLowerCase().includes(q) ||
      (w.definitionEn || '').toLowerCase().includes(q)
    );
    return `
      ${toolbarHtml()}
      <div style="margin-bottom:12px;">
        <input id="fc-search-input" type="search" value="${escapeHtml(searchQuery)}" placeholder="Cari kata, arti Indonesia, atau definisi..." style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--color-border);background:var(--color-surface);color:var(--color-text);" />
      </div>
      <div style="font-size:0.82rem;color:var(--color-text-muted);margin-bottom:10px;">Menampilkan ${rows.length} kata</div>
      <div style="display:grid;gap:8px;max-height:520px;overflow-y:auto;">
        ${rows.map(w => `
          <div class="fc-list-item">
            <div style="min-width:0;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <strong style="font-size:1rem;">${escapeHtml(w.word)}</strong>
                ${w.ipa ? `<small style="opacity:0.65;">${escapeHtml(w.ipa)}</small>` : ''}
                ${srs[w.id]?.mastered ? `<span class="badge-tag" style="background:#dcfce7;color:#166534;">Dikuasai</span>` : ''}
              </div>
              <div style="font-size:0.9rem;color:var(--color-primary, #2563eb);margin-top:2px;">${escapeHtml(w.meaningId)}</div>
              <div style="font-size:0.82rem;color:var(--color-text-muted);margin-top:2px;">${escapeHtml(w.definitionEn)}</div>
            </div>
            <div style="display:flex;gap:4px;flex-shrink:0;">
              <button type="button" class="icon-btn" data-list-speak="${escapeHtml(w.word)}" title="Dengar">🔊</button>
              <button type="button" class="icon-btn" data-list-bm="${escapeHtml(w.id)}" title="Bookmark">${bm[w.id] ? '⭐' : '☆'}</button>
            </div>
          </div>
        `).join('') || `<p style="color:var(--color-text-muted);">Tidak ada kata yang cocok.</p>`}
      </div>`;
  }

  function render() {
    cleanup();
    if (!(appData.vocabulary || []).length && deckMode !== 'daily') {
      container.innerHTML = `<div class="card"><p>Data kosakata kosong.</p></div>`;
      return;
    }

    const bodyHtml = activeTab === 'flashcards'
      ? renderFlashcardsTab()
      : activeTab === 'quiz'
        ? renderQuizTab()
        : renderListTab();

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🃏 Flashcards Kosakata</h2>
          <span class="badge-tag">Spaced Repetition (SRS)</span>
        </div>
        ${headerTabsHtml()}
        ${bodyHtml}
      </div>`;

    bindCommon();

    if (activeTab === 'flashcards') {
      document.getElementById('fc-go-quiz')?.addEventListener('click', () => { activeTab = 'quiz'; startQuiz(); render(); });
      document.getElementById('fc-browse-all')?.addEventListener('click', () => { deckMode = 'all'; resetQueue(); render(); });

      if (queue.length) {
        const word = queue[idx];
        document.getElementById('fc-radio-toggle')?.addEventListener('click', () => {
          if (radioActive) {
            stopRadio(false);
            render();
          } else {
            radioActive = true;
            radioPaused = false;
            try { window.dispatchEvent(new CustomEvent('ielts:vocab-radio-start')); } catch {}
            showToast('📻 Audio Komuter aktif — dengarkan hands-free!', 'success');
            render();
            runRadioCard();
          }
        });
        document.getElementById('fc-radio-pause')?.addEventListener('click', () => {
          if (!radioActive) return;
          if (radioPaused) {
            radioPaused = false;
            render();
            runRadioCard();
          } else {
            radioPaused = true;
            radioRunId += 1;
            cancelRadioAudio();
            render();
          }
        });
        document.getElementById('fc-radio-next')?.addEventListener('click', () => {
          if (!radioActive) return;
          radioRunId += 1;
          cancelRadioAudio();
          flipped = false;
          idx = (idx + 1) % queue.length;
          radioPaused = false;
          render();
          runRadioCard();
        });
        document.getElementById('fc-radio-loop')?.addEventListener('click', () => {
          radioLoop = !radioLoop;
          render();
        });
        document.getElementById('fc-radio-rate')?.addEventListener('change', e => {
          radioRate = Number(e.target.value) || 0.95;
          showToast(`Kecepatan Audio Komuter: ${radioRate}x`, 'info');
        });
        const toggleFlip = () => { flipped = !flipped; render(); };
        document.getElementById('fc-card-el')?.addEventListener('click', e => {
          if (e.target.closest('button')) return;
          toggleFlip();
        });
        document.getElementById('fc-flip-btn')?.addEventListener('click', toggleFlip);
        document.getElementById('fc-speak-btn')?.addEventListener('click', e => { e.stopPropagation(); speak(word.word); });
        document.getElementById('fc-speak-ex-btn')?.addEventListener('click', e => { e.stopPropagation(); speak(word.example); });
        document.getElementById('fc-bm-btn')?.addEventListener('click', e => { e.stopPropagation(); toggleBookmark(word.id); });
        document.getElementById('fc-bm-back-btn')?.addEventListener('click', e => { e.stopPropagation(); toggleBookmark(word.id); });
        container.querySelectorAll('[data-q]').forEach(btn => {
          btn.addEventListener('click', () => rate(word, Number(btn.getAttribute('data-q'))));
        });
        document.getElementById('prev-vocab')?.addEventListener('click', () => {
          flipped = false;
          idx = (idx - 1 + queue.length) % queue.length;
          if (radioActive) { radioRunId += 1; cancelRadioAudio(); render(); if (!radioPaused) runRadioCard(); }
          else render();
        });
        document.getElementById('next-vocab')?.addEventListener('click', () => {
          flipped = false;
          idx = (idx + 1) % queue.length;
          if (radioActive) { radioRunId += 1; cancelRadioAudio(); render(); if (!radioPaused) runRadioCard(); }
          else render();
        });

        const ratingMap = { 1: 1, 2: 3, 3: 5 };
        keyHandler = e => {
          if (!container.isConnected || !document.getElementById('fc-card-el')) { cleanup(); return; }
          if (e.target.closest?.('input, textarea, select')) return;
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === ' ') { e.preventDefault(); toggleFlip(); }
          else if (flipped && ratingMap[e.key]) rate(word, ratingMap[e.key]);
          else if (e.key.toLowerCase() === 'p') speak(word.word);
          else if (e.key.toLowerCase() === 's' && word.example) speak(word.example);
          else if (e.key.toLowerCase() === 'b') toggleBookmark(word.id);
        };
        document.addEventListener('keydown', keyHandler);
      }
    } else if (activeTab === 'quiz') {
      document.getElementById('fc-quiz-speak')?.addEventListener('click', () => {
        const cur = quizItems[quizIdx];
        if (cur) speak(cur.word.word);
      });
      container.querySelectorAll('[data-quiz-opt]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (quizPicked !== null) return;
          const picked = btn.getAttribute('data-quiz-opt');
          quizPicked = picked;
          if (picked === quizItems[quizIdx].word.id) {
            quizScore += 1;
            awardXp(3);
          }
          render();
        });
      });
      document.getElementById('fc-quiz-next')?.addEventListener('click', () => {
        quizIdx += 1;
        quizPicked = null;
        render();
      });
      document.getElementById('fc-quiz-restart')?.addEventListener('click', () => {
        startQuiz();
        render();
      });
    } else if (activeTab === 'list') {
      const inp = document.getElementById('fc-search-input');
      inp?.addEventListener('input', e => {
        searchQuery = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const ni = document.getElementById('fc-search-input');
        if (ni) { ni.focus(); ni.setSelectionRange(pos, pos); }
      });
      container.querySelectorAll('[data-list-speak]').forEach(btn => {
        btn.addEventListener('click', () => speak(btn.getAttribute('data-list-speak')));
      });
      container.querySelectorAll('[data-list-bm]').forEach(btn => {
        btn.addEventListener('click', () => toggleBookmark(btn.getAttribute('data-list-bm')));
      });
    }
  }

  // Hindari tabrakan suara jika AI mulai berbicara saat Audio Komuter berjalan
  const onAiSpeak = () => {
    if (!container.isConnected) {
      window.removeEventListener('ielts:ai-speaking-start', onAiSpeak);
      return;
    }
    if (radioActive && !radioPaused) {
      radioPaused = true;
      radioRunId += 1;
      cancelRadioAudio();
      showToast('⏸ Audio Komuter dijeda sementara karena AI sedang berbicara.', 'info');
      render();
    }
  };
  window.addEventListener('ielts:ai-speaking-start', onAiSpeak);

  resetQueue();
  render();
}
