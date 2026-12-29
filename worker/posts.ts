// 文章发布接口，用法见 README「发布接口」：
//   GET /api/posts          文章列表
//   GET /api/posts/<slug>   读取一篇
//   PUT /api/posts/<slug>   新建或更新一篇（正文 + 图片）
import { formatPost, parsePost, today, type Frontmatter } from '../src/frontmatter';
import { postSchema } from '../src/post-schema';
import { SITE } from '../src/consts';
import { GitHub, GitHubError, type Change, type RepoFile } from './github';

export interface PublishEnv {
  /** 调用接口的口令，自己定 */
  PUBLISH_TOKEN?: string;
  /** 只对博客仓库有 Contents 读写权限的 GitHub 令牌 */
  GITHUB_TOKEN?: string;
}

const DIR = 'src/content/posts';
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const IMAGE = /^[a-z0-9][\w-]*\.(png|jpe?g|webp|gif|avif|svg)$/i;
const MAX_BYTES = 20 * 1024 * 1024;
const MIN_TOKEN = 20;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

interface Upload {
  markdown: string;
  images: File[];
  /** 编辑前读到的版本；空串表示「必须是新文章」；不传则直接覆盖 */
  sha?: string;
}

export async function posts(request: Request, env: PublishEnv): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    return Response.json(await route(request, env), { headers });
  } catch (error) {
    const { status, message } = describe(error);
    return Response.json({ error: message }, { status, headers });
  }
}

async function route(request: Request, env: PublishEnv): Promise<unknown> {
  if (!env.GITHUB_TOKEN || !env.PUBLISH_TOKEN || env.PUBLISH_TOKEN.length < MIN_TOKEN) {
    throw new HttpError(503, `发布接口还没配置：需要 GITHUB_TOKEN 和至少 ${MIN_TOKEN} 位的 PUBLISH_TOKEN`);
  }
  if (!(await authorized(request, env.PUBLISH_TOKEN))) throw new HttpError(401, '口令不对');

  const github = new GitHub(env.GITHUB_TOKEN);
  const slug = new URL(request.url).pathname.slice('/api/posts/'.length);
  if (!slug) {
    if (request.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return list(github);
  }
  if (!SLUG.test(slug) || slug.length > 80) throw new HttpError(400, '网址名只能用小写字母、数字和连字符');
  if (request.method === 'GET') return read(github, slug);
  if (request.method === 'PUT') return save(github, slug, await readUpload(request));
  throw new HttpError(405, '不支持的请求方法');
}

/** 比较哈希而不是原文，避免从响应时间猜出口令 */
async function authorized(request: Request, token: string): Promise<boolean> {
  const given = request.headers.get('Authorization') ?? '';
  const [a, b] = await Promise.all(
    [given, `Bearer ${token}`].map((s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))),
  );
  return crypto.subtle.timingSafeEqual(a, b);
}

function describe(error: unknown): { status: number; message: string } {
  if (error instanceof HttpError) return error;
  if (error instanceof GitHubError) {
    if (error.status === 401) return { status: 502, message: 'GitHub 令牌无效或已过期，请在 Cloudflare 里更新 GITHUB_TOKEN' };
    if (error.status === 403 || error.status === 404) return { status: 502, message: 'GitHub 令牌没有仓库的 Contents 读写权限' };
    if (error.status === 409 || error.status === 422) return { status: 409, message: `仓库刚好有别的更新，请重试（${error.message}）` };
    return { status: 502, message: `GitHub 出错：${error.message}` };
  }
  console.error(error);
  return { status: 500, message: '接口内部出错' };
}

async function list(github: GitHub): Promise<{ slugs: string[] }> {
  const files = await github.list(await github.head(), DIR);
  const slugs = files.map((f) => /^([^/]+?)(?:\/index)?\.md$/.exec(f.path.slice(DIR.length + 1))?.[1]);
  return { slugs: slugs.filter((s) => s !== undefined) };
}

/** 文章有两种放法：slug.md，或带图片的 slug/index.md */
function findPost(files: RepoFile[], slug: string): RepoFile | undefined {
  return files.find((f) => f.path === `${DIR}/${slug}/index.md` || f.path === `${DIR}/${slug}.md`);
}

async function read(github: GitHub, slug: string): Promise<{ slug: string; sha: string; markdown: string }> {
  const post = findPost(await github.list(await github.head(), DIR), slug);
  if (!post) throw new HttpError(404, '没有这篇文章');
  return { slug, sha: post.sha, markdown: await github.read(post.sha) };
}

async function readUpload(request: Request): Promise<Upload> {
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES) throw new HttpError(413, '一次最多上传 20 MB');
  if (!request.headers.get('Content-Type')?.startsWith('multipart/form-data')) {
    return { markdown: await request.text(), images: [] };
  }
  const form = await request.formData().catch(() => {
    throw new HttpError(400, '表单格式有误');
  });
  const markdown = form.get('markdown');
  const sha = form.get('sha');
  if (markdown === null) throw new HttpError(400, '缺少 markdown 字段');
  return {
    markdown: typeof markdown === 'string' ? markdown : await markdown.text(),
    images: form.getAll('images').filter((f): f is File => typeof f !== 'string'),
    sha: typeof sha === 'string' ? sha : undefined,
  };
}

async function save(github: GitHub, slug: string, upload: Upload) {
  const head = await github.head();
  const files = await github.list(head, DIR);
  const current = findPost(files, slug);
  if (upload.sha === '' && current) throw new HttpError(409, '这个网址名已经有文章了，换一个');
  if (upload.sha && upload.sha !== current?.sha) throw new HttpError(409, '这篇文章在别处被改过，请重新打开后再编辑');

  const existing = current && normalize(parse(await github.read(current.sha)), slug);
  const { data, body } = normalize(parse(upload.markdown), slug, existing?.data);
  const result = { slug, url: `${SITE.url}/posts/${slug}/`, created: !current, draft: data.draft };
  if (existing && !upload.images.length && formatPost(data, body) === formatPost(existing.data, existing.body)) {
    return { ...result, changed: false }; // 内容没变就不提交，知识库可以放心整批重传
  }
  // 改动已公开的旧文章时，自动标上更新日期
  if (existing && !existing.data.draft && !data.draft && data.pubDate < today() && data.updatedDate === existing.data.updatedDate) {
    data.updatedDate = today();
  }

  // 新文章用 slug/index.md；旧文章位置不变，直到要放图片时才移进目录
  const folder = `${DIR}/${slug}`;
  const path = current && !upload.images.length ? current.path : `${folder}/index.md`;
  const stored = files.filter((f) => f.path.startsWith(`${folder}/`)).map((f) => f.path.slice(folder.length + 1));
  checkImages(body, upload.images, path === `${folder}/index.md` ? stored : []);

  const changes: Change[] = [{ path, content: formatPost(data, body) }];
  if (current && current.path !== path) changes.push({ path: current.path, content: null });
  for (const image of upload.images) {
    changes.push({ path: `${folder}/${image.name}`, content: new Uint8Array(await image.arrayBuffer()) });
  }
  await github.commit(head, `post: ${current ? '更新' : '发布'}《${data.title}》`, changes);
  return { ...result, changed: true };
}

function parse(markdown: string): ReturnType<typeof parsePost> {
  try {
    return parsePost(markdown);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
}

/** 补全缺少的字段，并用网站构建时的同一套规则校验 */
function normalize({ data, body }: ReturnType<typeof parsePost>, slug: string, existing?: Frontmatter) {
  const given: Frontmatter = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== ''));
  if (typeof given.tags === 'string') given.tags = given.tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean);

  // 没写标题就用正文开头的一级标题，页面上已有标题，正文里不再重复
  const heading = /^# +(.+)\n*/.exec(body);
  if (heading && (!given.title || given.title === heading[1].trim())) {
    given.title = heading[1].trim();
    body = body.slice(heading[0].length);
  }
  if (!body.trim()) throw new HttpError(400, '正文是空的');

  const merged: Frontmatter = { title: slug, description: summarize(body), pubDate: today(), ...existing, ...given };
  const result = postSchema.safeParse(merged);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, `frontmatter 的 ${issue.path.join('.')} 有误（${issue.message}）`);
  }
  const post = result.data;
  if (post.tags.some((t) => !t.trim() || /[/\\?#%]/.test(t))) throw new HttpError(400, '标签不能为空，也不能包含 / \\ ? # %');

  const day = (date: Date) => date.toISOString().slice(0, 10);
  return {
    body,
    data: {
      title: post.title,
      description: post.description,
      pubDate: day(post.pubDate),
      updatedDate: post.updatedDate && day(post.updatedDate),
      category: post.category,
      tags: post.tags,
      kind: post.kind,
      featured: post.featured,
      draft: post.draft,
    },
  };
}

function summarize(body: string): string {
  const text = body
    .replace(/```[\s\S]*?(```|$)/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s*(?:#+|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 80 ? `${text.slice(0, 80)}…` : text || '…';
}

/** 正文引用了不存在的本地图片会让整个网站构建失败，所以先拦下 */
function checkImages(body: string, images: File[], stored: string[]): void {
  for (const { name } of images) {
    if (!IMAGE.test(name)) throw new HttpError(400, `图片名「${name}」不可用：只能用字母、数字、- 和 _，格式为 png/jpg/webp/gif/avif/svg`);
  }
  const available = new Set([...stored, ...images.map((f) => f.name)]);
  const prose = body.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');
  const missing = [...prose.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)]
    .map((m) => m[1])
    .filter((src) => !/^(https?:|data:|\/)/i.test(src) && !available.has(src.replace(/^\.\//, '')));
  if (missing.length) throw new HttpError(400, `正文引用的图片没有上传：${missing.join('、')}`);
}
