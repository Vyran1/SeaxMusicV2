const { ipcMain, app } = require('electron');
const state = require('../state');
const { isTrustedRenderer } = require('../utils/ipcSecurity');
const appSettings = require('../services/appSettings');
const discordRPC = require('../services/discordRPC');

function rejectUntrusted(event) {
  return !isTrustedRenderer(event);
}

// ===== Always on Top (PiP) =====
ipcMain.handle('set-always-on-top', (event, payload = {}) => {
  if (rejectUntrusted(event)) return { success: false, error: 'Origen IPC no permitido' };
  const enabled = payload?.enabled;
  if (typeof enabled !== 'boolean') return { success: false, error: 'Valor enabled no válido' };
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    try {
      state.mainWindow.setAlwaysOnTop(enabled, 'screen-saver');
    } catch (e) { }
  }
  return { success: true, enabled };
});

// ===== IPC HANDLERS DE AUTO-UPDATER =====
ipcMain.handle('check-for-updates', async (event) => {
  if (rejectUntrusted(event)) return { success: false, error: 'Origen IPC no permitido' };
  if (state.appUpdater) {
    try {
      const result = await state.appUpdater.checkForUpdates();
      return { success: true, result };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
  return { success: false, error: 'Updater not initialized' };
});

ipcMain.handle('quit-and-install', async (event) => {
  if (rejectUntrusted(event)) return { success: false, error: 'Origen IPC no permitido' };
  if (state.appUpdater) {
    state.appUpdater.quitAndInstall();
    return { success: true };
  }
  return { success: false, error: 'Updater not initialized' };
});

ipcMain.handle('get-app-version', async (event) => {
  if (rejectUntrusted(event)) return null;
  return app.getVersion();
});

// ===== Ajustes persistentes de la aplicación =====
const AUDIO_SETTING_KEYS = new Set([
  'eqEnabled',
  'eqPreset',
  'eqPreamp',
  'eqBands',
  'audioLimiter'
]);

function getAudioTargets() {
  return [
    state.getActiveYouTubeWindow(),
    state.getDjYouTubeWindow(),
    state.auxYoutubeWindow,
    ...(Array.isArray(state.backendWindows) ? state.backendWindows : [])
  ];
}

function broadcastAudioConfig(config) {
  for (const win of getAudioTargets()) {
    if (win && !win.isDestroyed()) {
      try {
        win.webContents.send('set-audio-config', config);
      } catch (error) {
        console.warn('[AUDIO] No se pudo enviar la configuración:', error.message);
      }
    }
  }
}

// El reproductor de YouTube puede navegar o recargarse (login, SPA). En vez de
// depender solo del push, cada preload pide la configuración al arrancar.
ipcMain.on('request-audio-config', (event) => {
  const senderId = event.sender?.id;
  if (!Number.isInteger(senderId)) return;
  const isPlayerWindow = getAudioTargets().some((win) => (
    win && !win.isDestroyed() && win.webContents.id === senderId
  ));
  if (!isPlayerWindow) return;
  event.sender.send('set-audio-config', appSettings.getAudioConfig());
});

function notifyMainWindowSettings(settings) {
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('app-settings-changed', settings);
  }
}

ipcMain.handle('get-app-settings', (event) => {
  if (rejectUntrusted(event)) return { success: false, error: 'Origen IPC no permitido' };
  return { success: true, settings: appSettings.getAppSettings() };
});

// ===== Audio DSP (ecualizador de 10 bandas) =====
ipcMain.handle('get-audio-config', (event) => {
  if (rejectUntrusted(event)) return { success: false, error: 'Origen IPC no permitido' };
  return {
    success: true,
    config: appSettings.getAudioConfig(),
    ...appSettings.getAudioConfigPresets()
  };
});

ipcMain.handle('set-audio-config', (event, patch) => {
  if (rejectUntrusted(event)) return { success: false, error: 'Origen IPC no permitido' };
  const result = appSettings.setAudioConfig(patch);
  if (!result.success) return result;

  broadcastAudioConfig(result.config);
  notifyMainWindowSettings(appSettings.getAppSettings());
  return result;
});

ipcMain.handle('set-app-setting', (event, payload = {}) => {
  if (rejectUntrusted(event)) return { success: false, error: 'Origen IPC no permitido' };
  const result = appSettings.setAppSetting(payload?.key, payload?.value);
  if (!result.success) return result;

  if (result.key === 'discordRpcEnabled') {
    discordRPC.setEnabled(result.value);
  } else if (result.key === 'discordRpcButtons' || result.key === 'discordRpcShowPlaylist') {
    discordRPC.updateOptions({
      showButtons: result.settings.discordRpcButtons,
      showPlaylist: result.settings.discordRpcShowPlaylist
    });
  } else if (AUDIO_SETTING_KEYS.has(result.key)) {
    broadcastAudioConfig(appSettings.getAudioConfig());
  }

  notifyMainWindowSettings(result.settings);
  return result;
});
