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
    // Cloudflare 定位返回英文城市名，常见城市转中文
    const CITY_CN = {
      Shanghai: '上海', Beijing: '北京', Guangzhou: '广州', Shenzhen: '深圳',
      Chengdu: '成都', Chongqing: '重庆', Hangzhou: '杭州', Wuhan: '武汉',
      "Xi'an": '西安', Nanjing: '南京', Tianjin: '天津', Suzhou: '苏州',
      Zhengzhou: '郑州', Changsha: '长沙', Dongguan: '东莞', Shenyang: '沈阳',
      Qingdao: '青岛', Hefei: '合肥', Foshan: '佛山', Kunming: '昆明',
      Harbin: '哈尔滨', Jinan: '济南', Wenzhou: '温州', Changchun: '长春',
      Shijiazhuang: '石家庄', Dalian: '大连', Xiamen: '厦门', Fuzhou: '福州',
      Ningbo: '宁波', Nanning: '南宁', Guiyang: '贵阳', Nanchang: '南昌',
      Taiyuan: '太原', Lanzhou: '兰州', 'Urumqi': '乌鲁木齐', Hohhot: '呼和浩特',
      Haikou: '海口', Yinchuan: '银川', Xining: '西宁', Lhasa: '拉萨',
      Wuxi: '无锡', Zhuhai: '珠海', Zhongshan: '中山', Huizhou: '惠州',
      Shantou: '汕头', Nantong: '南通', Xuzhou: '徐州', Yangzhou: '扬州',
      Changzhou: '常州', Shaoxing: '绍兴', Jiaxing: '嘉兴', Jinhua: '金华',
      Taizhou: '台州', Quanzhou: '泉州', Yantai: '烟台', Weihai: '威海',
      Luoyang: '洛阳', Kaifeng: '开封', Tangshan: '唐山', Baoding: '保定',
      Handan: '邯郸', Qinhuangdao: '秦皇岛', Baotou: '包头', Anshan: '鞍山',
      Jilin: '吉林', Daqing: '大庆', Qiqihar: '齐齐哈尔', Mudanjiang: '牡丹江',
      Yichang: '宜昌', Xiangyang: '襄阳', Zhuzhou: '株洲', Xiangtan: '湘潭',
      Guilin: '桂林', Liuzhou: '柳州', Sanya: '三亚', Mianyang: '绵阳',
      Leshan: '乐山', Zunyi: '遵义', Qujing: '曲靖', Dali: '大理',
      'Hong Kong': '香港', Macau: '澳门', Taipei: '台北', Kaohsiung: '高雄',
      Taichung: '台中', Tainan: '台南',
    };
    const place = CITY_CN[data.city] || data.city || '你那里';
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
