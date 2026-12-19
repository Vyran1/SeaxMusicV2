// Radio personal: genera una cola propia desde el historial y los favoritos.
// YouTube se usa como catálogo de búsqueda, nunca como fuente de autoplay.
(function (root) {
  const BLOCKED_TITLE = /\b(mix|playlist|compilation|compilaci[oó]n|podcast|entrevista|karaoke|cover|reaction|reacci[oó]n|gameplay|news|noticias|slowed|sped up|nightcore|instrumental|full album|[aá]lbum completo)\b/i;
  const MAX_RECENT = 60;
  const MAX_PER_ARTIST = 2;

  function normalize(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/\s*-\s*topic$/i, '')
      .replace(/\s*vevo$/i, '')
      .replace(/\s*official$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function artistOf(track) {
    return normalize(track?.artist || track?.channel);
  }

  function durationSeconds(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const parts = String(value || '').split(':').map(Number);
    if (!parts.length || parts.some(part => !Number.isFinite(part))) return 0;
    return parts.reduce((total, part) => total * 60 + part, 0);
  }

  function buildTasteProfile({ currentTrack, recentHistory = [], favorites = [], listenHistory = [] } = {}) {
    const artists = new Map();
    const recentTracks = [
      ...recentHistory.slice(0, MAX_RECENT),
      ...listenHistory.slice(-MAX_RECENT).reverse()
    ];
    const recentIds = new Set(recentTracks.map(track => track?.videoId).filter(Boolean));
    const recentTitles = new Set(recentTracks.map(track => normalize(track?.title)).filter(Boolean));
    const recentlyPlayedArtists = new Set(recentTracks.slice(0, 12).map(artistOf).filter(Boolean));

    const add = (track, weight) => {
      const artist = artistOf(track);
      if (!artist || artist === 'youtube' || artist === 'desconocido') return;
      const current = artists.get(artist) || { artist: track.artist || track.channel, weight: 0, favorites: 0 };
      current.weight += weight;
      if (weight >= 5) current.favorites += 1;
      artists.set(artist, current);
    };

    favorites.forEach(track => add(track, 6));
    listenHistory.slice(-250).forEach((track, index, history) => {
      const recency = index / Math.max(history.length - 1, 1);
      add(track, 1 + Math.min(2, recency * 2));
    });
    recentHistory.slice(0, 50).forEach((track, index) => add(track, Math.max(0.5, 3 - index / 20)));
    add(currentTrack, 2);

    return { artists, recentIds, recentTitles, recentlyPlayedArtists };
  }

  function selectSeeds(profile, currentTrack, count = 4) {
    const currentArtist = artistOf(currentTrack);
    return [...profile.artists.entries()]
      .filter(([artist]) => artist && artist !== currentArtist)
      .sort((a, b) => {
        const aRecentlyHeard = profile.recentlyPlayedArtists.has(a[0]) ? 1 : 0;
        const bRecentlyHeard = profile.recentlyPlayedArtists.has(b[0]) ? 1 : 0;
        return (aRecentlyHeard - bRecentlyHeard) || (b[1].weight - a[1].weight);
      })
      .slice(0, count)
      .map(([, data]) => data.artist);
  }

  function filterCandidates(videos, profile, currentTrack) {
    const currentArtist = artistOf(currentTrack);
    return (Array.isArray(videos) ? videos : []).filter(video => {
      if (!video?.videoId || !/^[a-zA-Z0-9_-]{11}$/.test(video.videoId)) return false;
      if (!video.title || BLOCKED_TITLE.test(video.title)) return false;
      const duration = durationSeconds(video.duration);
      if (duration && (duration < 60 || duration > 900)) return false;
      if (video.videoId === currentTrack?.videoId || profile.recentIds.has(video.videoId)) return false;
      const title = normalize(video.title);
      if (title && profile.recentTitles.has(title)) return false;
      // La radio descubre otros cantantes; los resultados del mismo artista
      // actual se reservan para cuando el perfil solo conoce a ese artista.
      const artist = artistOf(video);
      if (artist && artist === currentArtist && profile.artists.size > 1) return false;
      return true;
    });
  }

  function rankAndDiversify(videos, profile, limit = 12) {
    const unique = new Map();
    for (const video of videos) {
      if (!unique.has(video.videoId)) unique.set(video.videoId, video);
    }
    const artistWeights = profile.artists;
    const pool = [...unique.values()].map(track => {
      const artist = artistOf(track);
      const taste = artistWeights.get(artist)?.weight || 0;
      // Mantiene canciones conocidas en la mezcla y reserva espacio para descubrir.
      const score = taste ? 5 + Math.min(5, Math.log2(taste + 1)) : 4;
      return { track, artist, score };
    }).sort((a, b) => b.score - a.score);

    const selected = [];
    const artistCounts = new Map();
    while (pool.length && selected.length < limit) {
      const pickIndex = pool.findIndex(item => {
        const count = artistCounts.get(item.artist) || 0;
        const previousArtists = selected.slice(-3).map(track => artistOf(track));
        return count < MAX_PER_ARTIST && (!item.artist || !previousArtists.includes(item.artist));
      });
      const [{ track, artist }] = pool.splice(pickIndex < 0 ? 0 : pickIndex, 1);
      selected.push(track);
      if (artist) artistCounts.set(artist, (artistCounts.get(artist) || 0) + 1);
    }
    return selected;
  }

  async function getRecommendations({ currentTrack, recentHistory = [], favorites = [], listenHistory = [], search, limit = 12 } = {}) {
    if (typeof search !== 'function' || !currentTrack?.videoId) return [];
    const profile = buildTasteProfile({ currentTrack, recentHistory, favorites, listenHistory });
    const seeds = selectSeeds(profile, currentTrack, 4);
    const anchors = seeds.length ? seeds : [currentTrack.artist || currentTrack.channel].filter(Boolean);
    if (!anchors.length) return [];

    const results = await Promise.all(anchors.map(async (artist, index) => {
      // Las consultas piden explícitamente canciones afines, no el autoplay de YouTube.
      const query = index % 2 === 0
        ? `canciones parecidas a ${artist} artistas similares`
        : `similar artists to ${artist} songs`;
      try {
        const response = await search(query);
        return filterCandidates(response?.videos, profile, currentTrack);
      } catch {
        return [];
      }
    }));

    let candidates = rankAndDiversify(results.flat(), profile, limit);
    if (candidates.length < Math.min(4, limit)) {
      // Fallback de catálogo: más canciones de artistas escuchados, excluyendo
      // lo reciente. Sigue siendo una búsqueda propia y no el siguiente de YouTube.
      const knownArtists = [...profile.artists.values()]
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 4)
        .map(item => item.artist);
      const fallback = await Promise.all(knownArtists.map(async artist => {
        try {
          const response = await search(`${artist} canciones oficiales`);
          return filterCandidates(response?.videos, profile, currentTrack);
        } catch {
          return [];
        }
      }));
      candidates = rankAndDiversify([...candidates, ...fallback.flat()], profile, limit);
    }
    if (candidates.length < limit) {
      // Si la búsqueda no entrega suficiente variedad, usa canciones del
      // historial/favoritos que no se hayan escuchado recientemente.
      const library = [...favorites, ...listenHistory.slice(0, -MAX_RECENT)];
      const familiar = filterCandidates(library, profile, currentTrack);
      candidates = rankAndDiversify([...candidates, ...familiar], profile, limit);
    }
    return candidates;
  }

  const api = { normalize, artistOf, durationSeconds, buildTasteProfile, selectSeeds, filterCandidates, rankAndDiversify, getRecommendations };
  root.RecommendationRadio = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
