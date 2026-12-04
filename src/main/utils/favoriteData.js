const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const MAX_FAVORITES = 500;

function sanitizeFavorite(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !VIDEO_ID_PATTERN.test(value.videoId || '')) return null;
  const favorite = { videoId: value.videoId };
  for (const key of ['title', 'thumbnail', 'author']) {
    if (typeof value[key] === 'string') favorite[key] = value[key].slice(0, key === 'thumbnail' ? 2048 : 512);
  }
  if (typeof value.duration === 'string') favorite.duration = value.duration.slice(0, 32);
  else if (typeof value.duration === 'number' && Number.isFinite(value.duration) && value.duration >= 0) favorite.duration = value.duration;
  if (typeof value.addedAt === 'string') favorite.addedAt = value.addedAt.slice(0, 64);
  else if (typeof value.addedAt === 'number' && Number.isFinite(value.addedAt) && value.addedAt >= 0) favorite.addedAt = value.addedAt;
  return favorite;
}

function sanitizeFavorites(value) {
  if (!Array.isArray(value)) return null;
  const result = [];
  const seen = new Set();
  for (const item of value) {
    const favorite = sanitizeFavorite(item);
    if (!favorite || seen.has(favorite.videoId)) continue;
    seen.add(favorite.videoId);
    result.push(favorite);
    if (result.length >= MAX_FAVORITES) break;
  }
  return result;
}

module.exports = { sanitizeFavorite, sanitizeFavorites, MAX_FAVORITES };
