// 访客统计接口：POST /api/visit { path }，记一次浏览并返回最新数字。
// 其余请求都是静态文件，由 Cloudflare 直接返回，不经过这里。
import { DurableObject } from 'cloudflare:workers';
import { SITE, STATS } from '../src/consts';

interface Env {
  ASSETS: Fetcher;
  STATS_DB: DurableObjectNamespace<VisitorStats>;
}

interface Totals {
  page: number;
  visitors: number;
  views: number;
}

const SITE_HOST = new URL(SITE.url).hostname;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|monitor|curl|wget|python/i;

/** 统计数据库：全站共用一个实例，数据存在它自带的 SQLite 里 */
export class VisitorStats extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`
      -- 每个页面的累计浏览量
      CREATE TABLE IF NOT EXISTS pages (path TEXT PRIMARY KEY, views INTEGER NOT NULL);
      -- 每天的全站访客数和浏览量
      CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY, visitors INTEGER NOT NULL, views INTEGER NOT NULL);
      -- 当天去重用，第二天清空。path 为空串的行表示「今天来过」
      CREATE TABLE IF NOT EXISTS seen (day TEXT, visitor TEXT, path TEXT, PRIMARY KEY (day, visitor, path)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);
    `);
  }

  async visit(path: string, client: string): Promise<Totals> {
    const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
    const visitor = await sha256(this.saltFor(day) + client);
    this.ctx.storage.transactionSync(() => this.record(day, visitor, path));

    const page = this.sql.exec<{ views: number }>('SELECT views FROM pages WHERE path = ?', path).one();
    const site = this.sql
      .exec<{ visitors: number; views: number }>('SELECT SUM(visitors) AS visitors, SUM(views) AS views FROM daily')
      .one();
    return { page: page.views, ...site };
  }

  private record(day: string, visitor: string, path: string): void {
    // 同一天重复打开或刷新同一页，不重复计数
    if (!this.firstSeen(day, visitor, path)) return;
    const newVisitor = this.firstSeen(day, visitor, '') ? 1 : 0;
    this.sql.exec('INSERT INTO pages (path, views) VALUES (?, 1) ON CONFLICT (path) DO UPDATE SET views = views + 1', path);
    this.sql.exec(
      `INSERT INTO daily (day, visitors, views) VALUES (?1, ?2, 1)
       ON CONFLICT (day) DO UPDATE SET visitors = visitors + ?2, views = views + 1`,
      day,
      newVisitor,
    );
  }

  private firstSeen(day: string, visitor: string, path: string): boolean {
    const rows = this.sql.exec('INSERT OR IGNORE INTO seen (day, visitor, path) VALUES (?, ?, ?) RETURNING 1', day, visitor, path);
    return rows.toArray().length > 0;
  }

  /** 每天换一个随机盐，并删掉之前的盐和去重记录，旧的访客标识就无法再还原或关联 */
  private saltFor(day: string): string {
    const [row] = this.sql.exec<{ salt: string }>('SELECT salt FROM salts WHERE day = ?', day).toArray();
    if (row) return row.salt;
    const salt = crypto.randomUUID();
    this.sql.exec('DELETE FROM salts');
    this.sql.exec('DELETE FROM seen');
    this.sql.exec('INSERT INTO salts (day, salt) VALUES (?, ?)', day, salt);
    return salt;
  }
}

async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 只统计站内真实存在的页面，避免有人用假路径塞满数据库 */
async function isPage(env: Env, path: string): Promise<boolean> {
  if (path.length > 300 || !/^\/([^/?#\\]+\/)*$/.test(path)) return false;
  const res = await env.ASSETS.fetch(new URL(path, SITE.url), { method: 'HEAD', redirect: 'manual' });
  return res.status === 200;
}

async function visit(request: Request, env: Env): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store' };
  const url = new URL(request.url);
  if (request.method !== 'POST') return new Response(null, { status: 405, headers });
  // 只收正式域名上本站页面发来的请求；预览地址和本地调试不计入
  const host = url.hostname.replace(/^www\./, '');
  const userAgent = request.headers.get('User-Agent') ?? 'bot';
  if (host !== SITE_HOST || request.headers.get('Origin') !== url.origin || BOT.test(userAgent)) {
    return new Response(null, { status: 204, headers });
  }
  const body = await request.json<{ path?: unknown } | null>().catch(() => null);
  const path = body?.path;
  if (typeof path !== 'string' || !(await isPage(env, path))) return new Response(null, { status: 400, headers });

  // locationHint 只在第一次创建时生效：把数据放在亚太，离读者近一些
  const stats = env.STATS_DB.get(env.STATS_DB.idFromName('site'), { locationHint: 'apac' });
  const totals = await stats.visit(path, `${request.headers.get('CF-Connecting-IP')}|${userAgent}`);
  return STATS.public ? Response.json(totals, { headers }) : new Response(null, { status: 204, headers });
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/api/visit') return visit(request, env);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
