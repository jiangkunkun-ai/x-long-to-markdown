# X to Markdown Chrome Extension

将 X (Twitter) 的长文章和推文串保存为 Markdown 格式，自动下载图片到本地，支持 Obsidian vault 路径。

## ✨ 功能

- 📄 **X Article** 长文章完整提取（标题、段落、图片、列表、引用）
- 🧵 **Tweet Thread** 推文串提取
- 🖼️ **图片本地化**：自动下载图片到 `imgs/` 目录，并在 Markdown 中使用本地相对路径
- 📋 **YAML Front Matter**：包含 URL、作者、日期、来源等元信息
- 📁 **自定义保存路径**：支持设置 Obsidian vault 的相对路径

## 📦 安装方法（开发者模式）

1. 打开 Chrome 浏览器，访问 `chrome://extensions/`
2. 右上角开启 **「开发者模式」**
3. 点击 **「加载已解压的扩展程序」**
4. 选择本项目目录：`c:\Users\zkwhn\Desktop\x-long-to-markdown`
5. 扩展安装完成，工具栏会出现图标

## ⚙️ 配置说明

点击工具栏中的扩展图标，在弹出窗口中配置：

| 设置项 | 说明 |
|--------|------|
| **保存路径** | 相对于 Chrome 下载目录的子文件夹路径，例如 `Obsidian/X文章` |
| **图片处理** | 下载到本地（推荐）/ 保留远程 URL |
| **文件命名** | 按推文 ID 命名 / 按文章标题命名 |

### 保存路径示例

如果设置路径为 `Obsidian/X文章`，文件将保存到：

```
C:\Users\你的名字\Downloads\
└── Obsidian\
    └── X文章\
        └── 作者名\
            ├── 1234567890.md        ← Markdown 文件
            └── imgs\
                ├── image1.jpg       ← 本地图片
                └── image2.png
```

### 与 Obsidian 集成

**方法一（推荐）**：将 Chrome 的默认下载目录设置为 Obsidian vault 所在目录，然后在扩展中配置子文件夹路径。

**方法二**：使用 Obsidian 的 [Obsidian Local REST API](https://github.com/coddingtonbear/obsidian-local-rest-api) 插件配合后续版本的扩展实现直接写入。

## 📄 输出格式

```markdown
---
url: "https://x.com/user/status/123456789"
title: "文章标题"
author: "作者名"
handle: "username"
date: "2024-01-01T12:00:00.000Z"
source: "x.com"
saved: "2024-01-15T08:30:00.000Z"
coverImage: "./imgs/cover.jpg"
---

# 文章标题

> **作者名** (@username)  
> 2024年1月1日 12:00

正文内容...

![图片说明](./imgs/image1.jpg)
```

## 🌐 支持的页面

- `https://x.com/<用户名>/status/<ID>` — 推文 / 推文串
- `https://x.com/i/article/<ID>` — X Article 长文章
- `https://twitter.com/...` — 同上

## ⚠️ 注意事项

- 使用前请确保文章页面已完全加载（滚动到底部）
- 图片下载依赖 Chrome Downloads API，文件会保存到下载目录
- 部分 X 内容需要登录才能查看，请确保在已登录状态下使用
- 本扩展使用 DOM 解析方式，不调用任何第三方 API

## 📂 项目结构

```
x-long-to-markdown/
├── manifest.json      # 扩展配置
├── popup.html         # 弹出窗口
├── popup.css          # 弹出窗口样式
├── popup.js           # 弹出窗口逻辑
├── content.js         # 内容提取脚本（注入到页面）
├── markdown.js        # Markdown 转换引擎
├── background.js      # 后台服务（文件下载）
└── icons/             # 扩展图标
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
