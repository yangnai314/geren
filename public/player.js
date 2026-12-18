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
    '#music-player{max-width:760px;margin:24px auto;padding:20px;border-radius:24px;' +
    'background:rgba(255,255,255,.78);backdrop-filter:blur(14px);border:1px solid #E58A9D;' +
    'box-shadow:0 12px 36px rgba(229,138,157,.18);color:#3B3335;font-family:inherit}' +
    '#music-player h2{margin:0 0 14px;font-size:1.25rem}' +
    '.mp-main{display:flex;gap:16px;align-items:center;flex-wrap:wrap}' +
    '.mp-cover{width:88px;height:88px;border-radius:16px;object-fit:cover;background:#FADCE2}' +
    '.mp-info{flex:1;min-width:180px}.mp-title{font-weight:700;font-size:1.05rem}' +
    '.mp-artist{color:#8C7E82;margin-top:4px}' +
    '.mp-controls{display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap}' +
    '.mp-btn{border:1px solid #E58A9D;background:#E58A9D;color:#fff;border-radius:999px;' +
    'padding:8px 16px;cursor:pointer;font:inherit;font-weight:600}' +
    '.mp-btn:hover{filter:brightness(1.05)}' +
    '.mp-progress{flex:1;min-width:140px;accent-color:#E58A9D}' +
    '.mp-volume{width:90px;accent-color:#5EA897}' +
    '.mp-time{color:#8C7E82;font-size:.85rem;min-width:92px;text-align:center}' +
    '.mp-list{margin:14px 0 0;padding:0;list-style:none}' +
    '.mp-list li{padding:9px 12px;border-radius:12px;cursor:pointer;color:#8C7E82}' +
    '.mp-list li:hover{background:#FADCE2}.mp-list li.on{background:#D4F0E7;color:#3B3335;font-weight:600}';
  document.head.appendChild(style);

  // 播放器结构，插入页脚之前
  const section = document.createElement('section');
  section.id = 'music-player';
  section.innerHTML =
    '<h2>🎵 我的歌单</h2>' +
    '<div class="mp-main">' +
    '<img class="mp-cover" alt="专辑封面">' +
    '<div class="mp-info"><div class="mp-title"></div><div class="mp-artist"></div>' +
    '<div class="mp-controls">' +
    '<button class="mp-btn mp-prev" type="button">⏮ 上一首</button>' +
    '<button class="mp-btn mp-play" type="button">▶ 播放</button>' +
    '<button class="mp-btn mp-next" type="button">下一首 ⏭</button>' +
    '</div>' +
    '<div class="mp-controls">' +
    '<input class="mp-progress" type="range" min="0" max="100" value="0" aria-label="进度">' +
    '<span class="mp-time">0:00 / 0:00</span>' +
    '<span aria-hidden="true">🔊</span>' +
    '<input class="mp-volume" type="range" min="0" max="100" value="80" aria-label="音量">' +
    '</div></div></div>' +
    '<ul class="mp-list"></ul>';
  const footer = document.querySelector('footer');
  if (footer) footer.parentNode.insertBefore(section, footer);
  else document.body.appendChild(section);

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
          '/api/ncm/song?id=' + song.id
        )).json();
        let info = Array.isArray(data) ? data[0] : data; if (!info || !info.url) { try { const md = await (await fetch('https://api.injahow.cn/meting/?server=netease&type=song&id=' + song.id)).json(); const mi = Array.isArray(md) ? md[0] : md; if (mi && mi.url) info = Object.assign({}, info, mi); } catch (e) {} }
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

  // 控制按钮
  playBtn.onclick = () => {
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };
  section.querySelector('.mp-prev').onclick = () => load(index - 1, true);
  section.querySelector('.mp-next').onclick = () => load(index + 1, true);
  section.querySelector('.mp-volume').oninput = (event) => {
    audio.volume = event.target.value / 100;
  };
  progressEl.oninput = () => {
    if (audio.duration) audio.currentTime = (progressEl.value / 100) * audio.duration;
  };

  // 播放状态同步
  audio.onplay = () => { playBtn.textContent = '⏸ 暂停'; };
  audio.onpause = () => { playBtn.textContent = '▶ 播放'; };
  audio.onended = () => load(index + 1, true);
  audio.ontimeupdate = () => {
    if (audio.duration) progressEl.value = (audio.currentTime / audio.duration) * 100;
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

  load(0, false);
})();
