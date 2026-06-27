// content.js - X longform extraction using Readability + Turndown

console.log('[X→MD Content] Script loaded');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action !== 'extract') return false;
    try {
        const result = extractContent({
            url: message.url || window.location.href,
            mode: message.mode || 'longform',
            title: message.title || ''
        });
        sendResponse(result);
    } catch (error) {
        sendResponse({ error: error.message });
    }
    return true;
});

function extractContent(options) {
    const { url, mode, title } = options;
    const isArticlePage = /\/i\/article\/\d+/.test(url);
    const isStatusPage = /\/status\/\d+/.test(url);

    if (mode === 'post') {
        if (!isStatusPage) return { error: '帖子模式仅支持 X 帖子详情页' };
        return extractStatusPost(url, title);
    }

    if (isArticlePage) return extractArticlePage(url);
    if (isStatusPage) {
        if (!hasStatusLongform()) {
            return { error: '当前 status 页面不是长文视图，无法提取正文' };
        }
        return extractStatusLongform(url);
    }
    return { error: '仅支持 X 长文页面' };
}

function extractStatusPost(url, customTitle) {
    const tweetId = url.match(/\/status\/(\d+)/)?.[1] || String(Date.now());
    const timeline = document.querySelector('[data-testid="primaryColumn"]');
    if (!timeline) {
        return { error: '未找到帖子详情容器' };
    }

    const tweetNodes = [...timeline.querySelectorAll('article[data-testid="tweet"]')];
    if (tweetNodes.length === 0) {
        return { error: '未找到帖子内容' };
    }

    const targetIndex = tweetNodes.findIndex((tweet) => {
        return [...tweet.querySelectorAll('a[href*="/status/"]')].some((link) => {
            const href = link.getAttribute('href') || '';
            return href.includes(`/status/${tweetId}`);
        });
    });

    const mainTweet = targetIndex >= 0 ? tweetNodes[targetIndex] : tweetNodes[0];
    const comments = tweetNodes
        .slice(targetIndex >= 0 ? targetIndex + 1 : 1)
        .map(extractTweetNode)
        .filter((item) => item && (item.contentMarkdown || item.images.length > 0));

    const mainData = extractTweetNode(mainTweet);
    if (!mainData) {
        return { error: '主帖提取失败' };
    }

    return {
        type: 'post',
        url,
        tweetId,
        title: customTitle || mainData.title || `${mainData.author || '帖子'}的帖子`,
        author: mainData.author,
        authorHandle: mainData.authorHandle,
        date: mainData.date,
        coverImage: mainData.coverImage,
        contentMarkdown: mainData.contentMarkdown,
        textContent: mainData.textContent,
        images: [...new Set([
            ...(mainData.images || []),
            ...comments.flatMap((comment) => comment.images || [])
        ])],
        comments
    };
}

function extractArticlePage(url) {
    const documentClone = document.cloneNode(true);

    const fallbackTitle = document.querySelector('h1')?.innerText?.trim()
        || document.querySelector('meta[property="og:title"]')?.content
        || document.title;
    const authorEl = document.querySelector('[data-testid="User-Name"]');
    const { author, authorHandle } = parseAuthorInfo(authorEl?.innerText);
    const timeEl = document.querySelector('time');
    const date = timeEl?.getAttribute('datetime') || new Date().toISOString();
    const articleId = url.match(/\/article\/(\d+)/)?.[1] || String(Date.now());

    let article;
    try {
        article = new Readability(documentClone, { charThreshold: 100 }).parse();
    } catch (e) {
        return { error: '长文提取失败：' + e.message };
    }

    if (!article || !article.content) {
        return { error: '未找到长文正文' };
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = article.content;
    const images = [...tempDiv.querySelectorAll('img[src*="pbs.twimg.com/media"]')]
        .map((img) => normalizeMediaUrl(img.src))
        .filter(Boolean);
    const coverImage = images[0] || '';

    const turndownService = createTurndownService();
    const contentMarkdown = postProcessMarkdown(
        turndownService.turndown(article.content).trim()
    );

    if (!hasEnoughBody(contentMarkdown, article.textContent)) {
        return { error: '长文正文为空，提取已中止' };
    }

    return {
        type: 'article',
        url,
        articleId,
        title: article.title || fallbackTitle,
        author,
        authorHandle,
        date,
        coverImage,
        contentMarkdown,
        images: [...new Set(images)],
        textContent: article.textContent
    };
}

function extractStatusLongform(url) {
    const tweetId = url.match(/\/status\/(\d+)/)?.[1] || String(Date.now());
    const longformRoot = document.querySelector('[data-testid="longformRichTextComponent"]');
    if (!longformRoot) {
        return { error: '未找到长文正文容器' };
    }

    const targetTweet = findTargetStatusTweet(tweetId);
    const authorEl = targetTweet.querySelector('[data-testid="User-Name"]');
    const { author, authorHandle: parsedHandle } = parseAuthorInfo(authorEl?.innerText);
    const authorHandle = parsedHandle || (url.match(/x\.com\/([^/]+)\//)?.[1] || '');
    const date = targetTweet.querySelector('time')?.getAttribute('datetime') || new Date().toISOString();
    const title = document.querySelector('[data-testid="twitter-article-title"]')?.innerText?.trim()
        || document.querySelector('meta[property="og:title"]')?.content
        || `${author}的长文`;

    const articleView = document.querySelector('[data-testid="twitterArticleReadView"]');
    const imageScope = articleView || longformRoot;
    const images = [...imageScope.querySelectorAll('img[src*="pbs.twimg.com/media"]')]
        .map((img) => normalizeMediaUrl(img.src))
        .filter(Boolean);
    const coverImage = images[0] || '';

    const turndownService = createTurndownService();
    const contentMarkdown = postProcessMarkdown(
        turndownService.turndown(longformRoot.innerHTML).trim()
    );
    const textContent = longformRoot.innerText?.trim() || '';

    if (!hasEnoughBody(contentMarkdown, textContent)) {
        return { error: '长文正文为空，提取已中止' };
    }

    return {
        type: 'article',
        url,
        tweetId,
        title,
        author,
        authorHandle,
        date,
        coverImage,
        contentMarkdown,
        images: [...new Set(images)],
        textContent
    };
}

function hasStatusLongform() {
    return Boolean(
        document.querySelector('[data-testid="twitterArticleRichTextView"]')
        || document.querySelector('[data-testid="longformRichTextComponent"]')
    );
}

function findTargetStatusTweet(tweetId) {
    const tweets = document.querySelectorAll('article[data-testid="tweet"]');
    for (const tweet of tweets) {
        const permalink = tweet.querySelector(`a[href*="/status/${tweetId}"]`);
        if (permalink) return tweet;
    }
    return tweets[0] || document;
}

function parseAuthorInfo(rawText) {
    const lines = String(rawText || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    const author = lines[0] || '';
    const handleLine = lines.find((line) => line.startsWith('@')) || '';
    return {
        author,
        authorHandle: handleLine.replace(/^@/, '')
    };
}

function extractTweetNode(tweetNode) {
    if (!tweetNode) return null;

    const authorEl = tweetNode.querySelector('[data-testid="User-Name"]');
    const { author, authorHandle } = parseAuthorInfo(authorEl?.innerText);
    const timeEl = tweetNode.querySelector('time');
    const date = timeEl?.getAttribute('datetime') || new Date().toISOString();
    const tweetTextNode = tweetNode.querySelector('[data-testid="tweetText"]');
    const textContent = tweetTextNode?.innerText?.trim() || '';

    const mediaNodes = [...tweetNode.querySelectorAll('img[src*="pbs.twimg.com/media"]')];
    const images = mediaNodes
        .map((img) => normalizeMediaUrl(img.src))
        .filter(Boolean);
    const coverImage = images[0] || '';

    const contentParts = [];
    if (tweetTextNode) {
        const turndownService = createTurndownService();
        const textMarkdown = postProcessMarkdown(
            turndownService.turndown(tweetTextNode.innerHTML).trim()
        );
        if (textMarkdown) contentParts.push(textMarkdown);
    }
    for (const imgUrl of images) {
        contentParts.push(`![](${imgUrl})`);
    }

    return {
        title: textContent.split('\n')[0] || '',
        author,
        authorHandle,
        date,
        coverImage,
        images: [...new Set(images)],
        textContent,
        contentMarkdown: contentParts.join('\n\n').trim()
    };
}

function createTurndownService() {
    const turndownService = new TurndownService({
        headingStyle: 'atx',
        hr: '---',
        bulletListMarker: '-',
        codeBlockStyle: 'fenced'
    });
    if (typeof turndownPluginGfm !== 'undefined') {
        turndownService.use(turndownPluginGfm.gfm);
    }
    turndownService.remove(['script', 'style', 'iframe', 'noscript']);
    return turndownService;
}

function normalizeMediaUrl(url) {
    try {
        const parsed = new URL(url);
        const name = parsed.searchParams.get('name');
        if (name && name !== 'orig') {
            parsed.searchParams.set('name', 'orig');
        }
        return parsed.toString();
    } catch {
        return url;
    }
}

function postProcessMarkdown(markdown) {
    let output = String(markdown || '');
    output = unwrapArticleMediaLinkedImages(output);
    output = fixBrokenHeadings(output);
    return output.trim();
}

function unwrapArticleMediaLinkedImages(markdown) {
    return String(markdown || '').replace(
        /\[\s*\n+\s*(!\[[^\]]*]\(https?:\/\/pbs\.twimg\.com\/media\/[^)\s]+(?:\?[^)\s]*)?\))\s*\n+\s*]\((?:https?:\/\/(?:x|twitter)\.com)?\/[^)\s]+\/article\/\d+\/media\/\d+\)/g,
        '$1'
    );
}

function fixBrokenHeadings(markdown) {
    return String(markdown || '').replace(
        /^(#{1,6})[ \t]*\n+(?![ \t]*#)([^\n]+)$/gm,
        '$1 $2'
    );
}

function hasEnoughBody(markdown, plainText) {
    const mdText = String(markdown || '')
        .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const plain = String(plainText || '')
        .replace(/\s+/g, '')
        .trim();
    return mdText.length >= 20 || plain.length >= 20;
}
