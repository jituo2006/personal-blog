---
title: Astro 内容集合速查
description: 用 Content Collections 管理博客文章：定义、查询、渲染，一页看完。
pubDate: 2026-12-20
category: 前端
tags: [Astro, 速查]
kind: note
---

内容集合（Content Collections）是 Astro 管理 Markdown 文章的方式，能给每篇文章的 frontmatter 加上类型校验。

## 定义集合

在 `src/content.config.ts` 里定义：

```ts
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.md' }),
  schema: z.object({
    title: z.string(),
    pubDate: z.coerce.date(),
  }),
});

export const collections = { posts };
```

## 查询与渲染

```astro
---
import { getCollection, render } from 'astro:content';
const posts = await getCollection('posts');
const { Content } = await render(posts[0]);
---
<Content />
```

## 常见坑

| 现象 | 原因 |
| --- | --- |
| 构建报 frontmatter 错误 | 字段类型和 schema 不符，比如日期写成了中文 |
| 新文章不显示 | 设置了 `draft: true`，只在本地开发时可见 |
