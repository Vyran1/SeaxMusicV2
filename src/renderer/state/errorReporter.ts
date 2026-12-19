/**
 * ErrorReporter - Logging centralizado + Toast UI
 * - Guarda errores en localStorage (últimos 100)
 * - Emite toasts no intrusivos para errores recuperables
 * - Deduplica errores similares en ventana de 10s
 */

import { createStore, getStore } from './index';
import { AppError, ErrorCode, ErrorContext } from '../../shared/types/errors';

const ERRORS_KEY = 'seax:errors';
const MAX_STORED_ERRORS = 100;
const DEDUPE_WINDOW_MS = 10000; // 10 segundos

interface StoredError {
  id: string;
  code: ErrorCode;
  message: string;
  context: ErrorContext;
  recoverable: boolean;
  timestamp: number;
  count: number; // Para deduplicación
}

interface DedupeEntry {
  key: string;
  timestamp: number;
  count: number;
}

class ErrorReporter {
  private store: ReturnType<typeof getStore> | null = null;
  private dedupeCache = new Map<string, DedupeEntry>();
  private toastContainer: HTMLElement | null = null;
  private initialized = false;

  /** Inicializa el reporter (llamar desde app.js) */
  init(storeInstance?: ReturnType<typeof getStore>) {
    if (this.initialized) return;
    
    this.store = storeInstance || getStore();
    this.createToastContainer();
    this.cleanupOldErrors();
    this.initialized = true;
    
    console.log('[ErrorReporter] Initialized');
  }

  /** Reporta un error (AppError o Error genérico) */
  report(error: AppError | Error, extraContext: ErrorContext = {}): void {
    const appError = error instanceof AppError 
      ? error 
      : AppError.fromUnknown(error, 'UNKNOWN_ERROR', extraContext);

    // Enriquecer contexto
    const enrichedContext: ErrorContext = {
      ...appError.context,
      ...extraContext,
      currentPage: this.store?.state.ui.currentPage,
      currentTrack: this.store?.state.currentTrack?.title,
      queueLength: this.store?.state.queue.playQueue.length,
      isPlaying: this.store?.computed.isPlaying.value,
    };

    const errorRecord: StoredError = {
      id: appError.id,
      code: appError.code,
      message: appError.message,
      context: enrichedContext,
      recoverable: appError.recoverable,
      timestamp: appError.timestamp,
      count: 1
    };

    // Deduplicación
    const dedupeKey = this.getDedupeKey(appError.code, enrichedContext);
    const existingDedupe = this.dedupeCache.get(dedupeKey);
    
    if (existingDedupe && Date.now() - existingDedupe.timestamp < DEDUPE_WINDOW_MS) {
      existingDedupe.count++;
      // Actualizar count en storage
      this.updateErrorCount(appError.id, existingDedupe.count);
      // Si es recuperable y ya se mostró toast, no mostrar de nuevo
      if (appError.recoverable && existingDedupe.count > 1) {
        return;
      }
    } else {
      this.dedupeCache.set(dedupeKey, { key: dedupeKey, timestamp: Date.now(), count: 1 });
    }

    // Persistir
    this.persistError(errorRecord);

    // Log en consola (dev)
    const isDev = typeof window !== 'undefined' && (window as any).__DEV__;
    if (isDev) {
      console.error(`[ErrorReporter] ${appError.code}:`, appError.message, enrichedContext);
    }

    // Toast UI para errores recuperables
    if (appError.recoverable) {
      this.showToast(appError);
    }

    // Emitir evento en store para posible manejo adicional
    this.store?.emit('errorReported' as any, errorRecord);
  }

  /** Obtiene errores almacenados */
  getStoredErrors(): StoredError[] {
    try {
      const stored = localStorage.getItem(ERRORS_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }

  /** Limpia errores antiguos (más de 100) */
  private cleanupOldErrors(): void {
    try {
      const errors = this.getStoredErrors();
      if (errors.length > MAX_STORED_ERRORS) {
        const trimmed = errors.slice(-MAX_STORED_ERRORS);
        localStorage.setItem(ERRORS_KEY, JSON.stringify(trimmed));
      }
    } catch {
      // Ignorar errores de parsing
    }
  }

  /** Persiste un error en localStorage */
  private persistError(error: StoredError): void {
    try {
      const errors = this.getStoredErrors();
      errors.push(error);
      if (errors.length > MAX_STORED_ERRORS) {
        errors.shift();
      }
      localStorage.setItem(ERRORS_KEY, JSON.stringify(errors));
    } catch (e) {
      console.warn('[ErrorReporter] Failed to persist error:', e);
    }
  }

  /** Actualiza contador de error deduplicado */
  private updateErrorCount(id: string, count: number): void {
    try {
      const errors = this.getStoredErrors();
      const idx = errors.findIndex(e => e.id === id);
      if (idx >= 0) {
        errors[idx].count = count;
        localStorage.setItem(ERRORS_KEY, JSON.stringify(errors));
      }
    } catch {
      // Ignorar
    }
  }

  /** Genera clave de deduplicación */
  private getDedupeKey(code: ErrorCode, context: ErrorContext): string {
    // Clave basada en código + campos relevantes del contexto
    const relevant = [
      code,
      context.videoId,
      context.searchQuery,
      context.queueIndex,
      context.url
    ].filter(Boolean).join('|');
    return relevant;
  }

  /** Crea contenedor de toasts en el DOM */
  private createToastContainer(): void {
    if (this.toastContainer) return;
    
    this.toastContainer = document.createElement('div');
    this.toastContainer.id = 'seax-error-toasts';
    this.toastContainer.style.cssText = `
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 10000;
      display: flex;
      flex-direction: column;
      gap: 8px;
      pointer-events: none;
      max-width: 360px;
    `;
    document.body.appendChild(this.toastContainer);
  }

  /** Muestra toast para error recuperable */
  private showToast(error: AppError): void {
    if (!this.toastContainer) return;

    const toast = document.createElement('div');
    toast.style.cssText = `
      background: #1e1e1e;
      border-left: 4px solid #ff6b6b;
      border-radius: 8px;
      padding: 12px 16px;
      color: #fff;
      font-size: 13px;
      line-height: 1.4;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      animation: slideIn 0.3s ease-out;
      pointer-events: auto;
      display: flex;
      align-items: flex-start;
      gap: 12px;
    `;

    const icon = document.createElement('span');
    icon.textContent = '⚠';
    icon.style.cssText = 'font-size: 16px; flex-shrink: 0; margin-top: 2px;';

    const content = document.createElement('div');
    content.style.cssText = 'flex: 1; min-width: 0;';

    const title = document.createElement('div');
    title.style.cssText = 'font-weight: 600; margin-bottom: 4px;';
    title.textContent = this.getFriendlyTitle(error.code);

    const message = document.createElement('div');
    message.style.cssText = 'font-size: 12px; opacity: 0.85; word-break: break-word;';
    message.textContent = error.message;

    content.appendChild(title);
    content.appendChild(message);

    let actionBtn: HTMLButtonElement | null = null;
    if (error.recoverable) {
      actionBtn = document.createElement('button');
      actionBtn.textContent = 'Reintentar';
      actionBtn.style.cssText = `
        background: #1db954;
        border: none;
        border-radius: 4px;
        color: #fff;
        padding: 4px 12px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        flex-shrink: 0;
        transition: background 0.2s;
      `;
      actionBtn.onmouseover = () => actionBtn!.style.background = '#1ed760';
      actionBtn.onmouseout = () => actionBtn!.style.background = '#1db954';
      actionBtn.onclick = () => this.handleRetry(error);
    }

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = `
      background: none;
      border: none;
      color: #888;
      font-size: 14px;
      cursor: pointer;
      padding: 0 4px;
      flex-shrink: 0;
      line-height: 1;
    `;
    closeBtn.onclick = () => this.removeToast(toast);

    toast.appendChild(icon);
    toast.appendChild(content);
    if (actionBtn) toast.appendChild(actionBtn);
    toast.appendChild(closeBtn);

    this.toastContainer!.appendChild(toast);

    // Auto-remove después de 8s
    setTimeout(() => this.removeToast(toast), 8000);
  }

  /** Obtiene título amigable para el código de error */
  private getFriendlyTitle(code: ErrorCode): string {
    const titles: Record<ErrorCode, string> = {
      YT_API_FAILED: 'Error de YouTube',
      YT_API_UNAUTHORIZED: 'Sesión expirada',
      YT_API_RATE_LIMITED: 'Límite de YouTube',
      YT_API_NOT_FOUND: 'Video no encontrado',
      YT_API_PARSE_ERROR: 'Error de datos',
      YT_WORKER_UNAVAILABLE: 'Servicio no disponible',
      QUEUE_EMPTY: 'Cola vacía',
      QUEUE_INDEX_INVALID: 'Índice inválido',
      PLAYBACK_FAILED: 'Error de reproducción',
      AUDIO_DECODE_FAILED: 'Error de audio',
      VIDEO_ENDED_UNEXPECTED: 'Video finalizado',
      NEXT_TRACK_FAILED: 'Siguiente pista',
      SEARCH_NETWORK_ERROR: 'Error de búsqueda',
      SEARCH_PARSE_ERROR: 'Error de resultados',
      SEARCH_EMPTY_RESULTS: 'Sin resultados',
      AUTH_EXPIRED: 'Sesión expirada',
      AUTH_REQUIRED: 'Login requerido',
      AUTH_FAILED: 'Error de login',
      DJ_MIX_FAILED: 'Error DJ Mix',
      DJ_MIX_CROSSFADE_FAILED: 'Error crossfade',
      DJ_MIX_PRELOAD_FAILED: 'Error preload',
      SETTINGS_INVALID: 'Configuración inválida',
      SETTINGS_MIGRATION_FAILED: 'Migración fallida',
      SETTINGS_PERSIST_FAILED: 'Error guardando',
      NETWORK_OFFLINE: 'Sin conexión',
      NETWORK_TIMEOUT: 'Tiempo agotado',
      NETWORK_CORS_ERROR: 'Error CORS',
      UNKNOWN_ERROR: 'Error desconocido',
      VALIDATION_ERROR: 'Validación',
      PERMISSION_DENIED: 'Permiso denegado',
      NOT_IMPLEMENTED: 'No implementado'
    };
    return titles[code] || 'Error';
  }

  /** Maneja click en "Reintentar" */
  private handleRetry(error: AppError): void {
    // Emitir evento para que la app decida qué hacer
    this.store?.emit('errorRetry', { error, code: error.code });
    
    // Acciones comunes por código
    switch (error.code) {
      case 'YT_API_FAILED':
      case 'YT_API_UNAUTHORIZED':
        this.store?.emit('requestYouTubeRelogin', undefined);
        break;
      case 'NEXT_TRACK_FAILED':
        this.store?.emit('requestPlayNext', undefined);
        break;
      case 'SEARCH_NETWORK_ERROR':
        if (error.context.searchQuery) {
          this.store?.emit('requestRetrySearch', { query: error.context.searchQuery });
        }
        break;
      case 'PLAYBACK_FAILED':
      case 'AUDIO_DECODE_FAILED':
        this.store?.emit('requestRetryPlayback', undefined);
        break;
    }
  }

  /** Elimina toast con animación */
  private removeToast(toast: HTMLElement): void {
    toast.style.animation = 'slideOut 0.2s ease-in forwards';
    setTimeout(() => toast.remove(), 200);
  }
}

// Singleton
let _reporterInstance: ErrorReporter | null = null;

export function getErrorReporter(): ErrorReporter {
  if (!_reporterInstance) _reporterInstance = new ErrorReporter();
  return _reporterInstance;
}

export function initErrorReporter(store?: ReturnType<typeof getStore>): ErrorReporter {
  const reporter = getErrorReporter();
  reporter.init(store);
  return reporter;
}

// ===== Helper safeAsync =====

/**
 * Ejecuta una promesa de forma segura, nunca rechaza
 * En caso de error, lo reporta y devuelve fallback
 */
export async function safeAsync<T>(
  promise: Promise<T>,
  fallback: T,
  errorCode: ErrorCode = 'UNKNOWN_ERROR',
  context: ErrorContext = {}
): Promise<T> {
  try {
    return await promise;
  } catch (error: unknown) {
    getErrorReporter().report(error as Error, { ...context, errorCode });
    return fallback;
  }
}

/**
 * Versión síncrona de safeAsync
 */
export function safeSync<T>(
  fn: () => T,
  fallback: T,
  errorCode: ErrorCode = 'UNKNOWN_ERROR',
  context: ErrorContext = {}
): T {
  try {
    return fn();
  } catch (error: unknown) {
    getErrorReporter().report(error as Error, { ...context, errorCode });
    return fallback;
  }
}

// ===== Audit helper para catch vacíos =====

export function auditEmptyCatch(): string[] {
  // Esta función se usa en build/dev para encontrar catch vacíos
  // Implementación real sería un script separado
  return [];
}