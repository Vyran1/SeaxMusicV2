const { ipcMain } = require('electron');
const logger = require('../utils/logger');
const state = require('../state');
const { createYouTubeWindow } = require('../windows/youtubeWindow');
const { isYouTubeVideoUrl } = require('../utils/youtubeUrl');
const { isTrustedRenderer } = require('../utils/ipcSecurity');
const { handleRendererRequest } = require('./ipcHelpers');

// ===== DJ MIX: Preload, swap y control de ventana secundaria =====
handleRendererRequest('dj-preload-next', async (event, payload = {}) => {
  const url = payload?.url;
  try {
    if (!isYouTubeVideoUrl(url)) {
      return { success: false, error: 'URL de video de YouTube no válida' };
    }

    if (!state.djWindow || state.djWindow.isDestroyed()) {
      state.djWindow = createYouTubeWindow(false);
      if (process.argv.includes('--dev')) {
        state.djWindow.webContents.openDevTools({ mode: 'detach' });
      }
      const djWin = state.djWindow;
      state.djWindow.on('closed', () => {
        if (state.djWindow === djWin) {
          state.djWindow = null;
        }
      });
    }

    state.djWindow.loadURL(url);

    try {
      state.djWindow.webContents.once('did-finish-load', () => {
        if (state.djWindow && !state.djWindow.isDestroyed()) {
          state.djWindow.webContents.send('dj-set-mode', { inactive: true });
          state.djWindow.webContents.send('youtube-control', 'volume', 0);
          state.djWindow.webContents.send('youtube-control', 'pause');
          state.djWindow.webContents.send('youtube-control', 'seek', 0);
        }
      });
    } catch (e) {}

    return { success: true };
  } catch (e) {
    console.error('[DJ MIX] Error preload:', e);
    return { success: false, error: e.message };
  }
});

handleRendererRequest('dj-close', async () => {
  try {
    if (state.djWindow && !state.djWindow.isDestroyed()) {
      state.djWindow.close();
      state.djWindow = null;
    }
  } catch (e) {}
  return { success: true };
});

handleRendererRequest('dj-swap-active', async () => {
  try {
    if (!state.djWindow || state.djWindow.isDestroyed() || !state.youtubeWindow || state.youtubeWindow.isDestroyed()) {
      return { success: false, error: 'Ventanas no disponibles' };
    }

    state.youtubeWindow.webContents.send('youtube-control', 'pause');
    state.youtubeWindow.webContents.send('youtube-control', 'volume', 0);
    try {
      state.youtubeWindow.webContents.setAudioMuted(true);
    } catch (e) {}

    const temp = state.youtubeWindow;
    state.youtubeWindow = state.djWindow;
    state.djWindow = temp;

    const mainVisible = !!(
      state.mainWindow &&
      !state.mainWindow.isDestroyed() &&
      state.mainWindow.isVisible() &&
      !state.mainWindow.isMinimized()
    );

    try {
      if (state.youtubeWindow && !state.youtubeWindow.isDestroyed()) {
        if (state.youtubeWindow.webContents.isAudioMuted()) {
          state.youtubeWindow.webContents.setAudioMuted(false);
          logger.debug('[DJ] Unmuted new active YouTube window during swap');
        }
        state.youtubeWindow.webContents.send('dj-set-mode', { inactive: false });
        // Re-sync visibility & volume on the swapped-in window so the visualizer stays active
        state.youtubeWindow.webContents.send('app-visibility', mainVisible);
        if (typeof state.currentAppVolume === 'number') {
          state.youtubeWindow.webContents.send('youtube-control', 'volume', state.currentAppVolume);
        }
      }
      if (state.djWindow && !state.djWindow.isDestroyed()) {
        state.djWindow.webContents.setAudioMuted(true);
        state.djWindow.webContents.send('app-visibility', false);
        state.djWindow.webContents.send('dj-set-mode', { inactive: true });
        state.djWindow.webContents.send('youtube-control', 'pause');
        state.djWindow.webContents.send('youtube-control', 'volume', 0);
      }
    } catch (e) {}

    return { success: true };
  } catch (e) {
    console.error('[DJ MIX] Error swap:', e);
    return { success: false, error: e.message };
  }
});

ipcMain.on('dj-set-window-volume', (event, payload = {}) => {
  if (!isTrustedRenderer(event)) return;
  const { target, volume } = payload || {};
  if (typeof volume !== 'number' || !isFinite(volume)) return;
  if (target !== 'inactive' && target !== 'active') return;
  const vol = Math.max(0, Math.min(1, volume));
  const win = target === 'inactive' ? state.getDjYouTubeWindow() : state.getActiveYouTubeWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send('youtube-control', 'volume', vol);
  }
});

ipcMain.on('dj-set-mode', (event, payload = {}) => {
  if (!isTrustedRenderer(event)) return;
  const { target, inactive } = payload || {};
  if (target !== 'inactive' && target !== 'active') return;
  if (typeof inactive !== 'boolean' && typeof inactive !== 'number') return;
  const win = target === 'inactive' ? state.getDjYouTubeWindow() : state.getActiveYouTubeWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send('dj-set-mode', { inactive: !!inactive });
  }
});

ipcMain.on('dj-control-window', (event, payload = {}) => {
  if (!isTrustedRenderer(event)) return;
  const { target, action, value } = payload || {};
  if (target !== 'inactive' && target !== 'active') return;
  const allowedActions = new Set(['play', 'pause', 'volume', 'seek', 'next', 'previous', 'fullscreen']);
  if (typeof action !== 'string' || !allowedActions.has(action)) return;
  if ((action === 'volume' || action === 'seek') && typeof value !== 'number') return;
  const win = target === 'inactive' ? state.getDjYouTubeWindow() : state.getActiveYouTubeWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send('youtube-control', action, value);
  }
});
