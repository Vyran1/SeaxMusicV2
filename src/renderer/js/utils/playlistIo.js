(function initPlaylistIo(globalObj) {
  const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

  function sanitizeText(value, fallback = '', maxLen = 160) {
    if (typeof value !== 'string') return fallback;
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    return trimmed.slice(0, maxLen);
  }

  function sanitizeTrack(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const videoId = typeof raw.videoId === 'string' ? raw.videoId.trim() : '';
    if (!VIDEO_ID_RE.test(videoId)) return null;
    const thumb = typeof raw.thumbnail === 'string' && /^https:\/\//.test(raw.thumbnail)
      ? raw.thumbnail.slice(0, 512)
      : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    return {
      videoId,
      title: sanitizeText(raw.title, 'Sin título', 180),
      artist: sanitizeText(raw.artist || raw.channel, 'SeaxMusic', 120),
      channel: sanitizeText(raw.channel || raw.artist, 'SeaxMusic', 120),
      thumbnail: thumb,
      duration: sanitizeText(raw.duration, '', 24)
    };
  }

  function buildExportablePlaylist(playlist) {
    if (!playlist || typeof playlist !== 'object') return null;
    const tracks = Array.isArray(playlist.tracks)
      ? playlist.tracks.map(sanitizeTrack).filter(Boolean).slice(0, 500)
      : [];
    return {
      format: 'seaxmusic-playlist-v1',
      name: sanitizeText(playlist.name, 'Playlist importada', 120),
      description: sanitizeText(playlist.description, '', 300),
      exportedAt: new Date().toISOString(),
      tracks
    };
  }

  function parseImportedPlaylist(rawInput) {
    let data = rawInput;
    if (typeof rawInput === 'string') {
      try {
        data = JSON.parse(rawInput);
      } catch {
        return { success: false, error: 'El archivo no contiene JSON válido' };
      }
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { success: false, error: 'Estructura de playlist no válida' };
    }

    const name = sanitizeText(data.name, 'Playlist importada', 120);
    const description = sanitizeText(data.description, 'Importada desde JSON', 300);
    const rawTracks = Array.isArray(data.tracks) ? data.tracks : [];
    const seen = new Set();
    const tracks = [];
    for (const item of rawTracks) {
      const clean = sanitizeTrack(item);
      if (!clean || seen.has(clean.videoId)) continue;
      seen.add(clean.videoId);
      tracks.push(clean);
      if (tracks.length >= 500) break;
    }

    if (tracks.length === 0) {
      return { success: false, error: 'La playlist no contiene canciones válidas' };
    }

    return {
      success: true,
      playlist: {
        name,
        description,
        tracks
      }
    };
  }

  const api = {
    sanitizeTrack,
    buildExportablePlaylist,
    parseImportedPlaylist
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (globalObj) {
    globalObj.PlaylistIO = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
