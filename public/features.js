(function () {
  'use strict';

  /* ---------- 1. 深色 / 浅色模式切换 ---------- */
  const THEME_KEY = 'yangnai_theme';
  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.textContent = mode === 'dark' ? '☀️' : '🌙';
      btn.title = mode === 'dark' ? '切换到浅色模式' : '切换到深色模式';
      btn.setAttribute('aria-label', btn.title);
    }
  }
  const saved = localStorage.getItem(THEME_KEY);
  const preferDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (preferDark ? 'dark' : 'light'));

  function initThemeToggle() {
    const nav = document.querySelector('.nav-links');
    if (!nav || document.getElementById('themeToggleBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'themeToggleBtn';
    btn.type = 'button';
    btn.className = 'theme-toggle-btn';
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      localStorage.setItem(THEME_KEY, next);
      applyTheme(next);
    });
    nav.appendChild(btn);
    applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
  }

  /* ---------- 2. 生日倒计时 + 网站运行天数 ---------- */
  // 实际建站日期：2026-12-18
  const SITE_START = new Date('2026-12-18T00:00:00+08:00');
  function updateCounters() {
    const now = new Date();
    // 运行天数（自建站日起算的实际天数）
    const uptimeDays = Math.max(1, Math.floor((now - SITE_START) / 86400000));
    // 距离下一个 3 月 14 日（本地时间零点）
    const year = now.getFullYear();
    let nextBday = new Date(year, 2, 14);
    const isBdayToday = now.getMonth() === 2 && now.getDate() === 14;
    if (!isBdayToday && now >= nextBday) {
      nextBday = new Date(year + 1, 2, 14);
    }
    const diffMs = Math.max(0, nextBday - now);
    const diffDays = Math.floor(diffMs / 86400000);
    const diffHours = Math.floor((diffMs % 86400000) / 3600000);
    const diffMinutes = Math.floor((diffMs % 3600000) / 60000);
    const diffSeconds = Math.floor((diffMs % 60000) / 1000);

    const el = document.getElementById('siteStatsBar');
    if (el) {
      const bdayText = isBdayToday
        ? '🎉 <strong>今天是阳奈的生日！生日快乐！</strong>'
        : `🎂 距离阳奈生日（3月14日）还有 <strong>${diffDays}</strong> 天 <strong>${diffHours}</strong> 小时 <strong>${diffMinutes}</strong> 分钟 <strong>${diffSeconds}</strong> 秒`;
      el.innerHTML = `<span>${bdayText}</span><span class="stat-sep">·</span><span>⏳ 小站已稳定运行 <strong>${uptimeDays}</strong> 天</span>`;
    }
  }

  /* ---------- 3. 全站一键点赞 + 粒子动效 ---------- */
  function spawnHearts(x, y) {
    const symbols = ['♥', '✿', '✦', '💗'];
    for (let i = 0; i < 8; i++) {
      const p = document.createElement('span');
      p.className = 'like-particle';
      p.textContent = symbols[Math.floor(Math.random() * symbols.length)];
      const angle = (Math.PI * 2 * i) / 8 + (Math.random() - 0.5) * 0.4;
      const dist = 36 + Math.random() * 44;
      p.style.left = x + 'px';
      p.style.top = y + 'px';
      p.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
      p.style.setProperty('--dy', Math.sin(angle) * dist - 28 + 'px');
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 800);
    }
  }

  async function initLikeButton() {
    const btn = document.getElementById('floatingLikeBtn');
    const countEl = document.getElementById('likeCount');
    if (!btn || !countEl) return;

    try {
      const r = await fetch('/api/like');
      if (r.ok) {
        const d = await r.json();
        countEl.textContent = d.count ?? 0;
        if (d.liked) btn.classList.add('liked');
      }
    } catch (_) {}

    btn.addEventListener('click', async (e) => {
      const rect = btn.getBoundingClientRect();
      spawnHearts(rect.left + rect.width / 2, rect.top + rect.height / 2);
      btn.classList.add('pop');
      setTimeout(() => btn.classList.remove('pop'), 300);

      try {
        const r = await fetch('/api/like', { method: 'POST' });
        if (r.ok) {
          const d = await r.json();
          countEl.textContent = d.count ?? countEl.textContent;
          btn.classList.add('liked');
        }
      } catch (_) {}
    });
  }

  /* ---------- 4. 右下角悬浮栈错开（播放器 → 点赞 → 回顶部） ---------- */
  function initFloatingStack() {
    const player = document.getElementById('music-player');
    if (!player) return;
    const sync = () => {
      const playerBottom = parseFloat(getComputedStyle(player).bottom) || 18;
      // 点赞按钮贴在播放器上方 12px；回顶部位置由 theme.css 在其上再叠 54px
      const likeBottom = playerBottom + player.offsetHeight + 12;
      document.documentElement.style.setProperty('--like-bottom', likeBottom + 'px');
    };
    sync();
    if (window.ResizeObserver) new ResizeObserver(sync).observe(player);
    window.addEventListener('resize', sync);
  }

  function initAll() {
    initThemeToggle();
    updateCounters();
    setInterval(updateCounters, 1000);
    initFloatingStack();
    initLikeButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
