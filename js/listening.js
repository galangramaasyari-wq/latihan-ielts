import { store } from './storage.js';
import { showToast, escapeHtml, checkQuestionAnswer } from './utils.js';

export function renderListeningView(container, appData) {
  const sets = appData.listening || [];
  let sIdx = 0;
  const answers = {};
  const submittedSets = {};
  let ttsState = 'idle'; // 'idle' | 'playing' | 'paused'

  function stopAllAudio(audioEl) {
    if (audioEl) {
      audioEl.pause();
      audioEl.currentTime = 0;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    ttsState = 'idle';
  }

  function render() {
    if (!sets.length) {
      container.innerHTML = `<div class="card"><p>Data latihan Listening belum tersedia.</p></div>`;
      return;
    }

    const set = sets[sIdx];
    answers[set.id] = answers[set.id] || {};
    const isSubmitted = Boolean(submittedSets[set.id]);
    const questions = set.questions || [];
    const hasAudioFile = Boolean(set.audioSrc && set.audioSrc.trim());

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <span class="badge-tag">${escapeHtml(set.section || 'Listening')}</span>
            <h2 class="card-title" style="margin-top:6px;">Listening Lab (${sIdx + 1}/${sets.length}): ${escapeHtml(set.title)}</h2>
          </div>
          <select id="listening-set-select" aria-label="Pilih Paket Listening">
            ${sets.map((item, i) => `<option value="${i}" ${i === sIdx ? 'selected' : ''}>${escapeHtml(item.title)}</option>`).join('')}
          </select>
        </div>

        <div class="audio-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <strong>🎧 Kontrol Audio & Narasi Soal</strong>
            <span id="audio-status-badge" class="pill-badge">Status: Siap diputar</span>
          </div>

          ${hasAudioFile ? `
            <div style="margin-bottom:10px;">
              <small style="display:block;color:var(--color-text-muted);margin-bottom:4px;">Audio Cue / Rekaman Pengantar (${escapeHtml(set.audioSrc)}):</small>
              <audio id="listening-audio-player" controls preload="metadata" src="${escapeHtml(set.audioSrc)}" style="width:100%;"></audio>
            </div>
          ` : `
            <p style="color:var(--color-warning);font-size:0.9rem;margin-bottom:8px;">⚠️ Berkas audio eksternal tidak ditemukan; gunakan pemutar narasi suara di bawah.</p>
          `}

          <div class="audio-controls-row">
            <button id="audio-play-pause-btn" class="btn btn-primary" type="button">▶ Play Narasi (EN-GB)</button>
            <button id="audio-restart-btn" class="btn btn-secondary" type="button">↺ Ulangi dari Awal</button>
            <button id="audio-stop-btn" class="btn btn-secondary" type="button">⏹ Stop</button>
          </div>
          <p style="font-size:0.86rem;color:var(--color-text-muted);margin-top:8px;">
            Tips Ujian: Dengarkan rekaman sambil menjawab soal di bawah. Transkrip lengkap dan pembahasan kunci jawaban akan terbuka otomatis setelah Anda menekan tombol <strong>Periksa Jawaban Listening</strong>.
          </p>
        </div>

        ${isSubmitted && set.transcript ? `
          <div style="margin-top:12px;">
            <strong>📜 Transkrip Audio Lengkap (Terbuka Setelah Sesi Selesai)</strong>
            <div class="transcript-box">${escapeHtml(set.transcript)}</div>
          </div>
        ` : `
          <details style="margin-top:8px;">
            <summary style="cursor:pointer;color:var(--color-text-muted);font-size:0.92rem;"><strong>Intip Transkrip Manual (Opsional sebelum selesai)</strong></summary>
            <div class="transcript-box">${escapeHtml(set.transcript || 'Transkrip tidak tersedia.')}</div>
          </details>
        `}
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Soal Latihan (${questions.length} Butir)</h3>
          ${isSubmitted ? `<span class="badge-tag">✅ Sesi Selesai</span>` : ''}
        </div>
        <div style="display:grid;gap:12px;margin-top:12px;">
          ${questions.map((q, qIdx) => {
            const val = answers[set.id][qIdx] || '';
            const isCompletion = q.type === 'completion' || !(q.options && q.options.length);
            return `
              <div class="exam-option">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  <p><strong>${qIdx + 1}. ${escapeHtml(q.question)}</strong></p>
                  ${isCompletion ? `<span class="badge-tag">${escapeHtml(q.wordLimit || 'NO MORE THAN TWO WORDS')}</span>` : ''}
                </div>
                ${isCompletion ? `
                  <div style="margin-top:8px;">
                    <input type="text" value="${escapeHtml(val)}" placeholder="Ketik jawaban singkat sesuai rekaman..." data-qidx-text="${qIdx}" style="width:100%;" />
                  </div>
                ` : `
                  <div style="display:grid;gap:6px;margin-top:6px;">
                    ${(q.options || []).map(opt => `
                      <label>
                        <input type="radio" name="lq-${qIdx}" value="${escapeHtml(opt)}" ${val === opt ? 'checked' : ''} data-qidx="${qIdx}" />
                        <span>${escapeHtml(opt)}</span>
                      </label>
                    `).join('')}
                  </div>
                `}
              </div>
            `;
          }).join('')}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:16px;">
          <button id="submit-listening" class="btn btn-primary" type="button">Periksa Jawaban Listening & Buka Pembahasan</button>
          ${isSubmitted ? `<button id="reset-listening" class="btn btn-secondary" type="button">Ulangi Paket Ini</button>` : ''}
        </div>
        <div id="listening-feedback"></div>
      </div>
    `;

    const audioEl = document.getElementById('listening-audio-player');
    const playPauseBtn = document.getElementById('audio-play-pause-btn');
    const statusBadge = document.getElementById('audio-status-badge');

    function updateAudioUI(label, statusText) {
      if (playPauseBtn) playPauseBtn.textContent = label;
      if (statusBadge) statusBadge.textContent = `Status: ${statusText}`;
    }

    if (audioEl) {
      audioEl.addEventListener('error', () => {
        if (statusBadge) statusBadge.textContent = 'Status: Audio file fallback ke Narasi Suara';
      });
      audioEl.addEventListener('play', () => {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        ttsState = 'idle';
        updateAudioUI('▶ Play Narasi (EN-GB)', 'Memutar Audio Cue');
      });
      audioEl.addEventListener('pause', () => {
        if (ttsState === 'idle') updateAudioUI('▶ Play Narasi (EN-GB)', 'Jeda');
      });
    }

    document.getElementById('listening-set-select')?.addEventListener('change', e => {
      stopAllAudio(audioEl);
      sIdx = Number(e.target.value);
      render();
    });

    playPauseBtn?.addEventListener('click', () => {
      if (!('speechSynthesis' in window) || !set.transcript) {
        if (audioEl) {
          if (audioEl.paused) audioEl.play();
          else audioEl.pause();
        } else {
          showToast('Fitur sintesis suara tidak tersedia di browser ini.', 'error');
        }
        return;
      }

      if (audioEl && !audioEl.paused) audioEl.pause();

      if (ttsState === 'playing') {
        window.speechSynthesis.pause();
        ttsState = 'paused';
        updateAudioUI('▶ Lanjutkan Narasi', 'Dijeda (Paused)');
        return;
      }

      if (ttsState === 'paused') {
        window.speechSynthesis.resume();
        ttsState = 'playing';
        updateAudioUI('⏸ Jeda Narasi', 'Sedang Memutar Narasi');
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(set.transcript);
      utterance.lang = 'en-GB';
      utterance.rate = 0.95;
      utterance.onstart = () => {
        ttsState = 'playing';
        updateAudioUI('⏸ Jeda Narasi', 'Sedang Memutar Narasi');
      };
      utterance.onend = () => {
        ttsState = 'idle';
        updateAudioUI('▶ Play Narasi (EN-GB)', 'Selesai Diputar');
      };
      utterance.onerror = () => {
        ttsState = 'idle';
        updateAudioUI('▶ Play Narasi (EN-GB)', 'Siap diputar');
      };
      window.speechSynthesis.speak(utterance);
    });

    document.getElementById('audio-restart-btn')?.addEventListener('click', () => {
      stopAllAudio(audioEl);
      updateAudioUI('▶ Play Narasi (EN-GB)', 'Diulang dari awal');
      playPauseBtn?.click();
    });

    document.getElementById('audio-stop-btn')?.addEventListener('click', () => {
      stopAllAudio(audioEl);
      updateAudioUI('▶ Play Narasi (EN-GB)', 'Dihentikan');
    });

    container.querySelectorAll('[data-qidx]').forEach(el => {
      el.addEventListener('change', e => {
        answers[set.id][Number(e.target.getAttribute('data-qidx'))] = e.target.value;
      });
    });

    container.querySelectorAll('[data-qidx-text]').forEach(el => {
      el.addEventListener('input', e => {
        answers[set.id][Number(e.target.getAttribute('data-qidx-text'))] = e.target.value;
      });
    });

    function renderFeedback() {
      const fb = document.getElementById('listening-feedback');
      if (!fb || !submittedSets[set.id]) return;
      let correct = 0;
      const listHtml = questions.map((q, qIdx) => {
        const chosen = (answers[set.id][qIdx] || '').trim();
        const ok = checkQuestionAnswer(q, chosen);
        if (ok) correct += 1;
        return `
          <li style="margin-bottom:8px;">
            Soal ${qIdx + 1}: <span class="${ok ? 'feedback-item-ok' : 'feedback-item-err'}">${ok ? '✓ Benar' : '✕ Kurang tepat'}</span>
            ${chosen ? `(Jawaban Anda: <em>${escapeHtml(chosen)}</em>)` : '(Belum dijawab)'} —
            Kunci: <strong>${escapeHtml(q.answer)}</strong>.
            <br><span style="color:var(--color-text-muted);font-size:0.92rem;">Pembahasan: ${escapeHtml(q.explanation || 'Sesuai informasi pada transkrip.')}</span>
          </li>
        `;
      });
      fb.innerHTML = `
        <div class="feedback-banner">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <strong style="font-size:1.08rem;">Hasil Sesi Listening: ${correct}/${questions.length} Benar (${Math.round((correct / Math.max(1, questions.length)) * 100)}%)</strong>
            <span class="band-pill">+${correct * 10} XP</span>
          </div>
          <ul style="padding-left:20px;">${listHtml.join('')}</ul>
        </div>
      `;
    }

    document.getElementById('submit-listening')?.addEventListener('click', () => {
      let correct = 0;
      questions.forEach((q, qIdx) => {
        if (checkQuestionAnswer(q, answers[set.id][qIdx])) correct += 1;
      });

      const firstTime = !submittedSets[set.id];
      submittedSets[set.id] = true;

      store.update(s => {
        s.progress.listeningCompleted = s.progress.listeningCompleted || {};
        s.progress.listeningCompleted[set.id] = { correct, total: questions.length, updatedAt: Date.now() };
        if (firstTime) {
          s.gamification.xp = (s.gamification.xp || 0) + correct * 10;
        }
      });

      showToast(`Listening selesai: ${correct}/${questions.length} benar! Transkrip & pembahasan dibuka.`, 'success');
      render();
    });

    document.getElementById('reset-listening')?.addEventListener('click', () => {
      stopAllAudio(audioEl);
      answers[set.id] = {};
      delete submittedSets[set.id];
      render();
    });

    if (isSubmitted) {
      renderFeedback();
    }
  }

  render();
}
