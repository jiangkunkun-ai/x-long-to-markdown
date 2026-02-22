// markdown.js - Convert structured content to Markdown

/**
 * Convert extracted page data to a Markdown string with YAML front matter.
 * @param {object} data - Extracted content from content.js
 * @param {object} options - { localImages: Map<originalUrl, localPath> }
 * @returns {string}
 */
function toMarkdown(data, options = {}) {
    const { localImages = new Map() } = options;

    const lines = [];

    // --- YAML Front Matter ---
    const now = new Date().toISOString();
    lines.push('---');
    lines.push(`url: "${escapeYaml(data.url)}"`);
    if (data.title) lines.push(`title: "${escapeYaml(data.title)}"`);
    if (data.author) lines.push(`author: "${escapeYaml(data.author)}"`);
    if (data.authorHandle) lines.push(`handle: "${escapeYaml(data.authorHandle)}"`);
    lines.push(`date: "${data.date || now}"`);
    lines.push(`source: "x.com"`);
    lines.push(`saved: "${now}"`);
    if (data.coverImage) {
        const localCover = localImages.get(data.coverImage);
        lines.push(`coverImage: "${escapeYaml(localCover || data.coverImage)}"`);
    }
    if (data.tweetId) lines.push(`tweetId: "${data.tweetId}"`);
    lines.push('---');
    lines.push('');

    // --- Title ---
    if (data.title) {
        lines.push(`# ${data.title}`);
        lines.push('');
    }

    // --- Author line ---
    if (data.author) {
        const handleStr = data.authorHandle ? ` (@${data.authorHandle})` : '';
        lines.push(`> **${data.author}**${handleStr}  `);
        if (data.date) {
            lines.push(`> ${formatDate(data.date)}`);
        }
        lines.push('');
    }

    // --- Content Blocks ---
    const rendered = renderBlocks(data.blocks || [], localImages);
    lines.push(...rendered);

    return lines.join('\n').trimEnd() + '\n';
}

function renderBlocks(blocks, localImages) {
    const lines = [];
    let prevType = null;

    for (const block of blocks) {
        const needsBlank = prevType && prevType !== block.type
            || (prevType === 'p' && block.type === 'p');

        if (needsBlank && lines.length > 0) {
            lines.push('');
        }

        switch (block.type) {
            case 'h1':
                lines.push(`# ${block.text}`);
                break;
            case 'h2':
                lines.push(`## ${block.text}`);
                break;
            case 'h3':
                lines.push(`### ${block.text}`);
                break;
            case 'h4':
                lines.push(`#### ${block.text}`);
                break;
            case 'p':
            case 'text':
                if (block.text) lines.push(block.text);
                break;
            case 'blockquote':
                block.text.split('\n').forEach(l => lines.push(`> ${l}`));
                break;
            case 'code':
                lines.push('```');
                lines.push(block.text);
                lines.push('```');
                break;
            case 'ul':
                (block.items || []).forEach(item => lines.push(`- ${item}`));
                break;
            case 'ol':
                (block.items || []).forEach((item, i) => lines.push(`${i + 1}. ${item}`));
                break;
            case 'image': {
                const resolvedSrc = localImages.get(block.src) || block.src;
                const alt = block.alt ? escapeMarkdownAlt(block.alt) : '';
                lines.push(`![${alt}](${resolvedSrc})`);
                break;
            }
            case 'video': {
                const resolvedPoster = block.poster ? (localImages.get(block.poster) || block.poster) : '';
                const videoSrc = block.src;
                if (resolvedPoster) {
                    lines.push(`![Video preview](${resolvedPoster})`);
                }
                lines.push(`> [视频](${videoSrc})`);
                break;
            }
            case 'hr':
                lines.push('---');
                break;
        }

        prevType = block.type;
    }

    return lines;
}

function escapeYaml(str) {
    return String(str || '').replace(/"/g, '\\"');
}

function escapeMarkdownAlt(str) {
    return String(str || '').replace(/[\[\]]/g, '\\$&');
}

function formatDate(isoStr) {
    try {
        const d = new Date(isoStr);
        return d.toLocaleDateString('zh-CN', {
            year: 'numeric', month: 'long', day: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    } catch {
        return isoStr;
    }
}

// Export for use in background.js (via importScripts or module)
if (typeof module !== 'undefined') {
    module.exports = { toMarkdown };
}

