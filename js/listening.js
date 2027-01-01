import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { recordScore } from './gamification.js';

let activeListeningCleanup = null;

/** Menghentikan seluruh audio & narasi Listening Lab yang sedang aktif (dipanggil saat pindah menu). */
export function stopListeningAudio() {
  if (typeof activeListeningCleanup === 'function') {
    activeListeningCleanup();
  } else {
    const audioEl = document.getElementById('listening-audio-player');
    if (audioEl) {
      audioEl.pause();
      audioEl.currentTime = 0;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  }
}

export function renderListeningView(container, appData) {
  const sets = appData.listening || [];
  let sIdx = 0;
  const answers = {};
  const submittedSets = {};
  const lastGain = {};
  let ttsState = 'idle'; // 'idle' | 'playing' | 'paused'
  let ttsRate = 0.95;
  let playRunId = 0;
  let turnTimer = null;

  function parseDialogueTurns(transcript) {
    const rawLines = String(transcript || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const turns = [];
    for (const line of rawLines) {
      const m = line.match(/^([A-Za-z][A-Za-z0-9 .'-]{1,26}):\s*(.+)$/);
      if (m) {
        turns.push({ speaker: m[1].trim(), text: m[2].trim() });
      } else if (turns.length) {
        turns[turns.length - 1].text += ` ${line}`;
      } else {
        turns.push({ speaker: 'Speaker', text: line });
      }
    }
    if (turns.length === 1 && turns[0].text.length > 260) {
      const sents = turns[0].text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [turns[0].text];
      const spk = turns[0].speaker;
      const chunked = [];
      for (let i = 0; i < sents.length; i += 2) {
        chunked.push({ speaker: spk, text: sents.slice(i, i + 2).join(' ').trim() });
      }
      return chunked;
    }
    return turns;
  }

  function pickSpeakerVoice(speakerName, speakerIdx) {
    const voices = ('speechSynthesis' in window) ? (window.speechSynthesis.getVoices() || []) : [];
    const enVoices = voices.filter(v => /^en[-_]/i.test(v.lang || ''));
    const gbVoices = enVoices.filter(v => /^en[-_](GB|AU|NZ)/i.test(v.lang || ''));
    const pool = gbVoices.length >= 2 ? gbVoices : (enVoices.length ? enVoices : voices);
    const pitchMap = [0.95, 1.08, 0.88, 1.13];
    const femaleHint = /(woman|girl|female|lady|maya|sarah|emma|anna|claire|tutor|librarian|applicant|mother|sister|nurse|doctor)/i.test(speakerName);
    let voice = pool.length ? pool[speakerIdx % pool.length] : null;
    if (femaleHint && pool.length > 1) {
      const f = pool.find(v => /female|samantha|victoria|kate|serena|martha|karen|moira|zira|aria|jenny|sonia|libby|google uk english female/i.test(v.name || ''));
      if (f) voice = f;
    }
    return {
      voice,
      lang: voice?.lang || (speakerIdx % 2 === 0 ? 'en-GB' : 'en-AU'),
      pitch: pitchMap[speakerIdx % pitchMap.length]
    };
  }

  function stopAllAudio(audioEl) {
    playRunId += 1;
    if (turnTimer) { clearTimeout(turnTimer); turnTimer = null; }
    const target = audioEl || document.getElementById('listening-audio-player');
    if (target) {
      target.pause();
      target.currentTime = 0;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    ttsState = 'idle';
  }

  activeListeningCleanup = () => stopAllAudio();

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

          <div class="audio-controls-row" style="align-items:center;">
            <button id="audio-play-pause-btn" class="btn btn-primary" type="button">▶ Play Dialog (Multi-Suara)</button>
            <button id="audio-restart-btn" class="btn btn-secondary" type="button">↺ Ulangi</button>
            <button id="audio-stop-btn" class="btn btn-secondary" type="button">⏹ Stop</button>
            <label for="audio-speed-select" style="font-size:0.82rem;color:var(--color-text-muted);margin-left:auto;display:flex;align-items:center;gap:6px;">
              Kecepatan:
              <select id="audio-speed-select" aria-label="Kecepatan Audio Listening" style="min-height:34px;padding:4px 8px;font-size:0.84rem;">
                <option value="0.85" ${ttsRate === 0.85 ? 'selected' : ''}>0.85x</option>
                <option value="0.95" ${ttsRate === 0.95 ? 'selected' : ''}>0.95x</option>
                <option value="1.1" ${ttsRate === 1.1 ? 'selected' : ''}>1.1x</option>
              </select>
            </label>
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
            return `
              <div class="exam-option">
                <p><strong>${qIdx + 1}. ${escapeHtml(q.question)}</strong></p>
                <div style="display:grid;gap:6px;margin-top:6px;">
                  ${(q.options || []).map(opt => `
                    <label>
                      <input type="radio" name="lq-${qIdx}" value="${escapeHtml(opt)}" ${val === opt ? 'checked' : ''} data-qidx="${qIdx}" />
                      <span>${escapeHtml(opt)}</span>
                    </label>
                  `).join('')}
                </div>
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
      const turns = parseDialogueTurns(set.transcript);
      if (!turns.length) return;
      const speakerOrder = [];
      turns.forEach(t => { if (!speakerOrder.includes(t.speaker)) speakerOrder.push(t.speaker); });

      const myRun = ++playRunId;
      ttsState = 'playing';
      updateAudioUI('⏸ Jeda Audio', `Menyiapkan dialog (${speakerOrder.length} pembicara)...`);

      const playTurn = (tIdx) => {
        if (myRun !== playRunId) return;
        if (tIdx >= turns.length) {
          ttsState = 'idle';
          updateAudioUI('▶ Play Dialog (Multi-Suara)', 'Selesai Diputar');
          return;
        }
        const turn = turns[tIdx];
        const sIdxSpk = Math.max(0, speakerOrder.indexOf(turn.speaker));
        const profile = pickSpeakerVoice(turn.speaker, sIdxSpk);
        const u = new SpeechSynthesisUtterance(turn.text);
        if (profile.voice) u.voice = profile.voice;
        u.lang = profile.lang;
        u.pitch = profile.pitch;
        u.rate = ttsRate;

        const label = speakerOrder.length > 1
          ? `🗣️ ${turn.speaker} (${tIdx + 1}/${turns.length})`
          : `🔊 Bagian ${tIdx + 1}/${turns.length}`;
        u.onstart = () => {
          if (myRun !== playRunId) return;
          ttsState = 'playing';
          updateAudioUI('⏸ Jeda Audio', label);
        };
        u.onend = () => {
          if (myRun !== playRunId) return;
          const pauseMs = speakerOrder.length > 1 ? 520 : 320;
          turnTimer = setTimeout(() => { turnTimer = null; playTurn(tIdx + 1); }, pauseMs);
        };
        u.onerror = () => {
          if (myRun !== playRunId) return;
          ttsState = 'idle';
          updateAudioUI('▶ Play Dialog (Multi-Suara)', 'Siap diputar');
        };
        window.speechSynthesis.speak(u);
      };
      playTurn(0);
    });

    document.getElementById('audio-speed-select')?.addEventListener('change', e => {
      ttsRate = Number(e.target.value) || 0.95;
      showToast(`Kecepatan audio Listening: ${ttsRate}x`, 'info');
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

    function renderFeedback() {
      const fb = document.getElementById('listening-feedback');
      if (!fb || !submittedSets[set.id]) return;
      let correct = 0;
      const listHtml = questions.map((q, qIdx) => {
        const chosen = (answers[set.id][qIdx] || '').trim();
        const ok = chosen.toLowerCase() === String(q.answer).trim().toLowerCase();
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
            <span class="band-pill">${lastGain[set.id] ? `+${lastGain[set.id]} XP` : 'XP hanya untuk skor baru yang lebih tinggi'}</span>
          </div>
          <ul style="padding-left:20px;">${listHtml.join('')}</ul>
        </div>
      `;
    }

    document.getElementById('submit-listening')?.addEventListener('click', () => {
      let correct = 0;
      const wrongItems = [];
      questions.forEach((q, qIdx) => {
        const chosen = (answers[set.id][qIdx] || '').trim();
        const ok = chosen.toLowerCase() === String(q.answer).trim().toLowerCase();
        if (ok) correct += 1;
        else wrongItems.push({
          prompt: q.question || q.prompt || `Soal ${qIdx + 1}`,
          userAnswer: chosen || '(belum dijawab)',
          correctAnswer: String(q.answer),
          explanation: q.explanation || ''
        });
      });

      submittedSets[set.id] = true;
      lastGain[set.id] = recordScore('listeningCompleted', set.id, { correct, total: questions.length });

      showToast(`Listening selesai: ${correct}/${questions.length} benar!${lastGain[set.id] ? ` (+${lastGain[set.id]} XP)` : ''} Transkrip & pembahasan dibuka.`, 'success');
      render();
      try {
        window.dispatchEvent(new CustomEvent('ielts:quiz-submitted', {
          detail: { module: 'listening', title: set.title || 'Listening Lab', correct, total: questions.length, wrongItems }
        }));
      } catch {}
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
