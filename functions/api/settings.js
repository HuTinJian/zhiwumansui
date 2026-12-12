/* ============================================================
   织雾满穗 · 网站设置
   GET  /api/settings        公开读取（带默认值）
   POST /api/settings        保存（需登录 + 同源）
   ------------------------------------------------------------
   所有可改内容集中在一张 site_settings 单行表里，存 JSON。
   前端 js/site-settings.js 按 data-site-setting / data-site-setting-html /
   data-site-setting-lines / data-site-href 把值填进页面。
   新增字段：在 DEFAULTS 加一行，后台设置面板会按同一份键读出来。
   【回退办法】删掉本文件与 site_settings 表；前端脚本找不到接口会自动跳过，
   页面回到 HTML 里写死的兜底值。
   ============================================================ */

import { json, checkAuth, requireSameOrigin } from './_utils.js';

const DEFAULTS = {
  'site.title': '织雾满穗',
  'site.eyebrow': '持续更新中',
  'site.version': '预览版',
  'home.desc': '一个小而认真的个人站点。<br>这里会陆续放上各种资料库和在线小工具，不追求数量，只求打开就能用。',
  'home.about': '网站上的所有事情，我<b>只能周末处理，主要是周六</b>；其余时间要学习。<br>消息可能回得慢一点，请见谅 —— 周末我会统一看。',
  'site.costAmount': '¥342.09',
  'site.costDate': '2026-12-12',
  'contact.qqGroup': '1125311966',
  'contact.biliUrl': 'https://space.bilibili.com/1270782400',
  'contact.email': '2560803486@qq.com',
  'contact.qqPersonal': '2560803486',
  'roblox.intro': 'Roblox 游戏内可用的音乐与音效 ID，欢迎进群投稿补充；支持关键词搜索、分类筛选、一键复制、收藏与个人隔离区。'
};

const KEYS = Object.keys(DEFAULTS);

function parseObject(text, fallback) {
  try {
    const obj = JSON.parse(text);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : fallback;
  } catch (e) {
    return fallback;
  }
}

async function readStored(env) {
  const row = await env.DB.prepare(`SELECT data FROM site_settings WHERE id = 1`).first();
  return row ? parseObject(row.data, {}) : {};
}

export async function onRequestGet(context) {
  const { env } = context;
  try {
    const stored = await readStored(env);
    const data = {};
    KEYS.forEach(k => { data[k] = stored[k] !== undefined ? String(stored[k]) : DEFAULTS[k]; });
    return json({ ok: true, data });
  } catch (err) {
    console.error('[settings GET]', err);
    return json({ ok: true, data: DEFAULTS });
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!requireSameOrigin(request)) return json({ ok: false, error: 'bad origin' }, 403);
  if (!(await checkAuth(request, env))) return json({ ok: false, error: 'unauthorized' }, 401);

  try {
    const body = await request.json();
    const source = body && body.settings ? body.settings : body;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      return json({ ok: false, error: 'invalid settings' }, 400);
    }

    const current = await readStored(env);
    const next = {};
    KEYS.forEach(k => { next[k] = current[k] !== undefined ? String(current[k]) : DEFAULTS[k]; });

    let changed = 0;
    for (const k of KEYS) {
      if (source[k] === undefined) continue;
      const value = String(source[k] == null ? '' : source[k]).slice(0, 20000);
      if (next[k] !== value) changed++;
      next[k] = value;
    }
    if (!changed) return json({ ok: true, data: next, unchanged: true });

    await env.DB.prepare(
      `INSERT INTO site_settings (id, data, updated_at) VALUES (1, ?, datetime('now', 'localtime'))
       ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
    ).bind(JSON.stringify(next)).run();

    return json({ ok: true, data: next });
  } catch (err) {
    console.error('[settings POST]', err);
    return json({ ok: false, error: 'server error', message: 'server error' }, 500);
  }
}
