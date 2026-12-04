const logger = require('../utils/logger');
const RPC = require('discord-rpc');
const {
  ACTIVITY_TYPE_LISTENING,
  STATUS_DISPLAY_DEFAULT,
  STATUS_DISPLAY_DETAILS,
  sanitizeDiscordText,
  sanitizeDiscordImage,
  buildDiscordButtons,
  computeDiscordTimestamps,
  buildRawRpcActivity
} = require('../utils/discordPayload');

const CLIENT_ID = '1461594775936434339';

function createInitialState() {
  return {
    isPlaying: false,
    playlistName: null,
    trackName: null,
    trackArtist: null,
    trackImage: null,
    videoUrl: null,
    videoId: null,
    duration: 0,
    currentTime: 0,
    isPaused: false,
    startTimestamp: null,
    endTimestamp: null,
    coverLocked: false
  };
}

class DiscordRichPresence {
  constructor() {
    this.enabled = true;
    this.client = null;
    this.isConnected = false;
    this.isConnecting = false;
    this.currentActivity = null;
    this.debounceTimeout = null;
    this.reconnectTimeout = null;
    this.reconnectAttempts = 0;
    this.maxFastReconnectAttempts = 5;
    this.lastProgressSyncAt = 0;
    this.syncProvider = null;

    this.options = {
      showButtons: true,
      showPlaylist: true
    };

    this.state = createInitialState();
  }

  setSyncProvider(providerFn) {
    this.syncProvider = typeof providerFn === 'function' ? providerFn : null;
  }

  updateOptions(nextOptions = {}) {
    let changed = false;
    if (typeof nextOptions.showButtons === 'boolean' && nextOptions.showButtons !== this.options.showButtons) {
      this.options.showButtons = nextOptions.showButtons;
      changed = true;
    }
    if (typeof nextOptions.showPlaylist === 'boolean' && nextOptions.showPlaylist !== this.options.showPlaylist) {
      this.options.showPlaylist = nextOptions.showPlaylist;
      changed = true;
    }

    if (changed && this.enabled && this.isConnected) {
      this.currentActivity = null;
      this.refreshCurrentActivity();
    }
  }

  async initialize() {
    if (!this.enabled || this.isConnecting || this.isConnected) return;
    this.isConnecting = true;

    try {
      logger.debug('[DISCORD] Inicializando Discord Rich Presence...');
      if (this.client) {
        try { this.client.destroy(); } catch {}
      }

      const client = new RPC.Client({ transport: 'ipc' });
      this.client = client;

      client.on('ready', () => {
        if (this.client !== client) return;
        logger.debug('[DISCORD] ✅ Conectado a Discord como', client.user?.username || 'usuario');
        this.isConnected = true;
        this.isConnecting = false;
        this.reconnectAttempts = 0;

        if (!this.enabled) {
          this.destroy();
          return;
        }

        if (this.syncProvider) {
          const synced = this.syncProvider();
          if (synced) return;
        }
        this.setIdleActivity();
      });

      client.on('disconnected', () => {
        if (this.client !== client) return;
        logger.debug('[DISCORD] ❌ Desconectado de Discord');
        this.isConnected = false;
        this.isConnecting = false;
        this.scheduleReconnect();
      });

      await client.login({ clientId: CLIENT_ID });
      this.isConnecting = false;
    } catch (error) {
      logger.debug('[DISCORD] Discord no disponible todavía:', error.message);
      this.isConnected = false;
      this.isConnecting = false;
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (!this.enabled) return;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    const delay =
      this.reconnectAttempts < this.maxFastReconnectAttempts
        ? Math.min(5000 * Math.pow(2, this.reconnectAttempts), 60000)
        : 60000;

    logger.debug(`[DISCORD] Reintentando conexión en ${Math.round(delay / 1000)}s...`);
    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = null;
      if (!this.enabled || this.isConnected) return;
      this.reconnectAttempts++;
      this.initialize();
    }, delay);
  }

  reconnectNowIfNeeded() {
    if (!this.enabled || this.isConnected || this.isConnecting) return;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.reconnectAttempts = 0;
    this.initialize();
  }

  setEnabled(enabled) {
    const next = Boolean(enabled);
    if (this.enabled === next && (!next || this.client || this.isConnected)) return;
    this.enabled = next;

    if (!next) {
      if (this.debounceTimeout) {
        clearTimeout(this.debounceTimeout);
        this.debounceTimeout = null;
      }
      if (this.reconnectTimeout) {
        clearTimeout(this.reconnectTimeout);
        this.reconnectTimeout = null;
      }
      this.clearActivity();
      this.destroy();
    } else {
      this.reconnectAttempts = 0;
      this.initialize();
    }
  }

  setVideoUrl(url) {
    this.state.videoUrl = typeof url === 'string' ? url : null;
  }

  clearPendingDebounce() {
    if (this.debounceTimeout) {
      clearTimeout(this.debounceTimeout);
      this.debounceTimeout = null;
    }
  }

  setIdleActivity() {
    this.clearPendingDebounce();
    if (!this.enabled || !this.isConnected || !this.client) return;

    this.state.playlistName = null;
    const activity = {
      type: ACTIVITY_TYPE_LISTENING,
      statusDisplayType: STATUS_DISPLAY_DEFAULT,
      details: 'Explorando SeaxMusic',
      state: 'Buscando nueva música',
      largeImageKey: 'seaxmusic_logo',
      largeImageText: 'SeaxMusic',
      smallImageKey: 'seaxmusic_logo2',
      smallImageText: 'Listo para reproducir',
      instance: false,
      buttons: buildDiscordButtons({ showButtons: this.options.showButtons })
    };

    this.updateActivity(activity);
  }

  buildPlayingActivity() {
    const showPlaylist = Boolean(this.options.showPlaylist && this.state.playlistName);
    const cleanTitle = sanitizeDiscordText(this.state.trackName, 'SeaxMusic');
    const cleanArtist = sanitizeDiscordText(this.state.trackArtist, 'Artista');
    const cleanPlaylist = showPlaylist ? sanitizeDiscordText(this.state.playlistName, 'Playlist') : null;
    const imageToUse = sanitizeDiscordImage(this.state.trackImage, 'seaxmusic_logo');

    const stateLine = showPlaylist
      ? sanitizeDiscordText(`${cleanArtist} • ${cleanPlaylist}`, cleanArtist)
      : cleanArtist;

    return {
      type: ACTIVITY_TYPE_LISTENING,
      statusDisplayType: STATUS_DISPLAY_DETAILS,
      details: cleanTitle,
      state: stateLine,
      largeImageKey: imageToUse,
      largeImageText: showPlaylist ? sanitizeDiscordText(`Playlist: ${cleanPlaylist}`) : cleanTitle,
      smallImageKey: 'seaxmusic_logo2',
      smallImageText: showPlaylist
        ? sanitizeDiscordText(`En playlist: ${cleanPlaylist}`)
        : 'SeaxMusic • Reproduciendo',
      startTimestamp: this.state.startTimestamp,
      endTimestamp: this.state.endTimestamp || undefined,
      instance: false,
      buttons: buildDiscordButtons({
        videoUrl: this.state.videoUrl,
        showButtons: this.options.showButtons
      })
    };
  }

  buildPausedActivity() {
    const showPlaylist = Boolean(this.options.showPlaylist && this.state.playlistName);
    const cleanTitle = this.state.trackName
      ? sanitizeDiscordText(this.state.trackName, 'SeaxMusic')
      : 'En pausa';
    const cleanArtist = this.state.trackArtist
      ? sanitizeDiscordText(this.state.trackArtist, 'SeaxMusic')
      : 'SeaxMusic';
    const cleanPlaylist = showPlaylist ? sanitizeDiscordText(this.state.playlistName, 'Playlist') : null;
    const imageToUse = sanitizeDiscordImage(this.state.trackImage, 'seaxmusic_logo');

    return {
      type: ACTIVITY_TYPE_LISTENING,
      statusDisplayType: STATUS_DISPLAY_DEFAULT,
      details: cleanTitle,
      state: showPlaylist
        ? sanitizeDiscordText(`${cleanArtist} • ${cleanPlaylist} (Pausado)`)
        : sanitizeDiscordText(`${cleanArtist} • En pausa`),
      largeImageKey: imageToUse,
      largeImageText: showPlaylist ? sanitizeDiscordText(`Playlist: ${cleanPlaylist}`) : cleanTitle,
      smallImageKey: 'seaxmusic_logo2',
      smallImageText: 'SeaxMusic • Pausado',
      instance: false,
      buttons: buildDiscordButtons({
        videoUrl: this.state.videoUrl,
        showButtons: this.options.showButtons
      })
    };
  }

  refreshCurrentActivity() {
    if (!this.enabled || !this.isConnected || !this.client) return;
    if (!this.state.trackName) {
      this.setIdleActivity();
      return;
    }
    if (this.state.isPaused || !this.state.isPlaying) {
      this.updateActivity(this.buildPausedActivity());
      return;
    }
    this.updateActivity(this.buildPlayingActivity());
  }

  setPlayingActivity(trackName, trackArtist, trackImage, duration = 0, videoId = null) {
    this.reconnectNowIfNeeded();
    if (!this.enabled || !this.isConnected || !this.client) return;

    const oldTrackName = this.state.trackName;
    const oldTrackArtist = this.state.trackArtist;
    const oldVideoId = this.state.videoId;
    const sameTrack =
      Boolean(videoId && oldVideoId && videoId === oldVideoId) ||
      Boolean(!videoId && trackName === oldTrackName && trackArtist === oldTrackArtist);

    if (!sameTrack) {
      this.state.coverLocked = false;
      this.state.trackImage = null;
      this.state.currentTime = 0;
      logger.debug('[DISCORD] Nueva pista detectada, desbloqueando cover');
    }

    this.state.isPlaying = true;
    this.state.isPaused = false;
    this.state.playlistName = null;
    this.state.trackName = trackName;
    this.state.trackArtist = trackArtist;
    this.state.videoId = videoId || (sameTrack ? oldVideoId : null);

    if (videoId && !this.state.videoUrl) {
      this.state.videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    }

    const safeImage = sanitizeDiscordImage(trackImage, '');
    if (safeImage) {
      this.state.trackImage = safeImage;
      this.state.coverLocked = true;
    }

    if (Number(duration) > 0) {
      this.state.duration = Number(duration);
    } else if (!sameTrack) {
      this.state.duration = 0;
    }

    const { startTimestamp, endTimestamp } = computeDiscordTimestamps({
      currentTime: sameTrack ? this.state.currentTime : 0,
      duration: this.state.duration
    });
    this.state.startTimestamp = startTimestamp;
    this.state.endTimestamp = endTimestamp;

    this.clearPendingDebounce();
    this.debounceTimeout = setTimeout(() => {
      this.debounceTimeout = null;
      if (!this.enabled || !this.state.isPlaying || this.state.isPaused) return;
      this.updateActivity(this.buildPlayingActivity());
    }, 150);
  }

  setPlaylistActivity(playlistName, trackName, trackArtist, playlistCover, duration = 0, videoId = null) {
    this.reconnectNowIfNeeded();
    if (!this.enabled || !this.isConnected || !this.client) return;

    const oldTrackName = this.state.trackName;
    const oldTrackArtist = this.state.trackArtist;
    const oldVideoId = this.state.videoId;
    const sameTrack =
      Boolean(videoId && oldVideoId && videoId === oldVideoId) ||
      Boolean(!videoId && trackName === oldTrackName && trackArtist === oldTrackArtist);

    if (!sameTrack) {
      this.state.coverLocked = false;
      this.state.trackImage = null;
      this.state.currentTime = 0;
      logger.debug('[DISCORD] Nueva pista en playlist, desbloqueando cover');
    }

    this.state.isPlaying = true;
    this.state.isPaused = false;
    this.state.trackName = trackName;
    this.state.trackArtist = trackArtist;
    this.state.playlistName = playlistName;
    this.state.videoId = videoId || (sameTrack ? oldVideoId : null);

    if (videoId && !this.state.videoUrl) {
      this.state.videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    }

    const safeCover = sanitizeDiscordImage(playlistCover, '');
    if (safeCover) {
      this.state.trackImage = safeCover;
      this.state.coverLocked = true;
    }

    if (Number(duration) > 0) {
      this.state.duration = Number(duration);
    } else if (!sameTrack) {
      this.state.duration = 0;
    }

    const { startTimestamp, endTimestamp } = computeDiscordTimestamps({
      currentTime: sameTrack ? this.state.currentTime : 0,
      duration: this.state.duration
    });
    this.state.startTimestamp = startTimestamp;
    this.state.endTimestamp = endTimestamp;

    this.clearPendingDebounce();
    this.debounceTimeout = setTimeout(() => {
      this.debounceTimeout = null;
      if (!this.enabled || !this.state.isPlaying || this.state.isPaused) return;
      this.updateActivity(this.buildPlayingActivity());
    }, 150);
  }

  setPausedActivity() {
    this.clearPendingDebounce();
    if (!this.enabled || !this.isConnected || !this.client) return;

    this.state.isPlaying = false;
    this.state.isPaused = true;
    this.updateActivity(this.buildPausedActivity());
  }

  resumeActivity() {
    this.clearPendingDebounce();
    if (!this.enabled || !this.isConnected || !this.client || !this.state.trackName) return;
    if (this.state.isPlaying && !this.state.isPaused) return;

    this.state.isPlaying = true;
    this.state.isPaused = false;

    const { startTimestamp, endTimestamp } = computeDiscordTimestamps({
      currentTime: this.state.currentTime,
      duration: this.state.duration
    });
    this.state.startTimestamp = startTimestamp;
    this.state.endTimestamp = endTimestamp;

    this.updateActivity(this.buildPlayingActivity());
  }

  syncProgress(currentTime, duration, force = false) {
    const safeCurrent = Math.max(0, Number(currentTime) || 0);
    const prevDuration = this.state.duration || 0;
    this.state.currentTime = safeCurrent;
    if (Number(duration) > 0 && Number.isFinite(Number(duration))) {
      this.state.duration = Number(duration);
    }

    if (!this.enabled || !this.isConnected || !this.client) return;
    if (!this.state.isPlaying || this.state.isPaused || !this.state.trackName) return;

    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const expectedCurrent = this.state.startTimestamp ? nowSec - this.state.startTimestamp : 0;
    const drift = Math.abs(expectedCurrent - safeCurrent);
    const durationJustArrived = prevDuration <= 0 && this.state.duration > 0;

    if (!force && !durationJustArrived && drift < 3) return;
    if (!force && nowMs - this.lastProgressSyncAt < 2000) return;

    this.lastProgressSyncAt = nowMs;
    const { startTimestamp, endTimestamp } = computeDiscordTimestamps({
      currentTime: safeCurrent,
      duration: this.state.duration,
      nowSec
    });
    this.state.startTimestamp = startTimestamp;
    this.state.endTimestamp = endTimestamp;
    this.updateActivity(this.buildPlayingActivity());
  }

  handleSeek(seekTime) {
    const safeSeek = Math.max(0, Number(seekTime) || 0);
    this.syncProgress(safeSeek, this.state.duration, true);
  }

  setInitialTrackImage(imageUrl) {
    const safeUrl = sanitizeDiscordImage(imageUrl, '');
    if (!this.state.coverLocked && safeUrl) {
      logger.debug('[DISCORD] Estableciendo imagen inicial del track y bloqueando');
      this.state.trackImage = safeUrl;
      this.state.coverLocked = true;
      if (this.enabled && this.isConnected && this.state.trackName) {
        this.refreshCurrentActivity();
      }
    } else {
      logger.debug('[DISCORD] Cover ya bloqueado o no válido, ignorando nueva imagen');
    }
  }

  unlockCover() {
    logger.debug('[DISCORD] Desbloqueando cover para nueva canción');
    this.state.coverLocked = false;
    this.state.trackImage = null;
    this.state.playlistName = null;
  }

  activityEquals(a, b) {
    if (!a || !b) return false;
    const fields = [
      'type', 'statusDisplayType', 'details', 'state',
      'largeImageKey', 'largeImageText', 'smallImageKey', 'smallImageText',
      'startTimestamp', 'endTimestamp', 'instance'
    ];
    for (const field of fields) {
      if ((a[field] ?? null) !== (b[field] ?? null)) return false;
    }

    const buttonsA = a.buttons || [];
    const buttonsB = b.buttons || [];
    if (buttonsA.length !== buttonsB.length) return false;
    for (let i = 0; i < buttonsA.length; i++) {
      if (buttonsA[i].label !== buttonsB[i].label || buttonsA[i].url !== buttonsB[i].url) {
        return false;
      }
    }

    return true;
  }

  updateActivity(activity) {
    if (!this.enabled || !this.isConnected || !this.client) return;

    try {
      if (this.currentActivity && this.activityEquals(this.currentActivity, activity)) {
        logger.debug('[DISCORD] Actividad idéntica, omitiendo actualización');
        return;
      }

      this.currentActivity = activity;
      const rawActivity = buildRawRpcActivity(activity);

      // Enviar SET_ACTIVITY directamente para conservar type: 2 ("Escuchando") y status_display_type
      const promise = typeof this.client.request === 'function'
        ? this.client.request('SET_ACTIVITY', { pid: process.pid, activity: rawActivity })
        : this.client.setActivity(activity);

      Promise.resolve(promise).catch((error) => {
        logger.debug('[DISCORD] Error asíncrono actualizando actividad:', error?.message || error);
      });

      logger.debug('[DISCORD] Actividad actualizada:', rawActivity.details);
    } catch (error) {
      console.error('[DISCORD] Error actualizando actividad:', error.message);
    }
  }

  clearActivity() {
    this.clearPendingDebounce();
    if (!this.isConnected || !this.client) {
      this.currentActivity = null;
      this.state = createInitialState();
      return;
    }

    try {
      Promise.resolve(this.client.clearActivity()).catch(() => {});
      this.currentActivity = null;
      this.state = createInitialState();
      logger.debug('[DISCORD] Actividad limpiada');
    } catch (error) {
      console.error('[DISCORD] Error limpiando actividad:', error.message);
    }
  }

  sanitizeString(str) {
    return sanitizeDiscordText(str, 'Desconocido', 128);
  }

  destroy() {
    this.clearPendingDebounce();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    const client = this.client;
    this.client = null;
    this.isConnected = false;
    this.isConnecting = false;

    if (client) {
      try {
        client.destroy();
      } catch {
        // Ignorar errores al destruir
      }
    }
    logger.debug('[DISCORD] Cliente destruido');
  }
}

module.exports = new DiscordRichPresence();
