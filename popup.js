// popup.js

// ─── IndexedDB helpers for persisting FileSystemDirectoryHandle ───────────────
const DB_NAME = 'x2md';
const DB_VERSION = 1;
const STORE = 'handles';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getStoredHandle() {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const req = db.transaction(STORE).objectStore(STORE).get('dirHandle');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch { return null; }
}

async function storeHandle(handle) {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(handle, 'dirHandle');
      tx.oncomplete = resolve;
    });
  } catch { }
}

async function clearHandle() {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete('dirHandle');
      tx.oncomplete = resolve;
    });
  } catch { }
}

// ─── FileSystem Access API helpers ───────────────────────────────────────────

/** Create nested directories and return the leaf directory handle */
async function mkdirp(rootHandle, subPath) {
  if (!subPath) return rootHandle;
  let current = rootHandle;
  for (const part of subPath.split('/').filter(Boolean)) {
    current = await current.getDirectoryHandle(sanitize(part), { create: true });
  }
  return current;
}

/** Write a UTF-8 string to a file in the given directory handle */
async function writeTextFile(dirHandle, filename, content) {
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

/** Write binary (ArrayBuffer) to a file */
async function writeBinaryFile(dirHandle, filename, buffer) {
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(buffer);
  await writable.close();
}

// ─── DOM helpers ─────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const pickFolderBtn = $('pickFolderBtn');
const clearFolderBtn = $('clearFolderBtn');
const folderNameEl = $('folderName');
const saveBtn = $('saveBtn');
const statusBox = $('statusBox');
const subPathInput = $('subPath');
const postTitleSection = $('postTitleSection');
const postTitleInput = $('postTitle');
const mediaModeInputs = document.querySelectorAll('input[name="mediaMode"]');
const fileNameModeInputs = document.querySelectorAll('input[name="fileNameMode"]');
const saveModeInputs = document.querySelectorAll('input[name="saveMode"]');
const FOLDER_LABEL_KEY = 'savedFolderLabel';

let currentDirHandle = null;
let savedFolderLabel = '';

// ─── Status helpers ───────────────────────────────────────────────────────────
function setStatus(msg, type = 'info') {
  statusBox.className = `status-box ${type}`;
  statusBox.innerHTML = msg;
}
function setLoading(msg) {
  statusBox.className = 'status-box loading';
  statusBox.innerHTML = `<span class="spinner"></span>${msg}`;
  saveBtn.disabled = true;
}
function clearStatus() {
  statusBox.className = 'status-box hidden';
  saveBtn.disabled = false;
}

function storageGet(keys) {
  return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
}

function storageSet(values) {
  return new Promise((resolve) => chrome.storage.local.set(values, resolve));
}

function isSupportedLongformUrl(url) {
  return /\/status\/\d+/.test(url) || /\/i\/article\/\d+/.test(url);
}

function isSupportedPostUrl(url) {
  return /\/status\/\d+/.test(url);
}

function requestExtraction(tabId, payload) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, { action: 'extract', ...payload }, (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(result);
    });
  });
}

function hasExtractedBody(data) {
  if (!data) return false;
  if (data.type === 'article') {
    const raw = String(data.contentMarkdown || data.textContent || '');
    const textOnly = raw
      .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return textOnly.length >= 20;
  }
  if (data.type === 'post') {
    const raw = String(data.contentMarkdown || data.textContent || '');
    const textOnly = raw
      .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return textOnly.length >= 1;
  }
  return false;
}

// ─── Load saved settings ──────────────────────────────────────────────────────
async function init() {
  // Load settings
  const s = await storageGet(['subPath', 'mediaMode', 'fileNameMode', 'saveMode', FOLDER_LABEL_KEY]);
  if (s.subPath) subPathInput.value = s.subPath;
  if (s.mediaMode) mediaModeInputs.forEach(r => r.checked = r.value === s.mediaMode);
  if (s.fileNameMode) fileNameModeInputs.forEach(r => r.checked = r.value === s.fileNameMode);
  if (s.saveMode) saveModeInputs.forEach(r => r.checked = r.value === s.saveMode);

  savedFolderLabel = String(s[FOLDER_LABEL_KEY] || '').trim();
  if (savedFolderLabel) {
    showFolder(savedFolderLabel);
  }

  syncSaveModeUI();

  // Load stored directory handle if available.
  // Do not show warning text in UI; re-auth is handled on actual save click.
  currentDirHandle = await getStoredHandle();
  if (!currentDirHandle) return;

  try {
    await currentDirHandle.queryPermission({ mode: 'readwrite' });
    showFolder(currentDirHandle.name || savedFolderLabel);
  } catch {
    currentDirHandle = null;
    await clearHandle();
  }
}

function showFolder(name) {
  folderNameEl.textContent = name;
  folderNameEl.classList.add('selected');
  clearFolderBtn.classList.remove('hidden');
  pickFolderBtn.textContent = '重新选择';
}

function resetFolder() {
  folderNameEl.textContent = '未选择（使用 Chrome 下载目录）';
  folderNameEl.classList.remove('selected');
  clearFolderBtn.classList.add('hidden');
  pickFolderBtn.textContent = '选择文件夹';
}

// ─── Folder picker ────────────────────────────────────────────────────────────
pickFolderBtn.addEventListener('click', async () => {
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    currentDirHandle = handle;
    savedFolderLabel = handle.name;
    await storeHandle(handle);
    await storageSet({ [FOLDER_LABEL_KEY]: handle.name });
    showFolder(handle.name);
  } catch (err) {
    if (err.name !== 'AbortError') {
      setStatus('❌ 文件夹选择失败：' + err.message, 'error');
    }
  }
});

clearFolderBtn.addEventListener('click', async () => {
  currentDirHandle = null;
  savedFolderLabel = '';
  await clearHandle();
  await storageSet({ [FOLDER_LABEL_KEY]: '' });
  resetFolder();
});

// ─── Settings auto-save ───────────────────────────────────────────────────────
function saveSettings() {
  chrome.storage.local.set({
    subPath: subPathInput.value.trim(),
    mediaMode: [...mediaModeInputs].find(r => r.checked)?.value ?? 'download',
    fileNameMode: [...fileNameModeInputs].find(r => r.checked)?.value ?? 'title',
    saveMode: [...saveModeInputs].find(r => r.checked)?.value ?? 'longform',
  });
}
subPathInput.addEventListener('input', saveSettings);
mediaModeInputs.forEach(r => r.addEventListener('change', saveSettings));
fileNameModeInputs.forEach(r => r.addEventListener('change', saveSettings));
saveModeInputs.forEach(r => r.addEventListener('change', () => {
  syncSaveModeUI();
  saveSettings();
}));

function getSaveMode() {
  return [...saveModeInputs].find(r => r.checked)?.value ?? 'longform';
}

function syncSaveModeUI() {
  const saveMode = getSaveMode();
  const isPostMode = saveMode === 'post';
  postTitleSection.classList.toggle('hidden', !isPostMode);
  saveBtn.lastChild.textContent = isPostMode ? ' 保存当前帖子' : ' 保存当前文章';
}

// ─── Main Save action ─────────────────────────────────────────────────────────
saveBtn.addEventListener('click', async () => {
  saveSettings();
  const subPath = subPathInput.value.trim();
  const mediaMode = [...mediaModeInputs].find(r => r.checked)?.value ?? 'download';
  const fileNameMode = [...fileNameModeInputs].find(r => r.checked)?.value ?? 'title';
  const saveMode = getSaveMode();
  const postTitle = postTitleInput.value.trim();

  setLoading('正在获取当前标签页...');

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) { setStatus('❌ 无法获取当前标签页', 'error'); saveBtn.disabled = false; return; }

    const url = tab.url || '';
    if (!url.includes('x.com') && !url.includes('twitter.com')) {
      setStatus('❌ 请在 X (Twitter) 页面使用此扩展', 'error');
      saveBtn.disabled = false;
      return;
    }
    if (saveMode === 'longform' && !isSupportedLongformUrl(url)) {
      setStatus('❌ 长文模式仅支持 X 长文链接', 'error');
      saveBtn.disabled = false;
      return;
    }
    if (saveMode === 'post' && !isSupportedPostUrl(url)) {
      setStatus('❌ 帖子模式仅支持 X 帖子详情页链接', 'error');
      saveBtn.disabled = false;
      return;
    }
    if (saveMode === 'post' && !postTitle) {
      setStatus('❌ 请输入帖子标题', 'error');
      saveBtn.disabled = false;
      return;
    }

    setLoading(saveMode === 'post' ? '正在提取帖子与评论...' : '正在提取文章内容...');

    // Use content script as the only extractor
    let data;
    let method = 'unknown';
    try {
      data = await requestExtraction(tab.id, { url, mode: saveMode, title: postTitle });
      method = 'content-script';
    } catch (e) {
      console.log('[X→MD Popup] Reinjecting content extractor, error:', e.message);
      setLoading('提取脚本未就绪，正在重试...');
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['Readability.js', 'turndown.js', 'turndown-plugin-gfm.js', 'content.js']
        });
        data = await requestExtraction(tab.id, { url, mode: saveMode, title: postTitle });
        method = 'reinjected-content-script';
      } catch (e2) {
        data = { error: '提取失败：' + e2.message };
        method = 'error';
      }
    }

    console.log('[X→MD Popup] Extraction method:', method);
    console.log('[X→MD Popup] Raw data:', JSON.stringify(data).slice(0, 500));

    if (!data || data.error) {
      setStatus('❌ ' + (data?.error || '提取失败，请确保页面已完全加载'), 'error');
      saveBtn.disabled = false;
      return;
    }
    if (!hasExtractedBody(data)) {
      setStatus(saveMode === 'post'
        ? '❌ 没有提取到帖子正文，请确认当前是帖子详情页后重试'
        : '❌ 没有提取到长文正文，请确认当前是长文展开页面后重试', 'error');
      saveBtn.disabled = false;
      return;
    }

    // Generate markdown immediately to debug
    console.log('[X→MD Popup] Data type:', data.type);
    console.log('[X→MD Popup] Has contentMarkdown:', !!data.contentMarkdown);
    console.log('[X→MD Popup] contentMarkdown length:', data.contentMarkdown?.length);
    console.log('[X→MD Popup] Has blocks:', !!data.blocks);
    console.log('[X→MD Popup] blocks length:', data.blocks?.length);

    const testMarkdown = toMarkdown(data, { localImages: new Map() });
    console.log('[X→MD Popup] Generated markdown length:', testMarkdown.length);
    console.log('[X→MD Popup] Generated markdown preview:', testMarkdown.slice(0, 500));

    setLoading(`已提取：${data.title || '无标题'}。正在保存...`);

    if (!currentDirHandle && savedFolderLabel) {
      setStatus('❌ 已配置保存文件夹，但当前不可用。请点击“重新选择”后再保存。', 'error');
      saveBtn.disabled = false;
      return;
    }

    if (currentDirHandle) {
      // ── FileSystem Access API path ──────────────────────────────────────────
      // Re-request permission if needed
      let perm = await currentDirHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        perm = await currentDirHandle.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') {
        setStatus('❌ 没有写入权限，请重新选择文件夹或授权', 'error');
        saveBtn.disabled = false;
        return;
      }

      const relPath = [subPath].filter(Boolean).join('/');
      const saveDir = await mkdirp(currentDirHandle, relPath);

      // Download images if needed
      const localImages = new Map();
      let imageCount = 0;

      if (mediaMode === 'download' && data.images?.length > 0) {
        setLoading(`正在下载 ${data.images.length} 张图片...`);
        const imgDir = await saveDir.getDirectoryHandle('imgs', { create: true });

        for (const imgUrl of data.images) {
          try {
            const resp = await chrome.runtime.sendMessage({ action: 'fetchImage', url: imgUrl });
            if (resp?.buffer) {
              const filename = await getUniqueFilename(imgDir, getImgFilename(imgUrl, data));
              const buf = base64ToBuffer(resp.buffer);
              await writeBinaryFile(imgDir, filename, buf);
              localImages.set(imgUrl, `./imgs/${filename}`);
              imageCount++;
            }
          } catch (e) {
            console.warn('[X→MD] 图片下载失败:', imgUrl, e.message);
          }
        }
      }

      // Build markdown
      const markdown = toMarkdown(data, { localImages });

      // Determine filename
      const mdFilename = await getUniqueFilename(saveDir, getMarkdownFilename(data, fileNameMode));
      await writeTextFile(saveDir, mdFilename, markdown);

      const displayPath = `${currentDirHandle.name}/${relPath ? relPath + '/' : ''}${mdFilename}`;
      setStatus(`✅ 已保存${imageCount > 0 ? `，${imageCount} 张图片` : ''}<br><small>${displayPath}</small>`, 'success');

    } else {
      // ── Fallback: Chrome Downloads API ─────────────────────────────────────
      // Note: Chrome Downloads API on Windows strips extensions when filename contains paths
      // So we download to flat directory with prefixed filenames
      const safeAuthor = sanitize(data.authorHandle || data.author || 'unknown');
      const mdFilename = getMarkdownFilename(data, fileNameMode);
      const prefixedMdFilename = mdFilename.replace(/^(\d{6}_)/, `$1${safeAuthor}_`);

      // Download images via background
      const localImages = new Map();
      let imageCount = 0;

      if (mediaMode === 'download' && data.images?.length > 0) {
        setLoading(`正在下载 ${data.images.length} 张图片...`);
        for (const imgUrl of data.images) {
          try {
            const resp = await chrome.runtime.sendMessage({ action: 'fetchImage', url: imgUrl });
            if (resp?.buffer && resp?.contentType) {
              const prefixedImgFilename = getImgFilename(imgUrl, data);
              const buf = base64ToBuffer(resp.buffer);
              const blob = new Blob([buf], { type: resp.contentType });
              const objUrl = URL.createObjectURL(blob);
              try {
                await downloadViaAPI(objUrl, prefixedImgFilename);
                localImages.set(imgUrl, `./${prefixedImgFilename}`);
                imageCount++;
              } finally {
                URL.revokeObjectURL(objUrl);
              }
            }
          } catch (e) {
            console.warn('[X→MD] 图片下载失败:', imgUrl, e);
          }
        }
      }

      const markdown = toMarkdown(data, { localImages });
      const mdObjUrl = textToObjectUrl(markdown);
      try {
        await downloadViaAPI(mdObjUrl, prefixedMdFilename);
      } finally {
        URL.revokeObjectURL(mdObjUrl);
      }

      setStatus(`✅ 已保存到下载目录：${prefixedMdFilename}${imageCount > 0 ? `<br>下载了 ${imageCount} 张图片` : ''}`, 'success');
    }

  } catch (err) {
    setStatus('❌ 错误：' + err.message, 'error');
  } finally {
    saveBtn.disabled = false;
  }
});

// ─── Utilities ────────────────────────────────────────────────────────────────
function sanitize(str) {
  return String(str || 'unknown').trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'file';
}

function formatDateYYMMDD(dateInput) {
  let d = new Date(dateInput);
  if (isNaN(d.getTime())) d = new Date();
  const yy = String(d.getFullYear() % 100).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function getMarkdownFilename(data, fileNameMode) {
  const datePrefix = formatDateYYMMDD(new Date());
  let stem;
  if (fileNameMode === 'title' && data.title) {
    stem = sanitize(data.title).slice(0, 80);
  } else if (data.tweetId) {
    stem = String(data.tweetId);
  } else if (data.articleId) {
    stem = String(data.articleId);
  } else {
    stem = data.url?.match(/\/article\/(\d+)/)?.[1] || String(Date.now());
  }
  return `${datePrefix}_${stem}.md`;
}

async function getUniqueFilename(dirHandle, filename) {
  const { stem, ext } = splitFilename(filename);
  let candidate = sanitizeFilename(filename);
  let index = 2;
  while (await fileExists(dirHandle, candidate)) {
    candidate = `${stem}_${index}${ext}`;
    index++;
  }
  return candidate;
}

function splitFilename(filename) {
  const normalized = sanitizeFilename(filename);
  const dot = normalized.lastIndexOf('.');
  if (dot <= 0) return { stem: normalized, ext: '' };
  return {
    stem: normalized.slice(0, dot),
    ext: normalized.slice(dot)
  };
}

async function fileExists(dirHandle, filename) {
  try {
    await dirHandle.getFileHandle(filename);
    return true;
  } catch {
    return false;
  }
}

function sanitizeFilename(filename) {
  const { stem, ext } = splitRawFilename(filename);
  const safeStem = sanitize(stem || 'file');
  const safeExt = ext ? `.${sanitize(ext)}` : '';
  return `${safeStem}${safeExt}`;
}

function splitRawFilename(filename) {
  const raw = String(filename || '').trim();
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return { stem: raw || 'file', ext: '' };
  return {
    stem: raw.slice(0, dot),
    ext: raw.slice(dot + 1)
  };
}

function getSourceId(data) {
  if (data?.tweetId) return String(data.tweetId);
  if (data?.articleId) return String(data.articleId);
  const fromUrl = data?.url?.match(/\/(?:status|article)\/(\d+)/)?.[1];
  if (fromUrl) return fromUrl;
  return String(Date.now());
}

function getImgFilename(url, data = {}) {
  try {
    const p = new URL(url);
    const ext = (p.search.match(/[?&]format=(\w+)/) || [])[1] || 'jpg';
    const mediaKey = p.pathname.split('/').pop() || 'image';
    const safeAuthor = sanitize(data.authorHandle || data.author || 'unknown').slice(0, 40);
    const sourceId = sanitize(getSourceId(data));
    return sanitizeFilename(`${safeAuthor}_${sourceId}_${mediaKey}.${ext}`);
  } catch {
    const safeAuthor = sanitize(data?.authorHandle || data?.author || 'unknown').slice(0, 40);
    const sourceId = sanitize(getSourceId(data));
    return sanitizeFilename(`${safeAuthor}_${sourceId}_img_${Date.now()}.jpg`);
  }
}

function base64ToBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function textToObjectUrl(text) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  return URL.createObjectURL(blob);
}

function downloadViaAPI(dataUrl, filename) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download({ url: dataUrl, filename, conflictAction: 'uniquify', saveAs: false }, (id) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(id);
    });
  });
}

// ─── toMarkdown (inline copy so popup.js is self-contained) ──────────────────
function toMarkdown(data, options = {}) {
  const { localImages = new Map() } = options;
  const lines = [];
  const now = new Date().toISOString();

  lines.push('---');
  lines.push(`url: "${esc(data.url)}"`);
  if (data.title) lines.push(`title: "${esc(data.title)}"`);
  if (data.author) lines.push(`author: "${esc(data.author)}"`);
  if (data.authorHandle) lines.push(`handle: "${esc(data.authorHandle)}"`);
  lines.push(`date: "${data.date || now}"`);
  lines.push(`source: "x.com"`);
  lines.push(`saved: "${now}"`);
  if (data.coverImage) {
    const c = localImages.get(data.coverImage) || data.coverImage;
    lines.push(`coverImage: "${esc(c)}"`);
  }
  if (data.tweetId) lines.push(`tweetId: "${data.tweetId}"`);
  lines.push('---', '');

  if (data.title) { lines.push(`# ${data.title}`, ''); }

  if (data.author) {
    const h = data.authorHandle ? ` (@${data.authorHandle})` : '';
    lines.push(`> **${data.author}**${h}  `);
    if (data.date) lines.push(`> ${fmtDate(data.date)}`);
    lines.push('');
  }

  if (data.type === 'post') {
    let markdown = replaceRemoteImagesWithLocalPaths(data.contentMarkdown || '', localImages);
    if (markdown) lines.push(markdown, '');

    const comments = Array.isArray(data.comments) ? data.comments : [];
    if (comments.length > 0) {
      lines.push('## 评论', '');
      comments.forEach((comment, index) => {
        const handle = comment.authorHandle ? ` (@${comment.authorHandle})` : '';
        lines.push(`### ${index + 1}. ${comment.author || '匿名用户'}${handle}`);
        if (comment.date) {
          lines.push(`> ${fmtDate(comment.date)}`);
          lines.push('');
        }
        const commentMarkdown = replaceRemoteImagesWithLocalPaths(comment.contentMarkdown || '', localImages);
        if (commentMarkdown) {
          lines.push(commentMarkdown, '');
        }
      });
    }

    return lines.join('\n').trimEnd() + '\n';
  }

  // For articles extracted with Readability, use contentMarkdown directly
  if (data.type === 'article' && data.contentMarkdown) {
    let markdown = data.contentMarkdown;

    // Replace image URLs with local paths if available
    markdown = replaceRemoteImagesWithLocalPaths(markdown, localImages);

    lines.push(markdown);
  } else {
    // For threads, use block-based rendering
    let prevType = null;
    for (const block of (data.blocks || [])) {
      const gap = prevType && (prevType !== block.type || block.type === 'p');
      if (gap && lines.length) lines.push('');
      switch (block.type) {
        case 'h1': lines.push(`# ${block.text}`); break;
        case 'h2': lines.push(`## ${block.text}`); break;
        case 'h3': lines.push(`### ${block.text}`); break;
        case 'h4': lines.push(`#### ${block.text}`); break;
        case 'p': case 'text': if (block.text) lines.push(block.text); break;
        case 'blockquote': block.text.split('\n').forEach(l => lines.push(`> ${l}`)); break;
        case 'code': lines.push('```', block.text, '```'); break;
        case 'ul': (block.items || []).forEach(i => lines.push(`- ${i}`)); break;
        case 'ol': (block.items || []).forEach((i, n) => lines.push(`${n + 1}. ${i}`)); break;
        case 'image': {
          const src = localImages.get(block.src) || block.src;
          lines.push(`![${block.alt || ''}](${src})`);
          break;
        }
        case 'video': {
          if (block.poster) lines.push(`![Video](${block.poster})`);
          lines.push(`> 🎬 [视频](${block.src})`);
          break;
        }
        case 'hr': lines.push('---'); break;
      }
      prevType = block.type;
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

function replaceRemoteImagesWithLocalPaths(markdown, localImages) {
  let output = String(markdown || '');
  for (const [remoteUrl, localPath] of localImages.entries()) {
    if (!remoteUrl || !localPath) continue;

    // Exact match replacement
    output = output.replace(new RegExp(escapeRegExp(remoteUrl), 'g'), localPath);

    // Fallback replacement by media key, covers query mismatch like name=900x900 vs name=orig
    const mediaKey = extractMediaKey(remoteUrl);
    if (!mediaKey) continue;

    const mediaUrlPattern = new RegExp(
      `https?:\\/\\/pbs\\.twimg\\.com\\/media\\/${escapeRegExp(mediaKey)}(?:\\?[^)\\s]*)?`,
      'g'
    );
    output = output.replace(mediaUrlPattern, localPath);
  }
  return output;
}

function extractMediaKey(url) {
  try {
    const parsed = new URL(url);
    return parsed.pathname.split('/').pop() || '';
  } catch {
    return '';
  }
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function esc(s) { return String(s || '').replace(/"/g, '\\"'); }
function fmtDate(iso) {
  try { return new Date(iso).toLocaleString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return iso; }
}

// ─── Init ─────────────────────────────────────────────────────────────────────
init();
