# 九天 · jituo.cc

个人博客，基于 [Astro](https://astro.build)，部署在 Cloudflare。

## 本地运行

需要 Node.js 22.23.4 或更新版本。

```bash
npm install      # 第一次运行前安装依赖
npm run dev      # 本地预览：http://localhost:4321
npm run build    # 构建到 dist/，并生成搜索索引
npm run preview  # 预览构建结果（含搜索）
```

## 写文章

在 `src/content/posts/` 下新建一个 `.md` 文件，文件名就是网址，例如 `my-post.md` → `/posts/my-post/`。

```markdown
---
title: 标题
description: 一句话摘要，显示在卡片和搜索结果里
pubDate: 2026-12-21
category: 前端        # 知识库里的主题
tags: [Astro, 笔记]
kind: note            # essay = 长文，note = 笔记
featured: false       # true 会显示在首页大图位置
draft: false          # true 时只在本地可见
---

正文……
```

## 访客统计

页面打开时会请求 `/api/visit`（代码在 `worker/index.ts`），数字存在 Cloudflare Durable Object（`VisitorStats`）自带的 SQLite 里，首次部署时自动创建。

- **浏览量**：同一位访客同一天多次打开同一页，只算一次。
- **累计访客**：每天的访客数相加，同一个人隔天再来会再算一次。
- 只统计 jituo.cc 上的访问，本地开发、预览地址和常见爬虫不计入。
- 不想公开数字：把 `src/consts.ts` 里的 `STATS.public` 改成 `false`，后台照常统计。

在 Cloudflare 后台打开 Storage & Databases → Durable Objects → `VisitorStats` → Data Studio，实例名填 `site`，可以查询明细：

```sql
SELECT * FROM daily ORDER BY day DESC LIMIT 30;    -- 每天的访客和浏览量
SELECT * FROM pages ORDER BY views DESC LIMIT 20;  -- 最受欢迎的页面
```

本地测试统计功能：`npm run build` 后运行 `npx wrangler dev --host jituo.cc`。

## 目录

- `src/content/posts/` 文章
- `src/pages/` 页面（首页、文章、知识库、标签、搜索、关于）
- `src/components/` 组件
- `src/styles/global.css` 颜色、字体等设计变量
- `src/consts.ts` 站点名、导航、评论和统计配置
- `worker/` 访客统计接口
