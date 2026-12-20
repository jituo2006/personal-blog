# 九天之上 · jituo.cc

个人博客，基于 [Astro](https://astro.build)，部署在 Cloudflare。

## 本地运行

需要 Node.js 22.23.4 或更新版本（推荐 24 LTS）。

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

## 目录

- `src/content/posts/` 文章
- `src/pages/` 页面（首页、文章、知识库、标签、搜索、关于）
- `src/components/` 组件
- `src/styles/global.css` 颜色、字体等设计变量
- `src/consts.ts` 站点名、导航、评论配置
