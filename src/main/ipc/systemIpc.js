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
function broadcastEqPreset(preset) {
  const targets = [
    state.getActiveYouTubeWindow(),
    state.getDjYouTubeWindow(),
    state.auxYoutubeWindow,
    ...(Array.isArray(state.backendWindows) ? state.backendWindows : [])
  ];
  for (const win of targets) {
    if (win && !win.isDestroyed()) {
      try {
        win.webContents.send('set-eq-preset', preset);
      } catch {
        // ignorar ventanas en transición
      }
    }
  }
}

ipcMain.handle('get-app-settings', (event) => {
  if (rejectUntrusted(event)) return { success: false, error: 'Origen IPC no permitido' };
  return { success: true, settings: appSettings.getAppSettings() };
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
  } else if (result.key === 'eqPreset') {
    broadcastEqPreset(result.value);
  }

  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('app-settings-changed', result.settings);
  }

  return result;
});
