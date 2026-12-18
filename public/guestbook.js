// ============================================================
// guestbook.js —— 留言板
// 列表和发表都走后台 /api/guestbook（R2 存储）。
// 渲染时用 textContent 防注入；接口失败显示提示，不影响主页。
// ============================================================
(() => {
  const list = document.getElementById('guestList');
  const form = document.getElementById('guestForm');
  if (!list || !form) return;
  const nameInput = document.getElementById('guestName');
  const msgInput = document.getElementById('guestMessage');
  const status = document.getElementById('guestStatus');

  const fmtTime = (t) => {
    const d = new Date(t);
    const pad = (n) => String(n).padStart(2, '0');
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes());
  };

  const render = (messages) => {
    list.textContent = '';
    if (!messages.length) {
      const empty = document.createElement('p');
      empty.className = 'guest-empty';
      empty.textContent = '还没有留言，来抢沙发吧 ✿';
      list.appendChild(empty);
      return;
    }
    for (const m of messages) {
      const item = document.createElement('div');
      item.className = 'guest-item';
      const head = document.createElement('div');
      head.className = 'guest-head';
      const who = document.createElement('strong');
      who.textContent = m.name;
      const meta = document.createElement('span');
      meta.textContent = fmtTime(m.time);
      head.append(who, meta);
      const body = document.createElement('p');
      body.textContent = m.message;
      item.append(head, body);
      list.appendChild(item);
    }
  };

  const load = async () => {
    try {
      const data = await (await fetch('/api/guestbook')).json();
      render(data.messages || []);
    } catch (error) {
      list.textContent = '留言加载失败，刷新试试';
    }
  };
  load();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = msgInput.value.trim();
    if (!message) return;
    status.textContent = '发送中…';
    try {
      const response = await fetch('/api/guestbook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: nameInput.value.trim(), message }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '发送失败');
      msgInput.value = '';
      status.textContent = '留言成功 ✿';
      load();
    } catch (error) {
      status.textContent = error.message;
    }
  });
})();
