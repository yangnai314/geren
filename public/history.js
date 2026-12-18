// ============================================================
// history.js —— 历史上的今天
//
// 数据来源：国内公开接口 xxapi（v2.xxapi.cn），国内可直接访问，
// 按服务器当天日期返回历史事件，显示在主页 #history 区块。
// 接口失败时显示提示，不影响主页其他内容。
// ============================================================
(async () => {
  const list = document.getElementById('historyList');
  const dateElement = document.getElementById('historyDate');
  if (!list) return;

  const now = new Date();
  if (dateElement) {
    dateElement.textContent =
      now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日';
  }

  try {
    const response = await fetch('https://v2.xxapi.cn/api/history');
    const data = await response.json();
    const events = (data.data || []).slice(0, 12);
    if (!events.length) throw new Error('no events');

    list.innerHTML = '';
    events.forEach((line) => {
      // 每条格式：「1978年12月18日 中共十一届三中全会召开」
      const match = String(line).match(/^(\d{4})年\d{1,2}月\d{1,2}日\s*(.*)$/);
      const item = document.createElement('li');
      item.className = 'history-item';
      const year = document.createElement('span');
      year.className = 'history-year';
      year.textContent = match ? match[1] + '年' : '';
      const text = document.createElement('span');
      text.textContent = match ? match[2] : String(line);
      item.append(year, text);
      list.appendChild(item);
    });
  } catch (error) {
    list.innerHTML = '<li class="history-item">今天的历史暂时加载不出来，晚点再来看看吧。</li>';
    console.warn('history load failed', error);
  }
})();
