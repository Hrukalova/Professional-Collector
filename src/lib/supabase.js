import { createClient } from '@supabase/supabase-js';
import { isPublicSupabaseKey } from './supabase-config.js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  || import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
export const updatePasswordPath = '/update-password';
const callback = new URLSearchParams(window.location.hash.slice(1));
const isRecoveryCallback = window.location.pathname === updatePasswordPath
  && callback.get('type') === 'recovery' && callback.has('access_token');

let client = null;
if (url && /^https?:\/\//i.test(url) && isPublicSupabaseKey(key)) {
  try { client = createClient(url, key); } catch { /* Configuration is shown on the sign-in screen. */ }
}
export const supabase = client;

export let recoveryUserId = null;

// Subscribe before React mounts so a fast email callback cannot be missed.
if (isRecoveryCallback) {
  supabase?.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recoveryUserId = session?.user.id ?? null;
    else if (event === 'SIGNED_OUT') recoveryUserId = null;
  });
}
