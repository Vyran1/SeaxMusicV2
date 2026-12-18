/**
 * Utility Process para YouTube (yt-worker)
 * - Aísla la ventana oculta de YouTube y la API interna
 * - Comunicación vía MessagePort con el main process
 * - Maneja cookies, localStorage y youtubei/v1/next
 */

import { YTApiClient, createYTApiClient } from './youtubeApi';
import type { NextVideoInfo, YTApiError } from '../shared/types/youtube';

interface WorkerMessage {
  type: 'init' | 'get-next' | 'set-cookies' | 'set-localstorage' | 'ping' | 'shutdown';
  id?: number;
  payload?: unknown;
}

interface WorkerResponse {
  type: 'init' | 'next' | 'error' | 'pong' | 'ready';
  id: number;
  payload?: unknown;
  error?: { code: string; message: string; context?: Record<string, unknown> };
}

class YTWorker {
  private apiClient: YTApiClient;
  private port: MessagePort | null = null;
  private pendingRequests = new Map<number, (response: WorkerResponse) => void>();
  private requestId = 0;

  constructor() {
    this.apiClient = createYTApiClient();
    this.setupIPC();
  }

  private setupIPC() {
    // Escuchar mensajes del main process via process.parentPort (UtilityProcess)
    if (typeof process !== 'undefined' && (process as any).parentPort) {
      const parentPort = (process as any).parentPort as MessagePort;
      parentPort.on('message', (msg: WorkerMessage) => this.handleMessage(msg, parentPort));
      parentPort.postMessage({ type: 'ready', id: 0 } as WorkerResponse);
    }
  }

  private handleMessage(msg: WorkerMessage, port: MessagePort) {
    this.port = port;
    switch (msg.type) {
      case 'init':
        this.send({ type: 'init', id: msg.id || 0, payload: { status: 'ok' } as any });
        break;
      case 'set-cookies':
        this.apiClient.setCookies(msg.payload as Array<{ name: string; value: string; domain: string; path: string }>);
        this.send({ type: 'init', id: msg.id || 0, payload: { status: 'cookies-set' } });
        break;
      case 'set-localstorage':
        this.apiClient.setLocalStorage(msg.payload as Record<string, string>);
        this.send({ type: 'init', id: msg.id || 0, payload: { status: 'localstorage-set' } });
        break;
      case 'get-next':
        this.handleGetNext(msg.id!, msg.payload as { videoId: string; params?: string });
        break;
      case 'ping':
        this.send({ type: 'pong', id: msg.id || 0 });
        break;
      case 'shutdown':
        this.shutdown();
        break;
    }
  }

  private async handleGetNext(id: number, payload: { videoId: string; params?: string }) {
    try {
      const info = await this.apiClient.fetchNext(payload.videoId, payload.params);
      this.send({ type: 'next', id, payload: info });
    } catch (error) {
      const err = error as YTApiError;
      this.send({
        type: 'error',
        id,
        error: {
          code: err.code || 'UNKNOWN',
          message: err.message,
          context: err.context
        }
      });
    }
  }

  private send(response: WorkerResponse) {
    if (this.port) {
      this.port.postMessage(response);
    }
  }

  private shutdown() {
    this.apiClient.pruneCache();
    if (this.port) {
      this.port.close();
    }
    process.exit(0);
  }
}

// Auto-inicio cuando se ejecuta como utility process
new YTWorker();

// Export para tests
export { YTWorker };