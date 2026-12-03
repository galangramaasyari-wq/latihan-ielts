export function injectIcons() {
  // Placeholder hook for custom SVG icon hydration
}

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function ensureArray(val, fallback = []) {
  return Array.isArray(val) ? val : fallback;
}

export function ensureString(val, fallback = '') {
  if (typeof val === 'string') return val.trim() ? val : fallback;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return fallback;
}

export function ensureNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export async function fetchJSON(url, fallback = null) {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} saat memuat ${url}`);
    }
    const data = await res.json();
    if (!data || typeof data !== 'object') {
      throw new Error(`Format JSON tidak valid pada ${url}`);
    }
    return data;
  } catch (err) {
    console.warn(`[fetchJSON] Peringatan pada ${url}:`, err);
    if (fallback !== null) return fallback;
    throw err;
  }
}

export function openModal(title, htmlContent) {
  const modal = document.getElementById('app-modal');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.innerHTML = htmlContent;
  modal?.classList.remove('hidden');
}

export function closeModal() {
  document.getElementById('app-modal')?.classList.add('hidden');
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

export function checkQuestionAnswer(q, userRaw) {
  const cleanUser = String(userRaw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleanUser) return false;
  const accepted = Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length
    ? q.acceptedAnswers
    : [q.answer];
  return accepted.some(ans => String(ans || '').trim().toLowerCase().replace(/\s+/g, ' ') === cleanUser);
}
