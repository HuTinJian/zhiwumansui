/* ============================================================
   织雾满穗 · 玩家投稿自动审核
   ------------------------------------------------------------
   与无效上报自动审核（functions/api/invalid/_audit.js）共用同一套 Roblox 判据和对照组：
     · 明确有效（assetdelivery 200/206）→ 自动通过，写进 songs_extra；
     · 明确无效（delivery 404 + economy 404，或 delivery 403 + economy 200）→ 标 rejected；
     · 其余（429 重试后仍失败 / 超时 / 401 / 5xx / 对照组不通时无法二次确认）→ 留 pending 等站长人工。
   安全阀：自动通过只认「能取到音频字节」或对照组健康时的明确结论；上游挂了绝不批量误杀。
   触发：songs/submit.js 收下投稿后用 context.waitUntil 后台跑一次；
        后台「玩家投稿」的「🤖 自动审核」按钮同步处理最多 autoReviewMax 条。
   回退：删掉本文件，并去掉 submit.js 的 waitUntil 与 submissions.js 的 auto_review 分支。
   ============================================================ */

import { controlHealthy, judgeOne } from '../invalid/_audit.js';
import { fetchAssetDetails } from '../invalid/verify.js';
import { approveSubmissions, rejectSubmissions } from './_submission_store.js';

const MAX_IDS = 10;       /* 与 submit.js 单次投稿上限一致，避免一次后台同步审核拖太久 */
const CONCURRENCY = 3;    /* 同时最多问 Roblox 3 个 ID，和 _audit.js 一致 */

/* createdAt（UTC ISO）→ 北京时间的 YYYY-MM-DD；Roblox 与 D1 的时间口径不同，统一成东八区日期。 */
function toBeijingDate(value) {
  const raw = String(value === undefined || value === null ? '' : value).trim();
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '';
  const bj = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const p = n => String(n).padStart(2, '0');
  return bj.getUTCFullYear() + '-' + p(bj.getUTCMonth() + 1) + '-' + p(bj.getUTCDate());
}

/* 从 Roblox 官方资产详情补歌名与发布日期；拿不到就返回空对象，不影响「通过」本身。 */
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
      console.error('[songs/auto-review] load pending', err);
      return { checked: 0, valid: 0, invalid: 0, unknown: 0, approved: 0, rejected: 0, existing: 0 };
    }
  }

  if (ids.length === 0) {
    return { checked: 0, valid: 0, invalid: 0, unknown: 0, approved: 0, rejected: 0, existing: 0 };
  }

  const trustUpstream = await controlHealthy();
  const validIds = [];
  const invalidIds = [];
  let unknown = 0;

  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    const chunk = ids.slice(i, i + CONCURRENCY);
    const results = await Promise.all(chunk.map(id => judgeOne(id, trustUpstream)));
    for (const r of results) {
      if (r.status === 'valid') validIds.push(r.id);
      else if (r.status === 'invalid') invalidIds.push(r.id);
      else unknown++;
    }
  }

  /* 对明确有效的去取官方歌名/发布日期（写进 songs_extra 供前台显示「发布于 / 收录于」）。 */
  const metaById = {};
  for (let i = 0; i < validIds.length; i += CONCURRENCY) {
    const chunk = validIds.slice(i, i + CONCURRENCY);
    await Promise.all(chunk.map(async id => { metaById[id] = await readAssetMeta(id); }));
  }

  let approved = 0;
  let existing = 0;
  let rejected = 0;
  if (validIds.length > 0) {
    try {
      const res = await approveSubmissions(env, validIds, metaById);
      approved = res.approved || 0;
      existing = res.existing || 0;
    } catch (err) {
      /* 写库失败：投稿仍是 pending，下次还能人工/自动审核，绝不丢投稿 */
      console.error('[songs/auto-review] approve failed', err);
      unknown += validIds.length;
    }
  }
  if (invalidIds.length > 0) {
    try {
      rejected = await rejectSubmissions(env, invalidIds);
    } catch (err) {
      console.error('[songs/auto-review] reject failed', err);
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
    existing
  };
  console.log('[songs/auto-review]', JSON.stringify(summary), 'trustUpstream=' + trustUpstream);
  return summary;
}
