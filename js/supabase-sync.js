import { store } from './storage.js';
import { showToast } from './utils.js';
import { APP_CONFIG, getAuthRedirectUrl } from './config.js';

let supabase = null;
let currentUser = null;
let syncTimer = null;
let isApplyingRemoteState = false;
let isPulling = false;
let initialized = false;
let recoveryCallback = null;
let lastSyncStatus = { status: 'idle', message: '', updatedAt: null };
const syncListeners = new Set();

function emitSyncStatus(status, message = '', updatedAt = lastSyncStatus.updatedAt) {
  lastSyncStatus = { status, message, updatedAt };
  syncListeners.forEach(cb => {
    try {
      cb(lastSyncStatus);
    } catch {}
  });
}

export function getSyncStatus() {
  return lastSyncStatus;
}

export function onSyncStatusChange(callback) {
  if (typeof callback !== 'function') return () => {};
  syncListeners.add(callback);
  callback(lastSyncStatus);
  return () => syncListeners.delete(callback);
}

async function loadSupabaseClient() {
  if (supabase) return supabase;
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = APP_CONFIG;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_ANON_KEY === 'TEMPEL_PUBLISHABLE_OR_ANON_KEY_DISINI') {
    throw new Error('SUPABASE_ANON_KEY belum diisi pada js/config.js.');
  }

  let mod;
  try {
    mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  } catch {
    mod = await import('https://esm.sh/@supabase/supabase-js@2');
  }

  supabase = mod.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return supabase;
}

function buildCloudState(localState) {
  const copy = JSON.parse(JSON.stringify(localState));
  if (copy.ai) {
    copy.ai.apiKey = '';
  }
  return copy;
}

function hasMeaningfulLocalProgress(localState) {
  if (!localState) return false;
  const p = localState.progress || {};
  const hasItems =
    Object.keys(p.lessonsCompleted || {}).length > 0 ||
    Object.keys(p.vocabSrs || {}).length > 0 ||
    Object.keys(p.grammarCompleted || {}).length > 0 ||
    Object.keys(p.listeningCompleted || {}).length > 0 ||
    Object.keys(p.readingCompleted || {}).length > 0 ||
    Object.keys(p.writingSubmissions || {}).length > 0 ||
    Object.keys(p.writingDrafts || {}).length > 0 ||
    Object.keys(p.speakingAssessments || {}).length > 0 ||
    (p.mockResults || []).length > 0;
  return hasItems || Boolean(localState.profile?.onboarded);
}

function resetLocalStateCleanly() {
  isApplyingRemoteState = true;
  try {
    store.resetProgress({ keepProfile: false, keepAiKey: true });
  } finally {
    isApplyingRemoteState = false;
  }
}

function applyCloudStateSafely(cloudState, updatedAt = null) {
  if (!cloudState || typeof cloudState !== 'object') return;
  isApplyingRemoteState = true;
  try {
    store.applyRemoteState(cloudState, updatedAt);
  } finally {
    isApplyingRemoteState = false;
  }
}

/**
 * Menarik progres dari Supabase dengan perlindungan anti-overwrite data lokal.
 * @param {string} userId
 * @param {object} options
 * @param {boolean} options.forceCloud Jika true, selalu timpa state lokal dengan data cloud.
 */
export async function pullUserProgress(userId, { forceCloud = false } = {}) {
  if (!userId || isPulling) return null;
  isPulling = true;
  emitSyncStatus('syncing', 'Mengambil data cloud...');

  try {
    const client = await loadSupabaseClient();
    const { data, error } = await client
      .from('user_progress')
      .select('state, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.error('[Supabase] Gagal mengambil progres:', error.message);
      emitSyncStatus('error', error.message);
      return null;
    }

    const localState = store.getState();

    // Kasus 1: Data di cloud tersedia
    if (data && data.state && Object.keys(data.state).length > 0) {
      const remoteMs = data.updated_at ? Date.parse(data.updated_at) : 0;
      const localMs = localState.updatedAt ? Date.parse(localState.updatedAt) : 0;

      if (forceCloud || !localMs || remoteMs >= localMs) {
        applyCloudStateSafely(data.state, data.updated_at || null);
        emitSyncStatus('synced', 'Tersinkron dengan cloud', data.updated_at || new Date().toISOString());
        return data.state;
      }

      // Lokal lebih baru dari cloud → push agar tidak hilang
      await pushUserProgressNow(userId);
      return store.getState();
    }

    // Kasus 2: Belum ada data di cloud → pertahankan progres lokal yang sudah ada
    if (hasMeaningfulLocalProgress(localState)) {
      await pushUserProgressNow(userId);
      return store.getState();
    }

    // Benar-benar pengguna baru tanpa progres lokal
    await pushUserProgressNow(userId);
    return store.getState();
  } catch (err) {
    emitSyncStatus('offline', err.message || 'Mode offline');
    return null;
  } finally {
    isPulling = false;
  }
}

export async function pushUserProgressNow(userId = currentUser?.id) {
  if (!userId) return;
  emitSyncStatus('syncing', 'Menyimpan ke cloud...');

  try {
    const client = await loadSupabaseClient();
    const nowIso = new Date().toISOString();

    const payload = {
      user_id: userId,
      state: {
        ...buildCloudState(store.getState()),
        updatedAt: nowIso
      },
      updated_at: nowIso
    };

    const { error } = await client
      .from('user_progress')
      .upsert(payload, { onConflict: 'user_id' });

    if (error) {
      console.error('[Supabase] Gagal menyimpan progres:', error.message);
      emitSyncStatus('error', error.message);
      throw error;
    }

    isApplyingRemoteState = true;
    try {
      store.update(draft => {
        draft.updatedAt = nowIso;
      }, { touchUpdatedAt: false });
    } finally {
      isApplyingRemoteState = false;
    }

    emitSyncStatus('synced', 'Tersinkron dengan cloud', nowIso);
  } catch (err) {
    emitSyncStatus('error', err.message || 'Gagal menyimpan ke cloud');
    throw err;
  }
}

export function schedulePushProgress(delayMs = 1500) {
  if (!currentUser || isApplyingRemoteState) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    pushUserProgressNow(currentUser.id).catch(err => {
      console.warn('[Supabase] Auto-sync tertunda:', err?.message || err);
    });
  }, delayMs);
}

export async function signUpWithEmail(email, password, displayName = '') {
  const client = await loadSupabaseClient();
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
      data: displayName ? { display_name: displayName } : {}
    }
  });

  if (error) throw error;

  if (displayName && data.user) {
    store.update(draft => {
      draft.profile.displayName = displayName;
    });
  }

  return data;
}

export async function signInWithEmail(email, password) {
  const client = await loadSupabaseClient();
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password
  });

  if (error) throw error;
  return data;
}

export async function sendPasswordReset(email) {
  const client = await loadSupabaseClient();
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: getAuthRedirectUrl()
  });
  if (error) throw error;
}

export async function updateAccountPassword(newPassword) {
  const client = await loadSupabaseClient();
  const { data, error } = await client.auth.updateUser({
    password: newPassword
  });
  if (error) throw error;
  return data;
}

export async function signOutAccount() {
  clearTimeout(syncTimer);
  currentUser = null;
  const client = await loadSupabaseClient();
  const { error } = await client.auth.signOut();
  if (error) throw error;
  resetLocalStateCleanly();
  emitSyncStatus('idle', 'Belum masuk', null);
}

export function getCurrentUser() {
  return currentUser;
}

export async function getAccessToken() {
  try {
    const client = await loadSupabaseClient();
    const { data: { session } } = await client.auth.getSession();
    return session?.access_token || null;
  } catch {
    return null;
  }
}

export async function initSupabaseSync(onAuthChangeCallback, onPasswordRecoveryCallback) {
  recoveryCallback = onPasswordRecoveryCallback || null;

  try {
    const client = await loadSupabaseClient();
    const { data: { session } } = await client.auth.getSession();
    currentUser = session?.user || null;

    if (currentUser) {
      await pullUserProgress(currentUser.id);
    }

    if (typeof onAuthChangeCallback === 'function') {
      onAuthChangeCallback(currentUser);
    }

    client.auth.onAuthStateChange(async (event, nextSession) => {
      const prevUserId = currentUser?.id || null;
      currentUser = nextSession?.user || null;

      if (event === 'PASSWORD_RECOVERY') {
        if (typeof recoveryCallback === 'function') {
          recoveryCallback();
        }
        return;
      }

      if (event === 'SIGNED_IN' && currentUser && currentUser.id !== prevUserId) {
        await pullUserProgress(currentUser.id);
        showToast(`Masuk sebagai ${currentUser.email}`, 'success');
      } else if (event === 'SIGNED_OUT') {
        resetLocalStateCleanly();
        emitSyncStatus('idle', 'Belum masuk', null);
        showToast('Anda telah keluar dari akun.', 'info');
      }

      if (typeof onAuthChangeCallback === 'function') {
        onAuthChangeCallback(currentUser);
      }
    });

    if (!initialized) {
      initialized = true;
      store.subscribe(() => {
        schedulePushProgress(1500);
      });
    }
  } catch (err) {
    console.warn('[Supabase] Mode offline/lokal aktif:', err.message);
    emitSyncStatus('offline', 'Mode offline/lokal');
    if (typeof onAuthChangeCallback === 'function') {
      onAuthChangeCallback(null);
    }
  }
}
