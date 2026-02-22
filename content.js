// content.js - X content extraction using Readability
// Mozilla Readability: extracts main content
// Turndown: converts HTML to Markdown

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'extract') {
        try {
            const result = extractContent(message.url);
            sendResponse(result);
        } catch (error) {
            sendResponse({ error: error.message });
        }
    }
    return true;
});

function extractContent(url) {
    const isArticle = /\/i\/article\/\d+/.test(url);
    const isTweet = /\/status\/\d+/.test(url);

    if (isArticle) return extractArticle(url);
    if (isTweet) return extractThread(url);
    return { error: '不支持的页面类型' };
}

function extractArticle(url) {
    console.log('[X→MD] Starting extraction for URL:', url);

    // Clone document for Readability (it modifies the DOM)
    const documentClone = document.cloneNode(true);

    // Extract metadata before Readability
    const title = document.querySelector('h1')?.innerText?.trim()
        || document.querySelector('meta[property="og:title"]')?.content
        || document.title;

    const authorEl = document.querySelector('[data-testid="User-Name"]');
    const author = authorEl?.innerText?.trim().split('\n')[0] || '';

    const timeEl = document.querySelector('time');
    const date = timeEl?.getAttribute('datetime') || new Date().toISOString();

    // Extract article ID from URL
    const articleIdMatch = url.match(/\/article\/(\d+)/);
    const articleId = articleIdMatch?.[1] || String(Date.now());

    // Use Readability to extract main content
    let article;
    try {
        article = new Readability(documentClone, {
            charThreshold: 100,
            classesToPreserve: ['highlight', 'code', 'pre']
        }).parse();
    } catch (e) {
        console.error('[X→MD] Readability failed:', e);
        return { error: 'Readability 提取失败：' + e.message };
    }

    console.log('[X→MD] Readability result:', article);
    console.log('[X→MD] Article content length:', article?.content?.length);
    console.log('[X→MD] Article textContent length:', article?.textContent?.length);

    if (!article || !article.content) {
        console.warn('[X→MD] No content found by Readability');
        return { error: '未找到文章内容，请确保页面已完全加载' };
    }

    // Extract images from the parsed content
    const images = [];
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = article.content;

    tempDiv.querySelectorAll('img').forEach(img => {
        const src = img.src;
        if (src && src.includes('pbs.twimg.com') && !src.includes('profile_images')) {
            images.push(src);
        }
    });

    // Get cover image
    const coverImg = document.querySelector('img[src*="pbs.twimg.com"]');
    const coverImage = coverImg?.src || '';
    if (coverImage && !images.includes(coverImage)) {
        images.unshift(coverImage);
    }

    // Convert HTML to Markdown using Turndown
    const turndownService = new TurndownService({
        headingStyle: 'atx',
        hr: '---',
        bulletListMarker: '-',
        codeBlockStyle: 'fenced',
        emDelimiter: '*',
        strongDelimiter: '**',
        linkStyle: 'inlined'
    });

    // Use GFM plugin for tables, strikethrough, etc.
    if (typeof turndownPluginGfm !== 'undefined') {
        turndownService.use(turndownPluginGfm.gfm);
    }

    // Remove unwanted elements
    turndownService.remove(['script', 'style', 'iframe', 'noscript']);

    // Convert to Markdown
    const contentMarkdown = turndownService.turndown(article.content);

    return {
        type: 'article',
        url,
        articleId,
        title: article.title || title,
        author,
        authorHandle: author,
        date,
        coverImage,
        contentMarkdown,
        images: [...new Set(images)],
        textContent: article.textContent
    };
}

function extractThread(url) {
    const tweetIdMatch = url.match(/\/status\/(\d+)/);
    const tweetId = tweetIdMatch?.[1] || String(Date.now());

    const allTweetArticles = [...document.querySelectorAll('article[data-testid="tweet"]')];
    if (allTweetArticles.length === 0) {
        return { error: '未找到推文内容，请确保页面已完全加载' };
    }

    const primaryTweet = allTweetArticles.find((article) =>
        article.querySelector(`a[href*="/status/${tweetId}"]`)
    );
    const tweetArticles = primaryTweet ? [primaryTweet] : allTweetArticles;

    const firstTweet = tweetArticles[0];
    const authorEl = firstTweet.querySelector('[data-testid="User-Name"]');
    const authorText = authorEl?.innerText?.trim() || '';
    const [displayName, handle] = authorText.split('\n');
    const author = displayName || '';
    const authorHandle = handle?.replace('@', '') || '';

    const timeEl = firstTweet.querySelector('time');
    const date = timeEl?.getAttribute('datetime') || new Date().toISOString();

    const blocks = [];
    const images = [];

    for (const tweet of tweetArticles) {
        const textEl = tweet.querySelector('[data-testid="tweetText"]');
        if (textEl) {
            const text = textEl.innerText.trim();
            if (text) blocks.push({ type: 'p', text });
        }

        tweet.querySelectorAll('img[src*="pbs.twimg.com"]').forEach(img => {
            const src = img.src;
            if (src && !src.includes('profile_images') && !images.includes(src)) {
                blocks.push({ type: 'image', src, alt: img.alt || '' });
                images.push(src);
            }
        });
    }

    return {
        type: 'thread',
        url,
        tweetId,
        title: `${author}的推文`,
        author,
        authorHandle,
        date,
        blocks,
        images: [...new Set(images)]
    };
}
