import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { aiAssistant } from './ai-assistant.js';
import { awardXp } from './gamification.js';
import { APP_CONFIG } from './config.js';
import { getAccessToken } from './supabase-sync.js';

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

    const promptText = [
      'Anda adalah Penguji Resmi IELTS Speaking (Certified IELTS Speaking Examiner). Evaluasi jawaban kandidat berikut secara objektif, konstruktif, dan akurat sesuai standar penilaian IELTS Speaking resmi.',
      `Bagian Ujian: ${item.type}`,
      `Pertanyaan / Cue Card:\n${item.prompt}`,
      cleanTranscript
        ? `Transkrip Jawaban Kandidat:\n"${cleanTranscript}"`
        : 'Catatan: Kandidat mengirimkan rekaman audio langsung (evaluasi berdasarkan audio yang dilampirkan, termasuk intonasi, jeda, pelafalan, kosakata, tata bahasa, dan koherensi).',
      'Berikan hasil penilaian dalam format JSON valid persis seperti struktur berikut (tanpa markdown code block di luar JSON):',
      `{
  "overallBand": "6.5",
  "criteria": {
    "fluencyCoherence": { "band": "6.5", "feedback": "Analisis singkat fluency & coherence dalam Bahasa Indonesia" },
    "lexicalResource": { "band": "6.5", "feedback": "Analisis penggunaan kosakata, idiom, dan parafrase" },
    "grammaticalRange": { "band": "6.0", "feedback": "Analisis variasi struktur kalimat dan akurasi grammar" },
    "pronunciation": { "band": "6.5", "feedback": "Analisis kejelasan pelafalan, stress, dan intonasi" }
  },
  "strengths": ["Poin kekuatan 1", "Poin kekuatan 2"],
  "improvements": ["Saran perbaikan konkret 1", "Saran perbaikan konkret 2"],
  "sampleUpgrade": "Contoh versi jawaban yang ditingkatkan (Band 8.0+) dalam Bahasa Inggris alami sesuai konteks pertanyaan."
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
          temperature: 0.4,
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
          overallBand: '6.5',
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
          estimatedBand: aiResult.overallBand || '6.5',
          aiEvaluation: aiResult,
          practicedAt: Date.now()
        };
      });

      showToast(`Penilaian AI selesai! Estimasi Band: ${aiResult.overallBand || '6.5'}`, 'success');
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
          <span class="band-pill" style="font-size:1rem;padding:7px 14px;">Overall Band: ${escapeHtml(String(aiResult.overallBand || '6.5'))}</span>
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
      const bandScore = aiResult?.overallBand || '6.5';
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
  }

  render();
}
