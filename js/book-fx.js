/* ============================================================
   织雾满穗 · 书卷背景与趣味动效（book-fx.js）
   ------------------------------------------------------------
   做什么：注入固定背景山水（远山、灯亭、日月、流云、浮字、微光）和点击墨点；
   书卷目录、设置与章节数据一律不碰，全部由 css/book-fx.css 负责样式。
   为什么这样：效果层独立，删掉本文件和对应样式即完全回到原版；
   连续动画与点击特效只在动效=完整且未精简、未开启减少动态效果时运行。
   回退：移除页面里的 book-fx.css / book-fx.js 引用。
   ============================================================ */
(function () {
  'use strict';

  var D = document;
  var root = D.documentElement;

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function fullFx() {
    return root.getAttribute('data-fx') === 'full' && !root.classList.contains('lite') && !reducedMotion();
  }

  /* ---------- 固定背景山水：只用 DOM + CSS，不加载图片 ---------- */
  function buildScene() {
    if (D.querySelector('.bfx-scene')) return;

    var glyphDefs = [
      { ch: '雾', x: '5%', y: '20%', d: '25s', delay: '-3s' },
      { ch: '穗', x: '86%', y: '15%', d: '31s', delay: '-9s' },
      { ch: '墨', x: '84%', y: '58%', d: '27s', delay: '-14s' },
      { ch: '灯', x: '7%', y: '62%', d: '23s', delay: '-6s' }
    ];
    var glyphs = glyphDefs.map(function (g) {
      return '<span style="--gx:' + g.x + ';--gy:' + g.y + ';--gd:' + g.d + ';--gdelay:' + g.delay + '">' + g.ch + '</span>';
    }).join('');

    var moteX = [8, 18, 29, 41, 52, 64, 75, 87, 13, 34, 58, 82];
    var moteY = [30, 49, 20, 62, 35, 54, 25, 59, 72, 14, 44, 70];
    var motes = moteX.map(function (x, i) {
      var size = 2 + (i % 4);
      var dur = 15 + (i % 5) * 4;
      var dx = (i % 2 ? 1 : -1) * (8 + (i % 7) * 2);
      var dy = -(18 + (i % 5) * 6);
      return '<i style="--mx:' + x + '%;--my:' + moteY[i] + '%;--ms:' + size + 'px;--md:' + dur + 's;--mdelay:-' + (i * 1.7).toFixed(1) + 's;--mdx:' + dx + 'px;--mdy:' + dy + 'px"></i>';
    }).join('');

    var wrap = D.createElement('div');
    wrap.className = 'bfx-scene';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<div class="bfx-sun"></div>' +
      '<div class="bfx-mist bfx-mist-1"></div>' +
      '<div class="bfx-mist bfx-mist-2"></div>' +
      '<svg class="bfx-ridges" viewBox="0 0 1440 520" preserveAspectRatio="none" aria-hidden="true">' +
        '<path class="bfx-hill-far" d="M0 330 C170 270 300 365 470 320 C640 274 760 360 930 318 C1110 274 1250 346 1440 300 L1440 520 L0 520 Z"></path>' +
        '<path class="bfx-hill-mid" d="M0 400 C200 330 380 430 580 388 C760 350 930 440 1120 396 C1260 364 1360 400 1440 380 L1440 520 L0 520 Z"></path>' +
        '<path class="bfx-hill-near" d="M0 470 C220 420 430 500 680 462 C920 426 1130 498 1440 448 L1440 520 L0 520 Z"></path>' +
        '<g class="bfx-pavilion">' +
          '<path class="bfx-pavilion-roof" d="M1044 356 L1120 356 L1098 334 L1066 334 Z"></path>' +
          '<rect class="bfx-pavilion-post" x="1068" y="356" width="4" height="32"></rect>' +
          '<rect class="bfx-pavilion-post" x="1092" y="356" width="4" height="32"></rect>' +
          '<circle class="bfx-lantern-glow" cx="1082" cy="374" r="20"></circle>' +
          '<circle class="bfx-lantern" cx="1082" cy="374" r="4.5"></circle>' +
        '</g>' +
      '</svg>' +
      '<div class="bfx-glyphs">' + glyphs + '</div>' +
      '<div class="bfx-motes">' + motes + '</div>';
    D.body.appendChild(wrap);
  }

  /* ---------- 点击墨点：桌面与触屏都可用，元素自动清理 ---------- */
  var CLICK_TARGETS = '.card, .feature, .book-toc-open, .book-pager a, .book-pager button, .bt-row, .hero h1, .bc-seal, .qq-side-btn, .hero-sponsor, .seg-tab, .set-opt';
  var DOT_CLASSES = ['bfx-ink-gold', 'bfx-ink-red', 'bfx-ink-ink'];

  function addDot(x, y, i) {
    var dot = D.createElement('span');
    var size = 4 + Math.random() * 4;
    var angle = (Math.PI * 2 * i) / 7 + (Math.random() - 0.5) * 0.5;
    var dist = 18 + Math.random() * 26;
    dot.className = 'bfx-ink bfx-ink-dot ' + DOT_CLASSES[i % DOT_CLASSES.length];
    dot.style.left = x + 'px';
    dot.style.top = y + 'px';
    dot.style.width = size + 'px';
    dot.style.height = size + 'px';
    dot.style.setProperty('--bx', (Math.cos(angle) * dist).toFixed(1) + 'px');
    dot.style.setProperty('--by', (Math.sin(angle) * dist - 6).toFixed(1) + 'px');
    D.body.appendChild(dot);
    setTimeout(function () { if (dot.parentNode) dot.parentNode.removeChild(dot); }, 900);
  }

  function spawnInk(x, y) {
    if (!isFinite(x) || !isFinite(y) || (x === 0 && y === 0)) return;
    var ring = D.createElement('span');
    ring.className = 'bfx-ink bfx-ink-ring';
    ring.style.left = x + 'px';
    ring.style.top = y + 'px';
    D.body.appendChild(ring);
    setTimeout(function () { if (ring.parentNode) ring.parentNode.removeChild(ring); }, 700);
    for (var i = 0; i < 7; i++) addDot(x, y, i);
  }

  function bindInk() {
    D.addEventListener('pointerdown', function (e) {
      if (e.button && e.button !== 0) return;
      if (!fullFx()) return;
      var t = e.target && e.target.closest ? e.target.closest(CLICK_TARGETS) : null;
      if (!t || t.disabled || t.getAttribute('aria-disabled') === 'true') return;
      spawnInk(e.clientX, e.clientY);
    }, true);
  }

  function boot() {
    buildScene();
    bindInk();
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
