// ============================================================
// weather.js —— 访客所在地天气（省 / 市 / 区）
// 优先请求浏览器定位：坐标 -> OpenStreetMap 反查省市区（中文）
// + Open-Meteo 天气；访客拒绝定位或失败时，退回后台
// /api/weather 的 IP 定位城市（中文名）。都不行就不显示。
// ============================================================
(async () => {
  const pill = document.getElementById('weatherPill');
  if (!pill) return;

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

  const show = (place, temp, code, min, max, humidity) => {
    const [icon, text] = describe(code);
    pill.textContent =
      icon + ' ' + place + ' ' + text + ' ' + Math.round(temp) + '°C' +
      (typeof min === 'number' && typeof max === 'number'
        ? '（' + Math.round(min) + '° ~ ' + Math.round(max) + '°）'
        : '') +
      ' · 湿度 ' + humidity + '%';
    pill.style.cssText =
      'display:inline-block;margin:0 0 18px;padding:7px 16px;border-radius:999px;' +
      'background:linear-gradient(90deg,rgba(250,220,226,.85),rgba(212,240,231,.85));' +
      'border:1px solid rgba(229,138,157,.45);color:#3B3335;font-size:.9rem;' +
      'box-shadow:0 4px 14px rgba(229,138,157,.18)';
    pill.hidden = false;
  };

  // IP 定位兜底（城市级）
  const showByIp = async () => {
    const data = await (await fetch('/api/weather')).json();
    if (!data || typeof data.temp !== 'number') return;
    const CITY_CN = {
      Shanghai: '上海', Beijing: '北京', Guangzhou: '广州', Shenzhen: '深圳',
      Chengdu: '成都', Chongqing: '重庆', Hangzhou: '杭州', Wuhan: '武汉',
      "Xi'an": '西安', Nanjing: '南京', Tianjin: '天津', Suzhou: '苏州',
      Zhengzhou: '郑州', Changsha: '长沙', Dongguan: '东莞', Shenyang: '沈阳',
      Qingdao: '青岛', Hefei: '合肥', Foshan: '佛山', Kunming: '昆明',
      Harbin: '哈尔滨', Jinan: '济南', Wenzhou: '温州', Changchun: '长春',
      Shijiazhuang: '石家庄', Dalian: '大连', Xiamen: '厦门', Fuzhou: '福州',
      Ningbo: '宁波', Nanning: '南宁', Guiyang: '贵阳', Nanchang: '南昌',
      Taiyuan: '太原', Lanzhou: '兰州', Urumqi: '乌鲁木齐', Hohhot: '呼和浩特',
      Haikou: '海口', Yinchuan: '银川', Xining: '西宁', Lhasa: '拉萨',
      'Hong Kong': '香港', Macau: '澳门', Taipei: '台北', Kaohsiung: '高雄',
    };
    show(CITY_CN[data.city] || data.city || '你那里',
      data.temp, data.code, data.min, data.max, data.humidity);
  };

  try {
    const position = await new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('no geolocation'));
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        timeout: 6000, maximumAge: 600000,
      });
    });
    const { latitude, longitude } = position.coords;
    const [placeData, weatherData] = await Promise.all([
      fetch('https://nominatim.openstreetmap.org/reverse?lat=' + latitude +
        '&lon=' + longitude + '&format=jsonv2&accept-language=zh-CN&zoom=10')
        .then((r) => r.json()),
      fetch('https://api.open-meteo.com/v1/forecast?latitude=' + latitude +
        '&longitude=' + longitude +
        '&current=temperature_2m,relative_humidity_2m,weather_code' +
        '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1')
        .then((r) => r.json()),
    ]);
    const address = (placeData && placeData.address) || {};
    // 省 / 市 / 区去重拼接（直辖市省市同名只显示一次）
    const parts = [];
    for (const part of [address.state, address.city, address.district,
      address.county, address.suburb]) {
      if (part && !parts.includes(part)) parts.push(part);
      if (parts.length >= 3) break;
    }
    const current = weatherData && weatherData.current;
    if (!current) throw new Error('no weather');
    show(parts.join(' ') || '你那里', current.temperature_2m,
      current.weather_code,
      weatherData.daily && weatherData.daily.temperature_2m_max[0],
      weatherData.daily && weatherData.daily.temperature_2m_min[0],
      current.relative_humidity_2m);
  } catch (error) {
    try { await showByIp(); } catch (e) { console.warn('weather load failed', e); }
  }
})();
