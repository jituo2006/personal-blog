// 访客统计接口：POST /api/visit { path }，记一次浏览并返回最新数字。
// 其余请求都是静态文件，由 Cloudflare 直接返回，不经过这里。
import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import { SITE, STATS } from '../src/consts';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
}

const SITE_HOST = new URL(SITE.url).hostname;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|monitor|curl|wget|python/i;

const SCHEMA = [
  // 每篇页面的累计浏览量
  'CREATE TABLE IF NOT EXISTS pages (path TEXT PRIMARY KEY, views INTEGER NOT NULL)',
  // 每天的全站访客数和浏览量
  'CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY, visitors INTEGER NOT NULL, views INTEGER NOT NULL)',
  // 当天去重用，第二天清空。path 为空串的行表示「今天来过」
  'CREATE TABLE IF NOT EXISTS seen (day TEXT, visitor TEXT, path TEXT, PRIMARY KEY (day, visitor, path)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL)',
];

let today = { day: '', salt: '' };

/** 每天换一个随机盐，并删掉前一天的盐和去重记录，旧的访客标识就无法再还原或关联 */
async function saltFor(db: D1Database, day: string): Promise<string> {
  if (today.day === day) return today.salt;
  await db.batch([
    ...SCHEMA.map((sql) => db.prepare(sql)),
    db.prepare('INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)').bind(day, crypto.randomUUID()),
    db.prepare('DELETE FROM salts WHERE day < ?').bind(day),
    db.prepare('DELETE FROM seen WHERE day < ?').bind(day),
  ]);
  const salt = await db.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first<string>('salt');
  today = { day, salt: salt! };
  return today.salt;
}

async function visitorId(request: Request, salt: string): Promise<string> {
  const raw = [salt, request.headers.get('CF-Connecting-IP'), request.headers.get('User-Agent')].join('|');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return [...new Uint8Array(hash).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 只统计站内真实存在的页面，避免有人用假路径塞满数据库 */
async function isPage(env: Env, path: string): Promise<boolean> {
  if (path.length > 300 || !/^\/([^/?#\\]+\/)*$/.test(path)) return false;
  const res = await env.ASSETS.fetch(new URL(path, SITE.url).href, { method: 'HEAD', redirect: 'manual' });
  return res.status === 200;
}

async function record(request: Request, db: D1Database, path: string): Promise<void> {
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  const visitor = await visitorId(request, await saltFor(db, day));
  const see = db.prepare('INSERT OR IGNORE INTO seen (day, visitor, path) VALUES (?, ?, ?)');
  const [site, page] = await db.batch([see.bind(day, visitor, ''), see.bind(day, visitor, path)]);
  if (!page.meta.changes) return; // 同一天重复打开或刷新同一页，不重复计数
  await db.batch([
    db.prepare('INSERT INTO pages (path, views) VALUES (?, 1) ON CONFLICT (path) DO UPDATE SET views = views + 1').bind(path),
    db
      .prepare(
        'INSERT INTO daily (day, visitors, views) VALUES (?1, ?2, 1) ON CONFLICT (day) DO UPDATE SET visitors = visitors + ?2, views = views + 1',
      )
      .bind(day, site.meta.changes ? 1 : 0),
  ]);
}

async function visit(request: Request, env: Env): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store' };
  const url = new URL(request.url);
  if (request.method !== 'POST') return new Response(null, { status: 405, headers });
  // 只收正式域名上本站页面发来的请求；预览地址和本地调试不计入
  const host = url.hostname.replace(/^www\./, '');
  if (host !== SITE_HOST || request.headers.get('Origin') !== url.origin || BOT.test(request.headers.get('User-Agent') ?? 'bot')) {
    return new Response(null, { status: 204, headers });
  }
  const body = (await request.json().catch(() => null)) as { path?: unknown } | null;
  const path = body?.path;
  if (typeof path !== 'string' || !(await isPage(env, path))) return new Response(null, { status: 400, headers });

  await record(request, env.DB, path);
  if (!STATS.public) return new Response(null, { status: 204, headers });

  const [page, site] = await env.DB.batch<Record<string, number>>([
    env.DB.prepare('SELECT views FROM pages WHERE path = ?').bind(path),
    env.DB.prepare('SELECT SUM(visitors) AS visitors, SUM(views) AS views FROM daily'),
  ]);
  return Response.json(
    { page: page.results[0]?.views ?? 0, visitors: site.results[0].visitors ?? 0, views: site.results[0].views ?? 0 },
    { headers },
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname === '/api/visit') return visit(request, env);
    return env.ASSETS.fetch(request as never) as unknown as Response;
  },
};
