/* ============================================================
   织雾满穗 · 玩家歌曲投稿的后台管理（需认证 + 同源）
   给后台「🎶 D1歌曲管理」的「📥 玩家投稿」那一块用：
     GET  ?status=pending      → 列出待审核的投稿（按音乐 ID 聚合，带投稿条数/时间/投稿人）
     POST { action:'approve', ids:[...] } → 通过：插进 songs_extra（宝库立刻能搜到）并删掉投稿行
     POST { action:'delete',  ids:[...] } → 不要：只删投稿行（songs_extra 不动）
     POST { action:'auto_review' }         → 立即对最多 10 条待审核投稿跑一次自动审核
   ------------------------------------------------------------
   为什么通过时要删投稿行：投稿表只放「待审核」，一旦进了 songs_extra 就算落地了，
   再留着会和真正的歌曲列表重复；要撤就回 D1歌曲管理里删那首歌（那边本来就能删）。
   自动审核与人工审核共用 functions/api/songs/_submission_store.js 里的同一套 SQL。
   ============================================================ */

import { json, checkAuth, requireSameOrigin, readJsonBody } from '../_utils.js';
import { toUtcIso } from '../_time.js';
import { approveSubmissions, deleteSubmissions } from './_submission_store.js';
import { autoReviewSubmissions } from './_submission_review.js';

const MAX_IDS = 200;

const ACTIONS = ['approve', 'delete', 'auto_review'];

function pickIds(body) {
  const raw = Array.isArray(body.ids) ? body.ids : (body.id ? [body.id] : []);
  const ids = [];
  for (const v of raw) {
    const id = String(v === undefined || v === null ? '' : v).trim();
    if (/^[A-Za-z0-9_-]{1,32}$/.test(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!(await checkAuth(request, env))) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  try {
    const result = await env.DB.prepare(
      `SELECT music_id,
              COUNT(*) AS submit_count,
              MAX(created_at) AS last_at,
              (SELECT s2.name FROM song_submissions s2
                WHERE s2.music_id = s1.music_id ORDER BY s2.id DESC LIMIT 1) AS latest_name,
              (SELECT s2.category FROM song_submissions s2
                WHERE s2.music_id = s1.music_id ORDER BY s2.id DESC LIMIT 1) AS latest_category,
              (SELECT s2.note FROM song_submissions s2
                WHERE s2.music_id = s1.music_id AND s2.note IS NOT NULL
                ORDER BY s2.id DESC LIMIT 1) AS latest_note,
              (SELECT s3.genre FROM song_submissions s3
                WHERE s3.music_id = s1.music_id AND s3.genre IS NOT NULL
                ORDER BY s3.id DESC LIMIT 1) AS latest_genre
         FROM song_submissions s1
        WHERE status = 'pending'
        GROUP BY music_id
        ORDER BY last_at DESC, music_id
        LIMIT 500`
    ).all();

    const data = (result.results || []).map(row => ({
      musicId: String(row.music_id),
      name: row.latest_name || '',
      category: row.latest_category || '',
      count: Number(row.submit_count) || 0,
      lastAt: toUtcIso(row.last_at),
      note: row.latest_note || '',
      genre: row.latest_genre || ''
    }));

    return json({ ok: true, data, summary: { pendingSongs: data.length } });
  } catch (err) {
    console.error('[songs/submissions]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!requireSameOrigin(request)) {
    return json({ ok: false, error: 'bad origin' }, 403);
  }
  if (!(await checkAuth(request, env))) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  try {
    const body = await readJsonBody(request);
    const action = String(body.action || '').trim();
    if (!ACTIONS.includes(action)) {
      return json({ ok: false, error: 'unknown action' }, 400);
    }

    /* 自动审核：后台手动触发，一次最多 10 条（与提交接口单次上限一致），避免同步请求拖太久。 */
    if (action === 'auto_review') {
      const summary = await autoReviewSubmissions(env, { limit: 10 });
      return json({ ok: true, action, ...summary });
    }

    const ids = pickIds(body);
    if (ids.length === 0) return json({ ok: false, error: 'missing ids' }, 400);
    if (ids.length > MAX_IDS) return json({ ok: false, error: 'too many ids' }, 400);

    if (action === 'approve') {
      const res = await approveSubmissions(env, ids);
      return json({ ok: true, action, changed: res.approved, existing: res.existing, quarantined: res.quarantined });
    }

    const changed = await deleteSubmissions(env, ids);
    return json({ ok: true, action, changed });
  } catch (err) {
    console.error('[songs/submissions]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
