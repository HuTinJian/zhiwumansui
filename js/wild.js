/* ============================================================
   织雾满穗 · 站点外壳（wild.js）
   ------------------------------------------------------------
   做什么：注入统一导航、手机抽屉和设置面板；保存明暗、动效、雾纹、字号偏好。
   为什么这样：公共外壳只在这里维护，页面里不再出现章节、目录、阅读进度。
   流畅原则：动效只交给 CSS 的 transform / opacity；用户没手动选动效时，
   让 common.js 按设备自动进入精简模式；设置只写入本机 localStorage。
   回退：移除页面里的 wild.js 引用，恢复旧的 book.js 引用即可退回书卷外壳。
   ============================================================ */
(function () {
  'use strict';

  var D = document;
  var root = D.documentElement;

  function $(sel, ctx) { return (ctx || D).querySelector(sel); }
  function $$(sel, ctx) { return (ctx || D).querySelectorAll(sel); }
  function el(tag, cls, html) {
    var node = D.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }
  function store(key, val) {
    try {
      if (arguments.length === 1) return localStorage.getItem(key);
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, val);
    } catch (e) {}
    return null;
  }
  function openLayer(node) {
    if (!node) return;
    node.hidden = false;
    requestAnimationFrame(function () { node.classList.add('open'); });
  }
  function closeLayer(node, ms) {
    if (!node || node.hidden) return;
    node.classList.remove('open');
    setTimeout(function () {
      if (!node.classList.contains('open')) node.hidden = true;
    }, ms);
  }

  /* ---------- 偏好：沿用旧键，老访客的主题选择不丢 ---------- */
  var PREF_KEY = 'zm_prefs';
  var THEME_KEY = 'zm_theme';
  var FX_CHOICE_KEY = 'zm_fx_choice';
  var PREFS = { theme: 'auto', fx: 'full', texture: 'on', font: 'std' };
  var PREFS_VALID = {
    theme: ['light', 'dark', 'auto'],
    fx: ['full', 'lite', 'off'],
    texture: ['on', 'off'],
    font: ['std', 'lg']
  };
  function readPrefs() {
    var raw = store(PREF_KEY);
    if (!raw) return;
    var p; try { p = JSON.parse(raw); } catch (e) { return; }
    if (!p || typeof p !== 'object') return;
    Object.keys(PREFS_VALID).forEach(function (k) {
      if (PREFS_VALID[k].indexOf(p[k]) >= 0) PREFS[k] = p[k];
    });
  }
  function savePrefs() { store(PREF_KEY, JSON.stringify(PREFS)); }
  function resetPrefs() {
    PREFS.theme = 'auto'; PREFS.fx = 'full'; PREFS.texture = 'on'; PREFS.font = 'std';
    store(PREF_KEY, null); store(THEME_KEY, null); store(FX_CHOICE_KEY, null);
    try { D.cookie = THEME_KEY + '=; path=/; max-age=0; SameSite=Lax'; } catch (e) {}
    applyPrefs(); syncSettings();
  }
  function migrateLegacyTheme() {
    if (store(PREF_KEY)) return;
    var old = store(THEME_KEY);
    if (old === 'light' || old === 'dark') PREFS.theme = old;
  }
  function systemDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme() {
    var t = PREFS.theme;
    if (t === 'auto') {
      store(THEME_KEY, null);
      try { D.cookie = THEME_KEY + '=; path=/; max-age=0; SameSite=Lax'; } catch (e) {}
      t = systemDark() ? 'dark' : 'light';
    } else {
      store(THEME_KEY, t);
      try { D.cookie = THEME_KEY + '=' + t + '; path=/; max-age=31536000; SameSite=Lax'; } catch (e) {}
    }
    root.setAttribute('data-theme', t);
    root.style.colorScheme = t;
    var meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#14110E' : '#F5F0E6');
  }
  function applyFx() {
    root.setAttribute('data-fx', PREFS.fx);
    var choice = store(FX_CHOICE_KEY);
    /* 旧版存过 lite/off 的，继续尊重旧选择；只有 theme 等其它偏好时不锁动效，交给设备自动降级 */
    if (!choice) {
      var raw = store(PREF_KEY);
      if (raw) {
        try {
          var old = JSON.parse(raw);
          if (old && (old.fx === 'lite' || old.fx === 'off' || old.fx === 'full')) choice = old.fx;
        } catch (e) {}
      }
    }
    if (choice) {
      window.__ZM_FX_LOCK = PREFS.fx;
      root.classList.toggle('lite', PREFS.fx !== 'full');
    } else {
      window.__ZM_FX_LOCK = null;
      root.classList.remove('lite');
    }
  }
  function applyLook() {
    root.setAttribute('data-texture', PREFS.texture);
    root.setAttribute('data-font', PREFS.font);
  }
  function applyPrefs() { applyTheme(); applyFx(); applyLook(); }

  /* ---------- 页面表：普通导航，不再用章节名 ---------- */
  var IS_FILE = /\.html?$/i.test(location.pathname);
  var PAGES = [
    { key: 'index', label: '首页', href: './', sub: '回到首页' },
    { key: 'roblox_music', label: '宝库', href: 'roblox_music', sub: 'Roblox ID 宝库' },
    { key: 'law', label: '规则', href: 'law', sub: '法律与风险提示' },
    { key: 'thanks', label: '鸣谢', href: 'thanks', sub: '鸣谢名单' }
  ];
  function currentKey() {
    var seg = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    seg = seg.replace(/\.html?$/i, '');
    return seg || 'index';
  }
  function hrefFor(href) {
    if (href === './') return IS_FILE ? 'index.html' : './';
    return IS_FILE ? href + '.html' : href;
  }
  var CURRENT = currentKey();

  function brandHtml() {
    return '<a class="nav-brand" href="' + hrefFor('./') + '">' +
      '<img class="brand-mark" src="images/favicon.svg" alt="" width="26" height="26">' +
      '<span class="brand-text">织雾满穗</span>' +
    '</a>';
  }
  function linksHtml() {
    return PAGES.map(function (p) {
      var active = p.key === CURRENT;
      return '<li><a href="' + hrefFor(p.href) + '"' +
        (active ? ' class="active" aria-current="page"' : '') + '>' + p.label + '</a></li>';
    }).join('');
  }
  function settingsIcon() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M4 7h9M18 7h2M4 17h2M10 17h10"></path>' +
      '<circle cx="15.5" cy="7" r="2.2"></circle><circle cx="8" cy="17" r="2.2"></circle></svg>';
  }

  var drawerEl = null;
  var menuBtn = null;
  function buildDrawer() {
    if (drawerEl) return drawerEl;
    drawerEl = el('div', 'wild-drawer',
      '<div class="wild-drawer-scrim" data-drawer-close></div>' +
      '<aside class="wild-drawer-panel" role="dialog" aria-modal="true" aria-label="站点导航">' +
        '<div class="wild-drawer-head">' +
          '<div><p class="wild-drawer-kicker">织雾满穗</p><h2>页面导航</h2></div>' +
          '<button type="button" class="wild-drawer-close" data-drawer-close aria-label="关闭导航">×</button>' +
        '</div>' +
        '<ul class="wild-drawer-links">' + PAGES.map(function (p) {
          return '<li><a href="' + hrefFor(p.href) + '"' +
            (p.key === CURRENT ? ' class="active" aria-current="page"' : '') + '>' +
            '<span>' + p.label + '</span><small>' + p.sub + '</small></a></li>';
        }).join('') + '</ul>' +
        '<p class="wild-drawer-foot">选择你想去的地方。</p>' +
      '</aside>');
    drawerEl.hidden = true;
    D.body.appendChild(drawerEl);
    drawerEl.addEventListener('click', function (e) {
      if (e.target.closest('[data-drawer-close]')) closeDrawer();
    });
    return drawerEl;
  }
  function openDrawer() {
    buildDrawer();
    openLayer(drawerEl);
    D.body.style.overflow = 'hidden';
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true');
  }
  function closeDrawer() {
    if (!drawerEl || drawerEl.hidden) return;
    closeLayer(drawerEl, 260);
    D.body.style.overflow = '';
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
  }

  function buildNav() {
    if (CURRENT === 'admin') return null;
    var nav = $('.navbar');
    if (!nav) {
      nav = el('nav', 'navbar has-brand wild-nav');
      nav.setAttribute('aria-label', '站点导航');
      var main = D.getElementById('main') || $('main');
      if (main && main.parentNode) main.parentNode.insertBefore(nav, main);
      else D.body.insertBefore(nav, D.body.firstChild);
    }
    nav.classList.add('has-brand');
    if (!nav.querySelector('.nav-brand')) nav.insertAdjacentHTML('afterbegin', brandHtml());
    var links = nav.querySelector('.nav-links');
    if (!links) { links = el('ul', 'nav-links'); nav.appendChild(links); }
    links.innerHTML = linksHtml();
    if (!nav.querySelector('.wild-nav-tools')) {
      nav.appendChild(el('span', 'wild-nav-tools'));
    }
    if (!nav.querySelector('.wild-menu-btn')) {
      menuBtn = el('button', 'wild-menu-btn', '<span></span><span></span>');
      menuBtn.type = 'button';
      menuBtn.setAttribute('aria-label', '打开导航');
      menuBtn.setAttribute('aria-controls', 'wildMenu');
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.addEventListener('click', openDrawer);
      /* 菜单和设置放在同一组，窄屏时才不会把三个元素拉成三段 */
      var tools = nav.querySelector('.wild-nav-tools');
      if (tools) tools.insertBefore(menuBtn, tools.firstChild);
      else nav.appendChild(menuBtn);
    }
    buildDrawer();
    return nav;
  }

  /* ---------- 设置面板 ---------- */
  var SETTING_ROWS = [
    { key: 'theme', title: '主题',
      hint: '亮 = 宣纸底、墨字；暗 = 墨夜底、宣纸字；跟随 = 系统怎么变它就怎么变。',
      opts: [['light', '亮'], ['dark', '暗'], ['auto', '跟随']] },
    { key: 'fx', title: '动效',
      hint: '完整 = 纸屑微光与极光都在；轻柔 = 去掉一直在跑的动画，只留淡入；关闭 = 全部静止，最省电。',
      opts: [['full', '完整'], ['lite', '轻柔'], ['off', '关闭']] },
    { key: 'texture', title: '宣纸颗粒',
      hint: '开 = 底纹带纸的颗粒与两团极淡的光；关 = 纯色底，滚动最省。',
      opts: [['on', '开'], ['off', '关']] },
    { key: 'font', title: '字号',
      hint: '大一号会把正文和标题一起放大（手机上更好读，一行字会变少）。',
      opts: [['std', '标准'], ['lg', '大一号']] }
  ];
  var setEl = null;
  function settingRow(r) {
    var opts = r.opts.map(function (o) {
      var on = PREFS[r.key] === o[0];
      return '<button type="button" class="wild-set-opt' + (on ? ' is-on' : '') + '"' +
        ' data-set-key="' + r.key + '" data-set-val="' + o[0] + '"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '">' + o[1] + '</button>';
    }).join('');
    return '<div class="wild-set-row">' +
      '<div class="wild-set-info"><h3>' + r.title + '</h3><p>' + r.hint + '</p></div>' +
      '<div class="wild-set-ctl" role="group" aria-label="' + r.title + '">' + opts + '</div>' +
    '</div>';
  }
  function buildSettings() {
    if (setEl) return setEl;
    setEl = el('div', 'wild-set',
      '<div class="wild-set-scrim" data-set-close></div>' +
      '<div class="wild-set-sheet" role="dialog" aria-modal="true" aria-label="站点设置">' +
        '<div class="wild-set-head">' +
          '<div><p class="wild-set-kicker">织雾满穗 · 站点设置</p><h2 class="wild-set-title">把页面调成你喜欢的样子</h2></div>' +
          '<button type="button" class="wild-set-close" data-set-close aria-label="关闭设置">×</button>' +
        '</div>' +
        '<div class="wild-set-body">' + SETTING_ROWS.map(settingRow).join('') + '</div>' +
        '<div class="wild-set-foot">' +
          '<p>设置只存在这台设备的浏览器里；手机和低配设备会自动省电。</p>' +
          '<button type="button" class="wild-set-reset" data-set-reset>恢复默认</button>' +
        '</div>' +
      '</div>');
    setEl.hidden = true;
    D.body.appendChild(setEl);
    setEl.addEventListener('click', function (e) {
      if (e.target.closest('[data-set-reset]')) { resetPrefs(); return; }
      if (e.target.closest('[data-set-close]')) { closeSettings(); return; }
      var opt = e.target.closest('.wild-set-opt');
      if (!opt) return;
      var key = opt.getAttribute('data-set-key');
      var val = opt.getAttribute('data-set-val');
      if (!key || !val) return;
      PREFS[key] = val;
      if (key === 'fx') store(FX_CHOICE_KEY, val);
      savePrefs();
      applyPrefs();
      syncSettings();
      if (key === 'theme') { void D.body.offsetHeight; }
    });
    return setEl;
  }
  function syncSettings() {
    if (!setEl) return;
    SETTING_ROWS.forEach(function (r) {
      var row = $('[data-set-key="' + r.key + '"]', setEl);
      if (!row) return;
      $$('.wild-set-opt', setEl).forEach(function (b) {
        if (b.getAttribute('data-set-key') !== r.key) return;
        var on = b.getAttribute('data-set-val') === PREFS[r.key];
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
  }
  function openSettings() {
    buildSettings();
    syncSettings();
    openLayer(setEl);
    var first = $('.wild-set-opt.is-on', setEl) || $('.wild-set-opt', setEl);
    if (first && first.focus) first.focus({ preventScroll: true });
  }
  function closeSettings() {
    if (!setEl || setEl.hidden) return;
    closeLayer(setEl, 220);
  }

  function injectSettingsButton() {
    var existing = $('.theme-toggle');
    if (existing) {
      existing.setAttribute('data-settings', '1');
      if (!existing._zmSettingsBound) {
        existing._zmSettingsBound = true;
        existing.addEventListener('click', openSettings);
      }
      return existing;
    }
    var slot = null;
    if (CURRENT === 'admin') slot = $('.admin-topbar .actions');
    if (!slot) slot = $('.navbar .wild-nav-tools');
    if (!slot) slot = $('[data-theme-slot]');
    if (!slot) return null;
    var btn = el('button', 'theme-toggle settings-btn', settingsIcon());
    btn.type = 'button';
    btn.setAttribute('data-settings', '1');
    btn.setAttribute('aria-label', '打开设置');
    btn.setAttribute('title', '设置：明暗 / 动效 / 雾纹 / 字号');
    btn._zmSettingsBound = true;
    btn.addEventListener('click', openSettings);
    slot.appendChild(btn);
    return btn;
  }

  function bindKeys() {
    D.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (setEl && !setEl.hidden) { closeSettings(); return; }
      if (drawerEl && !drawerEl.hidden) closeDrawer();
    });
  }

  function boot() {
    readPrefs();
    migrateLegacyTheme();
    applyPrefs();
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onScheme = function () { if (PREFS.theme === 'auto') applyTheme(); };
      if (mq.addEventListener) mq.addEventListener('change', onScheme);
      else if (mq.addListener) mq.addListener(onScheme);
    }
    bindKeys();
    buildNav();
    injectSettingsButton();
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
