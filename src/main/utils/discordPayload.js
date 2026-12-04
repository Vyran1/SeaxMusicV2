const RELEASES_URL = 'https://github.com/Vyran1/SeaxMusicV2/releases/latest';
const ACTIVITY_TYPE_LISTENING = 2;
const STATUS_DISPLAY_DEFAULT = 0;
const STATUS_DISPLAY_STATE = 1;
const STATUS_DISPLAY_DETAILS = 2;

const NOISE_SUFFIX_RE =
  /\s*[([\]]\s*(?:official(?:\s+(?:music\s+)?(?:video|audio|lyric(?:\s+video)?|visualizer|mv))?|lyric(?:\s+video|s)?|audio(?:\s+oficial)?|video(?:\s+oficial)?|letra(?:\s+oficial)?|m\/?v|hd|4k|hq|visualizer)\s*[)\]]/gi;

function sanitizeDiscordText(str, fallback = 'Desconocido', maxLen = 128) {
  const safeFallback = String(fallback || 'SeaxMusic');
  if (str === undefined || str === null) {
    return safeFallback;
  }

  let cleaned = String(str)
    .replace(NOISE_SUFFIX_RE, '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    cleaned = safeFallback;
  }

  if (cleaned.length > maxLen) {
    cleaned = `${cleaned.slice(0, Math.max(1, maxLen - 3)).trimEnd()}...`;
  }

  // Discord IPC rechaza campos de texto menores a 2 caracteres en SET_ACTIVITY
  if (cleaned.length === 1) {
    cleaned = `${cleaned}\u200B`;
  }

  return cleaned;
}

function sanitizeDiscordImage(value, fallbackKey = 'seaxmusic_logo') {
  if (typeof value !== 'string') return fallbackKey;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 256) return fallbackKey;

  if (/^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && trimmed.length <= 256) {
      return trimmed;
    }
  } catch {
    return fallbackKey;
  }

  return fallbackKey;
}

function isValidWatchUrl(url) {
  if (typeof url !== 'string' || !url || url.length > 256) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be') {
      return /^\/[a-zA-Z0-9_-]{11}$/.test(parsed.pathname);
    }
    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'music.youtube.com') {
      const vid = parsed.searchParams.get('v');
      return typeof vid === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(vid);
    }
    return false;
  } catch {
    return false;
  }
}

function buildDiscordButtons({ videoUrl = null, showButtons = true } = {}) {
  if (!showButtons) return undefined;
  const buttons = [];
  if (isValidWatchUrl(videoUrl)) {
    buttons.push({ label: 'Escuchar en YouTube', url: videoUrl });
  }
  buttons.push({ label: 'Descargar SeaxMusic', url: RELEASES_URL });
  return buttons.slice(0, 2);
}

function computeDiscordTimestamps({
  currentTime = 0,
  duration = 0,
  nowSec = Math.floor(Date.now() / 1000)
} = {}) {
  const safeCurrent = Math.max(0, Number(currentTime) || 0);
  const safeDuration = Number(duration) > 0 && Number.isFinite(Number(duration)) ? Number(duration) : 0;
  const startTimestamp = Math.floor(nowSec - safeCurrent);
  const endTimestamp =
    safeDuration > 0
      ? Math.floor(nowSec + Math.max(0, safeDuration - safeCurrent))
      : undefined;
  return { startTimestamp, endTimestamp };
}

function buildRawRpcActivity(activity = {}) {
  const payload = {
    type: ACTIVITY_TYPE_LISTENING,
    status_display_type:
      typeof activity.statusDisplayType === 'number'
        ? activity.statusDisplayType
        : STATUS_DISPLAY_DETAILS,
    details: sanitizeDiscordText(activity.details, 'SeaxMusic'),
    state: sanitizeDiscordText(activity.state, 'Reproductor de música'),
    instance: Boolean(activity.instance)
  };

  if (activity.startTimestamp || activity.endTimestamp) {
    payload.timestamps = {};
    if (activity.startTimestamp) payload.timestamps.start = activity.startTimestamp;
    if (activity.endTimestamp) payload.timestamps.end = activity.endTimestamp;
  }

  if (
    activity.largeImageKey ||
    activity.largeImageText ||
    activity.smallImageKey ||
    activity.smallImageText
  ) {
    payload.assets = {
      large_image: sanitizeDiscordImage(activity.largeImageKey, 'seaxmusic_logo'),
      large_text: sanitizeDiscordText(activity.largeImageText, 'SeaxMusic'),
      small_image: sanitizeDiscordImage(activity.smallImageKey, 'seaxmusic_logo2'),
      small_text: sanitizeDiscordText(activity.smallImageText, 'SeaxMusic')
    };
  }

  if (Array.isArray(activity.buttons) && activity.buttons.length > 0) {
    payload.buttons = activity.buttons.slice(0, 2);
  }

  return payload;
}

module.exports = {
  RELEASES_URL,
  ACTIVITY_TYPE_LISTENING,
  STATUS_DISPLAY_DEFAULT,
  STATUS_DISPLAY_STATE,
  STATUS_DISPLAY_DETAILS,
  sanitizeDiscordText,
  sanitizeDiscordImage,
  isValidWatchUrl,
  buildDiscordButtons,
  computeDiscordTimestamps,
  buildRawRpcActivity
};
