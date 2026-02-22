X Long Article to Markdown Chrome Extension
将 X (Twitter) 长文章保存为 Markdown 格式，图片下载到本地，保存路径指向 Obsidian vault。

User Review Required
IMPORTANT

核心设计决策：本插件采用 DOM 直接解析 方式提取文章内容，而非参考项目中的逆向工程 API 方式。这意味着：

✅ 无需认证 token，无 API 封禁风险
✅ 直接从当前页面提取已渲染的内容
⚠️ 需要用户先在浏览器中打开并完整加载文章页面
WARNING

Chrome 扩展限制：Chrome 扩展无法直接写入任意本地路径（如 Obsidian vault）。解决方案是使用 Chrome Downloads API 将文件下载到指定目录。用户需要在 Chrome 设置中允许扩展访问下载位置，或者每次选择保存路径。

备选方案：如果你希望完全自动保存到 Obsidian vault 而无需每次确认，可以考虑增加一个本地 Node.js 小服务（Native Messaging Host）。请告诉我你的偏好。

Proposed Changes
Chrome Extension Core
[NEW] 
manifest.json
Manifest V3 配置
权限：activeTab, storage, downloads, scripting
Content script 匹配 *://x.com/* 和 *://twitter.com/*
Background service worker
Popup 页面
[NEW] 
popup.html
设置界面：配置 Obsidian vault 保存路径（下载子目录名）
「保存当前文章」按钮
状态显示（保存成功/失败/进度）
媒体下载选项（始终下载 / 从不下载 / 每次询问）
[NEW] 
popup.js
读取/保存设置到 chrome.storage.local
点击保存按钮时向 content script 发消息提取内容
收到内容后交给 background script 处理下载
[NEW] 
popup.css
Popup 样式，深色主题匹配 X 风格
Content Extraction
[NEW] 
content.js
DOM 解析引擎，支持两种 X 内容类型：

X Article（长文章 /i/article/）：

定位文章容器 article 元素
提取标题（h1 或 [data-testid="article-title"]）
逐段提取正文内容：段落、标题、列表、引用、代码块
提取所有 <img> 标签的 src，收集图片 URL 列表
Tweet Thread（推文串）：

定位所有来自同一作者的推文
拼接推文文本
收集媒体（图片、GIF）
输出格式：返回结构化对象 { title, author, url, content, images[] } 给 popup/background

Markdown Conversion
[NEW] 
markdown.js
将结构化内容转为 Markdown 字符串
YAML front matter：url, author, title, date, source: x.com
标题 → # / ## / ###
段落 → 普通文本 + 空行
列表 → -  / 1. 
引用 → > 
代码块 → ```
图片 → ![alt](本地相对路径) （下载后替换 URL）
处理推文中的链接、@mention、#hashtag
Download & File Management
[NEW] 
background.js
Background service worker 负责文件下载：

接收 popup 发来的 markdown 内容和图片 URL 列表
从 chrome.storage.local 读取保存路径设置
使用 chrome.downloads.download() 下载每张图片到 {savePath}/imgs/ 目录
将 Markdown 中的远程图片 URL 替换为本地相对路径 ./imgs/filename.jpg
将最终 Markdown 文本创建为 Blob，通过 chrome.downloads.download() 保存为 
.md
 文件
文件命名规则：{author}-{tweetId}.md 或 {article-title}.md
Assets
[NEW] 
icons/
插件图标 16x16, 48x48, 128x128（使用简单的 X→MD 风格图标）
Verification Plan
Manual Verification（推荐）
在 Chrome 中加载解压的扩展：chrome://extensions/ → 开发者模式 → 加载已解压的扩展程序 → 选择 c:\Users\zkwhn\Desktop\x-long-to-markdown 目录
打开一篇 X 长文章（Article）页面
点击插件图标，设置保存路径
点击「保存」按钮
验证：
.md
 文件内容格式正确（YAML front matter + 正文）
图片已下载到 imgs/ 子目录
Markdown 中的图片引用为本地相对路径
在 Obsidian 中打开确认渲染正确
Browser Tool Verification
使用浏览器工具加载扩展并在 X 页面上测试基本提取流程