/* ============================================================
   织雾满穗 · 添加歌曲（需认证，自动分配 lineIndex）
   ============================================================ */

import { json, checkAuth, requireSameOrigin } from '../_utils.js';

/* 日期只收 YYYY-MM-DD（北京时间日期字符串）；空串返回 ''，格式/日期非法返回 null（调用方回 400）。 */
function cleanDate(value) {
  const raw = String(value === undefined || value === null ? '' : value).trim();
  if (!raw) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(raw + 'T00:00:00Z');
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10) === raw ? raw : null;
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
    const body = await request.json();
    const musicId = String(body.musicId || '').trim();
    const name = String(body.name || '').trim();
    /* 后台导入时“认不出”的分类由 admin.html 的 guessCategory() 决定，
           这里只是最后一道兜底 —— 空 / 「未分类」/「未完成」都归到「🧩 玩家提供」
           （跟 functions/api/songs/submit.js、submissions.js 保持同一个字面量）。
           【回退办法】把这一行换回 `String(body.category || '未分类').trim() || '未分类'`。 */
    /* 玩家自己填的「歌曲类型」（审核通过时从投稿带过来），可空。 */
    const genre = String(body.genre || '').trim().slice(0, 40);

    /* 纠错（原「信息」）里可同时改「发布日期 / 收录日期」：
       hasOwn 判断「调用方到底有没有带这个字段」，不带就沿用库里原值（COALESCE 兜底）。 */
    const hasPublishedInput = Object.prototype.hasOwnProperty.call(body, 'publishedAt');
    const hasAddedInput = Object.prototype.hasOwnProperty.call(body, 'addedAt');
    const publishedAt = hasPublishedInput ? cleanDate(body.publishedAt) : '';
    const addedAt = hasAddedInput ? cleanDate(body.addedAt) : '';
    if (publishedAt === null || addedAt === null) {
      return json({ ok: false, error: 'bad date' }, 400);
    }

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

    /* ============================================================
           加 ID 时如果这个 ID 在隔离区（已被下架），**直接跳过添加**，不要写进 songs_extra
           （写进去也不会显示，白占行）。
           注意：必须在 INSERT **之前**判断，否则已经写进去了再返回“跳过”就没意义。
           【回退办法】删掉下面这段，回到「先写库、再查隔离区并提示」的旧逻辑。 */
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
      /* 查不到隔离区就照常添加：这个检查是保险，不能因为它让添加失败 */
      console.error('[songs/add] quarantine precheck', err);
    }

    /* line_index 在单条 INSERT 内用子查询计算，避免「先读后写」竞态。
       列按库现状探测（genre / published_at / added_at 任意一个还没迁移都能照常加歌）；
       COALESCE(excluded.x, songs_extra.x) 保证没传或传空时不清掉已有日期。 */
    const hasColumn = async (column) => {
      try {
        await env.DB.prepare('SELECT ' + column + ' FROM songs_extra LIMIT 1').all();
        return true;
      } catch (err) {
        return false;
      }
    };
    const hasGenre = await hasColumn('genre');
    const hasPublished = await hasColumn('published_at');
    const hasAdded = await hasColumn('added_at');

    const cols = ['music_id', 'name', 'category', 'line_index'];
    const placeholders = ['?', '?', '?', '(SELECT COALESCE(MAX(line_index), 99999) + 1 FROM songs_extra)'];
    const params = [musicId, name, category];
    const updates = ['name = excluded.name', 'category = excluded.category'];
    if (hasGenre) {
      cols.push('genre'); placeholders.push('?'); params.push(genre || null);
      updates.push('genre = COALESCE(excluded.genre, songs_extra.genre)');
    }
    if (hasPublished) {
      cols.push('published_at'); placeholders.push('?'); params.push(publishedAt || null);
      updates.push('published_at = COALESCE(excluded.published_at, songs_extra.published_at)');
    }
    if (hasAdded) {
      cols.push('added_at'); placeholders.push('?'); params.push(addedAt || null);
      updates.push('added_at = COALESCE(excluded.added_at, songs_extra.added_at)');
    }
    await env.DB.prepare(
      `INSERT INTO songs_extra (${cols.join(', ')})
       VALUES (${placeholders.join(', ')})
       ON CONFLICT(music_id) DO UPDATE SET ${updates.join(', ')}`
    ).bind(...params).run();

    /* ============================================================
           加入的歌如果已经在「隔离区」里，要提示「该 ID 处在隔离区」。
           隔离区 = 全站下架，写进 songs_extra 也不会在宝库页显示；
           不提示的话站长会以为没生效。
           【回退办法】删掉下面这段查询，把 return 改回 json({ ok: true })。 */
    let quarantined = false;
    try {
      const hit = await env.DB.prepare(
        'SELECT 1 AS hit FROM quarantine_admin WHERE music_id = ? LIMIT 1'
      ).bind(musicId).first();
      quarantined = !!(hit && hit.hit);
    } catch (err) {
      /* 查不到就当没命中：提示是锦上添花，不能因为它让「添加」失败 */
      console.error('[songs/add] quarantine check', err);
    }

    return json({ ok: true, quarantined });
  } catch (err) {
    console.error('[songs/add]', err);
    return json({ ok: false, error: 'server error' }, 500);
  }
}
