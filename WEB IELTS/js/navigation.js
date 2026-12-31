import { store } from './storage.js';
import { getLearnerRank } from './achievements.js';
import { effectiveStreak } from './gamification.js';

const BOTTOM_ROUTES = new Set(['dashboard', 'curriculum', 'vocabulary', 'reading']);

export function initNavigation(onNavigate) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const openBtn = document.getElementById('mobile-menu-btn');
  const bottomMoreBtn = document.getElementById('bottom-more-btn');
  const closeBtn = document.getElementById('sidebar-close-btn');
  const themeBtn = document.getElementById('theme-toggle-btn');
  const fontBtn = document.getElementById('font-size-btn');

  const openSidebar = () => {
    sidebar?.classList.add('open');
    backdrop?.classList.remove('hidden');
  };

  const closeSidebar = () => {
    sidebar?.classList.remove('open');
    backdrop?.classList.add('hidden');
  };

  openBtn?.addEventListener('click', openSidebar);
  bottomMoreBtn?.addEventListener('click', openSidebar);
  closeBtn?.addEventListener('click', closeSidebar);
  backdrop?.addEventListener('click', closeSidebar);

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && sidebar?.classList.contains('open')) {
      closeSidebar();
    }
  });

  document.querySelectorAll('[data-route]').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      const route = link.getAttribute('data-route');
      closeSidebar();
      onNavigate(route);
    });
  });

  themeBtn?.addEventListener('click', () => {
    store.update(s => {
      s.settings.theme = s.settings.theme === 'dark' ? 'light' : 'dark';
    });
    applyAppearance();
  });

  const scales = ['normal', 'large', 'xlarge'];
  fontBtn?.addEventListener('click', () => {
    store.update(s => {
      const idx = scales.indexOf(s.settings.fontScale || 'normal');
      s.settings.fontScale = scales[(idx + 1) % scales.length];
    });
    applyAppearance();
  });

  applyAppearance();
  syncChromeUI();
  store.subscribe(() => syncChromeUI());
}

export function applyAppearance() {
  const { theme, fontScale } = store.getState().settings;
  document.documentElement.setAttribute('data-theme', theme || 'light');
  document.documentElement.setAttribute('data-font-scale', fontScale || 'normal');
  const sun = document.getElementById('theme-icon-sun');
  const moon = document.getElementById('theme-icon-moon');
  if (theme === 'dark') {
    sun?.classList.remove('hidden');
    moon?.classList.add('hidden');
  } else {
    sun?.classList.add('hidden');
    moon?.classList.remove('hidden');
  }
}

export function syncChromeUI() {
  const state = store.getState();
  const xp = state.gamification.xp || 0;
  const rank = getLearnerRank(xp);

  const nameEl = document.getElementById('sidebar-username');
  const avatarEl = document.getElementById('sidebar-avatar');
  const levelEl = document.getElementById('sidebar-level');
  const rankEl = document.getElementById('sidebar-rank');
  const xpEl = document.getElementById('sidebar-xp');
  const xpFill = document.getElementById('sidebar-xp-fill');
  const topStreak = document.getElementById('topbar-streak');
  const topXp = document.getElementById('topbar-xp');

  if (nameEl) nameEl.textContent = state.profile.displayName || 'Pelajar IELTS';
  if (avatarEl) avatarEl.textContent = (state.profile.displayName || 'IA').slice(0, 2).toUpperCase();
  if (levelEl) levelEl.textContent = `Level ${state.profile.currentLevel} • Target ${state.profile.targetBand}`;
  if (rankEl) rankEl.textContent = rank.title;
  if (xpEl) xpEl.textContent = `${xp} XP`;
  if (xpFill) xpFill.style.width = `${rank.progress}%`;
  if (topStreak) topStreak.textContent = `${effectiveStreak(state)} Hari`;
  if (topXp) topXp.textContent = `${xp} XP`;
}

export function setActiveNav(route, title) {
  document.querySelectorAll('[data-route]').forEach(el => {
    el.classList.toggle('active', el.getAttribute('data-route') === route);
  });
  const moreBtn = document.getElementById('bottom-more-btn');
  if (moreBtn) {
    moreBtn.classList.toggle('active', !BOTTOM_ROUTES.has(route));
  }
  const titleEl = document.getElementById('page-title');
  if (titleEl) titleEl.textContent = title;
}
