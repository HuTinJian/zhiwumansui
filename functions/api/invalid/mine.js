/* ============================================================
   织雾满穗 · 查「我自己上报过的无效 ID」（公开，按浏览器匿名身份过滤）
   宝库页的「上报表」：访客能看到自己点过「🚫 无效处理」的歌，
   还能单条恢复 / 全部恢复（本质上就是只属于自己的那份隔离区）。
   ------------------------------------------------------------
   安全口径（重要，别放宽）：
   · reporter 必填且必须合法，**不合法一律 400**。绝不能「不传 reporter 就返回全部」——
     那样会把别人（尤其是 reporter = '' 那批没带身份的）的上报列出来。
   · 只返回这一条身份自己的记录，字段只给访客用得上的：id / 名字 / 分类 / 状态 / 时间。
   · 这个接口**只读**：恢复（撤销）仍然走 POST /api/invalid/withdraw（那边同样只删自己那条）。
   · 限速与上报同口径：同一身份 10 分钟 60 次。
   ============================================================ */

import { json, createRateLimiter } from '../_utils.js';
import { toUtcIso } from '../_time.js';

/* 浏览器匿名身份（前端 getClientId()）：小写字母数字 8~64 位 */
const REPORTER_PATTERN = /^[a-z0-9]{8,64}$/;

/* 一次最多回 200 条（新的在前）—— 表太长也没人看，恢复按钮在页面上还能批量操作 */
const MAX_ROWS = 200;

const limiter = createRateLimiter(60, 10 * 60 * 1000);

export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const url = new URL(request.url);
    const reporter = String(url.searchParams.get('reporter') || '').trim().toLowerCase();
    if (!REPORTER_PATTERN.test(reporter)) {
      return json({ ok: false, error: 'missing reporter' }, 400);
    }

    const limit = limiter.check(reporter);
    if (!limit.ok) {
      return json({ ok: false, error: 'too many requests', wait: limit.wait }, 429);
    }

    /* 按时间倒序：最近上报的排最前。
           created_at 是 UTC（见 ../_time.js 的说明），同一秒内再按 id 倒序兜底。
           带回 type 与 note —— 前端「问题上报」按「🚫 无效ID / ✏️ 信息出错」分两个标签。
           再带回 updated_at —— 这就是审核时间（后台处理时写 datetime('now','localtime')），
           前端显示成「已审核 · 10-17 09:20」那种形式，让人一眼看出是什么时候被看过的。 */
    const result = await env.DB.prepare(
      `SELECT music_id, name, category, status, type, note, info_diff, created_at, updated_at
         FROM invalid_reports
        WHERE reporter = ?
        ORDER BY created_at DESC, id DESC
        LIMIT ?`
    ).bind(reporter, MAX_ROWS).all();

    /* 只回前端要显示的日期纠错（旧记录没有 info_diff → null）；其余字段不原样透传。 */
    const parseDateDiff = (raw) => {
      if (!raw) return null;
      try {
        const d = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!d || typeof d !== 'object') return null;
        const out = {};
        for (const key of ['publishedAt', 'addedAt']) {
          const p = d[key];
          if (!p || typeof p !== 'object') continue;
          const from = String(p.from || '').slice(0, 10);
          const to = String(p.to || '').slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) continue;
          out[key] = { from, to };
        }
        return (out.publishedAt || out.addedAt) ? out : null;
      } catch (e) { return null; }
    };

    const items = (result.results || []).map(row => ({
      id: String(row.music_id),
      name: row.name || '',
      category: row.category || '',
      /* pending = 后台还没处理（访客可自行恢复）
               removed = 已审核·已下架（后台确认无效）
               noted   = 已审核·无需处理（后台「🗑️ 删记录」标的就是这个）
               ignored = 已忽略（历史遗留，前端不显示） */
      status: String(row.status || 'pending'),
      /* invalid = 🚫 无效ID；info = ✏️ 信息出错（老数据没有 type 列，一律按 invalid 算） */
      type: String(row.type || 'invalid') === 'info' ? 'info' : 'invalid',
      note: row.note || '',
      infoDiff: parseDateDiff(row.info_diff),
      /* 带时区的 UTC ISO（…Z）：客户端据此换算成北京时间显示，不会再差 8 小时 */
      createdAt: toUtcIso(row.created_at),
      /* 审核（处理）时间：pending 时它跟 created_at 一样，没有意义，前端不显示 */
      updatedAt: toUtcIso(row.updated_at)
    }));

    return json({ ok: true, items, count: items.length });
  } catch (err) {
    console.error('[invalid/mine]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
