import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';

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

function speakWord(text) {
  if (!('speechSynthesis' in window)) {
    showToast('Browser tidak mendukung sintesis suara.', 'warning');
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB';
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

export function renderVocabularyView(container, appData) {
  const vocabList = appData.vocabulary || [];
  const categories = ['ALL', ...Array.from(new Set(vocabList.map(v => v.category).filter(Boolean)))];

  let selectedCategory = 'ALL';
  let searchQuery = '';
  let dueOnly = false;
  let idx = 0;
  let revealed = false;

  function getFilteredList() {
    const now = Date.now();
    const srsMap = store.getState().progress.vocabSrs || {};
    const q = searchQuery.trim().toLowerCase();

    return vocabList.filter(w => {
      if (selectedCategory !== 'ALL' && w.category !== selectedCategory) return false;
      if (dueOnly) {
        const entry = srsMap[w.id];
        const isDue = !entry || (entry.nextReview || 0) <= now;
        if (!isDue) return false;
      }
      if (q) {
        const hay = `${w.word} ${w.meaningId} ${w.definitionEn} ${w.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function render() {
    if (!vocabList.length) {
      container.innerHTML = `<div class="card"><p>Data kosakata kosong.</p></div>`;
      return;
    }

    const now = Date.now();
    const srsMap = store.getState().progress.vocabSrs || {};
    const dueTotal = vocabList.filter(w => !srsMap[w.id] || (srsMap[w.id].nextReview || 0) <= now).length;
    const filteredList = getFilteredList();

    if (idx >= filteredList.length) idx = 0;
    const word = filteredList[idx] || null;
    const cardState = word ? (srsMap[word.id] || {}) : {};

    container.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div>
            <h2 class="card-title">Vocabulary Builder (${filteredList.length ? `${idx + 1}/${filteredList.length}` : '0'} Kartu)</h2>
            <p style="font-size:0.86rem;color:var(--color-text-muted);margin-top:2px;">
              Total bank kata: <strong>${vocabList.length}</strong> • Jatuh tempo review hari ini (SM-2): <strong>${dueTotal}</strong>
            </p>
          </div>
          <label style="display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:10px;background:var(--color-surface-alt);border:1px solid var(--color-border);cursor:pointer;font-size:0.88rem;font-weight:600;">
            <input id="vocab-due-only" type="checkbox" ${dueOnly ? 'checked' : ''} style="width:16px;height:16px;" />
            <span>⏰ Jatuh Tempo Hari Ini (${dueTotal})</span>
          </label>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;">
          <div>
            <label for="vocab-category-filter" style="display:block;font-size:0.82rem;font-weight:600;margin-bottom:4px;">Filter Kategori:</label>
            <select id="vocab-category-filter" style="width:100%;">
              ${categories.map(cat => `<option value="${escapeHtml(cat)}" ${selectedCategory === cat ? 'selected' : ''}>${cat === 'ALL' ? `Semua Kategori (${vocabList.length})` : escapeHtml(cat)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="vocab-search-input" style="display:block;font-size:0.82rem;font-weight:600;margin-bottom:4px;">Cari Kata / Kolokasi / Arti:</label>
            <input id="vocab-search-input" type="search" value="${escapeHtml(searchQuery)}" placeholder="Ketik kata Inggris atau arti Indonesia..." style="width:100%;" />
          </div>
        </div>
      </div>

      ${!word ? `
        <div class="card">
          <p style="margin-bottom:10px;">Tidak ada kartu kosakata yang cocok dengan filter saat ini.</p>
          <button id="vocab-reset-filters" class="btn btn-secondary" type="button">Reset Filter</button>
        </div>
      ` : `
        <div class="card">
          <div class="card-header">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="badge-tag">${escapeHtml(word.category)}</span>
              ${(!cardState.nextReview || cardState.nextReview <= now)
                ? `<span class="badge-tag" style="color:var(--color-warning);">⏰ Due Today</span>`
                : `<span class="badge-tag" style="color:var(--color-accent);">✓ Terjadwal (${cardState.interval}h)</span>`}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button id="speak-word-btn" class="btn btn-secondary" type="button" style="min-height:38px;padding:6px 12px;font-size:0.86rem;">🔊 Dengarkan Pelafalan (UK)</button>
            </div>
          </div>

          <div style="padding:20px;border-radius:12px;background:var(--color-surface-alt);margin-bottom:16px;">
            <div style="font-size:1.6rem;font-weight:700;">${escapeHtml(word.word)}</div>
            ${word.ipa ? `<div style="opacity:0.75;margin-top:4px;">${escapeHtml(word.ipa)}</div>` : ''}
            ${revealed ? `
              <hr style="margin:14px 0;opacity:0.2;" />
              <p><strong>Arti (ID):</strong> ${escapeHtml(word.meaningId)}</p>
              <p style="margin-top:4px;"><strong>Definisi (EN):</strong> ${escapeHtml(word.definitionEn)}</p>
              ${word.example ? `
                <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <p><strong>Contoh:</strong> <em>"${escapeHtml(word.example)}"</em></p>
                  <button id="speak-example-btn" class="btn btn-secondary" type="button" style="min-height:34px;padding:4px 10px;font-size:0.82rem;">🔊 Contoh Kalimat</button>
                </div>
              ` : ''}
              ${cardState.interval ? `<p style="font-size:0.85rem;opacity:0.75;margin-top:8px;">Jadwal review berikutnya: ${cardState.interval} hari lagi</p>` : ''}
            ` : `
              <button id="reveal-btn" class="btn btn-primary" type="button" style="margin-top:14px;">Tampilkan Arti & Contoh</button>
            `}
          </div>

          ${revealed ? `
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
              <button class="btn btn-secondary" type="button" data-q="1">Lupa (1)</button>
              <button class="btn btn-secondary" type="button" data-q="3">Sulit (3)</button>
              <button class="btn btn-primary" type="button" data-q="4">Baik (4)</button>
              <button class="btn btn-primary" type="button" data-q="5">Mudah (5)</button>
            </div>
          ` : ''}

          <div style="display:flex;justify-content:space-between;gap:10px;">
            <button id="prev-vocab" class="btn btn-secondary" type="button">← Sebelumnya</button>
            <button id="next-vocab" class="btn btn-secondary" type="button">Berikutnya →</button>
          </div>
        </div>
      `}
    `;

    document.getElementById('vocab-category-filter')?.addEventListener('change', e => {
      selectedCategory = e.target.value;
      idx = 0;
      revealed = false;
      render();
    });

    document.getElementById('vocab-due-only')?.addEventListener('change', e => {
      dueOnly = e.target.checked;
      idx = 0;
      revealed = false;
      render();
    });

    document.getElementById('vocab-search-input')?.addEventListener('input', e => {
      searchQuery = e.target.value;
      idx = 0;
      revealed = false;
      render();
      const inp = document.getElementById('vocab-search-input');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });

    document.getElementById('vocab-reset-filters')?.addEventListener('click', () => {
      selectedCategory = 'ALL';
      searchQuery = '';
      dueOnly = false;
      idx = 0;
      revealed = false;
      render();
    });

    document.getElementById('speak-word-btn')?.addEventListener('click', () => {
      if (word) speakWord(word.word);
    });

    document.getElementById('speak-example-btn')?.addEventListener('click', () => {
      if (word?.example) speakWord(word.example);
    });

    document.getElementById('reveal-btn')?.addEventListener('click', () => {
      revealed = true;
      render();
    });

    container.querySelectorAll('[data-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!word) return;
        const q = Number(btn.getAttribute('data-q'));
        const updated = reviewSM2(cardState, q);
        store.update(s => {
          s.progress.vocabSrs = s.progress.vocabSrs || {};
          s.progress.vocabSrs[word.id] = updated;
          if (q >= 3) s.gamification.xp = (s.gamification.xp || 0) + 5;
        });
        showToast(`SRS diperbarui (+${q >= 3 ? 5 : 0} XP)`, 'info');
        revealed = false;
        if (!dueOnly) {
          idx = (idx + 1) % Math.max(1, filteredList.length);
        }
        render();
      });
    });

    document.getElementById('prev-vocab')?.addEventListener('click', () => {
      if (!filteredList.length) return;
      revealed = false;
      idx = (idx - 1 + filteredList.length) % filteredList.length;
      render();
    });

    document.getElementById('next-vocab')?.addEventListener('click', () => {
      if (!filteredList.length) return;
      revealed = false;
      idx = (idx + 1) % filteredList.length;
      render();
    });
  }

  render();
}
