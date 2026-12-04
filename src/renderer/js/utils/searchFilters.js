(function initSearchFilters(globalObj) {
  const NON_MUSIC_RE =
    /\b(podcast|entrevista|documental|noticias|gameplay|walkthrough|review|unboxing|vlog|tutorial|charla|conversatorio|reacci[oó]n|reaccionando)\b/i;
  const SET_HINT_RE = /\b(mix|set|dj|sesi[oó]n|session|album|[aá]lbum|en vivo|live)\b/i;

  function parseDurationToSeconds(duration) {
    if (typeof duration === 'number' && Number.isFinite(duration)) {
      return Math.max(0, Math.floor(duration));
    }
    if (typeof duration !== 'string' || !duration.trim()) return 0;
    const parts = duration.trim().split(':').map(Number);
    if (parts.some(n => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 1) return parts[0];
    return 0;
  }

  function isMusicResult(video) {
    if (!video || !video.title) return false;
    const title = String(video.title);
    if (NON_MUSIC_RE.test(title)) return false;

    const seconds = parseDurationToSeconds(video.duration);
    if (seconds > 1200 && !SET_HINT_RE.test(title) && !video.isVerified) {
      return false;
    }
    return true;
  }

  function filterSearchVideos(videos = [], mode = 'all') {
    if (!Array.isArray(videos)) return [];
    switch (mode) {
      case 'music':
        return videos.filter(isMusicResult);
      case 'short':
        return videos.filter((v) => {
          const secs = parseDurationToSeconds(v.duration);
          return secs > 0 && secs <= 360;
        });
      case 'long':
        return videos.filter((v) => parseDurationToSeconds(v.duration) > 360);
      case 'all':
      default:
        return [...videos];
    }
  }

  const api = {
    parseDurationToSeconds,
    isMusicResult,
    filterSearchVideos
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (globalObj) {
    globalObj.SearchFilters = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
