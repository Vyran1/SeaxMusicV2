// Sistema inteligente de cola de reproducción
function dispatchQueueTrack(track, direction) {
  if (window.updateTrackInfo) {
    window.updateTrackInfo(track, direction);
  }
  if (window.musicPlayer?.updateSkipPreviews) {
    window.musicPlayer.updateSkipPreviews();
  }
  if (window.nowPlayingManager && typeof window.nowPlayingManager.renderQueue === 'function') {
    window.nowPlayingManager.renderQueue();
  }

  const playlistManager = window.playlistManager;
  const playFn = () => {
    if (playlistManager?.currentPlayingPlaylist) {
      const playlistInfo = {
        name: playlistManager.currentPlayingPlaylist.name,
        cover: playlistManager.getPlaylistCover(playlistManager.currentPlayingPlaylist),
        discordCover: playlistManager.getPlaylistDiscordCover(playlistManager.currentPlayingPlaylist),
        id: playlistManager.currentPlayingPlaylist.id || playlistManager.currentPlayingPlaylist.globalId
      };
      playlistManager.updatePlayerUIForPlaylist(track, playlistInfo);

      if (window.electronAPI?.playAudioWithPlaylist) {
        window.electronAPI.playAudioWithPlaylist(
          `https://www.youtube.com/watch?v=${track.videoId}`,
          track.title || 'Sin título',
          track.artist || track.channel || 'Artista desconocido',
          playlistInfo
        );
      }
    } else if (window.electronAPI?.playAudio) {
      window.electronAPI.playAudio(
        `https://www.youtube.com/watch?v=${track.videoId}`,
        track.title || 'Sin título',
        track.artist || track.channel || 'Artista desconocido'
      );
    }
  };

  if (window.runDjMixTransition) {
    window.runDjMixTransition(playFn);
  } else {
    playFn();
  }
}

function setPlayQueue(tracks, startIndex = 0) {
  const state = window.appState;
  const selectedTrack = tracks?.[startIndex] || tracks?.[0];
  if (!selectedTrack?.videoId) {
    clearPlayQueue();
    return;
  }

  const queueFromSelection = [
    selectedTrack,
    ...tracks.filter((track, index) => index !== startIndex && track?.videoId !== selectedTrack.videoId)
  ];
  state.playQueue = window.RecommendationEngine.diversifyQueue(queueFromSelection, {
    fromIndex: 0,
    currentTrack: selectedTrack,
    recentHistory: state.recentHistory
  });
  state.playQueueIndex = 0;

  if (window.musicPlayer?.isShuffle) {
    Logger.debug('[QUEUE] Shuffle activo al establecer cola. Guardando copia original...');
    state.originalPlayQueue = [...state.playQueue];

    if (state.playQueue.length > 1) {
      const played = state.playQueue.slice(0, 1);
      const unplayed = state.playQueue.slice(1);
      for (let i = unplayed.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [unplayed[i], unplayed[j]] = [unplayed[j], unplayed[i]];
      }
      state.playQueue = [...played, ...unplayed];
    }
  } else {
    state.originalPlayQueue = null;
  }

  Logger.debug('[QUEUE] ✅ Cola establecida:', state.playQueue.length, 'canciones, iniciando en índice 0');
  Logger.debug('[QUEUE] Tracks:', state.playQueue.map(t => t.title).join(', '));

  if (window.musicPlayer?.updateSkipPreviews) {
    window.musicPlayer.updateSkipPreviews();
  }
  if (window.nowPlayingManager && typeof window.nowPlayingManager.renderQueue === 'function') {
    window.nowPlayingManager.renderQueue();
  }
  window.invalidateDjPreload?.();
}

function playNextInQueue() {
  const state = window.appState;
  Logger.debug('[QUEUE] playNextInQueue llamado. Cola:', state.playQueue?.length, 'Índice actual:', state.playQueueIndex);

  if (!state.playQueue || state.playQueue.length === 0) {
    Logger.debug('[QUEUE] Cola vacía');
    return false;
  }

  state.playQueueIndex++;
  Logger.debug('[QUEUE] Nuevo índice:', state.playQueueIndex, '/', state.playQueue.length);

  const repeatMode = window.musicPlayer?.repeatMode || 'off';
  if (state.playQueueIndex >= state.playQueue.length) {
    if (repeatMode === 'all') {
      Logger.debug('[QUEUE] Fin de la cola - Repetición completa activa. Volviendo a empezar...');
      state.playQueueIndex = 0;
    } else {
      Logger.debug('[QUEUE] Fin de la cola - Deteniendo reproducción');
      state.playQueueIndex = state.playQueue.length;
      return false;
    }
  }

  const betterIndex = window.RecommendationEngine.chooseNextIndex(
    state.playQueue,
    state.playQueueIndex - 1,
    {
      currentTrack: state.currentTrack,
      recentHistory: state.recentHistory,
      windowSize: window.DJ_CONFIG.WINDOW_SIZE
    }
  );
  if (betterIndex > state.playQueueIndex) {
    const [betterTrack] = state.playQueue.splice(betterIndex, 1);
    state.playQueue.splice(state.playQueueIndex, 0, betterTrack);
    Logger.debug(`[QUEUE] ✨ Recomendación diversa: ${betterTrack.title}`);
  }

  const track = state.playQueue[state.playQueueIndex];
  Logger.debug('[QUEUE] Reproduciendo siguiente:', track.title, '(' + (state.playQueueIndex + 1) + '/' + state.playQueue.length + ')');
  dispatchQueueTrack(track, 'next');
  return true;
}

let automaticRadioPlayPromise = null;
let radioRequestTrackId = null;
let radioRequestPromise = null;
let radioCache = null;

function getAutomaticRadioRecommendations(currentTrack) {
  const state = window.appState;
  if (!currentTrack?.videoId || !window.RecommendationRadio || !window.electronAPI?.searchYouTube) {
    return Promise.resolve([]);
  }
  if (radioCache?.videoId === currentTrack.videoId) return Promise.resolve(radioCache.tracks);
  if (radioRequestPromise && radioRequestTrackId === currentTrack.videoId) return radioRequestPromise;

  radioRequestTrackId = currentTrack.videoId;
  radioRequestPromise = window.RecommendationRadio.getRecommendations({
    currentTrack,
    recentHistory: state.recentHistory || [],
    favorites: state.favorites || [],
    listenHistory: window.djEngine?.listenHistory || [],
    search: query => window.electronAPI.searchYouTube(query),
    limit: 12
  }).then(tracks => {
    if (state.currentTrack?.videoId === currentTrack.videoId) {
      radioCache = { videoId: currentTrack.videoId, tracks };
    }
    return tracks;
  }).finally(() => {
    if (radioRequestTrackId === currentTrack.videoId) {
      radioRequestTrackId = null;
      radioRequestPromise = null;
    }
  });
  return radioRequestPromise;
}

function prepareAutomaticRadioNext() {
  const currentTrack = window.appState?.currentTrack;
  if (!currentTrack?.videoId || radioCache?.videoId === currentTrack.videoId) return;
  getAutomaticRadioRecommendations(currentTrack).catch(() => { });
}

async function playAutomaticRadioNext() {
  if (automaticRadioPlayPromise) return automaticRadioPlayPromise;
  const state = window.appState;
  const currentTrack = state?.currentTrack;
  if (!currentTrack?.videoId || !window.RecommendationRadio || !window.electronAPI?.searchYouTube) {
    return false;
  }

  const currentVideoId = currentTrack.videoId;
  automaticRadioPlayPromise = (async () => {
    try {
      window.uiUtils?.showNotification?.('Preparando canciones para ti…', 'info');
      const recommendations = await getAutomaticRadioRecommendations(currentTrack);

      // Si el usuario cambió de canción mientras se buscaba, descartamos el resultado.
      if (state.currentTrack?.videoId !== currentVideoId) return false;
      if (!recommendations.length) {
        window.uiUtils?.showNotification?.('No encontré más canciones para tu radio. Intenta de nuevo más tarde.', 'info');
        return false;
      }

      if (window.playlistManager?.currentPlayingPlaylist) {
        window.playlistManager.currentPlayingPlaylist = null;
        window.electronAPI.clearCurrentPlaylist?.();
      }

      if (!state.playQueue?.length) {
        state.playQueue = [currentTrack];
      }
      const queuedIds = new Set(state.playQueue.map(track => track?.videoId).filter(Boolean));
      const queuedTitles = new Set(state.playQueue.map(track => window.RecommendationEngine.titleOf(track)).filter(Boolean));
      const fresh = recommendations.filter(track => {
        const title = window.RecommendationEngine.titleOf(track);
        if (queuedIds.has(track.videoId) || (title && queuedTitles.has(title))) return false;
        queuedIds.add(track.videoId);
        if (title) queuedTitles.add(title);
        return true;
      });
      if (!fresh.length) return false;

      state.playQueue.push(...fresh);
      state.playQueueIndex = state.playQueue.findIndex(track => track?.videoId === currentVideoId);
      if (state.playQueueIndex < 0) {
        state.playQueue.unshift(currentTrack);
        state.playQueueIndex = 0;
      }

      Logger.debug('[RADIO] Cola personalizada generada:', fresh.length, 'canciones');
      window.nowPlayingManager?.renderQueue?.();
      window.musicPlayer?.updateSkipPreviews?.();
      return playNextInQueue();
    } catch (error) {
      Logger.warn?.('[RADIO] No se pudo generar la siguiente selección:', error?.message || error);
      window.uiUtils?.showNotification?.('No pude cargar recomendaciones ahora. La canción actual puede terminar normalmente.', 'info');
      return false;
    } finally {
      automaticRadioPlayPromise = null;
    }
  })();
  return automaticRadioPlayPromise;
}

function playPrevInQueue() {
  const state = window.appState;
  if (!state.playQueue || state.playQueue.length === 0) {
    Logger.debug('[QUEUE] Cola vacía');
    return false;
  }

  state.playQueueIndex--;
  const repeatMode = window.musicPlayer?.repeatMode || 'off';

  if (state.playQueueIndex < 0) {
    if (repeatMode === 'all') {
      Logger.debug('[QUEUE] Inicio de la cola - Repetición completa activa. Saltando al final...');
      state.playQueueIndex = state.playQueue.length - 1;
    } else {
      Logger.debug('[QUEUE] Inicio de la cola - Deteniendo retroceso');
      state.playQueueIndex = 0;
      return false;
    }
  }

  const track = state.playQueue[state.playQueueIndex];
  Logger.debug('[QUEUE] Reproduciendo anterior:', track.title, '(' + (state.playQueueIndex + 1) + '/' + state.playQueue.length + ')');
  dispatchQueueTrack(track, 'prev');
  return true;
}

function clearPlayQueue() {
  const state = window.appState;
  state.playQueue = [];
  state.playQueueIndex = -1;
  if (window.playlistManager) {
    window.playlistManager.currentPlayingPlaylist = null;
  }
  window.invalidateDjPreload?.();
  Logger.debug('[QUEUE] Cola limpiada');
}

function addToQueue(track) {
  const state = window.appState;
  if (!track || !track.videoId) return;

  if (!state.playQueue) {
    state.playQueue = [];
  }

  if (state.playQueue.some(item => item.videoId === track.videoId)) {
    Logger.debug('[QUEUE] Canción ya existente, no se añade dos veces:', track.title);
    return;
  }

  state.playQueue.push(track);

  if (state.originalPlayQueue) {
    state.originalPlayQueue.push(track);
  }

  Logger.debug('[QUEUE] ➕ Canción añadida a la cola:', track.title, 'Total en cola:', state.playQueue.length);

  if (window.musicPlayer?.updateSkipPreviews) {
    window.musicPlayer.updateSkipPreviews();
  }
  if (
    !window.appState?.djMixNextTrack ||
    window.appState.playQueueIndex === window.appState.playQueue.length - 2
  ) {
    window.invalidateDjPreload?.();
  }

  if (window.nowPlayingManager) {
    if (typeof window.nowPlayingManager.updateSideImages === 'function') {
      window.nowPlayingManager.updateSideImages();
    }
    if (
      typeof window.nowPlayingManager.renderQueue === 'function' &&
      window.nowPlayingManager.queuePanel?.classList.contains('active')
    ) {
      window.nowPlayingManager.renderQueue();
    }
  }

  if (window.uiUtils?.showNotification) {
    window.uiUtils.showNotification(`Añadida a la cola: ${track.title}`, 'info');
  } else {
    Logger.debug(`[QUEUE] Añadida a la cola: ${track.title}`);
  }
}

window.setPlayQueue = setPlayQueue;
window.playNextInQueue = playNextInQueue;
window.playPrevInQueue = playPrevInQueue;
window.playAutomaticRadioNext = playAutomaticRadioNext;
window.prepareAutomaticRadioNext = prepareAutomaticRadioNext;
window.clearPlayQueue = clearPlayQueue;
window.addToQueue = addToQueue;
