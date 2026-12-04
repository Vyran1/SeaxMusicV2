const https = require('https');

const API_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilwY_9_11qcW8';
const CLIENT_CONTEXT = {
  client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'es', gl: 'MX' }
};

function innertubeFetch(endpoint, body, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const url = new URL(`https://www.youtube.com/youtubei/v1/${endpoint}?key=${API_KEY}`);
    const req = https.request({
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Origin: 'https://www.youtube.com'
      }
    }, (res) => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`Innertube HTTP ${res.statusCode}`));
          return;
        }
        try {
          resolve(JSON.parse(raw));
        } catch {
          reject(new Error('Invalid JSON from Innertube'));
        }
      });
    });

    req.setTimeout(timeoutMs, () => req.destroy(new Error('Innertube timeout')));
    req.on('error', reject);
    req.end(payload);
  });
}

async function innertubeFetchWithRetry(endpoint, body, timeoutMs, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await innertubeFetch(endpoint, body, timeoutMs);
    } catch (error) {
      if (attempt === retries) throw error;
      console.warn(`[SEARCH] Innertube retry ${attempt + 1}/${retries} after ${error.message}`);
      await new Promise(resolve => setTimeout(resolve, 800 * (attempt + 1)));
    }
  }
}

function parseInnertubeVideos(data) {
  const videos = [];
  const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents;
  if (!sections) return { videos, continuation: null };

  let continuation = null;
  for (const section of sections) {
    if (section.continuationItemRenderer) {
      continuation = section.continuationItemRenderer.continuationEndpoint?.continuationCommand?.token || continuation;
      continue;
    }

    for (const item of section?.itemSectionRenderer?.contents || []) {
      if (item.continuationItemRenderer) {
        continuation = item.continuationItemRenderer.continuationEndpoint?.continuationCommand?.token || continuation;
        continue;
      }

      const video = item.videoRenderer;
      if (!video || !/^[a-zA-Z0-9_-]{11}$/.test(video.videoId || '')) continue;
      const title = video.title?.runs?.[0]?.text || video.title?.simpleText || '';
      if (!title) continue;

      const channel = video.ownerText?.runs?.[0]?.text ||
        video.longBylineText?.runs?.[0]?.text ||
        video.shortBylineText?.runs?.[0]?.text || 'YouTube';
      const thumbnails = video.thumbnail?.thumbnails || [];
      const thumbnail = thumbnails.at(-1)?.url || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`;
      videos.push({
        videoId: video.videoId,
        title,
        channel,
        artist: channel,
        thumbnail: thumbnail.startsWith('//') ? `https:${thumbnail}` : thumbnail,
        url: `https://www.youtube.com/watch?v=${video.videoId}`,
        duration: video.lengthText?.simpleText || '',
        isVerified: !!video.ownerBadges?.some(badge =>
          badge.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_VERIFIED_ARTIST'
        )
      });
    }
  }
  return { videos, continuation };
}

async function searchVideos(query, timeoutMs) {
  const data = await innertubeFetchWithRetry('search', {
    context: CLIENT_CONTEXT,
    query
  }, timeoutMs, 1);
  return parseInnertubeVideos(data);
}

async function searchMore(continuation, timeoutMs) {
  const data = await innertubeFetch('search', {
    context: CLIENT_CONTEXT,
    continuation
  }, timeoutMs);
  return parseInnertubeVideos(data);
}

module.exports = { parseInnertubeVideos, searchVideos, searchMore };
