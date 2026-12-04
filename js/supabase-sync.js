import { store } from './storage.js';
import { showToast } from './utils.js';

const SUPABASE_URL = 'https://tnlggsjyhuzmobylnmtw.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_4MfOP6PGrZPT5PvWPIYPEQ_CMlGlIqY';
const SITE_REDIRECT_URL = 'https://galangramaasyari-wq.github.io/latihan-ielts/';

let supabase = null;
let currentUser = null;
let syncTimer = null;
let isApplyingRemoteState = false;
let initialized = false;
let recoveryCallback = null;

async function loadSupabaseClient() {
  if (supabase) return supabase;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_ANON_KEY === 'TEMPEL_PUBLISHABLE_OR_ANON_KEY_DISINI') {
    throw new Error('SUPABASE_ANON_KEY belum diisi pada js/supabase-sync.js.');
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

function resetLocalStateCleanly() {
  isApplyingRemoteState = true;
  try {
    store.resetProgress({ keepProfile: false, keepAiKey: true });
  } finally {
    isApplyingRemoteState = false;
  }
}

function applyCloudStateToStore(cloudState) {
  if (!cloudState || typeof cloudState !== 'object') return;
  isApplyingRemoteState = true;
  try {
    const prevAiKey = store.getState().ai?.apiKey || '';
    const prevTheme = store.getState().settings?.theme;
    const prevScale = store.getState().settings?.fontScale;

    store.update(draft => {
      Object.assign(draft, cloudState);
      draft.ai = {
        ...(draft.ai || {}),
        apiKey: prevAiKey
      };
      draft.settings = {
        ...(draft.settings || {}),
        theme: draft.settings?.theme || prevTheme || 'light',
        fontScale: draft.settings?.fontScale || prevScale || 'normal'
      };
    });
  } finally {
    isApplyingRemoteState = false;
  }
}

export async function pullUserProgress(userId) {
  const client = await loadSupabaseClient();
  const { data, error } = await client
    .from('user_progress')
    .select('state, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('[Supabase] Gagal mengambil progres:', error.message);
    return null;
  }

  if (data && data.state && Object.keys(data.state).length > 0) {
    applyCloudStateToStore(data.state);
    return data.state;
  }

  resetLocalStateCleanly();
  await pushUserProgressNow(userId);
  return store.getState();
}

export async function pushUserProgressNow(userId = currentUser?.id) {
  if (!userId) return;
  const client = await loadSupabaseClient();

  const payload = {
    user_id: userId,
    state: buildCloudState(store.getState()),
    updated_at: new Date().toISOString()
  };

  const { error } = await client
    .from('user_progress')
    .upsert(payload, { onConflict: 'user_id' });

  if (error) {
    console.error('[Supabase] Gagal menyimpan progres:', error.message);
    throw error;
  }
}

export function schedulePushProgress(delayMs = 1500) {
  if (!currentUser || isApplyingRemoteState) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    pushUserProgressNow(currentUser.id).catch(() => {});
  }, delayMs);
}

export async function signUpWithEmail(email, password, displayName = '') {
  const client = await loadSupabaseClient();
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: SITE_REDIRECT_URL,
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
    redirectTo: SITE_REDIRECT_URL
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
}

export function getCurrentUser() {
  return currentUser;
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
      currentUser = nextSession?.user || null;

      if (event === 'PASSWORD_RECOVERY') {
        if (typeof recoveryCallback === 'function') {
          recoveryCallback();
        }
        return;
      }

      if (event === 'SIGNED_IN' && currentUser) {
        await pullUserProgress(currentUser.id);
        showToast(`Masuk sebagai ${currentUser.email}`, 'success');
      } else if (event === 'SIGNED_OUT') {
        resetLocalStateCleanly();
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
    if (typeof onAuthChangeCallback === 'function') {
      onAuthChangeCallback(null);
    }
  }
}
