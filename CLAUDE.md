# X to Markdown - 项目开发文档

## Working Rules

1. **称呼规则**: 每次回复前必须使用"Boss"作为称呼。

2. **决策确认**: 遇到不确定的代码设计问题时，必须先询问 Boss，不得直接行动。

3. **代码兼容性**: 不能写兼容性代码，除非 Boss 主动要求。
4. **编码格式**：utf-8格式
   

## 项目概述

Chrome 浏览器扩展，用于将 X (Twitter) 长文页面保存为 Markdown 格式（仅支持长文，不支持普通推文/推文串），支持图片下载和 Obsidian vault 集成。

**核心特性**：
- ✅ 安全方案：DOM 解析 + Mozilla Readability，无封号风险
- ✅ 长文入口识别：支持 `/status/{id}` 长文视图和 `/i/article/{id}`
- ✅ 自动提取：长文标题、正文、作者、日期、图片
- ✅ Markdown 转换：使用 Turndown 库，支持 GFM 扩展
- ✅ 图片下载：自动下载到本地，Markdown 引用本地路径
- ✅ 双保存模式：FileSystem Access API（Obsidian vault）或 Chrome Downloads API

---

## 技术架构

### 核心库

| 库名 | 版本 | 用途 | 大小 |
|-----|------|------|------|
| **Readability.js** | 0.5.0 | Mozilla 内容提取库（Firefox 阅读模式） | 84KB |
| **Turndown** | 7.2.0 | HTML 转 Markdown | 27KB |
| **turndown-plugin-gfm** | 1.0.2 | GFM 扩展（表格、删除线等） | 4KB |

### 文件结构

```
x-long-to-markdown/
├── manifest.json          # Manifest V3 配置
├── popup.html             # 弹出界面
├── popup.css              # 弹出界面样式
├── popup.js               # UI 逻辑 + 文件保存
├── content.js             # 内容提取（使用 Readability）
├── background.js          # 图片跨域获取
├── Readability.js         # Mozilla Readability 库
├── turndown.js            # Turndown 库
├── turndown-plugin-gfm.js # GFM 插件
├── icons/                 # 扩展图标
├── README.md              # 用户文档
├── test.md                # 原始方案文档
└── CLAUDE.md              # 本文档（开发记录）
```

---

## 实现方案演变

### 方案 1：DOM 手写解析（已废弃）

**实现**：`content.js` 手写 `walkNode` 函数遍历 DOM 树

**问题**：
- X 长文 DOM 结构复杂，`<div>` 嵌套层级深
- 文字段落用 `<div>` 而非 `<p>` 标签
- `break` vs `return` 导致重复提取和内容丢失
- 需要针对 X 的 UI 结构编写大量选择器
- 维护成本高（X 改版就失效）

### 方案 2：逆向 GraphQL API（已拒绝）

**参考**：`baoyu-danger-x-to-markdown` skill

**实现**：
- 使用 X 的内部 GraphQL API (`TweetResultByRestId`, `ArticleEntityResultByRestId`)
- 需要用户的 `auth_token` 和 `ct0` cookie
- 返回结构化 JSON（`content_state.blocks`）

**优势**：
- 数据完整、结构化
- 不受页面 UI 变化影响

**致命缺陷**：
- ❌ 违反 X 服务条款
- ❌ 封号风险极高
- ❌ 需要暴露登录 cookie
- ❌ API 可能随时失效

**决策**：用户明确拒绝，不采用此方案

### 方案 3：Readability + Turndown（最终方案）✅

**参考**：`baoyu-url-to-markdown` skill

**核心思路**：
1. **Mozilla Readability**：自动识别页面主要内容（Firefox 阅读模式用的库）
2. **Turndown**：HTML → Markdown 转换（业界标准）
3. **多策略提取**：Readability、JSON-LD、选择器、Body fallback

**优势**：
- ✅ 完全安全，只读取 DOM
- ✅ 自动过滤导航、广告、侧边栏
- ✅ 成熟稳定，被广泛使用
- ✅ 适配各种网页结构
- ✅ Markdown 转换可靠（支持表格、代码块等）

**实现细节**：

#### content.js

```javascript
// 1. Clone document（Readability 会修改 DOM）
const documentClone = document.cloneNode(true);

// 2. 使用 Readability 提取
const article = new Readability(documentClone, {
    charThreshold: 100,
    classesToPreserve: ['highlight', 'code', 'pre']
}).parse();

// 3. 提取图片
const tempDiv = document.createElement('div');
tempDiv.innerHTML = article.content;
const images = [...tempDiv.querySelectorAll('img[src*="pbs.twimg.com"]')]
    .map(img => img.src);

// 4. 使用 Turndown 转 Markdown
const turndownService = new TurndownService({...});
turndownService.use(turndownPluginGfm.gfm);
const contentMarkdown = turndownService.turndown(article.content);

// 5. 返回结构化数据
return {
    type: 'article',
    title: article.title,
    contentMarkdown,  // 已经是 Markdown
    images,
    ...
};
```

#### popup.js

```javascript
// 对于 Readability 提取的文章，直接使用 contentMarkdown
if (data.type === 'article' && data.contentMarkdown) {
    let markdown = data.contentMarkdown;

    // 替换图片 URL 为本地路径
    for (const [remoteUrl, localPath] of localImages.entries()) {
        markdown = markdown.replace(remoteUrl, localPath);
    }

    lines.push(markdown);
}
```

---

## 关键问题修复记录

### 问题 1：文件无扩展名

**现象**：下载的 `.md` 文件和图片都没有扩展名

**原因**：
- 使用 `text/markdown` MIME 类型 + data URL
- Chrome Downloads API 在 Windows 上处理 `text/markdown` 时会忽略 filename 扩展名
- 图片用 `data:image/jpg`（错误 MIME，应为 `image/jpeg`）

**修复**：
```javascript
// 改用 Blob + URL.createObjectURL
function textToObjectUrl(text) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  return URL.createObjectURL(blob);
}

// 图片也用 Blob
const blob = new Blob([buf], { type: resp.contentType }); // 正确的 MIME
const objUrl = URL.createObjectURL(blob);
await downloadViaAPI(objUrl, prefixedImgFilename);
URL.revokeObjectURL(objUrl);
```

### 问题 2：文件内容为空或只有图片链接

**原因**：
- X 长文用 `<div>` 包裹段落，不是 `<p>` 标签
- 手写 `walkNode` 遇到 `<div>` 走 `default` 递归
- 文字被提取为碎片 text node
- `break` 继续走 `default` 导致重复提取

**修复**：改用 Readability，自动识别主要内容

### 问题 3：图片下载失败（403）

**原因**：`pbs.twimg.com` 需要 Referer 头

**修复**：
```javascript
// background.js
const response = await fetch(url, {
    headers: { Referer: 'https://x.com/' }
});
```

### 问题 4：Chrome Downloads API 子目录支持问题

**现象**：filename 包含路径（如 `x-to-markdown/author/file.md`）时丢失扩展名

**原因**：Windows 上 Chrome Downloads API 处理路径时的 bug

**修复**：
```javascript
// 不使用子目录，改用文件名前缀
const prefixedMdFilename = `${safeAuthor}_${mdFilename}`;
const prefixedImgFilename = `${safeAuthor}_${filename}`;

// Markdown 中图片引用
localImages.set(imgUrl, `./${prefixedImgFilename}`);
```

### 问题 5：`/status/{id}` 长文只保存图片无正文（2026-02-22）

**现象**：下载得到的 Markdown 只有图片链接，没有正文。

**原因**：
- 旧的降级提取逻辑按推文串处理 `/status/{id}` 页面，会扫描 conversation 区域并抓取大量图片。
- 长文正文实际位于 `longformRichTextComponent`，不在普通 `tweetText` 节点中。

**修复**：
```javascript
// popup.js：移除简化 fallback，不再注入 extractThread
// 失败时只重注入正式提取脚本（Readability + Turndown + content.js）后重试

// content.js：/status/* 先判断长文容器，再走 extractStatusLongform()
if (isStatusPage && hasStatusLongform()) {
  return extractStatusLongform(url);
}

// 写入前做正文硬校验，正文为空直接报错，不生成坏文件
if (!hasExtractedBody(data)) { throw new Error('没有提取到长文正文'); }
```

---

## 数据流程

### 1. 用户操作流程

```
用户登录 X（浏览器）
    ↓
打开 X 长文页面
    ↓
点击扩展图标 → popup.html
    ↓
选择保存路径（可选）
    ↓
点击"保存"按钮
    ↓
完成：Markdown + 图片保存到本地
```

### 2. 技术流程

```
popup.js: saveBtn click
    ↓
chrome.tabs.sendMessage({ action: 'extract' })
    ↓
content.js: extractContent(url)
    ├─ /status/{id}：检测 longform 容器
    │   ├─ longformRichTextComponent → Turndown → contentMarkdown
    │   └─ 仅在长文区域提取图片 URLs
    └─ /i/article/{id}：Readability.parse() → contentMarkdown
    ↓
popup.js：正文硬校验（为空则中止保存）
    ↓
popup.js: toMarkdown()
    ├─ 拼接 YAML front matter
    ├─ 插入 contentMarkdown
    └─ 替换图片 URL 为本地路径
    ↓
popup.js: 保存流程
    ├─ background.js: fetchImageAsBase64() → 逐个下载图片
    ├─ 生成 Blob URLs
    └─ chrome.downloads.download()
```

### 3. 数据结构

#### content.js 返回的数据

```javascript
{
  type: 'article',
  url: 'https://x.com/...',
  tweetId: '2024480205231051053',    // /status/{id} 长文时
  articleId: '1234567890',           // /i/article/{id} 时
  title: '文章标题',
  author: '作者名',
  authorHandle: 'username',
  date: '2025-02-23T12:00:00Z',
  coverImage: 'https://pbs.twimg.com/...',
  contentMarkdown: '# 标题\n\n正文...',  // 已转换为 Markdown
  images: ['https://pbs.twimg.com/...'],
  textContent: '纯文本内容...'
}
```

#### 生成的 Markdown 格式

```markdown
---
url: "https://x.com/i/article/1234567890"
title: "文章标题"
author: "作者名"
handle: "username"
date: "2025-02-23T12:00:00Z"
source: "x.com"
saved: "2025-02-23T12:30:00Z"
coverImage: "./username_image1.jpg"
articleId: "1234567890"
---

# 文章标题

> **作者名** (@username)
> 2025年2月23日 12:00

正文内容...

![](./username_image2.jpg)

更多内容...
```

---

## 使用说明

### 安装

1. 下载项目文件夹到本地
2. 打开 Chrome：`chrome://extensions/`
3. 启用"开发者模式"
4. 点击"加载已解压的扩展程序"
5. 选择项目文件夹

### 使用

1. **正常登录 X**（浏览器保持登录状态）
2. 打开 X 长文页面（`https://x.com/<user>/status/<id>` 的长文视图，或 `https://x.com/i/article/...`）
3. 点击扩展图标
4. **首次使用**：
   - 选择"选择 Obsidian vault 路径"（推荐）
   - 或使用默认下载目录
5. 点击"保存"
6. 等待提取和下载完成

### 配置选项

- **保存路径**：Obsidian vault 或浏览器下载目录
- **子路径**：在保存路径下的子文件夹（如 `inbox/x-articles`）
- **文件名模式**：推文 ID 或文章标题
- **媒体处理**：始终下载、从不下载、每次询问

---

## 限制与注意事项

### 已知限制

1. **仅支持已登录状态**：必须在浏览器中登录 X
2. **仅支持长文页面**：不支持普通推文和推文串导出
3. **页面需完全加载**：等待长文正文完全显示后再保存
4. **图片格式**：仅支持 `pbs.twimg.com` 的图片
5. **视频不支持**：暂不支持视频下载（只保存封面）

### 浏览器兼容性

- ✅ Chrome / Edge（Manifest V3）
- ❌ Firefox（需要改用 Manifest V2）
- ❌ Safari（API 不兼容）

### FileSystem Access API 限制

- 需要用户手动授权文件夹写入权限
- 每次浏览器重启后需重新授权
- 不支持所有操作系统（主要支持 Chrome 86+）

---

## 未来改进方向

### 短期

- [ ] 支持视频下载（需要解析 m3u8）
- [ ] 支持 GIF 动图
- [ ] 优化图片去重逻辑
- [ ] 添加进度条显示
- [ ] 支持批量保存（多个推文/文章）

### 长期

- [ ] 支持其他平台（Medium、Substack 等）
- [ ] 添加标签和分类功能
- [ ] 支持全文搜索
- [ ] 集成 AI 摘要生成
- [ ] 浏览器书签同步

---

## 开发记录

### 2026-02-22

- ✅ 收敛为“长文专用”提取路径，不再支持推文串导出
- ✅ 修复 `/status/{id}` 长文仅有图片无正文的问题
- ✅ 新增长文容器识别：`twitterArticleRichTextView` / `longformRichTextComponent`
- ✅ 移除 popup 内联 `extractThread` 降级提取逻辑
- ✅ 增加正文硬校验：正文为空时中止保存并提示错误
- ✅ 更新项目文档

### 2025-02-23

- ✅ 删除 GraphQL API 方案（用户拒绝，有封号风险）
- ✅ 集成 Mozilla Readability + Turndown
- ✅ 修复文件扩展名丢失问题（改用 Blob URL）
- ✅ 修复图片下载 403 问题（添加 Referer 头）
- ✅ 修复内容为空问题（改用 Readability）
- ✅ 优化文件命名（使用前缀代替子目录）
- ✅ 更新项目文档

### 初始版本

- ✅ 实现基础框架（popup + content script + background）
- ✅ 支持 FileSystem Access API
- ✅ 支持 Chrome Downloads API
- ✅ 实现图片下载
- ✅ 实现 Markdown 转换

---

## 参考资料

### 相关项目

- [baoyu-url-to-markdown](https://github.com/JimLiu/baoyu-skills/tree/main/skills/baoyu-url-to-markdown) - 启发了 Readability 方案
- [baoyu-danger-x-to-markdown](https://github.com/JimLiu/baoyu-skills/tree/main/skills/baoyu-danger-x-to-markdown) - GraphQL API 方案（已拒绝）

### 技术文档

- [Mozilla Readability](https://github.com/mozilla/readability) - 内容提取库
- [Turndown](https://github.com/mixmark-io/turndown) - HTML 转 Markdown
- [Chrome Extensions Manifest V3](https://developer.chrome.com/docs/extensions/mv3/)
- [FileSystem Access API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_Access_API)

---

## 许可证

MIT License

---

**最后更新**：2026-02-22
**维护者**：zkwhn + Claude (Anthropic)

---

## 增量更新（2026-02-22）

### 本次修复（仅长文场景）

- ✅ 修复 Markdown 标题断行：将 “## + 空行 + 标题正文” 统一为同一行标题。
- ✅ 修复图片块多余空行：清理 [![Image](...)](/.../media/...) 结构中的冗余换行。
- ✅ 修复图片链接未替换为本地路径：增加按 media key 的兜底替换，避免查询参数不一致导致替换失败。

### 保存文件夹行为更新

- ✅ 选择一次文件夹后，会将文件夹标识写入 chrome.storage.local（key: savedFolderLabel）。
- ✅ 每次打开插件会自动读取并显示该已保存文件夹标识。
- ✅ 仅在“重新选择”或“清除”时更新该 local 值。
- ✅ 移除启动时“⚠️ 需要重新授权”提示文案，避免歧义。
- ✅ 若已配置文件夹但当前句柄不可用，保存时会明确报错并要求重新选择，不再静默回退到下载目录。

### 默认配置调整

- ✅ 文件命名默认选项改为“文章标题”（fileNameMode = title）。

**最后更新（增量）**：2026-02-22

---

## 增量更新（2026-02-24）

### 本次修复（保存结构与命名冲突）

- ✅ 保存结构改为扁平化：不再按 X 账号创建单独文件夹，Markdown 直接保存到插件设置路径（及可选子路径）。
- ✅ 图片统一保存到同一个 `imgs` 目录：路径为 `{保存路径}/{subPath}/imgs/`。
- ✅ 图片命名规则升级：采用 `authorHandle_sourceId_mediaKey.ext`，其中 `sourceId` 优先使用 `tweetId`，否则使用 `articleId`。
- ✅ 图片冲突策略升级：同名时永远新建序号文件（`_2`、`_3`...），不覆盖旧图。
- ✅ Markdown 冲突策略升级：同名时自动加序号（`_2`、`_3`...），不覆盖旧文件。

### 影响说明

- ✅ 提升浏览效率：无需进入账号子目录即可查看所有导出的 Markdown。
- ✅ 降低重名覆盖风险：统一 `imgs` 场景下仍可稳定避免文件覆盖。

**最后更新（增量）**：2026-02-24
