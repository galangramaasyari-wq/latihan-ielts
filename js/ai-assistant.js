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
      '🕵️ Detektif Jebakan: bedah opsi yang terasa benar padahal distractor di audio/soal ini',
      'Bagaimana cara menghindari jebakan (distractors) di IELTS Listening?',
      'Tips mencatat cepat sambil mendengarkan audio Section 3 & 4',
      'Latih saya mengenali parafrase umum dalam soal Listening'
    ]
  },
  reading: {
    title: 'Reading Lab',
    prompts: [
      '🕵️ Detektif Jebakan: kenali tipe jebakan (paraphrase/kata ekstrem/T-F-NG) di soal ini',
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
    this._voiceBuffer = '';
    this._voiceSilenceTimer = null;
    this.guideMode = false;
    this._guideTimer = null;
    this._lastGuideSignature = '';
    this._guideBusy = false;
    try { this.ttsRate = Number(localStorage.getItem('ielts_ai_tts_rate')) || 1.0; } catch { this.ttsRate = 1.0; }
    try { this._recentWords = JSON.parse(localStorage.getItem('ielts_ai_recent_words') || '[]'); } catch { this._recentWords = []; }
    if (!Array.isArray(this._recentWords)) this._recentWords = [];
    try { this._recentMenus = JSON.parse(localStorage.getItem('ielts_ai_recent_menus') || '[]'); } catch { this._recentMenus = []; }
    if (!Array.isArray(this._recentMenus)) this._recentMenus = [];
    try { this._recentTopics = JSON.parse(localStorage.getItem('ielts_ai_recent_topics') || '[]'); } catch { this._recentTopics = []; }
    if (!Array.isArray(this._recentTopics)) this._recentTopics = [];
    try { this._personalFacts = JSON.parse(localStorage.getItem('ielts_ai_personal_facts') || '[]'); } catch { this._personalFacts = []; }
    if (!Array.isArray(this._personalFacts)) this._personalFacts = [];
    try { this._weakTraps = JSON.parse(localStorage.getItem('ielts_ai_weak_traps') || '{}'); } catch { this._weakTraps = {}; }
    if (!this._weakTraps || typeof this._weakTraps !== 'object') this._weakTraps = {};
    try { this._rollingSummary = localStorage.getItem('ielts_ai_rolling_summary') || ''; } catch { this._rollingSummary = ''; }
  }

  init() {
    this.injectUI();
    // Pulihkan memori dari cloud/store dulu, fallback migrasi dari localStorage
    this._hydrateMemoryFromStoreOrLocal(true);
    this.bindEvents();
    this.syncVisibility();
    store.subscribe(() => {
      this.syncVisibility();
      this._hydrateMemoryFromStoreOrLocal(false);
    });
  }

  _hydrateMemoryFromStoreOrLocal(isInitial = false) {
    const cloudMem = store.getState().ai?.memory || {};
    const hasCloudWords = Array.isArray(cloudMem.recentWords) && cloudMem.recentWords.length > 0;
    const hasCloudMenus = Array.isArray(cloudMem.recentMenus) && cloudMem.recentMenus.length > 0;
    const hasCloudTopics = Array.isArray(cloudMem.recentTopics) && cloudMem.recentTopics.length > 0;
    const hasCloudChat = Array.isArray(cloudMem.chatHistory) && cloudMem.chatHistory.length > 0;

    if (hasCloudWords) this._recentWords = cloudMem.recentWords.slice(0, 8);
    if (hasCloudMenus) this._recentMenus = cloudMem.recentMenus.slice(0, 4);
    if (hasCloudTopics) this._recentTopics = cloudMem.recentTopics.slice(0, 5);
    if (Array.isArray(cloudMem.personalFacts) && cloudMem.personalFacts.length > 0) this._personalFacts = cloudMem.personalFacts.slice(0, 8);
    if (cloudMem.weakTraps && typeof cloudMem.weakTraps === 'object' && Object.keys(cloudMem.weakTraps).length > 0) this._weakTraps = { ...cloudMem.weakTraps };
    if (typeof cloudMem.rollingSummary === 'string' && cloudMem.rollingSummary.trim()) this._rollingSummary = cloudMem.rollingSummary.slice(0, 500);

    if (hasCloudChat && (isInitial || (!this.isLoading && JSON.stringify(cloudMem.chatHistory.slice(-18)) !== JSON.stringify(this.messages.filter(m => !m.isError).slice(-18))))) {
      this.messages = cloudMem.chatHistory.slice(-18);
      this.renderMessages();
      try { localStorage.setItem('ielts_ai_chat_history', JSON.stringify(this.messages)); } catch {}
    } else if (isInitial) {
      try {
        const savedChat = JSON.parse(localStorage.getItem('ielts_ai_chat_history') || '[]');
        if (Array.isArray(savedChat) && savedChat.length > 0) {
          this.messages = savedChat.slice(-18);
          this.renderMessages();
        }
      } catch {}
      // Migrasi data lokal lama ke store (agar langsung ikut tersinkron ke Supabase saat login)
      if (!hasCloudWords && !hasCloudChat && (this._recentWords.length || this._recentTopics.length || this.messages.length > 1)) {
        this._syncMemoryToStore();
      }
    }
  }

  _syncMemoryToStore() {
    if (this._syncingMemory) return;
    this._syncingMemory = true;
    try {
      const compactChat = this.messages.filter(m => !m.isError).slice(-18);
      store.update(s => {
        s.ai = s.ai || {};
        s.ai.memory = {
          recentWords: this._recentWords.slice(0, 8),
          recentMenus: this._recentMenus.slice(0, 4),
          recentTopics: this._recentTopics.slice(0, 5),
          personalFacts: this._personalFacts.slice(0, 8),
          weakTraps: { ...this._weakTraps },
          rollingSummary: String(this._rollingSummary || '').slice(0, 500),
          chatHistory: compactChat
        };
      });
    } catch {} finally {
      this._syncingMemory = false;
    }
  }

  setRoute(route) {
    this.currentRoute = route || 'dashboard';
    this.recordRecentMenu(this.currentRoute);
    this.renderQuickPrompts();
    const ctxBadge = document.getElementById('ai-context-badge');
    if (ctxBadge) {
      const info = ROUTE_CONTEXT_HINTS[this.currentRoute] || ROUTE_CONTEXT_HINTS.dashboard;
      ctxBadge.textContent = `Konteks: ${info.title}`;
    }
    if (this.guideMode) {
      this._lastGuideSignature = '';
      this.scheduleGuideNarration('route', 750);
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
    utterance.rate = this.ttsRate || 1.0;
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
      try { window.dispatchEvent(new CustomEvent('ielts:ai-speaking-start')); } catch {}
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
    if (this._voiceSilenceTimer) { clearTimeout(this._voiceSilenceTimer); this._voiceSilenceTimer = null; }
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
      if (this.isSpeaking || this.isLoading) return;

      if (finalChunk.trim()) {
        this._voiceBuffer = `${this._voiceBuffer} ${finalChunk}`.replace(/\s+/g, ' ').trim();
      }
      const preview = `${this._voiceBuffer} ${interimChunk}`.replace(/\s+/g, ' ').trim();
      if (preview) {
        this.updateCompanionStatus(`🎙️ "${preview.slice(0, 64)}${preview.length > 64 ? '...' : ''}"`);
      }

      // Reset silence timer setiap kali ada suara masuk (final maupun interim)
      if (this._voiceSilenceTimer) clearTimeout(this._voiceSilenceTimer);
      if (this._voiceBuffer.length >= 2) {
        this._voiceSilenceTimer = setTimeout(() => {
          this._voiceSilenceTimer = null;
          const payload = this._voiceBuffer.replace(/\s+/g, ' ').trim();
          this._voiceBuffer = '';
          if (payload.length < 2 || this.isSpeaking || this.isLoading || !this.companionMode) return;
          this.pauseListeningTemporarily();
          this.updateCompanionStatus(`⏳ Memproses: "${payload.slice(0, 48)}${payload.length > 48 ? '...' : ''}"`);
          this.sendMessage(payload);
        }, 1600);
      }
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
      <div id="ai-floating-guide-pill" class="hidden" style="position:fixed;right:20px;bottom:124px;z-index:1001;display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;background:#0d9488;color:#fff;font-size:0.8rem;font-weight:600;box-shadow:0 8px 20px rgba(13,148,136,0.35);">
        <span id="ai-floating-guide-status" style="cursor:pointer;">🧭 Pemandu Aktif</span>
        <button type="button" id="ai-floating-guide-stop" style="border:none;background:rgba(255,255,255,0.22);color:#fff;border-radius:999px;padding:2px 8px;font-size:0.75rem;cursor:pointer;">Stop</button>
      </div>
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
        <div id="ai-guide-bar" style="padding:8px 12px;background:rgba(13,148,136,0.09);border-bottom:1px solid var(--color-border);display:grid;gap:6px;font-size:0.78rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <button type="button" id="ai-guide-toggle-btn" class="btn btn-secondary" style="min-height:28px;padding:3px 10px;font-size:0.75rem;font-weight:700;">🧭 Mode Pemandu: OFF</button>
            <button type="button" id="ai-guide-now-btn" class="btn btn-secondary" style="min-height:28px;padding:3px 9px;font-size:0.74rem;">🗣️ Jelaskan</button>
            <button type="button" id="ai-teachback-btn" class="btn btn-secondary" title="Kamu mengajari AI dengan bahasamu sendiri" style="min-height:28px;padding:3px 9px;font-size:0.74rem;">🎓 Teach Back</button>
            <button type="button" id="ai-distractor-btn" class="btn btn-secondary" title="Detektif Jebakan otomatis saat ada jawaban salah di Reading/Listening (klik untuk bedah manual kapan saja)" style="min-height:28px;padding:3px 9px;font-size:0.74rem;">🕵️ Jebakan (Auto)</button>
            <button type="button" id="ai-memory-btn" class="btn btn-secondary" title="Lihat, tambah fakta pribadi, atau kelola memori AI" style="min-height:28px;padding:3px 9px;font-size:0.74rem;">🧠 Memori</button>
            <button type="button" id="ai-recap-btn" class="btn btn-secondary" title="Rekap 30 detik akhir sesi" style="min-height:28px;padding:3px 9px;font-size:0.74rem;">🌅 Rekap</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
            <small style="color:var(--color-text-muted);font-size:0.72rem;">🧠 Adaptif otomatis: Teman · Tutor · Sparring</small>
            <div style="display:flex;align-items:center;gap:4px;">
              <label for="ai-tts-rate-select" style="font-size:0.71rem;color:var(--color-text-muted);">Suara:</label>
              <select id="ai-tts-rate-select" aria-label="Kecepatan suara AI" style="min-height:26px;padding:2px 6px;font-size:0.73rem;">
                <option value="0.85">0.85x</option>
                <option value="1">1.0x</option>
                <option value="1.15">1.15x</option>
              </select>
            </div>
          </div>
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
    document.getElementById('ai-guide-toggle-btn')?.addEventListener('click', () => this.toggleGuideMode());
    document.getElementById('ai-guide-now-btn')?.addEventListener('click', () => this.runGuideNarration(true));
    document.getElementById('ai-teachback-btn')?.addEventListener('click', () => this.triggerTeachBack());
    document.getElementById('ai-distractor-btn')?.addEventListener('click', () => this.triggerDistractorCheck());
    document.getElementById('ai-memory-btn')?.addEventListener('click', () => this.openMemoryManager());
    document.getElementById('ai-recap-btn')?.addEventListener('click', () => this.triggerSessionRecap());

    const rateSel = document.getElementById('ai-tts-rate-select');
    if (rateSel) {
      rateSel.value = String(this.ttsRate || 1);
      rateSel.addEventListener('change', (e) => {
        this.ttsRate = Number(e.target.value) || 1.0;
        try { localStorage.setItem('ielts_ai_tts_rate', String(this.ttsRate)); } catch {}
        showToast(`Kecepatan suara AI: ${this.ttsRate}x`, 'info');
      });
    }
    document.getElementById('ai-floating-guide-stop')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.stopGuideMode();
      showToast('Mode Pemandu AI dimatikan.', 'info');
    });
    document.getElementById('ai-floating-guide-status')?.addEventListener('click', () => this.openDrawer());

    // Deteksi klik Lanjut / ganti kartu / ganti soal / ganti dropdown di semua menu
    document.addEventListener('click', (e) => {
      if (!this.guideMode) return;
      const mainEl = document.getElementById('main-content');
      if (!mainEl || !mainEl.contains(e.target)) return;
      const btn = e.target.closest('button, [role="button"]');
      if (!btn) return;
      const txt = (btn.innerText || btn.getAttribute('aria-label') || '').toLowerCase();
      const triggersNext = /lanjut|berikut|next|prev|sebelum|kembali|ulang|ragu|paham|mulai|start|flip|balik|tab|soal|kartu|acak/.test(txt)
        || btn.hasAttribute('data-ds-tab')
        || btn.hasAttribute('data-rate')
        || btn.hasAttribute('data-filter')
        || btn.id === 'mirror-next-btn';
      if (triggersNext) {
        this.scheduleGuideNarration('next', 650);
      }

    }, true);

    // Event resmi dari Reading, Listening & Belajar Harian (bebas salah-tangkap teks DOM/regex)
    window.addEventListener('ielts:quiz-submitted', (e) => {
      this.handleOfficialQuizSubmit(e.detail);
    });

    // Hindari tabrakan suara dengan Audio Komuter di Flashcards Kosakata
    window.addEventListener('ielts:vocab-radio-start', () => {
      this.stopSpeaking();
      if (this.guideMode) {
        this.stopGuideMode();
        showToast('🧭 Mode Pemandu dijeda otomatis saat Audio Komuter diputar.', 'info');
      }
    });

    document.addEventListener('change', (e) => {
      if (!this.guideMode) return;
      const mainEl = document.getElementById('main-content');
      if (!mainEl || !mainEl.contains(e.target)) return;
      if (e.target.matches('select')) {
        this.scheduleGuideNarration('select', 550);
      }
    }, true);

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
    this.syncGuideUI();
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
    if (mainEl && ['reading', 'listening', 'grammar', 'speaking', 'vocabulary', 'curriculum', 'daily-study'].includes(this.currentRoute)) {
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
      '4. Jika input pengguna tampak seperti salah dengar pengenalan suara (STT) — terutama saat bahasa Indonesia tercampur kosakata bahasa Inggris IELTS (misalnya "surge" terdengar "search"/"serch"/"sers"/"ser") — cocokkan secara fonetik dengan kosakata IELTS dan kata yang tampil di layar aktif sebelum menjawab. Jika tetap ambigu, tebak makna IELTS paling masuk akal lalu konfirmasi singkat.',
      this.getPersonaInstruction(),
      this.buildMemorySummary(),
      'Detektif Jebakan (Reading & Listening): Bila pengguna bertanya soal salah, bingung opsi jawaban, atau menekan Detektif Jebakan, identifikasi jenis jebakan IELTS (Extreme Qualifier, Partial Paraphrase, Keyword Matching Trap, Tense/Time Shift, Opposite Meaning, atau Self-Correction Audio). Jelaskan mengapa opsi salah terasa menjebak, lalu berikan 1 aturan singkat agar tidak terjebak lagi.',
      'Gaya dialog interaktif: Jangan hanya memberi monolog. Tanggapi isi cerita/pendapat pengguna dulu secara hangat, selipkan maksimal 1 perbaikan paling penting dengan lembut (teknik recast), lalu akhiri dengan 1 pertanyaan pancingan singkat bila cocok.',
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
      .map((m, mIdx) => {
        const cls = m.role === 'user' ? 'ai-msg ai-msg-user' : m.isError ? 'ai-msg ai-msg-error' : 'ai-msg ai-msg-bot';
        const body = m.role === 'user' ? escapeHtml(m.text).replace(/\n/g, '<br/>') : this.formatMarkdownBasic(m.text);
        const showSaveActions = m.role !== 'user' && !m.isError && mIdx > 0;
        const actionsHtml = showSaveActions ? `
          <div class="ai-msg-actions" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
            <button type="button" class="btn btn-secondary" data-ai-save-err="${mIdx}" style="min-height:24px;padding:2px 8px;font-size:0.71rem;border-radius:999px;">+ Error Bank</button>
            <button type="button" class="btn btn-secondary" data-ai-save-vocab="${mIdx}" style="min-height:24px;padding:2px 8px;font-size:0.71rem;border-radius:999px;">+ Flashcard</button>
          </div>
        ` : '';
        return `
          <div class="${cls}">
            <div class="ai-msg-bubble">${body}${actionsHtml}</div>
          </div>
        `;
      })
      .join('');

    box.querySelectorAll('[data-ai-save-err]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-ai-save-err'));
        if (this.saveMessageToErrorBank(idx)) {
          btn.textContent = '✓ Tersimpan';
          btn.disabled = true;
        }
      });
    });

    box.querySelectorAll('[data-ai-save-vocab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-ai-save-vocab'));
        this.saveMessageToVocabBank(idx, () => {
          btn.textContent = '✓ Masuk Flashcard';
          btn.disabled = true;
        });
      });
    });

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



  getPersonaInstruction() {
    return 'Kamu memiliki SEMUA peran belajar sekaligus dan berpindah OTOMATIS tanpa menunggu dipilih pengguna: (1) jadilah TEMAN NGOBROL yang hangat & pakai analogi sehari-hari saat menyapa, membahas kosakata/Flashcards, atau ngobrol santai; (2) jadilah TUTOR PENJELAS yang sabar & tajam saat membedah grammar, jebakan soal Reading/Listening, atau data grafik Writing Task 1; (3) jadilah SPARRING PARTNER yang kritis & berimbang (berani memberi sudut pandang pembanding sopan) saat membahas opini, esai Task 2, atau diskusi Speaking Part 3.';
  }

  _todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  _addDaysKey(baseKey, days) {
    const [y, m, d] = baseKey.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  saveMessageToErrorBank(msgIdx) {
    const msg = this.messages[msgIdx];
    if (!msg || !msg.text) return false;
    const prevUser = msgIdx > 0 && this.messages[msgIdx - 1]?.role === 'user' ? this.messages[msgIdx - 1].text : '';
    const today = this._todayKey();
    const skillMap = { listening: 'Listening', reading: 'Reading', writing: 'Writing', speaking: 'Speaking', grammar: 'Grammar', vocabulary: 'Vocabulary' };
    const skill = skillMap[this.currentRoute] || 'General';
    const cleanBody = msg.text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
    const promptTxt = (prevUser || `Catatan AI (${skill})`).replace(/\s+/g, ' ').trim().slice(0, 140);
    const corrTxt = cleanBody.slice(0, 220);

    let saved = false;
    store.update(s => {
      s.dailyStudy = s.dailyStudy || {};
      s.dailyStudy.errorBank = Array.isArray(s.dailyStudy.errorBank) ? s.dailyStudy.errorBank : [];
      const dup = s.dailyStudy.errorBank.some(e => e.correction === corrTxt);
      if (dup) return;
      s.dailyStudy.errorBank.unshift({
        id: `eb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        skill,
        prompt: promptTxt,
        userAnswer: '(dari obrolan AI)',
        correction: corrTxt,
        reason: `Disimpan 1-klik dari AI Coach (${this.currentRoute || 'chat'})`,
        source: `AI Coach (${today})`,
        intervalIdx: 0,
        nextReviewDate: this._addDaysKey(today, 1),
        createdAt: Date.now()
      });
      saved = true;
    });
    if (saved) showToast('✅ Disimpan ke Error Bank (Belajar Harian)!', 'success');
    else showToast('Catatan ini sudah ada di Error Bank.', 'info');
    return saved;
  }

  _openInlineModal(id, title, bodyHtml) {
    document.getElementById(id)?.remove();
    const wrap = document.createElement('div');
    wrap.id = id;
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,0.52);display:flex;align-items:center;justify-content:center;padding:16px;';
    wrap.innerHTML = `
      <div style="width:100%;max-width:460px;max-height:86vh;overflow-y:auto;background:var(--color-surface,#fff);color:var(--color-text,#0f172a);border:1px solid var(--color-border,#e2e8f0);border-radius:16px;padding:18px;box-shadow:0 18px 40px rgba(15,23,42,0.22);display:grid;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-size:1rem;">${escapeHtml(title)}</strong>
          <button type="button" data-modal-close class="btn btn-secondary" style="min-height:28px;padding:2px 9px;font-size:0.8rem;">✕</button>
        </div>
        ${bodyHtml}
      </div>
    `;
    const close = () => wrap.remove();
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
    wrap.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', close));
    document.body.appendChild(wrap);
    return { wrap, close };
  }

  saveMessageToVocabBank(msgIdx, onSaved) {
    const msg = this.messages[msgIdx];
    if (!msg || !msg.text) return;
    const boldMatches = [...msg.text.matchAll(/\*\*([A-Za-z][A-Za-z'-]{2,26})\*\*/g)].map(m => m[1]);
    const stopWords = new Set(['Tipe', 'Kenapa', 'Aturan', 'Inti', 'Contoh', 'Catatan', 'Pemandu', 'Tips', 'Skor', 'Band', 'Mode', 'Reading', 'Listening', 'Writing', 'Speaking', 'Grammar', 'IELTS', 'True', 'False', 'Not', 'Given']);
    const guess = boldMatches.find(w => !stopWords.has(w)) || (this._recentWords[0] || '');
    const meaningGuess = msg.text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);

    const { wrap, close } = this._openInlineModal(
      'ai-vocab-modal',
      '➕ Simpan ke Flashcards',
      `
        <form id="ai-vocab-form" style="display:grid;gap:10px;">
          <label style="display:grid;gap:4px;font-size:0.84rem;">
            <span><strong>Kata / Frasa Inggris</strong></span>
            <input id="ai-vb-word" type="text" value="${escapeHtml(guess)}" placeholder="mis. surge" required style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--color-border,#cbd5e1);background:var(--color-surface-alt,#f8fafc);color:inherit;"/>
          </label>
          <label style="display:grid;gap:4px;font-size:0.84rem;">
            <span><strong>Arti Singkat (ID)</strong></span>
            <textarea id="ai-vb-meaning" rows="2" placeholder="Arti atau catatan singkat..." style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--color-border,#cbd5e1);background:var(--color-surface-alt,#f8fafc);color:inherit;">${escapeHtml(meaningGuess)}</textarea>
          </label>
          <label style="display:grid;gap:4px;font-size:0.84rem;">
            <span><strong>Contoh Kalimat (opsional)</strong></span>
            <input id="ai-vb-example" type="text" placeholder="mis. There was a sharp surge in demand." style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--color-border,#cbd5e1);background:var(--color-surface-alt,#f8fafc);color:inherit;"/>
          </label>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
            <button type="button" data-modal-close class="btn btn-secondary">Batal</button>
            <button type="submit" class="btn btn-primary">Simpan ke Flashcards</button>
          </div>
        </form>
      `
    );
    wrap.querySelector('#ai-vb-word')?.focus();
    wrap.querySelector('#ai-vocab-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const cleanWord = String(wrap.querySelector('#ai-vb-word')?.value || '').trim();
      const cleanMeaning = String(wrap.querySelector('#ai-vb-meaning')?.value || '-').trim();
      const cleanExample = String(wrap.querySelector('#ai-vb-example')?.value || '').trim();
      if (!cleanWord) return;
      const today = this._todayKey();
      let saved = false;
      store.update(s => {
        s.dailyStudy = s.dailyStudy || {};
        s.dailyStudy.vocabBank = Array.isArray(s.dailyStudy.vocabBank) ? s.dailyStudy.vocabBank : [];
        if (s.dailyStudy.vocabBank.some(v => String(v.word).toLowerCase() === cleanWord.toLowerCase())) return;
        s.dailyStudy.vocabBank.unshift({
          id: `vb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          word: cleanWord,
          meaning: cleanMeaning || '-',
          example: cleanExample,
          source: `AI Coach (${today})`,
          intervalIdx: 0,
          nextReviewDate: this._addDaysKey(today, 1),
          createdAt: Date.now()
        });
        saved = true;
      });
      close();
      if (saved) {
        this.recordRecentWord(cleanWord);
        showToast(`✅ "${cleanWord}" masuk ke Bank Belajar Harian & Flashcards!`, 'success');
        if (typeof onSaved === 'function') onSaved();
      } else {
        showToast(`Kata "${cleanWord}" sudah ada di Bank Kosakata.`, 'info');
      }
    });
  }

  recordRecentWord(wordText) {
    const clean = String(wordText || '').trim().split(/\s+/)[0].replace(/[^a-zA-Z'-]/g, '');
    if (!clean || clean.length < 2) return;
    const list = this._recentWords.filter(w => w.toLowerCase() !== clean.toLowerCase());
    list.unshift(clean);
    this._recentWords = list.slice(0, 8);
    try { localStorage.setItem('ielts_ai_recent_words', JSON.stringify(this._recentWords)); } catch {}
    this._syncMemoryToStore();
  }

  recordRecentMenu(routeKey) {
    const info = ROUTE_CONTEXT_HINTS[routeKey] || { title: routeKey };
    const label = info.title || routeKey;
    if (this._recentMenus[0] === label) return;
    this._recentMenus = [label, ...this._recentMenus.filter(m => m !== label)].slice(0, 4);
    try { localStorage.setItem('ielts_ai_recent_menus', JSON.stringify(this._recentMenus)); } catch {}
    this._syncMemoryToStore();
  }

  recordRecentTopic(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length < 8) return;
    const snippet = clean.slice(0, 70);
    this._recentTopics = [snippet, ...this._recentTopics.filter(t => t !== snippet)].slice(0, 5);
    try { localStorage.setItem('ielts_ai_recent_topics', JSON.stringify(this._recentTopics)); } catch {}
    this._syncMemoryToStore();
  }

  saveChatHistory() {
    try {
      const clean = this.messages.filter(m => !m.isError);
      if (clean.length > 20) {
        const dropped = clean.slice(0, clean.length - 20);
        const snippets = dropped
          .filter(m => m.role === 'user')
          .map(m => String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 65))
          .filter(Boolean);
        if (snippets.length) {
          const merged = [this._rollingSummary, snippets.join('; ')].filter(Boolean).join(' | ');
          this._rollingSummary = merged.length > 480 ? merged.slice(merged.length - 480) : merged;
          localStorage.setItem('ielts_ai_rolling_summary', this._rollingSummary);
        }
      }
      const compact = clean.slice(-20);
      localStorage.setItem('ielts_ai_chat_history', JSON.stringify(compact));
    } catch {}
    this._syncMemoryToStore();
  }

  capturePersonalFactFromText(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length < 10 || clean.length > 180) return;
    const isPersonal = /(aku|saya|gue|ku)\s+(kerja|bekerja|tinggal|kuliah|sekolah|hobi|suka|pengen|ingin|target|susah|kesulitan|sering salah|jurusan|asal)|\b(i work|i live|i study|i love|my hobby|my job|my goal|i struggle with)\b/i.test(clean);
    if (!isPersonal) return;
    const snippet = clean.slice(0, 110);
    if (this._personalFacts.some(f => f.toLowerCase() === snippet.toLowerCase())) return;
    this._personalFacts = [snippet, ...this._personalFacts].slice(0, 8);
    try { localStorage.setItem('ielts_ai_personal_facts', JSON.stringify(this._personalFacts)); } catch {}
    this._syncMemoryToStore();
  }

  recordWeakTrap(skillLabel) {
    const key = String(skillLabel || 'General').trim();
    if (!key) return;
    this._weakTraps[key] = (Number(this._weakTraps[key]) || 0) + 1;
    try { localStorage.setItem('ielts_ai_weak_traps', JSON.stringify(this._weakTraps)); } catch {}
    this._syncMemoryToStore();
  }

  openMemoryManager() {
    const persistAllMem = () => {
      try {
        localStorage.setItem('ielts_ai_personal_facts', JSON.stringify(this._personalFacts));
        localStorage.setItem('ielts_ai_weak_traps', JSON.stringify(this._weakTraps));
        localStorage.setItem('ielts_ai_rolling_summary', this._rollingSummary || '');
        localStorage.setItem('ielts_ai_recent_words', JSON.stringify(this._recentWords));
        localStorage.setItem('ielts_ai_recent_menus', JSON.stringify(this._recentMenus));
        localStorage.setItem('ielts_ai_recent_topics', JSON.stringify(this._recentTopics));
      } catch {}
      this._syncMemoryToStore();
    };

    const renderBody = () => {
      const trapEntries = Object.entries(this._weakTraps || {});
      const trapHtml = trapEntries.length
        ? trapEntries.map(([k, v]) => `<span style="padding:3px 9px;border-radius:999px;background:rgba(217,119,6,0.12);font-size:0.76rem;">${escapeHtml(k)}: <strong>${Number(v)}x</strong></span>`).join(' ')
        : '<small style="color:var(--color-text-muted);">Belum ada data jebakan.</small>';

      const factsHtml = this._personalFacts.length
        ? this._personalFacts.map((f, i) => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:var(--color-surface-alt,#f8fafc);border:1px solid var(--color-border,#e2e8f0);font-size:0.83rem;">
              <span style="flex:1;line-height:1.35;">${escapeHtml(f)}</span>
              <button type="button" data-del-fact="${i}" class="btn btn-secondary" title="Hapus fakta ini" style="min-height:24px;padding:1px 7px;font-size:0.76rem;flex-shrink:0;">✕</button>
            </div>
          `).join('')
        : '<small style="color:var(--color-text-muted);">Belum ada — otomatis terisi saat kamu bercerita atau tambah di bawah.</small>';

      return `
        <div style="display:grid;gap:12px;font-size:0.84rem;">
          <small style="color:var(--color-text-muted);line-height:1.35;">Tersinkron otomatis ke Supabase saat login sehingga memori ikut terbawa antara laptop & HP.</small>

          <div style="display:grid;gap:6px;">
            <strong>Fakta Pribadi (${this._personalFacts.length}/8)</strong>
            <div style="display:grid;gap:6px;">${factsHtml}</div>
            <form id="ai-mem-add-form" style="display:flex;gap:6px;margin-top:2px;">
              <input id="ai-mem-fact-input" type="text" placeholder="Tambah fakta (mis. Kerja di IT, suka kopi)" style="flex:1;padding:7px 10px;border-radius:10px;border:1px solid var(--color-border,#cbd5e1);background:var(--color-surface-alt,#f8fafc);color:inherit;font-size:0.83rem;"/>
              <button type="submit" class="btn btn-primary" style="min-height:34px;padding:4px 12px;font-size:0.82rem;">+ Tambah</button>
            </form>
          </div>

          <div style="display:grid;gap:4px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>Jebakan Terdeteksi</strong>
              ${trapEntries.length ? '<button type="button" id="ai-mem-reset-traps" class="btn btn-secondary" style="min-height:24px;padding:2px 8px;font-size:0.72rem;">Reset</button>' : ''}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">${trapHtml}</div>
          </div>

          <div style="display:grid;gap:4px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>Ringkasan Obrolan Lama</strong>
              ${this._rollingSummary ? '<button type="button" id="ai-mem-reset-sum" class="btn btn-secondary" style="min-height:24px;padding:2px 8px;font-size:0.72rem;">Reset</button>' : ''}
            </div>
            <div style="padding:8px 10px;border-radius:10px;background:var(--color-surface-alt,#f8fafc);border:1px solid var(--color-border,#e2e8f0);font-size:0.79rem;color:var(--color-text-muted);line-height:1.4;">
              ${this._rollingSummary ? escapeHtml(this._rollingSummary) : 'Belum ada ringkasan (otomatis terbuat setelah > 20 pesan).'}
            </div>
          </div>

          <div style="font-size:0.79rem;color:var(--color-text-muted);">
            <strong>Kata terakhir:</strong> ${this._recentWords.length ? escapeHtml(this._recentWords.join(', ')) : '-'}<br/>
            <strong>Alur menu:</strong> ${this._recentMenus.length ? escapeHtml(this._recentMenus.join(' → ')) : '-'}
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:6px;border-top:1px solid var(--color-border,#e2e8f0);">
            <button type="button" id="ai-mem-reset-all" class="btn btn-secondary" style="min-height:32px;padding:4px 10px;font-size:0.78rem;color:#b91c1c;">Reset Semua Memori</button>
            <button type="button" data-modal-close class="btn btn-primary" style="min-height:32px;padding:4px 14px;font-size:0.82rem;">Tutup</button>
          </div>
        </div>
      `;
    };

    const { wrap } = this._openInlineModal('ai-memory-modal', '🧠 Kelola Memori AI', `<div id="ai-mem-inner">${renderBody()}</div>`);

    const bindInner = () => {
      const inner = wrap.querySelector('#ai-mem-inner');
      if (!inner) return;
      inner.innerHTML = renderBody();
      inner.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', () => wrap.remove()));
      inner.querySelectorAll('[data-del-fact]').forEach(b => {
        b.addEventListener('click', () => {
          const i = Number(b.getAttribute('data-del-fact'));
          this._personalFacts.splice(i, 1);
          persistAllMem();
          showToast('Fakta pribadi dihapus.', 'info');
          bindInner();
        });
      });
      inner.querySelector('#ai-mem-add-form')?.addEventListener('submit', e => {
        e.preventDefault();
        const inp = inner.querySelector('#ai-mem-fact-input');
        const clean = String(inp?.value || '').trim().slice(0, 110);
        if (!clean) return;
        this._personalFacts = [clean, ...this._personalFacts.filter(f => f.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
        persistAllMem();
        showToast('✅ Fakta pribadi disimpan!', 'success');
        bindInner();
      });
      inner.querySelector('#ai-mem-reset-traps')?.addEventListener('click', () => {
        this._weakTraps = {};
        persistAllMem();
        showToast('Catatan jebakan direset.', 'info');
        bindInner();
      });
      inner.querySelector('#ai-mem-reset-sum')?.addEventListener('click', () => {
        this._rollingSummary = '';
        persistAllMem();
        showToast('Ringkasan obrolan lama direset.', 'info');
        bindInner();
      });
      inner.querySelector('#ai-mem-reset-all')?.addEventListener('click', () => {
        if (!window.confirm('Yakin hapus semua memori AI (fakta pribadi, jebakan, kata terakhir, dan ringkasan lama)?')) return;
        this._personalFacts = [];
        this._weakTraps = {};
        this._rollingSummary = '';
        this._recentWords = [];
        this._recentMenus = [];
        this._recentTopics = [];
        persistAllMem();
        showToast('Semua memori AI telah direset.', 'info');
        bindInner();
      });
    };
    bindInner();
  }

  buildMemorySummary() {
    const chunks = [];
    if (this._personalFacts.length) {
      chunks.push(`Fakta pribadi & gaya belajar pengguna (pakai untuk contoh nyata yang relatable): ${this._personalFacts.slice(0, 6).join(' | ')}`);
    }
    const trapEntries = Object.entries(this._weakTraps || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (trapEntries.length) {
      chunks.push(`Area jebakan yang paling sering muncul: ${trapEntries.map(([k, v]) => `${k} (${v}x)`).join(', ')}`);
    }
    if (this._rollingSummary) {
      chunks.push(`Ringkasan obrolan lama (jangan lupa konteks ini): ${this._rollingSummary}`);
    }
    if (this._recentWords.length) {
      chunks.push(`Kosakata terakhir yang dipelajari: ${this._recentWords.join(', ')}`);
    }
    if (this._recentMenus.length) {
      chunks.push(`Alur menu yang baru dikunjungi: ${this._recentMenus.join(' → ')}`);
    }
    if (this._recentTopics.length) {
      chunks.push(`Topik obrolan sebelumnya: ${this._recentTopics.slice(0, 4).join(' | ')}`);
    }
    try {
      const errs = (store.getState().dailyStudy?.errorBank || []).slice(0, 3);
      if (errs.length) {
        const summary = errs.map(e => e.item || e.topic || e.category || '').filter(Boolean).join('; ');
        if (summary) chunks.push(`Pola kesalahan terbaru di Error Bank: ${summary}`);
      }
    } catch {}
    return chunks.length ? `MEMORI BELAJAR PENGGUNA (gunakan secara alami agar obrolan terasa nyambung & mengalir):\n- ${chunks.join('\n- ')}` : '';
  }

  handleOfficialQuizSubmit(detail) {
    if (!detail || !Array.isArray(detail.wrongItems) || detail.wrongItems.length === 0) return;
    if (this.isLoading) return;
    const cfg = this.getAiConfig();
    if (!cfg.apiKey && !APP_CONFIG.USE_GEMINI_PROXY) return;

    const sig = `evt|${detail.module}|${detail.title}|${detail.correct}/${detail.total}|${detail.wrongItems.length}`;
    if (this._lastAutoDistractorSig === sig) return;
    this._lastAutoDistractorSig = sig;

    const itemsText = detail.wrongItems.slice(0, 3).map((w, i) => (
      `${i + 1}. Soal: "${String(w.prompt).slice(0, 180)}" | Jawaban saya: "${w.userAnswer}" | Kunci: "${w.correctAnswer}"${w.explanation ? ` | Pembahasan singkat: "${String(w.explanation).slice(0, 200)}"` : ''}`
    )).join('\n');

    this.recordWeakTrap(detail.module || 'General');
    this.recordRecentTopic(`Detektif Jebakan ${detail.title}`);
    showToast(`🕵️ Detektif Jebakan membedah ${detail.wrongItems.length} jawaban kurang tepat...`, 'info');
    this.openDrawer();
    this.sendMessage(
      `🕵️ Mode Detektif Jebakan Otomatis (data resmi ${detail.module}: ${detail.title}, skor ${detail.correct}/${detail.total}).\n` +
      `Soal yang salah:\n${itemsText}\n\n` +
      'Pilih 1 soal paling menjebak di atas lalu bedah singkat dengan 3 bagian:\n' +
      '1. **Tipe Jebakan**: sebutkan jenis distractor-nya (mis. Partial Paraphrase / Extreme Qualifier / Keyword Trap / Tense Shift / Self-Correction Audio).\n' +
      '2. **Kenapa Terasa Benar**: jelaskan mengapa jawaban saya mengecoh dibanding kunci sebenarnya.\n' +
      '3. **Aturan Anti-Jebakan**: 1 trik singkat untuk soal berikutnya.'
    );
  }

  scheduleAutoDistractorCheck(delayMs = 900) {
    if (this._autoDistractorTimer) clearTimeout(this._autoDistractorTimer);
    this._autoDistractorTimer = setTimeout(() => {
      this._autoDistractorTimer = null;
      this.triggerDistractorCheck(true);
    }, delayMs);
  }

  triggerDistractorCheck(isAuto = false) {
    const isRL = ['reading', 'listening', 'daily-study'].includes(this.currentRoute);
    const mainEl = document.getElementById('main-content');
    const rawText = (mainEl?.innerText || '').replace(/\s+/g, ' ').trim();
    const routeInfo = ROUTE_CONTEXT_HINTS[this.currentRoute] || ROUTE_CONTEXT_HINTS.dashboard;

    if (isAuto) {
      if (this.isLoading || !isRL || rawText.length < 40) return;
      const cfg = this.getAiConfig();
      const hasAi = Boolean(cfg.apiKey || APP_CONFIG.USE_GEMINI_PROXY);
      if (!hasAi) return;
    } else {
      this.openDrawer();
      if (!isRL || rawText.length < 40) {
        this.sendMessage(
          'Aktifkan mode Detektif Jebakan untuk Reading & Listening: jelaskan singkat 3 jenis jebakan paling sering muncul di IELTS (misalnya Extreme Qualifier, Partial Paraphrase, dan Self-Correction di audio) lalu tawarkan untuk membedah soal atau opsi yang saya tempel di sini.'
        );
        return;
      }
    }

    const hasResult = /pembahasan:|hasil sesi|benar\s*\(|\d+\s*\/\s*\d+\s*benar|salah|incorrect|kurang tepat|✗|✕/i.test(rawText);
    const wrongSnippets = [];
    if (mainEl) {
      mainEl.querySelectorAll('.is-wrong, .wrong, .incorrect, [data-correct="false"], .quiz-feedback, .explanation').forEach(el => {
        const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
        if (t && t.length > 8 && wrongSnippets.length < 4) {
          wrongSnippets.push(t.slice(0, 260));
        }
      });
    }

    if (isAuto) {
      if (!hasResult) return;
      const scoreMatch = rawText.match(/(\d+)\s*\/\s*(\d+)\s*benar/i);
      const isPerfect = scoreMatch && Number(scoreMatch[2]) > 0 && Number(scoreMatch[1]) === Number(scoreMatch[2]);
      if (isPerfect) return;
      const hasWrong = wrongSnippets.length > 0
        || (scoreMatch && Number(scoreMatch[1]) < Number(scoreMatch[2]))
        || /salah|incorrect|kurang tepat|✗|✕/i.test(rawText);
      if (!hasWrong) return;
      const sig = `${this.currentRoute}|${rawText.slice(0, 180)}|${wrongSnippets.length}`;
      if (this._lastAutoDistractorSig === sig) return;
      this._lastAutoDistractorSig = sig;
      showToast('🕵️ Detektif Jebakan menemukan opsi mengecoh — sedang dibedah otomatis...', 'info');
      this.openDrawer();
    }

    const focusBlock = wrongSnippets.length
      ? `Potongan feedback/opsi yang salah terdeteksi di layar:\n- ${wrongSnippets.join('\n- ')}`
      : `Cuplikan layar aktif (${routeInfo.title}):\n"${rawText.slice(0, 2600)}"`;

    if (hasResult) {
      this.recordRecentTopic(`Detektif Jebakan ${routeInfo.title}`);
      this.sendMessage(
        `🕵️ Mode Detektif Jebakan (${routeInfo.title} — hasil sudah tampil${isAuto ? ', otomatis' : ''}).\n${focusBlock}\n\n` +
        'Pilih 1 soal yang paling menjebak/salah di atas (jangan mengarang soal yang tidak tertulis di layar). Bedah dengan 3 bagian ringkas:\n' +
        '1. **Tipe Jebakan**: sebutkan jenis distractor-nya (mis. Partial Paraphrase / Extreme Qualifier / Keyword Trap / Tense Shift / Self-Correction Audio).\n' +
        '2. **Kenapa Terasa Benar**: jelaskan alasan psikologis/kebahasaan opsi salah itu mengecoh dibanding bukti asli teks/transkrip.\n' +
        '3. **Aturan Anti-Jebakan**: 1 trik singkat yang bisa langsung saya pakai di soal berikutnya.'
      );
    } else {
      this.recordRecentTopic(`Detektif Jebakan ${routeInfo.title} (pre-submit)`);
      this.sendMessage(
        `🕵️ Mode Detektif Jebakan (${routeInfo.title} — belum disubmit, JANGAN bocorkan jawaban benar).\n${focusBlock}\n\n` +
        'Berperanlah sebagai detektif partner: soroti 1 kalimat/opsi yang tampak berpotensi menjadi jebakan (mis. kata ekstrem, angka pengecoh, atau parafrase setengah benar) lalu minta saya menebak bagian mana jebakannya sebelum saya menjawab.'
      );
    }
  }

  triggerTeachBack() {
    const snap = this.extractCurrentFocusSnapshot();
    this.openDrawer();
    this.sendMessage(`Mainkan peran teman yang belum paham tentang materi yang sedang kubuka (${snap.title}: "${snap.detail.slice(0, 220)}"). Minta aku menjelaskannya balik dengan bahasaku sendiri dalam 2 kalimat, tanpa membocorkan jawabannya dulu.`);
  }

  triggerSessionRecap() {
    this.openDrawer();
    const wordsNote = this._recentWords.length ? ` Kata yang baru kulihat: ${this._recentWords.join(', ')}.` : '';
    this.sendMessage(`Berikan rekap penutup sesi belajar 30 detik yang singkat dan memotivasi (3 poin saja): (1) satu progres/usaha bagus hari ini, (2) satu kata atau pola wajib diingat,${wordsNote} dan (3) satu fokus kecil untuk besok.`);
  }

  syncGuideUI() {
    const btn = document.getElementById('ai-guide-toggle-btn');
    if (btn) {
      btn.textContent = this.guideMode ? '🧭 Mode Pemandu: ON' : '🧭 Mode Pemandu: OFF';
      btn.style.background = this.guideMode ? '#0d9488' : '';
      btn.style.color = this.guideMode ? '#fff' : '';
    }
    const distBtn = document.getElementById('ai-distractor-btn');
    if (distBtn) {
      const isRL = ['reading', 'listening', 'daily-study'].includes(this.currentRoute);
      distBtn.style.borderColor = isRL ? '#d97706' : '';
      distBtn.style.fontWeight = isRL ? '700' : '';
    }
    const pill = document.getElementById('ai-floating-guide-pill');
    if (pill) {
      pill.classList.toggle('hidden', !this.guideMode);
    }
  }

  toggleGuideMode() {
    if (this.guideMode) {
      this.stopGuideMode();
      showToast('Mode Pemandu AI dimatikan.', 'info');
      return;
    }
    const cfg = this.getAiConfig();
    const useProxy = Boolean(APP_CONFIG.USE_GEMINI_PROXY) && !cfg.apiKey;
    if (!useProxy && !cfg.apiKey) {
      showToast('Login atau masukkan API Key pribadi terlebih dahulu untuk Mode Pemandu AI.', 'warning');
      return;
    }
    this.guideMode = true;
    this._lastGuideSignature = '';
    this.syncGuideUI();
    showToast('🧭 Mode Pemandu AI aktif! Setiap buka menu atau klik Lanjut, AI akan menjelaskan otomatis.', 'success');
    this.runGuideNarration(true);
  }

  stopGuideMode() {
    this.guideMode = false;
    if (this._guideTimer) { clearTimeout(this._guideTimer); this._guideTimer = null; }
    this.stopSpeaking();
    this.syncGuideUI();
  }

  scheduleGuideNarration(reason = 'next', delayMs = 650) {
    if (!this.guideMode) return;
    if (this._guideTimer) clearTimeout(this._guideTimer);
    this._guideTimer = setTimeout(() => {
      this._guideTimer = null;
      this.runGuideNarration(false, reason);
    }, delayMs);
  }

  extractCurrentFocusSnapshot() {
    const mainEl = document.getElementById('main-content');
    const route = this.currentRoute || 'dashboard';
    const info = ROUTE_CONTEXT_HINTS[route] || ROUTE_CONTEXT_HINTS.dashboard;
    if (!mainEl) return { signature: route, title: info.title, detail: '' };

    // Flashcards Kosakata: baca kata aktif secara spesifik
    if (route === 'vocabulary') {
      const fcWord = mainEl.querySelector('.fc-word, .flashcard-word, .flashcard-front strong, .flashcard-front h2, .flashcard-front h3');
      const cardText = (mainEl.querySelector('.flashcard, .fc-card, .card')?.innerText || mainEl.innerText).replace(/\s+/g, ' ').trim();
      const head = fcWord ? fcWord.innerText.trim() : cardText.slice(0, 100);
      return {
        signature: `vocab:${head}`,
        title: info.title,
        detail: cardText.slice(0, 800),
        isVocab: true
      };
    }

    // Speaking Mirroring: prioritaskan kalimat mirroring aktif
    if (route === 'speaking') {
      const mirrorInput = document.getElementById('mirror-target-input');
      const mirrorTxt = mirrorInput ? mirrorInput.value.trim() : '';
      const heading = (mainEl.querySelector('h2, h3')?.innerText || '').trim();
      return {
        signature: `speaking:${mirrorTxt.slice(0, 80) || heading}`,
        title: info.title,
        detail: mirrorTxt
          ? `Kalimat Mirroring aktif: "${mirrorTxt}"\nRingkasan halaman: ${mainEl.innerText.replace(/\s+/g, ' ').trim().slice(0, 600)}`
          : mainEl.innerText.replace(/\s+/g, ' ').trim().slice(0, 850)
      };
    }

    // Writing Studio: baca judul soal & prompt aktif
    if (route === 'writing') {
      const sel = document.getElementById('writing-task-select');
      const selectedTitle = sel && sel.selectedOptions?.[0] ? sel.selectedOptions[0].text : '';
      return {
        signature: `writing:${selectedTitle}`,
        title: info.title,
        detail: `Tugas aktif: ${selectedTitle}\n${mainEl.innerText.replace(/\s+/g, ' ').trim().slice(0, 900)}`
      };
    }

    // Menu lainnya (Reading, Listening, Grammar, Daily Study, Mock Test, Dashboard, Curriculum)
    const activeHead = (mainEl.querySelector('h1, h2, h3, .card-title')?.innerText || '').trim();
    const sel = mainEl.querySelector('select');
    const selTxt = sel && sel.selectedOptions?.[0] ? sel.selectedOptions[0].text : '';
    const snippet = mainEl.innerText.replace(/\s+/g, ' ').trim().slice(0, 900);
    return {
      signature: `${route}:${activeHead}:${selTxt}:${snippet.slice(0, 80)}`,
      title: info.title,
      detail: snippet
    };
  }

  async runGuideNarration(force = false, reason = 'manual') {
    const cfg = this.getAiConfig();
    const useProxy = Boolean(APP_CONFIG.USE_GEMINI_PROXY) && !cfg.apiKey;
    if (!useProxy && !cfg.apiKey) return;

    const snap = this.extractCurrentFocusSnapshot();
    if (!force && snap.signature === this._lastGuideSignature) return;
    if (this._guideBusy) return;

    this._lastGuideSignature = snap.signature;
    this._guideBusy = true;
    this.stopSpeaking();

    const statusEl = document.getElementById('ai-floating-guide-status');
    if (statusEl) statusEl.textContent = '🧭 Menjelaskan...';

    if (snap.isVocab) {
      const mWord = snap.signature.replace(/^vocab:/, '').trim();
      this.recordRecentWord(mWord);
    }
    const personaNote = this.getPersonaInstruction();
    const promptText = snap.isVocab
      ? `${personaNote}\nPengguna sedang membuka kartu **Flashcards Kosakata**:\n"${snap.detail}"\nGunakan rumus 3 langkah dalam 3 kalimat pendek yang enak didengar (tanpa simbol markdown):\n1. Inti cepat: sebutkan kata utamanya, arti tepat, dan analogi singkat yang mudah dibayangkan.\n2. Jangkar nyata: 1 contoh kalimat alami + terjemahan singkat.\n3. Pancingan obrolan: 1 pertanyaan pendek mengajak pengguna membuat kalimat sendiri atau menghubungkannya ke kesehariannya.`
      : `${personaNote}\nPengguna baru saja ${reason === 'route' ? 'membuka menu' : 'berpindah/menekan Lanjut di menu'} **${snap.title}**.\nKonten aktif di layar:\n"${snap.detail}"\n${this._recentWords.length ? `Kata Flashcard terakhir pengguna: ${this._recentWords.join(', ')}.\n` : ''}Gunakan rumus 3 langkah dalam 2–4 kalimat pendek yang enak didengar (tanpa markdown): inti materi aktif ini, 1 contoh atau sudut pandang nyata, dan 1 pertanyaan pancingan singkat supaya terasa seperti teman ngobrol belajar.`;

    const modelId = this.getEffectiveModel();
    const reqPayload = {
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 360
      }
    };

    try {
      let targetUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
      let headers = { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey };
      let bodyObj = reqPayload;

      if (useProxy) {
        const accessToken = await getAccessToken();
        if (!accessToken) {
          this.stopGuideMode();
          showToast('Silakan login terlebih dahulu untuk Mode Pemandu AI.', 'warning');
          return;
        }
        targetUrl = APP_CONFIG.GEMINI_PROXY_URL;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}` };
        bodyObj = { model: modelId, ...reqPayload };
      }

      const res = await fetch(targetUrl, { method: 'POST', headers, body: JSON.stringify(bodyObj) });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);

      const replyText = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (!replyText) return;

      this.messages.push({ role: 'assistant', text: `🧭 **Pemandu (${snap.title}):**\n${replyText}` });
      this.renderMessages();
      // Selalu bacakan di Mode Pemandu (kecuali user sudah menekan Stop saat request berlangsung)
      if (this.guideMode || force) {
        const prevAuto = this.getAiConfig().autoSpeak;
        if (typeof this.speakText === 'function') {
          this.speakText(replyText);
        } else {
          // Force TTS temporarily
          const st = store.getState();
          st.ai = st.ai || {};
          const orig = st.ai.autoSpeak;
          st.ai.autoSpeak = true;
          this.speakReply(replyText);
          st.ai.autoSpeak = orig;
          void prevAuto;
        }
      }
    } catch (err) {
      showToast(`Pemandu AI gagal: ${err.message}`, 'error');
    } finally {
      this._guideBusy = false;
      if (statusEl) statusEl.textContent = '🧭 Pemandu Aktif';
    }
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
    this.recordRecentTopic(userText);
    this.capturePersonalFactFromText(userText);
    this.saveChatHistory();
    this.isLoading = true;
    this.renderMessages();

    const sendBtn = document.getElementById('ai-send-btn');
    if (sendBtn) sendBtn.disabled = true;

    const modelId = this.getEffectiveModel();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;

    const historyContents = this.messages
      .slice(1)
      .filter(m => !m.isError)
      .slice(-20)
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
      this.saveChatHistory();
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
