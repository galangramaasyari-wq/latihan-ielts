import { store } from './storage.js';
import { evaluateAchievements } from './achievements.js';
import { escapeHtml, showToast } from './utils.js';

const DAY_MS = 86400000;

function getTodayKey(now = Date.now()) {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getYesterdayKey(now = Date.now()) {
  return getTodayKey(now - DAY_MS);
}

export function getVocabEntry(wordId, state = store.getState()) {
  const raw = state.progress.vocabProgress?.[wordId];
  if (!raw) {
    return {
      status: 'new',
      reps: 0,
      intervalDays: 0,
      ease: 2.5,
      lapses: 0,
      dueDate: 0,
      lastReviewed: null
    };
  }
  if (typeof raw === 'string') {
    const legacyMap = {
      learning: { status: 'hard', reps: 1, intervalDays: 1, ease: 2.3, lapses: 0, dueDate: Date.now(), lastReviewed: null },
      review: { status: 'good', reps: 2, intervalDays: 3, ease: 2.5, lapses: 0, dueDate: Date.now(), lastReviewed: null },
      mastered: { status: 'easy', reps: 4, intervalDays: 14, ease: 2.7, lapses: 0, dueDate: Date.now() + 7 * DAY_MS, lastReviewed: null }
    };
    return legacyMap[raw] || { status: 'new', reps: 0, intervalDays: 0, ease: 2.5, lapses: 0, dueDate: 0, lastReviewed: null };
  }
  return {
    status: raw.status || 'new',
    reps: Number(raw.reps) || 0,
    intervalDays: Number(raw.intervalDays) || 0,
    ease: Number(raw.ease) || 2.5,
    lapses: Number(raw.lapses) || 0,
    dueDate: Number(raw.dueDate) || 0,
    lastReviewed: raw.lastReviewed || null
  };
}

export function isVocabDue(wordId, now = Date.now(), state = store.getState()) {
  const entry = getVocabEntry(wordId, state);
  if (entry.status === 'new') return true;
  if (!entry.dueDate) return true;
  return entry.dueDate <= now;
}

export function countDueVocab(vocabList = [], now = Date.now(), state = store.getState()) {
  return vocabList.filter(w => isVocabDue(w.id, now, state)).length;
}

export function computeNextReview(prevEntry, rating, now = Date.now()) {
  let ease = Math.max(1.3, Number(prevEntry.ease) || 2.5);
  let reps = Number(prevEntry.reps) || 0;
  let intervalDays = Number(prevEntry.intervalDays) || 0;
  let lapses = Number(prevEntry.lapses) || 0;
  let status = 'good';
  let xp = 10;

  if (rating === 'again') {
    lapses += 1;
    reps = 0;
    intervalDays = 0;
    ease = Math.max(1.3, +(ease - 0.25).toFixed(2));
    status = 'again';
    xp = 8;
  } else if (rating === 'hard') {
    reps = Math.max(1, reps);
    intervalDays = intervalDays > 0 ? Math.max(1, Math.round(intervalDays * 0.8)) : 1;
    ease = Math.max(1.3, +(ease - 0.15).toFixed(2));
    status = 'hard';
    xp = 10;
  } else if (rating === 'good') {
    reps += 1;
    if (reps === 1) intervalDays = 1;
    else if (reps === 2) intervalDays = 4;
    else intervalDays = Math.max(4, Math.round(intervalDays * ease));
    ease = Math.min(3.0, +(ease + 0.05).toFixed(2));
    status = intervalDays >= 14 ? 'easy' : 'good';
    xp = 15;
  } else if (rating === 'easy') {
    reps += 1;
    if (reps === 1) intervalDays = 4;
    else intervalDays = Math.max(6, Math.round(intervalDays * ease * 1.3));
    ease = Math.min(3.2, +(ease + 0.15).toFixed(2));
    status = 'easy';
    xp = 20;
  }

  const dueDate = rating === 'again'
    ? now + 10 * 60 * 1000
    : now + intervalDays * DAY_MS;

  return {
    entry: {
      status,
      reps,
      intervalDays,
      ease,
      lapses,
      dueDate,
      lastReviewed: new Date(now).toISOString()
    },
    xp
  };
}

function formatIntervalLabel(days, isAgain = false) {
  if (isAgain) return '10 mnt';
  if (!days || days <= 0) return 'Hari ini';
  if (days === 1) return '1 hari';
  if (days < 30) return `${days} hari`;
  const months = Math.round(days / 30);
  return months === 1 ? '1 bln' : `${months} bln`;
}

function getStatusMeta(status) {
  const map = {
    again: { label: 'Lupa', badgeStyle: 'background:var(--color-danger-soft,#fee2e2);color:var(--color-danger,#dc2626);border-color:var(--color-danger,#dc2626);' },
    hard:  { label: 'Sulit', badgeStyle: 'background:var(--color-warning-soft,#fef3c7);color:var(--color-warning,#b45309);border-color:var(--color-warning,#b45309);' },
    good:  { label: 'Baik',  badgeStyle: 'background:var(--color-primary-soft,#dbeafe);color:var(--color-primary,#2563eb);border-color:var(--color-primary,#2563eb);' },
    easy:  { label: 'Mudah', badgeStyle: 'background:var(--color-success-soft,#dcfce7);color:var(--color-success,#15803d);border-color:var(--color-success,#15803d);' },
    new:   { label: 'Baru',  badgeStyle: '' }
  };
  return map[status] || map.new;
}

export function renderVocabulary(container, appData, { refresh }) {
  const state = store.getState();
  const list = appData.vocabulary || [];
  let filter = container.dataset.vocabFilter || 'due';
  let idx = Number(container.dataset.vocabIdx || 0);

  const now = Date.now();
  const dueCount = countDueVocab(list, now, state);
  const againCount = list.filter(w => getVocabEntry(w.id, state).status === 'again').length;
  const hardCount  = list.filter(w => getVocabEntry(w.id, state).status === 'hard').length;
  const goodCount  = list.filter(w => getVocabEntry(w.id, state).status === 'good').length;
  const easyCount  = list.filter(w => getVocabEntry(w.id, state).status === 'easy').length;

  const filtered = list.filter(w => {
    const entry = getVocabEntry(w.id, state);
    if (filter === 'due') return isVocabDue(w.id, now, state);
    if (filter === 'all') return true;
    return entry.status === filter;
  });

  if (idx >= filtered.length) idx = 0;
  container.dataset.vocabFilter = filter;
  container.dataset.vocabIdx = String(idx);

  const current = filtered[idx];
  const curEntry = current ? getVocabEntry(current.id, state) : null;
  const curStatusMeta = curEntry ? getStatusMeta(curEntry.status) : getStatusMeta('new');

  const nextAgain = current ? computeNextReview(curEntry, 'again', now).entry.intervalDays : 0;
  const nextHard  = current ? computeNextReview(curEntry, 'hard', now).entry.intervalDays : 1;
  const nextGood  = current ? computeNextReview(curEntry, 'good', now).entry.intervalDays : 1;
  const nextEasy  = current ? computeNextReview(curEntry, 'easy', now).entry.intervalDays : 4;

  const speakWord = (text) => {
    if (!('speechSynthesis' in window)) {
      showToast('Browser tidak mendukung pelafalan suara.', 'error');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-GB';
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
  };

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Vocabulary Builder (SRS Aktif)</h2>
          <p style="font-size:0.88rem;color:var(--color-text-muted);margin-top:2px;">
            Arti & contoh langsung tampil. Pilih tingkat penguasaan untuk memperbarui progres & jadwal ulasan.
          </p>
        </div>
        <span class="pill-badge">Jatuh tempo: ${dueCount} kartu</span>
      </div>

      <div class="srs-stats">
        <span class="pill-badge" style="${getStatusMeta('again').badgeStyle}">Lupa: ${againCount}</span>
        <span class="pill-badge" style="${getStatusMeta('hard').badgeStyle}">Sulit: ${hardCount}</span>
        <span class="pill-badge" style="${getStatusMeta('good').badgeStyle}">Baik: ${goodCount}</span>
        <span class="pill-badge" style="${getStatusMeta('easy').badgeStyle}">Mudah: ${easyCount}</span>
        <span class="pill-badge">Total: ${list.length} kata</span>
      </div>

      <div class="vocab-toolbar">
        <label for="vocab-filter-select" style="font-size:0.88rem;font-weight:600;">Filter:</label>
        <select id="vocab-filter-select">
          <option value="due" ${filter === 'due' ? 'selected' : ''}>Jatuh Tempo (${dueCount})</option>
          <option value="again" ${filter === 'again' ? 'selected' : ''}>Lupa (${againCount})</option>
          <option value="hard" ${filter === 'hard' ? 'selected' : ''}>Sulit (${hardCount})</option>
          <option value="good" ${filter === 'good' ? 'selected' : ''}>Baik (${goodCount})</option>
          <option value="easy" ${filter === 'easy' ? 'selected' : ''}>Mudah (${easyCount})</option>
          <option value="all" ${filter === 'all' ? 'selected' : ''}>Semua Kata (${list.length})</option>
        </select>
        ${filtered.length > 0 ? `<span style="font-size:0.85rem;color:var(--color-text-muted);margin-left:auto;">Kartu ${idx + 1} dari ${filtered.length}</span>` : ''}
      </div>
    </div>

    ${current ? `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="badge-tag">Band ${escapeHtml(current.band || '6.5+')}</span>
            ${current.pos ? `<span class="badge-tag">${escapeHtml(current.pos)}</span>` : ''}
            <span class="badge-tag" style="${curStatusMeta.badgeStyle}">Status: ${curStatusMeta.label}</span>
          </div>
          <button id="vocab-speak-btn" class="btn btn-secondary" type="button" style="min-height:38px;padding:6px 12px;font-size:0.85rem;">
            🔊 Dengarkan
          </button>
        </div>

        <div style="margin-bottom:16px;">
          <h1 style="font-size:1.85rem;font-weight:800;line-height:1.2;">${escapeHtml(current.word)}</h1>
          ${current.phonetic ? `<div style="color:var(--color-text-muted);font-size:0.95rem;margin-top:4px;">${escapeHtml(current.phonetic)}</div>` : ''}
        </div>

        <div style="padding:14px 16px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);margin-bottom:12px;">
          <div style="font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--color-text-muted);margin-bottom:4px;">
            Arti
          </div>
          <div style="font-size:1.05rem;font-weight:700;line-height:1.45;">
            ${escapeHtml(current.meaningId || current.meaning || '-')}
          </div>
          ${current.definitionEn ? `
            <div style="font-size:0.9rem;color:var(--color-text-muted);margin-top:6px;line-height:1.5;">
              ${escapeHtml(current.definitionEn)}
            </div>
          ` : ''}
        </div>

        <div style="padding:14px 16px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);margin-bottom:18px;">
          <div style="font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--color-text-muted);margin-bottom:4px;">
            Contoh Kalimat
          </div>
          <div style="font-size:0.98rem;font-style:italic;line-height:1.6;">
            “${escapeHtml(current.example || '-')}”
          </div>
          ${current.exampleId ? `
            <div style="font-size:0.88rem;color:var(--color-text-muted);margin-top:6px;line-height:1.5;">
              ${escapeHtml(current.exampleId)}
            </div>
          ` : ''}
        </div>

        <div style="font-size:0.85rem;font-weight:700;color:var(--color-text-muted);margin-bottom:8px;">
          Seberapa kuat ingatan Anda? (Klik untuk mencatat progres)
        </div>

        <div class="action-btn-group" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;">
          <button type="button" class="btn btn-secondary" data-rate-vocab="again" style="border-color:var(--color-danger);color:var(--color-danger);flex-direction:column;gap:2px;padding:9px 10px;">
            <span>Lupa</span>
            <small style="font-size:0.74rem;opacity:0.85;">Ulang ${formatIntervalLabel(nextAgain, true)}</small>
          </button>
          <button type="button" class="btn btn-secondary" data-rate-vocab="hard" style="border-color:var(--color-warning);color:var(--color-warning);flex-direction:column;gap:2px;padding:9px 10px;">
            <span>Sulit</span>
            <small style="font-size:0.74rem;opacity:0.85;">Ulang ${formatIntervalLabel(nextHard)}</small>
          </button>
          <button type="button" class="btn btn-primary" data-rate-vocab="good" style="flex-direction:column;gap:2px;padding:9px 10px;">
            <span>Baik</span>
            <small style="font-size:0.74rem;opacity:0.92;">Ulang ${formatIntervalLabel(nextGood)}</small>
          </button>
          <button type="button" class="btn btn-secondary" data-rate-vocab="easy" style="border-color:var(--color-success);color:var(--color-success);flex-direction:column;gap:2px;padding:9px 10px;">
            <span>Mudah</span>
            <small style="font-size:0.74rem;opacity:0.85;">Ulang ${formatIntervalLabel(nextEasy)}</small>
          </button>
        </div>

        <div style="display:flex;justify-content:space-between;gap:8px;margin-top:14px;">
          <button id="vocab-prev-btn" class="btn btn-secondary" type="button" style="min-height:38px;padding:6px 12px;font-size:0.85rem;">← Sebelumnya</button>
          <button id="vocab-next-btn" class="btn btn-secondary" type="button" style="min-height:38px;padding:6px 12px;font-size:0.85rem;">Lewati →</button>
        </div>
      </div>
    ` : `
      <div class="card" style="text-align:center;padding:28px;">
        <h3 style="margin-bottom:8px;">Tidak ada kartu kosakata pada filter ini</h3>
        <p style="color:var(--color-text-muted);font-size:0.92rem;margin-bottom:14px;">
          Coba pilih filter <strong>Semua Kata</strong> atau kategori status lainnya untuk meninjau kosakata.
        </p>
        <button id="vocab-show-all-btn" class="btn btn-primary" type="button">Tampilkan Semua Kata</button>
      </div>
    `}
  `;

  document.getElementById('vocab-filter-select')?.addEventListener('change', e => {
    container.dataset.vocabFilter = e.target.value;
    container.dataset.vocabIdx = '0';
    refresh();
  });

  document.getElementById('vocab-show-all-btn')?.addEventListener('click', () => {
    container.dataset.vocabFilter = 'all';
    container.dataset.vocabIdx = '0';
    refresh();
  });

  document.getElementById('vocab-speak-btn')?.addEventListener('click', () => {
    if (current) speakWord(current.word);
  });

  document.getElementById('vocab-prev-btn')?.addEventListener('click', () => {
    if (!filtered.length) return;
    const prevIdx = (idx - 1 + filtered.length) % filtered.length;
    container.dataset.vocabIdx = String(prevIdx);
    refresh();
  });

  document.getElementById('vocab-next-btn')?.addEventListener('click', () => {
    if (!filtered.length) return;
    const nextIdx = (idx + 1) % filtered.length;
    container.dataset.vocabIdx = String(nextIdx);
    refresh();
  });

  container.querySelectorAll('[data-rate-vocab]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!current) return;
      const rating = btn.getAttribute('data-rate-vocab');
      const timestamp = Date.now();
      const { entry, xp } = computeNextReview(curEntry, rating, timestamp);
      const tKey = getTodayKey(timestamp);
      const yKey = getYesterdayKey(timestamp);

      store.update(s => {
        s.progress.vocabProgress = s.progress.vocabProgress || {};
        s.progress.vocabProgress[current.id] = entry;
        s.gamification = s.gamification || { xp: 0, streak: 0, bestStreak: 0, lastActiveDate: null, dailyLog: {} };
        s.gamification.xp = (Number(s.gamification.xp) || 0) + xp;

        if (s.gamification.lastActiveDate !== tKey) {
          if (s.gamification.lastActiveDate === yKey) {
            s.gamification.streak = (Number(s.gamification.streak) || 0) + 1;
          } else {
            s.gamification.streak = 1;
          }
          s.gamification.lastActiveDate = tKey;
          s.gamification.bestStreak = Math.max(Number(s.gamification.bestStreak) || 0, s.gamification.streak);
        }

        s.gamification.dailyLog = s.gamification.dailyLog || {};
        const dayEntry = s.gamification.dailyLog[tKey] || { minutes: 0, xp: 0 };
        dayEntry.minutes = (Number(dayEntry.minutes) || 0) + 1;
        dayEntry.xp = (Number(dayEntry.xp) || 0) + xp;
        s.gamification.dailyLog[tKey] = dayEntry;

        if (s.quests?.weekly && !s.quests.weekly.claimed) {
          s.quests.weekly.currentXp = (Number(s.quests.weekly.currentXp) || 0) + xp;
        }
        if (Array.isArray(s.quests?.daily)) {
          s.quests.daily.forEach(q => {
            if (q.id === 'vocab' || q.route === 'vocabulary') {
              q.current = Math.min(Number(q.target) || 1, (Number(q.current) || 0) + 1);
            }
          });
        }
      });

      evaluateAchievements(appData.achievements);

      const labelMap = { again: 'Lupa', hard: 'Sulit', good: 'Baik', easy: 'Mudah' };
      showToast(`Ditandai "${labelMap[rating] || rating}" (+${xp} XP)`, 'success');

      if (filter === 'due') {
        container.dataset.vocabIdx = String(idx);
      } else {
        container.dataset.vocabIdx = String((idx + 1) % Math.max(1, filtered.length));
      }
      refresh();
    });
  });
}
