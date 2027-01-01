/* ============================================================
   织雾满穗 · 上报无效音乐 ID（公开，支持单个或批量）
   访客只负责说「这个 ID 无效」，下不下架由管理员在后台定。
   ============================================================ */

import {
  json,
  checkTurnstile,
  clientIp,
  createRateLimiter,
  readJsonBody,
  requireSameOrigin,
  turnstileRejection
} from '../_utils.js';
import { autoAuditInvalidReports } from './_invalid_audit.js';

/* 音乐 ID 形态：1~32 位字母 / 数字 / 下划线 / 连字符 */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
/* 浏览器匿名身份（前端 getClientId()）：小写字母数字 8~64 位 */
const REPORTER_PATTERN = /^[a-z0-9]{8,64}$/;

/* 一次最多 20 条（安全上限：配合 IP 限速，避免单请求写入过多行）。
   前端也会分批发送，改小不影响功能。【回退办法】把下面的 20 改回 200。 */
const MAX_ITEMS = 20;

/* 上报类型：invalid = 🚫 无效ID（默认）；info = ✏️ 信息出错（歌名/分类不对） */
const REPORT_TYPES = ['invalid', 'info'];

/* 一组最多记多少个 ID。宝库里同名多 ID 一般 2~10 个，60 足够兜住异常数据，
   又不会把 info_diff 那一列写爆。 */
const GROUP_IDS_LIMIT = 60;

/* 同一浏览器身份（拿不到身份时退化为单 IP）10 分钟最多 60 次上报，防刷 */
const limiter = createRateLimiter(60, 10 * 60 * 1000);

/* 去掉尖括号 + 截断：这些字段最终会在后台 innerHTML 里显示，
   出口虽然也有 escapeHtml，但源头清一次成本最低（和下面 name/category 同一口径）。 */
function cleanField(value, max) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, max);
}

/* 日期只收 YYYY-MM-DD；空串合法（未知），格式/日期非法返回 null。 */
function cleanDate(value) {
  const raw = String(value === undefined || value === null ? '' : value).trim();
  if (!raw) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(raw + 'T00:00:00Z');
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10) === raw ? raw : null;
}

/* ============================================================
   ✏️ 信息出错：把「到底改了什么」原样记下来
   ------------------------------------------------------------
   为什么需要它：玩家报的是**一整组同名 ID**（一改就是这一组），
   后台以前只能看到玩家提交的新歌名 / 新分类，猜不出他改的是哪一项，
   更看不到改之前是什么。这里把「原值 → 新值」存进 info_diff，
   后台就能准确显示「改歌名 / 改分类」并做前后对比。

   结构（只放真正变了的字段，没改的不写）：
     { name: { from, to }, category: { from, to }, ids: ['...'] }
   ids = 这一组涉及的 ID（玩家改的是整组，不是单条）。
   老库还没跑迁移时这一列不存在，上报照旧成功，只是没有对比信息。
   ============================================================ */
function buildInfoDiff(item, fallbackId) {
  /* 整组 ID 先算出来：日期是每个音频 ID 各自的值，只有单个 ID 的纠错才记录日期差异。 */
  const ids = [];
  const rawIds = Array.isArray(item.groupIds) ? item.groupIds : [];
  for (const value of rawIds) {
    const id = String(value === undefined || value === null ? '' : value).trim();
    if (ID_PATTERN.test(id) && !ids.includes(id)) ids.push(id);
    if (ids.length >= GROUP_IDS_LIMIT) break;
  }
  if (fallbackId && !ids.includes(fallbackId) && ids.length < GROUP_IDS_LIMIT) {
    ids.unshift(fallbackId);
  }

  const origName = cleanField(item.origName, 100);
  const origCat = cleanField(item.origCategory, 30);
  const newName = cleanField(item.name, 100);
  const newCat = cleanField(item.category, 30);

  const diff = {};
  if (origName && newName && origName !== newName) {
    diff.name = { from: origName, to: newName };
  }
  if (origCat && newCat && origCat !== newCat) {
    diff.category = { from: origCat, to: newCat };
  }

  /* 发布日期 / 收录日期：只允许单个 ID 纠错时修改；只记录「从旧日期（可为空=未知）改到新日期」。 */
  if (ids.length === 1) {
    const datePair = (origRaw, newRaw) => {
      const orig = cleanDate(origRaw);
      const neu = cleanDate(newRaw);
      if (orig === null || neu === null) return null;   /* 非法日期不记录 */
      if (!neu) return null;                            /* 空 = 不改 / 不允许清空已有日期 */
      if (orig === neu) return null;
      return { from: orig, to: neu };
    };
    const publishedPair = datePair(item.origPublishedAt, item.publishedAt);
    if (publishedPair) diff.publishedAt = publishedPair;
    const addedPair = datePair(item.origAddedAt, item.addedAt);
    if (addedPair) diff.addedAt = addedPair;
  }
  diff.ids = ids;

  return diff;
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!requireSameOrigin(request)) {
    return json({ ok: false, error: 'bad origin' }, 403);
  }

  /* 限速 key 优先用浏览器身份、缺失时退化为 IP，所以必须先读 body。
     readJsonBody 不会抛：非法 JSON 一律当空对象，交给下面的校验兜。 */
  const body = await readJsonBody(request);

  const reporter = String(body.reporter || '').trim().toLowerCase();
  /* 身份不合法不报错、只存空串（规格 3.1）—— 但去重键会退化成「全站同一条」，
     所以前端尽量带上 getClientId() */
  const validReporter = REPORTER_PATTERN.test(reporter) ? reporter : '';

  /* **绝不能用 reporter 当限速键**。
         reporter 是请求体里客户端自己给的字符串，攻击者每请求换一个随机值，
         就等于拥有无限个限速桶（实测可写爆 D1 日额度）。必须是 IP。
         【回退办法】改回 limiter.check(validReporter || clientIp(request))
         ——但那是真漏洞，别回退。 */
    const limit = limiter.check(clientIp(request));
  if (!limit.ok) {
    return json({ ok: false, error: 'too many requests', wait: limit.wait }, 429);
  }

  /* 人机验证：配了 TURNSTILE_SECRET 才生效；strict 模式下没带有效 token 直接 403 */
  const ts = await checkTurnstile(request, env, body);
  if (!ts.ok) return turnstileRejection(ts);

  try {
    /* 两种写法都收：单条 { id, name, category, type, note } / 批量 { items: [...] }
           上报分两类：
             · type='invalid'（🚫 无效ID，默认）：这个 ID 放不出声 / 已经失效；
             · type='info'（✏️ 信息出错）：歌名或分类不对，玩家在弹窗里改了信息再点「确定上报」。
           两类都存在同一张表用 type 区分（页面上「问题上报」分两个标签显示）。 */
    const raw = Array.isArray(body.items) ? body.items : [body];
    if (raw.length > MAX_ITEMS) {
      return json({ ok: false, error: 'too many items' }, 400);
    }

    /* 先探一次列是否存在（SELECT 不写数据，空表也能判断）：
       · type / note 是 migrations.sql 第 3 组加的；
       · info_diff 是第 9 组加的（2026-12 信息出错前后对比）。
       代码先上线、SQL 还没跑时，玩家上报必须照常成功，不能报「失败」。 */
    let hasTypeNote = true;
    try {
      await env.DB.prepare('SELECT type, note FROM invalid_reports LIMIT 1').all();
    } catch (err) {
      hasTypeNote = false;
    }
    let hasInfoDiff = false;
    if (hasTypeNote) {
      try {
        await env.DB.prepare('SELECT info_diff FROM invalid_reports LIMIT 1').all();
        hasInfoDiff = true;
      } catch (err) {
        hasInfoDiff = false;
      }
    }

    const stmts = [];
    const refreshes = [];
    /* 本次真正按「无效」提交的 ID：响应发出去以后，后台自动审核用 */
    const autoIds = [];
    /* 规矩：「以无效为主，如果他点了无效，就不能修改信息」——
           已经报过无效的 ID，这次如果是 type='info'，**整条跳过**（不改、不新增），
           并计入 blocked 返回给前端，让页面提示「先撤回无效上报」。 */
    let blocked = 0;
    let existingTypes = Object.create(null);
    try {
      const idList = [];
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const id = String(item.id === undefined || item.id === null ? '' : item.id).trim();
        if (ID_PATTERN.test(id) && !idList.includes(id)) idList.push(id);
      }
      if (idList.length > 0) {
        const rows = await env.DB.prepare(
          `SELECT music_id, type FROM invalid_reports
            WHERE reporter = ? AND status = 'pending'
              AND music_id IN (SELECT value FROM json_each(?))`
        ).bind(validReporter, JSON.stringify(idList)).all();
        for (const r of (rows.results || [])) {
          /* 同一 ID 可能有多条（不同状态/不同人），只要有一条是 invalid 就算已报无效 */
          if (String(r.type || 'invalid') === 'invalid') existingTypes[String(r.music_id)] = true;
        }
      }
    } catch (err) {
      /* 迁移还没跑（没有 type 列）时这里会报错 —— 当作「查不到已报无效」处理，
         上报照旧进后台（下面还有旧写法兜底）。 */
      existingTypes = Object.create(null);
    }

    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;

      const id = String(item.id === undefined || item.id === null ? '' : item.id).trim();
      /* 非法 ID 直接丢，不打断整批（批量里混进坏数据是常事） */
      if (!ID_PATTERN.test(id)) continue;

      /* 入库前剔除尖括号。
             这些字段最终会经 /api/quarantine/list 公开、并在后台 innerHTML 里渲染；
             现在所有出口都做了 escapeHtml，但「不可信输入原样落库」是纵深防御的缺口，
             源头清一次的成本最低。【回退办法】删掉 .replace(/[<>]/g, '') 即可。 */
      const name = String(item.name || '').replace(/[<>]/g, '').trim().slice(0, 100);
      const category = String(item.category || '').replace(/[<>]/g, '').trim().slice(0, 30);
      const type = REPORT_TYPES.includes(String(item.type || '').trim()) ? String(item.type).trim() : 'invalid';
      const note = String(item.note || '').replace(/[<>]/g, '').trim().slice(0, 300);

      if (type === 'info' && existingTypes[id]) { blocked++; continue; }

      if (type === 'invalid' && !autoIds.includes(id)) autoIds.push(id);

      /* 只有「信息出错」才需要前后对比；无效上报存了也没人看，一律 null。 */
      const infoDiff = type === 'info' ? JSON.stringify(buildInfoDiff(item, id)) : null;

      const cols = ['music_id', 'name', 'category', 'reporter'];
      const vals = [id, name || null, category || null, validReporter];
      if (hasTypeNote) {
        cols.push('type', 'note');
        vals.push(type, note || null);
        if (hasInfoDiff) {
          cols.push('info_diff');
          vals.push(infoDiff);
        }
      }

      stmts.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO invalid_reports (${cols.join(', ')})
           VALUES (${cols.map(() => '?').join(', ')})`
        ).bind(...vals)
      );

      if (hasTypeNote) {
        const setCols = ['type = ?', 'name = ?', 'category = ?', 'note = ?',
          "status = 'pending'", "updated_at = datetime('now', 'localtime')"];
        const setVals = [type, name || null, category || null, note || null];
        if (hasInfoDiff) {
          setCols.splice(4, 0, 'info_diff = ?');
          setVals.splice(4, 0, infoDiff);
        }
        refreshes.push(
          env.DB.prepare(
            `UPDATE invalid_reports
                SET ${setCols.join(', ')}
              WHERE music_id = ? AND reporter = ? AND status = 'pending'`
          ).bind(...setVals, id, validReporter)
        );
      }
    }

    if (stmts.length === 0) {
      /* 全被「已报无效」挡住了：不算错，如实告诉前端 blocked 有几条 */
      if (blocked > 0) return json({ ok: true, added: 0, duplicates: 0, blocked });
      return json({ ok: false, error: 'missing id' }, 400);
    }

    /* 唯一键 (music_id, reporter) 负责去重：INSERT OR IGNORE 命中的行 changes=0 */
    let added = 0;
    let duplicates = 0;
    let results;
    /* refreshLegacy：迁移没跑、退回旧写法时为 true（旧表没有 type/note 列，别去刷） */
    let refreshLegacy = !hasTypeNote;
    try {
      results = await env.DB.batch(stmts);
    } catch (err) {
      /* 兜底：万一列探测和实际写入不一致（例如并发迁移），退回最早的 4 列写法。
         玩家不能看到「上报失败」——数据少一点也比丢掉反馈强。 */
      const legacyStmts = [];
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const id = String(item.id === undefined || item.id === null ? '' : item.id).trim();
        if (!ID_PATTERN.test(id)) continue;
        legacyStmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO invalid_reports (music_id, name, category, reporter)
             VALUES (?, ?, ?, ?)`
          ).bind(
            id,
            String(item.name || '').trim().slice(0, 100) || null,
            String(item.category || '').trim().slice(0, 30) || null,
            validReporter
          )
        );
      }
      if (legacyStmts.length === 0) throw err;
      console.warn('[invalid/report] 列还没迁移完，已退回旧写法：', err && err.message);
      results = await env.DB.batch(legacyStmts);
      refreshLegacy = true;
    }
    const refreshStmts = [];
    results.forEach((r, i) => {
      if (r && r.meta && r.meta.changes > 0) added++;
      else {
        /* 之前已经报过（同一个人同一个 ID）：按这次的内容刷新那条记录 ——
           这样「先报无效、后改成信息出错」也能生效，界面不会两边都留着。 */
        duplicates++;
        if (!refreshLegacy) refreshStmts.push(refreshes[i]);
      }
    });
    if (refreshStmts.length > 0) await env.DB.batch(refreshStmts);

    /* 自动审核：在响应发出后继续跑（waitUntil），不让访客等网络。
       只有「明确能播 / 明确无效」才会结案，查不出的一律留在待处理。 */
    if (autoIds.length > 0) {
      const task = autoAuditInvalidReports(env, autoIds)
        .catch(err => console.error('[invalid/report] auto audit', err));
      if (context.waitUntil) context.waitUntil(task);
    }

    return json({ ok: true, added, duplicates, blocked });
  } catch (err) {
    console.error('[invalid/report]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
