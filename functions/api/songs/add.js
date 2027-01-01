/* ============================================================
   织雾满穗 · 添加歌曲（需认证，自动分配 lineIndex）
   ------------------------------------------------------------
   只写歌名 / 分类 / 类型；发布日期与收录日期由系统维护，不在这里改。
   ============================================================ */

import { json, checkAuth, requireSameOrigin } from '../_utils.js';

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!requireSameOrigin(request)) {
    return json({ ok: false, error: 'bad origin' }, 403);
  }

  if (!(await checkAuth(request, env))) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  try {
    const body = await request.json();
    const musicId = String(body.musicId || '').trim();
    const name = String(body.name || '').trim();
    const genre = String(body.genre || '').trim().slice(0, 40);

    /* 空 / 「未分类」/「未完成」都归到「🧩 玩家提供」，与 submit.js / submissions.js 同一口径。 */
    const rawCategory = String(body.category || '').trim();
    const category = (!rawCategory || rawCategory === '未分类' || rawCategory === '未完成')
      ? '🧩 玩家提供'
      : rawCategory;

    if (!musicId || !name) {
      return json({ ok: false, error: 'missing fields' }, 400);
    }
    if (musicId.length > 30 || name.length > 100 || category.length > 30) {
      return json({ ok: false, error: 'too long' }, 400);
    }

    /* 隔离区里的 ID 直接跳过添加（写进去也不会显示，白占行）。 */
    try {
      const q = await env.DB.prepare(
        'SELECT 1 AS hit FROM quarantine_admin WHERE music_id = ? LIMIT 1'
      ).bind(musicId).first();
      if (q && q.hit) {
        return json({
          ok: false,
          skipped: true,
          reason: 'quarantined',
          message: '该 ID 处在隔离区（已被下架），已跳过添加',
          quarantined: true
        }, 200);
      }
    } catch (err) {
      console.error('[songs/add] quarantine precheck', err);
    }

    /* 列按库现状探测：genre 列还没迁移时也能照常加歌；日期列不在这里动，ON CONFLICT 会自动保留原值。 */
    const hasColumn = async (column) => {
      try {
        await env.DB.prepare('SELECT ' + column + ' FROM songs_extra LIMIT 1').all();
        return true;
      } catch (err) {
        return false;
      }
    };
    const hasGenre = await hasColumn('genre');

    const cols = ['music_id', 'name', 'category', 'line_index'];
    const placeholders = ['?', '?', '?', '(SELECT COALESCE(MAX(line_index), 99999) + 1 FROM songs_extra)'];
    const params = [musicId, name, category];
    const updates = ['name = excluded.name', 'category = excluded.category'];
    if (hasGenre) {
      cols.push('genre');
      placeholders.push('?');
      params.push(genre || null);
      updates.push('genre = COALESCE(excluded.genre, songs_extra.genre)');
    }
    await env.DB.prepare(
      `INSERT INTO songs_extra (${cols.join(', ')})
       VALUES (${placeholders.join(', ')})
       ON CONFLICT(music_id) DO UPDATE SET ${updates.join(', ')}`
    ).bind(...params).run();

    let quarantined = false;
    try {
      const hit = await env.DB.prepare(
        'SELECT 1 AS hit FROM quarantine_admin WHERE music_id = ? LIMIT 1'
      ).bind(musicId).first();
      quarantined = !!(hit && hit.hit);
    } catch (err) {
      console.error('[songs/add] quarantine check', err);
    }

    return json({ ok: true, quarantined });
  } catch (err) {
    console.error('[songs/add]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
