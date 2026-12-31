import { openModal, closeModal, showToast, escapeHtml } from './utils.js';
import {
  signInWithEmail,
  signUpWithEmail,
  sendPasswordReset,
  updateAccountPassword,
  signOutAccount,
  pushUserProgressNow,
  pullUserProgress,
  getCurrentUser,
  getSyncStatus
} from './supabase-sync.js';

const INPUT_STYLE =
  'padding:8px 10px;border-radius:8px;border:1px solid var(--color-border, #cbd5e1);background:var(--color-surface, #fff);color:inherit;';

function formatSyncBadge(syncInfo) {
  switch (syncInfo?.status) {
    case 'synced':
      return '🟢 Tersinkron dengan cloud';
    case 'syncing':
      return '🟡 Sedang menyinkronkan...';
    case 'error':
      return `🔴 Gagal sinkron: ${escapeHtml(syncInfo.message || 'Coba lagi')}`;
    case 'offline':
      return '⚪ Mode offline/lokal';
    default:
      return '⚪ Siap menyinkronkan';
  }
}

/**
 * Mengikat logika tab & submit form autentikasi (login / register / reset) ke elemen DOM yang sama.
 */
function buildAuthFormHTML(prefix, mode) {
  const isRegister = mode === 'register';
  const isReset = mode === 'reset';

  let submitText = 'Masuk';
  if (isRegister) submitText = 'Buat Akun';
  else if (isReset) submitText = 'Kirim Link Reset Password';

  return `
    <div style="display:flex;gap:8px;margin-bottom:14px;">
      <button id="${prefix}-tab-login" type="button" class="btn ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}">Masuk</button>
      <button id="${prefix}-tab-register" type="button" class="btn ${isRegister ? 'btn-primary' : 'btn-secondary'}">Daftar Baru</button>
    </div>
    <form id="${prefix}-auth-form" style="display:flex;flex-direction:column;gap:10px;">
      ${isRegister ? `
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span>Nama Panggilan</span>
          <input id="${prefix}-name-input" type="text" placeholder="Contoh: Galang" required style="${INPUT_STYLE}" />
        </label>
      ` : ''}
      <label style="display:flex;flex-direction:column;gap:4px;">
        <span>Email</span>
        <input id="${prefix}-email-input" type="email" placeholder="nama@email.com" required style="${INPUT_STYLE}" />
      </label>
      ${!isReset ? `
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span>Password</span>
          <input id="${prefix}-password-input" type="password" minlength="6" placeholder="Minimal 6 karakter" required style="${INPUT_STYLE}" />
        </label>
      ` : ''}
      <button id="${prefix}-submit-btn" type="submit" class="btn btn-primary" style="margin-top:6px;">
        ${submitText}
      </button>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;font-size:0.9rem;">
        ${!isReset ? `
          <button id="${prefix}-forgot-btn" type="button" style="background:none;border:none;color:var(--color-primary, #2563eb);cursor:pointer;padding:0;text-decoration:underline;">
            Lupa Password?
          </button>
        ` : `
          <button id="${prefix}-back-login-btn" type="button" style="background:none;border:none;color:var(--color-primary, #2563eb);cursor:pointer;padding:0;text-decoration:underline;">
            Kembali ke Masuk
          </button>
        `}
      </div>
    </form>
  `;
}

function bindAuthFormHandlers(prefix, mode, { setMode, onSuccess }) {
  document.getElementById(`${prefix}-tab-login`)?.addEventListener('click', () => setMode('login'));
  document.getElementById(`${prefix}-tab-register`)?.addEventListener('click', () => setMode('register'));
  document.getElementById(`${prefix}-forgot-btn`)?.addEventListener('click', () => setMode('reset'));
  document.getElementById(`${prefix}-back-login-btn`)?.addEventListener('click', () => setMode('login'));

  document.getElementById(`${prefix}-auth-form`)?.addEventListener('submit', async e => {
    e.preventDefault();
    const submitBtn = document.getElementById(`${prefix}-submit-btn`);
    const email = document.getElementById(`${prefix}-email-input`)?.value?.trim() || '';
    const password = document.getElementById(`${prefix}-password-input`)?.value || '';
    const displayName = document.getElementById(`${prefix}-name-input`)?.value?.trim() || '';

    if (submitBtn) submitBtn.disabled = true;
    try {
      if (mode === 'register') {
        const res = await signUpWithEmail(email, password, displayName);
        if (typeof onSuccess === 'function') onSuccess();
        if (res?.session) {
          showToast('Akun berhasil dibuat dan langsung masuk!', 'success');
        } else {
          showToast('Pendaftaran berhasil! Cek email kamu untuk konfirmasi akun.', 'info');
        }
      } else if (mode === 'reset') {
        await sendPasswordReset(email);
        showToast('Link reset password telah dikirim! Silakan cek kotak masuk email kamu.', 'success');
        setMode('login');
      } else {
        await signInWithEmail(email, password);
        if (typeof onSuccess === 'function') onSuccess();
      }
    } catch (err) {
      showToast(err.message || 'Autentikasi gagal.', 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

export function renderLoginWall(mainContainer) {
  let mode = 'login';

  const draw = () => {
    mainContainer.innerHTML = `
      <div class="card" style="max-width:460px;margin:24px auto;">
        <h2 style="margin-bottom:8px;">🔐 Login Wajib untuk Mengakses IELTS Academy</h2>
        <p style="margin-bottom:16px;opacity:0.85;">
          Silakan masuk atau daftar akun terlebih dahulu agar progres belajar Anda tersimpan aman di cloud.
        </p>
        ${buildAuthFormHTML('wall', mode)}
      </div>
    `;
    bindAuthFormHandlers('wall', mode, {
      setMode: next => {
        mode = next;
        draw();
      }
    });
  };

  draw();
}

export function openNewPasswordModal() {
  openModal(
    'Buat Password Baru',
    `
      <form id="new-password-form" style="display:flex;flex-direction:column;gap:10px;">
        <p style="font-size:0.9rem;opacity:0.85;">
          Masukkan password baru untuk akun Anda (minimal 6 karakter).
        </p>
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span>Password Baru</span>
          <input id="new-password-input" type="password" minlength="6" placeholder="Minimal 6 karakter" required style="${INPUT_STYLE}" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span>Konfirmasi Password Baru</span>
          <input id="confirm-password-input" type="password" minlength="6" placeholder="Ulangi password baru" required style="${INPUT_STYLE}" />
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

export function openAuthModal() {
  const user = getCurrentUser();

  if (user) {
    const syncInfo = getSyncStatus();
    const safeEmail = escapeHtml(user.email || 'Pengguna');
    const updatedLabel = syncInfo.updatedAt
      ? new Date(syncInfo.updatedAt).toLocaleString('id-ID')
      : 'Belum ada';

    openModal(
      'Akun & Sinkronisasi Cloud',
      `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <p>Anda sedang masuk sebagai <strong>${safeEmail}</strong>.</p>
          <div style="padding:10px 12px;border-radius:10px;background:var(--color-surface-alt, rgba(148,163,184,0.12));font-size:0.9rem;display:grid;gap:4px;">
            <span>${formatSyncBadge(syncInfo)}</span>
            <small style="opacity:0.75;">Sinkronisasi terakhir: ${escapeHtml(updatedLabel)}</small>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
            <button id="sync-now-btn" type="button" class="btn btn-primary">Simpan ke Cloud</button>
            <button id="pull-now-btn" type="button" class="btn btn-secondary">Tarik Data Cloud</button>
            <button id="change-password-btn" type="button" class="btn btn-secondary">Ubah Password</button>
            <button id="logout-btn" type="button" class="btn btn-secondary" style="border-color:var(--color-danger);color:var(--color-danger);">Keluar (Logout)</button>
          </div>
        </div>
      `
    );

    document.getElementById('sync-now-btn')?.addEventListener('click', async () => {
      try {
        await pushUserProgressNow(user.id);
        showToast('Progres berhasil disinkronkan ke cloud!', 'success');
        openAuthModal();
      } catch (err) {
        showToast(err.message || 'Gagal menyinkronkan progres.', 'error');
      }
    });

    document.getElementById('pull-now-btn')?.addEventListener('click', async () => {
      if (!window.confirm('Tarik data dari cloud? Progres lokal di browser ini akan diganti dengan data cloud.')) return;
      const result = await pullUserProgress(user.id, { forceCloud: true });
      if (result) {
        showToast('Data cloud berhasil dimuat!', 'success');
        openAuthModal();
      } else {
        showToast('Gagal mengambil data dari cloud.', 'error');
      }
    });

    document.getElementById('change-password-btn')?.addEventListener('click', () => {
      openNewPasswordModal();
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

  let mode = 'login';
  const renderForm = () => {
    let titleText = 'Masuk ke Akun IELTS Academy';
    if (mode === 'register') titleText = 'Daftar Akun IELTS Academy';
    else if (mode === 'reset') titleText = 'Reset Password Akun';

    openModal(titleText, buildAuthFormHTML('modal', mode));
    bindAuthFormHandlers('modal', mode, {
      setMode: next => {
        mode = next;
        renderForm();
      },
      onSuccess: () => closeModal()
    });
  };

  renderForm();
}
