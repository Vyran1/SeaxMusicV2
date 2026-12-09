// Controlador de transiciones, precarga y crossfade para DJ Mix
function runDjMixTransition(playFn) {
  const state = window.appState;
  if (!state.djMixEnabled || !window.musicPlayer || state.djMixInProgress) {
    playFn();
    return;
  }

  state.djMixInProgress = true;

  const targetVolume = window.musicPlayer.volume;
  const fadeOutMs = Math.max(250, Math.floor(state.djMixMs * 0.45));
  const fadeInMs = Math.max(300, state.djMixMs);

  window.musicPlayer.suppressVolumePersist = true;

  window.musicPlayer.fadeVolumeTo(0, fadeOutMs, () => {
    playFn();
    setTimeout(() => {
      if (window.electronAPI?.send) {
        window.electronAPI.send('force-play-current-video');
      }
    }, window.APP_TIMINGS.FORCE_PLAY_DELAY_MS);
    setTimeout(() => {
      window.musicPlayer.fadeVolumeTo(targetVolume, fadeInMs, () => {
        window.musicPlayer.suppressVolumePersist = false;
        state.djMixInProgress = false;
      });
    }, window.APP_TIMINGS.FADE_IN_DELAY_MS);
  });
}

function ensurePlaybackKick() {
  if (window.electronAPI?.send) {
    window.electronAPI.send('force-play-current-video');
  }
}

function getNextTrackForDjMix() {
  const state = window.appState;
  const queue = state.playQueue || [];
  let idx = state.playQueueIndex ?? -1;
  const currentId = state.currentTrack?.videoId || null;

  if (queue.length && idx < 0 && currentId) {
    const found = queue.findIndex(t => t.videoId === currentId);
    if (found >= 0) {
      state.playQueueIndex = found;
      idx = found;
    }
  }
  if (queue.length && idx >= 0 && idx + 1 < queue.length) {
    const bestIdx = window.RecommendationEngine.chooseNextIndex(queue, idx, {
      currentTrack: state.currentTrack,
      recentHistory: state.recentHistory,
      windowSize: window.DJ_CONFIG.WINDOW_SIZE
    });
    if (bestIdx !== -1 && bestIdx !== idx + 1) {
      const [chosen] = queue.splice(bestIdx, 1);
      queue.splice(idx + 1, 0, chosen);
      state.playQueue = queue;
      Logger.debug(`[DJ MIX] 🔀 Siguiente pista diversa: ${chosen.artist || chosen.channel || 'Artista desconocido'}`);
    }
    const next = queue[idx + 1];
    if (next && currentId && next.videoId === currentId) {
      return null;
    }
    return next;
  }
  if (state.nextVideoInfo?.videoId) {
    const nextInfo = state.nextVideoInfo;
    if (currentId && nextInfo.videoId === currentId) return null;
    if (window.SearchFilters?.isSameSongTitle?.(state.currentTrack, nextInfo)) {
      Logger.debug('[DJ MIX] ⏭️ Fallback descartado: mismo título que la canción actual');
      return null;
    }
    return {
      videoId: nextInfo.videoId,
      title: nextInfo.title || 'Siguiente',
      artist: nextInfo.channel || nextInfo.artist || 'SeaxMusic',
      channel: nextInfo.channel || nextInfo.artist || 'SeaxMusic',
      thumbnail: nextInfo.thumbnail || `https://i.ytimg.com/vi/${nextInfo.videoId}/hqdefault.jpg`
    };
  }
  return null;
}

function advanceQueueIndexForDjMix() {
  const state = window.appState;
  const queue = state.playQueue || [];
  if (!queue.length) return false;
  let idx = state.playQueueIndex ?? -1;
  const currentId = state.currentTrack?.videoId || null;
  if (idx < 0 && currentId) {
    const found = queue.findIndex(t => t.videoId === currentId);
    if (found >= 0) {
      idx = found;
      state.playQueueIndex = found;
    }
  }
  if (idx >= 0 && idx + 1 < queue.length) {
    state.playQueueIndex = idx + 1;
    return true;
  }
  return false;
}

function setDjInactiveMode(target, inactive) {
  if (window.electronAPI?.djSetMode) {
    window.electronAPI.djSetMode(target, inactive);
  }
}

async function preloadNextForDjMix(track) {
  if (!track || !window.electronAPI?.djPreloadNext) return false;
  const url = `https://www.youtube.com/watch?v=${track.videoId}`;
  const result = await window.electronAPI.djPreloadNext(url);
  return !!result?.success;
}

function runDjCrossfadeToNext(track, maxDurationMs = Infinity) {
  const state = window.appState;
  if (!track || !window.electronAPI?.djSetWindowVolume || !window.electronAPI?.djSwapActive) return;
  if (state.djMixInProgress) return;

  state.djMixInProgress = true;
  const targetVolume = window.musicPlayer?.volume ?? 0.7;
  const fixedDuration = state.djMixCrossfadeMs || window.DJ_CONFIG.CROSSFADE_MS;
  const duration = Math.max(window.DJ_CONFIG.MIN_CROSSFADE_MS, Math.min(fixedDuration, maxDurationMs));
  const startTime = performance.now();

  if (window.musicPlayer) {
    window.musicPlayer.suppressVolumeUpdates = true;
  }

  let completed = false;
  const finishCrossfade = (didSwap) => {
    clearTimeout(safetyTimer);
    window.electronAPI?.djSetWindowVolume?.('active', targetVolume);
    setDjInactiveMode('active', false);
    setDjInactiveMode('inactive', true);
    if (didSwap) {
      advanceQueueIndexForDjMix();
      if (track) {
        state.currentTrack = { ...(state.currentTrack || {}), ...track };
        if (window.updateTrackInfo) {
          window.updateTrackInfo(track);
        }
        window.updateLikeButton?.();
      }
      ensurePlaybackKick();
      state.isPlaying = true;
    }
    if (window.musicPlayer) {
      if (didSwap) {
        window.musicPlayer.isPlaying = true;
        window.musicPlayer.updatePlayButton();
      }
      window.musicPlayer.suppressVolumeUpdates = false;
      window.musicPlayer.updateSkipPreviews?.();
    }
    if (didSwap && window.nowPlayingManager) {
      window.nowPlayingManager.updatePlayState(true);
      window.nowPlayingManager.renderQueue?.();
    }
    state.djMixInProgress = false;
    state.djMixPreloadedFor = null;
    state.djMixNextTrack = null;
    state.djMixInactiveStartedFor = null;
    window.musicPlayer?.syncDjMixButtons?.();
  };

  // Failsafe so djMixInProgress / suppressVolumeUpdates can never remain locked
  const safetyTimer = setTimeout(() => {
    if (!completed) {
      completed = true;
      Logger.warn?.('[DJ MIX] Timeout de seguridad alcanzando fin de crossfade');
      finishCrossfade(false);
    }
  }, duration + 4500);

  setDjInactiveMode('inactive', false);
  if (window.electronAPI?.djControlWindow) {
    window.electronAPI.djControlWindow('inactive', 'play');
  }
  window.electronAPI.djSetWindowVolume('inactive', 0);

  let lastSent = 0;

  const sendVolume = (now) => {
    if (now - lastSent < window.DJ_CONFIG.THROTTLE_MS) return;
    lastSent = now;
    const t = Math.min(1, (now - startTime) / duration);
    const angle = (Math.PI / 2) * t;
    const activeVol = targetVolume * Math.cos(angle);
    const inactiveVol = targetVolume * Math.sin(angle);
    window.electronAPI.djSetWindowVolume('active', activeVol);
    window.electronAPI.djSetWindowVolume('inactive', inactiveVol);
  };

  const step = (now) => {
    if (completed) return;
    if (!state.djMixEnabled) {
      completed = true;
      finishCrossfade(false);
      return;
    }
    const t = Math.min(1, (now - startTime) / duration);

    if (t < 1) {
      sendVolume(now);
      requestAnimationFrame(step);
    } else {
      window.electronAPI.djSetWindowVolume('active', 0);
      window.electronAPI.djSetWindowVolume('inactive', targetVolume);
      let didSwap = false;
      window.electronAPI.djSwapActive()
        .then((res) => {
          didSwap = res?.success !== false;
        })
        .catch(() => {
          didSwap = false;
        })
        .finally(() => {
          if (!completed) {
            completed = true;
            finishCrossfade(didSwap);
          }
        });
    }
  };

  requestAnimationFrame(step);
}

async function ensureDjPreloadForCurrent() {
  const state = window.appState;
  if (!state.djMixEnabled) return false;
  const currentId = state.currentTrack?.videoId || null;
  if (!currentId) return false;
  if (state.djMixPreloadedFor === currentId && state.djMixNextTrack) {
    window.musicPlayer?.syncDjMixButtons?.();
    return true;
  }

  const nextTrack = getNextTrackForDjMix();
  if (!nextTrack) {
    state.djMixPreloadedFor = null;
    state.djMixNextTrack = null;
    window.musicPlayer?.syncDjMixButtons?.();
    return false;
  }

  state.djMixPreloadedFor = currentId;
  state.djMixNextTrack = nextTrack;
  const ok = await preloadNextForDjMix(nextTrack);
  if (ok) {
    setDjInactiveMode('inactive', true);
    window.electronAPI?.djSetWindowVolume?.('inactive', 0);
    window.electronAPI?.djControlWindow?.('inactive', 'pause');
  } else {
    state.djMixPreloadedFor = null;
    state.djMixNextTrack = null;
  }
  window.musicPlayer?.syncDjMixButtons?.();
  return ok;
}

function invalidateDjPreload() {
  const state = window.appState;
  if (!state) return;
  state.djMixPreloadedFor = null;
  state.djMixNextTrack = null;
  state.djMixInactiveStartedFor = null;
  state.djMixTriggeredFor = null;
  if (state.djMixEnabled && state.currentTrack?.videoId && !state.djMixInProgress) {
    ensureDjPreloadForCurrent();
  } else {
    window.musicPlayer?.syncDjMixButtons?.();
  }
}

function triggerManualDjMix() {
  const state = window.appState;
  if (!state?.djMixEnabled || state.djMixInProgress) return false;
  const nextTrack = state.djMixNextTrack || getNextTrackForDjMix();
  if (!nextTrack) return false;
  const duration = state.djMixCrossfadeMs || window.DJ_CONFIG.CROSSFADE_MS;
  runDjCrossfadeToNext(nextTrack, duration);
  return true;
}

async function djMixImmediateSwap(track) {
  const state = window.appState;
  if (!track || !window.electronAPI?.djSwapActive) return false;
  if (state.djMixInProgress) return false;

  state.djMixInProgress = true;
  const targetVolume = window.musicPlayer?.volume ?? 0.7;

  if (window.musicPlayer) {
    window.musicPlayer.suppressVolumeUpdates = true;
  }

  try {
    setDjInactiveMode('inactive', false);
    window.electronAPI?.djControlWindow?.('inactive', 'play');
    window.electronAPI?.djSetWindowVolume?.('inactive', targetVolume);

    const swapRes = await window.electronAPI.djSwapActive();
    if (swapRes?.success === false) {
      throw new Error(swapRes.error || 'Swap failed');
    }

    setDjInactiveMode('active', false);
    setDjInactiveMode('inactive', true);
    window.electronAPI?.djSetWindowVolume?.('active', targetVolume);

    state.currentTrack = { ...(state.currentTrack || {}), ...track };
    if (window.updateTrackInfo) {
      window.updateTrackInfo(track);
    }
    window.updateLikeButton?.();

    if (window.musicPlayer) {
      window.musicPlayer.isPlaying = true;
      window.musicPlayer.updatePlayButton();
    }
    if (window.nowPlayingManager) {
      window.nowPlayingManager.updatePlayState(true);
    }
    state.isPlaying = true;

    state.djMixPreloadedFor = null;
    state.djMixNextTrack = null;
    state.djMixInactiveStartedFor = null;
    state.djMixTriggeredFor = null;
    return true;
  } catch (e) {
    window.electronAPI?.djSetWindowVolume?.('active', targetVolume);
    return false;
  } finally {
    if (window.musicPlayer) {
      window.musicPlayer.suppressVolumeUpdates = false;
      window.musicPlayer.syncDjMixButtons?.();
    }
    state.djMixInProgress = false;
  }
}

function initDjMixWrappers() {
  if (!window.electronAPI || window.electronAPI.__djMixWrapped) return;

  const originalPlayAudio = window.electronAPI.playAudio?.bind(window.electronAPI);
  const originalPlayAudioWithPlaylist = window.electronAPI.playAudioWithPlaylist?.bind(window.electronAPI);

  if (originalPlayAudio) {
    window.electronAPI.playAudio = (...args) => {
      const playFn = () => originalPlayAudio(...args);
      if (window.runDjMixTransition) {
        window.runDjMixTransition(playFn);
      } else {
        playFn();
      }
    };
  }

  if (originalPlayAudioWithPlaylist) {
    window.electronAPI.playAudioWithPlaylist = (...args) => {
      const playFn = () => originalPlayAudioWithPlaylist(...args);
      if (window.runDjMixTransition) {
        window.runDjMixTransition(playFn);
      } else {
        playFn();
      }
    };
  }

  window.electronAPI.__djMixWrapped = true;
}

window.runDjMixTransition = runDjMixTransition;
window.djMixImmediateSwap = djMixImmediateSwap;
window.djMixAdvanceQueueIndex = advanceQueueIndexForDjMix;
window.ensureDjPreloadForCurrent = ensureDjPreloadForCurrent;
window.getNextTrackForDjMix = getNextTrackForDjMix;
window.preloadNextForDjMix = preloadNextForDjMix;
window.setDjInactiveMode = setDjInactiveMode;
window.runDjCrossfadeToNext = runDjCrossfadeToNext;
window.invalidateDjPreload = invalidateDjPreload;
window.triggerManualDjMix = triggerManualDjMix;
window.initDjMixWrappers = initDjMixWrappers;
