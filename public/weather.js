// ============================================================
// weather.js —— 访客所在地天气
// 后台 /api/weather 按访客 IP 定位城市（Cloudflare），
// 数据来自 Open-Meteo，显示在「关于我」标题下方的小胶囊里。
// 定位不到 / 接口失败时不显示，不影响主页其他内容。
// ============================================================
(async () => {
  const pill = document.getElementById('weatherPill');
  if (!pill) return;
  try {
    const data = await (await fetch('/api/weather')).json();
    if (!data || typeof data.temp !== 'number') return;
    const describe = (code) => {
      if (code === 0) return ['☀️', '晴'];
      if (code <= 2) return ['🌤️', '多云'];
      if (code === 3) return ['☁️', '阴'];
      if (code === 45 || code === 48) return ['🌫️', '雾'];
      if (code >= 51 && code <= 57) return ['🌦️', '毛毛雨'];
      if (code >= 61 && code <= 67) return ['🌧️', '雨'];
      if (code >= 71 && code <= 77) return ['❄️', '雪'];
      if (code >= 80 && code <= 82) return ['🌦️', '阵雨'];
      if (code === 85 || code === 86) return ['🌨️', '阵雪'];
      if (code >= 95) return ['⛈️', '雷阵雨'];
      return ['🌡️', ''];
    };
    const [icon, text] = describe(data.code);
    const place = [data.region, data.city].filter(Boolean).join(' ') || '你那里';
    pill.textContent =
      icon + ' ' + place + ' ' + text + ' ' + Math.round(data.temp) + '°C' +
      (typeof data.min === 'number' && typeof data.max === 'number'
        ? '（' + Math.round(data.min) + '° ~ ' + Math.round(data.max) + '°）'
        : '') +
      ' · 湿度 ' + data.humidity + '%';
    pill.style.cssText =
      'display:inline-block;margin:0 0 18px;padding:7px 16px;border-radius:999px;' +
      'background:linear-gradient(90deg,rgba(250,220,226,.85),rgba(212,240,231,.85));' +
      'border:1px solid rgba(229,138,157,.45);color:#3B3335;font-size:.9rem;' +
      'box-shadow:0 4px 14px rgba(229,138,157,.18)';
    pill.hidden = false;
  } catch (error) {
    console.warn('weather load failed', error);
  }
})();
