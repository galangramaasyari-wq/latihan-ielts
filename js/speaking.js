import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { aiAssistant } from './ai-assistant.js';
import { awardXp } from './gamification.js';
import { APP_CONFIG } from './config.js';
import { getAccessToken } from './supabase-sync.js';

let _activeSpeakingCleanup = null;

export function stopSpeakingAudio() {
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch {}
  if (typeof _activeSpeakingCleanup === 'function') {
    try { _activeSpeakingCleanup(); } catch {}
  }
}

export function renderSpeakingView(container, appData) {
  const allItems = [
    ...(appData.speaking || []).map(q => ({
      id: q.id,
      type: q.part || 'Part 1 / Part 3',
      prompt: q.question
    })),
    ...(appData.cueCards || []).map(c => ({
      id: c.id,
      type: 'Part 2 Cue Card',
      prompt: `${c.topic}\n${(c.bullets || []).map(b => `• ${b}`).join('\n')}`
    }))
  ];

  const rubric = appData.speakingRubric || {};
  const criteria = rubric.criteria || [];
  const bandSamples = rubric.bandSamples || [];

  let idx = 0;
  let mediaRecorder = null;
  let chunks = [];
  let audioUrl = null;
  let audioBlob = null;
  let audioMimeType = 'audio/webm';
  let recording = false;

  let recognition = null;
  let isTranscribing = false;
  let transcriptText = '';
  let interimTranscript = '';

  let aiEvaluating = false;
  let aiResult = null;
  let aiError = null;

  // State Latihan Mirroring / Shadowing
  const MIRROR_SAMPLES = [
    // Part 1 — Daily Life & Familiar Topics (12)
    { label: 'Part 1 • Hometown', text: 'I was born and raised in a bustling city, which offers convenient public transport and plenty of green parks to unwind.' },
    { label: 'Part 1 • Daily Routine', text: 'On weekdays, I tend to wake up early so I can organize my priorities before the morning rush begins.' },
    { label: 'Part 1 • Work / Study Environment', text: 'I concentrate far better in a quiet library than in a noisy café, especially when tackling demanding tasks.' },
    { label: 'Part 1 • Commuting', text: 'Most mornings I take the train instead of driving, as it helps me dodge traffic and read along the way.' },
    { label: 'Part 1 • Reading Habits', text: 'In my spare time, I gravitate toward non-fiction books about urban design, history, and everyday psychology.' },
    { label: 'Part 1 • Cooking at Home', text: 'I usually cook simple weekday dinners from scratch, since it feels healthier and saves a considerable amount of money.' },
    { label: 'Part 1 • Weekend Unwinding', text: 'After a hectic week, I recharge by going for a brisk walk outdoors and catching up with close friends over coffee.' },
    { label: 'Part 1 • Weather Preference', text: 'I have a soft spot for crisp, overcast afternoons, because intense tropical heat tends to drain my energy.' },
    { label: 'Part 1 • Learning New Skills', text: 'Lately, I have been brushing up on my public speaking skills by recording short reflections every evening.' },
    { label: 'Part 1 • Music & Focus', text: 'When I need to focus deeply, I put on instrumental acoustic playlists without lyrics so my thoughts stay clear.' },
    { label: 'Part 1 • Technology & Apps', text: 'The apps I rely on most are calendar reminders and spaced-repetition flashcards, which keep my study schedule structured.' },
    { label: 'Part 1 • Online vs In-Store Shopping', text: 'I generally order everyday essentials online for convenience, yet I still prefer trying on clothes in physical shops.' },

    // Part 2 — Cue Card Storytelling & Reflection (12)
    { label: 'Part 2 • Opening Cue Card (Trip)', text: 'I would like to talk about a memorable trip I took last year, which completely changed the way I appreciate local culture.' },
    { label: 'Part 2 • Reflection (Unforgettable)', text: 'Looking back, what made the experience truly unforgettable was not just the scenery, but the warmth of the people I met.' },
    { label: 'Part 2 • Useful Skill', text: 'One practical skill I picked up recently is time-blocking, which transformed how I balance deep work with personal rest.' },
    { label: 'Part 2 • Memorable Book', text: 'What struck me most about that book was how clearly it explained complex habits using relatable real-world stories.' },
    { label: 'Part 2 • Inspiring Mentor', text: 'Rather than handing me easy answers, my former teacher always asked sharp questions that pushed me to think independently.' },
    { label: 'Part 2 • Public Park', text: 'Tucked away in the heart of the neighborhood, the park serves as a peaceful sanctuary where joggers and families gather at dawn.' },
    { label: 'Part 2 • Helpful Advice', text: 'A colleague once advised me to focus on steady daily progress instead of waiting for the perfect moment to begin.' },
    { label: 'Part 2 • Teamwork Challenge', text: 'Although our deadline seemed almost impossible at first, dividing tasks according to each member’s strengths kept us calm and focused.' },
    { label: 'Part 2 • Dream City', text: 'I have always dreamed of visiting Kyoto, primarily to explore its historic wooden temples and walkable riverside lanes.' },
    { label: 'Part 2 • Electronic Device', text: 'My e-reader has quietly become indispensable because it lets me carry an entire library in my bag without straining my eyes.' },
    { label: 'Part 2 • Local Café / Business', text: 'What sets that small neighborhood café apart is not only its freshly roasted coffee, but the genuine care the owners show regular guests.' },
    { label: 'Part 2 • Positive Lifestyle Change', text: 'Ever since I started putting my phone away an hour before bed, my sleep quality and morning focus have improved noticeably.' },

    // Part 3 — Abstract Discussion, Analysis & Concession (12)
    { label: 'Part 3 • Balanced Opinion', text: 'While technology has undoubtedly accelerated productivity, it also blurs the boundary between work and personal life.' },
    { label: 'Part 3 • Concession', text: 'Admittedly, the initial cost can be quite high; nevertheless, the long-term environmental benefits far outweigh the expense.' },
    { label: 'Part 3 • Cause & Effect (Urbanization)', text: 'Rapid urbanization often strains local housing and transit networks, forcing municipalities to rethink how cities expand.' },
    { label: 'Part 3 • AI & Education', text: 'Artificial intelligence can personalize language drills effectively, yet human teachers remain irreplaceable for empathy and nuanced feedback.' },
    { label: 'Part 3 • Environment Responsibility', text: 'Although individual consumers should curb single-use plastics, meaningful change requires stricter regulations on corporate packaging.' },
    { label: 'Part 3 • Public vs Private Transport', text: 'Expanding high-capacity rail networks tends to ease congestion far more sustainably than widening highways for private cars.' },
    { label: 'Part 3 • Work-Life Balance', text: 'Modern employees enjoy greater scheduling flexibility than earlier generations, though constant digital connectivity makes it harder to switch off.' },
    { label: 'Part 3 • Tourism & Heritage', text: 'Sustainable tourism should generate reliable income for local communities without eroding the cultural traditions that attract visitors.' },
    { label: 'Part 3 • Standardized Exams', text: 'Standardized tests offer an objective benchmark across regions, yet they rarely capture creativity, collaboration, or practical resilience.' },
    { label: 'Part 3 • Digital Media Literacy', text: 'In an era of rapid online headlines, teaching critical media literacy in schools is just as vital as traditional reading skills.' },
    { label: 'Part 3 • Four-Day Workweek', text: 'Trials suggest that a shorter workweek can maintain output while boosting morale, provided workflows are streamlined effectively.' },
    { label: 'Part 3 • Aging Populations', text: 'As life expectancy climbs, governments will need to invest in preventive healthcare and flexible lifelong learning to keep society thriving.' }
  ];
  let mirrorText = MIRROR_SAMPLES[0].text;
  let mirrorLang = 'en-GB';
  let mirrorRate = 0.9;
  let mirrorRecording = false;
  let mirrorRecorder = null;
  let mirrorChunks = [];
  let mirrorAudioUrl = null;
  let mirrorTranscript = '';
  let mirrorRecObj = null;
  let mirrorListening = false;

  _activeSpeakingCleanup = () => {
    try {
      if (mirrorRecorder && mirrorRecording) mirrorRecorder.stop();
    } catch {}
    mirrorRecording = false;
    try {
      if (mirrorRecObj && mirrorListening) mirrorRecObj.stop();
    } catch {}
    mirrorListening = false;
    try {
      if (mediaRecorder && recording) mediaRecorder.stop();
    } catch {}
    recording = false;
    try {
      if (recognition && isTranscribing) recognition.stop();
    } catch {}
    isTranscribing = false;
  };

  function computeMirrorMatch(target, spoken) {
    const tokenize = t => String(t || '').toLowerCase().replace(/[^a-z0-9\s']/g, ' ').split(/\s+/).filter(Boolean);
    const tWords = tokenize(target);
    const sWords = tokenize(spoken);
    if (!tWords.length) return { pct: 0, html: '' };
    // Ordered LCS matching so word order and repeated counts both matter
    const m = tWords.length, n = sWords.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = tWords[i] === sWords[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const matched = new Array(m).fill(false);
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (tWords[i] === sWords[j]) {
        matched[i] = true;
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        i += 1;
      } else {
        j += 1;
      }
    }
    let hit = 0;
    const html = tWords.map((w, idx) => {
      if (matched[idx]) {
        hit += 1;
        return `<span style="background:#dcfce7;color:#166534;padding:1px 5px;border-radius:5px;margin:2px;display:inline-block;">${escapeHtml(w)}</span>`;
      }
      return `<span style="background:#fee2e2;color:#991b1b;padding:1px 5px;border-radius:5px;margin:2px;display:inline-block;text-decoration:underline dotted;">${escapeHtml(w)}</span>`;
    }).join(' ');
    return { pct: Math.round((hit / m) * 100), html };
  }

  function splitSentences(text) {
    return String(text || '')
      .split(/(?<=[.!?])\s+/)
      .map(part => part.trim())
      .filter(Boolean);
  }

  function renderMirrorCard() {
    const match = mirrorTranscript.trim() ? computeMirrorMatch(mirrorText, mirrorTranscript) : null;
    return `
      <div class="card" style="margin-top:16px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">🪞 Latihan Mirroring / Shadowing</h3>
            <p style="font-size:0.84rem;color:var(--color-text-muted);margin:2px 0 0;">Dengarkan contoh kalimat, lalu tirukan ritme dan intonasinya dengan suaramu sendiri.</p>
          </div>
          <span class="badge-tag">${(() => {
            const idx = MIRROR_SAMPLES.findIndex(m => m.text === mirrorText);
            return idx >= 0 ? `${idx + 1}/${MIRROR_SAMPLES.length}` : 'Kustom';
          })()}</span>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;align-items:center;">
          <select id="mirror-sample-select" aria-label="Pilih contoh kalimat shadowing" style="flex:1;min-width:200px;">
            ${MIRROR_SAMPLES.map((m, i) => `<option value="${i}" ${mirrorText === m.text ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}
            <option value="custom" ${!MIRROR_SAMPLES.some(m => m.text === mirrorText) ? 'selected' : ''}>Teks Kustom</option>
          </select>
          <select id="mirror-lang-select" aria-label="Pilih aksen contoh">
            <option value="en-GB" ${mirrorLang === 'en-GB' ? 'selected' : ''}>🇬🇧 British</option>
            <option value="en-US" ${mirrorLang === 'en-US' ? 'selected' : ''}>🇺🇸 American</option>
          </select>
          <select id="mirror-rate-select" aria-label="Kecepatan baca">
            ${[0.75, 0.9, 1.0, 1.15].map(r => `<option value="${r}" ${mirrorRate === r ? 'selected' : ''}>${r}x</option>`).join('')}
          </select>
          <button id="mirror-next-btn" class="btn btn-primary" type="button" style="white-space:nowrap;">Lanjut ➡️</button>
        </div>

        <textarea id="mirror-target-input" rows="3" placeholder="Ketik atau tempel kalimat bahasa Inggris yang ingin kamu tirukan..." style="width:100%;margin-bottom:10px;">${escapeHtml(mirrorText)}</textarea>
        ${(() => {
          const chunks = splitSentences(mirrorText);
          if (chunks.length < 2) return '';
          return `
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;font-size:0.8rem;">
              <span style="color:var(--color-text-muted);">Putar per kalimat:</span>
              ${chunks.map((c, ci) => `<button type="button" class="btn btn-secondary" data-mirror-chunk="${ci}" style="min-height:30px;padding:3px 10px;font-size:0.78rem;">🔊 Kalimat ${ci + 1}</button>`).join('')}
            </div>
          `;
        })()}

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <button id="mirror-play-btn" class="btn btn-primary" type="button">▶ Putar Contoh</button>
          <button id="mirror-stop-tts-btn" class="btn btn-secondary" type="button">⏹ Stop Audio</button>
          <button id="mirror-rec-btn" class="btn ${mirrorRecording ? 'btn-danger' : 'btn-secondary'}" type="button">
            ${mirrorRecording ? '⏹ Stop Rekam' : '🎙️ Rekam Tiruan Saya'}
          </button>
          <button id="mirror-stt-btn" class="btn btn-secondary" type="button">
            ${mirrorListening ? '⏹ Stop Deteksi Teks' : '📝 Cek Kemiripan Kata'}
          </button>
          ${mirrorAudioUrl ? `<button id="mirror-del-audio-btn" class="btn btn-secondary" type="button">🗑️ Hapus Rekaman</button>` : ''}
        </div>

        ${mirrorAudioUrl ? `
          <div style="margin-bottom:12px;padding:10px;border-radius:10px;background:var(--color-surface-alt);">
            <div style="font-size:0.82rem;color:var(--color-text-muted);margin-bottom:6px;">Rekaman tiruanmu (putar untuk membandingkan dengan contoh):</div>
            <audio controls src="${mirrorAudioUrl}" style="width:100%;"></audio>
          </div>
        ` : ''}

        ${mirrorTranscript ? `
          <div style="padding:10px 12px;border-radius:10px;background:var(--color-surface-alt);display:grid;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.86rem;">
              <strong>Hasil Pencocokan Kata</strong>
              <span class="band-pill" style="font-size:0.8rem;">Cocok: ${match.pct}%</span>
            </div>
            <div style="font-size:0.88rem;line-height:1.9;">${match.html}</div>
            <small style="color:var(--color-text-muted);font-size:0.76rem;">Catatan: pencocokan teks berasal dari pengenalan suara browser untuk latihan kelancaran, bukan penilaian fonetik/aksen resmi.</small>
          </div>
        ` : ''}
      </div>
    `;
  }

  function bindMirrorEvents() {
    document.getElementById('mirror-sample-select')?.addEventListener('change', e => {
      if (e.target.value !== 'custom') {
        mirrorText = MIRROR_SAMPLES[Number(e.target.value)].text;
        mirrorTranscript = '';
        render();
      }
    });
    document.getElementById('mirror-next-btn')?.addEventListener('click', () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      if (mirrorListening && typeof mirrorRecognition !== 'undefined' && mirrorRecognition) {
        try { mirrorRecognition.stop(); } catch {}
        mirrorListening = false;
      }
      if (mirrorRecording && typeof mirrorRecorder !== 'undefined' && mirrorRecorder) {
        try { mirrorRecorder.stop(); } catch {}
        mirrorRecording = false;
      }
      const curIdx = MIRROR_SAMPLES.findIndex(m => m.text === mirrorText);
      const nextIdx = curIdx >= 0 ? (curIdx + 1) % MIRROR_SAMPLES.length : 0;
      mirrorText = MIRROR_SAMPLES[nextIdx].text;
      mirrorTranscript = '';
      render();
    });
    document.getElementById('mirror-lang-select')?.addEventListener('change', e => { mirrorLang = e.target.value; });
    document.getElementById('mirror-rate-select')?.addEventListener('change', e => { mirrorRate = Number(e.target.value); });
    document.getElementById('mirror-target-input')?.addEventListener('input', e => {
      mirrorText = e.target.value;
      const sel = document.getElementById('mirror-sample-select');
      if (sel && !MIRROR_SAMPLES.some(m => m.text === mirrorText)) {
        sel.value = 'custom';
      }
    });
    container.querySelectorAll('[data-mirror-chunk]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ci = Number(btn.getAttribute('data-mirror-chunk'));
        const chunks = splitSentences(mirrorText);
        if (!chunks[ci] || !('speechSynthesis' in window)) return;
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(chunks[ci]);
        u.lang = mirrorLang;
        u.rate = mirrorRate;
        window.speechSynthesis.speak(u);
      });
    });

    document.getElementById('mirror-play-btn')?.addEventListener('click', () => {
      if (!('speechSynthesis' in window)) { showToast('Browser tidak mendukung suara contoh (TTS).', 'error'); return; }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(mirrorText.trim());
      u.lang = mirrorLang;
      u.rate = mirrorRate;
      window.speechSynthesis.speak(u);
    });

    document.getElementById('mirror-stop-tts-btn')?.addEventListener('click', () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    });

    document.getElementById('mirror-del-audio-btn')?.addEventListener('click', () => {
      if (mirrorAudioUrl) { URL.revokeObjectURL(mirrorAudioUrl); mirrorAudioUrl = null; }
      showToast('Rekaman mirroring dihapus.', 'info');
      render();
    });

    document.getElementById('mirror-rec-btn')?.addEventListener('click', async () => {
      if (mirrorRecording) {
        try { mirrorRecorder?.stop(); } catch {}
        mirrorRecording = false;
        return;
      }
      try {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mirrorChunks = [];
        mirrorRecorder = new MediaRecorder(stream);
        mirrorRecorder.ondataavailable = ev => { if (ev.data.size > 0) mirrorChunks.push(ev.data); };
        mirrorRecorder.onstop = () => {
          stream.getTracks().forEach(t => t.stop());
          const blob = new Blob(mirrorChunks, { type: mirrorRecorder.mimeType || 'audio/webm' });
          if (mirrorAudioUrl) URL.revokeObjectURL(mirrorAudioUrl);
          mirrorAudioUrl = URL.createObjectURL(blob);
          mirrorRecording = false;
          render();
        };
        mirrorRecorder.start();
        mirrorRecording = true;
        render();
      } catch {
        showToast('Izin mikrofon ditolak atau tidak tersedia.', 'error');
      }
    });

    document.getElementById('mirror-stt-btn')?.addEventListener('click', () => {
      if (mirrorListening) {
        try { mirrorRecObj?.stop(); } catch {}
        mirrorListening = false;
        render();
        return;
      }
      const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Ctor) {
        showToast('Browser ini belum mendukung deteksi teks otomatis. Gunakan Chrome/Edge.', 'warning');
        return;
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      mirrorTranscript = '';
      mirrorRecObj = new Ctor();
      mirrorRecObj.lang = mirrorLang;
      mirrorRecObj.continuous = true;
      mirrorRecObj.interimResults = true;
      mirrorRecObj.onresult = ev => {
        let out = '';
        for (let i = 0; i < ev.results.length; i++) out += ev.results[i][0].transcript + ' ';
        mirrorTranscript = out.trim();
      };
      mirrorRecObj.onend = () => {
        mirrorListening = false;
        render();
      };
      mirrorRecObj.onerror = () => {
        mirrorListening = false;
        showToast('Deteksi teks berhenti atau izin mikrofon ditolak.', 'warning');
        render();
      };
      try {
        mirrorRecObj.start();
        mirrorListening = true;
        showToast('Silakan ucapkan kalimat contoh sekarang...', 'info');
        render();
      } catch {
        mirrorListening = false;
      }
    });
  }

  function loadSavedAssessment(itemId) {
    const saved = store.getState().progress.speakingAssessments?.[itemId];
    if (saved) {
      transcriptText = saved.transcript || '';
      aiResult = saved.aiEvaluation || null;
    } else {
      transcriptText = '';
      aiResult = null;
    }
    interimTranscript = '';
    aiError = null;
  }

  if (allItems.length) {
    loadSavedAssessment(allItems[0].id);
  }

  function startSpeechRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;
    try {
      recognition = new SpeechRec();
      recognition.lang = 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = event => {
        let finalSeg = '';
        let interimSeg = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalSeg += res[0].transcript + ' ';
          } else {
            interimSeg += res[0].transcript;
          }
        }
        if (finalSeg) {
          transcriptText = (transcriptText + ' ' + finalSeg).replace(/\s+/g, ' ').trim();
          const ta = document.getElementById('spk-transcript-input');
          if (ta) ta.value = transcriptText;
        }
        interimTranscript = interimSeg;
        const interimEl = document.getElementById('spk-interim-live');
        if (interimEl) {
          interimEl.textContent = interimTranscript ? `Sedang mendengarkan: "${interimTranscript}"` : '';
        }
      };

      recognition.onerror = () => {
        isTranscribing = false;
      };

      recognition.onend = () => {
        if (recording && recognition) {
          try { recognition.start(); } catch {}
        } else {
          isTranscribing = false;
        }
      };

      recognition.start();
      isTranscribing = true;
    } catch {
      isTranscribing = false;
    }
  }

  function stopSpeechRecognition() {
    isTranscribing = false;
    interimTranscript = '';
    if (recognition) {
      try { recognition.stop(); } catch {}
      recognition = null;
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result || '';
        const base64 = String(res).split(',')[1] || '';
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function formatAiFeedbackHtml(text) {
    let html = escapeHtml(text || '');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/^[\-\*]\s+(.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>\n?)+/g, m => `<ul style="padding-left:18px;margin:6px 0;display:grid;gap:4px;">${m}</ul>`);
    html = html.replace(/\n{2,}/g, '</p><p style="margin-top:8px;">').replace(/\n/g, '<br/>');
    return `<p>${html}</p>`;
  }

  async function evaluateWithAI(item) {
    const aiCfg = store.getState().ai || {};
    const useProxy = Boolean(APP_CONFIG.USE_GEMINI_PROXY) && !aiCfg.apiKey;
    if (!useProxy && !aiCfg.apiKey) {
      aiAssistant.openDrawer();
      aiAssistant.toggleSettings(true);
      showToast('Masukkan Gemini API Key terlebih dahulu untuk penilaian AI.', 'warning');
      return;
    }

    const cleanTranscript = (document.getElementById('spk-transcript-input')?.value || transcriptText).trim();
    transcriptText = cleanTranscript;

    if (!audioBlob && !cleanTranscript) {
      showToast('Rekam suara Anda atau isi transkrip jawaban terlebih dahulu sebelum menilai.', 'warning');
      return;
    }

    aiEvaluating = true;
    aiError = null;
    render();

    const modelId = aiAssistant.getEffectiveModel();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;

    const hasAudio = Boolean(audioBlob);
    const wordCount = cleanTranscript ? cleanTranscript.split(/\s+/).length : 0;
    const promptText = [
      'Anda adalah Penguji Resmi IELTS Speaking yang KETAT, OBJEKTIF, dan TIDAK MEMANJAKAN kandidat. Tugas Anda adalah memberi skor yang JUJUR dan REALISTIS sesuai band descriptor resmi IELTS—JANGAN menaikkan nilai demi kesopanan atau motivasi.',
      'ATURAN PENILAIAN KETAT (WAJIB DIPATUHI):\n'
      + '1. Jangan memanjakan atau memberi skor aman/tengah (seperti 6.0–6.5) bila kemampuan kandidat jelas masih kurang.\n'
      + '2. Band 2.0–3.5: jawaban sangat pendek/tidak lengkap (<15 kata atau hanya 1 kalimat sangat sederhana), tidak menjawab prompt, atau banyak campur Bahasa Indonesia.\n'
      + '3. Band 4.0–4.5: jawaban singkat, sangat sering berhenti/filler (um, uh, er), kesalahan grammar dasar yang sering muncul, dan kosakata sangat terbatas/berulang.\n'
      + '4. Band 5.0–5.5: ide bisa dipahami tetapi masih kaku, kurang elaborasi, ada kesalahan grammar yang cukup sering (tenses, subject-verb, preposisi), dan kosakata sederhana.\n'
      + '5. Band 6.0–6.5: cukup panjang dan relevan, namun masih terdapat beberapa kesalahan grammar/pilihan kata dan pengembangan ide belum sepenuhnya dalam.\n'
      + '6. Band 7.0+: HANYA diberikan jika jawaban lancar, berkembang baik, menggunakan kalimat kompleks yang mayoritas akurat, dan kosakata idiomatik/presisi.\n'
      + '7. Tunjukkan secara spesifik kesalahan nyata (kutip frasa yang salah lalu perbaiki), bukan pujian umum.',
      `Bagian Ujian: ${item.type}`,
      `Pertanyaan / Cue Card:\n${item.prompt}`,
      `Mode Input: ${hasAudio ? 'Audio rekaman dilampirkan' : 'HANYA TEKS (tanpa audio)'}${cleanTranscript ? ` • Jumlah kata transkrip: ${wordCount} kata` : ''}`,
      cleanTranscript
        ? `Transkrip Jawaban Kandidat:\n"${cleanTranscript}"`
        : 'Catatan: Kandidat mengirimkan rekaman audio langsung. Dengarkan jeda, ragu-ragu, pelafalan, intonasi, dan kejelasan ucapan secara jujur.',
      hasAudio
        ? 'Karena audio dilampirkan, nilai Pronunciation secara objektif berdasarkan kejelasan bunyi, word stress, dan intonasi yang benar-benar terdengar.'
        : 'PENTING: Karena TIDAK ADA audio yang dilampirkan, isi pronunciation.band dengan "N/A" dan jelaskan bahwa pelafalan tidak bisa dinilai dari teks saja. Hitung overallBand dari rata-rata 3 kriteria lain (fluencyCoherence, lexicalResource, grammaticalRange), dibulatkan ke 0.5 terdekat.',
      'Berikan hasil penilaian dalam format JSON valid persis seperti struktur berikut (tanpa markdown code block di luar JSON). Jangan meniru angka tertentu—tentukan skor murni dari kualitas jawaban:',
      `{
  "overallBand": "<string angka 1.0–9.0 kelipatan 0.5>",
  "criteria": {
    "fluencyCoherence": { "band": "<angka 1.0–9.0 atau N/A>", "feedback": "Analisis jujur & tegas (panjang jawaban, alur, jeda, pengulangan) dalam Bahasa Indonesia" },
    "lexicalResource": { "band": "<angka 1.0–9.0>", "feedback": "Analisis jujur variasi & ketepatan kosakata; sebut kata yang lemah/berulang" },
    "grammaticalRange": { "band": "<angka 1.0–9.0>", "feedback": "Analisis jujur grammar; kutip kesalahan nyata jika ada & beri bentuk benarnya" },
    "pronunciation": { "band": "${hasAudio ? '<angka 1.0–9.0>' : 'N/A'}", "feedback": "${hasAudio ? 'Analisis jujur pelafalan, stress, dan intonasi dari audio' : 'Tidak dinilai karena tidak ada rekaman audio yang dikirim.'}" }
  },
  "strengths": ["Kekuatan nyata jika ada (jujur, tidak berlebihan)"],
  "improvements": ["Kelemahan utama 1 + contoh perbaikan konkret", "Kelemahan utama 2 + contoh perbaikan konkret"],
  "sampleUpgrade": "Contoh versi jawaban Band 8.0+ dalam Bahasa Inggris alami sesuai konteks pertanyaan."
}`
    ].join('\n\n');

    const parts = [{ text: promptText }];

    if (audioBlob) {
      try {
        const base64Audio = await blobToBase64(audioBlob);
        if (base64Audio) {
          parts.push({
            inlineData: {
              mimeType: audioMimeType || 'audio/webm',
              data: base64Audio
            }
          });
        }
      } catch {
        // Fallback to transcript-only if audio conversion fails
      }
    }

    try {
      const reqPayload = {
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1400,
          responseMimeType: 'application/json'
        }
      };

      let targetUrl = endpoint;
      let headers = { 'Content-Type': 'application/json', 'x-goog-api-key': aiCfg.apiKey };
      let bodyObj = reqPayload;

      if (useProxy) {
        const accessToken = await getAccessToken();
        if (!accessToken) {
          throw new Error('Silakan login terlebih dahulu untuk menggunakan penilaian AI.');
        }
        targetUrl = APP_CONFIG.GEMINI_PROXY_URL;
        headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        };
        bodyObj = { model: modelId, ...reqPayload };
      }

      const response = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyObj)
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error?.message || `HTTP ${response.status} dari Gemini API`);
      }

      const rawText =
        data?.candidates?.[0]?.content?.parts
          ?.map(p => p.text || '')
          .join('')
          .trim() || '';

      let parsed = null;
      try {
        const cleanedJson = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        parsed = JSON.parse(cleanedJson);
      } catch {
        parsed = {
          overallBand: '-',
          rawFeedback: rawText
        };
      }

      aiResult = {
        ...parsed,
        modelUsed: modelId,
        evaluatedAt: new Date().toLocaleString('id-ID')
      };

      store.update(s => {
        s.progress.speakingAssessments = s.progress.speakingAssessments || {};
        s.progress.speakingAssessments[item.id] = {
          transcript: cleanTranscript,
          estimatedBand: aiResult.overallBand || '-',
          aiEvaluation: aiResult,
          practicedAt: Date.now()
        };
      });

      showToast(`Penilaian AI selesai! Estimasi Band: ${aiResult.overallBand || '-'}`, 'success');
    } catch (err) {
      aiError = err.message || 'Gagal melakukan penilaian dengan AI.';
      showToast('Gagal menilai dengan AI. Periksa koneksi atau coba ulangi.', 'error');
    } finally {
      aiEvaluating = false;
      render();
    }
  }

  function renderAiEvaluationResult() {
    if (aiEvaluating) {
      return `
        <div style="padding:18px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);display:flex;align-items:center;gap:12px;">
          <span style="font-size:1.4rem;">⏳</span>
          <div>
            <strong>AI Examiner sedang menganalisis jawaban Speaking Anda...</strong>
            <div style="font-size:0.85rem;color:var(--color-text-muted);">Mengevaluasi Fluency, Lexical Resource, Grammar, dan Pronunciation sesuai standar IELTS.</div>
          </div>
        </div>
      `;
    }

    if (aiError) {
      return `
        <div style="padding:14px 16px;border-radius:12px;background:var(--color-danger-soft);border:1px solid var(--color-danger);color:var(--color-danger);font-size:0.9rem;">
          <strong>⚠️ Penilaian AI Gagal:</strong> ${escapeHtml(aiError)}
          <div style="margin-top:6px;font-size:0.83rem;">Pastikan Anda sudah login dan layanan AI server aktif (atau isi API Key pribadi di pengaturan <strong>✨ Tanya AI (⚙️)</strong>).</div>
        </div>
      `;
    }

    if (!aiResult) {
      return `
        <div style="padding:14px 16px;border-radius:12px;background:var(--color-surface-alt);border:1px dashed var(--color-border);color:var(--color-text-muted);font-size:0.9rem;">
          Rekam suara Anda (atau ketik/edit transkrip jawaban di atas), lalu klik tombol <strong>✨ Nilai Jawaban dengan AI</strong> untuk mendapatkan skor Band dan umpan balik penguji IELTS secara otomatis.
        </div>
      `;
    }

    if (aiResult.rawFeedback && !aiResult.criteria) {
      return `
        <div style="padding:16px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);font-size:0.92rem;line-height:1.55;">
          ${formatAiFeedbackHtml(aiResult.rawFeedback)}
        </div>
      `;
    }

    const critList = [
      { key: 'fluencyCoherence', label: 'Fluency & Coherence' },
      { key: 'lexicalResource', label: 'Lexical Resource' },
      { key: 'grammaticalRange', label: 'Grammatical Range & Accuracy' },
      { key: 'pronunciation', label: 'Pronunciation' }
    ];

    return `
      <div style="display:grid;gap:14px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:14px 16px;border-radius:12px;background:var(--color-primary-soft);border:1px solid var(--color-primary);">
          <div>
            <div style="font-size:0.82rem;font-weight:700;color:var(--color-primary);text-transform:uppercase;letter-spacing:0.03em;">Hasil Evaluasi IELTS AI Examiner</div>
            <div style="font-size:0.82rem;color:var(--color-text-muted);margin-top:2px;">
              Model: <strong>${escapeHtml(aiResult.modelUsed || aiAssistant.getEffectiveModel())}</strong> • ${escapeHtml(aiResult.evaluatedAt || '')}
            </div>
          </div>
          <span class="band-pill" style="font-size:1rem;padding:7px 14px;">Estimasi Band Latihan: ${escapeHtml(String(aiResult.overallBand || '-'))}</span>
          <small style="display:block;width:100%;color:var(--color-text-muted);font-size:0.78rem;margin-top:4px;">Skor AI adalah estimasi latihan mandiri, bukan skor IELTS resmi. <button type="button" id="speaking-retry-focus-btn" class="btn btn-secondary" style="margin-left:8px;min-height:28px;padding:2px 10px;font-size:0.75rem;">🔁 Ulangi & Perbaiki</button> Pelafalan hanya dinilai bila audio ikut dianalisis.</small>
        </div>

        <div class="rubric-grid">
          ${critList.map(c => {
            const detail = aiResult.criteria?.[c.key] || {};
            return `
              <div class="rubric-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
                  <strong style="font-size:0.94rem;">${escapeHtml(c.label)}</strong>
                  <span class="badge-tag" style="color:var(--color-primary);">Band ${escapeHtml(String(detail.band || '-'))}</span>
                </div>
                <p style="font-size:0.87rem;color:var(--color-text-muted);line-height:1.5;">${escapeHtml(detail.feedback || '-')}</p>
              </div>
            `;
          }).join('')}
        </div>

        ${(Array.isArray(aiResult.strengths) && aiResult.strengths.length) || (Array.isArray(aiResult.improvements) && aiResult.improvements.length) ? `
          <div class="rubric-grid">
            ${Array.isArray(aiResult.strengths) && aiResult.strengths.length ? `
              <div class="rubric-card">
                <h4 style="color:var(--color-accent);margin-bottom:6px;">✅ Kekuatan Jawaban</h4>
                <ul style="padding-left:18px;font-size:0.87rem;display:grid;gap:4px;">
                  ${aiResult.strengths.map(st => `<li>${escapeHtml(st)}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
            ${Array.isArray(aiResult.improvements) && aiResult.improvements.length ? `
              <div class="rubric-card">
                <h4 style="color:var(--color-warning);margin-bottom:6px;">🎯 Fokus Peningkatan</h4>
                <ul style="padding-left:18px;font-size:0.87rem;display:grid;gap:4px;">
                  ${aiResult.improvements.map(imp => `<li>${escapeHtml(imp)}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
          </div>
        ` : ''}

        ${aiResult.sampleUpgrade ? `
          <div class="rubric-card" style="background:var(--color-surface-alt);">
            <h4 style="margin-bottom:6px;">🌟 Contoh Jawaban Band 8.0+ (Model Upgrade)</h4>
            <p style="font-size:0.9rem;font-style:italic;line-height:1.55;">"${escapeHtml(aiResult.sampleUpgrade)}"</p>
            <button type="button" id="spk-use-upgrade-mirror-btn" class="btn btn-secondary" style="margin-top:8px;min-height:34px;padding:4px 12px;font-size:0.8rem;">🪞 Latih Revisi Ini dengan Mirroring</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function render() {
    if (!allItems.length) {
      container.innerHTML = `<div class="card"><p>Data pertanyaan Speaking belum tersedia.</p></div>`;
      return;
    }

    const item = allItems[idx];

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h2 class="card-title">Speaking Studio (${idx + 1}/${allItems.length})</h2>
          <span class="badge-tag">${escapeHtml(item.type)}</span>
        </div>

        <div style="padding:16px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);margin-bottom:16px;white-space:pre-line;">
          <strong>${escapeHtml(item.prompt)}</strong>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <button id="rec-start" class="btn btn-primary" type="button" ${recording ? 'disabled' : ''}>🎙️ Mulai Rekam</button>
          <button id="rec-stop" class="btn btn-secondary" type="button" ${!recording ? 'disabled' : ''}>⏹ Berhenti Rekam</button>
          <button id="spk-ai-eval-btn" class="btn btn-primary" type="button" style="background:linear-gradient(135deg,#2563eb,#0d9488);" ${aiEvaluating || recording ? 'disabled' : ''}>
            ${aiEvaluating ? '⏳ Menilai...' : '✨ Nilai Jawaban dengan AI'}
          </button>
          <button id="spk-done" class="btn btn-secondary" type="button">✅ Tandai Selesai (+15 XP)</button>
        </div>

        ${recording ? `
          <div style="padding:10px 14px;border-radius:10px;background:var(--color-danger-soft);color:var(--color-danger);font-size:0.88rem;font-weight:600;margin-bottom:12px;">
            🔴 Sedang merekam suara Anda... Bicaralah dengan jelas dalam Bahasa Inggris.
            <div id="spk-interim-live" style="font-weight:400;font-style:italic;margin-top:4px;color:var(--color-text);">${escapeHtml(interimTranscript)}</div>
          </div>
        ` : ''}

        ${audioUrl ? `
          <div style="margin-bottom:14px;">
            <small style="display:block;color:var(--color-text-muted);margin-bottom:4px;">Putar ulang rekaman suara Anda:</small>
            <audio controls src="${audioUrl}" style="width:100%;"></audio>
          </div>
        ` : ''}

        <div style="margin-bottom:16px;">
          <label for="spk-transcript-input" style="display:block;font-size:0.88rem;font-weight:600;margin-bottom:6px;">
            📝 Transkrip Jawaban Speaking <span style="font-weight:400;color:var(--color-text-muted);">(Otomatis terisi saat merekam atau dapat diketik/diedit manual)</span>
          </label>
          <textarea
            id="spk-transcript-input"
            rows="3"
            placeholder="Transkrip ucapan Bahasa Inggris Anda akan muncul di sini saat merekam, atau ketik jawaban Anda untuk dinilai oleh AI..."
            style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--color-border);background:var(--color-surface-alt);color:var(--color-text);font-size:0.92rem;line-height:1.5;resize:vertical;"
          >${escapeHtml(transcriptText)}</textarea>
        </div>

        <details style="margin-bottom:16px;">
          <summary style="cursor:pointer;"><strong>📋 Panduan Rubrik Resmi IELTS Speaking & Sample Band</strong></summary>
          <div style="margin-top:12px;">
            <div class="rubric-grid">
              ${criteria.map(c => `
                <div class="rubric-card">
                  <h4>${escapeHtml(c.name)} (${escapeHtml(c.weight || '25%')})</h4>
                  <p style="font-size:0.9rem;margin-bottom:8px;">${escapeHtml(c.focusId || '')}</p>
                  <ul style="padding-left:16px;font-size:0.85rem;color:var(--color-text-muted);display:grid;gap:4px;">
                    ${Object.entries(c.bandDescriptors || {}).map(([b, desc]) => `
                      <li><strong>Band ${escapeHtml(b)}:</strong> ${escapeHtml(desc)}</li>
                    `).join('')}
                  </ul>
                </div>
              `).join('')}
            </div>

            ${bandSamples.length ? `
              <div style="margin-top:14px;display:grid;gap:10px;">
                <strong>Perbandingan Sample Jawaban Speaking Antar-Band:</strong>
                ${bandSamples.map(s => `
                  <div class="rubric-card">
                    <span class="band-pill">${escapeHtml(s.band)}</span>
                    ${s.question ? `<p style="margin-top:8px;font-size:0.9rem;"><strong>Pertanyaan:</strong> ${escapeHtml(s.question)}</p>` : ''}
                    <p style="margin:6px 0;font-style:italic;">"${escapeHtml(s.response)}"</p>
                    <p style="font-size:0.88rem;color:var(--color-text-muted);"><strong>Analisis Penilai:</strong> ${escapeHtml(s.analysis)}</p>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </details>

        <div style="display:flex;justify-content:space-between;">
          <button id="spk-prev" class="btn btn-secondary" type="button">Sebelumnya</button>
          <button id="spk-next" class="btn btn-secondary" type="button">Berikutnya</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">✨ Penilaian Speaking dengan AI</h3>
            <p style="font-size:0.86rem;color:var(--color-text-muted);margin-top:3px;">
              Evaluasi otomatis berbasis rubrik resmi IELTS Speaking menggunakan Gemini AI.
            </p>
          </div>
          <button id="spk-ai-eval-card-btn" class="btn btn-primary" type="button" ${aiEvaluating || recording ? 'disabled' : ''}>
            ${aiEvaluating ? '⏳ Menganalisis...' : aiResult ? '🔄 Nilai Ulang dengan AI' : '✨ Mulai Penilaian AI'}
          </button>
        </div>
        ${renderAiEvaluationResult()}
      </div>
    
      ${renderMirrorCard()}
    `;

    document.getElementById('spk-transcript-input')?.addEventListener('input', e => {
      transcriptText = e.target.value;
    });

    document.getElementById('rec-start')?.addEventListener('click', async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Browser tidak mendukung perekaman audio.', 'error');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        chunks = [];
        const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
        const supportedType = preferredTypes.find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
        mediaRecorder = supportedType ? new MediaRecorder(stream, { mimeType: supportedType }) : new MediaRecorder(stream);
        audioMimeType = mediaRecorder.mimeType || supportedType || 'audio/webm';

        mediaRecorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
        mediaRecorder.onstop = () => {
          const blob = new Blob(chunks, { type: audioMimeType });
          audioBlob = blob;
          if (audioUrl) URL.revokeObjectURL(audioUrl);
          audioUrl = URL.createObjectURL(blob);
          stream.getTracks().forEach(t => t.stop());
          stopSpeechRecognition();
          recording = false;
          render();
        };
        mediaRecorder.start();
        recording = true;
        startSpeechRecognition();
        render();
      } catch {
        showToast('Izin mikrofon ditolak atau tidak tersedia.', 'error');
      }
    });

    document.getElementById('rec-stop')?.addEventListener('click', () => {
      if (mediaRecorder && recording) {
        mediaRecorder.stop();
      }
    });

    document.getElementById('spk-ai-eval-btn')?.addEventListener('click', () => evaluateWithAI(item));
    document.getElementById('spk-ai-eval-card-btn')?.addEventListener('click', () => evaluateWithAI(item));

    document.getElementById('spk-done')?.addEventListener('click', () => {
      const bandScore = aiResult?.overallBand || '-';
      const firstTime = !store.getState().progress.speakingAssessments?.[item.id];
      store.update(s => {
        s.progress.speakingAssessments = s.progress.speakingAssessments || {};
        s.progress.speakingAssessments[item.id] = {
          transcript: transcriptText,
          estimatedBand: bandScore,
          aiEvaluation: aiResult,
          practicedAt: Date.now()
        };
      });
      const gained = firstTime ? awardXp(15) : 0;
      showToast(
        `${aiResult ? `Latihan Speaking (AI Band ${bandScore}) tercatat` : 'Latihan Speaking tercatat'}${gained ? ` (+${gained} XP)` : ' (XP hanya untuk latihan pertama)'}!`,
        'success'
      );
    });

    document.getElementById('spk-prev')?.addEventListener('click', () => {
      if (recording) return;
      idx = (idx - 1 + allItems.length) % allItems.length;
      if (audioUrl) { URL.revokeObjectURL(audioUrl); audioUrl = null; }
      audioBlob = null;
      loadSavedAssessment(allItems[idx].id);
      render();
    });

    document.getElementById('spk-next')?.addEventListener('click', () => {
      if (recording) return;
      idx = (idx + 1) % allItems.length;
      if (audioUrl) { URL.revokeObjectURL(audioUrl); audioUrl = null; }
      audioBlob = null;
      loadSavedAssessment(allItems[idx].id);
      render();
    });
    document.getElementById('spk-use-upgrade-mirror-btn')?.addEventListener('click', () => {
      if (!aiResult?.sampleUpgrade) return;
      mirrorText = String(aiResult.sampleUpgrade).trim();
      mirrorTranscript = '';
      render();
      const target = document.getElementById('mirror-target-input');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.focus();
      }
      showToast('Revisi AI dimuat ke Latihan Mirroring!', 'success');
    });
    bindMirrorEvents();
  }

  document.getElementById('speaking-retry-focus-btn')?.addEventListener('click', () => {
      const el = document.getElementById('speaking-transcript') || container.querySelector('textarea');
      if (el) { el.focus(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      showToast('Silakan perbaiki jawaban Anda lalu jalankan penilaian AI ulang!', 'info');
    });
    render();
}
