const { ipcMain } = require('electron');
const state = require('../state');
const { isTrustedRenderer } = require('../utils/ipcSecurity');

const IPC_TIMINGS = {
  SEARCH_TIMEOUT_MS: 20000,
  PRELOAD_PAUSE_MS: 500,
  SEEK_DELAY_MS: 1000,
  YOUTUBE_LOAD_MS: 2500,
  RETRY_DELAY_MS: 3000,
  FORCE_PLAY_DELAY_MS: 1200,
  FADE_DELAY_MS: 1500,
  LOGIN_CHECK_INTERVAL_MS: 3000,
  VIDEO_PREVIEW_INTERVAL_MS: 400,
  AUX_LOAD_DELAY_MS: 8000
};

function handleRendererRequest(channel, handler) {
  return ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedRenderer(event)) {
      return { success: false, error: 'Origen IPC no permitido' };
    }
    return handler(event, ...args);
  });
}

function isAppUiSender(event) {
  return (
    isTrustedRenderer(event) ||
    !!(state.pipWindow && !state.pipWindow.isDestroyed() && state.pipWindow.webContents === event?.sender)
  );
}

module.exports = {
  IPC_TIMINGS,
  handleRendererRequest,
  isAppUiSender
};
