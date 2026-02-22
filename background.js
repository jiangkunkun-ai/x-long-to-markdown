// background.js - Service worker
// Handles image fetching (cross-origin fetch from pbs.twimg.com)

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'fetchImage') {
        fetchImageAsBase64(message.url)
            .then(result => sendResponse(result))
            .catch(err => sendResponse({ error: err.message }));
        return true; // async response
    }
});

async function fetchImageAsBase64(url) {
    const response = await fetch(url, { headers: { Referer: 'https://x.com/' } });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${url}`);
    }
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const buffer = await response.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    return { buffer: base64, contentType };
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}
