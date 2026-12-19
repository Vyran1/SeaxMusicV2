// Punto de entrada del renderer principal (inicialización y listeners IPC)
async function initApp() {
  Logger.debug('🚀 Initializing SeaxMusic...');
  const state = window.appState;

  // Inicializar ErrorReporter (después de store disponible)
  if (window.initErrorReporter && window.getStore) {
    try {
      window.initErrorReporter(window.getStore());
      Logger.debug('[ErrorReporter] Initialized');
    } catch (e) {
      Logger.warn('[ErrorReporter] Init failed:', e.message);
    }
  }

  const appVersionElement = document.getElementById('appVersion');
  if (appVersionElement && window.electronAPI && window.electronAPI.getAppVersion) {
    try {
      const version = await window.electronAPI.getAppVersion();
      appVersionElement.textContent = `v${version}`;
    } catch (e) {
      appVersionElement.textContent = 'v?.?.?';
    }
  }

  if (window.electronAPI && window.electronAPI.onUpdateLog) {
    window.electronAPI.onUpdateLog((message) => {
      Logger.debug('[AUTO-UPDATE]', message);
    });
  }

  if (window.electronAPI && window.electronAPI.onShowToast) {
    window.electronAPI.onShowToast(({ type, message }) => {
      try {
        let toast = document.getElementById('seaxToast');
        if (!toast) {
          toast = document.createElement('div');
          toast.id = 'seaxToast';
          toast.className = 'seax-notification-toast';
          toast.style.left = '50%';
          toast.style.right = 'auto';
          toast.style.transform = 'translateX(-50%)';
          document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.classList.toggle('error', type === 'error');
        toast.style.display = 'block';
        clearTimeout(window._seaxToastTimer);
        window._seaxToastTimer = setTimeout(() => { toast.style.display = 'none'; }, 4000);
      } catch {}
    });
  }

  window.updateSmartBanner?.();

  try {
    Logger.debug('🎬 Abriendo YouTube backend...');
    const result = await window.electronAPI.createBackendPlayer('youtube-backend');
    if (result.success) {
      state.currentPlayerId = result.playerId;
      Logger.debug('✅ YouTube Backend window opened:', result.playerId);
    }
  } catch (error) {
    console.error('❌ Error during initialization:', error);
  }

  window.restoreLastTrack?.();

  if (window.electronAPI?.getAppSettings) {
    try {
      const settingsRes = await window.electronAPI.getAppSettings();
      if (settingsRes?.success && settingsRes.settings) {
        window.__seaxAppSettings = settingsRes.settings;
        if (typeof settingsRes.settings.djCrossfadeMs === 'number') {
          state.djMixCrossfadeMs = settingsRes.settings.djCrossfadeMs;
        }
      }
    } catch {
      // conservar defaults
    }
  }
  if (window.electronAPI?.onAppSettingsChanged) {
    window.electronAPI.onAppSettingsChanged((settings) => {
      if (!settings) return;
      window.__seaxAppSettings = settings;
      if (typeof settings.djCrossfadeMs === 'number') {
        state.djMixCrossfadeMs = settings.djCrossfadeMs;
      }
    });
  }

  if (window.electronAPI && window.electronAPI.onAudioTimeUpdate) {
    window.electronAPI.onAudioTimeUpdate((timeInfo) => {
      if (window.musicPlayer) {
        window.musicPlayer.updateTime(timeInfo.currentTime, timeInfo.duration);
      }

      const duration = Number(timeInfo.duration) || 0;
      const remaining = duration - (Number(timeInfo.currentTime) || 0);
      const queue = state.playQueue || [];
      const hasQueuedNext = (state.playQueueIndex ?? -1) + 1 < queue.length;
      const sequence = window.playlistManager?.sequence;
      const hasNextPlaylist = !!sequence && sequence.index + 1 < sequence.list.length;
      const repeatMode = window.musicPlayer?.repeatMode || 'off';
      if (
        duration > 60 && remaining > 0 && remaining <= 90 &&
        !hasQueuedNext && !hasNextPlaylist && repeatMode !== 'all' && repeatMode !== 'one'
      ) {
        window.prepareAutomaticRadioNext?.();
      }

      if (state.djMixEnabled && !state.djMixInProgress) {
        const current = timeInfo.currentTime || 0;
        const currentId = state.currentTrack?.videoId || null;
        const remainingTriggerSec = Math.min(
          window.DJ_CONFIG.TRIGGER_MAX_SEC,
          Math.max(window.DJ_CONFIG.TRIGGER_MIN_SEC, duration * window.DJ_CONFIG.TRIGGER_RATIO)
        );
        const remaining = duration - current;

        if (currentId && state.djMixPreloadedFor !== currentId) {
          if (duration > 10 && remaining > 0 && remaining <= (state.djMixLeadSec || window.DJ_CONFIG.LEAD_SEC)) {
            const nextTrack = window.getNextTrackForDjMix?.();
            if (nextTrack) {
              state.djMixPreloadedFor = currentId;
              state.djMixNextTrack = nextTrack;
              window.preloadNextForDjMix?.(nextTrack).catch(() => { });
            } else {
              state.djMixNextTrack = null;
            }
          }
        }

        if (currentId && state.djMixNextTrack && state.djMixInactiveStartedFor !== currentId) {
          if (state.djMixNextTrack.videoId === currentId) {
            state.djMixNextTrack = null;
            return;
          }
          if (duration > 10 && remaining > 0 && remaining <= (state.djMixLeadStartSec || window.DJ_CONFIG.LEAD_START_SEC)) {
            state.djMixInactiveStartedFor = currentId;
            if (window.electronAPI?.djControlWindow) {
              window.setDjInactiveMode?.('inactive', false);
              window.electronAPI.djControlWindow('inactive', 'play');
              window.electronAPI.djSetWindowVolume?.('inactive', 0);
            }
          }
        }

        if (currentId && state.djMixTriggeredFor !== currentId) {
          if (duration > 10 && remaining <= remainingTriggerSec) {
            state.djMixTriggeredFor = currentId;

            if (state.djMixNextTrack && state.djMixNextTrack.videoId !== currentId) {
              window.runDjCrossfadeToNext?.(
                state.djMixNextTrack,
                Math.max(window.DJ_CONFIG.MIN_CROSSFADE_MS, remaining * 1000)
              );
            } else {
              state.djMixNextTrack = null;
              const nextTrack = window.getNextTrackForDjMix?.();
              if (nextTrack) {
                state.djMixNextTrack = nextTrack;
                window.preloadNextForDjMix?.(nextTrack).catch(() => { });
              }
              const playNext = () => {
                let played = false;
                if (state.playQueue && state.playQueue.length > 0) {
                  played = window.playNextInQueue?.();
                }
                if (!played && window.playlistManager) {
                  window.playlistManager.playNextPlaylistInSequence();
                }
              };

              if (window.runDjMixTransition) {
                window.runDjMixTransition(playNext);
              } else {
                playNext();
              }
            }
          }
        }
      }
    });
  }

  if (window.electronAPI && window.electronAPI.onAudioStarted) {
    window.electronAPI.onAudioStarted(() => {
      state.isPlaying = true;
      if (window.musicPlayer) {
        window.musicPlayer.isPlaying = true;
        window.musicPlayer.updatePlayButton();
        window.musicPlayer.syncDjMixButtons?.();
      }
      if (state.djMixEnabled) {
        window.ensureDjPreloadForCurrent?.();
      }
    });
  }

  window.initDjMixWrappers?.();

  if (window.electronAPI && window.electronAPI.onAudioPaused) {
    window.electronAPI.onAudioPaused(() => {
      state.isPlaying = false;
      if (window.musicPlayer) {
        window.musicPlayer.isPlaying = false;
        window.musicPlayer.updatePlayButton();
      }
    });
  }

  if (window.electronAPI && window.electronAPI.onVideoEnded) {
    window.electronAPI.onVideoEnded(async () => {
      Logger.debug('[QUEUE] Video terminado, verificando cola...');
      if (state.djMixEnabled && !state.djMixInProgress && state.djMixNextTrack) {
        const currentId = state.currentTrack?.videoId || null;
        if (currentId && state.djMixNextTrack.videoId === currentId) {
          state.djMixNextTrack = null;
        } else {
          window.runDjCrossfadeToNext?.(state.djMixNextTrack, window.DJ_CONFIG.VIDEO_ENDED_FADE_MS);
          return;
        }
      }
      let playedNext = false;
      if (state.playQueue && state.playQueue.length > 0) {
        playedNext = window.playNextInQueue?.();
      }
      if (playedNext) return;
      if (window.playlistManager?.playNextPlaylistInSequence?.()) return;
      if (window.playAutomaticRadioNext) {
        await window.playAutomaticRadioNext();
      }
    });
  }

  if (window.electronAPI && window.electronAPI.onUpdateAlbumCover) {
    window.electronAPI.onUpdateAlbumCover((coverUrl) => {
      const trackImage = document.getElementById('trackImage');
      if (trackImage) {
        trackImage.src = coverUrl;
        trackImage.style.display = 'block';
      }
      if (state.currentTrack) {
        state.currentTrack.thumbnail = coverUrl;
      }
    });
  }

  window.seaxDomCache = window.domCache({
    nowPlayingPage: null,
    djPulseRing: null,
    trackImage: null,
    miniVisualizers: null,
    nowPlayingVisualizers: null,
    nowPlayingCovers: null
  });

  if (window.initAudioReactivity) {
    window.initAudioReactivity(window.seaxDomCache);
  }

  if (window.electronAPI && window.electronAPI.onUpdateVideoInfo) {
    window.electronAPI.onUpdateVideoInfo((videoInfo) => {
      Logger.debug('📺 Video info actualizada:', videoInfo);

      const prevId = state.currentTrack?.videoId || null;

      state.currentTrack = {
        videoId: videoInfo.videoId || prevId,
        title: videoInfo.title || state.currentTrack?.title || '',
        artist: videoInfo.channel || videoInfo.artist || state.currentTrack?.artist || '',
        channel: videoInfo.channel || videoInfo.artist || state.currentTrack?.channel || '',
        thumbnail: videoInfo.thumbnail || state.currentTrack?.thumbnail,
        channelAvatar: videoInfo.channelAvatar || state.currentTrack?.channelAvatar
      };
      if (window.musicPlayer) {
        window.musicPlayer.currentTrack = state.currentTrack;
      }

      state.nextVideoInfo = videoInfo.nextVideo || null;
      state.prevVideoInfo = videoInfo.prevVideo || null;

      if (state.djMixTriggeredFor && state.djMixTriggeredFor !== state.currentTrack.videoId) {
        state.djMixTriggeredFor = null;
      }
      if (state.djMixPreloadedFor && state.djMixPreloadedFor !== state.currentTrack.videoId) {
        state.djMixPreloadedFor = null;
        state.djMixNextTrack = null;
      }

      if (videoInfo.title) {
        document.getElementById('trackName').textContent = videoInfo.title;
      } else if (videoInfo.videoId && videoInfo.videoId !== prevId) {
        document.getElementById('trackName').textContent = 'Cargando...';
      }

      if (videoInfo.channel || videoInfo.artist) {
        document.getElementById('trackArtist').textContent = videoInfo.channel || videoInfo.artist;
      } else if (videoInfo.videoId && videoInfo.videoId !== prevId) {
        document.getElementById('trackArtist').textContent = 'SeaxMusic';
      }

      if (state.djMixEnabled) {
        window.ensureDjPreloadForCurrent?.();
      }

      window.scheduleMarqueeRefresh?.();
      window.musicPlayer?.updateSkipPreviews?.();
      window.updateLikeButton?.();

      if (window.nowPlayingManager?.isActive) {
        window.nowPlayingManager.updateSideImages(videoInfo.nextVideo, videoInfo.prevVideo);
      }

      // Proactively fetch next video info via Internal API (more reliable than DOM scraping)
      if (videoInfo.videoId && window.electronAPI?.getYTNextVideo) {
        window.fetchYTNextVideoInfo?.(videoInfo.videoId);
      }
    });
  }

  // Fetch next video info via YouTube Internal API (youtubei/v1/next)
  window.fetchYTNextVideoInfo = async (videoId) => {
    try {
      const info = await window.electronAPI.getYTNextVideo(videoId);
      if (info) {
        const state = window.appState;
        // Only update if different from current (avoid DOM scraping duplicates)
        const currentNext = state.nextVideoInfo;
        if (!currentNext || currentNext.videoId !== info.videoId) {
          state.nextVideoInfo = info;
          Logger.debug('[YT-API] nextVideoInfo updated:', info.title);
          // Update UI previews if nowPlaying is active
          if (window.nowPlayingManager?.isActive) {
            window.nowPlayingManager.updateSideImages(info, state.prevVideoInfo);
          }
          window.musicPlayer?.updateSkipPreviews?.();
        }
      }
    } catch (err) {
      Logger.debug('[YT-API] fetchYTNextVideoInfo failed:', err.message);
    }
  };

  if (window.electronAPI && window.electronAPI.onYouTubeUserLoggedIn) {
    window.electronAPI.onYouTubeUserLoggedIn((data) => {
      Logger.debug('✅ YouTube user logged in:', data);
      state.youtubeUser = data.user;
      state.isLoggedIn = true;
      window.updateLoaderStatus?.('Sesión iniciada, cargando contenido...');
      // Notify worker of session change
      window.electronAPI.notifyYTSessionChanged?.();
    });
  }

  if (window.electronAPI && window.electronAPI.onYouTubeUserLoggedOut) {
    window.electronAPI.onYouTubeUserLoggedOut(() => {
      Logger.debug('❌ YouTube user logged out');
      state.youtubeUser = null;
      state.isLoggedIn = false;
      // Notify worker of session change
      window.electronAPI.notifyYTSessionChanged?.();
    });
  }

  if (window.electronAPI && window.electronAPI.onRefreshHistory) {
    window.electronAPI.onRefreshHistory(() => {
      Logger.debug('🔄 Actualizando historial por cambio de canción...');
      setTimeout(() => {
        window.loadRecentlyPlayed?.(true);
      }, 5000);
    });
  }

  window.loadFavoritesFromStorage?.();
  window.wireHomeActions?.();

  if (window.electronAPI && window.electronAPI.onUpdateModalOpened) {
    window.electronAPI.onUpdateModalOpened(() => {
      Logger.debug('🔒 Modal de actualización abierto, bloqueando loader');
      window.setUpdateModalOpen?.(true);
    });
  }

  if (window.electronAPI && window.electronAPI.onUpdateModalClosed) {
    window.electronAPI.onUpdateModalClosed(() => {
      Logger.debug('✅ Modal de actualización cerrado, desbloqueando loader');
      window.setUpdateModalOpen?.(false);
      window.hideLoader?.();
    });
  }

  window.checkInitialSession?.();
  Logger.debug('✨ SeaxMusic ready!');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
