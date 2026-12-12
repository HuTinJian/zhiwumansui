/* 织雾满穗 · 后台管理：卡片管理（歌曲 / 无效音乐ID管理）、鸣谢名单（👑 赞助者 + 🎮 Roblox ID 宝库）、数据统计。 */

/* 「💡 网站创新家」这个类别名跟数据口径绑着（D1 里存的就是带图标的这七个字符），别改。
   图标属于名字的一部分（跟其他类别 `🎬 ID公益UP主/作者` / `💬 反馈贡献者` 一样），
   后台下拉、D1、鸣谢页显示的是同一个字符串。
   这一类的描述一律手写，代码里写死「绝不自动代写」。
   判断用 indexOf 宽松匹配，不带图标的老数据也照样算数。 */
const MANUAL_NOTE_CATEGORY = '💡 网站创新家';
const MANUAL_NOTE_KEYWORD = '网站创新家';

/* 弹窗里那个「✍️ 描述由我手写」勾选框是不是「系统替站主勾的」
   （类别选到网站创新家时自动勾上；切走类别要把这一下撤掉，站主自己点的勾永远不动） */
let manualNoteAuto = false;

/* 这个类别是不是「网站创新家」（带不带 💡 都算）。
   三个地方要判它：勾选框自动勾上、自动代写拦一道、编辑时回填 —— 判断只留这一份。 */
function isInnovatorCategory(cat) {
  return String(cat === undefined || cat === null ? '' : cat).indexOf(MANUAL_NOTE_KEYWORD) !== -1;
}

/* 🙏 玩家感谢 分区：类别归属规则
   （**必须跟 thanks.html 里的 isPlayerThanks 一模一样，改一处要改两处**）：
     一个类别属于「玩家感谢」当且仅当 ——
       ① 名字里带 🙏
       ② 名字里含「玩家感谢」
       ③ 名字里含「网站创新家」（搬过来的那一类，D1 里的名字没变，不用改库）
     其余类别（除 👑 赞助者 / 🚫 已删除赞助者）都归「🎮 Roblox ID 宝库」。
   后台没有自由起名的入口：类别只能从下拉里现有的项里选
   （固定几项 + D1 里出现过的类别，后者由 syncThanksCategoryOptions 自动补进列表）。 */
const PLAYER_THANKS_MARK = '🙏';
const PLAYER_THANKS_KEYWORD = '玩家感谢';

function isPlayerThanksCategory(cat) {
  const name = String(cat === undefined || cat === null ? '' : cat);
  if (!name) return false;
  if (name.indexOf(PLAYER_THANKS_MARK) !== -1) return true;
  if (name.indexOf(PLAYER_THANKS_KEYWORD) !== -1) return true;
  return isInnovatorCategory(name);
}

/* 当前「添加 / 编辑鸣谢」弹窗是从哪一栏打开的：roblox / players。
   只决定一件事：下拉里只列出归属这一栏的类别（applyThanksDropdownForPanel 用）。 */
let addThanksScope = 'roblox';

/* 现在到底要不要「不自动代写」：勾选框勾着，或者类别就是网站创新家。
   两个地方（自动代写、提交保存）都走这一个判断，口径只有一处。 */
function isManualThanksNote() {
  const el = document.getElementById('addThanksManualNote');
  if (el && el.checked) return true;
  return String(currentThanksCategory() || '').indexOf(MANUAL_NOTE_KEYWORD) !== -1;
}

/* 给统计卡安全赋值：元素不在页面上（比如以后又删了某张卡）就安静跳过，
   不会像 countEl.textContent 那样直接把整个函数崩掉 */
function setStatText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

/* 分页：歌曲管理 / 鸣谢名单那两栏按「100 组/页」分页，
   样式跟宝库页（roblox_music.html）那套一模一样（.pager + pagerNumbers()），这里照搬过来给后台这几个列表用。 */
const ADMIN_PAGE_SIZE = 100;

function clampPage(page, total) {
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  return Math.min(Math.max(1, page), pages);
}

/* 页码按钮：页数少就全列，页数多只列当前页附近；窄屏只留首/当前/末 */
function adminPagerNumbers(page, pages) {
  const span = window.innerWidth < 520 ? 0 : 1;

  if (pages <= span * 2 + 5) {
    const all = [];
    for (let i = 1; i <= pages; i++) all.push(i);
    return all;
  }

  const list = [1];
  const from = Math.max(2, page - span);
  const to = Math.min(pages - 1, page + span);
  if (from > 2) list.push('…');
  for (let p = from; p <= to; p++) list.push(p);
  if (to < pages - 1) list.push('…');
  list.push(pages);

  return list.filter((n, i, arr) => {
    if (n !== '…') return true;
    const prev = arr[i - 1];
    const next = arr[i + 1];
    return typeof prev === 'number' && typeof next === 'number' && next - prev > 1;
  });
}

/* 画分页器。box：容器；total：总条数；page：当前页；unit：单位（条 / 人）；
   onGo：点了某页要干什么。总条数不到一页就整个藏起来（跟宝库页一致）。 */
function renderAdminPager(box, total, page, unit, onGo) {
  if (!box) return;
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const show = total > ADMIN_PAGE_SIZE;

  box.hidden = !show;
  box.innerHTML = '';
  if (!show) return;

  const mk = (label, target, opts) => {
    const o = opts || {};
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    if (o.disabled) btn.disabled = true;
    if (o.current) { btn.classList.add('current'); btn.setAttribute('aria-current', 'page'); }
    if (o.edge) btn.classList.add('pager-edge');
    if (o.aria) btn.setAttribute('aria-label', o.aria);
    btn.addEventListener('click', () => { if (!btn.disabled) onGo(target); });
    return btn;
  };

  box.appendChild(mk('«', 1, { disabled: page === 1, aria: '第一页', edge: true }));
  box.appendChild(mk('‹', page - 1, { disabled: page === 1, aria: '上一页' }));

  adminPagerNumbers(page, pages).forEach(n => {
    if (n === '…') {
      const gap = document.createElement('span');
      gap.className = 'pager-gap';
      gap.textContent = '…';
      box.appendChild(gap);
    } else {
      box.appendChild(mk(String(n), n, { current: n === page, disabled: n === page }));
    }
  });

  box.appendChild(mk('›', page + 1, { disabled: page === pages, aria: '下一页' }));
  box.appendChild(mk('»', pages, { disabled: page === pages, aria: '最后一页', edge: true }));

  const info = document.createElement('span');
  info.className = 'pager-info';
  info.textContent = '第 ' + page + ' / ' + pages + ' 页 · 每页 ' + ADMIN_PAGE_SIZE + ' ' + unit +
    ' · 共 ' + total.toLocaleString('en-US') + ' ' + unit;
  box.appendChild(info);
}

/* 翻页后把列表滚回可视区顶部，不用自己找 */
function scrollListIntoView(el) {
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/* ========== 初始化 ========== */
(async function init() {
  const ok = await requireAuth();
  if (!ok) return;

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await logout();
    window.location.href = 'index.html';
  });

  /* 一级标签切换 */
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      const panel = document.getElementById(tab.dataset.panel);
      if (!panel) return;
      panel.classList.add('active');

      /* 面板里如果嵌了工具页面，这时候才真正去加载它
         （打开后台时不加载，省掉几万字符的解析和一次网络请求）。
         这个函数是通用的，没有面板名单，也不写死任何 id：
         它只唤醒「当前可见的那条链」上的 iframe。
         现在后台没有 iframe，这句留着没坏处 —— 以后要嵌工具页，它照样按「用到才加载」的规矩工作。 */
      if (typeof window.__zmLoadPanelIframes === 'function') {
        window.__zmLoadPanelIframes(panel);
      }

      /* 数据统计面板：切过去时才去拉数据 */
      if (tab.dataset.panel === 'panel-stats' && typeof window.loadStatsPanel === 'function') {
        window.loadStatsPanel();
      }

      /* ⚙️ 网站设置：切过去时才读取 */
      if (tab.dataset.panel === 'panel-settings' && typeof window.loadSiteSettings === 'function') {
        window.loadSiteSettings();
      }

      /* ❤️ 鸣谢名单面板：切过去时才去拉赞助者
         （ensureSponsors 只在第一次真正拉一次，之后靠「🔄 刷新」或增删后自动刷新） */
      if (tab.dataset.panel === 'panel-thanks' && typeof window.ensureSponsors === 'function') {
        window.ensureSponsors();
      }

      /* 💡 功能建议面板：切过去时才去拉（不在打开后台时就发请求） */
      if (tab.dataset.panel === 'panel-suggestions' && typeof window.loadSuggestions === 'function') {
        window.loadSuggestions();
      }

    });
  });

  loadRobloxStats();
  loadSongs();
  loadSubmissions();   /* 📥 玩家投稿：D1 歌曲管理下面那一块 */
  loadThanks();
  /* 卡片管理是默认打开的面板，所以无效音乐ID管理一进来就拉一次。 */
  loadInvalid();
  // 所以这里也不需要为任何更新面板做初始化。

  /* 🚫 无效音乐ID管理：工具条 / 分段切换 / 批量操作 */
  bindInvalidPanel();

  /* 🎶 歌曲管理的搜索框：输入停 150ms 再重画，页码回到第 1 页；
       ESC 一键清空（跟宝库页搜索框一个手感）。 */
  const songSearchEl = document.getElementById('songSearch');
  if (songSearchEl) {
    const applySongSearch = debounce(() => {
      songSearch = songSearchEl.value || '';
      songPage = 1;
      renderSongPage();
    }, 150);
    songSearchEl.addEventListener('input', applySongSearch);
    songSearchEl.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      songSearchEl.value = '';
      songSearch = '';
      songPage = 1;
      renderSongPage();
    });
  }

  /* 歌曲管理按钮区：只剩「🧹 清空」一条绑定
       （「📥 导入」是在 admin.html 的内联脚本里单独绑的，跟这里无关）。 */
  document.getElementById('clearSongsBtn').onclick = handleClearSongs;

  /* 📥 玩家投稿：D1 歌曲管理里那一块的「🔄 刷新」 */
  const refreshSubmissionsBtn = document.getElementById('refreshSubmissionsBtn');
  if (refreshSubmissionsBtn) refreshSubmissionsBtn.onclick = async () => {
    refreshSubmissionsBtn.disabled = true;
    refreshSubmissionsBtn.textContent = '⏳ 刷新中...';
    await loadSubmissions();
    refreshSubmissionsBtn.disabled = false;
    refreshSubmissionsBtn.textContent = '🔄 刷新';
    showToast('✅ 已刷新玩家投稿');
  };

  /* 📤 导出按钮：「卡片管理」和「鸣谢名单」各一键导出 */
  const exportSongsBtn = document.getElementById('exportSongsBtn');
  if (exportSongsBtn) exportSongsBtn.onclick = handleExportSongs;
  const exportThanksBtn = document.getElementById('exportThanksBtn');
  if (exportThanksBtn) exportThanksBtn.onclick = () => handleExportThanks('roblox');
  const exportPlayerThanksBtn = document.getElementById('exportPlayerThanksBtn');
  if (exportPlayerThanksBtn) exportPlayerThanksBtn.onclick = () => handleExportThanks('players');
  const exportSponsorsBtn = document.getElementById('exportSponsorsBtn');
  if (exportSponsorsBtn) exportSponsorsBtn.onclick = handleExportSponsors;

  /* 👑 赞助者：「➕ 添加赞助者」弹窗（行的「✏️ 编辑」复用同一个弹窗）、🔄 刷新 */
  document.getElementById('openAddSponsorBtn').onclick = openAddSponsorModal;
  document.getElementById('cancelAddSponsor').onclick = () => {
    closeModal('addSponsorModal');
    resetSponsorForm();
  };
  document.getElementById('confirmAddSponsor').onclick = handleAddSponsor;

  /* 切到「👑 赞助者」子标签时才去拉一次（ensureSponsors 自带「只拉一次」的闸，
     所以和一级标签那层的懒加载不会重复请求） */
  const sponsorTabBtn = document.querySelector('[data-subpanel="sponsor-panel"]');
  if (sponsorTabBtn) sponsorTabBtn.addEventListener('click', ensureSponsors);

  /* 添加鸣谢弹窗 */
  const addThanksTrigger = document.getElementById('addThanksSelectTrigger');
  const addThanksDropdown = document.getElementById('addThanksSelectDropdown');

  /* 自定义下拉不是原生控件，aria 状态要自己维护 */
  addThanksTrigger.setAttribute('aria-haspopup', 'listbox');
  addThanksTrigger.setAttribute('aria-expanded', 'false');
  addThanksDropdown.setAttribute('role', 'listbox');

  function setAddThanksOpen(open) {
    addThanksTrigger.classList.toggle('open', open);
    addThanksDropdown.classList.toggle('open', open);
    addThanksTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function selectAddThanksOption(opt) {
    addThanksDropdown.querySelectorAll('.select-option').forEach(o => {
      o.classList.remove('active');
      o.setAttribute('aria-selected', 'false');
    });
    opt.classList.add('active');
    opt.setAttribute('aria-selected', 'true');

    /* 点哪一项就是哪一项的类别名，只能从下拉里现有的类别选（没有自定义起名入口）。 */
    document.getElementById('addThanksSelectedCat').textContent = opt.textContent;
    addThanksTrigger.classList.add('selected');
    setAddThanksOpen(false);
    /* 类别定了就同步「✍️ 描述由我手写」——
           类别 = 网站创新家 时必然勾上（那一类由管理员手写），
           从它切到别的类别时把「刚才是系统帮勾的」那一下撤掉（管理员自己勾的不动）。 */
    syncManualNoteWithCategory();
    addThanksTrigger.focus();
    refreshThanksNote();   /* 类别定了，名字也填了的话，顺手把描述补上 */
  }

  /* ============================================================
       ✍️ 「描述由我手写（不自动代写）」
       ------------------------------------------------------------
       勾上之后，描述框里写什么就原样存什么，一个字都不代写。
       · 类别 = 网站创新家 → 默认勾上；refreshThanksNote / handleAddThanks 都不代写
         （这一类的描述一律由管理员手写）。这一下是「系统帮勾的」，
         切到别的类别时会自动撤掉；管理员自己点的勾永远不动。
       · 判断统一走上面的 isManualThanksNote()，别在这里另写一套。
       ============================================================ */
  function manualNoteEl() {
    return document.getElementById('addThanksManualNote');
  }

  function syncManualNoteWithCategory() {
    const el = manualNoteEl();
    if (!el) return;
    if (isInnovatorCategory(currentThanksCategory())) {
      if (!el.checked) { el.checked = true; manualNoteAuto = true; }
      return;
    }
    if (el.checked && manualNoteAuto) {
      el.checked = false;
      manualNoteAuto = false;
    }
  }

  const manualNoteBox = manualNoteEl();
  if (manualNoteBox) {
    manualNoteBox.addEventListener('change', () => {
      manualNoteAuto = false;   /* 管理员自己点的，之后不再自动改它 */
      refreshThanksNote();
    });
  }

  /* 把 D1 里已经存在的鸣谢类别补进下拉：
       管理员只能从下拉里选已有的类别，所以「以前自建过的类别照样选得到、
       历史数据不会丢」全靠这一段。
       这个函数放在 IIFE 里，是因为它要用上面的 selectAddThanksOption 来绑事件；
       外面 loadThanks() 拿到数据后通过 window.syncThanksCategoryOptions 调用。 */
  window.syncThanksCategoryOptions = function (groups) {
    if (!addThanksDropdown) return;

    const known = Object.create(null);
    addThanksDropdown.querySelectorAll('.select-option').forEach(o => {
      known[String(o.dataset.value || o.textContent || '').trim()] = true;
    });

    (Array.isArray(groups) ? groups : []).forEach(cat => {
      const name = String(cat && cat.category || '').trim();
      /* 赞助者、以及早就废掉的「已删除赞助者」隐藏标记：都不算鸣谢名单的类别 */
      if (!name || name === SPONSOR_CATEGORY || name === SPONSOR_HIDDEN_CATEGORY) return;
      if (known[name]) return;
      known[name] = true;

      const opt = document.createElement('div');
      opt.className = 'select-option';
      opt.dataset.value = name;
      /* D1 里已有的类别按归属规则自动分栏 ——
               新面板打开时只列出属于自己那一栏的类别（applyThanksDropdownForPanel 会过滤）。 */
      opt.dataset.scope = isPlayerThanksCategory(name) ? 'players' : 'roblox';
      opt.textContent = name;
      opt.tabIndex = 0;
      opt.setAttribute('role', 'option');
      opt.setAttribute('aria-selected', 'false');
      opt.addEventListener('click', () => selectAddThanksOption(opt));
      opt.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          selectAddThanksOption(opt);
        }
      });
      addThanksDropdown.appendChild(opt);
    });
  };

  /* 按当前是哪一栏过滤下拉选项：
       scope 为 players 的只在「🙏 玩家感谢」里出现，roblox 的只在「🎮 Roblox ID 宝库」里出现。
       顺带把上一次的选择清干净，免得串栏。 */
  function applyThanksDropdownForPanel() {
    if (!addThanksDropdown) return;
    addThanksDropdown.querySelectorAll('.select-option').forEach(o => {
      const scope = o.dataset.scope === 'players' ? 'players' : 'roblox';
      o.hidden = scope !== addThanksScope;
      o.classList.remove('active');
      o.setAttribute('aria-selected', 'false');
    });
    const selected = document.getElementById('addThanksSelectedCat');
    if (selected) selected.textContent = '请选择类别';
    const trigger = document.getElementById('addThanksSelectTrigger');
    if (trigger) trigger.classList.remove('selected');
    setAddThanksOpen(false);
  }

  /* 编辑鸣谢时（startEditThanks 在外层）也要按那一栏过滤下拉，所以挂到 window 上 */
  window.applyThanksDropdownForPanel = applyThanksDropdownForPanel;

  /* 「➕ 添加鸣谢」（Roblox 那一栏） */
  document.getElementById('openAddThanksBtn').onclick = () => {
    /* 先清干净（顺便退出「编辑鸣谢」模式），再开弹窗 */
    addThanksScope = 'roblox';
    resetThanksForm();
    applyThanksDropdownForPanel();
    openModal('addThanksModal');
  };

  /* 「➕ 添加玩家感谢」——跟上面那颗同一个弹窗，只是限定在「玩家感谢」这一栏的类别里选。 */
  const openAddPlayerBtn = document.getElementById('openAddPlayerBtn');
  if (openAddPlayerBtn) openAddPlayerBtn.onclick = () => {
    addThanksScope = 'players';
    resetThanksForm();
    applyThanksDropdownForPanel();
    openModal('addThanksModal');
  };
  document.getElementById('cancelAddThanks').onclick = () => {
    closeModal('addThanksModal');
    resetThanksForm();
  };
  document.getElementById('confirmAddThanks').onclick = handleAddThanks;

  addThanksTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    setAddThanksOpen(!addThanksDropdown.classList.contains('open'));
  });

  addThanksDropdown.querySelectorAll('.select-option').forEach(opt => {
    opt.tabIndex = 0;
    opt.setAttribute('role', 'option');
    opt.setAttribute('aria-selected', opt.classList.contains('active') ? 'true' : 'false');
    opt.addEventListener('click', () => selectAddThanksOption(opt));
    opt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        selectAddThanksOption(opt);
      }
    });
  });

  /* 点空白处收起下拉 */
  document.addEventListener('click', (e) => {
    const wrapper = document.getElementById('addThanksSelectWrapper');
    if (wrapper && !wrapper.contains(e.target)) {
      setAddThanksOpen(false);
    }
  });

  /* ============================================================
       ✍️ 描述留空 → 自动代写（两个加人弹窗都这样）
       ------------------------------------------------------------
       lastAutoNote 记住「上一次是我自动填的那句」：
         · 描述框是空的 → 填建议句；
         · 里面还是我上次填的那句 → 跟着新名字 / 类别 / 平台更新；
         · 管理员自己改过（值不等于 lastAutoNote）→ 一个字都不碰。
       触发点：选完类别、名字框失焦、平台框失焦。提交时还有一次兜底。
       ============================================================ */
  let lastAutoNote = '';

  function autoFillNote(inputId, builder) {
    const el = document.getElementById(inputId);
    if (!el) return;
    const cur = el.value.trim();
    if (cur && cur !== lastAutoNote) return;   /* 管理员自己写的，别覆盖 */
    const note = builder();
    if (!note) return;
    el.value = note;
    lastAutoNote = note;
  }

  /* 添加鸣谢：类别 + 名字都有了才写（名字参与挑句子，两个人不会撞同一句）。
       类别统一走 currentThanksCategory()。
       勾了「✍️ 描述由我手写」就一句话都不代写（网站创新家必然如此）。 */
  function refreshThanksNote() {
    if (isManualThanksNote()) return;
    const cat = currentThanksCategory();
    if (!cat) return;
    const name = document.getElementById('addThanksName').value.trim();
    if (!name || !cat) return;
    const platform = document.getElementById('addThanksPlatform').value.trim();
    autoFillNote('addThanksMessage', () => buildSmartThanksNote(cat, name, platform));
  }

  /* 添加赞助者：编辑模式不动（那时候留空就是留空，是管理员的选择） */
  function refreshSponsorNote() {
    if (editingSponsorId) return;
    const name = document.getElementById('addSponsorName').value.trim();
    if (!name) return;
    autoFillNote('addSponsorMessage', () => buildSmartSponsorNote(name));
  }

  ['addThanksName', 'addThanksPlatform'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', refreshThanksNote);
  });
  const sponsorNameEl = document.getElementById('addSponsorName');
  if (sponsorNameEl) sponsorNameEl.addEventListener('change', refreshSponsorNote);
})();

/* ============================================================
   ✍️ 描述留空时自动代写（「➕ 添加鸣谢」和「➕ 添加赞助者」共用）
   ------------------------------------------------------------
   往鸣谢名单里加人时，描述留空就自己写一句，别让名单上出现空白；两个加人弹窗都这样。
   做法：名字 / 类别 / 平台填好后，只要描述框还是空的（或还是上一次自动写的那句），
   就把建议句填进去 —— 提交前就看得见、想改直接改，改过就不再覆盖。
   提交时如果仍是空的，再兜一次底。纯前端规则，不联网，≤200 字。
   ============================================================ */

/* 名字 → 一个稳定的序号：同一个人每次拿到的句子一样，不同的人错开，不会千人一面 */
function pickBy(name, n) {
  let h = 0;
  const s = String(name || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
  return h % n;
}

/* 「➕ 添加鸣谢」：按类别写一句，有平台就带上「在××」 */
function buildSmartThanksNote(category, name, platform) {
  const cat = String(category || '');
  const plat = String(platform || '').trim();
  const at = plat ? '在' + plat : '';

  /* 类别 = 网站创新家 时描述一律手写，一个字都不许代写。
       这里再兜一道 —— 万一以后哪里漏了判断，也会返回空串（调用方拿到空串就不填）。
       用关键字宽松判断：类别名带不带 💡 都算（见 MANUAL_NOTE_KEYWORD 的注释）。 */
  if (isInnovatorCategory(cat)) return '';

  let options;
  if (cat.indexOf('ID公益') !== -1 || cat.indexOf('UP主') !== -1 || cat.indexOf('作者') !== -1) {
    options = [
      '公开分享了一批 Roblox 音乐 ID，帮宝库补了不少歌',
      '把整理好的音乐 ID 分享了出来，让大家少走弯路',
      '无偿公开了自己收集的音乐 ID'
    ];
  } else if (cat.indexOf('歌单') !== -1 || cat.indexOf('整理') !== -1) {
    options = [
      '整理了歌单，帮我们把曲目信息补齐了',
      '把歌单整理得清清楚楚，省了我们不少事',
      '帮忙校对、整理了歌单里的曲目'
    ];
  } else if (cat.indexOf('反馈') !== -1) {
    options = [
      '给站点提了反馈，帮我们改进了体验',
      '把遇到的问题告诉了我们，站因此变得更好用',
      '认真写了反馈，我们照着改了不少地方'
    ];
  } else {
    options = [
      '帮宝库补了歌，也帮我们改进了站点',
      '在宝库这件事上帮了忙',
      '给站点出了一份力'
    ];
  }

  const pick = options[pickBy(String(name) + plat, options.length)];
  return (at + pick).slice(0, 200);
}

/* 「➕ 添加赞助者」：感谢语留空时写一句
   （金额已经在旁边单独显示了，句子里就不再重复金额，免得一行里出现两次 ¥5） */
function buildSmartSponsorNote(name) {
  const options = [
    '谢谢你的支持 ❤️',
    '谢谢你的支持，这份心意收到啦 ❤️',
    '感谢你的支持，让这个站能继续开下去 ❤️'
  ];
  return options[pickBy(name, options.length)];
}

/* ============================================================
   Roblox 数据（歌曲管理那三张统计卡）
   ------------------------------------------------------------
   统计卡 = 总 ID 数 / 歌曲组数 / **D1 歌曲数量**。
   无效 / 下架数据归下面的「🚫 无效音乐ID管理」管。
   ============================================================ */
async function loadRobloxStats() {
  try {
    const res1 = await fetch('data/roblox_music.json?t=' + Date.now());
    const musicData = await res1.json();

    let extraData = [];
    let extraOk = false;
    try {
      const extraRes = await fetch('/api/songs/list?t=' + Date.now());
      if (extraRes.ok) {
        const extraJson = await extraRes.json();
        if (extraJson && extraJson.ok && Array.isArray(extraJson.data)) {
          extraData = extraJson.data;
          extraOk = true;
        }
      }
    } catch (e) {}

    /* 建 id → 歌曲 索引：给「信息出错」的旧上报补原值用（新上报自带 infoDiff）。
       D1 里的同 ID 覆盖主数据：后台改过名的歌，当前值以 D1 为准。 */
    adminSongIndex = new Map();
    (Array.isArray(musicData) ? musicData : []).forEach(item => {
      if (!item || !item.id) return;
      adminSongIndex.set(String(item.id), {
        name: String(item.name || ''),
        category: String(item.category || '')
      });
    });
    (Array.isArray(extraData) ? extraData : []).forEach(item => {
      if (!item || !item.id) return;
      adminSongIndex.set(String(item.id), {
        name: String(item.name || ''),
        category: String(item.category || '')
      });
    });

    /* 总 ID 数 / 歌曲组数：两份数据先合并再按 id、name 去重，避免两边都有的被算两次；
       D1 没读到时显示 '-'，而不是看起来像 0 条 */
    const seenIds = new Set();
    const seenNames = new Set();
    musicData.concat(extraData).forEach(item => {
      if (!item) return;
      if (item.id) seenIds.add(String(item.id));
      if (item.name) seenNames.add(item.name);
    });
    setStatText('statTotal', extraOk ? seenIds.size : '-');
    setStatText('statGroup', extraOk ? seenNames.size : '-');
    /* D1 歌曲数量 = /api/songs/list 回来的条数（就是「🎶 D1 歌曲管理」下面列出来的那些） */
    setStatText('statD1Songs', extraOk ? extraData.length : '-');
  } catch (err) {
    /* 连主数据都拉不到：三张卡老老实实显示 '-'，不假装是 0 */
    setStatText('statTotal', '-');
    setStatText('statGroup', '-');
    setStatText('statD1Songs', '-');
  }
}

/* ============================================================
   🚫 无效音乐ID管理
   ------------------------------------------------------------
   数据口径（契约 .verify/SPEC-invalid-20261005.md 第 3 节，别自己改）：
     · 待处理          → GET /api/invalid/list
                         （按 music_id 聚合；响应里带 summary：
                          待处理 ID / 累计上报 / 其中信息出错 / 已下架）
     · 已下架          → GET /api/quarantine/list
                         （quarantine_admin 这张旧表沿用不改名，界面文案统一叫「已下架」）
     · 操作            → POST /api/invalid/handle { ids, action }
         remove          确认无效 → 从全站下架
         delete-records  这条上报不作数 → 标成**已审核**
                         （软删 noted，好让上报者查得到审核结果）
         restore         撤销下架重新上架（已下架 → 🔓 恢复上架）
     · handle 返回的 changed 只是「受影响行数」（重复执行 remove 也还是 1），
       所以这里一律以列表接口给回来的 status 为准，不拿 changed 当「处理过」的凭据。
   导出：跟 data/admin_quarantine.json 完全一致 —— [{id, name, category}] 数组，
   拿到直接覆盖那个文件即可。
   ============================================================ */

/* 两段各自的缓存与页码：切段 / 翻页只重画，不重新发请求（点「🔄 刷新」才重拉） */
let invalidPendingCache = [];
/* 歌曲主数据索引：id → { name, category }。
   为什么后台要留一份：老的信息出错上报里没有「原值」，只能拿歌曲当前值来补对比；
   新上报自带 infoDiff，优先用上报里的原值。D1 的新歌覆盖主数据同 ID 条目。 */
let adminSongIndex = new Map();
/* 两段各自的缓存与页码 */
let invalidRemovedCache = [];
let invalidPendingPage = 1;
let invalidRemovedPage = 1;

/* 已下架那一栏的加载错误（拉到一半失败时，列表里要说人话，不能假装是空的） */
let invalidRemovedError = '';

/* 当前在哪一段：pending / removed，跟着两段按钮上的 data-seg 走 */
let invalidSeg = 'pending';

/* 分类各自搜索自己的（互不影响）。
   空串 = 这一段不过滤；匹配 ID / 歌名 / 分类 / 来源，忽略大小写。 */
const invalidSearch = { pending: '', removed: '' };

/* ✏️ 信息出错管理那一栏自己的搜索词与页码 */
let invalidInfoSearch = '';
let invalidInfoPage = 1;

/* 按该段的搜索词过滤。三段的分页都基于「过滤后的结果」，所以页码也会跟着重算。 */
function filterInvalidList(list, seg) {
  const kw = String(invalidSearch[seg] || '').trim().toLowerCase();
  if (!kw) return list;
  return list.filter(it => (
    String(it.id || '').toLowerCase().indexOf(kw) !== -1 ||
    String(it.name || '').toLowerCase().indexOf(kw) !== -1 ||
    String(it.category || '').toLowerCase().indexOf(kw) !== -1 ||
    String(it.source || '').toLowerCase().indexOf(kw) !== -1
  ));
}

/* 搜索框右边那句「匹配 N 条 / 共 M 条」；没输入搜索词时清空（不占地方） */
function updateInvalidSearchInfo(seg, matched, total) {
  const id = 'invalid' + seg.charAt(0).toUpperCase() + seg.slice(1) + 'SearchInfo';
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = String(invalidSearch[seg] || '').trim()
    ? '匹配 ' + matched.toLocaleString('en-US') + ' 条 / 共 ' + total.toLocaleString('en-US') + ' 条'
    : '';
}

/* 统计卡上的数字：拿不到就显示 '-'（「不知道」和「0 条」是两回事） */
function invalidStatNum(v) {
  if (v === undefined || v === null || v === '' || isNaN(Number(v))) return '-';
  return Number(v).toLocaleString('en-US');
}

/* 拉数据：待处理（含「信息出错」那一类，同一个接口）+ 已下架（单独一个接口） */
async function loadInvalid() {
  const boxPending = document.getElementById('invalidPendingList');
  if (!boxPending) return;   /* 面板不在页面上（比如以后又挪走了）就安静退出 */

  const boxRemoved = document.getElementById('invalidRemovedList');
  boxPending.innerHTML = '<div class="loading">加载中...</div>';
  if (boxRemoved) boxRemoved.innerHTML = '<div class="loading">加载中...</div>';

  let summary = null;
  let listOk = false;

  try {
    /* limit 取服务端上限 2000：分页在前端做，争取一次把要用的都拿回来 */
    const res = await fetch('/api/invalid/list?status=all&limit=2000&t=' + Date.now(), { credentials: 'include' });
    if (!res.ok) {
      boxPending.innerHTML = '<div class="empty-state">加载失败（HTTP ' + res.status + '）· 登录可能已过期，请重新登录</div>';
      setStatText('statInvalidPending', '-');
      setStatText('statInvalidReports', '-');
      setStatText('statInfoPending', '-');
      setStatText('statInfoReports', '-');
    } else {
      const data = await res.json();
      if (!data || data.ok !== true || !Array.isArray(data.data)) {
        boxPending.innerHTML = '<div class="empty-state">加载失败：' + escapeHtml((data && data.error) || '返回格式不对') + '</div>';
      } else {
        const rows = data.data.map(it => ({
          id: String((it && it.musicId) || ''),
          name: String((it && it.name) || '') || '未知歌名',
          category: normalizeSongCategory(it && it.category),
          count: Number(it && it.count) || 0,

          status: 'pending',
          /* 一条 ID 可能既被报「无效」又被报「信息出错」，
                       接口给了最近一条的类型与条数，这里带进渲染。 */
          type: (it && it.type) === 'info' ? 'info' : 'invalid',
          infoCount: Number(it && it.infoCount) || 0,
          invalidCount: Number(it && it.invalidCount) || 0,
          note: String((it && it.note) || ''),
          /* ✏️ 信息出错：玩家提交时带上的「原来 → 现在」与整组 ID（老上报没有，后台按库内数据推算） */
          infoDiff: (it && it.infoDiff) || null,
          firstAt: (it && it.firstAt) || '',
          lastAt: (it && it.lastAt) || ''
        })).filter(it => it.id);

        invalidPendingCache = rows;
        summary = (data && data.summary) || null;
        listOk = true;
      }
    }
  } catch (err) {
    boxPending.innerHTML = '<div class="empty-state">加载失败，请检查网络</div>';
  }

  /* 已下架：单独一个接口，失败不影响上面两段 */
  invalidRemovedError = '';
  try {
    const res = await fetch('/api/quarantine/list?t=' + Date.now(), { credentials: 'include' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data || data.ok === false || !Array.isArray(data.data)) {
      throw new Error((data && data.error) || '返回格式不对');
    }
    invalidRemovedCache = data.data.map(it => ({
      id: String((it && it.id) || ''),
      name: (it && it.name) || '未知歌名',
      category: (it && it.category) || '未分类',
      source: (it && it.source) || '',
      at: (it && it.quarantinedAt) || ''
    })).filter(it => it.id);
  } catch (err) {
    invalidRemovedCache = [];
    invalidRemovedError = '加载失败，请检查网络';
  }

  /* 统计卡：都取自列表接口的 summary；
     已下架那张在 summary 拿不到时用列表长度兜底（口径一样，都是 quarantine_admin 的行数） */
  if (summary) {
    setStatText('statInvalidPending', invalidStatNum(summary.pendingIds));
    setStatText('statInvalidReports', invalidStatNum(summary.pendingReports));
    setStatText('statInvalidRemoved', invalidStatNum(summary.removedIds));
  } else {
    setStatText('statInvalidRemoved', invalidStatNum(invalidRemovedCache.length));
    if (!listOk) {
      setStatText('statInvalidPending', '-');
      setStatText('statInvalidReports', '-');
    }
  }

  renderInvalidSegment();
  /* ✏️ 信息出错管理那一栏跟待处理共用同一份缓存，一起重画（它在另一个子面板里，
     站长切过去时数据已经是新的） */
  renderInvalidInfo();
  const infoPending = invalidPendingCache.filter(it => (it.infoCount || 0) > 0);
  setStatText('statInfoPending', invalidStatNum(infoPending.length));
  setStatText('statInfoReports', invalidStatNum(infoPending.reduce((n, it) => n + (it.infoCount || 0), 0)));
}

/* 按当前段把列表画出来（两段各自分页） */
function renderInvalidSegment() {
  if (invalidSeg === 'removed') renderInvalidRemoved();
  else renderInvalidPending();
}

/* ① 待处理上报：勾选若干条 → 批量下架 / 批量标记已审核
   ⚠️ 元素 id 一直是 invalidBatchIgnore / btn-invalid-delete（名字是旧的，别按名字猜语义）。
   ⚠️ 这里只画**无效上报**（invalidCount > 0）；纯「信息出错」的去「✏️ 信息出错管理」那一栏，
      两个面板各管各的，站长不用在一堆混合数据里挑。 */
function renderInvalidPending() {
  const container = document.getElementById('invalidPendingList');
  const pager = document.getElementById('invalidPendingPager');
  if (!container) return;

  const all = invalidPendingCache;
  const list = filterInvalidList(all.filter(it => (it.invalidCount || 0) > 0), 'pending');
  const total = list.length;
  invalidPendingPage = clampPage(invalidPendingPage, total);
  updateInvalidSearchInfo('pending', total, all.length);

  if (total === 0) {
    container.innerHTML = String(invalidSearch.pending || '').trim()
      ? '<div class="empty-state">这一栏里没有匹配「' + escapeHtml(invalidSearch.pending.trim()) + '」的条目。<br>换个关键词试试，或清空搜索框。</div>'
      : '<div class="empty-state">还没有待处理的上报。<br>宝库页访客点「🚫 无效处理」就会出现在这里。</div>';
    if (pager) pager.hidden = true;
    updateInvalidPickInfo();
    return;
  }

  const start = (invalidPendingPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = list.slice(start, start + ADMIN_PAGE_SIZE);

  container.innerHTML = '';
  pageItems.forEach(item => {
    const el = document.createElement('div');
    el.className = 'list-item';
    el.innerHTML = `
      <div class="row1">
        <span class="invalid-head-left">
          <label class="invalid-pick" title="勾选后可批量下架 / 批量删除记录">
            <input type="checkbox" class="invalid-pick-cb" data-id="${escapeHtml(item.id)}">
          </label>
          <span class="name">${escapeHtml(item.name)}</span>
        </span>
        <span>
          <span class="type-tag">${escapeHtml(item.category)}</span>
          <span class="type-tag red">🚫 上报 ${item.count} 次</span>
          <!-- 2026-10-24：三态统一 —— 待处理 = 待审核 -->
          <span class="type-tag gold" title="还没处理，对应反馈结果「待审核」">⏳ 待审核</span>
          <!-- 这条 ID 同时还有「信息出错」的上报时，给个小提示（那条在「✏️ 信息出错管理」里处理） -->
          ${item.infoCount > 0 ? '<span class="type-tag gold">✏️ 另有 ' + item.infoCount + ' 条信息出错</span>' : ''}
        </span>
      </div>
      ${item.note ? '<div class="message">✏️ 玩家说明：' + escapeHtml(item.note) + '</div>' : ''}
      <div class="meta">
        🆔 <span class="invalid-id">${escapeHtml(item.id)}</span>${adminIdActions(item.id)}
        ${item.lastAt ? ' · <span title="北京时间">🕒 最近上报 ' + escapeHtml(adminTime(item.lastAt)) + '</span>' : ''}
        ${item.firstAt ? ' · <span title="北京时间">首次 ' + escapeHtml(adminTime(item.firstAt)) + '</span>' : ''}
      </div>
      <div class="actions">
        <button class="btn-invalid-remove" data-id="${escapeHtml(item.id)}">🚫 确认无效并下架</button>
        <button class="btn-invalid-delete" data-id="${escapeHtml(item.id)}" title="这条上报不作数：ID 其实是对的，是用户瞎报">❌ 无效反馈</button>
      </div>
    `;
    container.appendChild(el);
  });

  container.querySelectorAll('.invalid-pick-cb').forEach(cb => {
    cb.addEventListener('change', updateInvalidPickInfo);
  });
  container.querySelectorAll('.btn-invalid-remove').forEach(btn => {
    btn.addEventListener('click', () => confirmInvalidRemove([btn.dataset.id]));
  });
  container.querySelectorAll('.btn-invalid-delete').forEach(btn => {
    btn.addEventListener('click', () => confirmInvalidDelete([btn.dataset.id], 'invalid'));
  });

  renderAdminPager(pager, total, invalidPendingPage, '个 ID', (p) => {
    invalidPendingPage = p;
    renderInvalidPending();
    scrollListIntoView(container);
  });

  updateInvalidPickInfo();
}


/* ②.5 ✏️ 信息出错管理（跟「🚫 无效音乐ID管理」并列的第二个子面板）
   ------------------------------------------------------------
   数据来源跟待处理同一份缓存（invalidPendingCache），这里只画 infoCount > 0 的；
   玩家改的是**一整组同名 ID**，所以每行要回答三件事：
     ① 改了歌名还是分类（两个独立的徽标）；
     ② 原来是什么、现在是什么（前后对比）；
     ③ 这一组一共有几个 ID（保存时整组生效）。
   新上报的 infoDiff 是玩家提交时一起带上来的原值，最准；
   老上报（这一列上线前）没有原值，用 adminSongIndex 里的库内数据推算，并标注出来。 */
function getInfoDiffView(item) {
  const ids = [];
  const rawIds = item && item.infoDiff && Array.isArray(item.infoDiff.ids) ? item.infoDiff.ids : [];
  rawIds.forEach(v => {
    const id = String(v || '').trim();
    if (id && !ids.includes(id)) ids.push(id);
  });
  if (ids.length === 0 && item && item.id) ids.push(String(item.id));

  const diff = (item && item.infoDiff) || {};
  let name = diff.name && diff.name.from && diff.name.to && diff.name.from !== diff.name.to
    ? { from: String(diff.name.from), to: String(diff.name.to) }
    : null;
  let category = diff.category && diff.category.from && diff.category.to && diff.category.from !== diff.category.to
    ? { from: String(diff.category.from), to: String(diff.category.to) }
    : null;

  /* 老上报没有 infoDiff：只能退回库内当前值来推算。
     这不是「猜」——待处理的上报说明这条信息还没被后台改过，库里的值就是原值。 */
  let derived = false;
  if (!item.infoDiff) {
    const current = adminSongIndex.get(String(item.id || ''));
    if (current) {
      if (!name && current.name && item.name && current.name !== item.name) {
        name = { from: current.name, to: String(item.name) };
      }
      if (!category && current.category && item.category && current.category !== item.category) {
        category = { from: current.category, to: String(item.category) };
      }
      derived = !!(name || category);
    }
  }

  return { ids, name, category, derived, fromReport: !!item.infoDiff };
}

function buildInfoDiffHtml(item) {
  const view = getInfoDiffView(item);
  const changed = [];
  if (view.name) changed.push('<span class="diff-tag">歌名</span>');
  if (view.category) changed.push('<span class="diff-tag">分类</span>');

  const row = (key, pair) => `
    <div class="diff-row">
      <span class="diff-key">${key}</span>
      <span class="diff-from" title="原来的值">${escapeHtml(pair.from)}</span>
      <span class="diff-arrow" aria-hidden="true">→</span>
      <span class="diff-to" title="玩家改成的值">${escapeHtml(pair.to)}</span>
    </div>`;

  return `
    <div class="info-diff">
      <div class="diff-head">
        <span class="diff-verdict">${changed.length ? '本次修改 ' + changed.join('') : '<span class="diff-tag none">只写了说明</span>'}</span>
        <span class="diff-count" title="这一组同名 ID 会一起修改">整组 ${view.ids.length} 个 ID</span>
        ${view.derived ? '<span class="diff-derived" title="这条上报发生在记录原值之前，原值按库内数据推算">原值按库内数据</span>' : ''}
      </div>
      ${view.name ? row('歌名', view.name) : ''}
      ${view.category ? row('分类', view.category) : ''}
    </div>`;
}

function renderInvalidInfo() {
  const container = document.getElementById('invalidInfoList');
  const pager = document.getElementById('invalidInfoPager');
  if (!container) return;

  const all = invalidPendingCache.filter(it => (it.infoCount || 0) > 0);
  const kw = String(invalidInfoSearch || '').trim().toLowerCase();
  const list = kw
    ? all.filter(it => (
      String(it.id || '').toLowerCase().indexOf(kw) !== -1 ||
      String(it.name || '').toLowerCase().indexOf(kw) !== -1 ||
      String(it.category || '').toLowerCase().indexOf(kw) !== -1 ||
      String(it.note || '').toLowerCase().indexOf(kw) !== -1
    ))
    : all;

  const total = list.length;
  invalidInfoPage = clampPage(invalidInfoPage, total);
  const infoEl = document.getElementById('invalidInfoSearchInfo');
  if (infoEl) {
    infoEl.textContent = kw
      ? '匹配 ' + total.toLocaleString('en-US') + ' 条 / 共 ' + all.length.toLocaleString('en-US') + ' 条'
      : '';
  }

  if (total === 0) {
    container.innerHTML = kw
      ? '<div class="empty-state">这一栏里没有匹配「' + escapeHtml(kw) + '」的条目。<br>换个关键词试试，或清空搜索框。</div>'
      : '<div class="empty-state">还没有「信息出错」的上报。<br>宝库页访客点某首歌右上角的「✏️ 信息出错」就会出现在这里。</div>';
    if (pager) pager.hidden = true;
    return;
  }

  const start = (invalidInfoPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = list.slice(start, start + ADMIN_PAGE_SIZE);

  container.innerHTML = '';
  pageItems.forEach(item => {
    const el = document.createElement('div');
    el.className = 'list-item';
    el.innerHTML = `
      <div class="row1">
        <span class="name">${escapeHtml(item.name)}</span>
        <span>
          <span class="type-tag">${escapeHtml(item.category)}</span>
          <span class="type-tag gold">✏️ 信息出错 ${item.infoCount} 条</span>
          <!-- 三态统一：这一栏也是「待审核」 -->
          <span class="type-tag gold" title="还没处理，对应反馈结果「待审核」">⏳ 待审核</span>
          ${item.invalidCount > 0 ? '<span class="type-tag red">🚫 另有 ' + item.invalidCount + ' 条无效上报</span>' : ''}
        </span>
      </div>
      ${buildInfoDiffHtml(item)}
      ${item.note ? '<div class="message">✏️ 玩家说明：' + escapeHtml(item.note) + '</div>' : ''}
      <div class="meta">
        🆔 <span class="invalid-id">${escapeHtml(item.id)}</span>${adminIdActions(item.id)}
        ${item.lastAt ? ' · <span title="北京时间">🕒 最近上报 ' + escapeHtml(adminTime(item.lastAt)) + '</span>' : ''}
      </div>
      <div class="actions">
        <!-- 玩家报的是「歌名 / 分类不对」，主操作是直接改信息；保存后整组同名 ID 一起生效。 -->
        <button class="btn-info-edit" data-id="${escapeHtml(item.id)}" data-name="${escapeHtml(item.name || '')}" data-category="${escapeHtml(item.category || '')}" data-note="${escapeHtml(item.note || '')}">✏️ 修改信息</button>
        <!-- 这一栏不提供「确认无效并下架」：信息出错只管歌名/分类，ID 放不出声去「🚫 待处理上报」。 -->
        <button class="btn-invalid-delete" data-id="${escapeHtml(item.id)}" title="这条上报不作数：信息其实没问题，是用户瞎报">❌ 无效反馈</button>
      </div>
    `;
    container.appendChild(el);
  });

  container.querySelectorAll('.btn-info-edit').forEach(btn => {
    btn.addEventListener('click', () => {
      /* 从缓存里取整条：infoDiff / 整组 ID 都在里面，不能只靠 data-* 属性传（JSON 塞属性容易坏）。 */
      const cached = invalidPendingCache.find(it => String(it.id) === String(btn.dataset.id));
      openInfoEditModal({
        id: btn.dataset.id,
        name: (cached && cached.name) || btn.dataset.name || '',
        category: (cached && cached.category) || btn.dataset.category || '',
        note: (cached && cached.note) || btn.dataset.note || '',
        infoDiff: (cached && cached.infoDiff) || null
      });
    });
  });
  /* 这一栏的「❌ 无效反馈」只处理 type='info'，别误伤同 ID 的无效上报。 */
  container.querySelectorAll('.btn-invalid-delete').forEach(btn => {
    btn.addEventListener('click', () => confirmInvalidDelete([btn.dataset.id], 'info'));
  });

  renderAdminPager(pager, total, invalidInfoPage, '个 ID', (p) => {
    invalidInfoPage = p;
    renderInvalidInfo();
    scrollListIntoView(container);
  });
}

/* ③ 已下架：来自 /api/quarantine/list，单行「🔓 恢复上架」 */
function renderInvalidRemoved() {
  const container = document.getElementById('invalidRemovedList');
  const pager = document.getElementById('invalidRemovedPager');
  if (!container) return;

  const all = invalidRemovedCache;
  const list = filterInvalidList(all, 'removed');
  const total = list.length;
  invalidRemovedPage = clampPage(invalidRemovedPage, total);
  updateInvalidSearchInfo('removed', total, all.length);

  if (total === 0) {
    /* 三种空状态分清楚：加载失败 > 搜索没匹配 > 本来就没有 */
    if (invalidRemovedError) {
      container.innerHTML = '<div class="empty-state">' + escapeHtml(invalidRemovedError) + '</div>';
    } else if (String(invalidSearch.removed || '').trim()) {
      container.innerHTML = '<div class="empty-state">这一栏里没有匹配「' + escapeHtml(invalidSearch.removed.trim()) + '」的条目。</div>';
    } else {
      container.innerHTML = '<div class="empty-state">还没有已下架的 ID。</div>';
    }
    if (pager) pager.hidden = true;
    return;
  }

  const start = (invalidRemovedPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = list.slice(start, start + ADMIN_PAGE_SIZE);

  container.innerHTML = '';
  pageItems.forEach(item => {
    const el = document.createElement('div');
    el.className = 'list-item';
    /* 确认无效并下架 = 上报者的反馈属实 → 上报者隔离区显示「✅ 反馈成功」。
           手动下架（不是访客上报）没有反馈结果，就不显示成功标签。 */
    el.innerHTML = `
      <div class="row1">
        <span class="name">${escapeHtml(item.name)}</span>
        ${item.source === '无效上报'
          ? '<span class="type-tag green" title="上报者看到的反馈结果是「✅ 反馈成功」">✅ 反馈成功</span>'
          : ''}
        <span class="type-tag">已下架</span>
      </div>
      <div class="meta">
        🆔 <span class="invalid-id">${escapeHtml(item.id)}</span>${adminIdActions(item.id)}
        ${item.category ? ' · 📂 ' + escapeHtml(item.category) : ''}
        ${item.source ? ' · 📌 ' + escapeHtml(item.source) : ''}
        ${item.at ? ' · <span title="北京时间">🕒 ' + escapeHtml(adminTime(item.at)) + '</span>' : ''}
      </div>
      <div class="actions">
        <button class="btn-invalid-restore" data-id="${escapeHtml(item.id)}">🔓 恢复上架</button>
      </div>
    `;
    container.appendChild(el);
  });

  container.querySelectorAll('.btn-invalid-restore').forEach(btn => {
    btn.addEventListener('click', () => handleInvalidAction([btn.dataset.id], 'restore'));
  });

  renderAdminPager(pager, total, invalidRemovedPage, '个 ID', (p) => {
    invalidRemovedPage = p;
    renderInvalidRemoved();
    scrollListIntoView(container);
  });
}

/* 当前页勾了哪些 ID（批量操作只看这一页 —— 翻页会重画，勾选不跨页保留） */
function pickedInvalidIds() {
  const box = document.getElementById('invalidPendingList');
  if (!box) return [];
  return Array.from(box.querySelectorAll('.invalid-pick-cb:checked'))
    .map(cb => cb.dataset.id)
    .filter(Boolean);
}

/* 工具条左边那句「已选 N 条」 */
function updateInvalidPickInfo() {
  const el = document.getElementById('invalidPendingInfo');
  if (!el) return;
  el.innerHTML = '已选 <strong>' + pickedInvalidIds().length + '</strong> 条';
}

/* ============================================================
   ✏️ 修改信息
   ------------------------------------------------------------
   玩家在宝库页报「✏️ 信息出错」（歌名 / 分类不对）时，
   后台「✏️ 信息出错管理」里该给的**主操作是「修改信息」**，
   而不是一上来就问他「要不要加入隔离区（下架）」。
   所以这里给一颗按钮 + 一个弹窗：
     · 弹窗预填玩家报上来的「正确的歌名 / 分类」和说明，站长可以再改；
     · 点「✅ 保存并生效」→ POST /api/songs/add（本来就是 upsert：同一个 ID 只更新歌名 / 分类）
       → 再走 handleInvalidAction(..., 'delete-records') 把这条上报清掉并通知上报者；
     · ⚠️ 保存只写 D1 的 songs_extra。宝库里那 4000+ 首主数据在
       data/roblox_music.json 里（静态文件，网页端改不了），所以对那些歌
       弹窗里会明确写「这首歌在主数据里，保存只会改 D1 那一份」，
       真正的改法是把导出的 JSON 合并回主数据（桌面上的合并工具）。
   【回退办法】删掉这一段 + admin.html 里的 #infoEditModal 弹窗 +
   renderInvalidInfo 里那颗 .btn-info-edit 按钮与它的绑定，即回到原状。
   ============================================================ */

/* 打开「修改信息」弹窗。data = { id, name, category, note, infoDiff } */
function openInfoEditModal(data) {
  const d = data || {};
  const modal = document.getElementById('infoEditModal');
  if (!modal) { showToast('弹窗还没加载好，刷新一下再试'); return; }

  const idEl = document.getElementById('infoEditId');
  const nameEl = document.getElementById('infoEditName');
  const catEl = document.getElementById('infoEditCategory');
  const noteEl = document.getElementById('infoEditNote');
  const diffEl = document.getElementById('infoEditDiff');

  /* 整组 ID：玩家改的是一整组同名 ID，保存时也整组生效（不再只改主 ID 把一组拆散）。 */
  const view = getInfoDiffView({
    id: d.id,
    name: d.name,
    category: d.category,
    infoDiff: d.infoDiff
  });
  const groupIds = view.ids.slice();
  modal.dataset.id = String(d.id || '');
  modal.dataset.groupIds = JSON.stringify(groupIds);

  if (idEl) {
    idEl.textContent = groupIds.length > 1
      ? String(d.id || '—') + '（整组 ' + groupIds.length + ' 个 ID）'
      : String(d.id || '—');
  }
  /* 预填玩家改好的值；玩家没填就退回他自己上报时带的原值 */
  if (nameEl) nameEl.value = String((view.name && view.name.to) || d.name || '');
  if (catEl) catEl.value = normalizeSongCategory((view.category && view.category.to) || d.category || '');
  if (noteEl) noteEl.textContent = String(d.note || '（玩家没写说明）');

  /* 弹窗里也保留一份「原来 → 现在」，改之前先看清玩家到底报了什么。 */
  if (diffEl) {
    const rows = [];
    if (view.name) {
      rows.push('<div class="diff-row"><span class="diff-key">歌名</span>' +
        '<span class="diff-from">' + escapeHtml(view.name.from) + '</span>' +
        '<span class="diff-arrow">→</span>' +
        '<span class="diff-to">' + escapeHtml(view.name.to) + '</span></div>');
    }
    if (view.category) {
      rows.push('<div class="diff-row"><span class="diff-key">分类</span>' +
        '<span class="diff-from">' + escapeHtml(view.category.from) + '</span>' +
        '<span class="diff-arrow">→</span>' +
        '<span class="diff-to">' + escapeHtml(view.category.to) + '</span></div>');
    }
    diffEl.innerHTML = rows.join('');
    diffEl.hidden = rows.length === 0;
  }

  const statusEl = document.getElementById('infoEditStatus');
  if (statusEl) { statusEl.textContent = ''; statusEl.className = 'import-status'; }

  const okBtn = document.getElementById('confirmInfoEdit');
  if (okBtn) { okBtn.disabled = false; okBtn.textContent = '✅ 保存并生效'; }

  openModal('infoEditModal');
  if (nameEl) setTimeout(() => nameEl.focus(), 80);
}

/* 「✅ 保存并生效」：先写 D1，再把这条上报清掉（清掉时后端会给上报者写通知）。
   玩家报的是一整组同名 ID → 这里也整组写，避免只改主 ID 把一组拆散。 */
async function handleInfoEdit() {
  const modal = document.getElementById('infoEditModal');
  if (!modal) return;

  const id = String(modal.dataset.id || '').trim();
  if (!id) { showToast('没拿到 ID，请关掉重新点一次'); return; }

  /* 整组 ID：老弹窗 / 老数据没有 groupIds 时退回只改主 ID。 */
  let groupIds = [];
  try { groupIds = JSON.parse(modal.dataset.groupIds || '[]'); } catch (e) { groupIds = []; }
  groupIds = (Array.isArray(groupIds) ? groupIds : [])
    .map(v => String(v || '').trim())
    .filter(Boolean);
  if (groupIds.length === 0) groupIds.push(id);

  const nameEl = document.getElementById('infoEditName');
  const catEl = document.getElementById('infoEditCategory');
  const statusEl = document.getElementById('infoEditStatus');
  const setStatus = (text, type) => {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = 'import-status' + (type ? ' ' + type : '');
  };

  const name = ((nameEl || {}).value || '').trim();
  const category = normalizeSongCategory((catEl || {}).value);

  if (!name) { setStatus('⚠️ 歌名不能为空', 'err'); return; }
  if (name.length > 100) { setStatus('⚠️ 歌名最多 100 个字', 'err'); return; }

  const okBtn = document.getElementById('confirmInfoEdit');
  if (okBtn) { okBtn.disabled = true; okBtn.textContent = '保存中…'; }

  /* 逐个 upsert；全成功才算完成（部分失败时保留弹窗，重试是幂等的）。 */
  const results = await Promise.all(groupIds.map(async musicId => {
    try {
      const res = await addSongToServer({ musicId, name, category });
      return { id: musicId, ok: !!res && res.ok === true, res };
    } catch (err) {
      return { id: musicId, ok: false, res: null };
    }
  }));
  const failed = results.filter(r => !r.ok);

  if (failed.length > 0) {
    if (okBtn) { okBtn.disabled = false; okBtn.textContent = '✅ 保存并生效'; }
    setStatus('⚠️ ' + failed.length + ' / ' + groupIds.length + ' 个 ID 保存失败：' +
      ((failed[0].res && failed[0].res.error) || '网络异常') + '（可以重试）', 'err');
    return;
  }

  /* 修改信息成功 = 反馈属实 → 上报者隔离区显示「✅ 反馈成功」。
       所以这里调 fix-info（新状态 fixed），不再用 delete-records（那个表示「无效反馈」）。 */
  try {
    await handleInvalidAction([id], 'fix-info');
  } catch (err) { /* handleInvalidAction 自己会提示失败；保存本身已经成功 */ }

  closeModal('infoEditModal');
  /* 这个 ID 如果在隔离区，保存了也不会在宝库页显示，得说一声。 */
  const quarantined = results.some(r => r.res && r.res.quarantined);
  if (quarantined) {
    showToast('✅ 已保存，但这些 ID 在隔离区，宝库页不会显示');
  } else {
    showToast('✅ 已保存 ' + groupIds.length + ' 个 ID：' + name + '（' + category + '）');
  }
  /* D1 歌曲列表和统计都变了，一起刷新 */
  loadSongs();
}

/* 下架（单个 / 批量）：下架 = 全站隐藏，先问一句 */
async function confirmInvalidRemove(ids) {
  const list = (ids || []).filter(Boolean);
  if (list.length === 0) { showToast('请先勾选要下架的 ID'); return; }

  const preview = list.slice(0, 10).join('、') + (list.length > 10 ? ' …' : '');
  /* 后台不做无谓确认：下架是**可恢复**的（「✅ 已下架」里能恢复上架），
       所以直接执行，用 toast 把「可以反悔」告诉站长就够。
       【回退办法】把上面那段 showConfirm 加回来。 */
  handleInvalidAction(list, 'remove');
}

/* 标记「无效反馈」（单个 / 批量）。
   语义：这条反馈不成立、ID 其实没问题，上报者隔离区会显示「❌ 无效反馈」。
   type 必须传：
     · 后台「🚫 待处理上报」那一栏 → 'invalid'
     · 后台「✏️ 信息出错管理」那一栏 → 'info'
   不传时兼容旧行为（一个 ID 下 pending 全标，容易误伤另一类，别这么调）。
   ⚠️ 不真删行：状态标成 noted，上报者能查到审核结果。
   【回退办法】把 type 参数和 handleInvalidAction 里的 body.type 去掉即可恢复旧行为。 */
async function confirmInvalidDelete(ids, type) {
  const list = (ids || []).filter(Boolean);
  if (list.length === 0) { showToast('请先勾选要处理的上报'); return; }

  /* 无效反馈只是「标记」，不改歌、可改回，所以不弹确认。 */
  handleInvalidAction(list, 'delete-records', type === 'info' ? 'info' : 'invalid');
}

/* ============================================================
   ➕ 手动下架 ID
   ------------------------------------------------------------
   用途：站长自己发现某个 ID 不能用（但没有任何访客上报）时的下架入口。
   走 POST /api/quarantine/import（source 写「手动下架」）：只写「已下架」名单，
   不进 invalid_reports，所以「待处理上报 / 累计上报」的数字不受影响。
   解析刻意写得很笨：只认 ID + 可选歌名，不碰 admin.html 那套智能分类。
   ============================================================ */

/* 一行 → { id, name }。认三种写法：
     ① 整行就是一个 ID：1876950732
     ② 「ID 空格 歌名」或「歌名 空格 ID」：挑第一个「带数字的 ID 片段」
     ③ 粘在一起的：123456789《晴天》—— 抠出第一段 6 位以上的连续数字当 ID
   认不出 ID 就返回 { id:'', name:'' }，由调用方报「第 N 行没认出」。 */
function parseManualRemoveLine(line) {
  const raw = String(line == null ? '' : line).trim();
  if (!raw) return { id: '', name: '' };

  const isIdToken = (t) => /^[A-Za-z0-9_-]{1,30}$/.test(t) && /\d/.test(t);

  if (isIdToken(raw)) return { id: raw, name: '' };

  const tokens = raw.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    if (!isIdToken(tokens[i])) continue;
    const rest = tokens.filter((_, k) => k !== i).join(' ');
    return { id: tokens[i], name: cleanManualName(rest) };
  }

  const hit = raw.match(/\d{6,}/);
  if (hit) return { id: hit[0].slice(0, 30), name: cleanManualName(raw.replace(hit[0], ' ')) };

  return { id: '', name: '' };
}

/* 歌名只削掉两头的括号 / 引号 / 标点、收一收空格；绝不判断分类（那是宝库页 / 添加歌曲那边的事） */
function cleanManualName(s) {
  return String(s == null ? '' : s)
    .replace(/[《》〈〉「」『』【】\[\]{}（）()"“”'‘’]/g, ' ')
    .replace(/^[\p{P}\p{S}\s]+/u, '')
    .replace(/[\p{P}\p{S}\s]+$/u, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 100);
}

/* 打开弹窗：每次清空，别把上次贴的内容留着误提交 */
function openManualRemoveModal() {
  const ta = document.getElementById('manualRemoveText');
  const status = document.getElementById('manualRemoveStatus');
  if (ta) ta.value = '';
  if (status) { status.textContent = ''; status.className = 'import-status'; }
  const okBtn = document.getElementById('confirmManualRemove');
  if (okBtn) { okBtn.disabled = false; okBtn.textContent = '✅ 确认下架'; }
  openModal('manualRemoveModal');
  if (ta) setTimeout(() => ta.focus(), 80);
}

function setManualRemoveStatus(text, type) {
  const el = document.getElementById('manualRemoveStatus');
  if (!el) return;
  el.textContent = text;
  el.className = 'import-status' + (type ? ' ' + type : '');
}

/* 提交：解析 → 二次确认 → POST /api/quarantine/import → 刷新「已下架」段和统计卡 */
async function handleManualRemove() {
  const ta = document.getElementById('manualRemoveText');
  if (!ta) return;

  const items = [];
  const seen = new Set();
  const badLines = [];

  ta.value.split(/\r?\n/).forEach((line, idx) => {
    if (!line.trim()) return;
    const parsed = parseManualRemoveLine(line);
    if (!parsed.id) { badLines.push(idx + 1); return; }
    if (seen.has(parsed.id)) return;   /* 同一个 ID 贴两遍只算一次 */
    seen.add(parsed.id);
    items.push({ id: parsed.id, name: parsed.name, category: '' });
  });

  if (items.length === 0) {
    setManualRemoveStatus('⚠️ 没认出任何 ID：每行写一个音乐 ID（也可以「ID 空格 歌名」）', 'err');
    return;
  }
  /* 服务端单次上限 500（functions/api/quarantine/import.js），先在前面拦住 */
  if (items.length > 500) {
    setManualRemoveStatus('⚠️ 一次最多 500 个 ID，当前 ' + items.length + ' 个，请分批下架', 'err');
    return;
  }

  const badTip = badLines.length
    ? '\n\n（第 ' + badLines.slice(0, 10).join('、') + (badLines.length > 10 ? ' …' : '') + ' 行没认出 ID，会被跳过）'
    : '';

  /* 2026-10-24：手动下架同样可恢复，不弹确认（badTip 里的「哪几行没认出 ID」
     放到最后的 toast 里说，避免信息丢失）。 */

  /* 2026-10-24：没认出 ID 的行不能悄悄跳过，先告诉站长一声（原来在确认框里说）。 */
  if (badTip) showToast('⚠️ 有 ' + badLines.length + ' 行没认出 ID，已跳过');

  const okBtn = document.getElementById('confirmManualRemove');
  if (okBtn) { okBtn.disabled = true; okBtn.textContent = '下架中...'; }

  try {
    const res = await fetch('/api/quarantine/import', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: items, source: '手动下架' })
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }

    if (!data || data.ok !== true) {
      setManualRemoveStatus('❌ 下架失败：' + ((data && data.error) || ('HTTP ' + res.status)), 'err');
      return;
    }

    const added = Number(data.added) || 0;
    const skipped = Number(data.skipped) || 0;
    const extra = [];
    if (skipped > 0) extra.push('跳过 ' + skipped + ' 个（已经在已下架名单里）');
    if (badLines.length > 0) extra.push('另有 ' + badLines.length + ' 行没认出 ID');
    showToast('✅ 已手动下架 ' + added + ' 个 ID' + (extra.length ? '，' + extra.join('，') : ''));

    closeModal('manualRemoveModal');
    /* 下架名单变了 → 重拉一次，列表和「已下架」统计卡一起对上；
       顺带把段切到「已下架」，保证刚加进去的 ID 立刻看得见。
       （待处理 / 累计上报 不受影响：这条路径根本不写 invalid_reports） */
    invalidSeg = 'removed';
    await loadInvalid();
  } catch (err) {
    setManualRemoveStatus('❌ 网络异常，下架没生效', 'err');
  } finally {
    if (okBtn) { okBtn.disabled = false; okBtn.textContent = '✅ 确认下架'; }
  }
}

/* ============================================================
   🔍 复检待处理上报（原「批量体检」）
   ------------------------------------------------------------
   2026-11-21 起：访客每次提交无效上报，服务端会先自动审核
   （functions/api/invalid/_audit.js）——明确无效的自动下架、明确能播的自动驳回，
   只有**查不出**的才留在这栏。这一颗按钮留给站长周末再手动问一遍 Roblox。
   宝库页那颗是「访客试听时单条体检」；这一颗的对象是
   「🚫 待处理上报」这一栏里的那些上报。

   ⚠️ 范围（2026-10-17 站主当天纠正过一次，别再改宽）：
      只体检 invalidPendingCache（=这一栏列表本身，后台刚拉过的那份）；
      **不**去读 D1 歌曲、**不**读主数据 data/roblox_music.json、
      **不**碰「已下架」名单、**不**碰「信息出错管理」那一栏。
      理由是站主原话：「批量体检无效 ID，是让你检测待处理上报中的，与其它任何地方的都无关」。
      （我第一版做成了「整库体检」，被站主指出做宽了。）

   流程：把这一页（最多 VERIFY_MAX_IDS 个）ID 按 20 个一批丢给 /api/invalid/verify
        （服务端去问 Roblox 的资产详情接口，见 functions/api/invalid/verify.js）→
        只挑出 Roblox **明确回 404** 的那些（'unknown' 一律不算，因为「连不上 Roblox」
        绝不能当成「这个 ID 无效」）→ 列出来让站长确认 → 走已有的
        handleInvalidAction(ids, 'remove') 一键下架（下架的可在「✅ 已下架」里恢复）。
   ⚠️ 自动审核只处理「明确」的；这一颗是人工兜底，也要先确认再跑。
   【回退办法】删掉本函数 + admin.html 里那颗 #scanValidityBtn 与
      bindInvalidPanel 里的绑定，即可完全移除手动复检。
   ============================================================ */
const VERIFY_API = '/api/invalid/verify';
/* 服务端一次最多收 20 个 ID（见 functions/api/invalid/verify.js 的 MAX_IDS） */
const VERIFY_CHUNK = 20;
/* 单次体检的 ID 上限（跟服务端限速 120 次/10 分钟的量级对齐） */
const VERIFY_MAX_IDS = 500;

async function scanSongsValidity() {
  const btn = document.getElementById('scanValidityBtn');
  const setBtn = (text, disabled) => {
    if (!btn) return;
    btn.textContent = text;
    btn.disabled = !!disabled;
  };

  /* ① 只取「待处理上报」这一栏的 ID —— 就是列表里那份缓存，不再额外请求任何数据 */
  /* 口径必须跟 renderInvalidPending() 完全一致：那一栏只画 `invalidCount > 0` 的行
     （纯「信息出错」的上报在「✏️ 信息出错管理」子面板里，不在这儿）。
     少了这个过滤就会去查站主在这一栏根本看不到的 ID —— 2026-10-17 端到端验收抓到过。
     数据用手上这份 invalidPendingCache（后台已拉过），不再额外请求任何东西。 */
  const pending = (invalidPendingCache || []).filter(it =>
    it && it.id && (Number(it.invalidCount) > 0 || (!('invalidCount' in it) && Number(it.count) > 0))
  );
  const targets = [];
  const seen = Object.create(null);
  for (const it of pending) {
    const id = String(it.id).trim();
    if (!id || seen[id]) continue;
    seen[id] = true;
    targets.push(id);
    if (targets.length >= VERIFY_MAX_IDS) break;
  }

  if (targets.length === 0) {
    showToast('「待处理上报」里没有可体检的 ID');
    return;
  }

  /* 2026-10-24 站主要求：把「批量体检」的确认弹窗弄回来。
     体检本身不改数据，但要发十几个请求、等十几秒 ——
     先说清楚「拿哪些 ID、大概多久、不会动数据」，比闷头跑好。 */
  const ok = await showConfirm(
    '复检待处理上报里的 ID',
    '将拿「🚫 待处理上报」这一栏里的 ' + targets.length + ' 个 ID 再去问一次 Roblox「还在不在」。\n\n' +
    '这栏里本来就是**自动审核没结论**的；明确无效的会自动下架（可在「已下架」恢复），' +
    '查不出的继续留着。\n' +
    '预计 ' + Math.ceil(targets.length / VERIFY_CHUNK) + ' 次请求，大约要等十几秒。\n\n' +
    '（只管这一栏的待处理上报，不动 D1 歌曲、不动主数据、不动已下架名单）'
  );
  if (!ok) return;

  const invalid = [];
  const counts = { valid: 0, invalid: 0, unknown: 0 };
  let failed = 0;
  const total = targets.length;

  for (let i = 0; i < total; i += VERIFY_CHUNK) {
    const chunk = targets.slice(i, i + VERIFY_CHUNK);
    setBtn('⏳ 体检中 ' + Math.min(i + chunk.length, total) + '/' + total + '（无效 ' + invalid.length + '）', true);
    try {
      const res = await fetch(VERIFY_API + '?ids=' + encodeURIComponent(chunk.join(',')), {
        credentials: 'include',
        cache: 'no-store'
      });
      const data = await res.json().catch(() => null);
      if (!data || data.ok !== true || !Array.isArray(data.data)) { failed++; continue; }
      data.data.forEach(row => {
        const st = row && row.status;
        if (st === 'invalid') { counts.invalid++; invalid.push(String(row.id)); }
        else if (st === 'valid') counts.valid++;
        else counts.unknown++;
      });
    } catch (err) {
      failed++;
    }
  }

  setBtn('🔍 复检待处理', false);

  if (invalid.length === 0) {
    showToast('✅ 体检完了：待处理里这 ' + total + ' 个 ID 没发现明确无效的' +
      '（存在 ' + counts.valid + ' / 查不出 ' + counts.unknown +
      (failed ? ' / ' + failed + ' 批请求失败' : '') + '）');
    return;
  }

  const preview = invalid.slice(0, 10).join('、') + (invalid.length > 10 ? ' …' : '');
  /* 2026-10-24 站主要求：不弹确认。但**体检统计不能丢** —— 用 toast 把结果说清楚，
     然后直接把「无效」那几个下架（下架可恢复，风险低）。 */
  const summary = '共 ' + total + ' 个：存在 ' + counts.valid +
    ' / 取不到音频 ' + invalid.length + ' / 查不出 ' + counts.unknown +
    (failed ? '（' + failed + ' 批失败，重试会更准）' : '');
  if (invalid.length === 0) {
    showToast('体检完成：' + summary + '，没有要下架的');
    return;
  }
  showToast('体检完成：' + summary + ' → 自动下架那 ' + invalid.length + ' 个（可恢复）');

  await handleInvalidAction(invalid, 'remove');
}

/* 调 /api/invalid/handle 干一件事。ids：要处理的音乐 ID。
   2026-10-26 站主定死语义（原本文案/状态是反的）：
     remove         确认无效并下架 → 上报者隔离区「✅ 反馈成功」
     delete-records 无效反馈（乱报）→ 上报者隔离区「❌ 无效反馈」
     fix-info       信息出错已改好   → 上报者隔离区「✅ 反馈成功」
     restore        恢复上架
   type 只对 delete-records 有意义（'invalid' / 'info'，见 confirmInvalidDelete）。 */
async function handleInvalidAction(ids, action, type) {
  const body = { action: action };
  body.ids = (ids || []).filter(Boolean);
  if (action === 'delete-records' && type) body.type = type;

  try {
    const res = await fetch('/api/invalid/handle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }

    if (!data || data.ok !== true) {
      showToast('操作失败：' + ((data && data.error) || ('HTTP ' + res.status)));
      return false;
    }

    let tip;
    if (action === 'remove') tip = '✅ 已下架 ' + body.ids.length + ' 个 ID · 上报者会看到「反馈成功」';
    else if (action === 'delete-records') tip = '❌ 已标记 ' + body.ids.length + ' 条为「无效反馈」（ID 保留）';
    else if (action === 'fix-info') tip = '✅ 信息已保存 · 上报者会看到「反馈成功」';
    else tip = '♻️ 已恢复 ' + body.ids.length + ' 个 ID';
    showToast(tip);

    /* 下架会顺手删掉 D1 里同 ID 的歌（契约 3.4 第 2 步），所以歌曲列表和统计跟着刷新；
       其余动作只影响本面板，重拉一次把统计卡和列表对上就行 */
    if (action === 'remove') {
      loadSongs();
      loadRobloxStats();
    }
    await loadInvalid();
    return true;
  } catch (err) {
    showToast('网络异常，操作没生效');
    return false;
  }
}

/* 导出「已下架」列表：格式跟 data/admin_quarantine.json 完全一致（[{id, name, category}]），
   拿到直接覆盖那个文件即可。D1 里还多存了 source / quarantinedAt，
   但静态快照那份文件没有这两个字段，所以导出时按静态文件的格式来。 */
async function handleExportRemoved() {
  let list = invalidRemovedCache;

  try {
    const res = await fetch('/api/quarantine/list?t=' + Date.now(), { credentials: 'include' });
    const data = await res.json();
    if (data && data.ok !== false && Array.isArray(data.data)) {
      list = data.data;
    } else if (!list.length) {
      showToast('导出失败：已下架列表拿不到');
      return;
    }
  } catch (err) {
    /* 拉不到就用手上这份缓存（列表正在显示的那份），别让站主白点一下 */
    if (!list.length) { showToast('网络异常，导出失败'); return; }
  }

  const out = list.map(it => ({
    id: it.id,
    name: (it && it.name) || '未知歌名',
    category: (it && it.category) || '未分类'
  })).filter(it => it.id);

  if (!out.length) { showToast('已下架列表是空的，没什么可导出的'); return; }
  downloadJson('admin_quarantine-' + exportStamp() + '.json', out);
  showToast('📤 已导出 ' + out.length + ' 条已下架记录（格式同 data/admin_quarantine.json）');
}

/* 面板上的按钮 / 三段切换一次性挂好（初始化时调一次） */
function bindInvalidPanel() {
  const segTabs = document.getElementById('invalidSegTabs');
  if (!segTabs) return;   /* 面板不在页面上就什么都不绑 */

  /* 三段切换：显隐交给 admin.html 里那套通用的 data-subpanel 逻辑，
     这里只记下「现在在哪一段」，再把这一段重画一遍（数据早在缓存里了） */
  segTabs.querySelectorAll(':scope > .subtab').forEach(btn => {
    btn.addEventListener('click', () => {
      invalidSeg = btn.dataset.seg || 'pending';
      renderInvalidSegment();
    });
  });

  const pickAll = document.getElementById('invalidPickAll');
  if (pickAll) pickAll.onclick = () => {
    const box = document.getElementById('invalidPendingList');
    if (box) box.querySelectorAll('.invalid-pick-cb').forEach(cb => { cb.checked = true; });
    updateInvalidPickInfo();
  };

  const pickNone = document.getElementById('invalidPickNone');
  if (pickNone) pickNone.onclick = () => {
    const box = document.getElementById('invalidPendingList');
    if (box) box.querySelectorAll('.invalid-pick-cb').forEach(cb => { cb.checked = false; });
    updateInvalidPickInfo();
  };

  const batchRemove = document.getElementById('invalidBatchRemove');
  /* 2026-10-24 站主要求：「❌ 批量拒绝」= 批量把上报标记为无效反馈（ID 本身没问题）。
     【回退办法】删掉这两行。 */
  const batchReject = document.getElementById('invalidBatchReject');
  if (batchReject) batchReject.onclick = () => confirmInvalidDelete(pickedInvalidIds(), 'invalid');
  if (batchRemove) batchRemove.onclick = () => confirmInvalidRemove(pickedInvalidIds());

  /* 2026-10-07：「🙈 批量忽略」改成批量处理（元素 id 没变，省得动样式）；
     2026-10-17：文案再改成「✅ 批量标记已审核」，跟行为（软删 noted）对齐 */
  /* 2026-10-17 站主要求：那颗「批量删除记录」按钮**整颗不要了** —— DOM 与 CSS 都删了，
     这里的绑定也一并移除（留着就是查不到元素的死代码）；单条处理仍走每行那颗「🗑️ 删除记录」。
     为什么没顺手删 confirmInvalidDelete() / pickedInvalidIds()：前者还被「✏️ 信息出错管理」
     每行的按钮用着，后者还被「全选本页 / 取消全选 / updateInvalidPickInfo」用着，都不是它专属。
     【回退办法】admin.html 加回 <button class="btn-batch-ignore" id="invalidBatchIgnore">…</button>
     并在这里补回一行 onclick = () => confirmInvalidDelete(pickedInvalidIds())。 */



  /* 2026-10-07：「🧹 清空已忽略」那颗按钮连同那一段一起删了 */

  /* ➕ 手动下架 ID（2026-10-05）：已下架段那颗按钮 + 极简弹窗 */
  const manualBtn = document.getElementById('manualRemoveBtn');
  if (manualBtn) manualBtn.onclick = openManualRemoveModal;
  /* 🔍 复检（2026-11-21 起是人工兜底）：自动审核没结论的会留在待处理，这里可再问一遍 Roblox */
  const scanBtn = document.getElementById('scanValidityBtn');
  if (scanBtn) scanBtn.onclick = scanSongsValidity;
  const cancelManual = document.getElementById('cancelManualRemove');
  if (cancelManual) cancelManual.onclick = () => closeModal('manualRemoveModal');
  const confirmManual = document.getElementById('confirmManualRemove');
  if (confirmManual) confirmManual.onclick = handleManualRemove;

  const refreshBtn = document.getElementById('refreshInvalidBtn');
  if (refreshBtn) refreshBtn.onclick = async () => {
    refreshBtn.disabled = true;
    refreshBtn.textContent = '⏳ 刷新中...';
    await loadInvalid();
    refreshBtn.disabled = false;
    refreshBtn.textContent = '🔄 刷新';
    showToast('✅ 已刷新');
  };

  /* ✏️ 修改信息弹窗（2026-10-17 新增）：取消 / 保存两颗按钮在这里挂一次。
     列表里的「✏️ 修改信息」按钮是每次重绘后各自绑的（见 renderInvalidInfo）。 */
  const cancelInfoEdit = document.getElementById('cancelInfoEdit');
  if (cancelInfoEdit) cancelInfoEdit.onclick = () => closeModal('infoEditModal');
  const confirmInfoEdit = document.getElementById('confirmInfoEdit');
  if (confirmInfoEdit) confirmInfoEdit.onclick = handleInfoEdit;

  /* ✏️ 信息出错管理那一栏（2026-10-07）：刷新 + 它自己的搜索框 */
  const refreshInfo = document.getElementById('refreshInfoBtn');
  if (refreshInfo) refreshInfo.onclick = async () => {
    refreshInfo.disabled = true;
    refreshInfo.textContent = '⏳ 刷新中...';
    await loadInvalid();
    refreshInfo.disabled = false;
    refreshInfo.textContent = '🔄 刷新';
    showToast('✅ 已刷新信息出错');
  };
  const infoSearchInput = document.getElementById('invalidInfoSearch');
  if (infoSearchInput) {
    const applyInfo = debounce(() => {
      invalidInfoSearch = infoSearchInput.value || '';
      invalidInfoPage = 1;
      renderInvalidInfo();
    }, 150);
    infoSearchInput.addEventListener('input', applyInfo);
    infoSearchInput.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      infoSearchInput.value = '';
      invalidInfoSearch = '';
      invalidInfoPage = 1;
      renderInvalidInfo();
    });
  }

  const exportBtn = document.getElementById('exportInvalidBtn');
  if (exportBtn) exportBtn.onclick = handleExportRemoved;

  /* 两段各自的搜索框（2026-10-05 站主要求；2026-10-07「已忽略」下线后只剩两段）：
     只过滤自己那一段，输入停 150ms 再重画，页码回到第 1 页
     （否则搜到第 3 页的旧页码会显示成空）。 */
  ['pending', 'removed'].forEach(seg => {
    const input = document.getElementById('invalid' + seg.charAt(0).toUpperCase() + seg.slice(1) + 'Search');
    if (!input) return;
    const apply = debounce(() => {
      invalidSearch[seg] = input.value || '';
      if (seg === 'pending') { invalidPendingPage = 1; renderInvalidPending(); }
      else { invalidRemovedPage = 1; renderInvalidRemoved(); }
    }, 150);
    input.addEventListener('input', apply);
    /* ESC 一键清空（跟宝库页搜索框一个手感） */
    input.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      input.value = '';
      invalidSearch[seg] = '';
      if (seg === 'pending') { invalidPendingPage = 1; renderInvalidPending(); }
      else { invalidRemovedPage = 1; renderInvalidRemoved(); }
    });
  });
}
/* ============================================================
   歌曲管理（D1）
   ------------------------------------------------------------
   2026-10-01：
     · 标题后面的数字徽章（songCount）已删掉，条数写在统计卡「D1 歌曲数量」里；
     · 列表按「100 组/页」分页（跟宝库页一样），所以要先把整份数据存下来
       （songCache），只渲染当前这一页。
   ============================================================ */
let songCache = [];
let songPage = 1;

async function loadSongs() {
  const container = document.getElementById('songList');
  const pager = document.getElementById('songPager');
  container.innerHTML = '<div class="loading">加载中...</div>';

  try {
    const res = await fetch('/api/songs/list?t=' + Date.now());
    if (!res.ok) {
      container.innerHTML = '<div class="empty-state">加载失败（HTTP ' + res.status + '）· 登录可能已过期，请重新登录</div>';
      if (pager) pager.hidden = true;
      return;
    }
    const data = await res.json();
    if (data && data.ok === false) {
      container.innerHTML = '<div class="empty-state">加载失败：' + escapeHtml(data.error || '未知错误') + '</div>';
      if (pager) pager.hidden = true;
      return;
    }

    let list = [];
    if (data.ok && Array.isArray(data.data)) {
      list = data.data;
    }
    /* 2026-10-17：D1 里的歌可能有空分类（老数据）→ 统一显示成「🧩 玩家提供」 */
    list.forEach(it => { if (it) it.category = normalizeSongCategory(it.category); });
    setStatText('statD1Songs', list.length);
    songCache = list;
    renderSongPage();
  } catch (err) {
    container.innerHTML = '<div class="empty-state">加载失败</div>';
    if (pager) pager.hidden = true;
  }
}

/* 2026-10-05 站主要求：歌曲管理也要能搜。
   匹配 ID / 歌名 / 分类（忽略大小写），只影响这一页的显示，不动 D1 数据；分页基于过滤后的结果。 */
let songSearch = '';

function filterSongList(list) {
  const kw = String(songSearch || '').trim().toLowerCase();
  if (!kw) return list;
  return list.filter(it => (
    String(it.id || '').toLowerCase().indexOf(kw) !== -1 ||
    String(it.name || '').toLowerCase().indexOf(kw) !== -1 ||
    String(it.category || '').toLowerCase().indexOf(kw) !== -1
  ));
}

/* ============================================================
   📥 玩家投稿（2026-10-07 站主要求）
   ------------------------------------------------------------
   宝库页「➕ 添加歌曲ID」投上来的 ID 落在 D1 的 song_submissions（待审核），
   站长在这一块审核：点「✅ 通过」→ 写进 songs_extra（宝库立刻能搜到）并删掉投稿行；
   点「🗑️ 不要」→ 只删投稿行。
   接口：GET /api/songs/submissions（列表）/ POST 同地址 { action:'approve'|'delete', ids }。
   ============================================================ */
let submissionCache = [];
let submissionPage = 1;

async function loadSubmissions() {
  const container = document.getElementById('submissionList');
  if (!container) return;
  container.innerHTML = '<div class="loading">加载中...</div>';

  try {
    const res = await fetch('/api/songs/submissions?t=' + Date.now(), { credentials: 'include' });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.ok !== true || !Array.isArray(data.data)) {
      container.innerHTML = '<div class="empty-state">加载失败' +
        (res.ok ? '：' + escapeHtml((data && data.error) || '返回格式不对') : '（HTTP ' + res.status + '）') + '</div>';
      const pager = document.getElementById('submissionPager');
      if (pager) pager.hidden = true;
      return;
    }
    submissionCache = data.data.map(it => ({
      id: String((it && it.musicId) || ''),
      name: String((it && it.name) || '') || '（玩家没填歌名）',
      category: normalizeSongCategory(it && it.category),
      count: Number(it && it.count) || 0,
      lastAt: (it && it.lastAt) || ''
    })).filter(it => it.id);
    renderSubmissionPage();
  } catch (err) {
    container.innerHTML = '<div class="empty-state">加载失败，请检查网络</div>';
  }
}

function renderSubmissionPage() {
  const container = document.getElementById('submissionList');
  const pager = document.getElementById('submissionPager');
  if (!container) return;

  const total = submissionCache.length;
  submissionPage = clampPage(submissionPage, total);

  if (total === 0) {
    container.innerHTML = '<div class="empty-state">还没有玩家投稿。' +
      '（宝库页那颗「➕ 添加歌曲ID」投上来的会出现在这里）</div>';
    if (pager) pager.hidden = true;
    return;
  }

  const start = (submissionPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = submissionCache.slice(start, start + ADMIN_PAGE_SIZE);

  container.innerHTML = '';
  pageItems.forEach(item => {
    const el = document.createElement('div');
    el.className = 'list-item';
    el.innerHTML = `
      <div class="row1">
        <span class="name">${escapeHtml(item.name)}</span>
        <span>
          <span class="type-tag">${escapeHtml(item.category)}</span>
          <span class="type-tag green">📥 玩家投稿${item.count > 1 ? ' ' + item.count + ' 次' : ''}</span>
        </span>
      </div>
      <!-- 2026-10-26 站主要求：投稿只有「ID + 歌名 + 玩家提供」，说明/歌曲类型两栏已删除。 -->
      <div class="meta">
        🆔 <span class="invalid-id">${escapeHtml(item.id)}</span>${adminIdActions(item.id)}
        ${item.lastAt ? ' · <span title="北京时间">🕒 ' + escapeHtml(adminTime(item.lastAt)) + '</span>' : ''}
      </div>
      <div class="actions">
        <button class="btn-submission-approve" data-id="${escapeHtml(item.id)}">✅ 通过（加进 D1）</button>
        <button class="btn-submission-delete" data-id="${escapeHtml(item.id)}">🗑️ 不要</button>
      </div>
    `;
    container.appendChild(el);
  });

  container.querySelectorAll('.btn-submission-approve').forEach(btn => {
    btn.addEventListener('click', () => handleSubmissionAction([btn.dataset.id], 'approve'));
  });
  container.querySelectorAll('.btn-submission-delete').forEach(btn => {
    btn.addEventListener('click', () => handleSubmissionAction([btn.dataset.id], 'delete'));
  });

  renderAdminPager(pager, total, submissionPage, '首', (p) => {
    submissionPage = p;
    renderSubmissionPage();
    scrollListIntoView(container);
  });
}

async function handleSubmissionAction(ids, action) {
  const list = (ids || []).filter(Boolean);
  if (list.length === 0) { showToast('没有要处理的投稿'); return; }

  try {
    const res = await fetch('/api/songs/submissions', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ids: list })
    });
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true) {
      showToast('操作失败：' + ((data && data.error) || ('HTTP ' + res.status)));
      return;
    }
    showToast(action === 'approve'
      ? '✅ 已通过 ' + list.length + ' 首，已进 D1 歌曲列表'
      : '🗑️ 已丢掉 ' + list.length + ' 条投稿');
    /* 通过之后 D1 歌曲列表和统计都变了，一起刷新 */
    if (action === 'approve') loadSongs();
    loadSubmissions();
  } catch (err) {
    showToast('网络异常，操作没生效');
  }
}

/* 只画当前这一页（每页 100 条） */
function renderSongPage() {
  const container = document.getElementById('songList');
  const pager = document.getElementById('songPager');
  if (!container) return;

  const all = songCache;
  const list = filterSongList(all);
  const total = list.length;

  songPage = clampPage(songPage, total);

  /* 搜索框右边那句「匹配 N 条 / 共 M 条」 */
  const infoEl = document.getElementById('songSearchInfo');
  if (infoEl) {
    infoEl.textContent = String(songSearch || '').trim()
      ? '匹配 ' + total.toLocaleString('en-US') + ' 条 / 共 ' + all.length.toLocaleString('en-US') + ' 条'
      : '';
  }

  if (total === 0) {
    container.innerHTML = String(songSearch || '').trim()
      ? '<div class="empty-state">没有匹配「' + escapeHtml(songSearch.trim()) + '」的歌曲。<br>换个关键词试试，或清空搜索框。</div>'
      : '<div class="empty-state">D1 里还没有歌曲</div>';
    if (pager) pager.hidden = true;
    return;
  }

  const start = (songPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = list.slice(start, start + ADMIN_PAGE_SIZE);

  container.innerHTML = '';
  pageItems.forEach(item => {
    const el = document.createElement('div');
    el.className = 'list-item';
    el.innerHTML = `
      <div class="row1">
        <span class="name">${escapeHtml(item.name)}</span>
        <span class="type-tag">${escapeHtml(item.category)}</span>
      </div>
      <div class="meta">
        🆔 ${escapeHtml(item.id)}${adminIdActions(item.id)}
        · 📌 lineIndex: ${escapeHtml(String(item.lineIndex || 0))}
      </div>
      <div class="actions">
        <button class="btn-delete" data-id="${escapeHtml(item.id)}">🗑️ 删除</button>
      </div>
    `;
    container.appendChild(el);
  });

  container.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteSong(btn.dataset.id));
  });

  renderAdminPager(pager, total, songPage, '条', (p) => {
    songPage = p;
    renderSongPage();
    scrollListIntoView(container);
  });
}

/* 2026-09-29：这里原来有「➕ 添加歌曲」弹窗的三个函数
   （openAddSongModal / resetSongForm / handleAddSong）。
   用户要求去掉那个按钮，弹窗 HTML 和这三个函数一起删了。
   注意：addSongToServer() 还留着 —— 「📥 导入」和它共用同一个 /api/songs/add。 */

/* 2026-10-17 站主要求：认不出分类时统一记「🧩 玩家提供」（不要「未分类」这种像半成品的字眼）。
   必须与前端 roblox_music.html 的 CAT_PLAYER_PROVIDED、functions/api/songs/submit.js、
   functions/api/songs/submissions.js 三处字面量一致。
   注意：只用于**歌曲**（D1 歌曲管理 / 玩家投稿）；已下架、无效上报那几处仍保留「未分类」，
   那是「这条上报没填分类」的意思，跟歌曲分类不是一回事。 */
const CATEGORY_PLAYER_PROVIDED = '🧩 玩家提供';

function normalizeSongCategory(raw) {
  const c = String(raw || '').trim();
  if (!c || c === '未分类' || c === '未完成') return CATEGORY_PLAYER_PROVIDED;
  return c;
}

/* 调后端 /api/songs/add（批量导入都用它） */
async function addSongToServer({ musicId, name, category }) {
  try {
    const res = await fetch('/api/songs/add', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ musicId, name, category })
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: 'network' };
  }
}

/* 删除单曲 */
async function deleteSong(musicId) {
  const confirmed = await showConfirm(
    '删除歌曲',
    `确定从 D1 删除 ID ${musicId} 吗？\n\n（不会影响 roblox_music.json 里的数据）`
  );
  if (!confirmed) return;

  try {
    const res = await fetch('/api/songs/delete', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: musicId })
    });
    const data = await res.json();
    if (data.ok) {
      showToast('🗑️ 已删除');
      loadSongs();
      loadRobloxStats();
    } else {
      showToast('删除失败');
    }
  } catch (err) {
    showToast('网络异常');
  }
}

/* 清空 D1 歌曲 */
async function handleClearSongs() {
  const confirmed = await showConfirm(
    '清空歌曲',
    '确定清空 D1 里的所有歌曲吗？\n\n（不会影响 roblox_music.json 里的数据）\n\n建议先导出，再清空。'
  );
  if (!confirmed) return;

  try {
    const res = await fetch('/api/songs/clear', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: 'DELETE_ALL' })
    });
    const data = await res.json();
    if (data.ok) {
      showToast(`🧹 已清空 ${data.deleted || 0} 条`);
      loadSongs();
      loadRobloxStats();
    } else {
      showToast('清空失败');
    }
  } catch (err) {
    showToast('网络异常');
  }
}

/* ============================================================
   📤 导出（2026-09-29 用户要求：「卡片管理」和「鸣谢名单」都要一键导出）
   ------------------------------------------------------------
   导出的就是站点实际读的那份静态文件的格式，拿到即可直接用 / 直接替换：
     · 歌曲     → data/roblox_music.json   [{id, name, category, lineIndex}]
     · 赞助者   → data/sponsors.json       [{name, amount, message}]
     · 鸣谢名单 → data/thanks.json         [{category, people:[{name, platform, message}]}]
   ============================================================ */
function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/* 歌曲：后端已经把字段整理成 roblox_music.json 的格式了，直接落盘 */
async function handleExportSongs() {
  try {
    const res = await fetch('/api/songs/export?t=' + Date.now(), { credentials: 'include' });
    const data = await res.json();
    if (!data || data.ok === false) {
      showToast('导出失败：' + ((data && data.error) || ('HTTP ' + res.status)));
      return;
    }
    const list = Array.isArray(data.data) ? data.data : [];
    if (!list.length) { showToast('D1 里还没有歌曲，没什么可导出的'); return; }
    downloadJson(`roblox_music-${exportStamp()}.json`, list);
    showToast(`📤 已导出 ${list.length} 首（格式同 data/roblox_music.json）`);
  } catch (err) {
    showToast('网络异常，导出失败');
  }
}

/* 鸣谢名单：排除「👑 赞助者」和「🚫 已删除赞助者」那两组
   （前者有自己单独的导出，后者是底档删除用的隐藏标记，都不是鸣谢内容），
   字段对齐 data/thanks.json。
   2026-10-05：加 scope 参数 —— 'roblox' 只导 Roblox 那一栏、'players' 只导「🙏 玩家感谢」那栏
   （两栏的导出按钮各导各的；不传就按 Roblox 那一栏，兼容老调用）。 */
async function handleExportThanks(scope) {
  const wantPlayer = scope === 'players';
  try {
    const res = await fetch('/api/thanks?t=' + Date.now(), { credentials: 'include' });
    const data = await res.json();
    if (data && data.ok === false) { showToast('导出失败：' + (data.error || '未知错误')); return; }
    if (!Array.isArray(data)) { showToast('暂无鸣谢可导出'); return; }
    const groups = data
      .filter((cat) => cat && cat.category !== SPONSOR_CATEGORY && cat.category !== SPONSOR_HIDDEN_CATEGORY)
      .filter((cat) => isPlayerThanksCategory(cat.category) === wantPlayer)
      .map((cat) => ({
        category: cat.category,
        people: (cat.people || []).map((p) => ({
          name: p.name || '',
          platform: p.platform || '',
          message: p.message || ''
        }))
      }));
    const total = groups.reduce((n, g) => n + g.people.length, 0);
    if (!total) { showToast(wantPlayer ? '暂无玩家感谢可导出' : '暂无鸣谢可导出'); return; }
    downloadJson(`thanks-${wantPlayer ? 'players-' : ''}${exportStamp()}.json`, groups);
    showToast(`📤 已导出 ${total} 条${wantPlayer ? '玩家感谢' : '鸣谢'}（格式同 data/thanks.json）`);
  } catch (err) {
    showToast('网络异常，导出失败');
  }
}

/* 赞助者：导出 D1 里现有的赞助者（金额统一落在 amount 字段）。
   2026-10-01 晚：赞助者只在 D1 里管，导出的就是这一份 ——
   拿到可以直接覆盖 data/sponsors.json 当存档（页面已经不读那个文件了）。 */
async function handleExportSponsors() {
  try {
    const res = await fetch('/api/thanks?t=' + Date.now(), { credentials: 'include' });
    const data = await res.json();
    if (!Array.isArray(data)) { showToast('导出失败：名单拿不到'); return; }

    const cat = data.find((c) => c && c.category === SPONSOR_CATEGORY);
    const d1People = (cat && Array.isArray(cat.people)) ? cat.people : [];

    const list = d1People.map((p) => ({
      name: p.name || '',
      /* 2026-10-05：导出的金额也统一两位小数（站主要求「关于金额的都弄成小数点后两位」） */
      amount: adminMoney(String(p.amount === undefined || p.amount === null || p.amount === '' ? (p.platform || '') : p.amount)),
      message: p.message || ''
    }));
    if (!list.length) { showToast('暂无赞助者可导出'); return; }
    downloadJson(`sponsors-${exportStamp()}.json`, list);
    showToast(`📤 已导出 ${list.length} 条赞助者（格式同 data/sponsors.json）`);
  } catch (err) {
    showToast('网络异常，导出失败');
  }
}

/* 2026-09-29：上面三个导出对应的按钮由文件开头的绑定区统一挂钩；
   后端 /api/songs/export 一直是好的，之前只是按钮被拿掉过（现在是四颗：歌曲 / 鸣谢 /
   赞助者 / 已下架。「已下架」那颗归「🚫 无效音乐ID管理」，见上面 handleExportRemoved）。 */

/* ============================================================
   ❤️ 鸣谢名单（后台「🎮 Roblox ID 宝库」子面板；赞助者见下面单独一节）
   ============================================================ */
/* 2026-10-01 站主要求：宝库鸣谢上面的统计改成「那 3 个类别」——
   每个类别一张卡，显示这个类别有几个人。卡片按 D1 里实际的类别动态生成，
   以后加 / 删类别会自动跟着变，不用改代码。 */
function renderThanksStats(groups, gridId) {
  const box = document.getElementById(gridId || 'thanksStatGrid');
  if (!box) return;

  box.innerHTML = '';
  const list = (Array.isArray(groups) ? groups : []).filter(cat => cat);

  if (list.length === 0) {
    const card = document.createElement('div');
    card.className = 'stat-card';
    card.innerHTML = '<div class="num">0</div><div class="label">还没有类别</div>';
    box.appendChild(card);
    return;
  }

  list.forEach(cat => {
    const card = document.createElement('div');
    card.className = 'stat-card';
    card.innerHTML = '<div class="num">' + Number((cat.people || []).length) + '</div>' +
      '<div class="label">' + escapeHtml(cat.category) + '</div>';
    box.appendChild(card);
  });
}

async function loadThanks() {
  const container = document.getElementById('thanksList');
  /* 2026-10-01：标题后面的数字徽章（thanksCount）已删掉，
     统计改成上面那排「每个类别一张卡」（见 renderThanksStats） */
  container.innerHTML = '<div class="loading">加载中...</div>';

  try {
    const res = await fetch('/api/thanks?t=' + Date.now());
    if (!res.ok) {
      container.innerHTML = '<div class="empty-state">加载失败（HTTP ' + res.status + '）· 登录可能已过期，请重新登录</div>';
      renderThanksStats(null);
      return;
    }
    const data = await res.json();
    if (data && data.ok === false) {
      container.innerHTML = '<div class="empty-state">加载失败：' + escapeHtml(data.error || '未知错误') + '</div>';
      renderThanksStats(null);
      return;
    }

    if (!Array.isArray(data)) {
      container.innerHTML = '<div class="empty-state">暂无鸣谢</div>';
      renderThanksStats([]);
      return;
    }

    /* 2026-09-29 用户要求：这一栏是「🎮 Roblox ID 宝库」的鸣谢名单，
       「👑 赞助者」有自己单独的子面板，不能在这里再出现一遍
       （前端鸣谢页 thanks.html 早就跳过它了，后台这栏之前漏了过滤）。
       2026-10-01 又排除掉「🚫 已删除赞助者」——那是白天那版删除用过、
       现在已经废掉的隐藏标记类别，万一 D1 里还剩着，不许混进这份名单。
       注意这两个字符串都是数据口径，别改。
       2026-10-05：再按「归属」拆成两份 —— 属于「🙏 玩家感谢」的类别进新子面板，
       剩下的留在这一栏（规则见 isPlayerThanksCategory，跟 thanks.html 一模一样）。 */
    const groups = data.filter(cat => cat && cat.category !== SPONSOR_CATEGORY && cat.category !== SPONSOR_HIDDEN_CATEGORY);
    const playerGroups = groups.filter(cat => isPlayerThanksCategory(cat.category));
    const robloxGroups = groups.filter(cat => !isPlayerThanksCategory(cat.category));

    /* 2026-10-04：把已有的类别（含管理员自建的）补进「添加鸣谢」的类别下拉，
       下次再添加同类鸣谢时直接选就行。两份都要补（下拉按栏过滤显示，见 applyThanksDropdownForPanel）。 */
    if (typeof window.syncThanksCategoryOptions === 'function') window.syncThanksCategoryOptions(groups);

    /* 统计卡：只算真的有人在那儿的类别，跟各自列表口径一致 */
    renderThanksStats(robloxGroups.filter(cat => (cat.people || []).length > 0), 'thanksStatGrid');
    renderThanksStats(playerGroups.filter(cat => (cat.people || []).length > 0), 'playerThanksStatGrid');

    /* 平铺成「一行一个人」，好按 100 人一页翻（类别名跟着每个人走） */
    thanksCache = [];
    robloxGroups.forEach(cat => {
      (cat.people || []).forEach(person => thanksCache.push({ category: cat.category, person }));
    });
    renderThanksPage();

    playerThanksCache = [];
    playerGroups.forEach(cat => {
      (cat.people || []).forEach(person => playerThanksCache.push({ category: cat.category, person }));
    });
    renderPlayerThanksPage();
  } catch (err) {
    container.innerHTML = '<div class="empty-state">加载失败</div>';
    const pager = document.getElementById('thanksPager');
    if (pager) pager.hidden = true;
    const pager2 = document.getElementById('playersPager');
    if (pager2) pager2.hidden = true;
  }
}

/* 鸣谢名单：每页 100 人（2026-10-01 站主要求，跟宝库页一样） */
let thanksCache = [];
let thanksPage = 1;
/* 🙏 玩家感谢那一栏的缓存与页码（2026-10-05 新增；跟上面那两份完全分开） */
let playerThanksCache = [];
let playerThanksPage = 1;

/* 两栏共用这一套画法：容器 / 分页器 / 每页 100 人 / 类别标题 / 编辑删除按钮。
   list：该栏的数据；pageKey：'thanks' | 'players'（决定用哪套缓存与页码变量）。 */
function renderThanksListOf(containerId, pagerId, cache, page, onPageChange) {
  const container = document.getElementById(containerId);
  const pager = document.getElementById(pagerId);
  if (!container) return;

  const total = cache.length;

  if (total === 0) {
    container.innerHTML = '<div class="empty-state">暂无鸣谢</div>';
    if (pager) pager.hidden = true;
    return;
  }

  const start = (page - 1) * ADMIN_PAGE_SIZE;
  const pageItems = cache.slice(start, start + ADMIN_PAGE_SIZE);

  container.innerHTML = '';
  let lastCat = '';
  pageItems.forEach(({ category, person }) => {
    /* 类别标题只在换类别时出现一次；翻到第二页时也会先报一下当前是哪个类别 */
    if (category !== lastCat) {
      const title = document.createElement('div');
      title.style.cssText = 'font-weight:700;color:var(--gold);margin:16px 0 8px;font-size:1rem;';
      title.textContent = category;
      container.appendChild(title);
      lastCat = category;
    }

    const el = document.createElement('div');
    el.className = 'list-item';
    el.innerHTML = `
      <div class="row1">
        <span class="name">${escapeHtml(person.name)}</span>
        ${person.platform ? '<span class="type-tag gold">' + escapeHtml(person.platform) + '</span>' : ''}
      </div>
      ${person.message ? '<div class="message">' + escapeHtml(person.message) + '</div>' : ''}
      <div class="actions">
        <button class="btn-edit-thanks" data-id="${escapeHtml(String(person.id))}">✏️ 编辑</button>
        <button class="btn-delete" data-id="${escapeHtml(person.id)}">🗑️ 删除</button>
      </div>
    `;
    container.appendChild(el);

    /* 编辑按钮直接挂在这个人的数据上，不用再回头查一遍（避免同名/同 id 找错） */
    const editBtn = el.querySelector('.btn-edit-thanks');
    if (editBtn) editBtn.addEventListener('click', () => startEditThanks({ category, person }));
  });

  container.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteThanks(Number(btn.dataset.id)));
  });

  renderAdminPager(pager, total, page, '人', (p) => {
    onPageChange(p);
    scrollListIntoView(container);
  });
}

/* 🎮 Roblox ID 宝库那一栏 */
function renderThanksPage() {
  thanksCache = thanksCache || [];
  thanksPage = clampPage(thanksPage, thanksCache.length);
  renderThanksListOf('thanksList', 'thanksPager', thanksCache, thanksPage, (p) => {
    thanksPage = p;
    renderThanksPage();
  });
}

/* 🙏 玩家感谢那一栏（2026-10-05 新增） */
function renderPlayerThanksPage() {
  playerThanksCache = playerThanksCache || [];
  playerThanksPage = clampPage(playerThanksPage, playerThanksCache.length);
  renderThanksListOf('playersList', 'playersPager', playerThanksCache, playerThanksPage, (p) => {
    playerThanksPage = p;
    renderPlayerThanksPage();
  });
}

/* 当前「添加 / 编辑鸣谢」弹窗里选中的类别 = 下拉按钮上显示的那一行。
   空串表示还没选。
   2026-10-05：站主要求删掉「自定义类别」，所以这里不再有「取输入框里的字」那一路 ——
   类别只能来自下拉里已有的项（固定项 + D1 里出现过的类别）。 */
function currentThanksCategory() {
  const selected = document.getElementById('addThanksSelectedCat');
  const text = (selected ? selected.textContent : '').trim();
  return (!text || text === '请选择类别') ? '' : text;
}

/* 正在编辑的鸣谢条目 id；0 = 新增（2026-10-01 站主要求「鸣谢也要能改」） */
let editingThanksId = 0;

/* 点某一行「✏️ 编辑」：复用「添加鸣谢」弹窗，把值填进去（类别用自定义下拉，要手动选中） */
function startEditThanks(entry) {
  const person = entry && entry.person;
  if (!person || !person.id) { showToast('未找到这条记录，刷新后再试'); return; }

  editingThanksId = Number(person.id);
  const category = String(entry.category || '').trim();

  /* 2026-10-05：这一条属于哪一栏（决定下拉里列哪些类别、保存时要不要补 🙏 前缀）。
     从「🙏 玩家感谢」栏点编辑 → scope = players；从 Roblox 栏点 → roblox。 */
  addThanksScope = isPlayerThanksCategory(category) ? 'players' : 'roblox';
  if (typeof window.applyThanksDropdownForPanel === 'function') window.applyThanksDropdownForPanel();

  /* 下拉：把这条记录对应的那一项点亮，并把标题文字换成类别名。
     2026-10-05：站主删掉「自定义类别」后，类别只会来自下拉里已有的项
     （固定项 + D1 里出现过的类别，后者由 syncThanksCategoryOptions 自动补进列表），
     所以正常情况一定能命中；万一没命中（极端时序），标题文字照样设成原类别名，
     保存时 currentThanksCategory() 取的就是它，不会把这条记录的类别弄丢。 */
  const trigger = document.getElementById('addThanksSelectTrigger');
  const dropdown = document.getElementById('addThanksSelectDropdown');
  const selected = document.getElementById('addThanksSelectedCat');
  if (dropdown) {
    dropdown.querySelectorAll('.select-option').forEach(o => {
      const val = String(o.dataset.value || '').trim();
      const hit = val === category || String(o.textContent || '').trim() === category;
      o.classList.toggle('active', hit);
      o.setAttribute('aria-selected', hit ? 'true' : 'false');
    });
  }
  if (selected) selected.textContent = category;
  if (trigger) {
    trigger.classList.add('selected');
    trigger.classList.remove('open');
    trigger.setAttribute('aria-expanded', 'false');
  }
  if (dropdown) dropdown.classList.remove('open');

  document.getElementById('addThanksName').value = person.name || '';
  document.getElementById('addThanksPlatform').value = person.platform || '';
  document.getElementById('addThanksMessage').value = person.message || '';

  /* 2026-10-05：编辑时「网站创新家」照样把「描述由我手写」勾上
     （编辑本来就不会代写，勾上只是让站主一眼看清这一类是手写栏） */
  const manualBox = document.getElementById('addThanksManualNote');
  if (manualBox) {
    manualBox.checked = category === MANUAL_NOTE_CATEGORY;
    manualNoteAuto = false;
  }

  const titleEl = document.querySelector('#addThanksModal h2');
  if (titleEl) titleEl.textContent = '✏️ 编辑鸣谢';
  const okBtn = document.getElementById('confirmAddThanks');
  if (okBtn) okBtn.textContent = '💾 保存修改';

  openModal('addThanksModal');
  showToast('✏️ 正在编辑「' + (person.name || '') + '」，改完点「💾 保存修改」');
}

/* 退出编辑模式（「取消」按钮、提交成功后都走这里） */
function resetThanksForm() {
  editingThanksId = 0;
  const selected = document.getElementById('addThanksSelectedCat');
  if (selected) selected.textContent = '请选择类别';
  const trigger = document.getElementById('addThanksSelectTrigger');
  if (trigger) trigger.classList.remove('selected');
  const dropdown = document.getElementById('addThanksSelectDropdown');
  if (dropdown) {
    dropdown.querySelectorAll('.select-option').forEach(o => {
      o.classList.remove('active');
      o.setAttribute('aria-selected', 'false');
    });
  }
  ['addThanksName', 'addThanksPlatform', 'addThanksMessage'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  /* 2026-10-05 站主要求删掉「自定义类别」→ 原来这里还要收起/清空那个输入框，现已删除 */
  /* 「✍️ 描述由我手写」也回到未勾选（下一次选到网站创新家会自动再勾上） */
  const manualBox = document.getElementById('addThanksManualNote');
  if (manualBox) manualBox.checked = false;
  manualNoteAuto = false;
  const titleEl = document.querySelector('#addThanksModal h2');
  if (titleEl) titleEl.textContent = '➕ 添加鸣谢';
  const okBtn = document.getElementById('confirmAddThanks');
  if (okBtn) okBtn.textContent = '✅ 确认添加';
}

/* 添加 / 保存鸣谢 */
async function handleAddThanks() {
  /* 类别统一从下拉里取（2026-10-05 起没有自定义了，取到的必然是已有类别之一） */
  const category = currentThanksCategory();
  const name = document.getElementById('addThanksName').value.trim();
  const platform = document.getElementById('addThanksPlatform').value.trim();
  const messageEl = document.getElementById('addThanksMessage');

  /* 2026-10-05：勾了「✍️ 描述由我手写」（或类别就是网站创新家）时，
     站主写的东西原样送走 —— 不 trim 内容本身、更不代写；
     只有「整框都是空白」才当成没写（免得往鸣谢页塞一行空白）。 */
  const manualNote = isManualThanksNote();
  let message = manualNote
    ? (messageEl.value.trim() ? messageEl.value : '')
    : messageEl.value.trim();

  if (!category) {
    showToast('请选择类别');
    return;
  }
  /* 长度上限跟服务端一致（30 字） */
  if (category.length > 30) { showToast('类别最多 30 个字'); return; }
  if (!name) { showToast('请填写名字'); return; }
  /* 描述上限跟服务端 functions/api/thanks.js 对齐（200 字） */
  if (message.length > 200) { showToast('描述最多 200 个字'); return; }

  const editingId = editingThanksId;

  /* 描述留空 → 自己写一句（2026-09-29 用户要求；填进去再发，返回列表就能看到）。
     编辑时留空就留空，那是管理员自己的选择；
     手写模式（含网站创新家）一个字都不代写 —— 这是 2026-10-05 站主的硬要求。 */
  let autoWrote = false;
  if (!message && !editingId && !manualNote) {
    message = buildSmartThanksNote(category, name, platform);
    if (message) {
      messageEl.value = message;
      autoWrote = true;
    }
  }

  try {
    const res = await fetch('/api/thanks', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingId
        ? { action: 'update', id: editingId, category, name, platform, message }
        : { action: 'add', category, name, platform, message })
    });
    const data = await res.json();
    if (data.ok) {
      showToast(editingId
        ? '✅ 已保存修改'
        : (autoWrote ? '✅ 已添加（描述留空，已自动代写）' : '✅ 已添加'));
      closeModal('addThanksModal');
      resetThanksForm();
      loadThanks();
    } else {
      showToast((editingId ? '保存失败：' : '添加失败：') + (data.error || '未知错误'));
    }
  } catch (err) {
    showToast('网络异常');
  }
}

/* 删除鸣谢 */
async function deleteThanks(id) {
  if (!id || isNaN(Number(id))) {
    showToast('⚠️ ID 无效，无法删除');
    return;
  }

  const confirmed = await showConfirm('删除鸣谢', '确定要从鸣谢名单中删除这个人吗？');
  if (!confirmed) return;

  try {
    const res = await fetch('/api/thanks', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id: Number(id) })
    });
    const data = await res.json();
    if (data.ok) {
      showToast('🗑️ 已删除');
      loadThanks();
    } else {
      showToast('删除失败');
    }
  } catch (err) {
    showToast('网络异常');
  }
}

/* ============================================================
   👑 赞助者（新「❤️ 鸣谢名单」页里赞助者那一栏）
   ------------------------------------------------------------
   2026-10-01 晚（站主：「删除就是删除了，不要搞什么隐藏」）：
   赞助者**只在 D1 里管** —— 加 / 改 / 删都直接生效，删除就是真删掉。
   仓库里的 data/sponsors.json 保留成一份存档，页面不再读它，
   所以这里也不再需要「同名覆盖」「隐藏标记」那套东西。
   ------------------------------------------------------------
   字段口径（前端 thanks.html 按同一套读，别改名）：
   · 类别固定写死 '👑 赞助者'；
   · 「金额」存 platform 字段（例如 '¥10'），「感谢语」存 message 字段。
   ============================================================ */
const SPONSOR_CATEGORY = '👑 赞助者';

/* 2026-10-01 白天那版「删除」曾用这个类别存隐藏标记。
   现在改了做法（真删），这里只留一个过滤：万一 D1 里还躺着这种老标记，
   不许它混进鸣谢名单里显示。新代码不再往里写东西。 */
const SPONSOR_HIDDEN_CATEGORY = '🚫 已删除赞助者';

/* 金额一律两位小数（2026-10-05 站主要求「把关于金额的相关内容弄到小数点后两位」）：
   列表显示 / 保存入库 / 导出三处都走 common.js 的 normalizeMoneyText ——
   认得出是金额就归一成「¥10.00」（'10'、'¥10'、'10元'、'10.5'、'1,000' 都认）；
   认不出（比如备注写成「一杯奶茶」）就**原样保留**，绝不硬改成 ¥0.00 把原话吃掉。
   common.js 没加载时退回原值，不影响后台其它功能。 */
function adminMoney(text) {
  const raw = String(text === undefined || text === null ? '' : text);
  if (!raw.trim()) return raw;
  if (typeof normalizeMoneyText === 'function') return normalizeMoneyText(raw);
  return raw;
}

/* 后台里显示服务器时间的地方（无效音乐ID管理的「最近上报 / 首次」，已下架那一栏的「下架时间」）
   一律走这个：调 common.js 的 formatBeijingTime() 按**北京时间**显示。
   原因见 js/common.js 里那段说明 —— 库里存的是 UTC（Cloudflare 的 SQLite 跑在 UTC），
   直接显示会整整差 8 小时（2026-10-05 站主指出「上报时间完全不准确」）。 */
function adminTime(text) {
  const raw = String(text === undefined || text === null ? '' : text).trim();
  if (!raw) return '';
  if (typeof formatBeijingTime === 'function') {
    const out = formatBeijingTime(raw, 'short');
    if (out) return out;
  }
  return raw;   /* common.js 没加载时退回原值（宁可显示 UTC，也不要显示空白） */
}

/* ============================================================
   ID 上的「📋 复制 / 🔗 试听」（2026-10-05 站主要求）
   ------------------------------------------------------------
   站主原话：「后台所有跟 ID 有关的，都要有复制和试听功能，这样更快的审核和判断」，
   并连着补了两句：「也包括 D1」「包括 D1 的歌曲管理」——所以覆盖这两处：
     · 🚫 无效音乐ID管理：待处理 / 已忽略 / 已下架 三段（D1 invalid_reports + quarantine_admin）；
     · 🎶 D1 歌曲管理：每一行那一个 ID（D1 songs）。
   行为：复制走 common.js 的 copyText()（自带降级方案，非安全上下文也能用）；
   试听跟前台那颗「🔗 试听」同一个去处 —— Roblox 官方资产页
   create.roblox.com/store/asset/<id>，新标签打开、顺手断掉 opener。
   绑定方式：**事件委托挂在 document 上**（这几个列表每次翻页/刷新都整块重绘，
   按钮上直接绑会重复绑定、也会随 innerHTML 一起丢掉）。
   ============================================================ */
const ROBLOX_ASSET_BASE = 'https://create.roblox.com/store/asset/';

async function adminCopyId(id) {
  const value = String(id === undefined || id === null ? '' : id).trim();
  if (!value) return;
  let ok = false;
  try {
    if (typeof copyText === 'function') ok = await copyText(value);
  } catch (err) {
    ok = false;
  }
  showToast(ok ? ('📋 已复制 ID ' + value) : '⚠️ 复制失败，请手动选中那个 ID 复制');
}

function adminListenId(id) {
  const value = String(id === undefined || id === null ? '' : id).trim();
  if (!value) return;
  const url = ROBLOX_ASSET_BASE + encodeURIComponent(value);
  let win = null;
  try { win = window.open(url, '_blank'); } catch (err) { win = null; }
  if (win) {
    try { win.opener = null; } catch (err) {}
    return;
  }
  /* 被拦截时别静默失败（跟前台 openRobloxAsset 同一套兜底） */
  showToast('⚠️ 新标签页被浏览器拦截，正在当前页打开…');
  setTimeout(() => { window.location.href = url; }, 700);
}

/* 列表里反复用的那一对按钮（data-* 上的值会被委托的 click 处理器读走） */
function adminIdActions(id) {
  const v = escapeHtml(String(id === undefined || id === null ? '' : id));
  return '<span class="id-acts">' +
    '<button type="button" class="id-act" data-admin-copy="' + v + '" title="复制这个 ID">📋 复制</button>' +
    '<button type="button" class="id-act" data-admin-listen="' + v + '" title="在 Roblox 官方页面打开试听（新标签）">🔗 试听</button>' +
    '</span>';
}

/* 一个全局委托就够（脚本只执行一次；列表换页重绘也不受影响） */
document.addEventListener('click', e => {
  const el = e.target && e.target.closest ? e.target.closest('[data-admin-copy], [data-admin-listen]') : null;
  if (!el) return;
  if (el.dataset.adminCopy !== undefined) { adminCopyId(el.dataset.adminCopy); return; }
  if (el.dataset.adminListen !== undefined) { adminListenId(el.dataset.adminListen); }
});

/* D1 那部分的缓存：编辑时按 id 取回原值 */
let sponsorCache = [];

/* 已经拉过一次没有？用来避免来回切标签反复请求 */
let sponsorsLoaded = false;

/* 正在编辑的 D1 记录 id；0 表示「新增」模式 */
let editingSponsorId = 0;

/* 第一次进面板才拉一次；之后靠「🔄 刷新」或增删后自动刷新 */
function ensureSponsors() {
  if (sponsorsLoaded) return;
  loadSponsors();
}

/* 读底档 data/sponsors.json：取不到就返回空数组
   （文件还没建 / 本地直接开文件时会 404，静默跳过，不当成错误刷屏） */
async function fetchSponsorBaseline() {
  try {
    const res = await fetch('data/sponsors.json?t=' + Date.now());
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.sponsors)) return data.sponsors;
    if (data && Array.isArray(data.list)) return data.list;
    if (data && Array.isArray(data.data)) return data.data;
    return [];
  } catch (err) {
    return [];
  }
}

/* 把服务端的英文错误码翻成人话 */
function sponsorErrorText(data, status) {
  const code = (data && (data.error || data.message)) || '';
  if (code === 'too long') return '内容太长（名字 ≤40 / 金额 ≤30 / 感谢语 ≤200）';
  if (code === 'missing fields') return '名字不能为空（类别是固定写死的）';
  if (code === 'unauthorized') return '登录已过期，请重新登录';
  if (code === 'bad origin') return '来源校验没通过，刷新页面再试';
  if (code === 'invalid id') return '这条记录的 ID 不对，刷新后再试';
  if (code) return code;
  return 'HTTP ' + status;
}

async function loadSponsors() {
  sponsorsLoaded = true;

  const container = document.getElementById('sponsorList');
  if (!container) return;
  container.innerHTML = '<div class="loading">加载中...</div>';

  /* 名单只有一处来源：D1 的 thanks 表里 category = '👑 赞助者' 的行。
     （2026-10-01 晚站主：「删除就是删除了，不要搞什么隐藏」——
      仓库底档 data/sponsors.json 不再参与显示，只当存档；
      但切换那天 D1 里一个赞助者都没有，所以要给个「一键把底档搬进 D1」的入口。） */
  let d1People = [];
  let d1Error = '';

  try {
    const res = await fetch('/api/thanks?t=' + Date.now());
    if (!res.ok) {
      d1Error = '加载失败（HTTP ' + res.status + '）· 登录可能已过期，请重新登录';
    } else {
      const data = await res.json();
      if (data && data.ok === false) {
        d1Error = '加载失败：' + escapeHtml(data.error || '未知错误');
      } else if (Array.isArray(data)) {
        const cat = data.find(c => c && c.category === SPONSOR_CATEGORY);
        d1People = (cat && Array.isArray(cat.people)) ? cat.people : [];
      }
    }
  } catch (err) {
    d1Error = '网络异常，名单没加载出来';
  }

  sponsorCache = d1People;
  setStatText('statSponsorTotal', d1People.length);

  sponsorRows = d1People.map(person => ({ item: person }));
  sponsorD1Error = d1Error;
  renderSponsorPage();
}

/* 赞助者：每页 100 人（2026-10-01 站主要求，跟宝库页一样） */
let sponsorRows = [];
let sponsorPage = 1;
let sponsorD1Error = '';

function renderSponsorPage() {
  const container = document.getElementById('sponsorList');
  const pager = document.getElementById('sponsorPager');
  const total = sponsorRows.length;

  sponsorPage = clampPage(sponsorPage, total);

  container.innerHTML = '';

  if (total === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = sponsorD1Error ? '名单加载失败' : '暂无赞助者';
    container.appendChild(empty);
    if (sponsorD1Error) {
      const warn = document.createElement('div');
      warn.className = 'empty-state';
      warn.textContent = '⚠️ ' + sponsorD1Error;
      container.appendChild(warn);
    }
    if (pager) pager.hidden = true;
    return;
  }

  const start = (sponsorPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = sponsorRows.slice(start, start + ADMIN_PAGE_SIZE);

  container.innerHTML = '';
  pageItems.forEach(({ item }) => {
    const person = item || {};
    const el = document.createElement('div');
    el.className = 'list-item';
    el.innerHTML = `
      <div class="row1">
        <span class="name">${escapeHtml(person.name)}</span>
        ${person.platform ? '<span class="type-tag gold">' + escapeHtml(adminMoney(person.platform)) + '</span>' : ''}
      </div>
      ${person.message ? '<div class="message">' + escapeHtml(person.message) + '</div>' : ''}
      <div class="actions">
        <button class="btn-edit-sponsor" data-id="${escapeHtml(String(person.id))}">✏️ 编辑</button>
        <button class="btn-delete" data-id="${escapeHtml(String(person.id))}">🗑️ 删除</button>
      </div>
    `;
    container.appendChild(el);
  });

  container.querySelectorAll('.btn-edit-sponsor').forEach(btn => {
    btn.addEventListener('click', () => startEditSponsor(Number(btn.dataset.id)));
  });
  container.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteSponsor(Number(btn.dataset.id)));
  });

  if (sponsorD1Error) {
    const warn = document.createElement('div');
    warn.className = 'empty-state';
    warn.textContent = '⚠️ ' + sponsorD1Error;
    container.appendChild(warn);
  }

  renderAdminPager(pager, total, sponsorPage, '人', (p) => {
    sponsorPage = p;
    renderSponsorPage();
    scrollListIntoView(container);
  });
}

/* 编辑：打开同一个弹窗、把这一行的值填进去
   （2026-09-26：原来是填回上面那排行内表单，现在统一走弹窗；
    值一律用 .value 赋值，不拼 HTML） */
function startEditSponsor(id) {
  const person = sponsorCache.find(p => Number(p.id) === Number(id));
  if (!person) { showToast('未找到这条记录，刷新后再试'); return; }

  editingSponsorId = Number(id);
  document.getElementById('addSponsorName').value = person.name || '';
  /* 金额统一显示成两位小数（2026-10-05），改不改都行 */
  document.getElementById('addSponsorAmount').value = adminMoney(person.platform || '');
  document.getElementById('addSponsorMessage').value = person.message || '';

  const titleEl = document.getElementById('addSponsorModalTitle');
  if (titleEl) titleEl.textContent = '✏️ 编辑赞助者';
  const okBtn = document.getElementById('confirmAddSponsor');
  if (okBtn) okBtn.textContent = '💾 保存修改';

  openModal('addSponsorModal');
  showToast('✏️ 正在编辑「' + (person.name || '') + '」，改完点「💾 保存修改」');
}

/* 「➕ 添加赞助者」：先退出编辑模式、清空表单，再开弹窗 */
function openAddSponsorModal() {
  resetSponsorForm();
  openModal('addSponsorModal');
}

/* 清空表单 + 退出编辑模式（「取消」按钮和提交成功后都走这里） */
function resetSponsorForm() {
  editingSponsorId = 0;
  ['addSponsorName', 'addSponsorAmount', 'addSponsorMessage'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const titleEl = document.getElementById('addSponsorModalTitle');
  if (titleEl) titleEl.textContent = '➕ 添加赞助者';
  const okBtn = document.getElementById('confirmAddSponsor');
  if (okBtn) { okBtn.textContent = '✅ 确认添加'; okBtn.disabled = false; }
}

/* 添加 / 保存赞助者（2026-10-01 晚：赞助者只在 D1 里管，没有底档那套了）
   ⚠️ 约定：金额写进 platform 字段、感谢语写进 message 字段，类别固定 '👑 赞助者'
   —— 前端 thanks.html 按同一套读，别改成别的字段名。 */
async function handleAddSponsor() {
  const nameEl = document.getElementById('addSponsorName');
  const amountEl = document.getElementById('addSponsorAmount');
  const messageEl = document.getElementById('addSponsorMessage');
  const name = nameEl.value.trim();
  /* 2026-10-05：金额统一归一成两位小数再存（'10' → '¥10.00'），
     并把归一后的值回填到输入框里，让管理员一眼看到最终会存成什么。 */
  const amount = adminMoney(amountEl.value);
  if (amount && amount !== amountEl.value.trim()) amountEl.value = amount;
  let message = messageEl.value.trim();

  /* 长度上限跟服务端 functions/api/thanks.js 对齐（name 40 / platform 30 / message 200） */
  if (!name) { showToast('请填写名字'); nameEl.focus(); return; }
  if (name.length > 40) { showToast('名字最多 40 个字'); return; }
  if (amount.length > 30) { showToast('金额最多 30 个字'); return; }
  if (message.length > 200) { showToast('感谢语最多 200 个字'); return; }

  const editingId = editingSponsorId;

  /* 感谢语留空 → 自己写一句（2026-09-29 用户要求）。
     只在「新增」时代写：编辑时留空就是留空，那是管理员自己的选择。 */
  let autoWrote = false;
  if (!message && !editingId) {
    message = buildSmartSponsorNote(name);
    messageEl.value = message;
    autoWrote = true;
  }

  const btn = document.getElementById('confirmAddSponsor');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch('/api/thanks', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingId
        ? {
            action: 'update', id: editingId, category: SPONSOR_CATEGORY,
            name, platform: amount, message
          }
        : {
            action: 'add', category: SPONSOR_CATEGORY,
            name, platform: amount, message
          })
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }

    if (data && data.ok) {
      showToast(editingId
        ? '✅ 已保存修改'
        : (autoWrote ? '✅ 已添加赞助者（感谢语留空，已自动代写）' : '✅ 已添加赞助者'));
      closeModal('addSponsorModal');
      resetSponsorForm();
      loadSponsors();
    } else {
      showToast((editingId ? '保存失败：' : '添加失败：') + sponsorErrorText(data, res.status));
    }
  } catch (err) {
    showToast('网络异常');
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* 删除赞助者：真删（2026-10-01 晚站主：「删除就是删除了，不要搞什么隐藏」） */
async function deleteSponsor(id) {
  if (!id || isNaN(Number(id))) { showToast('⚠️ ID 无效，无法删除'); return; }

  const person = sponsorCache.find(p => Number(p.id) === Number(id));
  const label = person && person.name ? '「' + person.name + '」' : '这位赞助者';

  const confirmed = await showConfirm('删除赞助者', '确定删除' + label + '吗？\n\n删掉就直接没了（D1 里真删），要去鸣谢页看效果刷新一下就行。');
  if (!confirmed) return;

  try {
    const res = await fetch('/api/thanks', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id: Number(id) })
    });
    const data = await res.json().catch(() => null);
    if (data && data.ok) {
      showToast('🗑️ 已删除');
      if (editingSponsorId === Number(id)) resetSponsorForm();
      loadSponsors();
    } else {
      showToast('删除失败：' + sponsorErrorText(data, res.status));
    }
  } catch (err) {
    showToast('网络异常');
  }
}

/* ============================================================
   📊 数据统计面板
   ------------------------------------------------------------
   数据本来就存在 D1 里（hot_songs 热度表），接口也早就有了，
   只是后台一直没有页面把它们显示出来 —— 这里补上。

   2026-09-26：按用户要求，后台不再展示「🔥 热门 Top 100」排行榜
   （标题 / 说明 / 榜单列表 / 每行的「✕ 清空热度」全部下线），
   也没有了清空热度的入口；只保留
     · 两张汇总卡（有热度的曲目 / 总互动次数）—— 数据仍取自 /api/hot/list，
       所以这个接口还得调用，但不再渲染任何列表。
     · 2026-11-21 起「📱 玩家屏幕尺寸」也下线：尺寸收集已经结束，
       对应 /api/visit/*、visit_sources 表与后台面板全部删除。
   后端 functions/api/hot/* 没动。
   ============================================================ */

let statsLoading = false;

async function loadStatsPanel() {
  if (statsLoading) return;
  statsLoading = true;
  try {
    await loadHotSummary();
  } finally {
    statsLoading = false;
  }
}

/* 「有热度的曲目 / 总互动次数」两张卡：/api/hot/list 返回带 total 的列表，
   这里只取条数与 total 之和，不渲染榜单、也不提供清空入口。 */
async function loadHotSummary() {
  const elHotCount = document.getElementById('statHotCount');
  const elHotTotal = document.getElementById('statHotTotal');
  if (!elHotCount && !elHotTotal) return;

  try {
    const res = await fetch('/api/hot/list?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);

    const data = await res.json();
    if (!data || data.ok !== true || !Array.isArray(data.data)) {
      throw new Error((data && data.error) || 'bad payload');
    }

    const list = data.data;
    const totalInteractions = list.reduce((sum, x) => sum + (Number(x.total) || 0), 0);
    if (elHotCount) elHotCount.textContent = list.length.toLocaleString('en-US');
    if (elHotTotal) elHotTotal.textContent = totalInteractions.toLocaleString('en-US');
  } catch (err) {
    console.error('[stats] hot/list', err);
    if (elHotCount) elHotCount.textContent = '-';
    if (elHotTotal) elHotTotal.textContent = '-';
  }
}

/* 2026-11-21：手机尺寸收集结束，后台「📱 玩家屏幕尺寸」面板与
   /api/visit/stats 调用一并删除；数据统计只剩热度汇总。
   【回退办法】从 git 上一个版本取回本函数与 admin.html 的对应面板。 */

/* 点「刷新」按钮时重新拉一次 */
document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('refreshStatsBtn');
  if (btn) {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = '⏳ 刷新中...';
      await loadStatsPanel();
      btn.disabled = false;
      btn.textContent = '🔄 刷新';
      showToast('✅ 统计已刷新');
    });
  }
});

/* 2026-09-29：这里原来是「博客管理（卡片2 · 玩家交流）」整段 ——
   社区帖子管理 + 拉黑名单 + 隐藏/恢复/误报复位/拉黑/删除 全部随之删除
   （用户要求把玩家社区及其相关内容全部清掉，前端、接口、D1 表都不留）。 */

/* ============================================================
   全局暴露（供 admin.html 内联脚本批量导入使用）
   ============================================================ */
window.loadSongs = loadSongs;
window.loadRobloxStats = loadRobloxStats;
window.addSongToServer = addSongToServer;
window.loadStatsPanel = loadStatsPanel;

/* ============================================================
   2026-11-07 站主要求：建议、反馈两个页面连同接口 / D1 表 / 后台面板全部删除。
   这里原来是「📬 建议 / 反馈收件箱」整套前端逻辑（inboxState / renderInbox /
   inboxAction / loadInbox / 子标签切换 / window.loadInbox），已整段移除。
   接口 functions/api/inbox/* 也一并删除，别再往回加。
   ============================================================ */
window.loadSponsors = loadSponsors;
window.ensureSponsors = ensureSponsors;

/* ============================================================
   ✅ 赞助登记（2026-11-07 新增）
   ------------------------------------------------------------
   爱发电没有订单回调，所以流程只能人工：
     赞助者在 /support 填「昵称 + 订单号 + 档位 + 留言」
       → 这里显示待核对
       → 站主去爱发电核对订单号
       → 点「✅ 确认入账」：后端把这条写进 thanks（类别 👑 赞助者）并标记 confirmed
       → 鸣谢页过一会儿就能看到。
   「🚫 标记无效」只改状态、不上墙；「🗑️ 删除」真删登记行（不动已写进 thanks 的那条）。
   【回退办法】删掉本段 + admin.html 的 #sponsor-reg-panel / #sponsorConfirmModal /
   子标签按钮，并删掉 functions/api/sponsor/ 三个接口与 support.html 即可。
   ============================================================ */

let sponsorRegCache = [];
let editingRegId = 0;

/* 档位显示：custom → 「自定义金额」，其余 → 「¥25.00 档」 */
function regTierLabel(tier) {
  if (!tier || tier === 'custom') return '自定义金额';
  return adminMoney(tier) + ' 档';
}

/* 状态标签 */
function regStatusTag(status) {
  if (status === 'confirmed') return '<span class="type-tag gold">✅ 已入账</span>';
  if (status === 'rejected') return '<span class="type-tag">🚫 已标记无效</span>';
  return '<span class="type-tag blue">⏳ 待核对</span>';
}

/* 接口错误 → 人话 */
function regErrorText(data, status) {
  const code = data && data.error ? String(data.error) : '';
  if (code === 'unauthorized') return '登录过期了，重新登录一次';
  if (code === 'already confirmed') return '这条已经确认过了，刷新看看';
  if (code === 'not found') return '这条登记不见了，刷新后再试';
  if (code === 'bad amount') return '金额不对：填数字就行，例如 25 或 ¥25.00';
  if (code === 'bad message') return '感谢语太长了（最多 200 字）';
  if (code === 'bad action' || code === 'bad id') return '请求参数不对，刷新后再试';
  if (code === 'table missing') return 'D1 还没建 sponsor_regs 表，先跑 migrations.sql 的第 7 组';
  if (code === 'bad origin') return '来源校验没通过，刷新页面再试';
  if (code) return code;
  return 'HTTP ' + status;
}

/* 拉列表 + 统计 */
async function loadSponsorRegs() {
  const container = document.getElementById('sponsorRegList');
  if (!container) return;
  container.innerHTML = '<div class="loading">加载中...</div>';

  let data = null;
  let httpStatus = 0;
  try {
    const res = await fetch('/api/sponsor/list?t=' + Date.now(), { credentials: 'include' });
    httpStatus = res.status;
    data = await res.json().catch(() => null);
  } catch (err) {
    data = null;
  }

  if (!data || !data.ok) {
    sponsorRegCache = [];
    setStatText('statRegPending', 0);
    setStatText('statRegConfirmed', 0);
    setStatText('statRegRejected', 0);
    container.innerHTML = '<div class="empty-state">⚠️ 加载失败：' +
      escapeHtml(regErrorText(data, httpStatus)) + '</div>';
    return;
  }

  sponsorRegCache = Array.isArray(data.items) ? data.items : [];
  const stats = data.stats || {};
  setStatText('statRegPending', Number(stats.pending) || 0);
  setStatText('statRegConfirmed', Number(stats.confirmed) || 0);
  setStatText('statRegRejected', Number(stats.rejected) || 0);

  if (sponsorRegCache.length === 0) {
    container.innerHTML = '<div class="empty-state">还没有人登记。把 /support 这个网址给赞助者就行。</div>';
    return;
  }

  container.innerHTML = '';
  sponsorRegCache.forEach(function (r) {
    const el = document.createElement('div');
    el.className = 'list-item';

    let actions = '';
    if (r.status === 'pending') {
      actions += '<button class="btn-edit-sponsor" data-act="confirm" data-id="' + escapeHtml(String(r.id)) + '">✅ 确认入账</button>';
      actions += '<button class="btn-delete" data-act="reject" data-id="' + escapeHtml(String(r.id)) + '">🚫 标记无效</button>';
    } else if (r.status === 'confirmed') {
      actions += '<button class="btn-restore-sponsor" data-act="restore" data-id="' + escapeHtml(String(r.id)) + '">↩️ 退回待核对</button>';
    } else {
      actions += '<button class="btn-restore-sponsor" data-act="restore" data-id="' + escapeHtml(String(r.id)) + '">↩️ 恢复待核对</button>';
    }
    actions += '<button class="btn-delete" data-act="delete" data-id="' + escapeHtml(String(r.id)) + '">🗑️ 删除登记</button>';

    el.innerHTML =
      '<div class="row1">' +
        '<span class="name">' + escapeHtml(r.nickname || '(没写昵称)') + '</span>' +
        regStatusTag(r.status) +
      '</div>' +
      '<div class="meta">订单号 ' + escapeHtml(r.order_no || '') +
        ' · 登记于 ' + escapeHtml(adminTime(r.created_at)) +
        (r.amount ? (r.status === 'confirmed' ? ' · 实收 ' : ' · 登记金额 ') + escapeHtml(adminMoney(r.amount)) : '') +
      '</div>' +
      (r.message ? '<div class="message">🔒 对站主说：' + escapeHtml(r.message) + '</div>' : '') +
      (r.public_message ? '<div class="message">📣 对大家说：' + escapeHtml(r.public_message) + '</div>' : '') +
      '<div class="actions">' + actions + '</div>';

    container.appendChild(el);
  });

  container.querySelectorAll('[data-act]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const id = Number(btn.dataset.id);
      const act = btn.dataset.act;
      if (act === 'confirm') openRegConfirm(id);
      else if (act === 'reject') rejectSponsorReg(id);
      else if (act === 'restore') restoreSponsorReg(id);
      else if (act === 'delete') deleteSponsorReg(id);
    });
  });
}

/* 打开「确认入账」弹窗：金额默认用档位，感谢语默认用留言 */
function openRegConfirm(id) {
  const row = sponsorRegCache.find(function (x) { return Number(x.id) === Number(id); });
  if (!row) { showToast('这条登记不见了，刷新后再试'); return; }

  editingRegId = Number(id);
  document.getElementById('sponsorConfirmWho').textContent =
    row.nickname + ' · 订单号 ' + row.order_no +
    (row.message ? ' · 私信：' + row.message : '');
  /* 档位已经取消：金额先用访客登记时自报的数（可能为空），站主按爱发电实际到账改 */
  document.getElementById('sponsorConfirmAmount').value =
    row.amount ? adminMoney(row.amount) : '';
  /* 弹窗里编辑的是「对大家说的话」，默认用登记时填的公开留言 */
  document.getElementById('sponsorConfirmMessage').value = row.public_message || '';
  openModal('sponsorConfirmModal');
}

/* 提交「确认入账」 */
async function confirmSponsorReg() {
  const id = editingRegId;
  if (!id) return;

  const amountEl = document.getElementById('sponsorConfirmAmount');
  const messageEl = document.getElementById('sponsorConfirmMessage');
  const amount = adminMoney(String(amountEl.value || '').trim());
  if (!amount) {
    showToast('先填实收金额（数字就行，例如 25）');
    amountEl.focus();
    return;
  }

  const btn = document.getElementById('confirmSponsorConfirm');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/sponsor/handle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'confirm',
        id: id,
        amount: amount,
        publicMessage: String(messageEl.value || '').trim()
      })
    });
    const data = await res.json().catch(() => null);

    if (data && data.ok) {
      showToast('✅ 已确认入账，鸣谢名单已更新');
      closeModal('sponsorConfirmModal');
      editingRegId = 0;
      loadSponsorRegs();
      /* 鸣谢名单里多了一条：把「只拉一次」的闸重新打开再拉一遍，
         否则站主切回「👑 赞助者」看不到新加的人。 */
      sponsorsLoaded = false;
      loadSponsors();
    } else {
      showToast('确认失败：' + regErrorText(data, res.status));
    }
  } catch (err) {
    showToast('网络异常');
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* 标记无效：先问一句 */
async function rejectSponsorReg(id) {
  const row = sponsorRegCache.find(function (x) { return Number(x.id) === Number(id); });
  const label = row && row.nickname ? '「' + row.nickname + '」' : '这条登记';
  const ok = await showConfirm('标记无效', '确定把' + label + '标记为无效吗？\n\n只改状态、不会写进鸣谢名单；以后还能点「恢复待核对」改回来。');
  if (!ok) return;

  try {
    const res = await fetch('/api/sponsor/handle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', id: Number(id) })
    });
    const data = await res.json().catch(() => null);
    if (data && data.ok) {
      showToast('🚫 已标记无效');
      loadSponsorRegs();
    } else {
      showToast('操作失败：' + regErrorText(data, res.status));
    }
  } catch (err) {
    showToast('网络异常');
  }
}

/* 恢复待核对（从「已入账」退回来 / 从「无效」改回来） */
async function restoreSponsorReg(id) {
  try {
    const res = await fetch('/api/sponsor/handle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'restore', id: Number(id) })
    });
    const data = await res.json().catch(() => null);
    if (data && data.ok) {
      showToast('↩️ 已恢复成待核对');
      loadSponsorRegs();
    } else {
      showToast('操作失败：' + regErrorText(data, res.status));
    }
  } catch (err) {
    showToast('网络异常');
  }
}

/* 删除登记（真删 sponsor_regs 这一行；已写进鸣谢名单的那条不会跟着删） */
async function deleteSponsorReg(id) {
  const row = sponsorRegCache.find(function (x) { return Number(x.id) === Number(id); });
  const label = row && row.nickname ? '「' + row.nickname + '」' : '这条登记';
  const ok = await showConfirm('删除登记', '确定删除' + label + '的登记吗？\n\n只删登记这一行；如果已经「确认入账」，鸣谢页那条还在，要去「👑 赞助者」里单独删。');
  if (!ok) return;

  try {
    const res = await fetch('/api/sponsor/handle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id: Number(id) })
    });
    const data = await res.json().catch(() => null);
    if (data && data.ok) {
      showToast('🗑️ 已删除登记');
      loadSponsorRegs();
    } else {
      showToast('删除失败：' + regErrorText(data, res.status));
    }
  } catch (err) {
    showToast('网络异常');
  }
}

/* 子标签第一次点开时才拉数据（跟其它栏一样，不在页面加载时就发请求） */
const sponsorRegTabBtn = document.querySelector('[data-subpanel="sponsor-reg-panel"]');
if (sponsorRegTabBtn) {
  sponsorRegTabBtn.addEventListener('click', function () {
    loadSponsorRegs();
  });
}
const refreshSponsorRegsBtn = document.getElementById('refreshSponsorRegsBtn');
if (refreshSponsorRegsBtn) {
  refreshSponsorRegsBtn.addEventListener('click', function () {
    loadSponsorRegs();
  });
}
const cancelSponsorConfirm = document.getElementById('cancelSponsorConfirm');
if (cancelSponsorConfirm) {
  cancelSponsorConfirm.addEventListener('click', function () {
    closeModal('sponsorConfirmModal');
    editingRegId = 0;
  });
}
const confirmSponsorConfirm = document.getElementById('confirmSponsorConfirm');
if (confirmSponsorConfirm) {
  confirmSponsorConfirm.addEventListener('click', confirmSponsorReg);
}

window.loadSponsorRegs = loadSponsorRegs;

/* ============================================================
   💡 功能建议（2026-11-23）
   ------------------------------------------------------------
   玩家在首页「💡 功能建议」提交的内容存在 D1 的 feature_suggestions 表：
     · GET  /api/suggestions/list   → 列表 + 总数 / 未读数
     · POST /api/suggestions/handle → { action:'read'|'unread'|'delete', id }
   这里只做三件事：看、标已读 / 未读、真删。没有回复入口（表里不收联系方式）。
   回退：删掉这一段 + admin.html 的 #panel-suggestions + tab 按钮；
        functions/api/suggestions/ 与 D1 表可以留着，不影响其它功能。
   ============================================================ */
let suggestionCache = [];
let suggestionPage = 1;

/* 接口错误码 → 人话（只在本面板用） */
function suggestionErrorText(code, status) {
  if (code === 'unauthorized') return '登录过期了，刷新页面重新登录';
  if (code === 'table missing') return 'D1 还没建 feature_suggestions 表，先跑 migrations.sql 的第 8 组';
  if (code === 'bad origin') return '来源校验没通过，刷新页面再试';
  if (code === 'not found') return '这条建议不见了，刷新后再试';
  if (code === 'bad action' || code === 'invalid id') return '请求参数不对，刷新后再试';
  if (code === 'server error' || status >= 500) return '服务端出错了，稍后再试';
  if (code) return code;
  return 'HTTP ' + status;
}

async function loadSuggestions() {
  const container = document.getElementById('suggestionList');
  if (!container) return;
  container.innerHTML = '<div class="loading">加载中...</div>';

  let data = null;
  let httpStatus = 0;
  try {
    const res = await fetch('/api/suggestions/list?t=' + Date.now(), { credentials: 'include' });
    httpStatus = res.status;
    data = await res.json().catch(() => null);
  } catch (err) {
    data = null;
  }

  if (!data || !data.ok) {
    suggestionCache = [];
    setStatText('statSuggestTotal', 0);
    setStatText('statSuggestUnread', 0);
    container.innerHTML = '<div class="empty-state">⚠️ 加载失败：' +
      escapeHtml(suggestionErrorText(data && data.error, httpStatus)) + '</div>';
    const pager = document.getElementById('suggestionPager');
    if (pager) pager.hidden = true;
    return;
  }

  suggestionCache = Array.isArray(data.items) ? data.items : [];
  const stats = data.stats || {};
  setStatText('statSuggestTotal', Number(stats.total) || 0);
  setStatText('statSuggestUnread', Number(stats.unread) || 0);
  renderSuggestionPage();
}

function renderSuggestionPage() {
  const container = document.getElementById('suggestionList');
  const pager = document.getElementById('suggestionPager');
  if (!container) return;

  const total = suggestionCache.length;
  suggestionPage = clampPage(suggestionPage, total);

  if (total === 0) {
    container.innerHTML = '<div class="empty-state">还没有人提建议。' +
      '（首页那颗「💡 功能建议」提交后会出现在这里）</div>';
    if (pager) pager.hidden = true;
    return;
  }

  const start = (suggestionPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = suggestionCache.slice(start, start + ADMIN_PAGE_SIZE);

  container.innerHTML = '';
  pageItems.forEach(item => {
    const el = document.createElement('div');
    el.className = 'list-item';

    const unread = item.status !== 'read';
    const where = [item.chapter, item.category].filter(Boolean).join(' · ') || '整站 / 不确定';

    el.innerHTML =
      '<div class="row1">' +
        '<span class="name">' + escapeHtml(item.name || '(没写名字)') + '</span>' +
        '<span class="type-tag ' + (unread ? 'gold' : 'blue') + '">' +
          (unread ? '🔴 未读' : '🔵 已读') + '</span>' +
      '</div>' +
      '<div class="meta">📍 ' + escapeHtml(where) +
        ' · <span title="北京时间">🕒 ' + escapeHtml(adminTime(item.created_at)) + '</span>' +
      '</div>' +
      '<div class="message">' + escapeHtml(item.content || '') + '</div>' +
      '<div class="actions">' +
        (unread
          ? '<button class="btn-edit-sponsor" data-act="read" data-id="' + escapeHtml(String(item.id)) + '">✅ 标记已读</button>'
          : '<button class="btn-edit-sponsor" data-act="unread" data-id="' + escapeHtml(String(item.id)) + '">↩️ 标为未读</button>') +
        '<button class="btn-delete" data-act="delete" data-id="' + escapeHtml(String(item.id)) + '">🗑️ 删除</button>' +
      '</div>';

    container.appendChild(el);
  });

  container.querySelectorAll('[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.id);
      const act = btn.dataset.act;
      if (act === 'delete') deleteSuggestion(id);
      else setSuggestionStatus(id, act);
    });
  });

  renderAdminPager(pager, total, suggestionPage, '条', (p) => {
    suggestionPage = p;
    renderSuggestionPage();
    scrollListIntoView(container);
  });
}

async function setSuggestionStatus(id, action) {
  try {
    const res = await fetch('/api/suggestions/handle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action, id: Number(id) })
    });
    const data = await res.json().catch(() => null);
    if (data && data.ok) {
      showToast(action === 'read' ? '✅ 已标为已读' : '↩️ 已改回未读');
      loadSuggestions();
    } else {
      showToast('操作失败：' + suggestionErrorText(data && data.error, res.status));
    }
  } catch (err) {
    showToast('网络异常');
  }
}

async function deleteSuggestion(id) {
  const row = suggestionCache.find(x => Number(x.id) === Number(id));
  const label = row && row.name ? '「' + row.name + '」的这条建议' : '这条建议';
  const ok = await showConfirm(
    '删除建议',
    '确定删除' + label + '吗？\n\n删除后不可恢复；只想留个已读标记的话，点「✅ 标记已读」就行。'
  );
  if (!ok) return;

  try {
    const res = await fetch('/api/suggestions/handle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id: Number(id) })
    });
    const data = await res.json().catch(() => null);
    if (data && data.ok) {
      showToast('🗑️ 已删除这条建议');
      loadSuggestions();
    } else {
      showToast('删除失败：' + suggestionErrorText(data && data.error, res.status));
    }
  } catch (err) {
    showToast('网络异常');
  }
}

const refreshSuggestionsBtn = document.getElementById('refreshSuggestionsBtn');
if (refreshSuggestionsBtn) {
  refreshSuggestionsBtn.addEventListener('click', function () {
    loadSuggestions();
  });
}

window.loadSuggestions = loadSuggestions;

/* ============================================================
   ⚙️ 网站设置
   字段与 functions/api/settings.js 的 DEFAULTS 对应；
   保存后前台 js/site-settings.js 读取 /api/settings 生效。
   ============================================================ */
const SITE_SETTINGS_GROUPS = [
  {
    title: '首页',
    items: [
      { key: 'site.title', label: '站点主标题', type: 'text' },
      { key: 'site.eyebrow', label: '首页眉标', type: 'text' },
      { key: 'site.version', label: '首页版本徽标', type: 'text' },
      { key: 'home.desc', label: '首页简介', type: 'textarea', hint: '支持 <br>、<b> 等简单 HTML' },
      { key: 'home.about', label: '「关于我」说明', type: 'textarea', hint: '支持 <br>、<b> 等简单 HTML' },
      { key: 'roblox.intro', label: 'Roblox ID 宝库卡片简介', type: 'textarea' }
    ]
  },
  {
    title: '花费与联系方式',
    items: [
      { key: 'site.costAmount', label: '累计花费', type: 'text', hint: '例如 ¥342.09' },
      { key: 'site.costDate', label: '花费核对日期', type: 'text', hint: '例如 2026-12-12' },
      { key: 'contact.qqGroup', label: 'QQ 群号', type: 'text' },
      { key: 'contact.biliUrl', label: 'B 站主页链接', type: 'text' },
      { key: 'contact.email', label: '联系邮箱', type: 'text' },
      { key: 'contact.qqPersonal', label: '站长 QQ', type: 'text' }
    ]
  }
];

let siteSettingsCache = {};

function renderSiteSettingsForm(data) {
  const box = document.getElementById('siteSettingsForm');
  if (!box) return;
  const html = SITE_SETTINGS_GROUPS.map(group => {
    const fields = group.items.map(item => {
      const value = data[item.key] === undefined ? '' : String(data[item.key]);
      const hint = item.hint ? '<span class="settings-key">' + escapeHtml(item.hint) + '</span>' : '';
      const control = item.type === 'textarea'
        ? `<textarea id="set_${item.key}" data-setting-key="${escapeHtml(item.key)}" rows="3">${escapeHtml(value)}</textarea>`
        : `<input type="text" id="set_${item.key}" data-setting-key="${escapeHtml(item.key)}" value="${escapeHtml(value)}">`;
      return `<div class="form-group"><label for="set_${item.key}">${escapeHtml(item.label)}</label>${control}${hint}</div>`;
    }).join('');
    return `<div class="settings-group"><h3>${escapeHtml(group.title)}</h3>${fields}</div>`;
  }).join('');
  box.innerHTML = html;
}

async function loadSiteSettings() {
  const box = document.getElementById('siteSettingsForm');
  if (!box) return;
  try {
    const res = await fetch('/api/settings', { cache: 'no-store', credentials: 'include' });
    const data = await res.json().catch(() => null);
    if (!data || !data.ok) throw new Error((data && data.error) || '读取失败');
    siteSettingsCache = data.data || {};
    renderSiteSettingsForm(siteSettingsCache);
  } catch (err) {
    box.innerHTML = '<div class="empty-state">读取设置失败：' + escapeHtml(err.message || '网络异常') + '</div>';
  }
}

async function saveSiteSettings() {
  const box = document.getElementById('siteSettingsForm');
  if (!box) return;
  const settings = {};
  box.querySelectorAll('[data-setting-key]').forEach(el => {
    settings[el.dataset.settingKey] = el.value;
  });
  const btn = document.getElementById('saveSiteSettingsBtn');
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }
  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings })
    });
    const data = await res.json().catch(() => null);
    if (!data || !data.ok) throw new Error((data && data.error) || '保存失败');
    siteSettingsCache = data.data || settings;
    renderSiteSettingsForm(siteSettingsCache);
    showToast('✅ 网站设置已保存，刷新前台即可看到');
  } catch (err) {
    showToast('保存失败：' + (err.message || '网络异常'));
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = old; }
  }
}

window.loadSiteSettings = loadSiteSettings;

const saveSiteSettingsBtn = document.getElementById('saveSiteSettingsBtn');
if (saveSiteSettingsBtn) saveSiteSettingsBtn.addEventListener('click', saveSiteSettings);
const reloadSiteSettingsBtn = document.getElementById('reloadSiteSettingsBtn');
if (reloadSiteSettingsBtn) reloadSiteSettingsBtn.addEventListener('click', loadSiteSettings);
