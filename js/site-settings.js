/* ============================================================
   织雾满穗 · 前台网站设置
   从 /api/settings 读出后台「⚙️ 网站设置」保存的内容，填进页面。
   属性约定：
     data-site-setting="key"        → textContent
     data-site-setting-html="key"   → innerHTML（首页简介 / 关于我，允许简单标签）
     data-site-setting-lines="key"  → 纯文本按换行转 <br>
     data-site-href="key"           → href
   接口失败时静默跳过，页面保留 HTML 里写死的兜底值。
   ============================================================ */
(function () {
  'use strict';

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function apply(data) {
    if (!data) return;

    document.querySelectorAll('[data-site-setting]').forEach(function (el) {
      var v = data[el.getAttribute('data-site-setting')];
      if (v !== undefined && v !== null) el.textContent = v;
    });

    document.querySelectorAll('[data-site-setting-html]').forEach(function (el) {
      var v = data[el.getAttribute('data-site-setting-html')];
      if (v !== undefined && v !== null) el.innerHTML = v;
    });

    document.querySelectorAll('[data-site-setting-lines]').forEach(function (el) {
      var v = data[el.getAttribute('data-site-setting-lines')];
      if (v !== undefined && v !== null) el.innerHTML = escapeHtml(v).replace(/\n/g, '<br>');
    });

    document.querySelectorAll('[data-site-href]').forEach(function (el) {
      var v = data[el.getAttribute('data-site-href')];
      if (v) el.setAttribute('href', v);
    });

    document.querySelectorAll('[data-site-mailto]').forEach(function (el) {
      var v = data[el.getAttribute('data-site-mailto')];
      if (v) el.setAttribute('href', 'mailto:' + v);
    });

    var cost = data['site.costAmount'];
    if (cost) {
      document.querySelectorAll('[data-site-cost]').forEach(function (el) { el.textContent = cost; });
    }
    var costDate = data['site.costDate'];
    if (costDate) {
      document.querySelectorAll('[data-site-cost-date]').forEach(function (el) { el.textContent = costDate; });
    }
  }

  function load() {
    fetch('/api/settings', { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok && j.data) apply(j.data); })
      .catch(function () { /* 接口不可用时保留 HTML 兜底 */ });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();
