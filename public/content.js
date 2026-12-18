// ============================================================
// content.js —— 主页动态内容加载
//
// 作用：从 /api/content 读取在 /admin「内容管理」里保存的
//       内容 JSON，并套用到主页对应位置。
// 失败时静默保留 index.html 里的静态内容（fallback）。
// ============================================================

(async () => {
  try {
    // 读取后台保存的内容（无保存时接口返回默认内容）
    const content = await (await fetch('/api/content')).json();

    // 小工具：按选择器设置文字（元素不存在或值为空时跳过）
    const setText = (selector, value) => {
      const element = document.querySelector(selector);
      if (element && value) element.textContent = value;
    };

    // ---- 主页文字 ------------------------------------------------
    setText('h1', content.heroTitle);          // 主标题
    setText('.hero-role', content.heroSubtitle); // 副标题
    setText('.hero-desc', content.heroTagline);  // 标语
    setText('.intro-text', content.aboutIntro);  // 关于我介绍

    // ---- 个人信息 ------------------------------------------------
    // 页面顺序：姓名 / 性别 / 年龄（自动计算，不覆盖）/
    //           星座 / 出生日期 / 所在地 / 在线时间
    const info = content.info || {};
    const infoValues = [
      info.name,
      info.gender,
      null, // 年龄由主页脚本按出生日期自动计算
      info.zodiac,
      info.birthDate,
      info.location,
      info.online,
    ];
    document.querySelectorAll('.info-row').forEach((row, index) => {
      if (!infoValues[index]) return;
      const valueElement = row.querySelector('.info-value');
      if (valueElement) valueElement.textContent = infoValues[index];
    });

    // ---- 社交账号 ------------------------------------------------
    // 账号字段格式示例：「@YangNai 29163932218」
    // 解析为名称（@YangNai）与 ID（29163932218）两部分：
    // 名称行只显示名称，ID 只出现在 meta 行 / 弹窗提示里。
    const parseAccount = (social) => {
      const account = (social.account || '').trim();
      const parts = account.split(/\s+/);
      const id = parts.length > 1 ? parts[parts.length - 1] : account;
      let name = social.name || parts.slice(0, -1).join(' ') || account;
      // 账号以 @ 开头时，名称也补上 @（如 YangNai -> @YangNai）
      if (account.startsWith('@') && !name.startsWith('@')) name = '@' + name;
      return { name, id };
    };

    const socials = content.socials || [];
    const cards = [...document.querySelectorAll('.social-card')];      // 胶囊按钮：已有 .go 元素则加上按钮类；没有则补一个「扫码关注」     cards.forEach((card) => {       let button = card.querySelector('.social-action-btn, .go');       if (!button) {         button = document.createElement('span');         button.textContent = '扫码关注';         card.appendChild(button);       }       button.classList.add('social-action-btn');     });

    cards.forEach((card) => { let b = card.querySelector('.social-action-btn, .go'); if (!b) { b = document.createElement('span'); b.textContent = '扫码关注'; card.appendChild(b); } b.classList.add('social-action-btn'); }); // 已有卡片：按平台名匹配，更新名称行；后台删掉的平台则隐藏
    cards.forEach((card) => {
      const heading = card.querySelector('h3');
      if (!heading) return;
      const social = socials.find((s) => s.platform === heading.textContent.trim());
      if (!social) {
        card.style.display = 'none';
        return;
      }
      const accountElement = card.querySelector('.account');
      if (accountElement) accountElement.textContent = parseAccount(social).name;
      card.dataset.account = social.account;
      if (social.qr) card.dataset.qr = '/images/' + social.qr;
    });

    // 抖音子账号列表：名称 / 抖音号 / 二维码分别更新
    const douyinAccounts = socials.filter((s) => s.platform === '抖音');
    document.querySelectorAll('.account-entry').forEach((entry, index) => {
      const social = douyinAccounts[index];
      if (!social) return;
      const { name, id } = parseAccount(social);
      entry.dataset.name = name;
      entry.dataset.id = id;
      if (social.qr) entry.dataset.qr = '/images/' + social.qr;
      const nameElement = entry.querySelector('.ae-name');
      if (nameElement) nameElement.textContent = name;
      const metaElement = entry.querySelector('.ae-meta');
      if (metaElement) metaElement.textContent = '抖音号 · ' + id;
    });

    // 二维码弹窗提示里的抖音号：按当前打开的账号直接写入正确 ID。
    // 注意：不要用 MutationObserver 改 innerHTML，会触发死循环卡死页面；
    // 也不要用 split 逐个替换旧 ID，会把先替换好的 ID 再替换成另一个账号的。
    document.addEventListener(
      'click',
      (event) => {
        const entry = event.target.closest('.account-entry');
        if (!entry) return;
        const index = [...document.querySelectorAll('.account-entry')].indexOf(entry);
        const social = douyinAccounts[index];
        if (!social) return;
        const { id } = parseAccount(social);
        setTimeout(() => {
          const tip = document.getElementById('qrTip');
          if (tip) tip.innerHTML = '抖音号：<strong>' + id + '</strong>';
        }, 60);
      },
      true,
    );

    // 后台新增的平台：克隆最后一张卡片生成新卡片
    const grid = document.querySelector('.social-grid');
    if (grid && cards.length) {
      socials.forEach((social) => {
        const exists = cards.some(
          (card) =>
            card.querySelector('h3') &&
            card.querySelector('h3').textContent.trim() === social.platform,
        );
        if (exists) return;

        const card = cards[cards.length - 1].cloneNode(true);
        card.style.display = '';
        card.removeAttribute('id');
        card.querySelector('h3').textContent = social.platform;
        const accountElement = card.querySelector('.account');
        if (accountElement) accountElement.textContent = parseAccount(social).name;
        const icon = card.querySelector('img');
        if (icon && social.icon) icon.src = '/images/' + social.icon;
        card.onclick = () => {
          if (social.link) window.open(social.link, '_blank');
          else if (social.qr) window.open('/images/' + social.qr, '_blank');
        };
        grid.appendChild(card);
      });
    }
  } catch (error) {
    // 内容接口失败时保留静态内容，不影响主页显示
    console.warn('content load failed', error);
  }
})();

// ============================================================
// 抖音粉丝数：从 /api/douyin 读取（后台按 secUid 自动抓取，
// 缓存 1 小时），显示在抖音卡片与账号弹窗里。
// 抓不到 / 没有数据时不显示，不影响主页其他内容。
// ============================================================
(async () => {
  try {
    const data = await (await fetch('/api/douyin')).json();
    const accounts = (data.accounts || []).filter(
      (a) => typeof a.followers === 'number',
    );
    if (!accounts.length) return;

    const formatCount = (n) => {
      if (n >= 1e8) return (n / 1e8).toFixed(1).replace(/\.0$/, '') + '亿';
      if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万';
      return String(n);
    };

    const entries = [...document.querySelectorAll('.account-entry')];
    accounts.forEach((account) => {
      const entry = entries.find(
        (e) =>
          (account.uniqueId && e.dataset.id === account.uniqueId) ||
          (account.nickname && (e.dataset.name || '').includes(account.nickname)),
      );
      if (!entry) return;
      const meta = entry.querySelector('.ae-meta');
      if (meta && !meta.textContent.includes('粉丝')) {
        meta.textContent += ' · 粉丝 ' + formatCount(account.followers);
      }
    });

    // 二维码弹窗下方显示账号数据（粉丝 / 关注 / 获赞 / 作品）
        document.addEventListener('click', (event) => {
          if (event.target.closest('#qrModal')) return; // 弹窗内点击不隐藏数据面板
      const tip = document.getElementById('qrTip');
          if (!tip) return;
          let stats = document.getElementById('qrStats');
          if (!stats) {
            stats = document.createElement('div');
            stats.id = 'qrStats';
            stats.style.cssText = 'margin-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;background:linear-gradient(150deg,rgba(250,220,226,.65),rgba(212,240,231,.65));border:1px solid rgba(229,138,157,.4);border-radius:14px;padding:12px';
            tip.after(stats);
          }
          const entry = event.target.closest('.account-entry');
          const account = entry && accounts.find(
            (a) =>
              (a.uniqueId && entry.dataset.id === a.uniqueId) ||
              (a.nickname && (entry.dataset.name || '').includes(a.nickname)),
          );
          if (!account) { stats.style.display = 'none'; return; }
          const item = (label, value) =>
            '<div style="text-align:center"><div style="font-size:1.15rem;font-weight:700;color:#C05A74">' + formatCount(Number(value) || 0) + '</div><div style="font-size:.78rem;color:#8C7E82;margin-top:2px">' + label + '</div></div>';
          stats.innerHTML =
            item('粉丝', account.followers) +
            item('关注', account.following) +
            item('获赞', account.totalFavorited) +
            item('作品', account.awemeCount);
          stats.style.display = 'grid';
        });
  } catch (error) {
    console.warn('douyin fans load failed', error);
  }
})();

// B站账号数据：点开 B站二维码时在弹窗下方显示
(async () => {
  try {
    const data = await (await fetch('/api/bilibili')).json();
    if (typeof data.follower !== 'number') return;
    const formatCount = (n) => {
      if (n >= 1e8) return (n / 1e8).toFixed(1).replace(/\.0$/, '') + '亿';
      if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万';
      return String(n);
    };
    document.addEventListener('click', (event) => {
      if (!event.target.closest('#biliCard')) return;
      const tip = document.getElementById('qrTip');
      if (!tip) return;
      let stats = document.getElementById('qrStats');
      if (!stats) {
        stats = document.createElement('div');
        stats.id = 'qrStats';
        stats.style.cssText = 'margin-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;background:linear-gradient(150deg,rgba(250,220,226,.65),rgba(212,240,231,.65));border:1px solid rgba(229,138,157,.4);border-radius:14px;padding:12px';
        tip.after(stats);
      }
      const item = (label, value) =>
        '<div style="text-align:center"><div style="font-size:1.15rem;font-weight:700;color:#fb7299">' + formatCount(Number(value) || 0) + '</div><div style="font-size:.78rem;color:#8C7E82;margin-top:2px">' + label + '</div></div>';
      stats.innerHTML =
        item('粉丝', data.follower) +
        item('关注', data.following) +
        item('投稿', data.video) +
        item('专栏', data.opus);
      stats.style.display = 'grid';
    });
  } catch (error) {
    console.warn('bilibili stats load failed', error);
  }
})();
