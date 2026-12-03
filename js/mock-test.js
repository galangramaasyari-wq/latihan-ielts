import { store } from './storage.js';
import { rawScoreToBand, overallBand } from './scoring.js';
import { showToast, escapeHtml, openModal, closeModal, checkQuestionAnswer } from './utils.js';

const BAND_OPTIONS = ['4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'];

function formatCountdown(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = n => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function countWords(text) {
  return text && text.trim() ? text.trim().split(/\s+/).length : 0;
}

function avgBand(values) {
  const nums = values.map(Number).filter(n => Number.isFinite(n) && n > 0);
  if (!nums.length) return 6.0;
  const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
  return Math.round(avg * 2) / 2;
}

export function renderMockTestView(container, appData) {
  const packages = appData.mockPackages || [];
  let trackFilter = 'ALL'; // 'ALL' | 'Academic' | 'General Training'
  let activeSession = null;
  let timerInterval = null;
  let ttsState = 'idle'; // 'idle' | 'playing' | 'paused'
  let activeSpeakingRecorder = null;
  let speakingRecording = false;
  let lastResultReport = null;

  function stopMediaAndTimers() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    ttsState = 'idle';
    if (activeSpeakingRecorder && speakingRecording) {
      try { activeSpeakingRecorder.stop(); } catch {}
    }
    speakingRecording = false;
  }

  function resolvePackageContent(pkg) {
    const sec = pkg.sections || {};
    const allListening = appData.listening || [];
    const allReading = appData.reading || [];
    const allWriting = appData.writing || [];
    const allSpeaking = appData.speaking || [];
    const allCueCards = appData.cueCards || [];

    const listeningSets = (sec.listeningSetIds || [])
      .map(id => allListening.find(x => x.id === id))
      .filter(Boolean);
    if (!listeningSets.length && allListening.length) {
      listeningSets.push(allListening[0]);
    }

    const readingPassages = (sec.readingPassageIds || [])
      .map(id => allReading.find(x => x.id === id))
      .filter(Boolean);
    if (!readingPassages.length && allReading.length) {
      readingPassages.push(allReading[0]);
    }

    const writingTasks = (sec.writingTaskIds || [])
      .map(id => allWriting.find(x => x.id === id))
      .filter(Boolean);
    if (!writingTasks.length && allWriting.length) {
      writingTasks.push(allWriting[0]);
    }

    const speakingQuestions = (sec.speakingQuestionIds || [])
      .map(id => allSpeaking.find(x => x.id === id))
      .filter(Boolean);
    if (!speakingQuestions.length && allSpeaking.length) {
      speakingQuestions.push(...allSpeaking.slice(0, 2));
    }

    const cueCard = allCueCards.find(c => c.id === sec.speakingCueCardId) || allCueCards[0] || null;

    return {
      listeningSets,
      readingPassages,
      writingTasks,
      speakingQuestions,
      cueCard
    };
  }

  function startExamSession(pkg) {
    stopMediaAndTimers();
    lastResultReport = null;
    const content = resolvePackageContent(pkg);
    const totalSeconds = Math.max(15, Number(pkg.durationMinutes || 165)) * 60;

    const writingDrafts = {};
    const writingSelfScores = {};
    content.writingTasks.forEach(t => {
      writingDrafts[t.id] = '';
      writingSelfScores[t.id] = {
        taskAchievement: '6.0',
        coherenceCohesion: '6.0',
        lexicalResource: '6.0',
        grammaticalRange: '6.0'
      };
    });

    activeSession = {
      pkg,
      content,
      stepIndex: 0, // 0: Listening, 1: Reading, 2: Writing, 3: Speaking
      remainingSeconds: totalSeconds,
      startedAt: Date.now(),
      listeningAnswers: {}, // { `${setId}-${qIdx}`: option }
      listeningPlayedCount: {}, // { setId: number }
      readingAnswers: {}, // { `${passageId}-${qIdx}`: option }
      activeReadingIdx: 0,
      writingDrafts,
      writingSelfScores,
      speakingCompletedIds: {},
      speakingAudioUrls: {},
      speakingSelfScores: {
        fluencyCoherence: '6.0',
        lexicalResource: '6.0',
        grammaticalRange: '6.0',
        pronunciation: '6.0'
      }
    };

    timerInterval = setInterval(() => {
      if (!activeSession) return;
      activeSession.remainingSeconds -= 1;
      const timerEl = document.getElementById('mock-exam-timer');
      if (timerEl) {
        timerEl.textContent = formatCountdown(activeSession.remainingSeconds);
        if (activeSession.remainingSeconds <= 300) {
          timerEl.classList.add('mock-timer-danger');
        }
      }
      if (activeSession.remainingSeconds <= 0) {
        showToast('Waktu simulasi ujian habis! Jawaban Anda dikirim otomatis.', 'info');
        finalizeMockExam();
      }
    }, 1000);

    render();
  }

  function finalizeMockExam() {
    if (!activeSession) return;
    const session = activeSession;
    stopMediaAndTimers();

    const { pkg, content } = session;

    // 1. Score Listening
    let lisCorrect = 0;
    let lisTotal = 0;
    const listeningDetails = [];
    content.listeningSets.forEach(set => {
      (set.questions || []).forEach((q, qIdx) => {
        lisTotal += 1;
        const key = `${set.id}-${qIdx}`;
        const chosen = (session.listeningAnswers[key] || '').trim();
        const isOk = checkQuestionAnswer(q, chosen);
        if (isOk) lisCorrect += 1;
        listeningDetails.push({
          sectionTitle: set.title,
          question: q.question,
          chosen,
          answer: q.answer,
          isOk,
          explanation: q.explanation || ''
        });
      });
    });
    const listeningBand = rawScoreToBand(lisCorrect, Math.max(1, lisTotal));

    // 2. Score Reading
    let readCorrect = 0;
    let readTotal = 0;
    const readingDetails = [];
    content.readingPassages.forEach(passage => {
      (passage.questions || []).forEach((q, qIdx) => {
        readTotal += 1;
        const key = `${passage.id}-${qIdx}`;
        const chosen = (session.readingAnswers[key] || '').trim();
        const isOk = checkQuestionAnswer(q, chosen);
        if (isOk) readCorrect += 1;
        readingDetails.push({
          sectionTitle: passage.title,
          question: q.question,
          chosen,
          answer: q.answer,
          isOk,
          explanation: q.explanation || ''
        });
      });
    });
    const readingBand = rawScoreToBand(readCorrect, Math.max(1, readTotal));

    // 3. Score Writing (Self-assessment + word count check)
    const taskBands = content.writingTasks.map(task => {
      const scores = session.writingSelfScores[task.id] || {};
      const baseBand = avgBand(Object.values(scores));
      const words = countWords(session.writingDrafts[task.id] || '');
      if (words === 0) return 4.0;
      if (words < Math.round((task.minWords || 150) * 0.5)) {
        return Math.max(4.5, Math.round((baseBand - 1.0) * 2) / 2);
      }
      return baseBand;
    });
    const writingBand = taskBands.length ? avgBand(taskBands) : 6.0;

    // 4. Score Speaking
    const speakingBand = avgBand(Object.values(session.speakingSelfScores || {}));

    // 5. Overall IELTS Band (rounded to nearest 0.5)
    const estimatedBand = overallBand([listeningBand, readingBand, writingBand, speakingBand]);
    const totalObjectiveCorrect = lisCorrect + readCorrect;
    const totalObjectiveQuestions = lisTotal + readTotal;
    const elapsedMinutes = Math.max(1, Math.round((Date.now() - session.startedAt) / 60000));
    const xpEarned = 60 + totalObjectiveCorrect * 5;

    const record = {
      id: pkg.id,
      attemptId: `att-${Date.now()}`,
      title: pkg.title,
      track: pkg.track,
      correct: totalObjectiveCorrect,
      total: totalObjectiveQuestions,
      listeningScore: { correct: lisCorrect, total: lisTotal, band: listeningBand },
      readingScore: { correct: readCorrect, total: readTotal, band: readingBand },
      writingScore: {
        band: writingBand,
        tasks: content.writingTasks.map((t, i) => ({
          id: t.id,
          title: t.title,
          words: countWords(session.writingDrafts[t.id] || ''),
          minWords: t.minWords,
          band: taskBands[i] || writingBand,
          draft: session.writingDrafts[t.id] || ''
        }))
      },
      speakingScore: {
        band: speakingBand,
        practicedItems: Object.keys(session.speakingCompletedIds).length
      },
      estimatedBand,
      elapsedMinutes,
      completedAt: Date.now()
    };

    store.update(s => {
      s.progress.mockResults = s.progress.mockResults || [];
      s.progress.mockResults.unshift(record);
      s.gamification.xp = (s.gamification.xp || 0) + xpEarned;
    });

    lastResultReport = {
      record,
      listeningDetails,
      readingDetails,
      xpEarned
    };

    activeSession = null;
    showToast(`Simulasi selesai! Overall Band ${estimatedBand.toFixed(1)} (+${xpEarned} XP)`, 'success');
    render();
  }

  function renderResultView() {
    const { record, listeningDetails, readingDetails, xpEarned } = lastResultReport;
    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <span class="badge-tag">${escapeHtml(record.track)} • Selesai dalam ${record.elapsedMinutes} menit</span>
            <h2 class="card-title" style="margin-top:6px;">Laporan Hasil: ${escapeHtml(record.title)}</h2>
          </div>
          <span class="band-pill" style="font-size:1.05rem;padding:8px 16px;">Overall Band: ${Number(record.estimatedBand).toFixed(1)}</span>
        </div>

        <div class="grid-4" style="margin:16px 0;">
          <div class="card kpi-card" style="padding:14px;">
            <div class="kpi-top"><span>🎧 Listening</span><span>${record.listeningScore.correct}/${record.listeningScore.total}</span></div>
            <div class="kpi-value" style="font-size:1.55rem;">Band ${Number(record.listeningScore.band).toFixed(1)}</div>
            <div class="kpi-sub">Akurasi ${Math.round((record.listeningScore.correct / Math.max(1, record.listeningScore.total)) * 100)}%</div>
          </div>
          <div class="card kpi-card" style="padding:14px;">
            <div class="kpi-top"><span>📖 Reading</span><span>${record.readingScore.correct}/${record.readingScore.total}</span></div>
            <div class="kpi-value" style="font-size:1.55rem;">Band ${Number(record.readingScore.band).toFixed(1)}</div>
            <div class="kpi-sub">Akurasi ${Math.round((record.readingScore.correct / Math.max(1, record.readingScore.total)) * 100)}%</div>
          </div>
          <div class="card kpi-card" style="padding:14px;">
            <div class="kpi-top"><span>✍️ Writing</span><span>${record.writingScore.tasks.length} Task</span></div>
            <div class="kpi-value" style="font-size:1.55rem;">Band ${Number(record.writingScore.band).toFixed(1)}</div>
            <div class="kpi-sub">Evaluasi Rubrik & Kata</div>
          </div>
          <div class="card kpi-card" style="padding:14px;">
            <div class="kpi-top"><span>🎙️ Speaking</span><span>3 Part</span></div>
            <div class="kpi-value" style="font-size:1.55rem;">Band ${Number(record.speakingScore.band).toFixed(1)}</div>
            <div class="kpi-sub">Evaluasi Rubrik Lisan</div>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:12px 14px;background:var(--color-surface-alt);border-radius:12px;border:1px solid var(--color-border);">
          <span>🎉 Anda memperoleh <strong>+${xpEarned} XP</strong> dan hasil telah tersimpan di Riwayat Mock Test.</span>
          <button id="mock-back-lobby" class="btn btn-primary" type="button">← Kembali ke Daftar Paket</button>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <h3 class="card-title" style="margin-bottom:10px;">Pembahasan Listening (${record.listeningScore.correct}/${record.listeningScore.total} Benar)</h3>
        <div style="display:grid;gap:10px;">
          ${listeningDetails.map((d, i) => `
            <div class="exam-option" style="padding:12px;">
              <div><strong>${i + 1}. ${escapeHtml(d.question)}</strong> <small style="color:var(--color-text-muted);">(${escapeHtml(d.sectionTitle)})</small></div>
              <div style="margin-top:4px;font-size:0.9rem;">
                <span class="${d.isOk ? 'feedback-item-ok' : 'feedback-item-err'}">${d.isOk ? '✓ Benar' : '✕ Salah'}</span> •
                Jawaban Anda: <em>${escapeHtml(d.chosen || 'Tidak dijawab')}</em> •
                Kunci: <strong>${escapeHtml(d.answer)}</strong>
              </div>
              ${d.explanation ? `<div style="font-size:0.86rem;color:var(--color-text-muted);margin-top:4px;">Pembahasan: ${escapeHtml(d.explanation)}</div>` : ''}
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:10px;">Pembahasan Reading (${record.readingScore.correct}/${record.readingScore.total} Benar)</h3>
        <div style="display:grid;gap:10px;">
          ${readingDetails.map((d, i) => `
            <div class="exam-option" style="padding:12px;">
              <div><strong>${i + 1}. ${escapeHtml(d.question)}</strong> <small style="color:var(--color-text-muted);">(${escapeHtml(d.sectionTitle)})</small></div>
              <div style="margin-top:4px;font-size:0.9rem;">
                <span class="${d.isOk ? 'feedback-item-ok' : 'feedback-item-err'}">${d.isOk ? '✓ Benar' : '✕ Salah'}</span> •
                Jawaban Anda: <em>${escapeHtml(d.chosen || 'Tidak dijawab')}</em> •
                Kunci: <strong>${escapeHtml(d.answer)}</strong>
              </div>
              ${d.explanation ? `<div style="font-size:0.86rem;color:var(--color-text-muted);margin-top:4px;">Pembahasan: ${escapeHtml(d.explanation)}</div>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    document.getElementById('mock-back-lobby')?.addEventListener('click', () => {
      lastResultReport = null;
      render();
    });
  }

  function renderExamWorkspace() {
    const { pkg, content, stepIndex, remainingSeconds } = activeSession;
    const steps = [
      { key: 'listening', icon: '🎧', label: '1. Listening' },
      { key: 'reading', icon: '📖', label: '2. Reading' },
      { key: 'writing', icon: '✍️', label: '3. Writing' },
      { key: 'speaking', icon: '🎙️', label: '4. Speaking' }
    ];

    let bodyHtml = '';

    if (stepIndex === 0) {
      // LISTENING SECTION
      bodyHtml = `
        <div class="card" style="margin-bottom:16px;">
          <h3 class="card-title">Bagian 1: IELTS Listening (${content.listeningSets.length} Audio Section)</h3>
          <p style="font-size:0.92rem;color:var(--color-text-muted);margin-top:4px;">
            Putar narasi audio untuk setiap section dan jawab seluruh pertanyaan di bawahnya. Dalam kondisi ujian resmi, rekaman hanya diputar satu kali.
          </p>
        </div>
        ${content.listeningSets.map((set, sIdx) => {
          const played = activeSession.listeningPlayedCount[set.id] || 0;
          return `
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header">
                <div>
                  <span class="badge-tag">${escapeHtml(set.section || `Section ${sIdx + 1}`)}</span>
                  <h4 class="card-title" style="margin-top:6px;">${escapeHtml(set.title)}</h4>
                </div>
                <span class="pill-badge">Diputar: ${played}x</span>
              </div>

              <div class="audio-panel">
                <div class="audio-controls-row" style="margin-top:0;">
                  <button type="button" class="btn btn-primary" data-mock-tts-play="${escapeHtml(set.id)}">▶ Putar Audio Narasi (EN-GB)</button>
                  <button type="button" class="btn btn-secondary" data-mock-tts-stop>⏹ Hentikan Audio</button>
                </div>
                <small style="display:block;color:var(--color-text-muted);margin-top:8px;">
                  Transkrip disembunyikan selama ujian berlangsung dan akan dibuka pada halaman pembahasan akhir.
                </small>
              </div>

              <div style="display:grid;gap:12px;">
                ${(set.questions || []).map((q, qIdx) => {
                  const ansKey = `${set.id}-${qIdx}`;
                  const selected = activeSession.listeningAnswers[ansKey] || '';
                  return `
                    <div class="exam-option">
                      <p><strong>${qIdx + 1}. ${escapeHtml(q.question)}</strong></p>
                      ${(q.type === 'completion' || !(q.options && q.options.length)) ? `
                        <div style="margin-top:8px;">
                          <input type="text" value="${escapeHtml(selected)}" placeholder="Ketik jawaban singkat..." data-mock-lans-text="${escapeHtml(ansKey)}" style="width:100%;" />
                        </div>
                      ` : `
                        <div style="display:grid;gap:6px;margin-top:6px;">
                          ${(q.options || []).map(opt => `
                            <label>
                              <input type="radio" name="mock-lq-${escapeHtml(ansKey)}" value="${escapeHtml(opt)}" ${selected === opt ? 'checked' : ''} data-mock-lans="${escapeHtml(ansKey)}" />
                              <span>${escapeHtml(opt)}</span>
                            </label>
                          `).join('')}
                        </div>
                      `}
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      `;
    } else if (stepIndex === 1) {
      // READING SECTION
      const pIdx = Math.min(activeSession.activeReadingIdx, content.readingPassages.length - 1);
      const passage = content.readingPassages[pIdx];
      bodyHtml = `
        <div class="card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <span class="badge-tag">Passage ${pIdx + 1} dari ${content.readingPassages.length}</span>
            <h3 class="card-title" style="margin-top:6px;">${escapeHtml(passage.title)}</h3>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${content.readingPassages.map((p, idx) => `
              <button type="button" class="btn ${idx === pIdx ? 'btn-primary' : 'btn-secondary'}" data-mock-rpassage="${idx}">
                Passage ${idx + 1}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="reading-split">
          <div class="card reading-pane">
            <h4>Teks Bacaan</h4>
            <p class="passage-text">${escapeHtml(passage.text)}</p>
          </div>
          <div class="card reading-pane">
            <h4>Pertanyaan (${(passage.questions || []).length} Butir)</h4>
            <div style="display:grid;gap:12px;margin-top:10px;">
              ${(passage.questions || []).map((q, qIdx) => {
                const ansKey = `${passage.id}-${qIdx}`;
                const selected = activeSession.readingAnswers[ansKey] || '';
                return `
                  <div class="exam-option">
                    <p><strong>${qIdx + 1}. ${escapeHtml(q.question)}</strong></p>
                    ${(q.type === 'completion' || !(q.options && q.options.length)) ? `
                      <div style="margin-top:8px;">
                        <input type="text" value="${escapeHtml(selected)}" placeholder="Ketik jawaban singkat..." data-mock-rans-text="${escapeHtml(ansKey)}" style="width:100%;" />
                      </div>
                    ` : `
                      <div style="display:grid;gap:6px;margin-top:6px;">
                        ${(q.options || []).map(opt => `
                          <label>
                            <input type="radio" name="mock-rq-${escapeHtml(ansKey)}" value="${escapeHtml(opt)}" ${selected === opt ? 'checked' : ''} data-mock-rans="${escapeHtml(ansKey)}" />
                            <span>${escapeHtml(opt)}</span>
                          </label>
                        `).join('')}
                      </div>
                    `}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (stepIndex === 2) {
      // WRITING SECTION
      const criteria = (appData.writingRubric && appData.writingRubric.criteria) || [];
      bodyHtml = `
        <div class="card" style="margin-bottom:16px;">
          <h3 class="card-title">Bagian 3: IELTS Writing (${content.writingTasks.length} Task)</h3>
          <p style="font-size:0.92rem;color:var(--color-text-muted);margin-top:4px;">
            Tulis respons Anda sesuai batas minimal kata, lalu lakukan penilaian mandiri berdasarkan 4 kriteria rubrik IELTS.
          </p>
        </div>
        ${content.writingTasks.map((task, idx) => {
          const draft = activeSession.writingDrafts[task.id] || '';
          const wc = countWords(draft);
          const scores = activeSession.writingSelfScores[task.id] || {};
          return `
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header">
                <div>
                  <span class="badge-tag">${escapeHtml(task.taskType || `Task ${idx + 1}`)}</span>
                  <h4 class="card-title" style="margin-top:6px;">${escapeHtml(task.title)}</h4>
                </div>
                <span class="pill-badge" id="mock-wc-${escapeHtml(task.id)}">${wc} / ${task.minWords} kata</span>
              </div>
              <div style="padding:14px;background:var(--color-surface-alt);border-radius:10px;border:1px solid var(--color-border);margin-bottom:12px;white-space:pre-line;">
                ${escapeHtml(task.prompt)}
              </div>
              <textarea rows="8" data-mock-wdraft="${escapeHtml(task.id)}" placeholder="Tulis jawaban ${escapeHtml(task.taskType)} Anda di sini..." style="width:100%;padding:12px;">${escapeHtml(draft)}</textarea>

              <div style="margin-top:14px;">
                <strong style="font-size:0.92rem;">Self-Assessment Rubrik (${escapeHtml(task.taskType)}):</strong>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin-top:8px;">
                  ${criteria.map(c => `
                    <div class="rubric-band-row" style="padding:8px 10px;">
                      <span style="font-size:0.84rem;font-weight:600;">${escapeHtml(c.name)}</span>
                      <select data-mock-wcrit="${escapeHtml(task.id)}::${escapeHtml(c.key)}">
                        ${BAND_OPTIONS.map(b => `<option value="${b}" ${scores[c.key] === b ? 'selected' : ''}>Band ${b}</option>`).join('')}
                      </select>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      `;
    } else {
      // SPEAKING SECTION
      const criteria = (appData.speakingRubric && appData.speakingRubric.criteria) || [];
      const cue = content.cueCard;
      bodyHtml = `
        <div class="card" style="margin-bottom:16px;">
          <h3 class="card-title">Bagian 4: IELTS Speaking Simulation</h3>
          <p style="font-size:0.92rem;color:var(--color-text-muted);margin-top:4px;">
            Jawab pertanyaan wawancara Part 1/3 dan Cue Card Part 2 secara lisan (Anda dapat merekam suara untuk mengevaluasi kelancaran), lalu isi penilaian rubrik di bagian bawah.
          </p>

          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px;">
            <button id="mock-spk-rec-start" class="btn btn-primary" type="button" ${speakingRecording ? 'disabled' : ''}>🎙️ Rekam Jawaban Lisan</button>
            <button id="mock-spk-rec-stop" class="btn btn-secondary" type="button" ${!speakingRecording ? 'disabled' : ''}>⏹ Stop Rekam</button>
          </div>
          ${activeSession.speakingAudioUrls.latest ? `
            <div style="margin-top:12px;">
              <small style="color:var(--color-text-muted);display:block;margin-bottom:4px;">Rekaman Terakhir Anda:</small>
              <audio controls src="${activeSession.speakingAudioUrls.latest}" style="width:100%;"></audio>
            </div>
          ` : ''}
        </div>

        <div class="card" style="margin-bottom:16px;">
          <h4 class="card-title" style="margin-bottom:10px;">Part 1 & Part 3 — Pertanyaan Wawancara</h4>
          <div style="display:grid;gap:10px;">
            ${content.speakingQuestions.map(q => {
              const done = Boolean(activeSession.speakingCompletedIds[q.id]);
              return `
                <div class="exam-option" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                  <div>
                    <span class="badge-tag">${escapeHtml(q.part)}</span>
                    <p style="margin-top:6px;"><strong>${escapeHtml(q.question)}</strong></p>
                  </div>
                  <button type="button" class="btn ${done ? 'btn-primary' : 'btn-secondary'}" data-mock-spk-done="${escapeHtml(q.id)}">
                    ${done ? '✓ Sudah Dijawab' : 'Tandai Dijawab'}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        ${cue ? `
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header">
              <div>
                <span class="badge-tag">Part 2 — Individual Long Turn (2 Menit)</span>
                <h4 class="card-title" style="margin-top:6px;">${escapeHtml(cue.topic)}</h4>
              </div>
              <button type="button" class="btn ${activeSession.speakingCompletedIds[cue.id] ? 'btn-primary' : 'btn-secondary'}" data-mock-spk-done="${escapeHtml(cue.id)}">
                ${activeSession.speakingCompletedIds[cue.id] ? '✓ Cue Card Selesai' : 'Tandai Selesai'}
              </button>
            </div>
            <ul style="padding-left:20px;display:grid;gap:4px;">
              ${(cue.bullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join('')}
            </ul>
          </div>
        ` : ''}

        <div class="card">
          <div class="card-header">
            <h4 class="card-title">Self-Assessment Rubrik Speaking</h4>
            <span class="band-pill">Estimasi Speaking: Band ${avgBand(Object.values(activeSession.speakingSelfScores)).toFixed(1)}</span>
          </div>
          <div style="display:grid;gap:10px;">
            ${criteria.map(c => `
              <div class="rubric-band-row">
                <div>
                  <strong>${escapeHtml(c.name)}</strong>
                  <div style="font-size:0.84rem;color:var(--color-text-muted);">${escapeHtml(c.focusId || '')}</div>
                </div>
                <select data-mock-scrit="${escapeHtml(c.key)}">
                  ${BAND_OPTIONS.map(b => `<option value="${b}" ${activeSession.speakingSelfScores[c.key] === b ? 'selected' : ''}>Band ${b}</option>`).join('')}
                </select>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="card mock-exam-topbar" style="margin-bottom:16px;position:sticky;top:calc(var(--topbar-height) + 6px);z-index:20;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <span class="badge-tag">${escapeHtml(pkg.track)} Simulation</span>
            <h2 class="card-title" style="margin-top:4px;">${escapeHtml(pkg.title)}</h2>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="pill-badge" style="font-size:0.95rem;">⏱️ <strong id="mock-exam-timer">${formatCountdown(remainingSeconds)}</strong></span>
            <button id="mock-abort-btn" class="btn btn-secondary" type="button" style="min-height:40px;padding:7px 12px;">Keluar</button>
          </div>
        </div>

        <div class="mock-stepper" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:12px;">
          ${steps.map((st, idx) => `
            <button type="button" class="btn ${idx === stepIndex ? 'btn-primary' : 'btn-secondary'}" data-mock-step="${idx}" style="min-height:40px;padding:8px 10px;font-size:0.85rem;">
              ${st.label}
            </button>
          `).join('')}
        </div>
      </div>

      ${bodyHtml}

      <div class="card" style="margin-top:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <button id="mock-prev-step" class="btn btn-secondary" type="button" ${stepIndex === 0 ? 'disabled' : ''}>← Bagian Sebelumnya</button>
        ${stepIndex < 3
          ? `<button id="mock-next-step" class="btn btn-primary" type="button">Lanjut ke ${steps[stepIndex + 1].label} →</button>`
          : `<button id="mock-finish-exam" class="btn btn-primary" type="button">🏁 Selesaikan & Hitung Skor IELTS</button>`}
      </div>
    `;

    // Bind Step Navigation
    container.querySelectorAll('[data-mock-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        ttsState = 'idle';
        activeSession.stepIndex = Number(btn.getAttribute('data-mock-step'));
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.getElementById('mock-prev-step')?.addEventListener('click', () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      ttsState = 'idle';
      activeSession.stepIndex = Math.max(0, activeSession.stepIndex - 1);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('mock-next-step')?.addEventListener('click', () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      ttsState = 'idle';
      activeSession.stepIndex = Math.min(3, activeSession.stepIndex + 1);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('mock-finish-exam')?.addEventListener('click', () => {
      finalizeMockExam();
    });

    document.getElementById('mock-abort-btn')?.addEventListener('click', () => {
      openModal('Batalkan Simulasi Ujian?', `
        <p style="margin-bottom:14px;">Progres sesi simulasi yang sedang berjalan tidak akan disimpan jika Anda keluar sekarang.</p>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button id="confirm-stay-mock" class="btn btn-secondary" type="button">Lanjutkan Ujian</button>
          <button id="confirm-exit-mock" class="btn btn-primary" type="button" style="background:var(--color-danger);">Ya, Keluar</button>
        </div>
      `);
      document.getElementById('confirm-stay-mock')?.addEventListener('click', closeModal);
      document.getElementById('confirm-exit-mock')?.addEventListener('click', () => {
        closeModal();
        stopMediaAndTimers();
        activeSession = null;
        render();
      });
    });

    // Bind Listening Controls
    container.querySelectorAll('[data-mock-tts-play]').forEach(btn => {
      btn.addEventListener('click', () => {
        const setId = btn.getAttribute('data-mock-tts-play');
        const set = content.listeningSets.find(s => s.id === setId);
        if (!set || !('speechSynthesis' in window)) {
          showToast('Narasi suara tidak tersedia pada peramban ini.', 'error');
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(set.transcript);
        utter.lang = 'en-GB';
        utter.rate = 0.95;
        utter.onstart = () => {
          ttsState = 'playing';
          activeSession.listeningPlayedCount[setId] = (activeSession.listeningPlayedCount[setId] || 0) + 1;
        };
        utter.onend = () => { ttsState = 'idle'; };
        window.speechSynthesis.speak(utter);
        showToast(`Memutar audio ${set.section}...`, 'info');
      });
    });

    container.querySelectorAll('[data-mock-tts-stop]').forEach(btn => {
      btn.addEventListener('click', () => {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        ttsState = 'idle';
      });
    });

    container.querySelectorAll('[data-mock-lans]').forEach(radio => {
      radio.addEventListener('change', e => {
        activeSession.listeningAnswers[e.target.getAttribute('data-mock-lans')] = e.target.value;
      });
    });

    // Bind Reading Controls
    container.querySelectorAll('[data-mock-rpassage]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeSession.activeReadingIdx = Number(btn.getAttribute('data-mock-rpassage'));
        render();
      });
    });

    container.querySelectorAll('[data-mock-rans]').forEach(radio => {
      radio.addEventListener('change', e => {
        activeSession.readingAnswers[e.target.getAttribute('data-mock-rans')] = e.target.value;
      });
    });

    // Bind Writing Controls
    container.querySelectorAll('[data-mock-wdraft]').forEach(ta => {
      ta.addEventListener('input', e => {
        const taskId = e.target.getAttribute('data-mock-wdraft');
        activeSession.writingDrafts[taskId] = e.target.value;
        const taskObj = content.writingTasks.find(t => t.id === taskId);
        const badge = document.getElementById(`mock-wc-${taskId}`);
        if (badge && taskObj) {
          badge.textContent = `${countWords(e.target.value)} / ${taskObj.minWords} kata`;
        }
      });
    });

    container.querySelectorAll('[data-mock-wcrit]').forEach(sel => {
      sel.addEventListener('change', e => {
        const [taskId, critKey] = e.target.getAttribute('data-mock-wcrit').split('::');
        activeSession.writingSelfScores[taskId][critKey] = e.target.value;
      });
    });

    // Bind Speaking Controls
    document.getElementById('mock-spk-rec-start')?.addEventListener('click', async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Peramban tidak mendukung perekaman mikrofon.', 'error');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const chunks = [];
        activeSpeakingRecorder = new MediaRecorder(stream);
        activeSpeakingRecorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
        activeSpeakingRecorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'audio/webm' });
          if (activeSession?.speakingAudioUrls?.latest) {
            URL.revokeObjectURL(activeSession.speakingAudioUrls.latest);
          }
          if (activeSession) {
            activeSession.speakingAudioUrls.latest = URL.createObjectURL(blob);
          }
          stream.getTracks().forEach(t => t.stop());
          speakingRecording = false;
          render();
        };
        activeSpeakingRecorder.start();
        speakingRecording = true;
        render();
      } catch {
        showToast('Izin mikrofon ditolak atau tidak tersedia.', 'error');
      }
    });

    document.getElementById('mock-spk-rec-stop')?.addEventListener('click', () => {
      if (activeSpeakingRecorder && speakingRecording) {
        activeSpeakingRecorder.stop();
      }
    });

    container.querySelectorAll('[data-mock-spk-done]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qId = btn.getAttribute('data-mock-spk-done');
        activeSession.speakingCompletedIds[qId] = !activeSession.speakingCompletedIds[qId];
        render();
      });
    });

    container.querySelectorAll('[data-mock-scrit]').forEach(sel => {
      sel.addEventListener('change', e => {
        const key = e.target.getAttribute('data-mock-scrit');
        activeSession.speakingSelfScores[key] = e.target.value;
        render();
      });
    });
  }

  function renderLobbyView() {
    const history = store.getState().progress.mockResults || [];
    const filteredPackages = packages.filter(pkg => trackFilter === 'ALL' || pkg.track === trackFilter);

    const bestBand = history.length
      ? Math.max(...history.map(h => Number(h.estimatedBand || 0))).toFixed(1)
      : '-';

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Mock Test Center — Simulasi Ujian IELTS Lengkap</h2>
            <p style="font-size:0.94rem;color:var(--color-text-muted);margin-top:4px;">
              Uji kesiapan Anda melalui simulasi 4 bagian terintegrasi (<strong>Listening → Reading → Writing → Speaking</strong>) lengkap dengan timer hitung mundur dan kalkulasi Band IELTS otomatis.
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <span class="pill-badge">🎯 Terbaik: <strong>Band ${bestBand}</strong></span>
            <span class="pill-badge">📋 Riwayat: <strong>${history.length}x</strong></span>
          </div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
          ${['ALL', 'Academic', 'General Training'].map(tr => `
            <button type="button" class="btn ${trackFilter === tr ? 'btn-primary' : 'btn-secondary'}" data-mock-filter="${tr}" style="min-height:38px;padding:6px 14px;font-size:0.86rem;">
              ${tr === 'ALL' ? 'Semua Jalur' : tr}
            </button>
          `).join('')}
        </div>

        <div style="display:grid;gap:14px;">
          ${filteredPackages.map(pkg => {
            const content = resolvePackageContent(pkg);
            const lisQCount = content.listeningSets.reduce((sum, s) => sum + (s.questions?.length || 0), 0);
            const readQCount = content.readingPassages.reduce((sum, p) => sum + (p.questions?.length || 0), 0);
            const pastAttempts = history.filter(h => h.id === pkg.id);
            const lastAttempt = pastAttempts[0];

            return `
              <div class="card" style="padding:16px;background:var(--color-surface-alt);">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;">
                  <div style="flex:1;min-width:240px;">
                    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:6px;">
                      <span class="badge-tag">${escapeHtml(pkg.track)}</span>
                      <span class="badge-tag">⏱️ ${pkg.durationMinutes} Menit</span>
                      ${lastAttempt ? `<span class="band-pill">Skor Terakhir: Band ${Number(lastAttempt.estimatedBand).toFixed(1)}</span>` : ''}
                    </div>
                    <strong style="font-size:1.05rem;display:block;margin-bottom:4px;">${escapeHtml(pkg.title)}</strong>
                    <p style="font-size:0.9rem;color:var(--color-text-muted);margin-bottom:10px;">${escapeHtml(pkg.description)}</p>
                    <div style="display:flex;flex-wrap:wrap;gap:8px;font-size:0.82rem;color:var(--color-text-muted);">
                      <span>🎧 ${content.listeningSets.length} Set (${lisQCount} soal)</span>
                      <span>•</span>
                      <span>📖 ${content.readingPassages.length} Passage (${readQCount} soal)</span>
                      <span>•</span>
                      <span>✍️ ${content.writingTasks.length} Writing Task</span>
                      <span>•</span>
                      <span>🎙️ ${content.speakingQuestions.length + (content.cueCard ? 1 : 0)} Prompt Speaking</span>
                    </div>
                  </div>
                  <button class="btn btn-primary" type="button" data-start-mock="${escapeHtml(pkg.id)}">
                    🚀 Mulai Simulasi Ujian
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Riwayat Hasil Mock Test (${history.length})</h3>
          ${history.length ? `<button id="clear-mock-history-btn" class="btn btn-secondary" type="button" style="min-height:38px;padding:6px 12px;font-size:0.84rem;">🗑️ Hapus Riwayat Mock</button>` : ''}
        </div>
        ${history.length ? `
          <div style="display:grid;gap:10px;margin-top:8px;">
            ${history.map((item, idx) => {
              const dateStr = item.completedAt
                ? new Date(item.completedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                : '';
              const hasBreakdown = item.listeningScore && item.readingScore && item.writingScore && item.speakingScore;
              return `
                <div class="exam-option" style="padding:14px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                    <div>
                      <strong>${escapeHtml(item.title)}</strong>
                      <div style="font-size:0.84rem;color:var(--color-text-muted);margin-top:2px;">
                        ${dateStr ? `${dateStr} • ` : ''}Objektif: ${item.correct}/${item.total} benar
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;">
                      <span class="band-pill">Overall Band ${Number(item.estimatedBand).toFixed(1)}</span>
                      ${hasBreakdown ? `<button type="button" class="btn btn-secondary" data-view-mock-detail="${idx}" style="min-height:36px;padding:5px 10px;font-size:0.82rem;">Rincian</button>` : ''}
                    </div>
                  </div>
                  ${hasBreakdown ? `
                    <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;padding-top:8px;border-top:1px solid var(--color-border);font-size:0.85rem;">
                      <span>🎧 L: <strong>${Number(item.listeningScore.band).toFixed(1)}</strong></span>
                      <span>📖 R: <strong>${Number(item.readingScore.band).toFixed(1)}</strong></span>
                      <span>✍️ W: <strong>${Number(item.writingScore.band).toFixed(1)}</strong></span>
                      <span>🎙️ S: <strong>${Number(item.speakingScore.band).toFixed(1)}</strong></span>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        ` : `<p style="color:var(--color-text-muted);margin-top:6px;">Belum ada riwayat mock test. Pilih salah satu paket di atas untuk memulai simulasi.</p>`}
      </div>
    `;

    container.querySelectorAll('[data-mock-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        trackFilter = btn.getAttribute('data-mock-filter');
        render();
      });
    });

    container.querySelectorAll('[data-start-mock]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pkgId = btn.getAttribute('data-start-mock');
        const pkg = packages.find(p => p.id === pkgId);
        if (pkg) startExamSession(pkg);
      });
    });

    container.querySelectorAll('[data-view-mock-detail]').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = history[Number(btn.getAttribute('data-view-mock-detail'))];
        if (!item) return;
        openModal(`Rincian Skor — ${item.title}`, `
          <div style="display:grid;gap:10px;">
            <div class="rubric-band-row"><span>🎧 Listening (${item.listeningScore.correct}/${item.listeningScore.total})</span><strong>Band ${Number(item.listeningScore.band).toFixed(1)}</strong></div>
            <div class="rubric-band-row"><span>📖 Reading (${item.readingScore.correct}/${item.readingScore.total})</span><strong>Band ${Number(item.readingScore.band).toFixed(1)}</strong></div>
            <div class="rubric-band-row"><span>✍️ Writing</span><strong>Band ${Number(item.writingScore.band).toFixed(1)}</strong></div>
            <div class="rubric-band-row"><span>🎙️ Speaking</span><strong>Band ${Number(item.speakingScore.band).toFixed(1)}</strong></div>
            <div class="rubric-band-row" style="background:var(--color-primary-soft);"><span><strong>Overall IELTS Band</strong></span><strong style="color:var(--color-primary);font-size:1.1rem;">Band ${Number(item.estimatedBand).toFixed(1)}</strong></div>
            ${(item.writingScore.tasks || []).map(t => `
              <div style="padding:10px;border:1px solid var(--color-border);border-radius:10px;">
                <strong>${escapeHtml(t.title)}</strong> (${t.words} kata • Band ${Number(t.band).toFixed(1)})
                <p style="font-size:0.88rem;color:var(--color-text-muted);margin-top:6px;white-space:pre-line;">${escapeHtml(t.draft || '(Tidak ada tulisan yang diisi)')}</p>
              </div>
            `).join('')}
          </div>
        `);
      });
    });

    document.getElementById('clear-mock-history-btn')?.addEventListener('click', () => {
      openModal('Hapus Riwayat Mock Test?', `
        <p style="margin-bottom:14px;">Semua catatan hasil simulasi Mock Test akan dihapus, sementara progres materi, kosakata, dan XP Anda tetap aman.</p>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button id="cancel-clear-mock" class="btn btn-secondary" type="button">Batal</button>
          <button id="confirm-clear-mock" class="btn btn-primary" type="button" style="background:var(--color-danger);">Hapus Riwayat</button>
        </div>
      `);
      document.getElementById('cancel-clear-mock')?.addEventListener('click', closeModal);
      document.getElementById('confirm-clear-mock')?.addEventListener('click', () => {
        store.update(s => {
          s.progress.mockResults = [];
        });
        closeModal();
        showToast('Riwayat Mock Test berhasil dihapus.', 'info');
        render();
      });
    });
  }

  function render() {
    if (activeSession) {
      renderExamWorkspace();
    } else if (lastResultReport) {
      renderResultView();
    } else {
      renderLobbyView();
    }
  }

  render();
}
