const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be'
]);

function isYouTubeVideoUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;

  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || !YOUTUBE_HOSTS.has(url.hostname)) {
      return false;
    }

    if (url.hostname.endsWith('youtu.be')) {
      return VIDEO_ID_PATTERN.test(url.pathname.slice(1));
    }

    if (url.pathname === '/watch') {
      return VIDEO_ID_PATTERN.test(url.searchParams.get('v') || '');
    }

    return /^\/(?:embed|live|shorts)\/[a-zA-Z0-9_-]{11}$/.test(url.pathname);
  } catch {
    return false;
  }
}

module.exports = { isYouTubeVideoUrl };
