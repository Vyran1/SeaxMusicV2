const logger = require('./utils/logger');
const { app, BrowserWindow, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const state = require('./state');
const discordRPC = require('./services/discordRPC');
const appSettings = require('./services/appSettings');
const windowsIntegration = require('./services/windowsIntegration');
const AppUpdater = require('./services/autoUpdater');
const { createMainWindow } = require('./windows/mainWindow');
const { createYouTubeWindow, setupDeclarativeAdBlocker } = require('./windows/youtubeWindow');
const { shouldCheckForUpdates } = require('./utils/updatePolicy');

// Evitar throttling en segundo plano (audio estable)
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

// Deshabilitar caches problemáticos en Windows
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-gpu-program-cache');
app.commandLine.appendSwitch('disable-gpu-driver-bug-workarounds');
app.commandLine.appendSwitch('disable-accelerated-video-decode');
app.commandLine.appendSwitch('disable-accelerated-2d-canvas');
app.commandLine.appendSwitch('disable-features', 'OutOfBlinkCors');

// Forzar cache local dentro de userData para evitar errores de permisos en Windows
const cachePath = path.join(app.getPath('userData'), 'Cache');
const gpucachePath = path.join(app.getPath('userData'), 'GPUCache');
const userDataPath = app.getPath('userData');

// Crear directorios con permisos correctos ANTES de setPath
for (const dir of [cachePath, gpucachePath]) {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  } catch (e) {
    logger.warn('[CACHE] Could not create cache dir:', e.message);
  }
}
app.setPath('cache', cachePath);

// Also set GPU cache path
app.setPath('userData', userDataPath);

// Inicializar todos los listeners y canales de comunicación IPC
require('./ipc/playerIpc');
require('./ipc/djIpc');
require('./ipc/pipAndPreviewIpc');
require('./ipc/youtubeFeedsIpc');
require('./ipc/youtubeSearchIpc');
require('./ipc/favoritesIpc');
require('./ipc/authIpc');
require('./ipc/systemIpc');
require('./ipc/hotkeyIpc');
require('./ipc/windowIpc');
require('./ipc/ytWorkerIpc');

// Content-Security-Policy estricta para el renderer principal
const { session } = require('electron');

function setupCSP() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; " +
          "script-src 'self'; " +
          "style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://fonts.googleapis.com https://fonts.gstatic.com; " +
          "font-src 'self' https://cdnjs.cloudflare.com https://fonts.gstatic.com; " +
          "img-src 'self' https://i.ytimg.com https://img.youtube.com https://yt3.ggpht.com https://lh3.googleusercontent.com data: blob:; " +
          "connect-src 'self' https://lrclib.net https://api.github.com; " +
          "media-src 'self' https://www.youtube.com; " +
          "frame-src 'self' https://www.youtube.com; " +
          "object-src 'none'"
        ]
      }
    });
  });
}

// Ciclo de vida de la aplicación (Electron App Lifecycle)
app.whenReady().then(async () => {
  // Migrar y abrir el perfil después de que safeStorage pueda usar el llavero del SO.
  await state.initializeSessionStore(logger);

  // Inicializar CSP
  setupCSP();

  // Inicializar AdBlocker declarativo a nivel de red
  setupDeclarativeAdBlocker();

  // Inicializar ventana principal
  createMainWindow();
  windowsIntegration.initWindowsIntegration();

  // Métricas de CPU y memoria por proceso (solo --dev) para medir el trabajo en segundo plano
  if (process.argv.includes('--dev')) {
    setInterval(() => {
      app.getAppMetrics().forEach((m) => {
        logger.debug('[METRICS]', m.type, 'pid', m.pid,
          'cpu%', m.cpu.percentCPUUsage.toFixed(1),
          'memMB', Math.round(m.memory.workingSetSize / 1024));
      });
    }, 30000);
  }

  // Mantener reproducción estable en segundo plano (evita suspensión del sistema)
  if (powerSaveBlocker && !powerSaveBlocker.isStarted(state.powerSaveBlockerId || -1)) {
    state.powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    logger.debug('[POWER] powerSaveBlocker started:', state.powerSaveBlockerId);
  }

  // Inicializar Auto-Updater
  state.appUpdater = new AppUpdater();

  // Inicializar Discord Rich Presence (según preferencias guardadas)
  const initialSettings = appSettings.getAppSettings();
  discordRPC.updateOptions({
    showButtons: initialSettings.discordRpcButtons,
    showPlaylist: initialSettings.discordRpcShowPlaylist
  });
  discordRPC.setSyncProvider(() => {
    const info = state.lastVideoInfo;
    if (!info || !info.title) return false;
    const artist = info.channel || info.artist || 'YouTube';
    const playlistInfo = global.currentPlaylistInfo;
    const duration = state.lastTimeInfo?.duration || (typeof info.duration === 'number' ? info.duration : 0);
    if (info.videoId) {
      discordRPC.setVideoUrl(`https://www.youtube.com/watch?v=${info.videoId}`);
    }
    if (playlistInfo) {
      const cover = playlistInfo.discordCover || playlistInfo.cover || null;
      discordRPC.setPlaylistActivity(playlistInfo.name, info.title, artist, cover, duration, info.videoId || null);
    } else {
      const thumb = info.thumbnail || (info.videoId ? `https://i.ytimg.com/vi/${info.videoId}/hqdefault.jpg` : null);
      discordRPC.setPlayingActivity(info.title, artist, thumb, duration, info.videoId || null);
    }
    if (state.lastTimeInfo) {
      discordRPC.syncProgress(state.lastTimeInfo.currentTime, state.lastTimeInfo.duration, true);
    }
    if (!state.isPlaying) {
      discordRPC.setPausedActivity();
    }
    return true;
  });
  discordRPC.setEnabled(initialSettings.discordRpcEnabled);

  // Crear ventana de YouTube activa automáticamente al iniciar
  if (!state.youtubeWindow || state.youtubeWindow.isDestroyed()) {
    state.youtubeWindow = createYouTubeWindow(false);
    logger.debug('[YOUTUBE] YouTube window creada al iniciar (compartiendo sesión persistente)');
    state.youtubeWindow.loadURL('https://www.youtube.com');

      // Mostrar y abrir DevTools en modo desarrollo
      if (process.argv.includes('--dev')) {
        state.youtubeWindow.show();
        state.youtubeWindow.webContents.openDevTools({ mode: 'detach' });
        logger.debug('[DEV] YouTube window visible con DevTools');
      }

      // Inyectar script de monitoreo cuando cargue
      state.youtubeWindow.webContents.on('did-finish-load', () => {
        logger.debug('[YOUTUBE] YouTube cargado - Inyectando script de monitoreo');

        const monitoringScript = `
          (function() {
            console.log('[MONITOR] YouTube monitoring iniciado');

            window.checkYouTubeStatus = function() {
              try {
                const hasAvatar = !!document.querySelector('#avatar img, ytd-topbar-menu-button-renderer img');
                const hasLogout = !!document.querySelector('a[href*="logout"]');
                const isLoggedIn = hasAvatar || hasLogout;

                console.log('[MONITOR] Estado actual:', isLoggedIn ? 'LOGGED IN' : 'NOT LOGGED IN');

                return isLoggedIn;
              } catch (e) {
                console.error('[MONITOR] Error:', e);
                return false;
              }
            };

            setTimeout(() => {
              window.checkYouTubeStatus();
            }, 2000);
          })();
        `;

        state.youtubeWindow.webContents.executeJavaScript(monitoringScript)
          .catch(err => console.error('[YOUTUBE] Error inyectando monitor:', err));
      });

      const ytWin = state.youtubeWindow;
      state.youtubeWindow.on('closed', () => {
        if (state.youtubeWindow === ytWin) {
          state.youtubeWindow = null;
        }
      });

      // Inicializar YouTube Worker (Utility Process) tras cargar YouTube
      state.youtubeWindow.webContents.on('did-finish-load', async () => {
        try {
          const { getYTWorkerManager } = require('../../dist/main/services/ytWorkerManager');
          const manager = getYTWorkerManager();
          await manager.initialize(state.youtubeWindow);
          logger.debug('[YT-WORKER] Initialized and ready');
        } catch (err) {
          logger.error('[YT-WORKER] Initialization failed:', err.message);
        }
      });
    }

  // Manejo de Modal de Actualización en desarrollo / producción
  const isDevMode = process.argv.includes('--dev');
  const isPackaged = app.isPackaged;

  logger.debug('========================================');
  logger.debug('🔍 DIAGNÓSTICO DE ENTORNO:');
  logger.debug('   app.isPackaged:', isPackaged);
  logger.debug('   isDevMode (--dev flag):', isDevMode);
  logger.debug('   process.argv:', process.argv);
  logger.debug('   Versión:', app.getVersion());
  logger.debug('========================================');

  if (!shouldCheckForUpdates({ isDevMode, isPackaged })) {
    logger.debug('🔧 Modo desarrollo: modal y búsqueda automática de actualizaciones desactivados');
  } else {
    logger.debug('🚀 MODO PRODUCCIÓN - Iniciando verificación de actualizaciones...');

    if (state.mainWindow && !state.mainWindow.isDestroyed()) {
      state.mainWindow.webContents.send('update-log', '🚀 MODO PRODUCCIÓN - Verificando actualizaciones...');
    }

    setTimeout(async () => {
      if (state.appUpdater) {
        logger.debug('📦 appUpdater existe, verificando...');

        if (state.mainWindow && !state.mainWindow.isDestroyed()) {
          state.mainWindow.webContents.send('update-log', '📦 Verificando actualizaciones pendientes...');
        }

        const hasPending = await state.appUpdater.checkAndShowPendingUpdate();
        logger.debug('📦 ¿Hay actualización pendiente?', hasPending);

        if (!hasPending) {
          logger.debug('🔍 No hay pendiente, buscando nuevas actualizaciones...');
          if (state.mainWindow && !state.mainWindow.isDestroyed()) {
            state.mainWindow.webContents.send('update-log', '🔍 Buscando nuevas actualizaciones en GitHub...');
          }

          try {
            const currentVer = app.getVersion();
            logger.debug('📌 [MAIN] Versión actual de la app:', currentVer);
            if (state.mainWindow && !state.mainWindow.isDestroyed()) {
              state.mainWindow.webContents.send('update-log', '📌 Versión instalada: ' + currentVer);
            }

            logger.debug('🔍 [MAIN] Llamando state.appUpdater.checkForUpdatesAndNotify()...');
            if (state.mainWindow && !state.mainWindow.isDestroyed()) {
              state.mainWindow.webContents.send('update-log', '🔍 Iniciando verificación con state.appUpdater...');
            }

            await state.appUpdater.checkForUpdatesAndNotify();

          } catch (err) {
            console.error('❌ [MAIN] Error general:', err);
            if (state.mainWindow && !state.mainWindow.isDestroyed()) {
              state.mainWindow.webContents.send('update-log', '❌ Error: ' + err.message);
            }
          }
        }
      } else {
        logger.debug('❌ state.appUpdater es NULL!');
        if (state.mainWindow && !state.mainWindow.isDestroyed()) {
          state.mainWindow.webContents.send('update-log', '❌ ERROR: state.appUpdater es NULL');
        }
      }
    }, 1500);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  const isDevMode = process.argv.includes('--dev');

  // Destruir Discord Rich Presence al cerrar todas las ventanas
  discordRPC.destroy();

  if (process.platform !== 'darwin') {
    if (isDevMode) {
      logger.debug('[DEV] Todas las ventanas cerradas - app continúa en segundo plano para debug');
    } else {
      app.quit();
    }
  }
});

app.on('before-quit', async () => {
  state.isQuitting = true;
  windowsIntegration.destroyWindowsIntegration();

  // Shutdown YouTube Worker
  try {
    const { getYTWorkerManager } = require('../../dist/main/services/ytWorkerManager');
    const manager = getYTWorkerManager();
    if (manager) {
      await manager.shutdown();
      logger.debug('[YT-WORKER] Shutdown complete');
    }
  } catch (err) {
    logger.warn('[YT-WORKER] Shutdown error:', err.message);
  }

  if (state.powerSaveBlockerId !== null && powerSaveBlocker.isStarted(state.powerSaveBlockerId)) {
    powerSaveBlocker.stop(state.powerSaveBlockerId);
    state.powerSaveBlockerId = null;
  }
});
