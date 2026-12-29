// 读写文章开头的 frontmatter，写作台（浏览器）和发布接口（Worker）共用
import { Document, isSeq, parseDocument } from 'yaml';

export type Frontmatter = Record<string, unknown>;

export function parsePost(markdown: string): { data: Frontmatter; body: string } {
  const text = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const match = /^---\n([\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(text);
  if (!match) return { data: {}, body: text.trim() };
  const doc = parseDocument(match[1] ?? '', { schema: 'core' });
  if (doc.errors.length) throw new Error(`frontmatter 格式有误：${doc.errors[0].message}`);
  const data: unknown = doc.toJS();
  const isObject = typeof data === 'object' && data !== null && !Array.isArray(data);
  return { data: isObject ? (data as Frontmatter) : {}, body: text.slice(match[0].length).trim() };
}

export function formatPost(data: Frontmatter, body: string): string {
  const doc = new Document(data, { keepUndefined: false });
  const tags = doc.get('tags');
  if (isSeq(tags)) tags.flow = true;
  return `---\n${doc.toString({ lineWidth: 0, flowCollectionPadding: false })}---\n\n${body.trim()}\n`;
}

/** 今天的日期（北京时间），格式 2026-12-29 */
export function today(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
}
