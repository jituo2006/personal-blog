import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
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
  }),
});

export const collections = { posts };
