/* ============================================================
   织雾满穗 · 玩家投稿的落库动作（人工审核与自动审核共用）
   ------------------------------------------------------------
   · approveSubmissions(env, ids, metaById)：把待审核投稿写进 songs_extra，再删掉投稿行；
     metaById 可带 { name, publishedAt }（自动审核从 Roblox 查到的官方歌名/发布日期）。
   · rejectSubmissions(env, ids)：标成 rejected（不删行，留作审核记录）。
   · deleteSubmissions(env, ids)：后台「不要」= 直接删投稿行。
   约束：两条审核路径必须共用这一份 SQL，避免各写一套后慢慢长歪。
   回退：整个文件是内部模块（下划线开头，Cloudflare 不当路由），删掉前先改回 submissions.js 内联版本。
   ============================================================ */

const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

/* 分类认不出 → 「🧩 玩家提供」。与 roblox_music.html / songs/submit.js 的字面量保持一致。 */
const CATEGORY_PLAYER_PROVIDED = '🧩 玩家提供';

function changes(result) {
  return (result && result.meta && Number(result.meta.changes)) || 0;
}

function normalizeIds(ids) {
  const out = [];
  for (const v of (Array.isArray(ids) ? ids : [])) {
    const id = String(v === undefined || v === null ? '' : v).trim();
    if (ID_PATTERN.test(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/* 探列：老库还没跑迁移时退回不含该列的写法，审核功能不能因为迁移没跑就失败。 */
async function hasColumn(env, table, column) {
  try {
    await env.DB.prepare('SELECT ' + column + ' FROM ' + table + ' LIMIT 1').all();
    return true;
  } catch (err) {
    return false;
  }
}

/* 通过：写入 songs_extra 并删掉这些 ID 的投稿行。
   已存在 songs_extra 的 ID 不覆盖（保留后台/之前审核定下的歌名与分类），只清投稿行。
   隔离区里的 ID 不通过：标 rejected，避免把已下架的歌重新放回来。 */
export async function approveSubmissions(env, ids, metaById) {
  const cleanIds = normalizeIds(ids);
  if (cleanIds.length === 0) return { approved: 0, existing: 0, quarantined: 0 };
  const idJson = JSON.stringify(cleanIds);
  const metas = (metaById && typeof metaById === 'object') ? metaById : {};

  /* 隔离区预检：查不到隔离区表就照常通过（保险查询不能挡住正常审核）。 */
  const quarantined = new Set();
  try {
    const qres = await env.DB.prepare(
      'SELECT music_id FROM quarantine_admin WHERE music_id IN (SELECT value FROM json_each(?))'
    ).bind(idJson).all();
    ((qres && qres.results) || []).forEach(r => quarantined.add(String(r.music_id)));
  } catch (err) {
    console.error('[songs/submissions] quarantine precheck', err);
  }
  if (quarantined.size > 0) {
    try {
      await rejectSubmissions(env, [...quarantined]);
    } catch (err) {
      console.error('[songs/submissions] quarantine reject', err);
    }
  }

  const hasGenre = await hasColumn(env, 'songs_extra', 'genre');
  const hasPublished = await hasColumn(env, 'songs_extra', 'published_at');

  /* 每个 ID 取最新一条待审核投稿的歌名 / 分类 / genre。 */
  const genreSelect = hasGenre
    ? '(SELECT s2.genre FROM song_submissions s2 WHERE s2.music_id = s1.music_id AND s2.status = \'pending\' AND s2.genre IS NOT NULL ORDER BY s2.id DESC LIMIT 1) AS genre'
    : 'NULL AS genre';
  const rowsRes = await env.DB.prepare(
    `SELECT s1.music_id AS music_id,
            (SELECT s2.name FROM song_submissions s2
              WHERE s2.music_id = s1.music_id AND s2.status = 'pending'
              ORDER BY s2.id DESC LIMIT 1) AS name,
            (SELECT s2.category FROM song_submissions s2
              WHERE s2.music_id = s1.music_id AND s2.status = 'pending'
              ORDER BY s2.id DESC LIMIT 1) AS category,
            ${genreSelect}
       FROM song_submissions s1
      WHERE s1.status = 'pending'
        AND s1.music_id IN (SELECT value FROM json_each(?))
      GROUP BY s1.music_id`
  ).bind(idJson).all();

  const pendingRows = ((rowsRes && rowsRes.results) || []).filter(r => !quarantined.has(String(r.music_id)));

  /* 已经在 D1 歌曲里的 ID 不覆盖，只清投稿行。 */
  const existing = new Set();
  if (pendingRows.length > 0) {
    try {
      const eres = await env.DB.prepare(
        'SELECT music_id FROM songs_extra WHERE music_id IN (SELECT value FROM json_each(?))'
      ).bind(JSON.stringify(pendingRows.map(r => String(r.music_id)))).all();
      ((eres && eres.results) || []).forEach(r => existing.add(String(r.music_id)));
    } catch (err) {
      console.error('[songs/submissions] existing check', err);
    }
  }

  const toInsert = pendingRows.filter(r => !existing.has(String(r.music_id)));
  const maxRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(line_index), 99999) AS max_line FROM songs_extra'
  ).first();
  let next = Number(maxRow && maxRow.max_line) || 99999;

  const extraCols = [];
  if (hasGenre) extraCols.push('genre');
  if (hasPublished) extraCols.push('published_at');
  const insertSql =
    'INSERT INTO songs_extra (music_id, name, category, line_index' + extraCols.map(c => ', ' + c).join('') + ') ' +
    'VALUES (?, ?, ?, ?' + extraCols.map(() => ', ?').join('') + ') ' +
    'ON CONFLICT(music_id) DO UPDATE SET name = excluded.name, category = excluded.category' +
    (hasGenre ? ', genre = COALESCE(excluded.genre, songs_extra.genre)' : '') +
    (hasPublished ? ', published_at = COALESCE(excluded.published_at, songs_extra.published_at)' : '');

  const inserts = toInsert.map(r => {
    next += 1;
    const id = String(r.music_id);
    const meta = metas[id] && typeof metas[id] === 'object' ? metas[id] : {};
    const rawName = String(r.name === undefined || r.name === null ? '' : r.name).trim();
    /* 玩家没填歌名时，用 Roblox 官方歌名兜底（自动审核才拿得到，人工审核拿不到就留空）。 */
    const name = (rawName || String(meta.name || '').trim()).slice(0, 100);
    const g = String(r.genre || '').trim().slice(0, 40) || null;
    const published = String(meta.publishedAt || '').trim().slice(0, 10) || null;
    const params = [id, name, CATEGORY_PLAYER_PROVIDED, next];
    if (hasGenre) params.push(g);
    if (hasPublished) params.push(published);
    return env.DB.prepare(insertSql).bind(...params);
  });

  const processedIds = pendingRows.map(r => String(r.music_id));
  if (processedIds.length > 0) {
    await env.DB.batch([
      ...inserts,
      env.DB.prepare(
        'DELETE FROM song_submissions WHERE music_id IN (SELECT value FROM json_each(?))'
      ).bind(JSON.stringify(processedIds))
    ]);
  }

  return { approved: inserts.length, existing: pendingRows.length - toInsert.length, quarantined: quarantined.size };
}

/* 驳回：只把 pending 改成 rejected，保留行以便以后追查；后台列表只显示 pending，自动消失。 */
export async function rejectSubmissions(env, ids) {
  const cleanIds = normalizeIds(ids);
  if (cleanIds.length === 0) return 0;
  const res = await env.DB.prepare(
    `UPDATE song_submissions
        SET status = 'rejected', updated_at = datetime('now', 'localtime')
      WHERE status = 'pending'
        AND music_id IN (SELECT value FROM json_each(?))`
  ).bind(JSON.stringify(cleanIds)).run();
  return changes(res);
}

/* 后台「不要」：直接删掉投稿行（保持原有语义，songs_extra 不动）。 */
export async function deleteSubmissions(env, ids) {
  const cleanIds = normalizeIds(ids);
  if (cleanIds.length === 0) return 0;
  const res = await env.DB.prepare(
    'DELETE FROM song_submissions WHERE music_id IN (SELECT value FROM json_each(?))'
  ).bind(JSON.stringify(cleanIds)).run();
  return changes(res);
}
