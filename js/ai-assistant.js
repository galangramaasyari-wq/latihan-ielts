import { store } from './storage.js';
import { escapeHtml, showToast } from './utils.js';
import { APP_CONFIG } from './config.js';
import { getAccessToken } from './supabase-sync.js';
import { stopListeningAudio } from './listening.js';
import { stopDailyAudio } from './daily-study.js';

export const GEMINI_MODELS = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (Default • Super Cepat & Hemat)',
    badge: 'Default',
    description: 'Model tercepat & paling efisien untuk pendampingan belajar real-time.'
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash (Seimbang • Penalaran Kuat)',
    badge: '3.8 Flash',
    description: 'Ideal untuk analisis mendalam esai Writing Task 1 & 2 dan latihan soal.'
  },
  {
    id: 'gemini-3.6-flash',
    label: 'Gemini 3.6 Flash (Multimodal Cepat)',
    badge: '3.6 Flash',
    description: 'Respons cepat dengan pemahaman konteks panjang.'
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite (Ringan & Responsif)',
    badge: '3.1 Lite',
    description: 'Alternatif ringan untuk tanya-jawab kosakata & tata bahasa cepat.'
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro (Analisis Mendalam)',
    badge: '3.1 Pro',
    description: 'Evaluasi mendetail dengan umpan balik setara penguji IELTS.'
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Generasi 4 • Cepat & Cerdas)',
    badge: 'Gen 4',
    description: 'Model generasi terbaru untuk bimbingan interaktif dan strategi skor tinggi.'
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon (Generasi 4 • Penalaran Tinggi)',
    badge: 'Gen 4 Pro',
    description: 'Penalaran tingkat lanjut untuk bedah rubrik dan koreksi kompleks.'
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash (Legacy / Kompatibilitas)',
    badge: 'Legacy',
    description: 'Disediakan untuk kompatibilitas API key lama.'
  }
];

const ROUTE_CONTEXT_HINTS = {
  dashboard: {
    title: 'Dashboard Utama',
    prompts: [
      'Buatkan rencana belajar IELTS harian sesuai target Band saya',
      'Analisis progres saya saat ini dan keterampilan mana yang perlu diprioritaskan',
      'Apa tips terpenting untuk menaikkan skor IELTS +1.0 Band?'
    ]
  },
  curriculum: {
    title: 'Kurikulum & Materi',
    prompts: [
      'Jelaskan perbedaan strategi IELTS Academic dan General Training',
      'Ringkas materi kunci pada level saya saat ini',
      'Berikan 3 latihan singkat pemahaman konsep IELTS'
    ]
  },
  placement: {
    title: 'Placement Test',
    prompts: [
      'Bagaimana cara memaksimalkan skor pada Placement Test?',
      'Jelaskan strategi menebak jawaban dengan eliminasi pilihan ganda'
    ]
  },
  vocabulary: {
    title: 'Vocabulary Builder',
    prompts: [
      'Berikan 5 kosakata akademik Band 7.5+ beserta kolokasi dan contoh kalimatnya',
      'Buatkan kuis singkat sinonim kosakata IELTS',
      'Apa sinonim tingkat lanjut untuk kata "important" dan "increase" dalam Writing?'
    ]
  },
  grammar: {
    title: 'Grammar Lab',
    prompts: [
      'Jelaskan penggunaan Complex Sentences & Relative Clauses untuk Writing Band 7+',
      'Berikan contoh kalimat Conditional & Passive Voice untuk IELTS Academic',
      'Koreksi kalimat bahasa Inggris saya berikut ini:'
    ]
  },
  listening: {
    title: 'Listening Lab',
    prompts: [
      'Bagaimana cara menghindari jebakan (distractors) di IELTS Listening?',
      'Tips mencatat cepat sambil mendengarkan audio Section 3 & 4',
      'Latih saya mengenali parafrase umum dalam soal Listening'
    ]
  },
  reading: {
    title: 'Reading Lab',
    prompts: [
      'Jelaskan perbedaan True / False / Not Given secara jelas dengan contoh',
      'Strategi skimming dan scanning agar selesai tepat waktu dalam 60 menit',
      'Tips mengerjakan soal Matching Headings di IELTS Reading'
    ]
  },
  writing: {
    title: 'Writing Studio',
    prompts: [
      'Evaluasi draf tulisan saya di editor saat ini sesuai 4 kriteria rubrik IELTS!',
      'Berikan kerangka struktur paragraf yang ideal untuk Writing Task 2',
      'Bagaimana cara menulis Overview yang kuat pada Writing Task 1?'
    ]
  },
  speaking: {
    title: 'Speaking Studio',
    prompts: [
      'Evaluasi transkrip jawaban Speaking saya di layar sesuai 4 kriteria rubrik IELTS!',
      'Berikan contoh jawaban Band 8.0+ untuk pertanyaan Speaking yang sedang tampil',
      'Berikan frasa penghubung (discourse markers) alami untuk Speaking Part 3'
    ]
  },
  'mock-test': {
    title: 'Mock Test Center',
    prompts: [
      'Bagaimana strategi manajemen waktu selama simulasi ujian penuh?',
      'Checklist persiapan mental dan teknis sebelum mengerjakan Mock Test'
    ]
  },
  achievements: {
    title: 'Achievements & XP',
    prompts: [
      'Bagaimana cara tercepat meningkatkan XP dan konsistensi streak belajar?',
      'Berikan motivasi dan target belajar minggu ini'
    ]
  }
};

function cleanTextForSpeech(raw) {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^[\-\*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getAvailableVoices() {
  if (!('speechSynthesis' in window)) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

class GeminiIeltsAssistant {
  constructor() {
    this.isOpen = false;
    this.isLoading = false;
    this.showSettings = false;
    this.isSpeaking = false;
    this.companionMode = false;
    this.micLang = 'id-ID';
    this.recognition = null;
    this._pausedForSpeech = false;
    this._speakWatchdog = null;
    this.currentRoute = 'dashboard';
    this.messages = [];
  }

  init() {
    this.injectUI();
    this.bindEvents();
    this.syncVisibility();
    store.subscribe(() => this.syncVisibility());
  }

  setRoute(route) {
    this.currentRoute = route || 'dashboard';
    this.renderQuickPrompts();
    const ctxBadge = document.getElementById('ai-context-badge');
    if (ctxBadge) {
      const info = ROUTE_CONTEXT_HINTS[this.currentRoute] || ROUTE_CONTEXT_HINTS.dashboard;
      ctxBadge.textContent = `Konteks: ${info.title}`;
    }
  }

  getAiConfig() {
    const ai = store.getState().ai || {};
    return {
      enabled: ai.enabled !== false,
      apiKey: ai.apiKey || '',
      model: ai.model || 'gemini-3.5-flash-lite',
      customModel: ai.customModel || '',
      responseLang: ai.responseLang || 'id',
      autoSpeak: Boolean(ai.autoSpeak),
      voiceUri: ai.voiceUri || ''
    };
  }

  getEffectiveModel() {
    const cfg = this.getAiConfig();
    if (cfg.model === 'custom' && cfg.customModel.trim()) {
      return cfg.customModel.trim();
    }
    return cfg.model || 'gemini-3.5-flash-lite';
  }

  populateVoiceOptions(selectedUri = '') {
    const sel = document.getElementById('ai-voice-select');
    if (!sel) return;

    const voices = getAvailableVoices();
    const currentUri = selectedUri || this.getAiConfig().voiceUri || '';

    const optionsHtml = [
      `<option value="">Otomatis (Sesuai Bahasa Penjelasan)</option>`,
      ...voices.map(v => {
        const uri = v.voiceURI || v.name;
        const label = `${v.name} (${v.lang})${v.localService ? '' : ' • Cloud'}`;
        return `<option value="${escapeHtml(uri)}" ${uri === currentUri ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      })
    ].join('');

    sel.innerHTML = optionsHtml;
    if (currentUri) {
      sel.value = currentUri;
    }
  }

  resolveVoice(cfg, targetLang) {
    const voices = getAvailableVoices();
    if (!voices.length) return null;

    if (cfg.voiceUri) {
      const exact = voices.find(v => v.voiceURI === cfg.voiceUri || v.name === cfg.voiceUri);
      if (exact) return exact;
    }

    const langPrefix = targetLang.toLowerCase().split('-')[0];
    return (
      voices.find(v => v.lang && v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find(v => v.lang && v.lang.toLowerCase().startsWith(langPrefix)) ||
      null
    );
  }

  stopSpeaking() {
    if (this._speakWatchdog) {
      clearTimeout(this._speakWatchdog);
      this._speakWatchdog = null;
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    this.isSpeaking = false;
    this.syncVoiceControls();
  }

  speakReply(text) {
    const cfg = this.getAiConfig();
    if (!cfg.autoSpeak || !cfg.enabled) return;
    if (!('speechSynthesis' in window)) return;

    const clean = cleanTextForSpeech(text);
    if (!clean) return;

    this.stopSpeaking();

    const targetLang = cfg.responseLang === 'en' ? 'en-GB' : 'id-ID';
    const utterance = new SpeechSynthesisUtterance(clean.slice(0, 1800));
    utterance.lang = targetLang;
    utterance.rate = 0.98;

    const chosenVoice = this.resolveVoice(cfg, targetLang);
    if (chosenVoice) {
      utterance.voice = chosenVoice;
      if (chosenVoice.lang) utterance.lang = chosenVoice.lang;
    }

    utterance.onstart = () => {
      this.isSpeaking = true;
      this.pauseListeningTemporarily();
      this.updateCompanionStatus('🔊 AI sedang berbicara...');
      this.syncVoiceControls();
    };
    utterance.onend = () => {
      this.isSpeaking = false;
      this.syncVoiceControls();
      if (this.companionMode) {
        this.resumeListeningIfCompanion();
      }
    };
    utterance.onerror = () => {
      this.isSpeaking = false;
      this.syncVoiceControls();
      if (this.companionMode) {
        this.resumeListeningIfCompanion();
      }
    };

    const estMs = Math.min(45000, Math.max(8000, clean.length * 95));
    this._speakWatchdog = setTimeout(() => {
      if (this.isSpeaking) {
        this.isSpeaking = false;
        this.syncVoiceControls();
        if (this.companionMode) {
          this.resumeListeningIfCompanion();
        }
      }
    }, estMs);
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      this.isSpeaking = false;
      this.syncVoiceControls();
    }
  }

  getSpeechRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  updateCompanionStatus(text) {
    const bar = document.getElementById('ai-companion-bar');
    const st = document.getElementById('ai-companion-status');
    const btn = document.getElementById('ai-companion-btn');
    const pill = document.getElementById('ai-floating-mic-pill');
    const pillText = document.getElementById('ai-floating-mic-open');
    if (bar) bar.classList.toggle('hidden', !this.companionMode);
    if (pill) pill.classList.toggle('hidden', !(this.companionMode && !this.isOpen));
    if (pillText && this.companionMode) {
      pillText.textContent = this.isSpeaking ? '🔊 AI Berbicara...' : this.isLoading ? '⏳ Memproses...' : `🎙️ Aktif (${this.micLang === 'en-US' ? 'EN' : 'ID'})`;
    }
    if (st && text) st.textContent = text;
    if (btn) {
      btn.textContent = this.companionMode ? '🔴' : '🎙️';
      btn.title = this.companionMode
        ? 'Matikan Pendampingan Suara (Sedang Aktif)'
        : 'Aktifkan Pendampingan Suara (Selalu Mendengarkan)';
    }
  }

  pauseListeningTemporarily() {
    if (this.recognition) {
      try {
        this._pausedForSpeech = true;
        this.recognition.stop();
      } catch {}
    }
  }

  resumeListeningIfCompanion() {
    if (!this.companionMode || this.isSpeaking || this.isLoading) return;
    this._pausedForSpeech = false;
    this.startListeningSession();
  }

  startListeningSession() {
    const Ctor = this.getSpeechRecognitionCtor();
    if (!Ctor) {
      showToast('Browser ini belum mendukung pengenalan suara otomatis. Gunakan Chrome atau Edge terbaru.', 'warning');
      this.companionMode = false;
      this.updateCompanionStatus('');
      return;
    }
    if (this.recognition) {
      try { this.recognition.stop(); } catch {}
    }
    const rec = new Ctor();
    rec.lang = this.micLang || 'id-ID';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onstart = () => {
      this.updateCompanionStatus('🎙️ Mendengarkan... (bicara kapan saja)');
    };

    rec.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += res[0].transcript + ' ';
        } else {
          interimChunk += res[0].transcript + ' ';
        }
      }
      const preview = interimChunk.trim();
      if (preview && !this.isSpeaking && !this.isLoading) {
        this.updateCompanionStatus(`🎙️ "${preview.slice(0, 60)}${preview.length > 60 ? '...' : ''}"`);
      }
      const clean = finalChunk.trim();
      if (!clean || this.isSpeaking || this.isLoading) return;
      this.pauseListeningTemporarily();
      this.updateCompanionStatus(`⏳ Memproses: "${clean.slice(0, 48)}${clean.length > 48 ? '...' : ''}"`);
      this.sendMessage(clean);
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        showToast('Izin mikrofon ditolak. Aktifkan izin mikrofon di browser untuk Pendampingan Suara.', 'error');
        this.stopCompanionMode();
      }
    };

    rec.onend = () => {
      if (this.companionMode && !this._pausedForSpeech && !this.isSpeaking && !this.isLoading) {
        setTimeout(() => this.resumeListeningIfCompanion(), 350);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this.updateCompanionStatus('🎙️ Menyiapkan mikrofon...');
    }
  }

  startCompanionMode() {
    const Ctor = this.getSpeechRecognitionCtor();
    if (!Ctor) {
      showToast('Browser ini belum mendukung pengenalan suara otomatis. Gunakan Chrome atau Edge.', 'warning');
      return;
    }
    try { stopListeningAudio(); } catch {}
    try { stopDailyAudio(); } catch {}
    const cfg = this.getAiConfig();
    this.micLang = cfg.responseLang === 'en' ? 'en-US' : 'id-ID';
    const langBtn = document.getElementById('ai-mic-lang-btn');
    if (langBtn) langBtn.textContent = this.micLang === 'en-US' ? 'EN' : 'ID';
    if (!cfg.autoSpeak) {
      store.update(s => {
        s.ai = s.ai || {};
        s.ai.autoSpeak = true;
      });
    }
    this.companionMode = true;
    this._pausedForSpeech = false;
    this.syncVoiceControls();
    this.updateCompanionStatus('🎙️ Menghubungkan mikrofon...');
    this.startListeningSession();
    showToast('Pendampingan AI aktif! AI akan mendengarkan dan membalas dengan suara.', 'success');
  }

  stopCompanionMode() {
    this.companionMode = false;
    this._pausedForSpeech = false;
    if (this.recognition) {
      try { this.recognition.stop(); } catch {}
      this.recognition = null;
    }
    this.updateCompanionStatus('');
  }

  toggleCompanionMode() {
    if (this.companionMode) {
      this.stopCompanionMode();
      showToast('Mode Pendampingan Suara dimatikan.', 'info');
    } else {
      this.startCompanionMode();
    }
  }

  syncVoiceControls() {
    const cfg = this.getAiConfig();
    const autoBtn = document.getElementById('ai-autospeak-btn');
    const stopBtn = document.getElementById('ai-stop-speak-btn');
    const autoCheckbox = document.getElementById('ai-autospeak-input');

    if (autoBtn) {
      autoBtn.textContent = cfg.autoSpeak ? '🔊' : '🔇';
      autoBtn.title = cfg.autoSpeak
        ? 'Mode Selalu Bicara AI: AKTIF (klik untuk matikan)'
        : 'Mode Selalu Bicara AI: NONAKTIF (klik untuk aktifkan)';
    }
    if (stopBtn) {
      stopBtn.classList.toggle('hidden', !this.isSpeaking);
    }
    if (autoCheckbox) {
      autoCheckbox.checked = cfg.autoSpeak;
    }
  }

  injectUI() {
    if (document.getElementById('ai-assistant-root')) return;

    const topbarRight = document.querySelector('.topbar-right');
    if (topbarRight) {
      const toggleWrap = document.createElement('label');
      toggleWrap.className = 'ai-topbar-toggle';
      toggleWrap.title = 'Aktifkan atau Nonaktifkan Asisten AI Gemini';
      toggleWrap.innerHTML = `
        <input type="checkbox" id="ai-master-switch" />
        <span class="ai-switch-slider"></span>
        <span class="ai-switch-label">✨ AI</span>
      `;
      topbarRight.insertBefore(toggleWrap, topbarRight.firstChild);
    }

    const root = document.createElement('div');
    root.id = 'ai-assistant-root';
    root.innerHTML = `
      <div id="ai-floating-mic-pill" class="hidden" style="position:fixed;right:20px;bottom:82px;z-index:1001;display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;background:#dc2626;color:#fff;font-size:0.8rem;font-weight:600;box-shadow:0 8px 20px rgba(220,38,38,0.35);">
        <span id="ai-floating-mic-open" style="cursor:pointer;">🎙️ Pendamping Aktif</span>
        <button type="button" id="ai-floating-mic-stop" style="border:none;background:rgba(255,255,255,0.22);color:#fff;border-radius:999px;padding:2px 8px;font-size:0.75rem;cursor:pointer;">Stop</button>
      </div>
      <button id="ai-fab-btn" class="ai-fab" type="button" aria-label="Buka Asisten AI IELTS" title="Pendampingan AI IELTS (Ketik & Ngobrol Suara)">
        <span class="ai-fab-icon">✨</span>
        <span class="ai-fab-text">Pendamping AI</span>
      </button>

      <aside id="ai-drawer" class="ai-drawer hidden" aria-label="Asisten Belajar AI IELTS">
        <div class="ai-drawer-header">
          <div class="ai-header-title">
            <span class="ai-avatar-badge">✨</span>
            <div>
              <strong>Pendamping AI IELTS</strong>
              <div class="ai-header-sub">
                <span id="ai-active-model-pill" class="ai-model-pill">gemini-3.5-flash-lite</span>
                <span id="ai-context-badge" class="ai-ctx-pill">Konteks: Dashboard</span>
              </div>
            </div>
          </div>
          <div class="ai-header-actions">
            <button id="ai-companion-btn" class="icon-btn ai-sm-btn" type="button" title="Aktifkan Pendampingan Suara (Selalu Mendengarkan)">🎙️</button>
            <button id="ai-autospeak-btn" class="icon-btn ai-sm-btn" type="button" title="Mode Selalu Bicara AI">🔇</button>
            <button id="ai-stop-speak-btn" class="icon-btn ai-sm-btn hidden" type="button" title="Hentikan Suara AI">⏹️</button>
            <button id="ai-settings-toggle-btn" class="icon-btn ai-sm-btn" type="button" title="Pengaturan API Key & Model Gemini">⚙️</button>
            <button id="ai-clear-chat-btn" class="icon-btn ai-sm-btn" type="button" title="Bersihkan Riwayat Percakapan">🗑️</button>
            <button id="ai-power-off-btn" class="icon-btn ai-sm-btn" type="button" title="Matikan Asisten AI">⏻</button>
            <button id="ai-close-drawer-btn" class="icon-btn ai-sm-btn" type="button" title="Tutup Panel">✕</button>
          </div>
        </div>

        <div id="ai-settings-panel" class="ai-settings-panel hidden">
          <div class="ai-settings-title">🔑 Konfigurasi Gemini API & Suara</div>
          <div class="ai-field">
            <label for="ai-api-key-input">Gemini API Key (Google AI Studio)</label>
            <div class="ai-key-row">
              <input type="password" id="ai-api-key-input" placeholder="AIzaSy..." autocomplete="off" />
              <button type="button" id="ai-toggle-key-vis" class="icon-btn ai-sm-btn" title="Tampilkan/Sembunyikan API Key">👁️</button>
            </div>
            <small>Tersimpan aman secara lokal di browser Anda (localStorage).</small>
          </div>

          <div class="ai-field">
            <label for="ai-model-select">Pilih Versi Model Gemini</label>
            <select id="ai-model-select">
              ${GEMINI_MODELS.map(m => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`).join('')}
              <option value="custom">Custom Model ID (Ketik manual...)</option>
            </select>
          </div>

          <div id="ai-custom-model-wrap" class="ai-field hidden">
            <label for="ai-custom-model-input">Custom Model ID</label>
            <input type="text" id="ai-custom-model-input" placeholder="contoh: gemini-3.8-flash" />
          </div>

          <div class="ai-field">
            <label for="ai-lang-select">Bahasa Penjelasan AI</label>
            <select id="ai-lang-select">
              <option value="id">Bahasa Indonesia (dengan istilah IELTS Inggris)</option>
              <option value="en">Full English (Immersive IELTS Practice)</option>
              <option value="bilingual">Bilingual (Indonesia + Inggris)</option>
            </select>
          </div>

          <div class="ai-field">
            <label for="ai-voice-select">Suara Browser (TTS)</label>
            <select id="ai-voice-select">
              <option value="">Otomatis (Sesuai Bahasa Penjelasan)</option>
            </select>
            <small>Daftar suara berasal dari perangkat/browser yang Anda gunakan.</small>
          </div>

          <div class="ai-field">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
              <input type="checkbox" id="ai-autospeak-input" style="width:16px;height:16px;" />
              <span>Mode Bicara AI (Selalu bacakan balasan AI otomatis)</span>
            </label>
          </div>

          <div class="ai-settings-footer">
            <button type="button" id="ai-save-settings-btn" class="btn btn-primary" style="width:100%;min-height:40px;">Simpan Konfigurasi</button>
          </div>
        </div>

        <div id="ai-key-warning" class="ai-key-banner hidden">
          <span>⚠️ API Key Gemini belum diatur.</span>
          <button type="button" id="ai-open-settings-link" class="ai-link-btn">Masukkan API Key</button>
        </div>

        <div id="ai-companion-bar" class="hidden" style="padding:8px 12px;background:rgba(37,99,235,0.1);border-bottom:1px solid var(--color-border);display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:0.82rem;flex-wrap:wrap;">
          <span id="ai-companion-status" style="flex:1;min-width:140px;">🎙️ Mode Pendampingan aktif — silakan bicara...</span>
          <div style="display:flex;gap:4px;align-items:center;">
            <button type="button" id="ai-mic-lang-btn" class="btn btn-secondary" title="Ganti Bahasa Mikrofon (Indonesia / Inggris)" style="min-height:26px;padding:2px 8px;font-size:0.72rem;font-weight:700;">ID</button>
            <button type="button" id="ai-companion-resume-btn" class="btn btn-secondary" title="Lanjut mendengarkan jika status terhenti" style="min-height:26px;padding:2px 8px;font-size:0.72rem;">↺</button>
            <button type="button" id="ai-companion-stop-btn" class="btn btn-secondary" style="min-height:26px;padding:2px 8px;font-size:0.75rem;">Matikan</button>
          </div>
          <small style="width:100%;font-size:0.72rem;color:var(--color-text-muted);line-height:1.3;">
            Catatan: pengenalan suara browser cocok untuk latihan kelancaran & ngobrol, bukan penilaian pelafalan fonetik akurat. Tetap aktif meski panel ditutup (klik Stop di tombol merah untuk mematikan).
          </small>
        </div>
        <div id="ai-messages" class="ai-messages"></div>

        <div id="ai-quick-prompts" class="ai-quick-prompts"></div>

        <form id="ai-chat-form" class="ai-chat-form">
          <textarea id="ai-chat-input" rows="2" placeholder="Tanyakan materi IELTS, minta latihan, atau evaluasi tulisan..."></textarea>
          <button type="submit" id="ai-send-btn" class="btn btn-primary ai-send-btn" title="Kirim Pesan">Kirim ➤</button>
        </form>
      </aside>
    `;
    document.body.appendChild(root);

    this.addWelcomeMessage();
    this.populateSettingsForm();
    this.renderQuickPrompts();
    this.syncVoiceControls();
  }

  addWelcomeMessage() {
    const state = store.getState();
    const name = state.profile?.displayName || 'Pelajar IELTS';
    this.messages = [
      {
        role: 'assistant',
        text: `Halo **${name}**! 👋 Saya asisten belajar **IELTS AI Coach** yang ditenagai oleh **Gemini**.\n\nSaya siap menemani Anda mengeksplorasi seluruh modul di IELTS Academy—mulai dari bedah kosakata, tata bahasa, strategi Reading & Listening, simulasi Speaking, hingga mengoreksi draf esai di **Writing Studio** sesuai rubrik resmi IELTS.\n\nAda yang ingin kita pelajari atau latih sekarang?`
      }
    ];
    this.renderMessages();
  }

  bindEvents() {
    if ('speechSynthesis' in window && typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        this.populateVoiceOptions();
      });
    }

    const masterSwitch = document.getElementById('ai-master-switch');
    masterSwitch?.addEventListener('change', e => {
      const enabled = e.target.checked;
      store.update(s => {
        s.ai = s.ai || {};
        s.ai.enabled = enabled;
      });
      if (!enabled) {
        this.stopSpeaking();
        this.closeDrawer();
        showToast('Asisten AI dinonaktifkan. Anda dapat mengaktifkannya kembali kapan saja di bilah atas.', 'info');
      } else {
        showToast('Asisten AI aktif dan siap menemani belajar!', 'success');
      }
    });

    document.getElementById('ai-autospeak-btn')?.addEventListener('click', () => {
      const nextVal = !this.getAiConfig().autoSpeak;
      store.update(s => {
        s.ai = s.ai || {};
        s.ai.autoSpeak = nextVal;
      });
      if (!nextVal) this.stopSpeaking();
      this.syncVoiceControls();
      showToast(
        nextVal
          ? 'Mode Bicara AI diaktifkan: balasan AI akan dibacakan otomatis.'
          : 'Mode Bicara AI dimatikan.',
        'info'
      );
    });

    document.getElementById('ai-stop-speak-btn')?.addEventListener('click', () => {
      this.stopSpeaking();
    });

    document.getElementById('ai-fab-btn')?.addEventListener('click', () => {
      if (this.isOpen) this.closeDrawer();
      else this.openDrawer();
    });

    document.getElementById('ai-close-drawer-btn')?.addEventListener('click', () => this.closeDrawer());

    document.getElementById('ai-companion-btn')?.addEventListener('click', () => this.toggleCompanionMode());
    document.getElementById('ai-companion-stop-btn')?.addEventListener('click', () => this.stopCompanionMode());
    document.getElementById('ai-floating-mic-stop')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.stopCompanionMode();
      showToast('Mode Pendampingan Suara dimatikan.', 'info');
    });
    document.getElementById('ai-floating-mic-open')?.addEventListener('click', () => this.openDrawer());
    document.getElementById('ai-mic-lang-btn')?.addEventListener('click', (e) => {
      this.micLang = this.micLang === 'en-US' ? 'id-ID' : 'en-US';
      e.currentTarget.textContent = this.micLang === 'en-US' ? 'EN' : 'ID';
      this.updateCompanionStatus('');
      showToast(`Bahasa mikrofon diubah ke ${this.micLang === 'en-US' ? 'English (en-US)' : 'Indonesia (id-ID)'}.`, 'info');
      if (this.companionMode && !this.isSpeaking && !this.isLoading) {
        this.startListeningSession();
      }
    });
    document.getElementById('ai-companion-resume-btn')?.addEventListener('click', () => {
      if (!this.companionMode) return;
      this.stopSpeaking();
      this._pausedForSpeech = false;
      this.startListeningSession();
    });

    document.getElementById('ai-power-off-btn')?.addEventListener('click', () => {
      this.stopCompanionMode();
      this.stopSpeaking();
      store.update(s => {
        s.ai = s.ai || {};
        s.ai.enabled = false;
      });
      this.closeDrawer();
      showToast('Asisten AI dimatikan.', 'info');
    });

    document.getElementById('ai-settings-toggle-btn')?.addEventListener('click', () => {
      this.toggleSettings(!this.showSettings);
    });

    document.getElementById('ai-open-settings-link')?.addEventListener('click', () => {
      this.toggleSettings(true);
    });

    document.getElementById('ai-toggle-key-vis')?.addEventListener('click', () => {
      const inp = document.getElementById('ai-api-key-input');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('ai-model-select')?.addEventListener('change', e => {
      const wrap = document.getElementById('ai-custom-model-wrap');
      if (wrap) wrap.classList.toggle('hidden', e.target.value !== 'custom');
    });

    document.getElementById('ai-save-settings-btn')?.addEventListener('click', () => {
      const apiKey = document.getElementById('ai-api-key-input')?.value.trim() || '';
      const model = document.getElementById('ai-model-select')?.value || 'gemini-3.5-flash-lite';
      const customModel = document.getElementById('ai-custom-model-input')?.value.trim() || '';
      const responseLang = document.getElementById('ai-lang-select')?.value || 'id';
      const voiceUri = document.getElementById('ai-voice-select')?.value || '';
      const autoSpeak = Boolean(document.getElementById('ai-autospeak-input')?.checked);

      store.update(s => {
        s.ai = {
          ...(s.ai || {}),
          enabled: true,
          apiKey,
          model,
          customModel,
          responseLang,
          voiceUri,
          autoSpeak
        };
      });

      if (!autoSpeak) this.stopSpeaking();
      this.toggleSettings(false);
      this.syncVisibility();
      this.syncVoiceControls();
      showToast(`Konfigurasi disimpan! Model aktif: ${this.getEffectiveModel()}`, 'success');
    });

    document.getElementById('ai-clear-chat-btn')?.addEventListener('click', () => {
      this.stopSpeaking();
      this.addWelcomeMessage();
      showToast('Riwayat percakapan AI dibersihkan.', 'info');
    });

    const chatForm = document.getElementById('ai-chat-form');
    const chatInput = document.getElementById('ai-chat-input');

    chatForm?.addEventListener('submit', e => {
      e.preventDefault();
      const text = chatInput?.value.trim();
      if (!text || this.isLoading) return;
      chatInput.value = '';
      this.sendMessage(text);
    });

    chatInput?.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        chatForm?.dispatchEvent(new Event('submit'));
      }
    });
  }

  populateSettingsForm() {
    const cfg = this.getAiConfig();
    const keyInp = document.getElementById('ai-api-key-input');
    const modSel = document.getElementById('ai-model-select');
    const cusInp = document.getElementById('ai-custom-model-input');
    const cusWrap = document.getElementById('ai-custom-model-wrap');
    const langSel = document.getElementById('ai-lang-select');
    const autoInp = document.getElementById('ai-autospeak-input');

    if (keyInp) keyInp.value = cfg.apiKey;
    if (modSel) modSel.value = cfg.model;
    if (cusInp) cusInp.value = cfg.customModel;
    if (cusWrap) cusWrap.classList.toggle('hidden', cfg.model !== 'custom');
    if (langSel) langSel.value = cfg.responseLang;
    if (autoInp) autoInp.checked = cfg.autoSpeak;
    this.populateVoiceOptions(cfg.voiceUri);
  }

  toggleSettings(forceState) {
    this.showSettings = typeof forceState === 'boolean' ? forceState : !this.showSettings;
    const panel = document.getElementById('ai-settings-panel');
    if (panel) {
      panel.classList.toggle('hidden', !this.showSettings);
      if (this.showSettings) this.populateSettingsForm();
    }
  }

  openDrawer() {
    const _fp = document.getElementById('ai-floating-mic-pill');
    if (_fp) _fp.classList.add('hidden');
    this.isOpen = true;
    document.getElementById('ai-drawer')?.classList.remove('hidden');
    document.getElementById('ai-fab-btn')?.classList.add('active');
    this.populateVoiceOptions();
    this.renderQuickPrompts();
    const input = document.getElementById('ai-chat-input');
    setTimeout(() => input?.focus(), 80);
  }

  closeDrawer() {
    this.updateCompanionStatus('');
    this.isOpen = false;
    document.getElementById('ai-drawer')?.classList.add('hidden');
    document.getElementById('ai-fab-btn')?.classList.remove('active');
  }

  syncVisibility() {
    const cfg = this.getAiConfig();
    const masterSwitch = document.getElementById('ai-master-switch');
    const fabBtn = document.getElementById('ai-fab-btn');
    const modelPill = document.getElementById('ai-active-model-pill');
    const keyWarn = document.getElementById('ai-key-warning');

    if (masterSwitch) masterSwitch.checked = cfg.enabled;
    if (fabBtn) fabBtn.classList.toggle('hidden', !cfg.enabled);
    if (!cfg.enabled && this.isOpen) this.closeDrawer();

    if (modelPill) modelPill.textContent = this.getEffectiveModel();
    if (keyWarn) keyWarn.classList.toggle('hidden', Boolean(cfg.apiKey || APP_CONFIG.USE_GEMINI_PROXY));
    this.syncVoiceControls();
  }

  renderQuickPrompts() {
    const container = document.getElementById('ai-quick-prompts');
    if (!container) return;
    const info = ROUTE_CONTEXT_HINTS[this.currentRoute] || ROUTE_CONTEXT_HINTS.dashboard;
    container.innerHTML = info.prompts
      .map(p => `<button type="button" class="ai-chip" data-prompt="${escapeHtml(p)}">${escapeHtml(p)}</button>`)
      .join('');

    container.querySelectorAll('.ai-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const prompt = btn.getAttribute('data-prompt');
        if (prompt && !this.isLoading) {
          this.sendMessage(prompt);
        }
      });
    });
  }

  captureLivePageContext() {
    const state = store.getState();
    const routeInfo = ROUTE_CONTEXT_HINTS[this.currentRoute] || ROUTE_CONTEXT_HINTS.dashboard;
    const parts = [
      (() => {
        const ds = state.dailyStudy || {};
        const sk = ds.skillLevelsNum || {};
        const baseLv = state.profile.currentLevel ?? 2;
        const d = new Date();
        const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const dsDone = ['listening', 'writing', 'reading', 'speaking'].filter(k => ds.sessions?.[dk]?.status?.[k] === 'completed').length;
        const errCnt = Array.isArray(ds.errorBank) ? ds.errorBank.length : 0;
        return `Profil Pelajar: Nama=${state.profile.displayName}, Jalur=${state.profile.track}, Target Band=${state.profile.targetBand}, Level=${baseLv} (L:${sk.listening ?? baseLv}, W:${sk.writing ?? baseLv}, R:${sk.reading ?? baseLv}, S:${sk.speaking ?? baseLv}), Belajar Harian hari ini=${dsDone}/4 skill, Error Bank=${errCnt} item, Target Harian=${state.profile.dailyMinutes} menit, XP=${state.gamification.xp}, Streak=${state.gamification.streak} hari.`;
      })(),
      `Halaman Aktif Saat Ini: ${routeInfo.title} (#${this.currentRoute}).`
    ];

    const writingEditor = document.getElementById('writing-editor');
    if (this.currentRoute === 'writing' && writingEditor && writingEditor.value.trim()) {
      parts.push(`Draf Tulisan Pengguna di Editor Writing Studio saat ini:\n"""\n${writingEditor.value.trim().slice(0, 3500)}\n"""`);
    }

    const spkTranscript = document.getElementById('spk-transcript-input');
    if (this.currentRoute === 'speaking' && spkTranscript && spkTranscript.value.trim()) {
      parts.push(`Transkrip Jawaban Speaking Pengguna saat ini:\n"""\n${spkTranscript.value.trim().slice(0, 3500)}\n"""`);
    }

    const mainEl = document.getElementById('main-content');
    if (mainEl && ['reading', 'listening', 'grammar', 'speaking', 'vocabulary', 'curriculum'].includes(this.currentRoute)) {
      const snippet = mainEl.innerText.replace(/\s+/g, ' ').trim().slice(0, 1400);
      if (snippet) {
        parts.push(`Ringkasan Konten yang Sedang Dibuka Pengguna di Layar: "${snippet}"`);
      }
    }

    return parts.join('\n');
  }

  buildSystemInstruction() {
    const cfg = this.getAiConfig();
    let langRule = 'Gunakan Bahasa Indonesia yang ramah, jelas, dan terstruktur sebagai bahasa pengantar utama, sambil mempertahankan istilah teknis IELTS dan contoh kalimat dalam Bahasa Inggris.';
    if (cfg.responseLang === 'en') {
      langRule = 'Respond entirely in natural, encouraging academic English suitable for an IELTS tutor.';
    } else if (cfg.responseLang === 'bilingual') {
      langRule = 'Provide explanations in both Indonesian and English (bilingual) to maximize comprehension and vocabulary acquisition.';
    }

    return [
      'Anda adalah "IELTS AI Coach", tutor dan asisten belajar pribadi yang ramah, suportif, dan ahli dalam persiapan ujian IELTS (Academic & General Training) di platform web IELTS Academy.',
      langRule,
      'Tugas Anda:',
      '1. Membantu pengguna memahami materi (Listening, Reading, Writing, Speaking, Vocabulary, Grammar) sesuai konteks halaman yang sedang mereka buka.',
      '2. Jika pengguna berada di Writing Studio dan meminta evaluasi atau menulis draf, berikan penilaian konstruktif berdasarkan 4 kriteria resmi IELTS (Task Achievement/Response, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy), estimasi Band Score, serta saran perbaikan konkret.',
      '3. Jika pengguna meminta latihan kuis atau simulasi Speaking, buat pertanyaan interaktif singkat dan tunggu jawaban mereka.',
      this.companionMode
        ? '4. MODE OBROLAN SUARA AKTIF: Balas seolah teman ngobrol langsung dalam 2–4 kalimat natural yang hangat dan ringkas. HINDARI bullet list panjang, tabel, atau simbol markdown berlebihan. Akhiri dengan 1 pertanyaan balik singkat agar percakapan terus mengalir.'
        : '4. Gunakan format poin-poin atau penebalan kata kunci agar mudah dibaca di panel chat samping.',
      'Konteks Real-time Aplikasi Pengguna:\n' + this.captureLivePageContext()
    ].join('\n\n');
  }

  formatMarkdownBasic(text) {
    let html = escapeHtml(text);
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/^[\-\*]\s+(.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>\n?)+/g, match => `<ul>${match}</ul>`);
    html = html.replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br/>');
    return `<p>${html}</p>`;
  }

  renderMessages() {
    const box = document.getElementById('ai-messages');
    if (!box) return;

    box.innerHTML = this.messages
      .map(m => {
        const cls = m.role === 'user' ? 'ai-msg ai-msg-user' : m.isError ? 'ai-msg ai-msg-error' : 'ai-msg ai-msg-bot';
        const body = m.role === 'user' ? escapeHtml(m.text).replace(/\n/g, '<br/>') : this.formatMarkdownBasic(m.text);
        return `
          <div class="${cls}">
            <div class="ai-msg-bubble">${body}</div>
          </div>
        `;
      })
      .join('');

    if (this.isLoading) {
      box.innerHTML += `
        <div class="ai-msg ai-msg-bot">
          <div class="ai-msg-bubble ai-typing">
            <span></span><span></span><span></span>
          </div>
        </div>
      `;
    }

    box.scrollTop = box.scrollHeight;
  }

  async sendMessage(userText) {
    const cfg = this.getAiConfig();
    const useProxy = Boolean(APP_CONFIG.USE_GEMINI_PROXY) && !cfg.apiKey;
    if (!useProxy && !cfg.apiKey) {
      this.toggleSettings(true);
      showToast('Silakan masukkan Gemini API Key terlebih dahulu.', 'warning');
      return;
    }

    this.stopSpeaking();
    this.messages.push({ role: 'user', text: userText });
    this.isLoading = true;
    this.renderMessages();

    const sendBtn = document.getElementById('ai-send-btn');
    if (sendBtn) sendBtn.disabled = true;

    const modelId = this.getEffectiveModel();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;

    const historyContents = this.messages
      .slice(1)
      .filter(m => !m.isError)
      .slice(-12)
      .map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }]
      }));

    try {
      const requestPayload = {
        systemInstruction: {
          parts: [{ text: this.buildSystemInstruction() }]
        },
        contents: historyContents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 1400
        }
      };

      let targetUrl = endpoint;
      let headers = { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey };
      let bodyObj = requestPayload;

      if (useProxy) {
        const accessToken = await getAccessToken();
        if (!accessToken) {
          throw new Error('Silakan login terlebih dahulu untuk menggunakan IELTS AI Coach (proxy server).');
        }
        targetUrl = APP_CONFIG.GEMINI_PROXY_URL;
        headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        };
        bodyObj = { model: modelId, ...requestPayload };
      }

      const response = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyObj)
      });

      const data = await response.json();

      if (!response.ok) {
        const errMsg = data?.error?.message || `HTTP ${response.status} dari Gemini API`;
        throw new Error(errMsg);
      }

      const replyText =
        data?.candidates?.[0]?.content?.parts
          ?.map(p => p.text || '')
          .join('')
          .trim() || 'Maaf, saya tidak menerima teks respons dari model. Silakan coba lagi.';

      this.messages.push({ role: 'assistant', text: replyText });
      this.speakReply(replyText);
    } catch (err) {
      this.messages.push({
        role: 'assistant',
        isError: true,
        text: `Gagal terhubung ke model **${modelId}**: ${err.message}\n\nJika memakai mode otomatis (proxy), pastikan kamu sudah login Supabase dan koneksi internet stabil. Jika memakai API Key pribadi, periksa validitas kunci di menu pengaturan (⚙️) atau coba model Gemini lain.`
      });
    } finally {
      this.isLoading = false;
      if (sendBtn) sendBtn.disabled = false;
      this.renderMessages();
      if (this.companionMode && !this.isSpeaking) {
        setTimeout(() => this.resumeListeningIfCompanion(), 400);
      }
    }
  }
}

export const aiAssistant = new GeminiIeltsAssistant();
