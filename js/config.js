// Konfigurasi terpusat IELTS Academy.
// Ubah REQUIRE_LOGIN ke false jika ingin mengizinkan akses tanpa login.

export const APP_CONFIG = {
  REQUIRE_LOGIN: true,
  SUPABASE_URL: 'https://tnlggsjyhuzmobylnmtw.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_4MfOP6PGrZPT5PvWPIYPEQ_CMlGlIqY',
  PRODUCTION_REDIRECT_URL: 'https://galangramaasyari-wq.github.io/latihan-ielts/',
  // Ubah ke false jika belum men-deploy Edge Function gemini-proxy
  USE_GEMINI_PROXY: true,
  GEMINI_PROXY_URL: 'https://tnlggsjyhuzmobylnmtw.supabase.co/functions/v1/gemini-proxy'
};

/**
 * Menghasilkan URL redirect yang otomatis menyesuaikan environment aktif
 * (localhost / preview / GitHub Pages).
 */
export function getAuthRedirectUrl() {
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    const cleanPath = window.location.pathname || '/';
    return `${window.location.origin}${cleanPath}`;
  }
  return APP_CONFIG.PRODUCTION_REDIRECT_URL;
}