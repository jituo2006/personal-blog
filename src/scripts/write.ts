// 写作台的交互。接口在 worker/posts.ts
import { formatPost, parsePost, today, type Frontmatter } from '../frontmatter';
import { clearDraft, loadDraft, saveDraft } from './draft-store';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const login = $<HTMLFormElement>('login');
const editor = $<HTMLFormElement>('editor');
const picker = $<HTMLSelectElement>('open');
const fileInput = $<HTMLInputElement>('files');
const preview = $<HTMLIFrameElement>('preview');
const toggle = $<HTMLButtonElement>('toggle');
const publishButton = $<HTMLButtonElement>('publish');
const titles: Record<string, string> = JSON.parse($('desk').dataset.titles!);

const field = (name: string) => editor.elements.namedItem(name) as HTMLInputElement;
const body = editor.elements.namedItem('body') as HTMLTextAreaElement;
const TEXT_FIELDS = ['title', 'body', 'slug', 'pubDate', 'description', 'category', 'kind', 'tags'];
const CHECK_FIELDS = ['featured', 'draft'];

let sha = '';
let images: File[] = [];
let dirty = false;
let saveTimer = 0;

// ---------- 接口 ----------

class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function api<T>(path = '', init: RequestInit = {}): Promise<T> {
  // 口令只能是 ASCII；误输入中文时 fetch 会直接抛错，编码后交给接口判断
  const token = encodeURI(localStorage.getItem('publish-token') ?? '');
  const res = await fetch(`/api/posts${path}`, { ...init, headers: { Authorization: `Bearer ${token}` } }).catch(() => {
    throw new ApiError(0, '网络不通，内容已保存在本机，稍后再试');
  });
  const data = await res.json().catch(() => ({ error: `接口没有响应（${res.status}）` }));
  if (!res.ok || data.error) throw new ApiError(res.status, data.error);
  return data;
}

// ---------- 状态提示 ----------

function say(message: string | (string | Node)[], isError = false): void {
  const el = $('status');
  el.classList.toggle('error', isError);
  el.replaceChildren(...(typeof message === 'string' ? [message] : message));
}

function link(href: string, text: string): HTMLAnchorElement {
  return Object.assign(document.createElement('a'), { href, textContent: text, target: '_blank' });
}

/** 执行一个操作，出错时把原因显示出来；口令失效则回到登录 */
async function attempt(action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return showLogin(error.message);
    say((error as Error).message, true);
  }
}

// ---------- 登录 ----------

function showLogin(message = ''): void {
  editor.hidden = true;
  login.hidden = false;
  login.querySelector('.message')!.textContent = message;
}

async function enter(): Promise<void> {
  const { slugs } = await api<{ slugs: string[] }>();
  picker.replaceChildren(new Option('新文章', ''), ...slugs.sort().map((s) => new Option(titles[s] ?? s, s)));
  picker.value = sha ? field('slug').value : '';
  login.hidden = true;
  editor.hidden = false;
}

login.addEventListener('submit', async (event) => {
  event.preventDefault();
  localStorage.setItem('publish-token', (login.elements.namedItem('token') as HTMLInputElement).value.trim());
  await enter().catch((error: Error) => showLogin(error.message));
});

// ---------- 表单 ----------

function fill(data: Frontmatter, text: string): void {
  const asText = (value: unknown) => (value === undefined || value === null ? '' : String(value));
  field('title').value = asText(data.title);
  field('description').value = asText(data.description);
  field('category').value = asText(data.category);
  field('tags').value = Array.isArray(data.tags) ? data.tags.join('，') : asText(data.tags);
  field('kind').value = data.kind === 'essay' ? 'essay' : 'note';
  field('pubDate').value = asText(data.pubDate).slice(0, 10) || today();
  field('featured').checked = data.featured === true;
  field('draft').checked = data.draft === true;
  body.value = text;
}

/** 换一篇文章来编辑；不传内容就是新文章 */
function reset(slug = '', version = '', markdown = ''): void {
  const { data, body: text } = parsePost(markdown);
  fill(data, text);
  sha = version;
  images = [];
  dirty = false;
  clearTimeout(saveTimer);
  field('slug').value = slug || `${today()}-${Math.random().toString(36).slice(2, 6)}`;
  field('slug').readOnly = Boolean(version);
  picker.value = version ? slug : '';
  renderImages();
  showPreview(false);
}

function toMarkdown(): string {
  const text = (name: string) => field(name).value.trim();
  return formatPost(
    {
      title: text('title'),
      description: text('description'),
      pubDate: text('pubDate'),
      category: text('category'),
      tags: text('tags').split(/[,，]/).map((t) => t.trim()).filter(Boolean),
      kind: text('kind'),
      featured: field('featured').checked,
      draft: field('draft').checked,
    },
    body.value,
  );
}

function changed(): void {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(persist, 400);
}

function persist(): void {
  clearTimeout(saveTimer);
  const fields: Record<string, string | boolean> = {};
  for (const name of TEXT_FIELDS) fields[name] = field(name).value;
  for (const name of CHECK_FIELDS) fields[name] = field(name).checked;
  saveDraft({ fields, sha, images }).catch(() => say('浏览器不允许本地保存，请不要关闭页面', true));
}

async function restore(): Promise<void> {
  reset();
  const draft = await loadDraft().catch(() => undefined);
  if (!draft) return;
  for (const name of TEXT_FIELDS) field(name).value = String(draft.fields[name] ?? '');
  for (const name of CHECK_FIELDS) field(name).checked = draft.fields[name] === true;
  ({ sha, images } = draft);
  field('slug').readOnly = Boolean(sha);
  dirty = true;
  renderImages();
  say('已恢复上次没发布的内容');
}

editor.addEventListener('input', (event) => {
  if (event.target !== picker) changed();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && dirty) persist();
});

picker.addEventListener('change', () =>
  attempt(async () => {
    const slug = picker.value;
    const previous = sha ? field('slug').value : '';
    if (dirty && !confirm('当前内容还没发布，要丢弃吗？')) {
      picker.value = previous;
      return;
    }
    try {
      const post = slug ? await api<{ sha: string; markdown: string }>(`/${slug}`) : undefined;
      reset(slug, post?.sha, post?.markdown);
      await clearDraft();
      say('');
    } catch (error) {
      picker.value = previous;
      throw error;
    }
  }),
);

// ---------- 图片和导入 ----------

/** 重新编码照片：去掉拍摄地点等信息，并把长边缩到 2000 像素。小的 PNG、动图和 SVG 保持原样 */
async function prepareImage(file: File): Promise<File> {
  const extension = { 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }[file.type];
  const stem = file.name.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const unique = `${stem || 'img'}-${Math.random().toString(36).slice(2, 6)}`;
  if (extension === 'gif' || extension === 'svg' || (extension && file.size < 1_000_000)) {
    return new File([file], `${unique}.${extension}`, { type: file.type });
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`浏览器打不开图片「${file.name}」，请先转成 JPG 或 PNG`);
  });
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  if (!blob) throw new Error(`图片「${file.name}」处理失败`);
  return new File([blob], `${unique}.jpg`, { type: 'image/jpeg' });
}

/** 正文里已经引用了这张图就改成新文件名，否则插到光标处 */
function placeImage(original: string, name: string): void {
  let found = false;
  body.value = body.value.replace(/(!\[[^\]]*\]\()<?([^)>]+?)>?(\s+"[^"]*")?\)/g, (whole, open, src, title = '') => {
    let path = src;
    try {
      path = decodeURIComponent(src);
    } catch {}
    if (/^https?:/i.test(src) || path.split('/').pop() !== original) return whole;
    found = true;
    return `${open}./${name}${title})`;
  });
  if (found) return;
  const at = body.selectionEnd;
  const before = body.value.slice(0, at);
  const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  body.setRangeText(`${lead}![](./${name})\n\n`, at, at, 'end');
}

async function addFiles(files: File[]): Promise<void> {
  const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name);
  const note = files.find(isMarkdown);
  if (note) {
    const hasText = body.value.trim() || field('title').value.trim();
    if (hasText && !confirm(`用「${note.name}」替换当前内容吗？`)) return;
    const { data, body: text } = parsePost(await note.text());
    const heading = /^# +(.+)\n*/.exec(text);
    const title = data.title ?? heading?.[1].trim() ?? note.name.replace(/\.[^.]*$/, '');
    fill({ ...data, title }, text);
    images = [];
  }
  for (const file of files.filter((f) => f.type.startsWith('image/'))) {
    const image = await prepareImage(file);
    images.push(image);
    placeImage(file.name, image.name);
  }
  renderImages();
  showPreview(false);
  changed();
}

function renderImages(): void {
  $('images').replaceChildren(
    ...images.map((file) => {
      const item = document.createElement('li');
      const img = Object.assign(new Image(), { src: URL.createObjectURL(file), alt: file.name });
      img.onload = () => URL.revokeObjectURL(img.src);
      const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: '移除' });
      remove.onclick = () => {
        images = images.filter((f) => f !== file);
        body.value = body.value.replaceAll(`![](./${file.name})`, '');
        renderImages();
        changed();
      };
      item.append(img, remove);
      return item;
    }),
  );
}

$('attach').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const files = [...fileInput.files!];
  fileInput.value = '';
  attempt(() => addFiles(files));
});
body.addEventListener('paste', (event) => {
  // 从网页或 Word 复制文字时剪贴板也可能带图，有文字就按文字粘贴
  const files = [...event.clipboardData!.files];
  if (!files.length || event.clipboardData!.types.includes('text/plain')) return;
  event.preventDefault();
  attempt(() => addFiles(files));
});
editor.addEventListener('dragover', (event) => event.preventDefault());
editor.addEventListener('drop', (event) => {
  const files = [...event.dataTransfer!.files];
  if (!files.length) return;
  event.preventDefault();
  attempt(() => addFiles(files));
});

// ---------- 预览 ----------

function showPreview(on: boolean): void {
  preview.hidden = !on;
  body.hidden = on;
  toggle.setAttribute('aria-pressed', String(on));
  toggle.textContent = on ? '继续写' : '预览';
}

toggle.addEventListener('click', () =>
  attempt(async () => {
    if (!preview.hidden) return showPreview(false);
    const { marked } = await import('marked');
    // iframe 不允许运行脚本，预览别处拷来的 Markdown 也拿不到口令
    const page = new DOMParser().parseFromString(await marked.parse(body.value), 'text/html');
    page.documentElement.dataset.theme = document.documentElement.dataset.theme;
    for (const style of document.querySelectorAll('link[rel="stylesheet"], style')) page.head.append(style.cloneNode(true));
    page.body.className = 'prose';
    page.body.style.padding = '1rem 1.4rem';
    for (const img of page.querySelectorAll('img')) {
      const src = img.getAttribute('src') ?? '';
      const file = images.find((f) => src === `./${f.name}`);
      if (file) img.src = await dataUrl(file);
      else if (src.startsWith('./')) img.alt = `（已上传的图片 ${src.slice(2)}）`;
    }
    preview.srcdoc = `<!doctype html>${page.documentElement.outerHTML}`;
    showPreview(true);
  }),
);

function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// ---------- 发布 ----------

editor.addEventListener('submit', (event) => {
  event.preventDefault();
  attempt(async () => {
    const slug = field('slug').value;
    const form = new FormData();
    form.set('markdown', toMarkdown());
    form.set('sha', sha);
    // 删掉引用的图片就不用传了
    for (const image of images) if (body.value.includes(image.name)) form.append('images', image);

    persist();
    publishButton.disabled = true;
    say('正在发布…');
    try {
      const result = await api<{ url: string; created: boolean; draft: boolean }>(`/${slug}`, { method: 'PUT', body: form });
      titles[slug] = field('title').value.trim();
      reset();
      await clearDraft();
      if (result.draft) say('草稿已存进仓库，不会在网站上显示。');
      else if (result.created) waitUntilLive(result.url);
      else say(['已提交，网站一两分钟后更新：', link(result.url, result.url)]);
      await enter();
    } finally {
      publishButton.disabled = false;
    }
  });
});

/** 新文章发布后，等到页面真的能打开再告诉作者 */
async function waitUntilLive(url: string): Promise<void> {
  say(['已提交，网站正在更新，一般一两分钟：', link(url, url)]);
  const mine = $('status').firstChild;
  const path = new URL(url).pathname;
  for (let i = 0; i < 30; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    if ($('status').firstChild !== mine) return;
    const res = await fetch(path, { method: 'HEAD', cache: 'no-store' }).catch(() => undefined);
    if (res?.ok) return say(['已上线：', link(url, url)]);
  }
  say(['已提交，但五分钟了网站还没更新，请到 Cloudflare 后台看看构建有没有出错：', link(url, url)], true);
}

// ---------- 启动 ----------

await restore();
if (localStorage.getItem('publish-token')) await enter().catch((error: Error) => showLogin(error.message));
else showLogin();
