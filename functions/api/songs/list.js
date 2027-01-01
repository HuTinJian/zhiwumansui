/* ============================================================
   织雾满穗 · D1 歌曲列表（公开）
   ------------------------------------------------------------
   返回 songs_extra 的全部条目；createdAt=本站收录时间（D1 created_at → UTC ISO），
   publishedAt=Roblox 官方发布日期（自动审核/回填写入的 YYYY-MM-DD，旧行可能为空）。
   **故意不加缓存头**（保持 _utils.json() 默认的 no-store）：后台增删后刷新宝库页立刻生效。
   【回退办法】删掉 createdAt / publishedAt 两个字段即可回到旧口径（列本身可留）。
   ============================================================ */

import { json } from '../_utils.js';
import { toUtcIso } from '../_time.js';

const BASE_SQL = `SELECT music_id, name, category, line_index, created_at
       FROM songs_extra
       ORDER BY line_index ASC, id ASC`;

const MID_SQL = `SELECT music_id, name, category, line_index, created_at, published_at
       FROM songs_extra
       ORDER BY line_index ASC, id ASC`;

const FULL_SQL = `SELECT music_id, name, category, line_index, created_at, published_at, added_at
       FROM songs_extra
       ORDER BY line_index ASC, id ASC`;

function mapRows(rows) {
  return (rows || []).map(r => ({
    id: r.music_id,
    name: r.name,
    category: r.category || '🧩 玩家提供',
    lineIndex: r.line_index || 0,
    createdAt: toUtcIso(r.created_at),
    publishedAt: r.published_at || '',
    addedAt: r.added_at || ''
  }));
}

export async function onRequestGet(context) {
  const { env } = context;

  try {
    let result;
    try {
      result = await env.DB.prepare(FULL_SQL).all();
    } catch (err) {
      try {
        result = await env.DB.prepare(MID_SQL).all();
      } catch (err2) {
        /* 老库还没加日期列：退回旧字段，照样能读列表。 */
        result = await env.DB.prepare(BASE_SQL).all();
      }
    }
    return json({ ok: true, data: mapRows(result && result.results) });
  } catch (err) {
    console.error('[songs/list]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
