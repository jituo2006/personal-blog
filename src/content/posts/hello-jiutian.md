---
title: 你好，九天之上
description: 第一篇文章：为什么要有一个自己的网站，以及这个网站是怎么搭起来的。
pubDate: 2026-12-21
category: 随笔
tags: [建站, Astro]
kind: essay
featured: true
---

终于有了一块属于自己的地方。

社交平台来来去去，算法决定谁能看到你写的东西。一个自己的域名、一份放在自己仓库里的 Markdown，是少数能真正长久保存下来的东西。

## 为什么叫「九天之上」

古人说天有九重，最高的那一重在云层之上。那里没有喧哗，只有星光和风。我希望这里写下的东西，也能有一点那样的开阔与安静。

## 这个网站怎么搭起来的

整个站点是一份 [Astro](https://astro.build) 项目，文章就是一个个 Markdown 文件：

```bash
# 写一篇新文章
touch src/content/posts/my-new-post.md

# 推送后自动上线
git add . && git commit -m "新文章" && git push
```

推送到 GitHub 后，Cloudflare 会自动构建，几分钟后 jituo.cc 就更新了。

> 写作应该是轻的。工具越简单，越能专注在文字本身。

## 接下来

- 把过去散落各处的笔记搬进知识库
- 每月至少写一篇完整的长文
- 慢慢打磨这个网站的样子

---

欢迎常来。
