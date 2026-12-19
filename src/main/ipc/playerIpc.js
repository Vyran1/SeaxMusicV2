const logger = require('../utils/logger');
const { ipcMain, shell } = require('electron');
const state = require('../state');
const discordRPC = require('../services/discordRPC');
const windowsIntegration = require('../services/windowsIntegration');
const { createYouTubeWindow } = require('../windows/youtubeWindow');
const { getMaxResThumbnail } = require('../utils/thumbnails');
const { isYouTubeVideoUrl } = require('../utils/youtubeUrl');
const { isTrustedRenderer } = require('../utils/ipcSecurity');
const { handleRendererRequest, isAppUiSender } = require('./ipcHelpers');

ipcMain.handle('open-audio-output-settings', async (event) => {
  if (!isAppUiSender(event)) return { success: false, error: 'Solicitud no autorizada' };

  try {
    if (process.platform === 'win32') {
      await shell.openExternal('ms-settings:sound');
    } else if (process.platform === 'darwin') {
      await shell.openExternal('x-apple.systempreferences:com.apple.Sound-Settings.extension');
    } else {
      return { success: false, error: 'Abre los ajustes de sonido del sistema para elegir la salida de audio.' };
    }
    return { success: true };
  } catch (error) {
    logger.warn('[AUDIO OUTPUT] No se pudieron abrir los ajustes de sonido:', error);
    return { success: false, error: 'No se pudieron abrir los ajustes de sonido del sistema.' };
  }
});

// ===== BACKEND YOUTUBE PLAYER & VISUALIZER TELEMETRY =====
ipcMain.on('video-volume-updated', (event, realVolume) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  if (typeof realVolume !== 'number' || !Number.isFinite(realVolume)) return;
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('video-volume-updated', realVolume);
  }
  state.currentAppVolume = realVolume;
});

handleRendererRequest('create-backend-player', async (event, playerId) => {
  if (state.youtubeWindow && !state.youtubeWindow.isDestroyed()) {
    logger.debug('[REUSE] Reutilizando ventana de YouTube existente');
    state.youtubeWindow.focus();
    return { success: true, playerId, reused: true };
  }

  state.youtubeWindow = createYouTubeWindow(false);

  logger.debug('[YOUTUBE] YouTube window creada por create-backend-player');
  state.youtubeWindow.loadURL('https://www.youtube.com');

  if (process.argv.includes('--dev')) {
    state.youtubeWindow.show();
    state.youtubeWindow.webContents.openDevTools({ mode: 'detach' });
    logger.debug('[DEV] YouTube window visible con DevTools');
  }

  const ytWin = state.youtubeWindow;
  state.youtubeWindow.on('closed', () => {
    if (state.youtubeWindow === ytWin) {
      state.youtubeWindow = null;
    }
  });

  return { success: true, playerId };
});

ipcMain.on('backend-response', (event, payload = {}) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
  const { playerId, data } = payload;
  if (typeof playerId !== 'string' || playerId.length > 64 || !data || typeof data !== 'object') return;
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('player-response', { playerId, data });
  }
});

ipcMain.on('audio-frequency-data', (event, data) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  if ((!Array.isArray(data) && !ArrayBuffer.isView(data)) || data.length > 256) return;
  for (const value of data) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 255) return;
  }
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('audio-frequency-data', Array.from(data));
  }
});

// ===== AUDIO CONTROLS & PLAYBACK =====
ipcMain.on('audio-control', (event, action, value) => {
  if (!isAppUiSender(event)) return;
  if (!new Set(['play', 'pause', 'next', 'previous', 'volume', 'seek', 'fullscreen']).has(action)) return;
  logger.debug(`[CONTROL] Audio Control Command: ${action}`, value);

  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    if (action === 'play' && active.webContents.isAudioMuted()) {
      active.webContents.setAudioMuted(false);
      logger.debug('[VOLUME] Unmuted active YouTube window for audio-control play');
    }
    active.webContents.send('youtube-control', action, value);
    logger.debug(`[SENT] Sent to YouTube: ${action}`);
  } else {
    console.warn('[WARNING] YouTube window not available');
  }
});

ipcMain.on('retry-youtube-control', (event, { action, value }) => {
  if (!state.getActiveYouTubeWindow() || !isTrustedRenderer(event)) return;
  if (!new Set(['play', 'pause', 'next', 'previous', 'volume', 'seek']).has(action)) return;
  state.getActiveYouTubeWindow().webContents.send('youtube-control', action, value);
});

ipcMain.on('play-audio', (event, payload = {}) => {
  if (!isTrustedRenderer(event)) return;
  const { url, title, artist, playlistInfo } = payload;
  if (!isYouTubeVideoUrl(url)) {
    logger.warn('[PLAY] Se rechazó una URL de reproducción no válida');
    return;
  }
  logger.debug(`[PLAY] Playing: ${title} by ${artist}`);

  const effectivePlaylist = playlistInfo || global.currentPlaylistInfo || null;
  if (effectivePlaylist) {
    global.currentPlaylistInfo = effectivePlaylist;
    logger.debug('[PLAY] Playing from playlist:', effectivePlaylist.name, '- Cover:', effectivePlaylist.cover);
  } else {
    global.currentPlaylistInfo = null;
  }

  state.lastTimeInfo = null;
  discordRPC.unlockCover();
  discordRPC.setVideoUrl(url);

  if (effectivePlaylist) {
    const coverForDiscord = effectivePlaylist.discordCover || effectivePlaylist.cover || null;
    discordRPC.setPlaylistActivity(effectivePlaylist.name, title, artist, coverForDiscord, 0);
  } else {
    discordRPC.setPlayingActivity(title, artist, null, 0);
  }

  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    if (active.webContents.isAudioMuted()) {
      active.webContents.setAudioMuted(false);
      logger.debug('[VOLUME] Unmuted active YouTube window for play-audio');
    }
    active.loadURL(url);
  } else {
    console.warn('[WARNING] YouTube window not open');
  }
});

ipcMain.on('set-current-playlist', (event, playlistInfo) => {
  if (!isTrustedRenderer(event)) return;
  if (playlistInfo !== null && (!playlistInfo || typeof playlistInfo !== 'object' || Array.isArray(playlistInfo))) return;
  global.currentPlaylistInfo = playlistInfo;
  logger.debug('[PLAYLIST] Playlist info establecida:', playlistInfo?.name);
});

ipcMain.on('clear-current-playlist', (event) => {
  if (!isTrustedRenderer(event)) return;
  global.currentPlaylistInfo = null;
  logger.debug('[PLAYLIST] Playlist info limpiada');
});

ipcMain.on('seek-audio', (event, time) => {
  if (!isAppUiSender(event) || typeof time !== 'number' || !Number.isFinite(time) || time < 0) return;
  logger.debug(`[SEEK] Seeking to: ${time}s`);

  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    active.webContents.send('youtube-control', 'seek', time);
  }
  discordRPC.handleSeek(time);
});

let lastVolumeLogTime = 0;
const VOLUME_LOG_INTERVAL = 500;

ipcMain.on('update-volume', (event, volume) => {
  if (!isAppUiSender(event) || typeof volume !== 'number' || !Number.isFinite(volume)) return;
  volume = Math.max(0, Math.min(1, volume));
  state.currentAppVolume = volume;

  const now = Date.now();
  if (now - lastVolumeLogTime >= VOLUME_LOG_INTERVAL) {
    logger.debug(`[VOLUME] Volume: ${Math.round(volume * 100)}%`);
    lastVolumeLogTime = now;
  }

  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    active.webContents.send('youtube-control', 'volume', volume);
  }
});

ipcMain.on('force-play-current-video', (event) => {
  if (!isTrustedRenderer(event)) return;
  logger.debug('[FORCE] Force playing current video');

  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    if (active.webContents.isAudioMuted()) {
      active.webContents.setAudioMuted(false);
      logger.debug('[VOLUME] Unmuted active YouTube window for force-play-current-video');
    }
    active.webContents.send('youtube-control', 'play');
  }
});

ipcMain.on('set-repeat-mode', (event, mode) => {
  if (!isTrustedRenderer(event) || !new Set(['off', 'all', 'one']).has(mode)) return;
  state.repeatMode = mode;
  logger.debug('[REPEAT] Modo de repetición:', mode);

  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    active.webContents.send('set-repeat-mode', mode);
  }
});

ipcMain.on('set-shuffle-mode', (event, enabled) => {
  if (!isTrustedRenderer(event) || typeof enabled !== 'boolean') return;
  state.shuffleMode = enabled;
  logger.debug('[SHUFFLE] Modo aleatorio:', enabled);

  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    active.webContents.send('set-shuffle-mode', enabled);
  }
});

// ===== EVENTOS DE VIDEO DESDE YOUTUBE BACKEND =====
ipcMain.on('video-ended', (event) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  logger.debug('[VIDEO] Video terminado - Repeat mode:', state.repeatMode);

  if (state.repeatMode === 'one' && state.currentVideoUrl) {
    logger.debug('[REPEAT] Repetir canción actual...');
    const active = state.getActiveYouTubeWindow();
    if (active && !active.isDestroyed()) {
      active.webContents.send('youtube-control', 'seek', 0);
      setTimeout(() => {
        active.webContents.send('youtube-control', 'play');
      }, 100);
    }
  }

  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    logger.debug('[VIDEO] Notificando video-ended al renderer para cola de reproducción');
    state.mainWindow.webContents.send('video-ended');
  }
});

ipcMain.on('autoplay-next', (event, payload = {}) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  const { videoId, title } = payload;
  if (typeof videoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return;
  logger.debug(`[NEXT] Autoplay next: ${title}`);

  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    const nextUrl = `https://www.youtube.com/watch?v=${videoId}`;
    active.loadURL(nextUrl);
  }
});

ipcMain.on('update-video-info', (event, videoInfo) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  if (!videoInfo || typeof videoInfo !== 'object' || Array.isArray(videoInfo)) return;
  const boundedInfo = { ...videoInfo };
  for (const key of ['videoId', 'title', 'artist', 'channel', 'channelAvatar', 'duration', 'thumbnail']) {
    if (boundedInfo[key] !== undefined && (typeof boundedInfo[key] !== 'string' || boundedInfo[key].length > 4096)) {
      delete boundedInfo[key];
    }
  }
  if (boundedInfo.videoId && !/^[a-zA-Z0-9_-]{11}$/.test(boundedInfo.videoId)) delete boundedInfo.videoId;
  videoInfo = boundedInfo;
  state.lastVideoInfo = videoInfo;
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('update-video-info', videoInfo);
  }
  if (state.pipWindow && !state.pipWindow.isDestroyed()) {
    state.pipWindow.webContents.send('update-video-info', videoInfo);
  }
  windowsIntegration.updateTrayMenu();

  if (videoInfo.title) {
    const artist = videoInfo.channel || videoInfo.artist || 'YouTube';
    const sameVideoId = videoInfo.videoId && videoInfo.videoId === discordRPC.state.videoId;
    const sameTitleArtist = videoInfo.title === discordRPC.state.trackName && artist === discordRPC.state.trackArtist;
    const isSameTrack = sameVideoId || (sameTitleArtist && !videoInfo.videoId);

    let durationSeconds = 0;
    if (typeof videoInfo.duration === 'number') {
      durationSeconds = videoInfo.duration;
    } else if (typeof videoInfo.duration === 'string' && videoInfo.duration) {
      const parts = videoInfo.duration.split(':').map(Number);
      if (parts.length === 3) {
        durationSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
      } else if (parts.length === 2) {
        durationSeconds = parts[0] * 60 + parts[1];
      } else if (parts.length === 1) {
        durationSeconds = parts[0];
      }
    }

    if (!isSameTrack || !discordRPC.state.trackName) {
      const playlistInfo = global.currentPlaylistInfo;
      if (playlistInfo) {
        const playlistCover = playlistInfo.discordCover || playlistInfo.cover || null;
        discordRPC.setPlaylistActivity(
          playlistInfo.name,
          videoInfo.title,
          artist,
          playlistCover,
          durationSeconds,
          videoInfo.videoId || null
        );
      } else {
        const thumbnail = getMaxResThumbnail(videoInfo.thumbnail, videoInfo.videoId);
        discordRPC.setPlayingActivity(
          videoInfo.title,
          artist,
          thumbnail,
          durationSeconds,
          videoInfo.videoId || null
        );
      }
    } else if (durationSeconds > 0 && !discordRPC.state.duration) {
      discordRPC.syncProgress(discordRPC.state.currentTime, durationSeconds, true);
    }
  }
});

ipcMain.on('update-time', (event, timeInfo) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  if (!timeInfo || typeof timeInfo.currentTime !== 'number' || !Number.isFinite(timeInfo.currentTime)) return;
  state.lastTimeInfo = {
    currentTime: timeInfo.currentTime,
    duration: typeof timeInfo.duration === 'number' && Number.isFinite(timeInfo.duration) ? timeInfo.duration : 0
  };
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('audio-time-update', timeInfo);
  }
  if (state.pipWindow && !state.pipWindow.isDestroyed()) {
    state.pipWindow.webContents.send('audio-time-update', timeInfo);
  }
  discordRPC.syncProgress(timeInfo.currentTime, timeInfo.duration);
});

ipcMain.on('video-playing', (event) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  state.isPlaying = true;
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('audio-started');
  }
  if (state.pipWindow && !state.pipWindow.isDestroyed()) {
    state.pipWindow.webContents.send('video-playing');
  }

  discordRPC.resumeActivity();
  windowsIntegration.refreshWindowsIntegration();
});

ipcMain.on('video-paused', (event) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  state.isPlaying = false;
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('audio-paused');
  }
  if (state.pipWindow && !state.pipWindow.isDestroyed()) {
    state.pipWindow.webContents.send('video-paused');
  }

  discordRPC.setPausedActivity();
  windowsIntegration.refreshWindowsIntegration();
});

ipcMain.on('media-session-action', (event, payload = {}) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  const action = payload?.action;
  if (!new Set(['play', 'pause', 'next', 'prev', 'seekTo']).has(action)) return;
  const msg = { action };
  if (action === 'seekTo') {
    const seekTime = Number(payload?.seekTime);
    if (!Number.isFinite(seekTime) || seekTime < 0) return;
    msg.seekTime = seekTime;
  }
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('global-hotkey-triggered', msg);
  }
});

ipcMain.on('video-url-changed', (event, url) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  if (typeof url !== 'string' || url.length > 2048) return;
  if (
    url &&
    (url.includes('accounts.google.com') ||
      url.includes('signin') ||
      url.includes('ServiceLogin') ||
      url.includes('Logout'))
  ) {
    logger.debug('[VIDEO] Ignorando URL de login (no es video)');
    return;
  }
  logger.debug('[VIDEO] Video URL changed:', url);

  state.lastTimeInfo = null;
  discordRPC.unlockCover();
  discordRPC.setVideoUrl(url);
});

ipcMain.on('video-cover-updated', (event, coverUrl) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  if (typeof coverUrl !== 'string' || coverUrl.length > 4096 || !/^https:\/\/(?:i\.ytimg\.com|img\.youtube\.com|yt3\.ggpht\.com)\//.test(coverUrl)) {
    return;
  }
  logger.debug('[COVER] Cover updated:', coverUrl);

  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('update-album-cover', coverUrl);
    logger.debug('[HISTORY] Notificación para actualizar historial');
    state.mainWindow.webContents.send('refresh-history');
  }

  discordRPC.setInitialTrackImage(coverUrl);

  setTimeout(() => {
    if (state.youtubeWindow && !state.youtubeWindow.isDestroyed()) {
      logger.debug('[VOLUME] Sincronizando volumen al cambiar video:', Math.round(state.currentAppVolume * 100) + '%');
      state.youtubeWindow.webContents.send('youtube-control', 'volume', state.currentAppVolume);
    }
  }, 500);
});

ipcMain.on('youtube-ready', (event) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  logger.debug('[OK] YouTube window is ready and communication established');
});
