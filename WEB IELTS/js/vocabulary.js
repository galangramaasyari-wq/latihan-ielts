import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { awardXp } from './gamification.js';

const NEW_PER_SESSION = 10;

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
  return { ease, interval, reps, nextReview: Date.now() + interval * 86400000, mastered: reps >= 2 && quality >= 3 };
}

export function countDueVocab(vocabList) {
  const srs = store.getState().progress.vocabSrs || {};
  const now = Date.now();
  return vocabList.filter(w => srs[w.id] && (srs[w.id].nextReview || 0) <= now).length;
}

function speak(text) {
  if (!('speechSynthesis' in window)) {
    showToast('Browser ini tidak mendukung suara.', 'error');
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB';
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

export function renderVocabularyView(container, appData) {
  const allWords = appData.vocabulary || [];
  const categories = [...new Set(allWords.map(w => w.category))].sort();
  let mode = 'review'; // 'review' (due + baru) | 'browse' (semua kartu)
  let category = 'all';
  let queue = [];
  let idx = 0;
  let revealed = false;
  let sessionDone = 0;
  let keyHandler = null;

  function inCategory() {
    return allWords.filter(w => category === 'all' || w.category === category);
  }

  function buildQueue() {
    const list = inCategory();
    if (mode === 'browse') return list.slice();
    const srs = store.getState().progress.vocabSrs || {};
    const now = Date.now();
    const due = list.filter(w => srs[w.id] && (srs[w.id].nextReview || 0) <= now);
    const fresh = list.filter(w => !srs[w.id]).slice(0, NEW_PER_SESSION);
    return [...due, ...fresh];
  }

  function resetQueue() {
    queue = buildQueue();
    idx = 0;
    revealed = false;
    sessionDone = 0;
  }

  function statsHtml() {
    const srs = store.getState().progress.vocabSrs || {};
    const list = inCategory();
    const now = Date.now();
    const learned = list.filter(w => srs[w.id]).length;
    const mastered = list.filter(w => srs[w.id]?.mastered).length;
    const due = list.filter(w => srs[w.id] && (srs[w.id].nextReview || 0) <= now).length;
    return `
      <div class="srs-stats">
        <span class="pill-badge">📚 Total: ${list.length}</span>
        <span class="pill-badge">🌱 Baru: ${list.length - learned}</span>
        <span class="pill-badge">⏰ Jatuh tempo: ${due}</span>
        <span class="pill-badge">🏅 Dikuasai: ${mastered}</span>
      </div>`;
  }

  function toolbarHtml() {
    return `
      <div class="vocab-toolbar">
        <select id="vocab-mode" aria-label="Mode belajar">
          <option value="review" ${mode === 'review' ? 'selected' : ''}>Mode Review SRS (jatuh tempo + kata baru)</option>
          <option value="browse" ${mode === 'browse' ? 'selected' : ''}>Mode Jelajah (semua kartu)</option>
        </select>
        <select id="vocab-category" aria-label="Filter kategori">
          <option value="all">Semua kategori</option>
          ${categories.map(c => `<option value="${escapeHtml(c)}" ${c === category ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
        </select>
      </div>`;
  }

  function cleanup() {
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }

  function bindToolbar() {
    document.getElementById('vocab-mode')?.addEventListener('change', e => { mode = e.target.value; resetQueue(); render(); });
    document.getElementById('vocab-category')?.addEventListener('change', e => { category = e.target.value; resetQueue(); render(); });
  }

  function rate(word, q) {
    const prev = store.getState().progress.vocabSrs?.[word.id] || {};
    const wasDueOrNew = !prev.nextReview || prev.nextReview <= Date.now();
    const updated = reviewSM2(prev, q);
    store.update(s => {
      s.progress.vocabSrs = s.progress.vocabSrs || {};
      s.progress.vocabSrs[word.id] = updated;
    });
    // XP hanya untuk kartu baru / jatuh tempo agar tidak bisa di-farming.
    const gained = wasDueOrNew && q >= 3 ? awardXp(5) : 0;
    showToast(`Review berikutnya ${updated.interval} hari lagi${gained ? ` (+${gained} XP)` : ''}`, 'info');
    sessionDone += 1;
    revealed = false;

    if (mode === 'review') {
      const [done] = queue.splice(idx, 1);
      if (q < 3) queue.push(done); // "Lupa" diulang di akhir sesi
      if (idx >= queue.length) idx = 0;
    } else {
      idx = (idx + 1) % queue.length;
    }
    render();
  }

  function render() {
    cleanup();
    if (!allWords.length) {
      container.innerHTML = `<div class="card"><p>Data kosakata kosong.</p></div>`;
      return;
    }

    if (!queue.length) {
      container.innerHTML = `
        <div class="card">
          <div class="card-header"><h2 class="card-title">Vocabulary Builder</h2></div>
          ${statsHtml()}
          ${toolbarHtml()}
          <div style="padding:22px;border-radius:12px;background:var(--color-surface-alt);text-align:center;">
            <div style="font-size:2rem;">🎉</div>
            <h3 style="margin:6px 0;">${sessionDone ? `Sesi selesai! ${sessionDone} review tercatat.` : 'Tidak ada kartu yang perlu direview sekarang.'}</h3>
            <p style="color:var(--color-text-muted);">Kembali lagi nanti saat kartu jatuh tempo, atau jelajahi seluruh kartu.</p>
            <button id="vocab-browse-all" class="btn btn-primary" type="button" style="margin-top:12px;">Jelajahi Semua Kartu</button>
          </div>
        </div>`;
      bindToolbar();
      document.getElementById('vocab-browse-all')?.addEventListener('click', () => { mode = 'browse'; resetQueue(); render(); });
      return;
    }

    const word = queue[idx];
    const cardState = store.getState().progress.vocabSrs?.[word.id] || {};

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Vocabulary Builder (${idx + 1}/${queue.length})</h2>
          <span class="badge-tag">${escapeHtml(word.category)}</span>
        </div>
        ${statsHtml()}
        ${toolbarHtml()}
        <div style="padding:20px;border-radius:12px;background:var(--color-surface-alt);margin-bottom:16px;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <div style="font-size:1.6rem;font-weight:700;">${escapeHtml(word.word)}</div>
            <button id="vocab-speak" class="icon-btn" type="button" aria-label="Dengarkan pelafalan" title="Dengarkan pelafalan (P)">🔊</button>
          </div>
          ${word.ipa ? `<div style="opacity:0.75;margin-top:4px;">${escapeHtml(word.ipa)}</div>` : ''}
          ${revealed ? `
            <hr style="margin:14px 0;opacity:0.2;" />
            <p><strong>Arti (ID):</strong> ${escapeHtml(word.meaningId)}</p>
            <p><strong>Definisi (EN):</strong> ${escapeHtml(word.definitionEn)}</p>
            ${word.example ? `<p><strong>Contoh:</strong> <em>"${escapeHtml(word.example)}"</em></p>` : ''}
            ${cardState.interval ? `<p style="font-size:0.85rem;opacity:0.75;">Interval terakhir: ${cardState.interval} hari</p>` : ''}
          ` : `
            <button id="reveal-btn" class="btn btn-primary" type="button" style="margin-top:14px;">Tampilkan Arti & Contoh (Spasi)</button>
          `}
        </div>

        ${revealed ? `
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
            <button class="btn btn-secondary" type="button" data-q="1">Lupa (1)</button>
            <button class="btn btn-secondary" type="button" data-q="3">Sulit (2)</button>
            <button class="btn btn-primary" type="button" data-q="4">Baik (3)</button>
            <button class="btn btn-primary" type="button" data-q="5">Mudah (4)</button>
          </div>
        ` : ''}

        <div style="display:flex;justify-content:space-between;">
          <button id="prev-vocab" class="btn btn-secondary" type="button">Sebelumnya</button>
          <button id="next-vocab" class="btn btn-secondary" type="button">Berikutnya</button>
        </div>
        <p class="kbd-hint">Pintasan: <kbd>Spasi</kbd> tampilkan arti • <kbd>1</kbd>–<kbd>4</kbd> beri nilai • <kbd>P</kbd> dengarkan</p>
      </div>
    `;

    bindToolbar();
    const reveal = () => { revealed = true; render(); };
    document.getElementById('reveal-btn')?.addEventListener('click', reveal);
    document.getElementById('vocab-speak')?.addEventListener('click', () => speak(word.word));
    container.querySelectorAll('[data-q]').forEach(btn => {
      btn.addEventListener('click', () => rate(word, Number(btn.getAttribute('data-q'))));
    });
    document.getElementById('prev-vocab')?.addEventListener('click', () => { revealed = false; idx = (idx - 1 + queue.length) % queue.length; render(); });
    document.getElementById('next-vocab')?.addEventListener('click', () => { revealed = false; idx = (idx + 1) % queue.length; render(); });

    const ratingMap = { 1: 1, 2: 3, 3: 4, 4: 5 };
    keyHandler = e => {
      if (!container.isConnected || !document.getElementById('vocab-speak')) { cleanup(); return; }
      if (e.target.closest?.('input, textarea, select, button')) { if (e.key !== ' ' || e.target.closest('input, textarea, select')) return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ' && !revealed) { e.preventDefault(); reveal(); }
      else if (revealed && ratingMap[e.key]) rate(word, ratingMap[e.key]);
      else if (e.key.toLowerCase() === 'p') speak(word.word);
    };
    document.addEventListener('keydown', keyHandler);
  }

  resetQueue();
  render();
}
