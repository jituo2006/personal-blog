import { z } from 'astro/zod';

/** 文章 frontmatter 的字段。网站构建和发布接口共用，接口收下的文章一定能构建通过 */
export const postSchema = z.object({
  title: z.string(),
  description: z.string(),
  pubDate: z.coerce.date(),
  updatedDate: z.coerce.date().optional(),
  // 知识库分类，例如「前端」「随笔」「工具」
  category: z.string().default('随笔'),
  tags: z.array(z.string()).default([]),
  // essay = 杂志式长文；note = 知识库笔记
  kind: z.enum(['essay', 'note']).default('essay'),
  featured: z.boolean().default(false),
  draft: z.boolean().default(false),
});
