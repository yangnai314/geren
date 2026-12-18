// ============================================================
// player.js —— 网易云音乐播放器模块
//
// 歌单来源：/api/content 的 musicIds（在 /admin 内容管理里编辑，
//           每行一个网易云歌曲 ID）；未设置时用下方默认歌曲。
// 歌曲信息/播放地址：优先第三方 Meting API（api.injahow.cn），
//           失败时 fallback 到网易云官方外链播放地址。
// 注意：第三方 API 会看到访客 IP 与所请求的歌曲 ID，
//       可靠性也不受本站控制，故保留外链 fallback。
// ============================================================

(async () => {
  // 默认歌曲（后台未设置 musicIds 时使用）
  const DEFAULT_SONGS = [
    { id: '3442211596', name: 'you are my curse', artist: 'nyamura' },
    { id: '2097486090', name: '春日影', artist: 'MyGO!!!!!' },
  ];

  // 读取后台歌单
  let ids = [];
  try {
    const content = await (await fetch('/api/content')).json();
    if (Array.isArray(content.musicIds)) ids = content.musicIds.map(String).filter(Boolean);
    else if (typeof content.musicIds === 'string') ids = content.musicIds.split(/[^0-9]+/).filter(Boolean);
  } catch (error) { /* 读取失败用默认歌单 */ }
  const songs = (ids.length ? ids : DEFAULT_SONGS.map((s) => s.id)).map((id) => ({
    id,
    name: id.endsWith('.mp3') ? (id.includes('haruhikage') ? '春日影' : id.replace('.mp3', '')) : ((DEFAULT_SONGS.find((s) => s.id === id) || {}).name || '歌曲 ' + id),
    artist: id.endsWith('.mp3') ? 'MyGO!!!!!' : ((DEFAULT_SONGS.find((s) => s.id === id) || {}).artist || '网易云音乐'),
    cover: id.endsWith('.mp3') ? '/images/avatar.webp' : '',
    // 官方外链作为默认/fallback 播放地址
    url: id.endsWith('.mp3') ? '/music/' + id : 'https://music.163.com/song/media/outer/url?id=' + id + '.mp3',
  }));

  // 播放器样式（粉/薄荷玻璃主题，与 theme.css 色板一致）
  const style = document.createElement('style');
  style.textContent =
    '#music-player{position:fixed;right:18px;bottom:18px;z-index:1200;width:300px;max-width:calc(100vw - 24px);' +
    'padding:14px;border-radius:22px;color:#3B3335;font-family:inherit;overflow:hidden;' +
    'background:linear-gradient(150deg,rgba(250,220,226,.92),rgba(255,255,255,.9) 45%,rgba(212,240,231,.92));' +
    'backdrop-filter:blur(16px);border:1px solid rgba(229,138,157,.55);' +
    'box-shadow:0 18px 44px rgba(229,138,157,.32),inset 0 1px 0 rgba(255,255,255,.8)}' +
    '#music-player::before{content:"✿";position:absolute;top:-14px;right:44px;font-size:64px;color:rgba(229,138,157,.16);pointer-events:none}' +
    '#music-player h2{margin:0 0 12px;font-size:1rem;letter-spacing:.5px;display:flex;justify-content:space-between;align-items:center;position:relative}' +
    '.mp-toggle{border:none;background:rgba(255,255,255,.75);color:#C05A74;border-radius:999px;width:28px;height:28px;cursor:pointer;font:inherit;line-height:1;box-shadow:0 2px 8px rgba(229,138,157,.25);transition:transform .2s}' +
    '.mp-toggle:hover{transform:scale(1.12)}' +
    '#music-player.collapsed{width:auto;padding:8px 12px;border-radius:999px}' +
    '#music-player.collapsed h2{margin:0;font-size:.9rem;gap:10px}' +
    '#music-player.collapsed .mp-body{display:none}' +
    '@media (max-width:640px){#music-player{right:12px;bottom:12px;width:272px;padding:12px}' +
    '#music-player h2{font-size:.92rem;margin-bottom:8px}.mp-cover,.mp-cover-wrap{width:44px;height:44px}' +
    '.mp-main{gap:10px}.mp-title{font-size:.92rem}.mp-artist{font-size:.8rem}' +
    '.mp-controls{gap:6px;margin-top:10px;flex-wrap:wrap}' +
    '.mp-btn{flex:1;padding:7px 4px;font-size:.8rem}' +
    '.mp-progress{flex:1 1 100%}.mp-volume{flex:1;width:auto}' +
    '.mp-list li{padding:6px 9px;font-size:.85rem}}' +
    '.mp-main{display:flex;gap:14px;align-items:center;position:relative}' +
    '.mp-cover-wrap{position:relative;flex-shrink:0;width:64px;height:64px}' +
    '.mp-cover{width:64px;height:64px;border-radius:50%;object-fit:cover;background:#FADCE2;border:3px solid #fff;box-shadow:0 6px 16px rgba(229,138,157,.35)}' +
    '#music-player.playing .mp-cover{animation:mp-spin 9s linear infinite}' +
    '@keyframes mp-spin{to{transform:rotate(360deg)}}' +
    '.mp-eq{position:absolute;right:-3px;bottom:-3px;display:flex;gap:2px;align-items:flex-end;height:16px;padding:3px 4px;border-radius:999px;background:rgba(255,255,255,.9);box-shadow:0 2px 8px rgba(94,168,151,.35)}' +
    '.mp-eq i{width:3px;border-radius:2px;background:#5EA897;height:4px}' +
    '#music-player.playing .mp-eq i{animation:mp-eq .7s ease-in-out infinite alternate}' +
    '#music-player.playing .mp-eq i:nth-child(2){animation-delay:.18s;background:#E58A9D}' +
    '#music-player.playing .mp-eq i:nth-child(3){animation-delay:.36s}' +
    '@keyframes mp-eq{from{height:4px}to{height:12px}}' +
    '.mp-info{flex:1;min-width:0}.mp-title{font-weight:700;font-size:1rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.mp-artist{color:#8C7E82;margin-top:2px;font-size:.85rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.mp-controls{display:flex;gap:8px;align-items:center;margin-top:12px;position:relative}' +
    '.mp-btn{flex:1;white-space:nowrap;border:none;background:rgba(255,255,255,.8);color:#C05A74;border-radius:999px;' +
    'padding:7px 13px;cursor:pointer;font:inherit;font-weight:600;font-size:.85rem;box-shadow:0 3px 10px rgba(229,138,157,.22);transition:transform .15s,filter .15s}' +
    '.mp-btn:hover{transform:translateY(-1px);filter:brightness(1.03)}' +
    '.mp-btn:active{transform:scale(.96)}' +
    '.mp-play{background:linear-gradient(135deg,#E58A9D,#F2A7B8);color:#fff;flex:1}' +
    '.mp-range{-webkit-appearance:none;appearance:none;height:10px;border-radius:999px;outline:none;cursor:pointer;' +
    'background:linear-gradient(90deg,var(--mp-fill,#E58A9D) var(--mp-pct,0%),rgba(255,255,255,.85) var(--mp-pct,0%));' +
    'box-shadow:inset 0 1px 3px rgba(59,51,53,.15)}' +
    '.mp-range::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:#fff;' +
    'border:2px solid var(--mp-fill,#E58A9D);box-shadow:0 2px 8px rgba(229,138,157,.45);transition:transform .15s}' +
    '.mp-range::-webkit-slider-thumb:hover{transform:scale(1.2)}' +
    '.mp-range::-moz-range-thumb{width:20px;height:20px;border-radius:50%;background:#fff;border:2px solid var(--mp-fill,#E58A9D);box-shadow:0 2px 8px rgba(229,138,157,.45)}' +
    '.mp-progress{flex:1;min-width:0;--mp-fill:#E58A9D}' +
    '.mp-volume{width:84px;--mp-fill:#5EA897;--mp-pct:80%}' +
    '.mp-time{color:#8C7E82;font-size:.78rem;white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '.mp-list{margin:12px 0 0;padding:0;list-style:none;max-height:132px;overflow-y:auto;position:relative}' +
    '.mp-list li{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:8px 11px;border-radius:12px;cursor:pointer;color:#8C7E82;font-size:.9rem;transition:background .15s}' +
    '.mp-list li:hover{background:rgba(255,255,255,.7)}' +
    '.mp-list li.on{background:linear-gradient(90deg,rgba(212,240,231,.95),rgba(250,220,226,.95));color:#3B3335;font-weight:600}' +
    '.mp-list li.on::before{content:"♪ "}' +
    '@media (prefers-reduced-motion:reduce){#music-player.playing .mp-cover,#music-player.playing .mp-eq i{animation:none}}';
  document.head.appendChild(style);

  // 播放器结构：右下角悬浮小框，可收起
  const section = document.createElement('section');
  section.id = 'music-player';
  section.innerHTML =
    '<h2>🎵 我的歌单 <button class="mp-toggle" type="button" aria-label="收起播放器">−</button></h2>' +
    '<div class="mp-body"><div class="mp-main">' +
    '<div class="mp-cover-wrap"><img class="mp-cover" alt="专辑封面">' +
    '<span class="mp-eq" aria-hidden="true"><i></i><i></i><i></i></span></div>' +
    '<div class="mp-info"><div class="mp-title"></div><div class="mp-artist"></div></div></div>' +
    '<div class="mp-controls">' +
    '<button class="mp-btn mp-prev" type="button">⏮ 上一首</button>' +
    '<button class="mp-btn mp-play" type="button">▶ 播放</button>' +
    '<button class="mp-btn mp-next" type="button">下一首 ⏭</button>' +
    '</div>' +
    '<div class="mp-controls">' +
    '<input class="mp-progress mp-range" type="range" min="0" max="100" value="0" aria-label="进度">' +
    '<span class="mp-time">0:00 / 0:00</span>' +
    '<span aria-hidden="true">🔊</span>' +
    '<input class="mp-volume mp-range" type="range" min="0" max="100" value="80" aria-label="音量">' +
    '</div>' +
    '<ul class="mp-list"></ul></div>';
  document.body.appendChild(section);
  if (window.innerWidth < 640) { section.classList.add('collapsed'); }
  const toggleBtn = section.querySelector('.mp-toggle');
  if (section.classList.contains('collapsed')) toggleBtn.textContent = '+';
  toggleBtn.onclick = () => {
    const collapsed = section.classList.toggle('collapsed');
    toggleBtn.textContent = collapsed ? '+' : '−';
    toggleBtn.setAttribute('aria-label', collapsed ? '展开播放器' : '收起播放器');
  };

  const audio = new Audio();
  audio.preload = 'metadata';
  audio.volume = 0.8;
  let index = 0;

  const coverEl = section.querySelector('.mp-cover');
  const titleEl = section.querySelector('.mp-title');
  const artistEl = section.querySelector('.mp-artist');
  const playBtn = section.querySelector('.mp-play');
  const progressEl = section.querySelector('.mp-progress');
  const timeEl = section.querySelector('.mp-time');
  const listEl = section.querySelector('.mp-list');

  const formatTime = (seconds) => {
    if (!isFinite(seconds)) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return m + ':' + String(s).padStart(2, '0');
  };

  // 渲染歌单列表
  function renderList() {
    listEl.innerHTML = songs.map((song, i) =>
      '<li data-i="' + i + '" class="' + (i === index ? 'on' : '') + '">' +
      (i + 1) + '. ' + song.name + ' — ' + song.artist + '</li>'
    ).join('');
    listEl.querySelectorAll('li').forEach((li) => {
      li.onclick = () => load(+li.dataset.i, true);
    });
  }

  // 加载一首歌：先用已知信息显示，再向 Meting 补全封面/地址
  async function load(i, autoplay) {
    index = (i + songs.length) % songs.length;
    const song = songs[index];
    titleEl.textContent = song.name;
    artistEl.textContent = song.artist;
    coverEl.src = song.cover || '';
    coverEl.style.visibility = song.cover ? 'visible' : 'hidden';
    audio.src = song.url;
    renderList();
    if (autoplay) audio.play().catch(() => {});

    if (!song.fetched && !song.id.endsWith('.mp3')) {
      song.fetched = true;
      try {
        const data = await (await fetch(
          'https://api.injahow.cn/meting/?server=netease&type=song&id=' + song.id
        )).json();
        const info = Array.isArray(data) ? data[0] : data;
        if (info) {
          if (info.name) song.name = info.name;
          if (info.artist) song.artist = info.artist;
          if (info.pic) song.cover = info.pic;
          if (info.url) song.url = info.url;
          // 若仍是当前歌曲且尚未播放，换用 Meting 地址
          if (songs[index] === song && audio.paused && audio.currentTime === 0) {
            titleEl.textContent = song.name;
            artistEl.textContent = song.artist;
            coverEl.src = song.cover;
            coverEl.style.visibility = song.cover ? 'visible' : 'hidden';
            audio.src = song.url;
            if (autoplay) audio.play().catch(() => {});
          }
          renderList();
        }
      } catch (error) { /* Meting 失败时保留官方外链 */ }
    }
  }


  // 开局把所有歌曲的名字/歌手/封面都补全，避免歌单里显示「歌曲 ID」
  songs.forEach(async (song) => {
    if (song.fetched || song.id.endsWith('.mp3')) return;
    song.fetched = true;
    try {
      const data = await (await fetch(
        'https://api.injahow.cn/meting/?server=netease&type=song&id=' + song.id
      )).json();
      const info = Array.isArray(data) ? data[0] : data;
      if (!info) return;
      if (info.name) song.name = info.name;
      if (info.artist) song.artist = info.artist;
      if (info.pic) song.cover = info.pic;
      if (info.url) song.url = info.url;
      if (songs[index] === song && audio.paused && audio.currentTime === 0) {
        titleEl.textContent = song.name;
        artistEl.textContent = song.artist;
        coverEl.src = song.cover;
        coverEl.style.visibility = song.cover ? 'visible' : 'hidden';
        audio.src = song.url;
      }
      renderList();
    } catch (error) { /* 补全失败保留占位名，点播时再试 */ }
  });

  // 控制按钮
  playBtn.onclick = () => {
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };
  section.querySelector('.mp-prev').onclick = () => load(index - 1, true);
  section.querySelector('.mp-next').onclick = () => load(index + 1, true);
  const volumeEl = section.querySelector('.mp-volume');
  volumeEl.oninput = (event) => {
    audio.volume = event.target.value / 100;
    volumeEl.style.setProperty('--mp-pct', event.target.value + '%');
  };
  progressEl.oninput = () => {
    progressEl.style.setProperty('--mp-pct', progressEl.value + '%');
    if (audio.duration) audio.currentTime = (progressEl.value / 100) * audio.duration;
  };

  // 播放状态同步
  audio.onplay = () => { playBtn.textContent = '⏸ 暂停'; section.classList.add('playing'); };
  audio.onpause = () => { playBtn.textContent = '▶ 播放'; section.classList.remove('playing'); };
  audio.onended = () => load(index + 1, true);
  audio.ontimeupdate = () => {
    if (audio.duration) {
      progressEl.value = (audio.currentTime / audio.duration) * 100;
      progressEl.style.setProperty('--mp-pct', progressEl.value + '%');
    }
    timeEl.textContent = formatTime(audio.currentTime) + ' / ' + formatTime(audio.duration);
  };
  audio.onloadedmetadata = audio.ontimeupdate;
  // 当前地址播放失败时，fallback 到官方外链重试一次
  audio.onerror = () => {
    const song = songs[index];
    const outer = 'https://music.163.com/song/media/outer/url?id=' + song.id + '.mp3';
    if (!song.id.endsWith('.mp3') && !audio.src.includes('outer/url')) {
      audio.src = outer;
      audio.play().catch(() => {});
    }
  };

  // 打开网站不自动播放：默认停在ギターと孤独と蒼い惑星，
  // 访客自己点播放键才开始。
  const defaultIndex = songs.findIndex((song) => song.id === '2024541857');
  load(defaultIndex >= 0 ? defaultIndex : 0, false);
})();
