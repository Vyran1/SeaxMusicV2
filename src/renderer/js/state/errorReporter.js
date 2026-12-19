/**
 * ErrorReporter - Versión JavaScript para carga via script tag
 * Logging centralizado + Toast UI
 */

(function(global) {
  'use strict';

  // ===== Error Codes =====
  const ErrorCode = {
    YT_API_FAILED: 'YT_API_FAILED',
    YT_API_UNAUTHORIZED: 'YT_API_UNAUTHORIZED',
    YT_API_RATE_LIMITED: 'YT_API_RATE_LIMITED',
    YT_API_NOT_FOUND: 'YT_API_NOT_FOUND',
    YT_API_PARSE_ERROR: 'YT_API_PARSE_ERROR',
    YT_WORKER_UNAVAILABLE: 'YT_WORKER_UNAVAILABLE',
    QUEUE_EMPTY: 'QUEUE_EMPTY',
    QUEUE_INDEX_INVALID: 'QUEUE_INDEX_INVALID',
    PLAYBACK_FAILED: 'PLAYBACK_FAILED',
    AUDIO_DECODE_FAILED: 'AUDIO_DECODE_FAILED',
    VIDEO_ENDED_UNEXPECTED: 'VIDEO_ENDED_UNEXPECTED',
    NEXT_TRACK_FAILED: 'NEXT_TRACK_FAILED',
    SEARCH_NETWORK_ERROR: 'SEARCH_NETWORK_ERROR',
    SEARCH_PARSE_ERROR: 'SEARCH_PARSE_ERROR',
    SEARCH_EMPTY_RESULTS: 'SEARCH_EMPTY_RESULTS',
    AUTH_EXPIRED: 'AUTH_EXPIRED',
    AUTH_REQUIRED: 'AUTH_REQUIRED',
    AUTH_FAILED: 'AUTH_FAILED',
    DJ_MIX_FAILED: 'DJ_MIX_FAILED',
    DJ_MIX_CROSSFADE_FAILED: 'DJ_MIX_CROSSFADE_FAILED',
    DJ_MIX_PRELOAD_FAILED: 'DJ_MIX_PRELOAD_FAILED',
    SETTINGS_INVALID: 'SETTINGS_INVALID',
    SETTINGS_MIGRATION_FAILED: 'SETTINGS_MIGRATION_FAILED',
    SETTINGS_PERSIST_FAILED: 'SETTINGS_PERSIST_FAILED',
    NETWORK_OFFLINE: 'NETWORK_OFFLINE',
    NETWORK_TIMEOUT: 'NETWORK_TIMEOUT',
    NETWORK_CORS_ERROR: 'NETWORK_CORS_ERROR',
    UNKNOWN_ERROR: 'UNKNOWN_ERROR',
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    PERMISSION_DENIED: 'PERMISSION_DENIED',
    NOT_IMPLEMENTED: 'NOT_IMPLEMENTED'
  };

  // ===== AppError Class =====
  class AppError extends Error {
    constructor(code, message, options = {}) {
      super(message);
      this.name = 'AppError';
      this.code = code;
      this.context = options.context || {};
      this.recoverable = options.recoverable !== false;
      this.timestamp = Date.now();
      this.id = code + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      if (options.cause?.stack) {
        this.stack = this.stack + '\nCaused by: ' + options.cause.stack;
      }
    }

    toJSON() {
      return {
        id: this.id,
        name: this.name,
        code: this.code,
        message: this.message,
        context: this.context,
        recoverable: this.recoverable,
        timestamp: this.timestamp,
        stack: this.stack
      };
    }

    static fromUnknown(error, defaultCode = 'UNKNOWN_ERROR', context = {}) {
      if (error instanceof AppError) return error;
      if (error instanceof Error) {
        return new AppError(defaultCode, error.message, { context, cause: error });
      }
      return new AppError(defaultCode, String(error), { context });
    }

    is(code) { return this.code === code; }
  }

  // ===== Predefined Errors =====
  const Errors = {
    ytApi: {
      failed: (context, cause) => new AppError('YT_API_FAILED', 'YouTube API request failed', { context, recoverable: true, cause }),
      unauthorized: (context) => new AppError('YT_API_UNAUTHORIZED', 'YouTube authentication expired', { context, recoverable: true }),
      rateLimited: (context) => new AppError('YT_API_RATE_LIMITED', 'YouTube rate limit exceeded', { context, recoverable: true }),
      notFound: (context) => new AppError('YT_API_NOT_FOUND', 'Video not found', { context, recoverable: false }),
      parseError: (context, cause) => new AppError('YT_API_PARSE_ERROR', 'Failed to parse YouTube API response', { context, recoverable: false, cause })
    },
    queue: {
      empty: (context) => new AppError('QUEUE_EMPTY', 'Playback queue is empty', { context, recoverable: false }),
      indexInvalid: (index, length) => new AppError('QUEUE_INDEX_INVALID', 'Queue index ' + index + ' out of bounds (length: ' + length + ')', { context: { queueIndex: index, queueLength: length }, recoverable: false })
    },
    playback: {
      failed: (context, cause) => new AppError('PLAYBACK_FAILED', 'Playback failed', { context, recoverable: true, cause }),
      audioDecode: (context, cause) => new AppError('AUDIO_DECODE_FAILED', 'Audio decoding failed', { context, recoverable: true, cause }),
      videoEndedUnexpected: (context) => new AppError('VIDEO_ENDED_UNEXPECTED', 'Video ended unexpectedly', { context, recoverable: true }),
      nextTrack: (context, cause) => new AppError('NEXT_TRACK_FAILED', 'Failed to load next track', { context, recoverable: true, cause })
    },
    search: {
      networkError: (query, cause) => new AppError('SEARCH_NETWORK_ERROR', 'Search failed for "' + query + '"', { context: { searchQuery: query }, recoverable: true, cause }),
      parseError: (query, cause) => new AppError('SEARCH_PARSE_ERROR', 'Failed to parse search results for "' + query + '"', { context: { searchQuery: query }, recoverable: false, cause }),
      empty: (query) => new AppError('SEARCH_EMPTY_RESULTS', 'No results for "' + query + '"', { context: { searchQuery: query }, recoverable: false })
    },
    auth: {
      expired: (context) => new AppError('AUTH_EXPIRED', 'YouTube session expired, please log in again', { context, recoverable: true }),
      required: (context) => new AppError('AUTH_REQUIRED', 'Authentication required', { context, recoverable: true }),
      failed: (context, cause) => new AppError('AUTH_FAILED', 'Authentication failed', { context, recoverable: true, cause })
    },
    djMix: {
      failed: (context, cause) => new AppError('DJ_MIX_FAILED', 'DJ Mix transition failed', { context, recoverable: true, cause }),
      crossfade: (context, cause) => new AppError('DJ_MIX_CROSSFADE_FAILED', 'Crossfade failed', { context, recoverable: true, cause }),
      preload: (context, cause) => new AppError('DJ_MIX_PRELOAD_FAILED', 'Failed to preload next track', { context, recoverable: true, cause })
    },
    settings: {
      invalid: (key, value, reason) => new AppError('SETTINGS_INVALID', 'Invalid setting "' + key + '": ' + reason, { context: { settingKey: key, settingValue: value }, recoverable: false }),
      migrationFailed: (cause) => new AppError('SETTINGS_MIGRATION_FAILED', 'Settings migration failed', { recoverable: false, cause }),
      persistFailed: (cause) => new AppError('SETTINGS_PERSIST_FAILED', 'Failed to persist settings', { recoverable: true, cause })
    },
    network: {
      offline: () => new AppError('NETWORK_OFFLINE', 'Network is offline', { recoverable: true }),
      timeout: (url) => new AppError('NETWORK_TIMEOUT', 'Request timeout: ' + url, { context: { url }, recoverable: true }),
      cors: (url) => new AppError('NETWORK_CORS_ERROR', 'CORS error: ' + url, { context: { url }, recoverable: false })
    },
    validation: (field, message, context) => new AppError('VALIDATION_ERROR', 'Validation failed for ' + field + ': ' + message, { context, recoverable: false }),
    unknown: (error, context) => AppError.fromUnknown(error, 'UNKNOWN_ERROR', context)
  };

  // ===== ErrorReporter Class =====
  const ERRORS_KEY = 'seax:errors';
  const MAX_STORED_ERRORS = 100;
  const DEDUPE_WINDOW_MS = 10000;

  class ErrorReporter {
    constructor() {
      this.store = null;
      this.dedupeCache = new Map();
      this.toastContainer = null;
      this.initialized = false;
    }

    init(storeInstance) {
      if (this.initialized) return;
      this.store = storeInstance || (global.getStore ? global.getStore() : null);
      this.createToastContainer();
      this.cleanupOldErrors();
      this.initialized = true;
      console.log('[ErrorReporter] Initialized');
    }

    report(error, extraContext = {}) {
      const appError = error instanceof AppError ? error : AppError.fromUnknown(error, 'UNKNOWN_ERROR', extraContext);

      const enrichedContext = {
        ...appError.context,
        ...extraContext,
        currentPage: this.store?.state?.ui?.currentPage,
        currentTrack: this.store?.state?.currentTrack?.title,
        queueLength: this.store?.state?.queue?.playQueue?.length,
        isPlaying: this.store?.computed?.isPlaying?.value
      };

      const errorRecord = {
        id: appError.id,
        code: appError.code,
        message: appError.message,
        context: enrichedContext,
        recoverable: appError.recoverable,
        timestamp: appError.timestamp,
        count: 1
      };

      const dedupeKey = this.getDedupeKey(appError.code, enrichedContext);
      const existingDedupe = this.dedupeCache.get(dedupeKey);

      if (existingDedupe && Date.now() - existingDedupe.timestamp < DEDUPE_WINDOW_MS) {
        existingDedupe.count++;
        this.updateErrorCount(appError.id, existingDedupe.count);
        if (appError.recoverable && existingDedupe.count > 1) return;
      } else {
        this.dedupeCache.set(dedupeKey, { key: dedupeKey, timestamp: Date.now(), count: 1 });
      }

      this.persistError(errorRecord);

      if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'development') {
        console.error('[ErrorReporter] ' + appError.code + ':', appError.message, enrichedContext);
      } else if (global.console && console.error) {
        console.error('[ErrorReporter] ' + appError.code + ':', appError.message, enrichedContext);
      }

      if (appError.recoverable) {
        this.showToast(appError);
      }

      if (this.store && this.store.emit) {
        this.store.emit('errorReported', errorRecord);
      }
    }

    getStoredErrors() {
      try {
        const stored = localStorage.getItem(ERRORS_KEY);
        return stored ? JSON.parse(stored) : [];
      } catch { return []; }
    }

    cleanupOldErrors() {
      try {
        const errors = this.getStoredErrors();
        if (errors.length > MAX_STORED_ERRORS) {
          localStorage.setItem(ERRORS_KEY, JSON.stringify(errors.slice(-MAX_STORED_ERRORS)));
        }
      } catch {}
    }

    persistError(error) {
      try {
        const errors = this.getStoredErrors();
        errors.push(error);
        if (errors.length > MAX_STORED_ERRORS) errors.shift();
        localStorage.setItem(ERRORS_KEY, JSON.stringify(errors));
      } catch (e) {
        console.warn('[ErrorReporter] Failed to persist error:', e);
      }
    }

    updateErrorCount(id, count) {
      try {
        const errors = this.getStoredErrors();
        const idx = errors.findIndex(e => e.id === id);
        if (idx >= 0) {
          errors[idx].count = count;
          localStorage.setItem(ERRORS_KEY, JSON.stringify(errors));
        }
      } catch {}
    }

    getDedupeKey(code, context) {
      return [code, context.videoId, context.searchQuery, context.queueIndex, context.url].filter(Boolean).join('|');
    }

    createToastContainer() {
      if (this.toastContainer) return;
      this.toastContainer = document.createElement('div');
      this.toastContainer.id = 'seax-error-toasts';
      this.toastContainer.style.cssText = 
        'position:fixed;bottom:24px;right:24px;z-index:10000;display:flex;flex-direction:column;gap:8px;pointer-events:none;max-width:360px;';
      document.body.appendChild(this.toastContainer);
    }

    showToast(error) {
      if (!this.toastContainer) return;

      const toast = document.createElement('div');
      toast.style.cssText = 
        'background:#1e1e1e;border-left:4px solid #ff6b6b;border-radius:8px;padding:12px 16px;color:#fff;font-size:13px;line-height:1.4;box-shadow:0 4px 12px rgba(0,0,0,0.3);animation:slideIn 0.3s ease-out;pointer-events:auto;display:flex;align-items:flex-start;gap:12px;';

      const icon = document.createElement('span');
      icon.textContent = '⚠';
      icon.style.cssText = 'font-size:16px;flex-shrink:0;margin-top:2px;';

      const content = document.createElement('div');
      content.style.cssText = 'flex:1;min-width:0;';

      const title = document.createElement('div');
      title.style.cssText = 'font-weight:600;margin-bottom:4px;';
      title.textContent = this.getFriendlyTitle(error.code);

      const message = document.createElement('div');
      message.style.cssText = 'font-size:12px;opacity:0.85;word-break:break-word;';
      message.textContent = error.message;

      content.appendChild(title);
      content.appendChild(message);

      let actionBtn = null;
      if (error.recoverable) {
        actionBtn = document.createElement('button');
        actionBtn.textContent = 'Reintentar';
        actionBtn.style.cssText = 
          'background:#1db954;border:none;border-radius:4px;color:#fff;padding:4px 12px;font-size:11px;font-weight:600;cursor:pointer;flex-shrink:0;transition:background 0.2s;';
        actionBtn.onmouseover = () => { actionBtn.style.background = '#1ed760'; };
        actionBtn.onmouseout = () => { actionBtn.style.background = '#1db954'; };
        actionBtn.onclick = () => this.handleRetry(error);
      }

      const closeBtn = document.createElement('button');
      closeBtn.textContent = '✕';
      closeBtn.style.cssText = 
        'background:none;border:none;color:#888;font-size:14px;cursor:pointer;padding:0 4px;flex-shrink:0;line-height:1;';
      closeBtn.onclick = () => this.removeToast(toast);

      toast.appendChild(icon);
      toast.appendChild(content);
      if (actionBtn) toast.appendChild(actionBtn);
      toast.appendChild(closeBtn);

      this.toastContainer.appendChild(toast);
      setTimeout(() => this.removeToast(toast), 8000);
    }

    getFriendlyTitle(code) {
      const titles = {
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

    handleRetry(error) {
      if (this.store && this.store.emit) {
        this.store.emit('errorRetry', { error, code: error.code });
      }
      switch (error.code) {
        case 'YT_API_FAILED':
        case 'YT_API_UNAUTHORIZED':
          if (this.store) this.store.emit('requestYouTubeRelogin');
          break;
        case 'NEXT_TRACK_FAILED':
          if (this.store) this.store.emit('requestPlayNext');
          break;
        case 'SEARCH_NETWORK_ERROR':
          if (this.store && error.context.searchQuery) {
            this.store.emit('requestRetrySearch', { query: error.context.searchQuery });
          }
          break;
        case 'PLAYBACK_FAILED':
        case 'AUDIO_DECODE_FAILED':
          if (this.store) this.store.emit('requestRetryPlayback');
          break;
      }
    }

    removeToast(toast) {
      toast.style.animation = 'slideOut 0.2s ease-in forwards';
      setTimeout(() => toast.remove(), 200);
    }
  }

  // Singleton
  let _reporterInstance = null;

  function getErrorReporter() {
    if (!_reporterInstance) _reporterInstance = new ErrorReporter();
    return _reporterInstance;
  }

  function initErrorReporter(store) {
    const reporter = getErrorReporter();
    reporter.init(store);
    return reporter;
  }

  // ===== safeAsync / safeSync =====
  async function safeAsync(promise, fallback, errorCode = 'UNKNOWN_ERROR', context = {}) {
    try {
      return await promise;
    } catch (error) {
      getErrorReporter().report(error, { ...context, errorCode });
      return fallback;
    }
  }

  function safeSync(fn, fallback, errorCode = 'UNKNOWN_ERROR', context = {}) {
    try {
      return fn();
    } catch (error) {
      getErrorReporter().report(error, { ...context, errorCode });
      return fallback;
    }
  }

  // Exponer globalmente
  global.AppError = AppError;
  global.Errors = Errors;
  global.ErrorCode = ErrorCode;
  global.ErrorReporter = ErrorReporter;
  global.getErrorReporter = getErrorReporter;
  global.initErrorReporter = initErrorReporter;
  global.safeAsync = safeAsync;
  global.safeSync = safeSync;

})(window);