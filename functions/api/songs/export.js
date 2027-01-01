/* ============================================================
   织雾满穗 · 导出歌曲（需认证）
   ============================================================ */

import { json, checkAuth } from '../_utils.js';
import { toUtcIso } from '../_time.js';

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!(await checkAuth(request, env))) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  try {
    let result;
    try {
      /* 先按带 published_at / added_at 的新结构导出（文件名仍是 roblox_music-时间.json，字段与站点一致）。 */
      result = await env.DB.prepare(
        `SELECT music_id, name, category, line_index, created_at, published_at, added_at
         FROM songs_extra
         ORDER BY line_index ASC, id ASC`
      ).all();
    } catch (err) {
      try {
        result = await env.DB.prepare(
          `SELECT music_id, name, category, line_index, created_at, published_at
           FROM songs_extra
           ORDER BY line_index ASC, id ASC`
        ).all();
      } catch (err2) {
        result = await env.DB.prepare(
          `SELECT music_id, name, category, line_index, created_at
           FROM songs_extra
           ORDER BY line_index ASC, id ASC`
        ).all();
      }
    }

    const list = (result.results || []).map(r => ({
      id: r.music_id,
      name: r.name,
      category: r.category || '未分类',
      lineIndex: r.line_index || 0,
      createdAt: toUtcIso(r.created_at),
      publishedAt: r.published_at || '',
      addedAt: r.added_at || ''
    }));

    return json({ ok: true, data: list });
  } catch (err) {
    console.error('[songs/export]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
