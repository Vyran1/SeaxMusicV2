(function initSearchFilters(globalObj) {
  const NON_MUSIC_RE =
    /\b(podcast|entrevista|documental|noticias|gameplay|walkthrough|review|unboxing|vlog|tutorial|charla|conversatorio|reacci[oó]n|reaccionando)\b/i;
  const SET_HINT_RE = /\b(mix|set|dj|sesi[oó]n|session|album|[aá]lbum|en vivo|live)\b/i;

  // Tolerancia para considerar que dos subidas son la misma grabación.
  const RECORDING_DURATION_TOLERANCE_SECONDS = 6;
  const STOP_WORDS = new Set([
    'the', 'a', 'an', 'de', 'del', 'la', 'el', 'los', 'las', 'y', 'and',
    'with', 'con', 'of', 'to', 'en', 'un', 'una', 'al', 'por', 'for', 'in',
    'on', 'at', 'my', 'mi', 'me', 'te', 'se', 'que', 'es'
  ]);
  const SONG_NOISE_WORDS = new Set([
    'official', 'oficial', 'video', 'clip', 'music', 'musical', 'musica',
    'audio', 'lyric', 'lyrics', 'letra', 'letras', 'visualizer',
    'visualizador', 'hd', 'hq', '4k', '8k', 'remaster', 'remastered',
    'remasterizado', 'live', 'vivo', 'performance', 'cover', 'karaoke',
    'version', 'edit', 'edited', 'amv', 'mv', 'sub', 'subtitled',
    'subtitulos', 'espanol', 'traducido', 'traduccion', 'full', 'completo',
    'original', 'topic', 'vevo'
  ]);
  // Búsquedas de listas/sets: aquí los resultados no son variantes de una
  // misma canción, así que no se deben agrupar por una frase común.
  const LIST_QUERY_RE =
    /\b(mix|set|session|sesion|playlist|album|greatest|hits|best|top|songs|canciones|recopilaci[oó]n|concierto|concert|live|en vivo|full|completo|recital|radio|podcast)\b/i;

  function foldText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function tokenizeText(value) {
    return foldText(value).split(/[^a-z0-9]+/).filter(Boolean);
  }

  function normalizedText(value) {
    return tokenizeText(value).join(' ');
  }

  function contentTokens(value, keepStopWords = false) {
    return tokenizeText(value).filter(word =>
      !SONG_NOISE_WORDS.has(word) && (keepStopWords || !STOP_WORDS.has(word))
    );
  }

  function normalizeChannel(value) {
    return contentTokens(value).join(' ');
  }

  function extractQuotedPhrase(value) {
    const match = String(value || '').match(/["“”‘’«»]([^"“”‘’«»]{2,140})["“”‘’«»]/);
    return match ? match[1] : '';
  }

  function durationSeconds(video) {
    return parseDurationToSeconds(video?.duration);
  }

  function areLikelySameRecording(left, right) {
    const leftChannel = normalizeChannel(left?.channel || left?.artist || '');
    const rightChannel = normalizeChannel(right?.channel || right?.artist || '');
    if (leftChannel && leftChannel === rightChannel) return true;

    const leftDuration = durationSeconds(left);
    const rightDuration = durationSeconds(right);
    if (leftDuration > 0 && rightDuration > 0) {
      return Math.abs(leftDuration - rightDuration) <= RECORDING_DURATION_TOLERANCE_SECONDS;
    }
    return false;
  }

  function detectArtistQuery(videos, query) {
    const queryTokens = tokenizeText(query);
    if (!queryTokens.length) return false;

    let matches = 0;
    for (const video of videos) {
      const channelTokens = new Set(tokenizeText(video?.channel || video?.artist || ''));
      if (!channelTokens.size) continue;
      const overlap = queryTokens.filter(token => channelTokens.has(token)).length;
      if (overlap / queryTokens.length >= 0.8) matches += 1;
    }
    return videos.length > 0 && matches / videos.length >= 0.5;
  }

  function detectSongAnchor(videos, query, artistQuery) {
    if (artistQuery) return '';
    const queryTokens = tokenizeText(query);
    if (queryTokens.length < 2) return '';

    const titles = videos.map(video => normalizedText(video?.title));
    const countPhrase = (phrase) => titles.reduce(
      (count, title) => count + (title.includes(phrase) ? 1 : 0),
      0
    );

    const channels = videos.map(video => new Set(tokenizeText(video?.channel || video?.artist || '')));
    const countChannelMatches = (phrase) => {
      const phraseTokens = phrase.split(' ');
      return channels.reduce((count, channelTokens) => {
        if (!channelTokens.size) return count;
        const overlap = phraseTokens.filter(token => channelTokens.has(token)).length;
        return count + (overlap / phraseTokens.length >= 0.8 ? 1 : 0);
      }, 0);
    };

    let bestPhrase = '';
    let bestScore = 0;
    for (let length = queryTokens.length; length >= 2; length -= 1) {
      for (let start = 0; start + length <= queryTokens.length; start += 1) {
        const phrase = queryTokens.slice(start, start + length).join(' ');
        const matches = countPhrase(phrase);
        if (matches < 2) continue;
        // Penalizar frases que coinciden con el nombre del canal/artista:
        // "queen bohemian rhapsody" debe anclarse en "bohemian rhapsody".
        const score = matches - countChannelMatches(phrase) * 2;
        if (score > bestScore) {
          bestScore = score;
          bestPhrase = phrase;
        }
      }
    }
    return bestScore > 0 ? bestPhrase : '';
  }

  function buildQueryInfo(videos, query) {
    const list = Array.isArray(videos) ? videos : [];
    const artistQuery = detectArtistQuery(list, query);
    const listQuery = LIST_QUERY_RE.test(String(query || ''));
    return {
      artistQuery,
      listQuery,
      anchor: listQuery ? '' : detectSongAnchor(list, query, artistQuery),
      tokens: contentTokens(query)
    };
  }

  function stripBracketedText(value) {
    return value
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/【[^】]*】/g, ' ')
      .replace(/「[^」]*」/g, ' ')
      .replace(/『[^』]*』/g, ' ');
  }

  function extractCoreTitle(video, queryInfo) {
    const title = video?.title || '';
    const channel = video?.channel || video?.artist || '';
    const folded = foldText(title);

    const quoted = extractQuotedPhrase(folded);
    if (quoted) {
      const quotedTokens = new Set(tokenizeText(quoted));
      const quotedMatchesQuery = queryInfo.anchor
        ? quoted.includes(queryInfo.anchor)
        : queryInfo.tokens.some(token => quotedTokens.has(token));
      if (quotedMatchesQuery) return quoted;
    }

    let cleaned = stripBracketedText(folded);
    cleaned = cleaned
      .replace(/[|/]+/g, ' - ')
      .replace(/[–—]/g, ' - ');

    const parts = cleaned
      .split(/\s+-\s*|\s*-\s+/)
      .map(part => part.trim())
      .filter(Boolean);
    const candidates = parts.length ? parts : [cleaned];

    const channelTokens = new Set(tokenizeText(channel));
    const withoutChannel = candidates.filter(part => {
      const partTokens = tokenizeText(part);
      if (!partTokens.length || !channelTokens.size) return true;
      const overlap = partTokens.filter(token => channelTokens.has(token)).length;
      return overlap / partTokens.length < 0.6;
    });
    const usable = withoutChannel.length ? withoutChannel : candidates;

    if (!queryInfo.artistQuery && queryInfo.tokens.length) {
      let bestPart = '';
      let bestScore = 0;
      for (const part of usable) {
        const partTokens = new Set(contentTokens(part));
        const score = queryInfo.tokens.filter(token => partTokens.has(token)).length;
        if (score > bestScore) {
          bestScore = score;
          bestPart = part;
        }
      }
      if (bestPart) return bestPart;
    }

    return usable.reduce((longest, part) => (
      contentTokens(part).length > contentTokens(longest).length ? part : longest
    ), usable[0]);
  }

  function splitTitleParts(video) {
    const folded = foldText(video?.title || '');
    const cleaned = stripBracketedText(folded)
      .replace(/[|/]+/g, ' - ')
      .replace(/[–—]/g, ' - ');
    return cleaned
      .split(/\s+-\s*|\s*-\s+/)
      .map(part => part.trim())
      .filter(Boolean);
  }

  function containsAllTokens(text, phrase) {
    const textTokens = new Set(tokenizeText(text));
    const phraseTokens = tokenizeText(phrase);
    return phraseTokens.length > 0 && phraseTokens.every(token => textTokens.has(token));
  }

  function extractArtistKey(video, coreTitle) {
    const channel = normalizeChannel(video?.channel || video?.artist || '');
    const coreNorm = normalizedText(coreTitle);
    const parts = splitTitleParts(video);

    for (const part of parts) {
      const norm = normalizedText(part);
      if (!norm) continue;
      if (coreNorm && (norm === coreNorm || norm.includes(coreNorm) || coreNorm.includes(norm))) {
        continue;
      }
      const tokens = contentTokens(part);
      if (tokens.length >= 1 && tokens.length <= 4) {
        return tokens.join(' ');
      }
    }
    return channel;
  }

  function videoIdentity(video, queryInfo) {
    const core = extractCoreTitle(video, queryInfo);
    const anchorMatch = queryInfo.anchor
      && (normalizedText(video?.title).includes(queryInfo.anchor)
        || containsAllTokens(video?.title, queryInfo.anchor));
    const key = anchorMatch
      ? queryInfo.anchor
      : (contentTokens(core).join(' ') || contentTokens(video?.title).join(' '));
    return {
      key,
      artist: new Set(tokenizeText(extractArtistKey(video, core)))
    };
  }

  function artistSimilarity(left, right) {
    if (!left.size || !right.size) return 0;
    let shared = 0;
    for (const token of left) {
      if (right.has(token)) shared += 1;
    }
    return shared / Math.min(left.size, right.size);
  }

  function sameIdentity(left, right, queryInfo) {
    if (left.key !== right.key) return false;
    if (queryInfo.anchor && left.key === queryInfo.anchor) return true;
    if (left.artist.size && right.artist.size && artistSimilarity(left.artist, right.artist) >= 0.8) {
      return true;
    }
    // En búsquedas de listas/mixes no se usa la duración como prueba:
    // dos recopilaciones distintas suelen durar lo mismo.
    if (queryInfo.listQuery) return false;
    return areLikelySameRecording(left.video, right.video);
  }

  function describeVideos(list, queryInfo) {
    return list.map(video => ({
      video,
      ...videoIdentity(video, queryInfo)
    }));
  }

  function pickUniqueVideos(described, queryInfo) {
    const result = [];
    for (const item of described) {
      const existingIndex = result.findIndex(existing => sameIdentity(existing, item, queryInfo));
      if (existingIndex === -1) {
        result.push(item);
      } else if (!result[existingIndex].video.isVerified && item.video.isVerified) {
        result[existingIndex] = item;
      }
    }
    return result;
  }

  function dedupeSearchVideos(videos = [], query = '') {
    const list = Array.isArray(videos) ? videos.filter(video => video?.videoId) : [];
    if (list.length < 2) return list;
    const queryInfo = buildQueryInfo(list, query);
    return pickUniqueVideos(describeVideos(list, queryInfo), queryInfo)
      .map(item => item.video);
  }

  function mergeSearchVideos(existing = [], incoming = [], query = '') {
    const base = Array.isArray(existing) ? existing.filter(video => video?.videoId) : [];
    const added = Array.isArray(incoming) ? incoming.filter(video => video?.videoId) : [];
    if (!base.length) return dedupeSearchVideos(added, query);

    const queryInfo = buildQueryInfo(base, query);
    const result = pickUniqueVideos(describeVideos(base, queryInfo), queryInfo);

    for (const video of added) {
      const item = { video, ...videoIdentity(video, queryInfo) };
      const existingIndex = result.findIndex(entry => sameIdentity(entry, item, queryInfo));
      if (existingIndex === -1) {
        result.push(item);
      } else if (!result[existingIndex].video.isVerified && video.isVerified) {
        result[existingIndex] = item;
      }
    }
    return result.map(item => item.video);
  }

  function buildSearchQueue(videos = [], selectedVideo = null, query = '') {
    const list = Array.isArray(videos) ? videos.filter(video => video?.videoId) : [];
    const queryInfo = buildQueryInfo(list, query);
    const unique = pickUniqueVideos(describeVideos(list, queryInfo), queryInfo);

    if (!selectedVideo?.videoId) {
      return unique.map(item => item.video);
    }

    const selected = {
      video: selectedVideo,
      ...videoIdentity(selectedVideo, queryInfo)
    };
    const rest = unique
      .filter(item => item.video.videoId !== selectedVideo.videoId)
      .filter(item => !sameIdentity(item, selected, queryInfo))
      .map(item => item.video);
    return [selectedVideo, ...rest];
  }

  function normalizeTrackTitle(value) {
    return foldText(value)
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/\b(official|oficial|video|music|audio|lyrics?|letra|hd|hq|4k|remaster(?:ed)?|live|en vivo|cover|karaoke|version|edit|amv|mv|sub|subtitulad[oa]s?|espanol|traducido|full|completo)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isSameSongTitle(left, right) {
    const leftTitle = normalizeTrackTitle(left?.title || '');
    const rightTitle = normalizeTrackTitle(right?.title || '');
    if (!leftTitle || !rightTitle) return false;
    if (leftTitle === rightTitle) return true;

    const leftTokens = leftTitle.split(' ');
    const rightTokens = rightTitle.split(' ');
    const leftSorted = [...leftTokens].sort().join(' ');
    const rightSorted = [...rightTokens].sort().join(' ');
    if (leftSorted === rightSorted) return true;

    // "Ed Sheeran - Perfect (Official...)" contiene a "Perfect". Exigimos al
    // menos dos palabras para no confundir "Love" con "Love Story".
    const leftSet = new Set(leftTokens);
    const rightSet = new Set(rightTokens);
    const [smaller, larger] = leftSet.size <= rightSet.size
      ? [leftSet, rightSet]
      : [rightSet, leftSet];
    if (smaller.size < 2) return false;
    return [...smaller].every(token => larger.has(token));
  }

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
    filterSearchVideos,
    dedupeSearchVideos,
    mergeSearchVideos,
    buildSearchQueue,
    normalizeTrackTitle,
    isSameSongTitle
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (globalObj) {
    globalObj.SearchFilters = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
