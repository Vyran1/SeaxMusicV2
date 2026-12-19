/**
 * IPC handlers para el YouTube Worker (Utility Process)
 * Expone API getNext al renderer via main process
 */

const { ipcMain } = require('electron');
const { getYTWorkerManager } = require('../../../dist/main/services/ytWorkerManager');
const logger = require('../utils/logger');

function setupYTWorkerIPC() {
  // Handler para obtener siguiente video via youtubei/v1/next
  ipcMain.handle('yt:get-next', async (event, { videoId, params }) => {
    // Validación básica
    if (!videoId || typeof videoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      logger.warn('[YT-WORKER] Invalid videoId:', videoId);
      return null;
    }

    try {
      const manager = getYTWorkerManager();
      const info = await manager.getNext(videoId, params);
      logger.debug('[YT-WORKER] getNext result:', info?.title || 'null');
      return info;
    } catch (error) {
      logger.error('[YT-WORKER] getNext failed:', error.message);
      // No lanzar error, devolver null para que el fallback DOM funcione
      return null;
    }
  });

  // Handler para notificar cambio de sesión (login/logout)
  ipcMain.handle('yt:session-changed', async () => {
    try {
      const manager = getYTWorkerManager();
      await manager.notifySessionChange();
      return { success: true };
    } catch (error) {
      logger.error('[YT-WORKER] Session sync failed:', error.message);
      return { success: false, error: error.message };
    }
  });

  // Health check
  ipcMain.handle('yt:health', async () => {
    const manager = getYTWorkerManager();
    return { status: 'ok', worker: !!manager };
  });

  logger.debug('[YT-WORKER] IPC handlers registered');
}

module.exports = { setupYTWorkerIPC };
