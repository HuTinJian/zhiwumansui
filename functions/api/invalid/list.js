/* ============================================================
   织雾满穗 · 无效上报列表（需认证）
   给后台「🚫 无效音乐ID管理」用：待处理段按 music_id 聚合，
   外加统计卡的四个数字。
   ============================================================ */

import { json, checkAuth } from '../_utils.js';
import { toUtcIso } from '../_time.js';

const STATUSES = ['pending', 'all'];

const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 2000;

/* info_diff 是上报接口写入的一列 JSON：{ name:{from,to}, category:{from,to}, publishedAt:{from,to}, addedAt:{from,to}, ids:[] }。
   读出来只保留认识的字段，别把坏数据原样交给后台 innerHTML。 */
function parseInfoDiff(raw) {
  if (!raw) return null;
  let data;
  try { data = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return null; }
  if (!data || typeof data !== 'object') return null;

  const out = {};
  for (const key of ['name', 'category']) {
    const pair = data[key];
    if (!pair || typeof pair !== 'object') continue;
    const from = String(pair.from || '').slice(0, 100);
    const to = String(pair.to || '').slice(0, 100);
    if (from && to && from !== to) out[key] = { from, to };
  }
  for (const key of ['publishedAt', 'addedAt']) {
    const pair = data[key];
    if (!pair || typeof pair !== 'object') continue;
    const from = String(pair.from || '').trim();
    const to = String(pair.to || '').trim();
    const dateOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (!dateOk(to) || from === to) continue;
    if (from && !dateOk(from)) continue;
    out[key] = { from, to };
  }
  if (Array.isArray(data.ids)) {
    out.ids = data.ids.map(v => String(v || '')).filter(Boolean).slice(0, 60);
  }
  return (out.name || out.category || out.publishedAt || out.addedAt || out.ids) ? out : null;
}

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!(await checkAuth(request, env))) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  try {
    const url = new URL(request.url);

    const rawStatus = String(url.searchParams.get('status') || '').trim();
    const status = STATUSES.includes(rawStatus) ? rawStatus : 'pending';

    const rawLimit = Number(url.searchParams.get('limit'));
    const limit = Number.isSafeInteger(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

    /* 只查待处理（pending） */
    const wanted = ['pending'];

    const rows = [];
    for (const s of wanted) {
      /* 歌名 / 分类取「最近一条上报」的值（子查询按 id 倒序），
               而不是 MAX(name) —— 那是字典序最大，会拿到风马牛不相及的名字。
               排序：**时间优先**（最近有上报的排最前），次数作为第二关键字。
               限了 LIMIT，所以 SQL 里的顺序决定了「哪些行会被取回来」，
               必须在 SQL 层就按时间排，不能只靠 JS 那一遍重排。 */
      const result = await env.DB.prepare(
        `SELECT r1.music_id AS music_id,
                COUNT(*) AS report_count,
                MIN(r1.created_at) AS first_at,
                MAX(r1.created_at) AS last_at,
                SUM(CASE WHEN r1.type = 'info' THEN 1 ELSE 0 END) AS info_count,
                (SELECT r2.name FROM invalid_reports r2
                  WHERE r2.music_id = r1.music_id AND r2.status = r1.status
                  ORDER BY r2.id DESC LIMIT 1) AS latest_name,
                (SELECT r2.category FROM invalid_reports r2
                  WHERE r2.music_id = r1.music_id AND r2.status = r1.status
                  ORDER BY r2.id DESC LIMIT 1) AS latest_category,
                (SELECT r2.type FROM invalid_reports r2
                  WHERE r2.music_id = r1.music_id AND r2.status = r1.status
                  ORDER BY r2.id DESC LIMIT 1) AS latest_type,
                (SELECT r2.note FROM invalid_reports r2
                  WHERE r2.music_id = r1.music_id AND r2.status = r1.status AND r2.note IS NOT NULL
                  ORDER BY r2.id DESC LIMIT 1) AS latest_note,
                (SELECT r2.info_diff FROM invalid_reports r2
                  WHERE r2.music_id = r1.music_id AND r2.status = r1.status
                    AND r2.type = 'info' AND r2.info_diff IS NOT NULL
                  ORDER BY r2.id DESC LIMIT 1) AS latest_info_diff
         FROM invalid_reports r1
         WHERE r1.status = ?
         GROUP BY r1.music_id
         ORDER BY last_at DESC, report_count DESC, r1.music_id
         LIMIT ?`
      ).bind(s, limit).all();

      for (const row of (result.results || [])) {
        const infoCount = Number(row.info_count) || 0;
        const total = Number(row.report_count) || 0;
        const infoDiff = parseInfoDiff(row.latest_info_diff);
        /* 只改分类的反馈没有新歌名、只改歌名的没有新分类 ——
           显示名优先用「玩家改好的值」，没有就退回他填的原值 / 上报里带的旧值。 */
        const displayName = row.latest_name ||
          (infoDiff && infoDiff.name && infoDiff.name.to) ||
          (infoDiff && infoDiff.name && infoDiff.name.from) ||
          '未知歌名';
        const displayCategory = row.latest_category ||
          (infoDiff && infoDiff.category && infoDiff.category.to) ||
          (infoDiff && infoDiff.category && infoDiff.category.from) ||
          '未分类';
        rows.push({
          musicId: String(row.music_id),
          name: displayName,
          category: displayCategory,
          count: total,
          status: s,
          /* 一条 ID 可能同时被报「无效」和「信息出错」——
                       这里给出最近一条的类型，以及各有多少条，后台据此显示徽标与按钮。 */
          type: String(row.latest_type || 'invalid') === 'info' ? 'info' : 'invalid',
          infoCount,
          invalidCount: total - infoCount,
          note: row.latest_note || '',
          /* 玩家到底改了歌名还是分类、原来是什么 —— 后台按这个画前后对比。
             老上报没有这一列时是 null，后台会退回用歌曲主数据推算。 */
          infoDiff,
          /* 带时区的 UTC ISO（…Z）：后台按北京时间显示，见 js/common.js 的 formatBeijingTime */
          firstAt: toUtcIso(row.first_at),
          lastAt: toUtcIso(row.last_at)
        });
      }
    }

    rows.sort((a, b) => {
      if (a.lastAt !== b.lastAt) return a.lastAt < b.lastAt ? 1 : -1;
      return b.count - a.count;
    });
    const data = rows.slice(0, limit);

    /* 统计卡的数字一次查询拿到（避免多次往返）。 */
    const summaryRow = await env.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM invalid_reports WHERE status = 'pending') AS pending_reports,
         (SELECT COUNT(DISTINCT music_id) FROM invalid_reports WHERE status = 'pending') AS pending_ids,
         (SELECT COUNT(*) FROM quarantine_admin) AS removed_ids,
         (SELECT COUNT(DISTINCT music_id) FROM invalid_reports
           WHERE status = 'pending' AND type = 'info') AS info_ids`
    ).first();

    const s = summaryRow || {};
    return json({
      ok: true,
      data,
      summary: {
        pendingIds: Number(s.pending_ids) || 0,
        pendingReports: Number(s.pending_reports) || 0,
        removedIds: Number(s.removed_ids) || 0,
        infoIds: Number(s.info_ids) || 0
      }
    });
  } catch (err) {
    console.error('[invalid/list]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
