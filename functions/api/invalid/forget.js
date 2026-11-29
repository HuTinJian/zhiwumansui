/* ============================================================
   织雾满穗 · 删除「我上报的」里的一条记录（公开，只能删自己的）
   ------------------------------------------------------------
   为什么需要它（2026-11-29 站主定）：
     · 「📌 问题上报」里点「🗑️ 删除记录」以前只写 localStorage，
       后台 invalid_reports 里那条还在，标签上的条数也会继续算它；
     · 站主明确说「这个不用保存」—— 所以真正从 D1 里删掉。
   安全口径：
     · reporter 必填且合法，绝不按「不传身份就删全部」；
     · 只删 reporter = 当前匿名身份 的行，别人的记录碰不到；
     · 与上报 / 撤销同口径限速，避免被拿来刷接口。
   ============================================================ */

import {
  json,
  checkTurnstile,
  createRateLimiter,
  readJsonBody,
  requireSameOrigin,
  turnstileRejection
} from '../_utils.js';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const REPORTER_PATTERN = /^[a-z0-9]{8,64}$/;
const MAX_ITEMS = 200;

const limiter = createRateLimiter(60, 10 * 60 * 1000);

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!requireSameOrigin(request)) {
    return json({ ok: false, error: 'bad origin' }, 403);
  }

  const body = await readJsonBody(request);

  const reporter = String(body.reporter || '').trim().toLowerCase();
  if (!REPORTER_PATTERN.test(reporter)) {
    return json({ ok: false, error: 'missing reporter' }, 400);
  }

  const limit = limiter.check(reporter);
  if (!limit.ok) {
    return json({ ok: false, error: 'too many requests', wait: limit.wait }, 429);
  }

  const ts = await checkTurnstile(request, env, body);
  if (!ts.ok) return turnstileRejection(ts);

  try {
    /* 两种写法都收：{ id, reporter } / { items: [{ id }], reporter } */
    const raw = Array.isArray(body.items) ? body.items : [body];
    const ids = [];
    for (const item of raw.slice(0, MAX_ITEMS)) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id === undefined || item.id === null ? '' : item.id).trim();
      if (ID_PATTERN.test(id) && !ids.includes(id)) ids.push(id);
    }

    /* 已经删过 / 本来就没有：幂等返回 0，不报错 */
    if (ids.length === 0) return json({ ok: true, deleted: 0 });

    const stmts = ids.map(id =>
      env.DB.prepare(
        `DELETE FROM invalid_reports WHERE music_id = ? AND reporter = ?`
      ).bind(id, reporter)
    );
    const results = await env.DB.batch(stmts);
    let deleted = 0;
    for (const r of results) {
      if (r && r.meta && Number(r.meta.changes) > 0) deleted++;
    }

    return json({ ok: true, deleted });
  } catch (err) {
    console.error('[invalid/forget]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
