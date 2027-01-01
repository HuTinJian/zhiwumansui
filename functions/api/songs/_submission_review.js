/* ============================================================
   织雾满穗 · 玩家投稿快速审核
   ------------------------------------------------------------
   与「无效处理」用同一套判据（functions/api/invalid/verify.js 的 verifyOne）：
     · assetdelivery 200/206 → 有效；
     · 403 / 404 → 无效（和无效处理弹窗的结论一致）；
     · 401 / 429 / 超时 / 5xx / 其他 → unknown，绝不乱判。
   速度：每批最多 5 个 ID 并发；官方名称 / 发布日期（economy details）与校验并行取，
   不做任何人为延时；提交接口同步等结果，前端立刻给出通过 / 退回 / 待人工数量。
   安全阀：写库失败只会让投稿留在 pending，不会丢投稿；已存在 D1 的 ID 不覆盖。
回退：恢复旧版控制组二次确认判据时，把 verifyOne 调用换回 invalid/_invalid_audit.js 的
         controlHealthy + judgeOne 即可；调用方只依赖 autoReviewSubmissions 返回字段。
   ============================================================ */

import { verifyOne, fetchAssetDetails } from '../invalid/verify.js';
import { approveSubmissions, rejectSubmissions } from './_submission_store.js';

const MAX_IDS = 10;        /* 与 songs/submit.js 单次上限一致 */
const CONCURRENCY = 5;     /* 同 invalid/verify.js 的批量并发，速度优先 */

/* 北京时间的 YYYY-MM-DD（Roblox Created 是 UTC ISO）。 */
function toBeijingDate(value) {
  const raw = String(value === undefined || value === null ? '' : value).trim();
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '';
  const bj = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const p = n => String(n).padStart(2, '0');
  return bj.getUTCFullYear() + '-' + p(bj.getUTCMonth() + 1) + '-' + p(bj.getUTCDate());
}

/* 取官方歌名和发布日期（失败不影响通过，只是日期显示未知）。 */
async function readAssetMeta(id) {
  const res = await fetchAssetDetails(id);
  if (!res || res.status !== 200) return {};
  try {
    const data = await res.json();
    return {
      name: String((data && data.Name) || '').trim().slice(0, 100),
      publishedAt: toBeijingDate(data && data.Created)
    };
  } catch (err) {
    return {};
  }
}

async function reviewOne(id) {
  /* 两件事并行：有效性校验 + 官方元数据（只有有效时才用得上，并发省时间）。 */
  const [verdict, meta] = await Promise.all([
    verifyOne(id),
    readAssetMeta(id)
  ]);
  const status = verdict && (verdict.status === 'valid' || verdict.status === 'invalid') ? verdict.status : 'unknown';
  return { id, status, meta: meta || {} };
}

export async function autoReviewSubmissions(env, options) {
  const opts = options || {};
  let ids = [];
  for (const v of (Array.isArray(opts.ids) ? opts.ids : [])) {
    const id = String(v === undefined || v === null ? '' : v).trim();
    if (/^\d{9,20}$/.test(id) && !ids.includes(id)) ids.push(id);
  }

  if (ids.length === 0) {
    const limit = Math.min(Math.max(Number(opts.limit) || MAX_IDS, 1), MAX_IDS);
    try {
      const result = await env.DB.prepare(
        `SELECT music_id FROM song_submissions
          WHERE status = 'pending'
          GROUP BY music_id
          ORDER BY MAX(created_at) DESC, music_id
          LIMIT ?`
      ).bind(limit).all();
      ids = ((result && result.results) || []).map(r => String(r.music_id)).filter(id => /^\d{9,20}$/.test(id));
    } catch (err) {
      console.error('[songs/review] load pending', err);
      return { checked: 0, valid: 0, invalid: 0, unknown: 0, approved: 0, rejected: 0, existing: 0, items: [] };
    }
  }

  if (ids.length === 0) {
    return { checked: 0, valid: 0, invalid: 0, unknown: 0, approved: 0, rejected: 0, existing: 0, items: [] };
  }

  /* 已经在 D1 歌曲里的 ID：不用再问 Roblox，直接清投稿行即可（重复投稿秒回）。 */
  const existingSet = new Set();
  try {
    const eres = await env.DB.prepare(
      'SELECT music_id FROM songs_extra WHERE music_id IN (SELECT value FROM json_each(?))'
    ).bind(JSON.stringify(ids)).all();
    ((eres && eres.results) || []).forEach(r => existingSet.add(String(r.music_id)));
  } catch (err) {
    console.error('[songs/review] existing precheck', err);
  }
  const checkIds = ids.filter(id => !existingSet.has(id));

  const validIds = [];
  const invalidIds = [];
  const metaById = {};
  const items = [];
  let unknown = 0;
  ids.forEach(id => { if (existingSet.has(id)) items.push({ id, status: 'existing' }); });

  for (let i = 0; i < checkIds.length; i += CONCURRENCY) {
    const chunk = checkIds.slice(i, i + CONCURRENCY);
    const results = await Promise.all(chunk.map(id => reviewOne(id)));
    for (const r of results) {
      items.push({ id: r.id, status: r.status });
      if (r.status === 'valid') {
        validIds.push(r.id);
        metaById[r.id] = r.meta;
      } else if (r.status === 'invalid') {
        invalidIds.push(r.id);
      } else {
        unknown++;
      }
    }
  }

  let approved = 0;
  let existing = 0;
  let rejected = 0;
  if (existingSet.size > 0) {
    try {
      const resExisting = await approveSubmissions(env, [...existingSet], {});
      existing = resExisting.existing || 0;
    } catch (err) {
      console.error('[songs/review] clear existing submissions failed', err);
      /* 清理失败时它们仍留在 pending，管理员可以再点自动审核，不会丢 */
      unknown += existingSet.size;
    }
  }
  if (validIds.length > 0) {
    try {
      const res = await approveSubmissions(env, validIds, metaById);
      approved = res.approved || 0;
      existing += res.existing || 0;
    } catch (err) {
      console.error('[songs/review] approve failed', err);
      unknown += validIds.length;
    }
  }
  if (invalidIds.length > 0) {
    try {
      rejected = await rejectSubmissions(env, invalidIds);
    } catch (err) {
      console.error('[songs/review] reject failed', err);
      unknown += invalidIds.length;
    }
  }

  const summary = {
    checked: ids.length,
    valid: validIds.length,
    invalid: invalidIds.length,
    unknown,
    approved,
    rejected,
    existing,
    items
  };
  console.log('[songs/review]', JSON.stringify({ ...summary, items: undefined }));
  return summary;
}
