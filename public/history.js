// ============================================================
// history.js —— 历史上的今天
//
// 数据来源：维基百科「历史上的今天」公开接口（中文），
// 按访客本地日期取当天事件，显示在主页 #history 区块。
// 接口失败时显示提示，不影响主页其他内容。
// ============================================================
(async () => {
  const list = document.getElementById('historyList');
  const dateElement = document.getElementById('historyDate');
  if (!list) return;

  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  if (dateElement) {
    dateElement.textContent =
      now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日';
  }

  try {
    const response = await fetch(
      'https://zh.wikipedia.org/api/rest_v1/feed/onthisday/events/' + month + '/' + day,
      { headers: { accept: 'application/json' } },
    );
    const data = await response.json();
    const events = (data.events || []).slice(0, 12);
    if (!events.length) throw new Error('no events');

    list.innerHTML = '';
    events.forEach((event) => {
      const item = document.createElement('li');
      item.className = 'history-item';
      const year = document.createElement('span');
      year.className = 'history-year';
      year.textContent = event.year ? event.year + '年' : '';
      const text = document.createElement('span');
      text.textContent = event.text || '';
      item.append(year, text);
      list.appendChild(item);
    });
  } catch (error) {
    list.innerHTML = '<li class="history-item">今天的历史暂时加载不出来，晚点再来看看吧。</li>';
    console.warn('history load failed', error);
  }
})();
