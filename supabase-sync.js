import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { store } from './storage.js';
import { showToast } from './utils.js';

const SUPABASE_URL = 'https://tnlggsjyhuzmobylnmtw.supabase.co';
const SUPABASE_ANON_KEY = sb_publishable_4MfOP6PGrZPT5PvWPIYPEQ_CMlGlIqY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let syncTimer = null;
let isApplyingRemoteState = false;

function buildCloudState(localState) {
  const copy = JSON.parse(JSON.stringify(localState));
  if (copy.ai) {
    copy.ai.apiKey = '';
  }
  return copy;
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
  const { data, error } = await supabase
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

  await pushUserProgressNow(userId);
  return store.getState();
}

export async function pushUserProgressNow(userId = currentUser?.id) {
  if (!userId) return;

  const payload = {
    user_id: userId,
    state: buildCloudState(store.getState()),
    updated_at: new Date().toISOString()
  };

  const { error } = await supabase
    .from('user_progress')
    .upsert(payload, { onConflict: 'user_id' });

  if (error) {
    console.error('[Supabase] Gagal menyimpan progres:', error.message);
  }
}

export function schedulePushProgress(delayMs = 1500) {
  if (!currentUser || isApplyingRemoteState) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    pushUserProgressNow(currentUser.id);
  }, delayMs);
}

export async function signUpWithEmail(email, password, displayName = '') {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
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
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) throw error;
  return data;
}

export async function signOutAccount() {
  clearTimeout(syncTimer);
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export function getCurrentUser() {
  return currentUser;
}

export async function initSupabaseSync(onAuthChangeCallback) {
  const { data: { session } } = await supabase.auth.getSession();
  currentUser = session?.user || null;

  if (currentUser) {
    await pullUserProgress(currentUser.id);
  }

  if (typeof onAuthChangeCallback === 'function') {
    onAuthChangeCallback(currentUser);
  }

  supabase.auth.onAuthStateChange(async (event, nextSession) => {
    currentUser = nextSession?.user || null;

    if (event === 'SIGNED_IN' && currentUser) {
      await pullUserProgress(currentUser.id);
      showToast(`Masuk sebagai ${currentUser.email}`, 'success');
    } else if (event === 'SIGNED_OUT') {
      showToast('Anda telah keluar dari akun.', 'info');
    }

    if (typeof onAuthChangeCallback === 'function') {
      onAuthChangeCallback(currentUser);
    }
  });

  store.subscribe(() => {
    schedulePushProgress(1500);
  });
}
