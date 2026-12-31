import { injectIcons, fetchJSON, openModal, closeModal, showToast } from './utils.js';
import { store } from './storage.js';
import { Router } from './router.js';
import { initNavigation, setActiveNav } from './navigation.js';
import { evaluateAchievements, renderAchievementsView } from './achievements.js';
import { renderDashboard } from './dashboard.js';
import { startStudyTimer } from './gamification.js';
import { normalizeAppData } from './data-adapter.js';
import { renderCurriculumView } from './curriculum.js';
import { renderOnboardingModal } from './onboarding.js';
import { renderPlacementView } from './placement.js';
import { renderVocabularyView } from './vocabulary.js';
import { renderGrammarView } from './grammar.js';
import { renderListeningView } from './listening.js';
import { renderReadingView } from './reading.js';
import { renderWritingView } from './writing.js';
import { renderSpeakingView } from './speaking.js';
import { renderMockTestView } from './mock-test.js';
import { aiAssistant } from './ai-assistant.js';
import {
  initSupabaseSync,
  signInWithEmail,
  signUpWithEmail,
  sendPasswordReset,
  updateAccountPassword,
  signOutAccount,
  pushUserProgressNow,
  getCurrentUser
} from './supabase-sync.js';

// Ubah ke false jika suatu saat ingin mengembalikan mode bebas akses tanpa login
const REQUIRE_LOGIN = true;

let APP_DATA = {};
let activeRouter = null;

async function loadAllData() {
  const [curr, les, voc, gram, lis, read, wrt, spk, qz, mock, ach] = await Promise.all([
    fetchJSON('data/curriculum.json'),
    fetchJSON('data/lessons.json'),
    fetchJSON('data/vocabulary.json'),
    fetchJSON('data/grammar.json'),
    fetchJSON('data/listening.json'),
    fetchJSON('data/reading.json'),
    fetchJSON('data/writing.json'),
    fetchJSON('data/speaking.json'),
    fetchJSON('data/quizzes.json'),
    fetchJSON('data/mock-tests.json'),
    fetchJSON('data/achievements.json')
  ]);

  APP_DATA = normalizeAppData({
    curriculum: curr?.levels,
    lessons: les?.lessons,
    vocabulary: voc?.vocabulary,
    grammar: gram?.topics,
    listening: lis?.sets,
    reading: read?.passages,
    writing: wrt?.tasks,
    writingRubric: wrt?.rubric,
    speaking: spk?.questions,
    cueCards: spk?.cueCards,
    speakingRubric: spk?.rubric,
    placement: qz?.placement,
    moduleQuizzes: qz?.moduleQuizzes,
    mockPackages: mock?.packages,
    achievements: ach?.achievements
  });
}

function updateAuthButtonUI(user) {
  const labelEl = document.getElementById('auth-btn-label');
  if (!labelEl) return;
  labelEl.textContent = user ? (user.email?.split('@')[0] || 'Akun') : 'Masuk';
}

function openNewPasswordModal() {
  openModal(
    'Buat Password Baru',
    `
      <form id="new-password-form" style="display:flex;flex-direction:column;gap:10px;">
        <p style="font-size:0.9rem;opacity:0.85;">
          Masukkan password baru untuk akun Anda (minimal 6 karakter).
        </p>
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span>Password Baru</span>
          <input id="new-password-input" type="password" minlength="6" placeholder="Minimal 6 karakter" required style="padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span>Konfirmasi Password Baru</span>
          <input id="confirm-password-input" type="password" minlength="6" placeholder="Ulangi password baru" required style="padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;" />
        </label>
        <button id="save-new-password-btn" type="submit" class="btn btn-primary" style="margin-top:6px;">
          Simpan Password Baru
        </button>
      </form>
    `
  );

  document.getElementById('new-password-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('save-new-password-btn');
    const pw = document.getElementById('new-password-input')?.value || '';
    const confirmPw = document.getElementById('confirm-password-input')?.value || '';

    if (pw !== confirmPw) {
      showToast('Konfirmasi password tidak cocok.', 'error');
      return;
    }

    if (btn) btn.disabled = true;
    try {
      await updateAccountPassword(pw);
      closeModal();
      showToast('Password berhasil diperbarui!', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal memperbarui password.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

function renderLoginWall(mainContainer) {
  setActiveNav('dashboard', 'Masuk Diperlukan');

  mainContainer.innerHTML = `
    <div class="card" style="max-width:460px;margin:24px auto;">
      <h2 style="margin-bottom:8px;">🔐 Login Wajib untuk Mengakses IELTS Academy</h2>
      <p style="margin-bottom:16px;opacity:0.85;">
        Silakan masuk atau daftar akun terlebih dahulu agar progres belajar Anda tersimpan aman di cloud.
      </p>
      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <button id="wall-tab-login" type="button" class="btn btn-primary">Masuk</button>
        <button id="wall-tab-register" type="button" class="btn btn-secondary">Daftar Baru</button>
      </div>
      <form id="wall-auth-form" style="display:flex;flex-direction:column;gap:10px;">
        <div id="wall-name-wrapper" style="display:none;">
          <label style="display:flex;flex-direction:column;gap:4px;">
            <span>Nama Panggilan</span>
            <input id="wall-name-input" type="text" placeholder="Contoh: Galang" style="padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;" />
          </label>
        </div>
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span>Email</span>
          <input id="wall-email-input" type="email" placeholder="nama@email.com" required style="padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;" />
        </label>
        <div id="wall-password-wrapper">
          <label style="display:flex;flex-direction:column;gap:4px;">
            <span>Password</span>
            <input id="wall-password-input" type="password" minlength="6" placeholder="Minimal 6 karakter" required style="padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;" />
          </label>
        </div>
        <button id="wall-submit-btn" type="submit" class="btn btn-primary" style="margin-top:6px;">Masuk</button>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;font-size:0.9rem;">
          <button id="wall-forgot-btn" type="button" style="background:none;border:none;color:var(--color-primary, #2563eb);cursor:pointer;padding:0;text-decoration:underline;">
            Lupa Password?
          </button>
          <button id="wall-back-login-btn" type="button" style="display:none;background:none;border:none;color:var(--color-primary, #2563eb);cursor:pointer;padding:0;text-decoration:underline;">
            Kembali ke Masuk
          </button>
        </div>
      </form>
    </div>
  `;

  // 'login' | 'register' | 'reset'
  let mode = 'login';
  const tabLogin = document.getElementById('wall-tab-login');
  const tabRegister = document.getElementById('wall-tab-register');
  const nameWrapper = document.getElementById('wall-name-wrapper');
  const nameInput = document.getElementById('wall-name-input');
  const passwordWrapper = document.getElementById('wall-password-wrapper');
  const passwordInput = document.getElementById('wall-password-input');
  const submitBtn = document.getElementById('wall-submit-btn');
  const forgotBtn = document.getElementById('wall-forgot-btn');
  const backLoginBtn = document.getElementById('wall-back-login-btn');

  const syncModeUI = () => {
    const isRegister = mode === 'register';
    const isReset = mode === 'reset';

    tabLogin.className = `btn ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`;
    tabRegister.className = `btn ${isRegister ? 'btn-primary' : 'btn-secondary'}`;

    nameWrapper.style.display = isRegister ? 'block' : 'none';
    nameInput.required = isRegister;

    passwordWrapper.style.display = isReset ? 'none' : 'block';
    passwordInput.required = !isReset;

    forgotBtn.style.display = isReset ? 'none' : 'inline';
    backLoginBtn.style.display = isReset ? 'inline' : 'none';

    if (isRegister) {
      submitBtn.textContent = 'Buat Akun';
    } else if (isReset) {
      submitBtn.textContent = 'Kirim Link Reset Password';
    } else {
      submitBtn.textContent = 'Masuk';
    }
  };

  tabLogin?.addEventListener('click', () => {
    mode = 'login';
    syncModeUI();
  });

  tabRegister?.addEventListener('click', () => {
    mode = 'register';
    syncModeUI();
  });

  forgotBtn?.addEventListener('click', () => {
    mode = 'reset';
    syncModeUI();
  });

  backLoginBtn?.addEventListener('click', () => {
    mode = 'login';
    syncModeUI();
  });

  document.getElementById('wall-auth-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const email = document.getElementById('wall-email-input')?.value?.trim() || '';
    const password = passwordInput?.value || '';
    const displayName = nameInput?.value?.trim() || '';

    submitBtn.disabled = true;
    try {
      if (mode === 'register') {
        const res = await signUpWithEmail(email, password, displayName);
        if (res?.session) {
          showToast('Akun berhasil dibuat dan langsung masuk!', 'success');
        } else {
          showToast('Pendaftaran berhasil! Cek email kamu untuk konfirmasi akun.', 'info');
        }
      } else if (mode === 'reset') {
        await sendPasswordReset(email);
        showToast('Link reset password telah dikirim! Silakan cek kotak masuk email kamu.', 'success');
        mode = 'login';
        syncModeUI();
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      showToast(err.message || 'Autentikasi gagal.', 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function openAuthModal() {
  const user = getCurrentUser();

  if (user) {
    openModal(
      'Akun & Sinkronisasi Cloud',
      `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <p>Anda sedang masuk sebagai <strong>${user.email || 'Pengguna'}</strong>.</p>
          <p style="font-size:0.9rem;opacity:0.85;">Progres belajar otomatis tersinkronisasi ke tabel <code>user_progress</code> di Supabase.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
            <button id="sync-now-btn" type="button" class="btn btn-primary">Simpan Progres Sekarang</button>
            <button id="logout-btn" type="button" class="btn btn-secondary">Keluar (Logout)</button>
          </div>
        </div>
      `
    );

    document.getElementById('sync-now-btn')?.addEventListener('click', async () => {
      try {
        await pushUserProgressNow(user.id);
        showToast('Progres berhasil disinkronkan ke cloud!', 'success');
      } catch (err) {
        showToast(err.message || 'Gagal menyinkronkan progres.', 'error');
      }
    });

    document.getElementById('logout-btn')?.addEventListener('click', async () => {
      try {
        await signOutAccount();
        closeModal();
      } catch (err) {
        showToast(err.message || 'Gagal logout.', 'error');
      }
    });
    return;
  }

  // 'login' | 'register' | 'reset'
  let mode = 'login';

  const renderForm = () => {
    const isRegister = mode === 'register';
    const isReset = mode === 'reset';

    let titleText = 'Masuk ke Akun IELTS Academy';
    let submitText = 'Masuk';
    if (isRegister) {
      titleText = 'Daftar Akun IELTS Academy';
      submitText = 'Buat Akun';
    } else if (isReset) {
      titleText = 'Reset Password Akun';
      submitText = 'Kirim Link Reset Password';
    }

    openModal(
      titleText,
      `
        <div style="display:flex;gap:8px;margin-bottom:14px;">
          <button id="tab-login-btn" type="button" class="btn ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}">Masuk</button>
          <button id="tab-register-btn" type="button" class="btn ${isRegister ? 'btn-primary' : 'btn-secondary'}">Daftar Baru</button>
        </div>
        <form id="supabase-auth-form" style="display:flex;flex-direction:column;gap:10px;">
          ${isRegister ? `
            <label style="display:flex;flex-direction:column;gap:4px;">
              <span>Nama Panggilan</span>
              <input id="auth-name-input" type="text" placeholder="Contoh: Galang" required style="padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;" />
            </label>
          ` : ''}
          <label style="display:flex;flex-direction:column;gap:4px;">
            <span>Email</span>
            <input id="auth-email-input" type="email" placeholder="nama@email.com" required style="padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;" />
          </label>
          ${!isReset ? `
            <label style="display:flex;flex-direction:column;gap:4px;">
              <span>Password</span>
              <input id="auth-password-input" type="password" minlength="6" placeholder="Minimal 6 karakter" required style="padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;" />
            </label>
          ` : ''}
          <button id="auth-submit-btn" type="submit" class="btn btn-primary" style="margin-top:6px;">
            ${submitText}
          </button>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;font-size:0.9rem;">
            ${!isReset ? `
              <button id="modal-forgot-btn" type="button" style="background:none;border:none;color:var(--color-primary, #2563eb);cursor:pointer;padding:0;text-decoration:underline;">
                Lupa Password?
              </button>
            ` : `
              <button id="modal-back-login-btn" type="button" style="background:none;border:none;color:var(--color-primary, #2563eb);cursor:pointer;padding:0;text-decoration:underline;">
                Kembali ke Masuk
              </button>
            `}
          </div>
        </form>
      `
    );

    document.getElementById('tab-login-btn')?.addEventListener('click', () => {
      mode = 'login';
      renderForm();
    });

    document.getElementById('tab-register-btn')?.addEventListener('click', () => {
      mode = 'register';
      renderForm();
    });

    document.getElementById('modal-forgot-btn')?.addEventListener('click', () => {
      mode = 'reset';
      renderForm();
    });

    document.getElementById('modal-back-login-btn')?.addEventListener('click', () => {
      mode = 'login';
      renderForm();
    });

    document.getElementById('supabase-auth-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const submitBtn = document.getElementById('auth-submit-btn');
      const email = document.getElementById('auth-email-input')?.value?.trim() || '';
      const password = document.getElementById('auth-password-input')?.value || '';
      const displayName = document.getElementById('auth-name-input')?.value?.trim() || '';

      if (submitBtn) submitBtn.disabled = true;
      try {
        if (mode === 'register') {
          const res = await signUpWithEmail(email, password, displayName);
          closeModal();
          if (res?.session) {
            showToast('Akun berhasil dibuat dan langsung masuk!', 'success');
          } else {
            showToast('Pendaftaran berhasil! Cek email kamu untuk konfirmasi akun.', 'info');
          }
        } else if (mode === 'reset') {
          await sendPasswordReset(email);
          closeModal();
          showToast('Link reset password telah dikirim! Silakan cek kotak masuk email kamu.', 'success');
        } else {
          await signInWithEmail(email, password);
          closeModal();
        }
      } catch (err) {
        showToast(err.message || 'Autentikasi gagal.', 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  };

  renderForm();
}

function renderProtectedApp(main) {
  if (!store.getState().profile?.onboarded) {
    renderOnboardingModal(() => activeRouter.resolve());
  } else {
    activeRouter.resolve();
  }
}

async function bootstrap() {
  injectIcons();
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('app-modal')?.addEventListener('click', e => { if (e.target.id === 'app-modal') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

  const main = document.getElementById('main-content');
  try {
    await loadAllData();
  } catch (err) {
    main.innerHTML = `
      <div class="card">
        <h2>Jalankan Melalui Local HTTP Server</h2>
        <p>Aplikasi ini memuat modul ES6 dan database JSON secara modular. Jalankan perintah berikut di folder <code>IELTS-Academy</code>:</p>
        <pre style="background:var(--color-surface-alt);padding:12px;border-radius:8px;margin:10px 0;overflow-x:auto;">python -m http.server 8000</pre>
        <p>Lalu buka <strong>http://localhost:8000</strong> di browser Anda.</p>
      </div>
    `;
    return;
  }

  store.subscribe(() => evaluateAchievements(APP_DATA.achievements));
  evaluateAchievements(APP_DATA.achievements);
  startStudyTimer();

  const routes = {
    dashboard: { title: 'Dashboard', render: c => renderDashboard(c, APP_DATA, { navigate: r => activeRouter.navigate(r), refresh: () => activeRouter.resolve() }) },
    curriculum: { title: 'Kurikulum & Materi', render: c => renderCurriculumView(c, APP_DATA) },
    placement: { title: 'Placement Test', render: c => renderPlacementView(c, APP_DATA) },
    vocabulary: { title: 'Vocabulary Builder', render: c => renderVocabularyView(c, APP_DATA) },
    grammar: { title: 'Grammar Lab', render: c => renderGrammarView(c, APP_DATA) },
    listening: { title: 'Listening Lab', render: c => renderListeningView(c, APP_DATA) },
    reading: { title: 'Reading Lab', render: c => renderReadingView(c, APP_DATA) },
    writing: { title: 'Writing Studio', render: c => renderWritingView(c, APP_DATA) },
    speaking: { title: 'Speaking Studio', render: c => renderSpeakingView(c, APP_DATA) },
    'mock-test': { title: 'Mock Test Center', render: c => renderMockTestView(c, APP_DATA) },
    achievements: { title: 'Achievements & XP', render: c => renderAchievementsView(c, APP_DATA) }
  };

  aiAssistant.init();

  activeRouter = new Router(routes, (route, def) => {
    if (REQUIRE_LOGIN && !getCurrentUser()) {
      renderLoginWall(main);
      return;
    }
    setActiveNav(route, def.title);
    aiAssistant.setRoute(route);
    def.render(main);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  initNavigation(route => activeRouter.navigate(route));

  document.getElementById('auth-btn')?.addEventListener('click', openAuthModal);

  await initSupabaseSync(
    user => {
      updateAuthButtonUI(user);
      if (REQUIRE_LOGIN && !user) {
        renderLoginWall(main);
        return;
      }
      if (activeRouter) {
        renderProtectedApp(main);
      }
    },
    () => {
      openNewPasswordModal();
    }
  );

  if (!REQUIRE_LOGIN || getCurrentUser()) {
    renderProtectedApp(main);
  } else {
    renderLoginWall(main);
  }

  showToast('IELTS Academy siap digunakan!', 'success');

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('[SW] gagal didaftarkan:', err));
  }
}

bootstrap();
