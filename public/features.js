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
  const SITE_START = new Date('2025-01-01T00:00:00+08:00');
  function updateCounters() {
    const now = new Date();
    // 运行天数
    const uptimeDays = Math.max(1, Math.floor((now - SITE_START) / 86400000));
    // 距离下一个 3 月 14 日
    const year = now.getFullYear();
    let nextBday = new Date(year, 2, 14);
    const isBdayToday = now.getMonth() === 2 && now.getDate() === 14;
    if (!isBdayToday && now > nextBday) {
      nextBday = new Date(year + 1, 2, 14);
    }
    const diffDays = isBdayToday ? 0 : Math.ceil((nextBday - now) / 86400000);

    const el = document.getElementById('siteStatsBar');
    if (el) {
      const bdayText = isBdayToday
        ? '🎉 <strong>今天是阳奈的生日！生日快乐！</strong>'
        : `🎂 距离阳奈生日（3月14日）还有 <strong>${diffDays}</strong> 天`;
      el.innerHTML = `<span>${bdayText}</span><span class="stat-sep">·</span><span>⏳ 小站已稳定运行 <strong>${uptimeDays}</strong> 天</span>`;
    }
  }

  /* ---------- 3. 追番 / 兴趣卡片墙 ---------- */
  const DEFAULT_ACG = [
    { type: '追番', title: 'BanG Dream! It\'s MyGO!!!!!', status: '已完结 / 反复回味', tag: '最爱' },
    { type: '角色', title: '千早爱音', status: '粉毛可爱！', tag: '本命' },
    { type: '游戏', title: '我的世界 Minecraft', status: '偶尔上线建房子', tag: 'PC / 手机' },
    { type: '游戏', title: '金铲铲 / 云顶之弈', status: '休闲娱乐', tag: '常玩' }
  ];

  function renderAcgWall(items) {
    const grid = document.getElementById('acgGrid');
    if (!grid) return;
    const list = (Array.isArray(items) && items.length) ? items : DEFAULT_ACG;
    grid.innerHTML = list.map(item => `
      <div class="acg-card">
        <div class="acg-card-top">
          <span class="acg-type">${escapeHtml(item.type || 'ACG')}</span>
          ${item.tag ? `<span class="acg-tag">${escapeHtml(item.tag)}</span>` : ''}
        </div>
        <h3 class="acg-title">${escapeHtml(item.title || '')}</h3>
        <p class="acg-status">${escapeHtml(item.status || '')}</p>
      </div>
    `).join('');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  async function loadAcgFromApi() {
    renderAcgWall(DEFAULT_ACG);
    try {
      const r = await fetch('/api/content');
      if (!r.ok) return;
      const data = await r.json();
      if (data && Array.isArray(data.acgList) && data.acgList.length) {
        renderAcgWall(data.acgList);
      }
    } catch (_) {}
  }

  /* ---------- 4. 全站一键点赞 + 粒子动效 ---------- */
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

  function initAll() {
    initThemeToggle();
    updateCounters();
    loadAcgFromApi();
    initLikeButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
