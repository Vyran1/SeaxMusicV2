const { ipcMain } = require('electron');
const state = require('../state');
const { createPipWindow } = require('../windows/pipWindow');
const { startVideoPreviewInternal, stopVideoPreviewInternal } = require('./videoPreview');
const { isTrustedRenderer } = require('../utils/ipcSecurity');
const { handleRendererRequest, isAppUiSender } = require('./ipcHelpers');

// ===== PiP Window IPC =====
handleRendererRequest('pip-open', async () => {
  createPipWindow();
  return { success: true };
});

ipcMain.handle('pip-close', async (event) => {
  if (!isAppUiSender(event)) return { success: false, error: 'Origen IPC no permitido' };
  if (state.pipWindow && !state.pipWindow.isDestroyed()) {
    state.pipWindow.close();
    return { success: true };
  }
  return { success: false };
});

ipcMain.on('pip-control', (event, payload = {}) => {
  if (!state.pipWindow || state.pipWindow.isDestroyed() || state.pipWindow.webContents !== event?.sender) return;
  const { action, value } = payload || {};
  const validActions = new Set(['play', 'pause', 'next', 'previous', 'seek', 'collapse', 'expand']);
  if (!validActions.has(action)) return;

  if (action === 'collapse') {
    const { collapsePip } = require('../windows/pipWindow');
    collapsePip();
    return;
  }
  if (action === 'expand') {
    const { expandPip } = require('../windows/pipWindow');
    expandPip();
    return;
  }

  if (action === 'play' || action === 'pause' || action === 'seek') {
    const active = state.getActiveYouTubeWindow();
    if (active && !active.isDestroyed()) {
      const safeValue = action === 'seek' && typeof value === 'number' ? Math.max(0, value) : undefined;
      active.webContents.send('youtube-control', action, safeValue);
    }
    return;
  }

  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('pip-control', { action, value });
    return;
  }
  const active = state.getActiveYouTubeWindow();
  if (active && !active.isDestroyed()) {
    active.webContents.send('youtube-control', action);
  }
});

ipcMain.on('aura-color-update', (event, rgb) => {
  if (!isTrustedRenderer(event)) return;
  if (typeof rgb !== 'string' || rgb.length > 64) return;
  state.lastAuraColor = rgb;
  if (state.pipWindow && !state.pipWindow.isDestroyed()) {
    state.pipWindow.webContents.send('pip-accent-color', rgb);
  }
});

ipcMain.on('pip-hover-update', (event, isHovering) => {
  if (!state.pipWindow || state.pipWindow.isDestroyed() || state.pipWindow.webContents !== event?.sender) return;
  if (typeof isHovering !== 'boolean') return;
  const { handlePipHover } = require('../windows/pipWindow');
  handlePipHover(isHovering);
});

// ===== Video Preview & Source Id =====
handleRendererRequest('start-video-preview', async () => {
  state.videoPreviewClients += 1;
  if (state.videoPreviewTimer) {
    return { success: true, clients: state.videoPreviewClients };
  }
  return startVideoPreviewInternal(state);
});

handleRendererRequest('stop-video-preview', async () => {
  state.videoPreviewClients = Math.max(0, state.videoPreviewClients - 1);
  if (state.videoPreviewClients > 0) {
    return { success: true, clients: state.videoPreviewClients };
  }
  return stopVideoPreviewInternal(state);
});

ipcMain.on('video-preview-frame', (event, dataUrl) => {
  if (!state.isEventFromActiveYouTube(event)) return;
  if (typeof dataUrl !== 'string' || dataUrl.length > 2_000_000 || !dataUrl.startsWith('data:image/')) return;
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('video-preview-frame', dataUrl);
  }
});

handleRendererRequest('get-video-source-id', () => {
  const active = state.getActiveYouTubeWindow();
  if (!active || active.isDestroyed()) {
    return { success: false, error: 'No hay ventana activa' };
  }
  return { success: true, sourceId: active.getMediaSourceId() };
});
