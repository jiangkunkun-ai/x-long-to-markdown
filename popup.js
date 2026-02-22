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
const mediaModeInputs = document.querySelectorAll('input[name="mediaMode"]');
const fileNameModeInputs = document.querySelectorAll('input[name="fileNameMode"]');

let currentDirHandle = null;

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

// ─── Load saved settings ──────────────────────────────────────────────────────
async function init() {
  // Load settings
  chrome.storage.local.get(['subPath', 'mediaMode', 'fileNameMode'], (s) => {
    if (s.subPath) subPathInput.value = s.subPath;
    if (s.mediaMode) mediaModeInputs.forEach(r => r.checked = r.value === s.mediaMode);
    if (s.fileNameMode) fileNameModeInputs.forEach(r => r.checked = r.value === s.fileNameMode);
  });

  // Load stored directory handle
  currentDirHandle = await getStoredHandle();
  if (currentDirHandle) {
    // Verify permission is still valid
    try {
      const perm = await currentDirHandle.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        showFolder(currentDirHandle.name);
      } else {
        // Permission lapsed — ask to re-grant on next use
        showFolder(currentDirHandle.name + ' ⚠️ 需要重新授权');
      }
    } catch {
      currentDirHandle = null;
      await clearHandle();
    }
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
    await storeHandle(handle);
    showFolder(handle.name);
  } catch (err) {
    if (err.name !== 'AbortError') {
      setStatus('❌ 文件夹选择失败：' + err.message, 'error');
    }
  }
});

clearFolderBtn.addEventListener('click', async () => {
  currentDirHandle = null;
  await clearHandle();
  resetFolder();
});

// ─── Settings auto-save ───────────────────────────────────────────────────────
function saveSettings() {
  chrome.storage.local.set({
    subPath: subPathInput.value.trim(),
    mediaMode: [...mediaModeInputs].find(r => r.checked)?.value ?? 'download',
    fileNameMode: [...fileNameModeInputs].find(r => r.checked)?.value ?? 'id',
  });
}
subPathInput.addEventListener('input', saveSettings);
mediaModeInputs.forEach(r => r.addEventListener('change', saveSettings));
fileNameModeInputs.forEach(r => r.addEventListener('change', saveSettings));

// ─── Main Save action ─────────────────────────────────────────────────────────
saveBtn.addEventListener('click', async () => {
  saveSettings();
  const subPath = subPathInput.value.trim();
  const mediaMode = [...mediaModeInputs].find(r => r.checked)?.value ?? 'download';
  const fileNameMode = [...fileNameModeInputs].find(r => r.checked)?.value ?? 'id';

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

    setLoading('正在提取文章内容...');

    // Use content script (has Readability) - primary method
    let data;
    try {
      data = await new Promise((resolve, reject) => {
        chrome.tabs.sendMessage(tab.id, { action: 'extract', url }, (r) => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve(r);
        });
      });
    } catch (e) {
      // Fallback: inject simple extractor (no Readability)
      try {
        const [res] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: extractContent,
          args: [url],
        });
        data = res?.result;
      } catch (e2) {
        data = { error: '提取失败：' + e2.message };
      }
    }

    if (!data || data.error) {
      setStatus('❌ ' + (data?.error || '提取失败，请确保页面已完全加载'), 'error');
      saveBtn.disabled = false;
      return;
    }

    console.log('[X→MD Popup] Received data:', data);
    console.log('[X→MD Popup] contentMarkdown length:', data.contentMarkdown?.length);
    console.log('[X→MD Popup] blocks:', data.blocks?.length);

    setLoading(`已提取：${data.title || '无标题'}。正在保存...`);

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

      const safeAuthor = sanitize(data.authorHandle || data.author || 'unknown');
      const relPath = [subPath, safeAuthor].filter(Boolean).join('/');
      const articleDir = await mkdirp(currentDirHandle, relPath);

      // Download images if needed
      const localImages = new Map();
      let imageCount = 0;

      if (mediaMode === 'download' && data.images?.length > 0) {
        setLoading(`正在下载 ${data.images.length} 张图片...`);
        const imgDir = await articleDir.getDirectoryHandle('imgs', { create: true });

        for (const imgUrl of data.images) {
          try {
            const resp = await chrome.runtime.sendMessage({ action: 'fetchImage', url: imgUrl });
            if (resp?.buffer) {
              const filename = getImgFilename(imgUrl);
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
      const mdFilename = getMarkdownFilename(data, fileNameMode);
      await writeTextFile(articleDir, mdFilename, markdown);

      const displayPath = `${currentDirHandle.name}/${relPath ? relPath + '/' : ''}${mdFilename}`;
      setStatus(`✅ 已保存${imageCount > 0 ? `，${imageCount} 张图片` : ''}<br><small>${displayPath}</small>`, 'success');

    } else {
      // ── Fallback: Chrome Downloads API ─────────────────────────────────────
      // Note: Chrome Downloads API on Windows strips extensions when filename contains paths
      // So we download to flat directory with prefixed filenames
      const safeAuthor = sanitize(data.authorHandle || data.author || 'unknown');
      const mdFilename = getMarkdownFilename(data, fileNameMode);
      const prefixedMdFilename = `${safeAuthor}_${mdFilename}`;

      // Download images via background
      const localImages = new Map();
      let imageCount = 0;

      if (mediaMode === 'download' && data.images?.length > 0) {
        setLoading(`正在下载 ${data.images.length} 张图片...`);
        for (const imgUrl of data.images) {
          try {
            const resp = await chrome.runtime.sendMessage({ action: 'fetchImage', url: imgUrl });
            if (resp?.buffer && resp?.contentType) {
              const filename = getImgFilename(imgUrl);
              const prefixedImgFilename = `${safeAuthor}_${filename}`;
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

function getMarkdownFilename(data, fileNameMode) {
  if (fileNameMode === 'title' && data.title) {
    return sanitize(data.title).slice(0, 80) + '.md';
  }
  if (data.tweetId) return `${data.tweetId}.md`;
  if (data.articleId) return `${data.articleId}.md`;
  const articleId = data.url?.match(/\/article\/(\d+)/)?.[1] || String(Date.now());
  return `${articleId}.md`;
}

function getImgFilename(url) {
  try {
    const p = new URL(url);
    const ext = (p.search.match(/[?&]format=(\w+)/) || [])[1] || 'jpg';
    const name = p.pathname.split('/').pop() || 'image';
    return sanitize(name) + '.' + ext;
  } catch { return `img_${Date.now()}.jpg`; }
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

  // For articles extracted with Readability, use contentMarkdown directly
  if (data.type === 'article' && data.contentMarkdown) {
    let markdown = data.contentMarkdown;

    // Replace image URLs with local paths if available
    for (const [remoteUrl, localPath] of localImages.entries()) {
      markdown = markdown.replace(new RegExp(remoteUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), localPath);
    }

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

function esc(s) { return String(s || '').replace(/"/g, '\\"'); }
function fmtDate(iso) {
  try { return new Date(iso).toLocaleString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return iso; }
}

// ─── Content extractor (injected into X page) ────────────────────────────────
function extractContent(pageUrl) {
  try {
    const url = pageUrl || window.location.href;
    const isArticle = /\/i\/article\//.test(url);
    const isTweet = /\/status\//.test(url);
    if (isArticle) return extractArticle(url);
    if (isTweet) return extractThread(url);
    return { error: '请在推文或 X 文章页面使用' };

    function extractArticle(url) {
      const articleEl = document.querySelector('[data-testid="article"]') || document.querySelector('main');
      if (!articleEl) return { error: '未找到文章内容，请确保页面已完全加载' };

      const titleEl = articleEl.querySelector('h1') || document.querySelector('h1');
      const title = titleEl?.innerText?.trim() || '';
      const authorEl = document.querySelector('[data-testid="User-Name"]');
      const author = authorEl?.innerText?.trim()?.split('\n')?.[0] || '';
      const authorHandle = url.match(/x\.com\/([^/]+)\//)?.[1] || '';
      const date = document.querySelector('time')?.getAttribute('datetime') || new Date().toISOString();
      const coverImage = articleEl.querySelector('img[src*="pbs.twimg.com"]')?.src || '';

      const blocks = [], images = [];

      function walk(node) {
        if (node.nodeType !== 1) return;
        const tag = node.tagName.toLowerCase();
        const cs = window.getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        if (node === titleEl || tag === 'nav' || tag === 'aside') return;
        switch (tag) {
          case 'h1': blocks.push({ type: 'h1', text: node.innerText.trim() }); return;
          case 'h2': blocks.push({ type: 'h2', text: node.innerText.trim() }); return;
          case 'h3': blocks.push({ type: 'h3', text: node.innerText.trim() }); return;
          case 'h4': blocks.push({ type: 'h4', text: node.innerText.trim() }); return;
          case 'p': { const t = node.innerText.trim(); if (t) blocks.push({ type: 'p', text: t }); return; }
          case 'blockquote': blocks.push({ type: 'blockquote', text: node.innerText.trim() }); return;
          case 'pre': blocks.push({ type: 'code', text: node.innerText }); return;
          case 'ul': {
            const items = [...node.querySelectorAll(':scope > li')].map(l => l.innerText.trim());
            if (items.length) blocks.push({ type: 'ul', items });
            return;
          }
          case 'ol': {
            const items = [...node.querySelectorAll(':scope > li')].map(l => l.innerText.trim());
            if (items.length) blocks.push({ type: 'ol', items });
            return;
          }
          case 'img': {
            const src = node.src;
            if (src?.includes('pbs.twimg.com') && !src.includes('profile_images')) {
              blocks.push({ type: 'image', src, alt: node.alt || '' });
              images.push(src);
            }
            return;
          }
          case 'hr': blocks.push({ type: 'hr' }); return;
        }
        for (const c of node.childNodes) walk(c);
      }

      for (const c of articleEl.childNodes) walk(c);

      const deduped = blocks.filter((b, i) => {
        const p = blocks[i - 1];
        return !(p && p.type === b.type && JSON.stringify(p) === JSON.stringify(b));
      });

      return { type: 'article', url, title, author, authorHandle, date, coverImage, blocks: deduped, images: [...new Set(images)] };
    }

    function extractThread(url) {
      const articles = document.querySelectorAll('article[data-testid="tweet"]');
      if (!articles.length) return { error: '未找到推文，请确保页面已完全加载' };

      const first = articles[0];
      const authorEl = first.querySelector('[data-testid="User-Name"]');
      const author = authorEl?.innerText?.trim()?.split('\n')?.[0] || '';
      const authorHandle = url.match(/x\.com\/([^/]+)\//)?.[1] || '';
      const date = first.querySelector('time')?.getAttribute('datetime') || new Date().toISOString();
      const tweetId = url.match(/\/status\/(\d+)/)?.[1] || String(Date.now());

      const blocks = [], images = [];
      articles.forEach((art, i) => {
        if (i > 0) blocks.push({ type: 'hr' });
        const textEl = art.querySelector('[data-testid="tweetText"]');
        if (textEl) { const t = textEl.innerText.trim(); if (t) blocks.push({ type: 'p', text: t }); }
        art.querySelectorAll('img[src*="pbs.twimg.com/media"]').forEach(img => {
          const src = img.src.replace(/&name=\w+$/, '&name=orig');
          blocks.push({ type: 'image', src, alt: img.alt || '' });
          images.push(src);
        });
      });

      const firstText = blocks.find(b => b.type === 'p')?.text || '';
      const title = firstText.length > 60 ? firstText.slice(0, 57) + '...' : firstText;
      return { type: 'thread', url, tweetId, title, author, authorHandle, date, blocks, images: [...new Set(images)] };
    }
  } catch (err) {
    return { error: '提取出错：' + err.message };
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────
init();
