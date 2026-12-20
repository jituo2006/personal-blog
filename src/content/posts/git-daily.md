---
title: Git 日常命令小抄
description: 写博客够用的十几个 Git 命令，按场景整理。
pubDate: 2026-12-19
category: 工具
tags: [Git, 速查]
kind: note
---

## 每天都用

```bash
git status            # 看看改了什么
git add .             # 把改动加入暂存区
git commit -m "说明"   # 提交
git push              # 推送到 GitHub，触发自动部署
```

## 偶尔用

```bash
git log --oneline -10 # 最近 10 次提交
git diff              # 还没暂存的改动
git restore 文件名     # 放弃某个文件的改动
```

## 出错了

如果 `git push` 被拒绝，通常是远端有你本地没有的提交，先拉下来再推：

```bash
git pull --rebase
git push
```
