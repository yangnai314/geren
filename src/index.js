// ============================================================
// src/index.js —— Cloudflare Worker 入口
//
// 职责：
//   1. /admin           管理页（图片管理 + 内容管理，密码登录）
//   2. /api/login       登录 / 登出（cookie 会话）
//   3. /api/images      图片列表 / 上传 / 删除（存 R2）
//   4. /api/content     内容 JSON 读取（公开）/ 保存（需登录，存 R2）
//   5. /api/douyin      抖音粉丝数（按 secUid 抓取，R2 缓存 1 小时）
//   6. /images/*        优先读 R2，没有时 fallback 到静态 /assets/*
//   7. 其他路径          交给静态资产（public/ 目录）
//
// 绑定（见 wrangler.jsonc）：
//   ASSETS  静态资产；IMAGES  R2 bucket yangnai-images
//   ADMIN_PASSWORD  管理密码（Worker secret）
// ============================================================

// 网站自带图片清单（管理页列表的默认项）
const STATIC_IMAGES = [
  'avatar.webp',
  'xiaohongshu-qr.png',
  'douyin-qr-yangnai.png',
  'douyin-qr-boqi.png',
  'bili-qr.png',
  'kuaishou-qr.png',
  'qq-qr.png',
  'wechat-qr.png',
  'instagram-qr.png',
  'threads-qr.png',
  'icons/xiaohongshu.svg',
  'icons/douyin.svg',
  'icons/bilibili.svg',
  'icons/kuaishou.svg',
  'icons/qq.svg',
  'icons/wechat.svg',
  'icons/instagram.svg',
  'icons/threads.svg',
];

// 允许的图片扩展名 -> MIME 类型
const IMAGE_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

// 后台从未保存过内容时，/api/content 返回的默认内容
const DEFAULT_CONTENT = {
  heroTitle: '阳奈 ✦',
  heroSubtitle: '一个来自上海的男生，喜欢二次元',
  heroTagline: '来自上海，几乎全天在线',
  aboutIntro: '你好呀，我是阳奈，一个来自上海的男生，平时几乎全天在线。',
  info: {
    name: '阳奈',
    gender: '男生',
    zodiac: '双鱼座',
    birthDate: '2008年3月14日',
    location: '上海',
    online: '几乎全天在线',
  },
  socials: [
    { platform: '小红书', name: 'YangNai', account: 'YangNai', link: '', qr: 'xiaohongshu-qr.png', icon: 'icons/xiaohongshu.svg' },
    { platform: '抖音', name: 'YangNai', account: '@YangNai 29163932218', link: '', qr: 'douyin-qr-yangnai.png', icon: 'icons/douyin.svg', secUid: 'MS4wLjABAAAA03DP_rAhBFquobKAv3p1V39_DoJMfbo3DrW_YqSNUvA' },
    { platform: '抖音', name: '博奇', account: '@博奇 boqi69', link: '', qr: 'douyin-qr-boqi.png', icon: 'icons/douyin.svg', secUid: 'MS4wLjABAAAAgmJi2GgTnYSq03PhkV26MtHNQqkyjovLBYTvwggikZc', followers: '' },
    { platform: '哔哩哔哩', name: 'Yang-Nai', account: 'Yang-Nai', link: 'https://space.bilibili.com/255620838', qr: 'bili-qr.png', icon: 'icons/bilibili.svg' },
    { platform: '快手', name: '博奇', account: '博奇', link: '', qr: 'kuaishou-qr.png', icon: 'icons/kuaishou.svg' },
    { platform: 'QQ', name: '3536255242', account: '3536255242', link: 'https://user.qzone.qq.com/3536255242', qr: 'qq-qr.png', icon: 'icons/qq.svg' },
    { platform: '微信', name: 'anhemao-0427', account: 'anhemao-0427', link: '', qr: 'wechat-qr.png', icon: 'icons/wechat.svg' },
    { platform: 'Instagram', name: '@yangnai554', account: '@yangnai554', link: 'https://instagram.com/yangnai554', qr: 'instagram-qr.png', icon: 'icons/instagram.svg' },
    { platform: 'Threads', name: '@yangnai314', account: '@yangnai314', link: 'https://threads.net/@yangnai314', qr: 'threads-qr.png', icon: 'icons/threads.svg' },
  ],
};

// ---- 登录会话 ----------------------------------------------------
// cookie 里存的是密码的 SHA-256 哈希，不存密码本身；
// 改密码后旧 cookie 自动失效。
async function sessionToken(env) {
  const data = new TextEncoder().encode('yangnai-admin:' + (env.ADMIN_PASSWORD || ''));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function isAuthed(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const match = (request.headers.get('cookie') || '').match(/yn_admin=([a-f0-9]+)/);
  return !!match && match[1] === (await sessionToken(env));
}

// ---- 小工具 ------------------------------------------------------
function jsonResponse(object, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(object), {
    status,
    headers: {
      'content-type': 'application/json;charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

// 校验图片文件名：只允许安全字符与图片扩展名，防路径穿越
function cleanImageKey(rawKey) {
  const key = decodeURIComponent(rawKey || '').replace(/^\/+/, '');
  if (!/^[A-Za-z0-9._\/-]+$/.test(key) || key.includes('..')) return null;
  const extension = key.split('.').pop().toLowerCase();
  return IMAGE_TYPES[extension] ? key : null;
}

// 读取后台保存的内容；没有保存过则返回默认内容
async function getContent(env) {
  try {
    const object = await env.IMAGES.get('content.json');
    if (object) return await object.json();
  } catch (error) {
    // 读取失败时走默认内容，不让主页报错
  }
  return DEFAULT_CONTENT;
}

// ---- 管理页 HTML --------------------------------------------------
// 图片管理 / 内容管理双标签，逻辑在页面内嵌脚本里。
const ADMIN_PAGE = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>网站管理 · 阳奈</title>
<style>
  :root{
    --bg:#FCF7F8; --ink:#3B3335; --sub:#8C7E82; --accent:#E58A9D; --accent-deep:#D96F88;
    --mint:#5EA897; --mint-soft:#D4F0E7; --pink-soft:#FADCE2; --line:#F0DEE2;
    --card:rgba(255,255,255,.78); --shadow:0 10px 34px rgba(217,111,136,.10),0 2px 8px rgba(59,51,53,.05);
    --radius:20px;
  }
  *{box-sizing:border-box}
  body{font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;margin:0;color:var(--ink);background:var(--bg);min-height:100vh}
  body::before,body::after{content:"";position:fixed;border-radius:50%;filter:blur(70px);z-index:-1;pointer-events:none}
  body::before{width:460px;height:460px;background:var(--pink-soft);top:-160px;right:-120px;opacity:.85}
  body::after{width:420px;height:420px;background:var(--mint-soft);bottom:-170px;left:-130px;opacity:.85}
  main{max-width:920px;margin:auto;padding:26px 16px 110px}
  a{color:var(--mint);text-decoration:none;font-size:.9rem}
  a:hover{text-decoration:underline}
  header.top{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;margin-bottom:4px}
  h1{font-size:1.55rem;margin:0;letter-spacing:.02em}
  h1 .flower{color:var(--accent)}
  .subtitle{color:var(--sub);font-size:.88rem;margin:4px 0 18px}
  .card{background:var(--card);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
    border:1px solid rgba(255,255,255,.9);border-radius:var(--radius);padding:22px;margin:14px 0;box-shadow:var(--shadow)}
  .card>h2{font-size:1.05rem;margin:0 0 4px;display:flex;align-items:center;gap:8px}
  .card>h2::before{content:"✿";color:var(--accent);font-size:.9rem}
  .card .desc{color:var(--sub);font-size:.85rem;margin:0 0 16px;line-height:1.55}
  h3.group{font-size:.92rem;margin:22px 0 10px;color:var(--ink);display:flex;align-items:center;gap:8px}
  h3.group::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,var(--line),transparent)}
  h3.group:first-child{margin-top:2px}
  /* 标签页 */
  .tabs{display:flex;gap:6px;flex-wrap:wrap;background:rgba(255,255,255,.7);backdrop-filter:blur(12px);
    border:1px solid rgba(255,255,255,.9);border-radius:999px;padding:5px;box-shadow:var(--shadow);
    position:sticky;top:12px;z-index:20}
  button{font:inherit;cursor:pointer;border:0;border-radius:999px;padding:9px 18px;
    background:linear-gradient(135deg,var(--accent),var(--accent-deep));color:#fff;font-weight:600;
    box-shadow:0 6px 16px rgba(217,111,136,.28);transition:transform .15s,box-shadow .15s,opacity .15s}
  button:hover{transform:translateY(-1px);box-shadow:0 9px 20px rgba(217,111,136,.34)}
  button:active{transform:translateY(0)}
  button:disabled{opacity:.55;cursor:default;transform:none}
  button.tab{background:transparent;color:var(--sub);box-shadow:none;font-weight:600;padding:8px 16px}
  button.tab:hover{color:var(--ink);transform:none;box-shadow:none}
  button.tab.on{background:linear-gradient(135deg,#7EC4B1,var(--mint));color:#fff;box-shadow:0 6px 16px rgba(94,168,151,.3)}
  button.ghost{background:#fff;color:var(--ink);border:1px solid var(--line);box-shadow:none;font-weight:600}
  button.del{background:#fff;color:#C4504B;border:1px solid #F3D3D1;box-shadow:none;padding:7px 14px;font-size:.86rem}
  button.del:hover{background:#FDF0EF;box-shadow:none}
  #logout{margin-left:auto;background:transparent;color:var(--sub);box-shadow:none}
  #logout:hover{color:#C4504B;transform:none;box-shadow:none}
  /* 表单 */
  .fields{display:grid;grid-template-columns:1fr 1fr;gap:14px 16px}
  .field{display:block;margin:0}
  .field.full{grid-column:1/-1}
  .field .lab{display:flex;justify-content:space-between;align-items:baseline;font-size:.86rem;font-weight:600;margin-bottom:5px}
  .field .hint{color:var(--sub);font-size:.74rem;font-weight:400}
  .field .count{color:var(--sub);font-size:.72rem;font-weight:400;font-variant-numeric:tabular-nums}
  input,select,textarea{font:inherit;width:100%;padding:10px 13px;border-radius:13px;border:1.5px solid var(--line);
    background:rgba(255,255,255,.92);color:var(--ink);outline:none;transition:border-color .15s,box-shadow .15s}
  textarea{resize:vertical;line-height:1.6;min-height:44px}
  input:focus,select:focus,textarea:focus{border-color:var(--accent);box-shadow:0 0 0 4px rgba(229,138,157,.16)}
  input::placeholder,textarea::placeholder{color:#C4B4B9}
  .row{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-top:12px}
  .row input,.row select{width:auto;flex:1 1 160px}
  .msg{color:var(--sub);font-size:.87rem;min-height:1.2em;margin:10px 0 0}
  /* 社交账号卡 */
  .soc{border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin:12px 0;background:rgba(255,255,255,.65)}
  .soc-head{display:flex;align-items:center;gap:9px;margin-bottom:11px}
  .soc-head .num{background:var(--pink-soft);color:var(--accent-deep);font-size:.76rem;font-weight:700;
    width:24px;height:24px;border-radius:50%;display:grid;place-items:center;flex:none}
  .soc-head .plat{font-weight:700;font-size:.95rem}
  .soc-head .acct{color:var(--sub);font-size:.84rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .soc-head button{margin-left:auto;flex:none}
  .soc .fields{gap:11px 13px}
  .soc .field .lab{font-size:.78rem;color:var(--sub)}
  /* 图片网格 */
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(172px,1fr));gap:14px;margin-top:14px}
  .item{background:rgba(255,255,255,.8);border:1px solid rgba(255,255,255,.9);border-radius:16px;padding:12px;
    box-shadow:0 4px 18px rgba(59,51,53,.06);word-break:break-all;font-size:.86rem}
  .item img{width:100%;height:132px;object-fit:contain;background:#FBF3F5;border-radius:11px}
  .item .key{margin:9px 0 5px;font-weight:600}
  .badge{display:inline-block;font-size:.72rem;background:var(--mint-soft);color:#3E7D6B;padding:2px 9px;border-radius:99px;font-weight:600}
  .badge.static{background:var(--pink-soft);color:var(--accent-deep)}
  .item .row{margin-top:10px}
  /* 访问/留言条目 */
  .entry{border:1px solid var(--line);border-radius:14px;padding:12px 15px;margin:10px 0;background:rgba(255,255,255,.65);font-size:.9rem;line-height:1.6}
  .entry .ua{color:var(--sub);font-size:.8rem;word-break:break-all}
  .entry p{margin:6px 0}
  /* 底部保存栏 */
  .savebar{position:fixed;left:0;right:0;bottom:0;z-index:30;display:flex;justify-content:center;padding:12px 16px calc(12px + env(safe-area-inset-bottom));
    background:linear-gradient(180deg,transparent,rgba(252,247,248,.92) 38%)}
  .savebar .inner{display:flex;gap:10px;align-items:center;background:rgba(255,255,255,.88);backdrop-filter:blur(14px);
    border:1px solid rgba(255,255,255,.95);border-radius:999px;padding:7px 7px 7px 20px;box-shadow:0 14px 38px rgba(217,111,136,.2);max-width:100%}
  .savebar .tip{color:var(--sub);font-size:.83rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .savebar button{padding:11px 30px;font-size:.98rem;flex:none}
  /* Toast */
  #toast{position:fixed;left:50%;bottom:96px;transform:translate(-50%,16px);z-index:40;opacity:0;pointer-events:none;
    background:#3B3335;color:#fff;padding:11px 22px;border-radius:999px;font-size:.92rem;font-weight:600;
    box-shadow:0 14px 34px rgba(59,51,53,.3);transition:opacity .25s,transform .25s;max-width:88vw;text-align:center}
  #toast.show{opacity:1;transform:translate(-50%,0)}
  #toast.ok{background:linear-gradient(135deg,#7EC4B1,var(--mint))}
  /* 登录 */
  #login{max-width:420px;margin:9vh auto 0;text-align:center;padding:34px 30px}
  #login h2{justify-content:center}
  #login h2::before{content:""}
  #login form{display:flex;flex-direction:column;gap:12px;margin-top:18px}
  #login input{text-align:center}
  @media (max-width:640px){
    main{padding:18px 12px 104px}
    .card{padding:17px 15px;border-radius:17px}
    .fields{grid-template-columns:1fr}
    .soc .fields{grid-template-columns:1fr 1fr}
    .tabs{border-radius:22px}
    button.tab{padding:8px 12px;font-size:.9rem}
    #logout{margin-left:0}
    .savebar .tip{display:none}
    .savebar .inner{padding:7px}
    .savebar button{padding:11px 34px}
  }
</style>
</head>
<body>
<main>
  <header class="top">
    <h1><span class="flower">✿</span> 网站管理</h1>
    <a href="/">← 返回主页</a>
  </header>
  <p class="subtitle">改完记得保存，刷新主页就能看到新样子。</p>

  <!-- 登录区：未登录时显示 -->
  <div id="login" class="card" hidden>
    <h2>管理员登录</h2>
    <p class="desc">输入后台密码继续</p>
    <form id="lf">
      <input type="password" id="pw" placeholder="密码" required autocomplete="current-password">
      <button>登录</button>
    </form>
    <p id="le" class="msg"></p>
  </div>

  <!-- 管理区：登录后显示 -->
  <div id="app" hidden>
    <nav class="tabs">
      <button class="tab on" id="tabImg" type="button">图片管理</button>
      <button class="tab" id="tabCon" type="button">内容管理</button>
      <button class="tab" id="tabVis" type="button">访问记录</button>
      <button class="tab" id="tabGb" type="button">留言管理</button>
      <button id="logout" type="button">登出</button>
    </nav>

    <!-- 图片管理 -->
    <section id="secImg">
      <div class="card">
        <h2>上传 / 取代图片</h2>
        <p class="desc">选择要取代的网站图片，或输入新文件名。上传后主页即时使用新图；删除 R2 版本会恢复静态原图。</p>
        <form id="uf" class="row" style="margin-top:0">
          <select id="target"></select>
          <input id="key" placeholder="自定义文件名（可留空）">
          <input type="file" id="file" accept="image/*" required>
          <button>上传</button>
        </form>
        <p id="ue" class="msg"></p>
        <div class="row"><button id="testup" type="button" class="ghost">测试上传（复制头像）</button></div>
      </div>
      <div class="card">
        <h2>目前图片</h2>
        <div class="grid" id="grid"></div>
      </div>
    </section>

    <!-- 内容管理 -->
    <section id="secCon" hidden>
      <div class="card">
        <h2>内容管理</h2>
        <p class="desc">主页上显示的文字都在这里改。改完点底部「保存内容」，刷新主页生效。</p>
        <div id="cform"></div>

        <h3 class="group">社交账号</h3>
        <div id="socials"></div>
        <div class="row"><button id="addSoc" type="button" class="ghost">＋ 添加账号</button></div>

        <h3 class="group">音乐歌单</h3>
        <label class="field full">
          <span class="lab">网易云歌曲 ID 列表 <span class="hint">每行一个，填歌曲 ID 或已上传的 MP3 文件名</span></span>
          <textarea id="musicIds" rows="4" placeholder="3442211596 或 haruhikage.mp3"></textarea>
        </label>
        <div class="row">
          <input id="musicKey" placeholder="文件名，如 haruhikage.mp3" value="haruhikage.mp3">
          <input type="file" id="musicFile" accept="audio/mpeg,.mp3">
          <button id="musicUp" type="button" class="ghost">上传 MP3 到 R2</button>
        </div>
        <p id="musicMsg" class="msg"></p>
        <p id="ce" class="msg"></p>
      </div>
      <div class="savebar">
        <div class="inner">
          <span class="tip">改动不会自动保存哦</span>
          <button id="saveCon" type="button">保存内容</button>
        </div>
      </div>
    </section>

    <!-- 访问记录 -->
    <section id="secVis" hidden>
      <div class="card">
        <h2>访问记录</h2>
        <p class="desc">最近 200 条主页访问：访客 IP、地区和设备。同一 IP 10 分钟内重复访问只更新时间。</p>
        <div class="row" style="margin-top:0">
          <button id="visRefresh" type="button" class="ghost">刷新</button>
          <button id="visClear" type="button" class="del">清空记录</button>
        </div>
        <p id="visMsg" class="msg"></p>
        <div id="visList"></div>
      </div>
    </section>

    <!-- 留言管理 -->
    <section id="secGb" hidden>
      <div class="card">
        <h2>留言管理</h2>
        <p class="desc">主页留言板上的留言，点「删除这条」即可删掉刷屏或不合适的留言。</p>
        <div class="row" style="margin-top:0">
          <button id="gbRefresh" type="button" class="ghost">刷新</button>
        </div>
        <p id="gbMsg" class="msg"></p>
        <div id="gbList"></div>
      </div>
    </section>
  </div>
</main>
<div id="toast" role="status"></div>

<script>
const $ = (id) => document.getElementById(id);
let CONTENT = null; // 当前编辑中的内容 JSON
let toastTimer = null;

// 底部小提示，代替弹窗
function toast(text, ok) {
  const el = $('toast');
  el.textContent = text;
  el.className = 'show' + (ok ? ' ok' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 2800);
}

// ---- 标签切换 ----------------------------------------------------
function showTab(name) {
  $('secImg').hidden = name !== 'img';
  $('secCon').hidden = name !== 'con';
  $('secVis').hidden = name !== 'vis';
  $('secGb').hidden = name !== 'gb';
  $('tabImg').classList.toggle('on', name === 'img');
  $('tabCon').classList.toggle('on', name === 'con');
  $('tabVis').classList.toggle('on', name === 'vis');
  $('tabGb').classList.toggle('on', name === 'gb');
  if (name === 'con') loadContent();
  if (name === 'vis') loadVisits();
  if (name === 'gb') loadGuestbook();
}
$('tabImg').onclick = () => showTab('img');
$('tabCon').onclick = () => showTab('con');
$('tabVis').onclick = () => showTab('vis');
$('tabGb').onclick = () => showTab('gb');

// ---- 访问记录 ----------------------------------------------------
async function loadVisits() {
  $('visMsg').textContent = '加载中…';
  $('visRefresh').disabled = true;
  const r = await fetch('/api/visits');
  $('visRefresh').disabled = false;
  if (!r.ok) { $('visMsg').textContent = '加载失败'; return; }
  const data = await r.json();
  const list = data.visits || [];
  $('visMsg').textContent = '共 ' + list.length + ' 条';
  $('visList').innerHTML = list.map(function (v) {
    const time = new Date(v.time).toLocaleString('zh-CN', { hour12: false });
    const place = [v.country, v.region, v.city].filter(Boolean).join(' ');
    return '<div class="entry"><b>' + escAttr(v.ip) + '</b> <span class="badge">' + escAttr(place) + '</span>' +
      '<div>' + escAttr(time) + ' · 访问 ' + (v.count || 1) + ' 次 · ' + escAttr(v.path) + '</div>' +
      '<div class="ua">' + escAttr(v.ua) + '</div></div>';
  }).join('') || '<p class="msg">暂无记录</p>';
}
async function loadGuestbook() {
  $('gbMsg').textContent = '加载中…';
  const r = await fetch('/api/guestbook');
  if (!r.ok) { $('gbMsg').textContent = '加载失败'; return; }
  const data = await r.json();
  const list = data.messages || [];
  $('gbMsg').textContent = '共 ' + list.length + ' 条';
  const box = $('gbList');
  box.textContent = '';
  if (!list.length) { box.innerHTML = '<p class="msg">还没有留言</p>'; return; }
  for (const m of list) {
    const div = document.createElement('div');
    div.className = 'entry';
    const head = document.createElement('b');
    head.textContent = m.name || '路人';
    const meta = document.createElement('span');
    meta.className = 'badge';
    meta.textContent = new Date(m.time).toLocaleString('zh-CN', { hour12: false });
    const body = document.createElement('p');
    body.textContent = m.message || '';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'del';
    btn.textContent = '删除这条';
    btn.onclick = async () => {
      if (!confirm('确定删除这条留言？')) return;
      btn.disabled = true;
      const d = await fetch('/api/guestbook?id=' + encodeURIComponent(m.id), { method: 'DELETE' });
      if (d.ok) { toast('留言已删除', true); loadGuestbook(); }
      else { btn.disabled = false; $('gbMsg').textContent = '删除失败，重新登录后台再试'; }
    };
    div.append(head, ' ', meta, body, btn);
    box.appendChild(div);
  }
}
$('gbRefresh').onclick = loadGuestbook;
$('visRefresh').onclick = loadVisits;
$('visClear').onclick = async () => {
  if (!confirm('确定清空全部访问记录？')) return;
  await fetch('/api/visits', { method: 'DELETE' });
  loadVisits();
};

// ---- 图片管理 ----------------------------------------------------
// 加载图片列表；401 表示未登录，显示登录区
async function load() {
  const response = await fetch('/api/images');
  if (response.status === 401) {
    $('login').hidden = false;
    $('app').hidden = true;
    return;
  }
  $('login').hidden = true;
  $('app').hidden = false;
  const data = await response.json();
  $('target').innerHTML = data.items.map((i) => '<option>' + i.key + '</option>').join('');
  $('grid').innerHTML = data.items.map((i) =>
    '<div class="item">' +
      '<img src="/images/' + i.key + '?t=' + Date.now() + '" alt="">' +
      '<div class="key">' + i.key + '</div>' +
      '<span class="badge' + (i.managed ? '' : ' static') + '">' + (i.managed ? 'R2 已取代' : '静态原图') + '</span>' +
      '<div class="row"><a href="/images/' + i.key + '" target="_blank">预览</a>' +
      (i.managed ? '<button class="del" onclick="del(\\'' + i.key + '\\')">删除 R2 版</button>' : '') +
      '</div></div>'
  ).join('');
}

// 删除某张图的 R2 版本（主页自动恢复静态原图）
async function del(key) {
  if (!confirm('删除 ' + key + ' 的 R2 版本？')) return;
  await fetch('/api/images?key=' + encodeURIComponent(key), { method: 'DELETE' });
  load();
}

// ---- 内容管理 ----------------------------------------------------
// [字段名, 标签, 说明, 是否多行]
const TEXT_FIELDS = [
  ['heroTitle', '主标题', '主页大字标题', false],
  ['heroSubtitle', '副标题', '标题下方一行', false],
  ['heroTagline', '标语', '一句小标语', false],
  ['aboutIntro', '关于我介绍', '「关于我」段落文字', true],
];
const INFO_FIELDS = [
  ['name', '名字', ''],
  ['gender', '性别', ''],
  ['zodiac', '星座', ''],
  ['birthDate', '生日', '如 2008年3月14日'],
  ['location', '所在地', ''],
  ['online', '在线时间', '如 晚上在线'],
];
const SOC_FIELDS = [
  ['platform', '平台', '如 Instagram'],
  ['name', '名称', '显示名'],
  ['account', '账号', '@账号或 ID'],
  ['link', '主页链接', 'https://…'],
  ['qr', '二维码图片', '图片文件名'],
  ['icon', '图标', '图标标识'],
  ['secUid', '抖音 sec_uid', '自动抓粉丝，可留空'],
];

function escAttr(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// 带字数统计的字段
function fieldHtml(id, label, hint, multiline, full) {
  const control = multiline
    ? '<textarea id="' + id + '" rows="3"></textarea>'
    : '<input id="' + id + '">';
  return '<label class="field' + (full ? ' full' : '') + '">' +
    '<span class="lab">' + label +
    (hint ? ' <span class="hint">' + hint + '</span>' : '') +
    '<span class="count" id="' + id + '_n"></span></span>' + control + '</label>';
}

function bindCount(id) {
  const el = $(id), n = $(id + '_n');
  if (!el || !n) return;
  const update = () => { n.textContent = el.value.length + ' 字'; };
  el.addEventListener('input', update);
  update();
}

// 读取内容并填入表单
async function loadContent() {
  CONTENT = await (await fetch('/api/content')).json();
  $('cform').innerHTML =
    '<h3 class="group">站点文案</h3><div class="fields">' +
    TEXT_FIELDS.map((f) => fieldHtml('cf_' + f[0], f[1], f[2], f[3], f[3])).join('') +
    '</div><h3 class="group">个人信息</h3><div class="fields">' +
    INFO_FIELDS.map((f) => fieldHtml('ci_' + f[0], f[1], f[2], false, false)).join('') +
    '</div>';
  TEXT_FIELDS.forEach((f) => { $('cf_' + f[0]).value = CONTENT[f[0]] || ''; bindCount('cf_' + f[0]); });
  INFO_FIELDS.forEach((f) => { $('ci_' + f[0]).value = (CONTENT.info || {})[f[0]] || ''; });
  $('musicIds').value = (CONTENT.musicIds || ['3442211596', '2097486090']).join('\\n');
  renderSocials();
}

// 渲染社交账号编辑卡
function renderSocials() {
  $('socials').innerHTML = CONTENT.socials.map((s, i) =>
    '<div class="soc">' +
      '<div class="soc-head"><span class="num">' + (i + 1) + '</span>' +
      '<span class="plat">' + escAttr(s.platform || '新平台') + '</span>' +
      '<span class="acct">' + escAttr(s.account || '') + '</span>' +
      '<button class="del" type="button" onclick="rmSoc(' + i + ')">删除</button></div>' +
      '<div class="fields">' +
      SOC_FIELDS.map((f) =>
        '<label class="field' + (f[0] === 'link' || f[0] === 'secUid' ? ' full' : '') + '">' +
        '<span class="lab">' + f[1] + '</span>' +
        '<input data-i="' + i + '" data-k="' + f[0] + '" placeholder="' + f[2] + '" value="' + escAttr(s[f[0]]) + '">' +
        '</label>').join('') +
      '</div></div>'
  ).join('');
}

// 把表单里的社交账号读回 CONTENT（增删/保存前调用）
function collectSocials() {
  document.querySelectorAll('#socials input').forEach((input) => {
    CONTENT.socials[+input.dataset.i][input.dataset.k] = input.value;
  });
}

function rmSoc(index) {
  collectSocials();
  CONTENT.socials.splice(index, 1);
  renderSocials();
}

$('addSoc').onclick = () => {
  collectSocials();
  CONTENT.socials.push({ platform: '新平台', name: '', account: '', link: '', qr: '', icon: '' });
  renderSocials();
};

// 保存内容：按钮状态 + toast 反馈
$('saveCon').onclick = async () => {
  const btn = $('saveCon');
  collectSocials();
  TEXT_FIELDS.forEach((f) => { CONTENT[f[0]] = $('cf_' + f[0]).value; });
  CONTENT.info = CONTENT.info || {};
  INFO_FIELDS.forEach((f) => { CONTENT.info[f[0]] = $('ci_' + f[0]).value; });
  CONTENT.musicIds = $('musicIds').value.split('\\n').map((s) => s.trim()).filter(Boolean);
  btn.disabled = true;
  btn.textContent = '保存中…';
  try {
    const response = await fetch('/api/content', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(CONTENT),
    });
    if (response.ok) {
      $('ce').textContent = '保存成功 ✓ 刷新主页即可看到';
      toast('保存成功 ✿ 刷新主页即可看到', true);
    } else if (response.status === 401) {
      $('ce').textContent = '登录已过期，请重新登录';
      toast('登录已过期，请重新登录');
      load();
    } else {
      $('ce').textContent = '保存失败';
      toast('保存失败，再试一次');
    }
  } catch (e) {
    $('ce').textContent = '保存失败：网络错误';
    toast('保存失败：网络错误');
  }
  btn.disabled = false;
  btn.textContent = '保存内容';
};

// ---- 登录 / 上传 / 登出 -------------------------------------------
$('lf').onsubmit = async (event) => {
  event.preventDefault();
  const response = await fetch('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: $('pw').value }),
  });
  $('le').textContent = response.ok ? '' : '密码错误';
  load();
};

$('uf').onsubmit = async (event) => {
  event.preventDefault();
  const formData = new FormData();
  formData.append('key', $('key').value || $('target').value);
  formData.append('file', $('file').files[0]);
  const response = await fetch('/api/images', { method: 'POST', body: formData });
  $('ue').textContent = response.ok ? '上传成功 ✓' : '上传失败：' + (await response.text());
  if (response.ok) toast('上传成功 ✓', true);
  load();
};

// 一键自检：把现有头像复制上传为 test-upload.webp
$('testup').onclick = async () => {
  const blob = await (await fetch('/images/avatar.webp')).blob();
  const formData = new FormData();
  formData.append('key', 'test-upload.webp');
  formData.append('file', new File([blob], 'test-upload.webp', { type: 'image/webp' }));
  const response = await fetch('/api/images', { method: 'POST', body: formData });
  $('ue').textContent = response.ok ? '测试上传成功 ✓' : '测试上传失败';
  load();
};

$('musicUp').onclick = async () => {
  const f = $('musicFile').files[0];
  if (!f) { $('musicMsg').textContent = '请先选择 MP3 文件'; return; }
  const fd = new FormData();
  fd.append('key', $('musicKey').value || f.name);
  fd.append('file', f);
  $('musicMsg').textContent = '上传中…';
  const r = await fetch('/api/music', { method: 'POST', body: fd });
  $('musicMsg').textContent = r.ok ? '上传成功 ✓ 把文件名加进上方歌单并保存' : '上传失败：' + (await r.text());
  if (r.ok) toast('MP3 上传成功 ✓', true);
};

$('logout').onclick = async () => {
  await fetch('/api/logout', { method: 'POST' });
  load();
};

load();
</script>
</body>
</html>`;

// 记录一次主页访问到 R2 visits.json（最多 200 条，同 IP 10 分钟内合并）
async function recordVisit(request, env) {
  try {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    const cf = request.cf || {};
    const object = await env.IMAGES.get('visits.json');
    const visits = object ? JSON.parse(await object.text()) : [];
    const now = Date.now();
    const recent = visits.find((v) => v.ip === ip && now - v.time < 10 * 60 * 1000);
    if (recent) {
      recent.time = now;
      recent.count = (recent.count || 1) + 1;
    } else {
      visits.unshift({
        ip,
        country: cf.country || '',
        region: cf.region || '',
        city: cf.city || '',
        path: new URL(request.url).pathname,
        ua: (request.headers.get('user-agent') || '').slice(0, 200),
        time: now,
        count: 1,
      });
    }
    await env.IMAGES.put('visits.json', JSON.stringify(visits.slice(0, 200)), {
      httpMetadata: { contentType: 'application/json' },
    });
  } catch (e) { /* 记录失败不影响访问 */ }
}

// ---- Worker 入口 ---------------------------------------------------
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    // 管理页
    if (path === '/admin' || path === '/admin/') {
      return new Response(ADMIN_PAGE, {
        headers: {
          'content-type': 'text/html;charset=utf-8',
          'cache-control': 'no-store',
          'x-robots-tag': 'noindex',
        },
      });
    }

    // 登录：密码正确则下发会话 cookie（24 小时）
    if (path === '/api/login' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      if (env.ADMIN_PASSWORD && body.password === env.ADMIN_PASSWORD) {
        return jsonResponse({ ok: true }, 200, {
          'set-cookie':
            'yn_admin=' + (await sessionToken(env)) +
            '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=86400',
        });
      }
      return jsonResponse({ error: 'bad password' }, 401);
    }

    // 登出：清除 cookie
    if (path === '/api/logout' && request.method === 'POST') {
      return jsonResponse({ ok: true }, 200, {
        'set-cookie': 'yn_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0',
      });
    }

    // 抖音粉丝数：按内容里抖音账号的 secUid 抓取，R2 缓存 1 小时
    // 抓取失败时返回上次缓存；从未成功则 followers 为空，前端不显示
    if (path === '/api/douyin' && request.method === 'GET') {
      const content = await getContent(env);
      const defaults = DEFAULT_CONTENT.socials.filter(
        (s) => s.platform === '抖音' && s.secUid,
      );
      const accounts = (content.socials || [])
        .filter((s) => s.platform === '抖音')
        .map((s) => {
          if (s.secUid) return s;
          const fallback = defaults.find(
            (d) => d.name === s.name || d.account === s.account,
          );
          return fallback ? { ...s, secUid: fallback.secUid } : s;
        })
        .filter((s) => s.secUid);
      const result = [];
      for (const account of accounts) {
        const cacheKey = 'douyin-cache-' + account.secUid + '.json';
        let cached = null;
        try {
          const object = await env.IMAGES.get(cacheKey);
          if (object) cached = await object.json();
        } catch (error) {}
        const fresh =
          cached && Date.now() - (cached.updatedAt || 0) < 600 * 1000;
        if (!fresh) {
          try {
            const response = await fetch(
              'https://www.iesdouyin.com/web/api/v2/user/info/?sec_uid=' +
                encodeURIComponent(account.secUid),
              {
                headers: {
                  'user-agent':
                    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
                  'accept-language': 'zh-CN',
                },
              },
            );
            const data = await response.json();
            const info = data && data.user_info;
            const followers =
              info &&
              (info.mplatform_followers_count ?? info.follower_count);
            if (typeof followers === 'number') {
              cached = {
                secUid: account.secUid,
                nickname: info.nickname || account.name,
                uniqueId: info.unique_id || '',
                followers,
                following: info.following_count ?? null,
                totalFavorited: info.total_favorited || '',
                awemeCount: info.aweme_count ?? null,
                updatedAt: Date.now(),
              };
              await env.IMAGES.put(cacheKey, JSON.stringify(cached), {
                httpMetadata: { contentType: 'application/json' },
              });
            }
          } catch (error) {
            // 抓取失败保留旧缓存
          }
        }
        result.push(
          cached || { secUid: account.secUid, name: account.name, followers: null },
        );
      }
      return jsonResponse({ accounts: result });
    }

    // B站粉丝数（公开接口，R2 缓存 1 小时）
    if (path === '/api/bilibili' && request.method === 'GET') {
      const cacheKey = 'bilibili-cache.json';
      let cached = null;
      try {
        const object = await env.IMAGES.get(cacheKey);
        if (object) cached = await object.json();
      } catch (error) {}
      const fresh = cached && Date.now() - (cached.updatedAt || 0) < 600 * 1000;
      if (!fresh) {
        try {
          const info = await (await fetch('https://uapis.cn/api/v1/social/bilibili/userinfo?uid=255620838')).json();
          if (info && typeof info.follower === 'number') {
            cached = {
              follower: info.follower,
              following: info.following,
              video: info.archive_count || 0,
              opus: info.article_count || 0,
              updatedAt: Date.now(),
            };
            await env.IMAGES.put(cacheKey, JSON.stringify(cached), {
              httpMetadata: { contentType: 'application/json' },
            });
          }
        } catch (error) {}
      }
      return jsonResponse(cached || { follower: null });
    }

    // 留言板：GET 公开列表，POST 发留言（存 R2 guestbook.json，最多 200 条）
    if (path === '/api/guestbook') {
      let messages = [];
      try {
        const object = await env.IMAGES.get('guestbook.json');
        if (object) messages = await object.json();
      } catch (error) {}
      if (request.method === 'GET') {
        return jsonResponse({
          messages: messages.slice(0, 100).map(({ ip, ...rest }) => rest),
        });
      }
      if (request.method === 'POST') {
        let body = {};
        try { body = await request.json(); } catch (error) {}
        const name = String(body.name || '').trim().slice(0, 20) || '路人';
        const text = String(body.message || '').trim().slice(0, 300);
        if (!text) return jsonResponse({ error: '留言不能为空' }, 400);
        const ip = request.headers.get('cf-connecting-ip') || '';
        const recent = messages.filter(
          (m) => m.ip === ip && Date.now() - m.time < 60 * 1000,
        );
        if (recent.length >= 3) {
          return jsonResponse({ error: '发得太快啦，歇一分钟' }, 429);
        }
        const entry = {
          id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name,
          message: text,
          city: (request.cf && request.cf.city) || '',
          time: Date.now(),
          ip,
        };
        messages.unshift(entry);
        messages = messages.slice(0, 200);
        await env.IMAGES.put('guestbook.json', JSON.stringify(messages), {
          httpMetadata: { contentType: 'application/json' },
        });
        const { ip: _ip, ...publicEntry } = entry;
        return jsonResponse({ ok: true, entry: publicEntry });
      }
      if (request.method === 'DELETE') {
        if (!(await isAuthed(request, env))) return jsonResponse({ error: '未登录' }, 401);
        const id = url.searchParams.get('id');
        messages = messages.filter((m) => m.id !== id);
        await env.IMAGES.put('guestbook.json', JSON.stringify(messages), {
          httpMetadata: { contentType: 'application/json' },
        });
        return jsonResponse({ ok: true });
      }
    }
    // 历史上的今天（维基百科 On this day 服务端抓取=反代，国内访客直连本站即可；
    // R2 按日缓存，北京时间零点更新；维基失败时回退接口盒子旧源）
    if (path === '/api/history' && request.method === 'GET') {
      const bj = new Date(Date.now() + 8 * 3600 * 1000);
      const month = bj.getUTCMonth() + 1;
      const day = bj.getUTCDate();
      const cacheKey = 'history-' + bj.getUTCFullYear() + '-' + month + '-' + day + '.json';
      let cached = null;
      try {
        const object = await env.IMAGES.get(cacheKey);
        if (object) cached = await object.json();
      } catch (error) {}
      // 只认维基源缓存；旧接口盒子缓存视为过期，触发重新抓取
      if (!cached || cached.source !== 'wikipedia-proxy-v3' || !cached.events || cached.events.length < 6) {
        let events = [];
        try {
          const mm = String(month).padStart(2, '0');
          const dd = String(day).padStart(2, '0');
          const resp = await fetch(
            'https://proxy.yangnaijp.dpdns.org/p/zh.wikipedia.org/api/rest_v1/feed/onthisday/events/' + mm + '/' + dd,
            {
              headers: {
                'User-Agent': 'yangnai-site/1.0 (https://yangnai.ccwu.cc)',
                'Accept-Language': 'zh-cn',
              },
            },
          );
          if (resp.ok) {
            const data = await resp.json();
            const seen = new Set();
            for (const item of data.events || []) {
              const title = String(item.text || '').trim();
              const year = Number(item.year) || 0;
              if (title && year > 0 && !seen.has(title)) {
                seen.add(title);
                events.push({ year, title });
              }
            }
            events.sort((a, b) => b.year - a.year);
          }
        } catch (error) {}
        if (events.length >= 6) {
          cached = { month, day, source: 'wikipedia-proxy-v3', events: events };
          try {
            await env.IMAGES.put(cacheKey, JSON.stringify(cached), {
              httpMetadata: { contentType: 'application/json' },
            });
          } catch (error) {}
        } else {
          // 回退：接口盒子旧源（随机返回，18 次并行去重）
          try {
            const url = 'https://cn.apihz.cn/api/zici/today.php?id=88888888&key=88888888&m=' + month + '&d=' + day;
            const results = await Promise.allSettled(
              Array.from({ length: 18 }, () => fetch(url).then((r) => r.json())),
            );
            const seen = new Set();
            const fallback = [];
            for (const result of results) {
              const item = result.status === 'fulfilled' ? result.value : null;
              if (item && item.code === 200 && item.title && !seen.has(item.title)) {
                seen.add(item.title);
                fallback.push({ year: Number(item.y) || 0, title: item.title });
              }
            }
            fallback.sort((a, b) => b.year - a.year);
            if (fallback.length >= 6) {
              cached = { month, day, source: 'apihz', events: fallback.slice(0, 50) };
              await env.IMAGES.put(cacheKey, JSON.stringify(cached), {
                httpMetadata: { contentType: 'application/json' },
              });
            }
          } catch (error) {}
        }
      }
      return jsonResponse(cached || { month, day, events: [] });
    }

    // 访客所在地天气（Cloudflare IP 定位 + Open-Meteo，按城市缓存 30 分钟）
    if (path === '/api/weather' && request.method === 'GET') {
      const cf = request.cf || {};
      const city = cf.city || '';
      const lat = cf.latitude;
      const lon = cf.longitude;
      if (!lat || !lon) return jsonResponse({ city, weather: null });
      const cacheKey = 'weather-' + (city || lat + ',' + lon) + '.json';
      let cached = null;
      try {
        const object = await env.IMAGES.get(cacheKey);
        if (object) cached = await object.json();
      } catch (error) {}
      const fresh = cached && Date.now() - (cached.updatedAt || 0) < 1800 * 1000;
      if (!fresh) {
        try {
          const api = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
            '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m' +
            '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1';
          const data = await (await fetch(api)).json();
          if (data && data.current) {
            cached = {
              city,
              region: cf.region || '',
              temp: data.current.temperature_2m,
              humidity: data.current.relative_humidity_2m,
              code: data.current.weather_code,
              wind: data.current.wind_speed_10m,
              max: data.daily && data.daily.temperature_2m_max[0],
              min: data.daily && data.daily.temperature_2m_min[0],
              updatedAt: Date.now(),
            };
            await env.IMAGES.put(cacheKey, JSON.stringify(cached), {
              httpMetadata: { contentType: 'application/json' },
            });
          }
        } catch (error) {}
      }
      return jsonResponse(cached || { city, weather: null });
    }

    // 内容 JSON：GET 公开（主页读取），POST 需登录（后台保存到 R2）
    
    /* ---------- Bangumi 在看/在玩 (/api/bangumi-now) ---------- */
    if (path === '/api/bangumi-now' && request.method === 'GET') {
      const cacheKey = 'bangumi-now-cache.json';
      let cached = null;
      try {
        const object = await env.IMAGES.get(cacheKey);
        if (object) cached = await object.json();
      } catch (e) {}
      const fresh = cached && Date.now() - (cached.updatedAt || 0) < 6 * 3600 * 1000;
      if (!fresh) {
        try {
          const fetchList = async (subjectType, kind) => {
            const r = await fetch(
              'https://api.bgm.tv/v0/users/1145443/collections?subject_type=' +
                subjectType + '&type=3&limit=50',
              { headers: { 'User-Agent': 'yangnai.ccwu.cc/1.0' } },
            );
            if (!r.ok) throw new Error('bgm ' + r.status);
            const d = await r.json();
            return (d.data || []).map((it) => {
              const s = it.subject || {};
              const img = (s.images && (s.images.common || s.images.medium)) || '';
              return {
                kind,
                title: s.name_cn || s.name || '',
                cover: img
                  ? 'https://proxy.yangnaijp.dpdns.org/p/' + img.replace(/^https?:\/\//, '')
                  : '',
                coverFallback: img,
                url: 'https://bgm.tv/subject/' + s.id,
                score: (s.score) || null,
                date: s.date || '',
                updatedAt: it.updated_at || '',
              };
            });
          };
          const [watching, playing] = await Promise.all([
            fetchList(2, '在看'),
            fetchList(4, '在玩'),
          ]);
          const items = [...watching, ...playing]
            .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
            .slice(0, 12);
          cached = { items, updatedAt: Date.now() };
          await env.IMAGES.put(cacheKey, JSON.stringify(cached), {
            httpMetadata: { contentType: 'application/json' },
          });
        } catch (e) { /* 失败回退旧缓存 */ }
      }
      return jsonResponse(cached || { items: [], updatedAt: 0 });
    }

    /* ---------- 全站一键点赞 API (/api/like) ---------- */
    if (path === '/api/like') {
      const LIKES_KEY = 'likes.json';
      const clientIp = request.headers.get('cf-connecting-ip') || 'anon';
      const ipHash = clientIp.slice(0, 64);

      let data = { count: 0, ips: [] };
      try {
        const obj = await env.IMAGES.get(LIKES_KEY);
        if (obj) data = await obj.json();
      } catch (_) {}
      if (!Array.isArray(data.ips)) data.ips = [];

      if (request.method === 'GET') {
        return new Response(JSON.stringify({
          count: data.count || 0,
          liked: data.ips.includes(ipHash)
        }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
      }

      if (request.method === 'POST') {
        if (!data.ips.includes(ipHash)) {
          data.count = (data.count || 0) + 1;
          data.ips.push(ipHash);
          if (data.ips.length > 5000) data.ips = data.ips.slice(-5000);
          await env.IMAGES.put(LIKES_KEY, JSON.stringify(data), {
            httpMetadata: { contentType: 'application/json; charset=utf-8' }
          });
        }
        return new Response(JSON.stringify({
          count: data.count || 0,
          liked: true
        }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
      }
    }

    if (path === '/api/content') {
      if (request.method === 'GET') {
        return jsonResponse(await getContent(env));
      }
      if (request.method === 'POST') {
        if (!(await isAuthed(request, env))) {
          return jsonResponse({ error: 'unauthorized' }, 401);
        }
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== 'object' || !Array.isArray(body.socials)) {
          return jsonResponse({ error: 'bad content' }, 400);
        }
        await env.IMAGES.put('content.json', JSON.stringify(body), {
          httpMetadata: { contentType: 'application/json' },
        });
        return jsonResponse({ ok: true });
      }
    }

    // 图片管理 API（全部需登录）
    if (path === '/api/images') {
      if (!(await isAuthed(request, env))) {
        return jsonResponse({ error: 'unauthorized' }, 401);
      }

      // 列表：静态图片 + R2 里已取代/新增的图片
      if (request.method === 'GET') {
        const list = await env.IMAGES.list();
        const managed = new Set(
          list.objects.map((o) => o.key).filter((key) => key !== 'content.json' && key !== 'visits.json' && key !== 'bilibili-cache.json' && !key.startsWith('history-') && !key.startsWith('weather-') && key !== 'guestbook.json' && key !== 'ncm-cookie.txt' && !key.startsWith('music/') && !key.startsWith('douyin-cache-')),
        );
        const keys = [...new Set([...STATIC_IMAGES, ...managed])];
        return jsonResponse({
          items: keys.map((key) => ({ key, managed: managed.has(key) })),
        });
      }

      // 上传 / 取代（限 5MB）
      if (request.method === 'POST') {
        const formData = await request.formData();
        const key = cleanImageKey(formData.get('key'));
        const file = formData.get('file');
        if (!key || !file || typeof file === 'string') {
          return jsonResponse({ error: 'bad key/file' }, 400);
        }
        if (file.size > 5 * 1024 * 1024) {
          return jsonResponse({ error: 'file too large (max 5MB)' }, 413);
        }
        const extension = key.split('.').pop().toLowerCase();
        await env.IMAGES.put(key, file.stream(), {
          httpMetadata: { contentType: IMAGE_TYPES[extension] },
        });
        return jsonResponse({ ok: true, key });
      }

      // 删除 R2 版本（主页恢复静态原图）
      if (request.method === 'DELETE') {
        const key = cleanImageKey(url.searchParams.get('key'));
        if (!key) return jsonResponse({ error: 'bad key' }, 400);
        await env.IMAGES.delete(key);
        return jsonResponse({ ok: true, key });
      }
    }

    if (path === '/api/music' && request.method === 'POST') { if (!(await isAuthed(request, env))) return jsonResponse({ error: 'unauthorized' }, 401); const fd = await request.formData(); const key = String(fd.get('key') || ''); const file = fd.get('file'); if (!/^[A-Za-z0-9._-]+\.mp3$/i.test(key) || !file || typeof file === 'string') return jsonResponse({ error: 'bad key/file' }, 400); if (file.size > 30 * 1024 * 1024) return jsonResponse({ error: 'file too large (max 30MB)' }, 413); await env.IMAGES.put('music/' + key, file.stream(), { httpMetadata: { contentType: 'audio/mpeg' } }); return jsonResponse({ ok: true, key }); } if (path.startsWith('/music/')) { const key = decodeURIComponent(path.slice('/music/'.length)); if (!/^[A-Za-z0-9._-]+\.mp3$/i.test(key)) return new Response('Not found', { status: 404 }); const rangeHeader = request.headers.get('range'); let range; if (rangeHeader) { const m = rangeHeader.match(/bytes=(\d+)-(\d*)/); if (m) range = { offset: +m[1], length: m[2] ? +m[2] - +m[1] + 1 : undefined }; } const object = await env.IMAGES.get('music/' + key, range ? { range } : {}); if (!object) return new Response('Not found', { status: 404 }); const headers = { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=86400' }; if (range && object.range) { headers['content-range'] = 'bytes ' + object.range.offset + '-' + (object.range.offset + object.range.length - 1) + '/' + object.size; headers['content-length'] = String(object.range.length); return new Response(object.body, { status: 206, headers }); } headers['content-length'] = String(object.size); return new Response(object.body, { headers }); } // 图片服务：优先 R2，没有则 fallback 到静态 /assets/*
    if (path.startsWith('/images/')) {
      const key = cleanImageKey(path.slice('/images/'.length));
      if (!key) return new Response('Not found', { status: 404 });
      const object = await env.IMAGES.get(key);
      if (object) {
        return new Response(object.body, {
          headers: {
            'content-type':
              object.httpMetadata?.contentType ||
              IMAGE_TYPES[key.split('.').pop().toLowerCase()] ||
              'application/octet-stream',
            'cache-control': 'public, max-age=2592000',
            'x-content-type-options': 'nosniff',
          },
        });
      }
      return env.ASSETS.fetch(new Request(new URL('/assets/' + key, url.origin), request));
    }

    // 访问记录 API（需登录）
    if (path === '/api/visits') {
      if (!(await isAuthed(request, env))) return jsonResponse({ error: 'unauthorized' }, 401);
      if (request.method === 'DELETE') {
        await env.IMAGES.delete('visits.json');
        return jsonResponse({ ok: true });
      }
      const object = await env.IMAGES.get('visits.json');
      const visits = object ? JSON.parse(await object.text()) : [];
      return jsonResponse({ visits });
    }

    // 记录主页访问（异步，不阻塞页面）
    if (request.method === 'GET' && (path === '/' || path === '/index.html')) {
      ctx.waitUntil(recordVisit(request, env));
    }

    // 其他路径：静态资产（主页、content.js、sitemap、404 等）
    return env.ASSETS.fetch(request);
  },
};
