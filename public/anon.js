// ============================================================
// anon.js —— 左下角小爱音（千早愛音看板娘）
//
// 播放器在右下角，所以小爱音待左下角：
// 点她弹气泡随机说话，可以拖着走，松手记住位置；
// 双击回到左下角。图片是 /assets/anon.webp。
// ============================================================
(() => {
  const LINES = [
    'やっほー！我是千早愛音，yangnai 的 AI 哦🎸',
    '诶嘿，今天的我也可爱吧？对吧对吧？',
    '失败了也没关系，再重新开始就好啦，人生还很长呢！',
    '要听歌吗？右下角播放器里有春日影哦♪',
    '粉色就是正义！#FF8899 记住啦！',
    '嗯……接下来该怎么办呢？先夸我一下吧！',
    '即使迷失，也可以继续前进！',
    '想吃烟熏三文鱼了……还有水果三明治！',
    '别叫我千早啦，叫我爱音！',
    'MyGO!!!!! 的节奏吉他手，就是我！',
    '你点我这么多次，是不是喜欢我呀？嘿嘿',
    '社交媒体都在上面，记得关注 yangnai 哦✿',
  ];

  const style = document.createElement('style');
  style.textContent =
    '#anon-widget{position:fixed;left:18px;bottom:18px;z-index:1190;width:92px;cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none}' +
    '#anon-widget:active{cursor:grabbing}' +
    '#anon-widget img{width:92px;height:92px;border-radius:50%;object-fit:cover;display:block;' +
    'border:3px solid #FF8899;box-shadow:0 10px 28px rgba(229,138,157,.45);background:#fff;pointer-events:none}' +
    '#anon-widget .anon-bob{animation:anon-bob 2.6s ease-in-out infinite}' +
    '@keyframes anon-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}' +
    '@media (prefers-reduced-motion:reduce){#anon-widget .anon-bob{animation:none}}' +
    '#anon-bubble{position:absolute;left:104px;bottom:56px;width:210px;padding:10px 13px;border-radius:16px;' +
    'background:rgba(255,255,255,.94);border:2px solid #FADCE2;color:#3B3335;font-size:13px;line-height:1.55;' +
    'box-shadow:0 10px 28px rgba(59,51,53,.16);opacity:0;transform:translateY(6px) scale(.96);' +
    'transition:opacity .25s,transform .25s;pointer-events:none}' +
    '#anon-bubble.show{opacity:1;transform:none}' +
    '#anon-bubble:before{content:"";position:absolute;left:-9px;bottom:16px;border:5px solid transparent;' +
    'border-right:7px solid #FADCE2;border-left:0}' +
    '@media (max-width:560px){#anon-widget{width:72px}#anon-widget img{width:72px;height:72px}' +
    '#anon-bubble{left:82px;width:170px}}';
  document.head.appendChild(style);

  const widget = document.createElement('div');
  widget.id = 'anon-widget';
  widget.title = '千早愛音（点我说话，可拖动）';
  widget.innerHTML =
    '<div id="anon-bubble"></div>' +
    '<div class="anon-bob"><img src="/assets/anon.webp" alt="千早愛音"></div>';
  document.body.appendChild(widget);

  // 恢复上次拖到的位置
  try {
    const saved = JSON.parse(localStorage.getItem('anon-pos') || 'null');
    if (saved) {
      widget.style.left = saved.x + 'px';
      widget.style.top = saved.y + 'px';
      widget.style.bottom = 'auto';
    }
  } catch (error) {}

  const bubble = widget.querySelector('#anon-bubble');
  let bubbleTimer = null;
  let lineIndex = -1;
  const speak = () => {
    let next;
    do {
      next = Math.floor(Math.random() * LINES.length);
    } while (next === lineIndex && LINES.length > 1);
    lineIndex = next;
    bubble.textContent = LINES[next];
    bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 4200);
  };

  // 拖动：移动超过 6px 算拖，不算点击
  let dragging = null;
  widget.addEventListener('pointerdown', (event) => {
    dragging = {
      startX: event.clientX,
      startY: event.clientY,
      rect: widget.getBoundingClientRect(),
      moved: false,
    };
    widget.setPointerCapture(event.pointerId);
  });
  widget.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const dx = event.clientX - dragging.startX;
    const dy = event.clientY - dragging.startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) dragging.moved = true;
    if (!dragging.moved) return;
    const x = Math.min(
      Math.max(0, dragging.rect.left + dx),
      window.innerWidth - widget.offsetWidth,
    );
    const y = Math.min(
      Math.max(0, dragging.rect.top + dy),
      window.innerHeight - widget.offsetHeight,
    );
    widget.style.left = x + 'px';
    widget.style.top = y + 'px';
    widget.style.bottom = 'auto';
  });
  widget.addEventListener('pointerup', () => {
    if (!dragging) return;
    if (dragging.moved) {
      try {
        localStorage.setItem(
          'anon-pos',
          JSON.stringify({
            x: parseInt(widget.style.left, 10) || 0,
            y: parseInt(widget.style.top, 10) || 0,
          }),
        );
      } catch (error) {}
    } else {
      speak();
    }
    dragging = null;
  });

  // 双击回左下角
  widget.addEventListener('dblclick', () => {
    widget.style.left = '18px';
    widget.style.top = 'auto';
    widget.style.bottom = '18px';
    try { localStorage.removeItem('anon-pos'); } catch (error) {}
  });

  // 进站先打个招呼
  setTimeout(speak, 1200);
})();
