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

## 在线写作和发布接口

打开 [jituo.cc/write/](https://jituo.cc/write/)，输入发布口令，就能在手机或电脑上写文章、传图片、改旧文章，也能导入 `.md` 文件。发布等于往 `main` 提交一次，网站随后自动更新。

首次使用要在 Cloudflare 后台的 personal-blog → Settings → Variables and Secrets 里加两个 Secret：

| 名称 | 内容 |
| --- | --- |
| `PUBLISH_TOKEN` | 发布口令，至少 20 位，可用 `openssl rand -hex 24` 生成 |
| `GITHUB_TOKEN` | GitHub fine-grained token，只选 personal-blog 仓库，权限只给 Contents: Read and write |

脚本、快捷指令或知识库可以直接调用同一个接口（`worker/posts.ts`）：

```bash
# 上传一篇 Markdown，网址是 /posts/my-note/；已存在则更新
curl -T note.md -H "Authorization: Bearer $PUBLISH_TOKEN" https://jituo.cc/api/posts/my-note

# 连图片一起上传，正文里用 ![](./a.png) 引用
curl -X PUT -H "Authorization: Bearer $PUBLISH_TOKEN" \
  -F "markdown=<note.md" -F "images=@a.png" https://jituo.cc/api/posts/my-note
```

- frontmatter 可以不写：标题取正文的一级标题，摘要取开头，日期用当天。更新时没写的字段沿用原来的。
- 内容没变时不会产生提交，可以放心重复上传。
- `GET /api/posts` 返回文章列表，`GET /api/posts/<网址名>` 返回原文。
- 仓库是公开的，`draft: true` 的草稿不在网站显示，但在 GitHub 上看得到。

本地调试：在 `.dev.vars` 里写上这两个变量，`npm run build` 后运行 `npx wrangler dev`。注意它会真的提交到 GitHub。

## 目录

- `src/content/posts/` 文章
- `src/pages/` 页面（首页、文章、知识库、标签、搜索、关于）
- `src/components/` 组件
- `src/styles/global.css` 颜色、字体等设计变量
- `src/consts.ts` 站点名、导航、评论配置
- `worker/` 发布接口
