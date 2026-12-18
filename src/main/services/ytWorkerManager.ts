/**
 * Gestor del Utility Process para YouTube (yt-worker)
 * - Arranca/para el worker
 * - Maneja comunicación MessagePort
 * - Reenvía cookies/localStorage
 * - Expone API `getNext(videoId)` al main/renderer
 */

import { app, utilityProcess, session, BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import { saveYTSession, restoreYTSession, clearYTSession, type YTCookie } from './ytSession';
import type { NextVideoInfo, YTApiError } from '../../shared/types/youtube';

interface PendingRequest {
  resolve: (value: NextVideoInfo | null) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

export class YTWorkerManager {
  private worker: ReturnType<typeof utilityProcess.fork> | null = null;
  private pendingRequests = new Map<number, PendingRequest>();
  private requestId = 0;
  private isShuttingDown = false;
  private ytWindow: BrowserWindow | null = null;

  /** Inicializa el manager y arranca el worker */
  async initialize(ytWindow: BrowserWindow): Promise<void> {
    this.ytWindow = ytWindow;

    // Restaurar sesión ANTES de arrancar worker (para que tenga cookies)
    await restoreYTSession(ytWindow);

    // Arrancar utility process
    this.worker = utilityProcess.fork(path.join(__dirname, '..', '..', 'worker', 'ytWorker.js'), [], {
      env: { ...process.env, NODE_ENV: process.env.NODE_ENV || 'production' }
    });

    this.worker.on('message', (msg: any) => this.handleWorkerMessage(msg));
    this.worker.on('exit', (code) => this.handleWorkerExit(code));
    this.worker.on('error', (err) => console.error('[YT-WORKER] Error:', err));

    // Esperar a que el worker esté listo
    await this.waitForReady();

    // Enviar cookies y localStorage al worker
    await this.syncSessionToWorker();

    // Guardar sesión periódicamente
    this.startPeriodicSave();

    console.log('[YT-WORKER] Manager initialized');
  }

  /** Obtiene el siguiente video para un videoId */
  async getNext(videoId: string, params?: string): Promise<NextVideoInfo | null> {
    if (!this.worker) throw new Error('Worker not initialized');

    return new Promise((resolve, reject) => {
      const id = ++this.requestId;
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error('YT Worker timeout'));
      }, 15000);

      this.pendingRequests.set(id, { resolve, reject, timeout });

      this.worker!.postMessage({
        type: 'get-next',
        id,
        payload: { videoId, params }
      });
    });
  }

  /** Notifica al worker que la sesión cambió (login/logout) */
  async notifySessionChange(): Promise<void> {
    if (!this.worker || !this.ytWindow) return;
    await this.syncSessionToWorker();
  }

  /** Cierra el worker limpiamente */
  async shutdown(): Promise<void> {
    this.isShuttingDown = true;
    if (this.worker) {
      this.worker.postMessage({ type: 'shutdown' });
      this.worker = null;
    }
    // Rechazar peticiones pendientes
    for (const [, req] of this.pendingRequests) {
      clearTimeout(req.timeout);
      req.reject(new Error('Worker shutdown'));
    }
    this.pendingRequests.clear();
    console.log('[YT-WORKER] Shutdown complete');
  }

  private async waitForReady(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.worker) return reject(new Error('No worker'));

      const timeout = setTimeout(() => reject(new Error('Worker ready timeout')), 10000);

      const handler = (msg: any) => {
        if (msg.type === 'ready') {
          clearTimeout(timeout);
          this.worker?.off('message', handler);
          resolve();
        }
      };
      this.worker.on('message', handler);
    });
  }

  private handleWorkerMessage(msg: any) {
    if (msg.type === 'next' || msg.type === 'error') {
      const pending = this.pendingRequests.get(msg.id);
      if (pending) {
        clearTimeout(pending.timeout);
        this.pendingRequests.delete(msg.id);
        if (msg.type === 'next') {
          pending.resolve(msg.payload);
        } else {
          const err = new Error(msg.error?.message || 'YT Worker error');
          (err as any).code = msg.error?.code;
          (err as any).context = msg.error?.context;
          pending.reject(err);
        }
      }
    }
  }

  private handleWorkerExit(code: number) {
    console.log('[YT-WORKER] Exited with code', code);
    this.worker = null;

    // Rechazar peticiones pendientes
    for (const [, req] of this.pendingRequests) {
      clearTimeout(req.timeout);
      req.reject(new Error(`Worker exited: ${code}`));
    }
    this.pendingRequests.clear();

    // Auto-reiniciar si no es apagado intencional
    if (!this.isShuttingDown && this.ytWindow) {
      console.log('[YT-WORKER] Restarting...');
      setTimeout(() => this.initialize(this.ytWindow!), 2000);
    }
  }

  private async syncSessionToWorker(): Promise<void> {
    if (!this.worker || !this.ytWindow) return;

    // Cookies
    const cookies = await session.defaultSession.cookies.get({ url: 'https://www.youtube.com' });
    const ytCookies: YTCookie[] = cookies
      .filter(c => c.domain && (c.domain.includes('youtube.com') || c.domain.includes('google.com')))
      .map(c => ({
        name: c.name,
        value: c.value,
        domain: c.domain!,
        path: c.path,
        secure: c.secure,
        httpOnly: c.httpOnly,
        expirationDate: c.expirationDate,
        session: c.session
      }));

    this.worker.postMessage({ type: 'set-cookies', payload: ytCookies });

    // localStorage
    try {
      const lsJson = await this.ytWindow.webContents.executeJavaScript('JSON.stringify(localStorage)');
      const localStorage = JSON.parse(lsJson);
      this.worker.postMessage({ type: 'set-localstorage', payload: localStorage });
    } catch {
      // Ignorar
    }
  }

  private startPeriodicSave(): void {
    setInterval(async () => {
      if (this.ytWindow && !this.ytWindow.isDestroyed()) {
        await saveYTSession(this.ytWindow);
      }
    }, 5 * 60 * 1000); // Cada 5 min
  }
}

// Singleton
let managerInstance: YTWorkerManager | null = null;

export function getYTWorkerManager(): YTWorkerManager {
  if (!managerInstance) managerInstance = new YTWorkerManager();
  return managerInstance;
}

export function setYTWorkerManager(m: YTWorkerManager | null) {
  managerInstance = m;
}