# X to Markdown Chrome Extension

将 X（Twitter）长文页面保存为 Markdown，支持图片本地化和 Obsidian vault 集成。

## 功能

- 仅支持 X 长文页面导出（不是普通推文/推文串）
- 支持两类入口：`/status/{id}` 长文视图、`/i/article/{id}`
- 提取标题、正文、作者、日期、图片
- 使用 Readability + Turndown 转换为 Markdown（含 YAML front matter）
- 图片可下载到本地并替换为本地相对路径
- 支持 FileSystem Access API（直接保存到你选择的文件夹）
- 支持 Chrome Downloads API 回退模式（未选择文件夹时）

## 当前保存行为（重要）

### 1) 选择了保存文件夹（推荐）

保存到：`{你选择的文件夹}/{子路径(可选)}/`

- Markdown 文件直接保存到该目录（扁平，不再按账号建子目录）
- 所有图片统一保存到 `imgs/` 子目录
- 图片命名格式：`authorHandle_sourceId_mediaKey.ext`
- 图片同名：自动追加序号 `_2`、`_3`...（永不覆盖）
- Markdown 同名：自动追加序号 `_2`、`_3`...（永不覆盖）

目录示例：

```text
MyVault/
└── inbox/
    ├── 文章标题.md
    ├── 文章标题_2.md
    └── imgs/
        ├── username_1890012345678901234_AbCdEfGhIjK.jpg
        └── username_1890012345678901234_AbCdEfGhIjK_2.jpg
```

### 2) 未选择保存文件夹（下载目录回退）

- 走 Chrome Downloads API
- Markdown 与图片都会保存到浏览器下载目录（平铺）
- Chrome 负责同名处理（`conflictAction: uniquify`）

## 安装（开发者模式）

1. 打开 `chrome://extensions/`
2. 开启右上角“开发者模式”
3. 点击“加载已解压的扩展程序”
4. 选择当前项目目录

## 使用步骤

1. 在浏览器中登录 X
2. 打开长文页面（`/status/{id}` 长文视图或 `/i/article/{id}`）
3. 点击扩展图标
4. 可选：选择保存文件夹、设置子路径
5. 选择图片处理方式和文件命名方式
6. 点击“保存当前文章”

## 配置项说明

| 设置项 | 说明 |
| --- | --- |
| 保存文件夹 | 选择后使用 FileSystem Access API 直接写入该目录 |
| 子文件夹（可选） | 在保存文件夹下创建子路径；留空则直接写入根目录 |
| 图片处理 | 下载到本地 / 保留远程 URL |
| 文件命名 | 推文 ID / 文章标题 |

## 输出格式示例

```markdown
---
url: "https://x.com/user/status/123456789"
title: "文章标题"
author: "作者名"
handle: "username"
date: "2026-02-24T12:00:00.000Z"
source: "x.com"
saved: "2026-02-24T12:10:00.000Z"
coverImage: "./imgs/username_123456789_AbCdEfGhIjK.jpg"
tweetId: "123456789"
---

# 文章标题

> **作者名** (@username)
> 2026年2月24日 12:00

正文内容...

![](./imgs/username_123456789_AbCdEfGhIjK.jpg)
```

## 支持与限制

支持：

- `https://x.com/<user>/status/<id>`（必须是长文视图）
- `https://x.com/i/article/<id>`
- `twitter.com` 同路径

不支持：

- 普通推文导出
- 推文串导出
- 视频下载

## 项目结构

```text
x-long-to-markdown/
├── manifest.json
├── popup.html
├── popup.css
├── popup.js
├── content.js
├── background.js
├── Readability.js
├── turndown.js
├── turndown-plugin-gfm.js
├── CLAUDE.md
└── icons/
```
