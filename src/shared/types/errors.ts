/**
 * Tipos y clases para manejo de errores estructurado
 */

// ===== Códigos de error estandarizados =====

export type ErrorCode = 
  // YouTube API
  | 'YT_API_FAILED'
  | 'YT_API_UNAUTHORIZED'
  | 'YT_API_RATE_LIMITED'
  | 'YT_API_NOT_FOUND'
  | 'YT_API_PARSE_ERROR'
  | 'YT_WORKER_UNAVAILABLE'
  // Queue/Playback
  | 'QUEUE_EMPTY'
  | 'QUEUE_INDEX_INVALID'
  | 'PLAYBACK_FAILED'
  | 'AUDIO_DECODE_FAILED'
  | 'VIDEO_ENDED_UNEXPECTED'
  | 'NEXT_TRACK_FAILED'
  // Search
  | 'SEARCH_NETWORK_ERROR'
  | 'SEARCH_PARSE_ERROR'
  | 'SEARCH_EMPTY_RESULTS'
  // Auth
  | 'AUTH_EXPIRED'
  | 'AUTH_REQUIRED'
  | 'AUTH_FAILED'
  // DJ Mix
  | 'DJ_MIX_FAILED'
  | 'DJ_MIX_CROSSFADE_FAILED'
  | 'DJ_MIX_PRELOAD_FAILED'
  // Settings
  | 'SETTINGS_INVALID'
  | 'SETTINGS_MIGRATION_FAILED'
  | 'SETTINGS_PERSIST_FAILED'
  // Network
  | 'NETWORK_OFFLINE'
  | 'NETWORK_TIMEOUT'
  | 'NETWORK_CORS_ERROR'
  // Generic
  | 'UNKNOWN_ERROR'
  | 'VALIDATION_ERROR'
  | 'PERMISSION_DENIED'
  | 'NOT_IMPLEMENTED';

export interface ErrorContext {
  // Identificadores
  videoId?: string;
  trackId?: string;
  queueIndex?: number;
  searchQuery?: string;
  playlistId?: string;
  // Estado
  currentTrack?: string;
  repeatMode?: string;
  shuffleMode?: boolean;
  // Técnico
  url?: string;
  statusCode?: number;
  stack?: string;
  // Custom
  [key: string]: any;
}

/**
 * Error base tipado con código, contexto y recuperabilidad
 */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly context: ErrorContext;
  public readonly recoverable: boolean;
  public readonly timestamp: number;
  public readonly id: string;

  constructor(
    code: ErrorCode,
    message: string,
    options: {
      context?: ErrorContext;
      recoverable?: boolean;
      cause?: Error;
    } = {}
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.context = options.context || {};
    this.recoverable = options.recoverable ?? true;
    this.timestamp = Date.now();
    this.id = `${code}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    
    // Mantener stack trace original si hay cause
    if (options.cause?.stack) {
      this.stack = `${this.stack}\nCaused by: ${options.cause.stack}`;
    }
    
    // Para instanceof checks
    Object.setPrototypeOf(this, AppError.prototype);
  }

  /** Serializa para logging/storage */
  toJSON(): Record<string, any> {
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

  /** Crea AppError desde error desconocido */
  static fromUnknown(error: unknown, defaultCode: ErrorCode = 'UNKNOWN_ERROR', context: ErrorContext = {}): AppError {
    if (error instanceof AppError) return error;
    if (error instanceof Error) {
      return new AppError(defaultCode, error.message, { context, cause: error });
    }
    return new AppError(defaultCode, String(error), { context });
  }

  /** Verifica si es un error específico */
  is(code: ErrorCode): boolean {
    return this.code === code;
  }

  /** Verifica si es uno de varios códigos */
  isOneOf(codes: ErrorCode[]): boolean {
    return codes.includes(this.code);
  }
}

// ===== Errores predefinidos comunes =====

export const Errors = {
  ytApi: {
    failed: (context: ErrorContext, cause?: Error) => 
      new AppError('YT_API_FAILED', 'YouTube API request failed', { context, recoverable: true, cause }),
    unauthorized: (context: ErrorContext) => 
      new AppError('YT_API_UNAUTHORIZED', 'YouTube authentication expired', { context, recoverable: true }),
    rateLimited: (context: ErrorContext) => 
      new AppError('YT_API_RATE_LIMITED', 'YouTube rate limit exceeded', { context, recoverable: true }),
    notFound: (context: ErrorContext) => 
      new AppError('YT_API_NOT_FOUND', 'Video not found', { context, recoverable: false }),
    parseError: (context: ErrorContext, cause?: Error) => 
      new AppError('YT_API_PARSE_ERROR', 'Failed to parse YouTube API response', { context, recoverable: false, cause }),
  },
  
  queue: {
    empty: (context: ErrorContext = {}) => 
      new AppError('QUEUE_EMPTY', 'Playback queue is empty', { context, recoverable: false }),
    indexInvalid: (index: number, length: number) => 
      new AppError('QUEUE_INDEX_INVALID', `Queue index ${index} out of bounds (length: ${length})`, { 
        context: { queueIndex: index, queueLength: length }, recoverable: false 
      }),
  },
  
  playback: {
    failed: (context: ErrorContext, cause?: Error) => 
      new AppError('PLAYBACK_FAILED', 'Playback failed', { context, recoverable: true, cause }),
    audioDecode: (context: ErrorContext, cause?: Error) => 
      new AppError('AUDIO_DECODE_FAILED', 'Audio decoding failed', { context, recoverable: true, cause }),
    videoEndedUnexpected: (context: ErrorContext) => 
      new AppError('VIDEO_ENDED_UNEXPECTED', 'Video ended unexpectedly', { context, recoverable: true }),
    nextTrack: (context: ErrorContext, cause?: Error) => 
      new AppError('NEXT_TRACK_FAILED', 'Failed to load next track', { context, recoverable: true, cause }),
  },
  
  search: {
    networkError: (query: string, cause?: Error) => 
      new AppError('SEARCH_NETWORK_ERROR', `Search failed for "${query}"`, { 
        context: { searchQuery: query }, recoverable: true, cause 
      }),
    parseError: (query: string, cause?: Error) => 
      new AppError('SEARCH_PARSE_ERROR', `Failed to parse search results for "${query}"`, { 
        context: { searchQuery: query }, recoverable: false, cause 
      }),
    empty: (query: string) => 
      new AppError('SEARCH_EMPTY_RESULTS', `No results for "${query}"`, { 
        context: { searchQuery: query }, recoverable: false 
      }),
  },
  
  auth: {
    expired: (context: ErrorContext = {}) => 
      new AppError('AUTH_EXPIRED', 'YouTube session expired, please log in again', { context, recoverable: true }),
    required: (context: ErrorContext = {}) => 
      new AppError('AUTH_REQUIRED', 'Authentication required', { context, recoverable: true }),
    failed: (context: ErrorContext, cause?: Error) => 
      new AppError('AUTH_FAILED', 'Authentication failed', { context, recoverable: true, cause }),
  },
  
  djMix: {
    failed: (context: ErrorContext, cause?: Error) => 
      new AppError('DJ_MIX_FAILED', 'DJ Mix transition failed', { context, recoverable: true, cause }),
    crossfade: (context: ErrorContext, cause?: Error) => 
      new AppError('DJ_MIX_CROSSFADE_FAILED', 'Crossfade failed', { context, recoverable: true, cause }),
    preload: (context: ErrorContext, cause?: Error) => 
      new AppError('DJ_MIX_PRELOAD_FAILED', 'Failed to preload next track', { context, recoverable: true, cause }),
  },
  
  settings: {
    invalid: (key: string, value: any, reason: string) => 
      new AppError('SETTINGS_INVALID', `Invalid setting "${key}": ${reason}`, { 
        context: { settingKey: key, settingValue: value }, recoverable: false 
      }),
    migrationFailed: (cause?: Error) => 
      new AppError('SETTINGS_MIGRATION_FAILED', 'Settings migration failed', { recoverable: false, cause }),
    persistFailed: (cause?: Error) => 
      new AppError('SETTINGS_PERSIST_FAILED', 'Failed to persist settings', { recoverable: true, cause }),
  },
  
  network: {
    offline: () => 
      new AppError('NETWORK_OFFLINE', 'Network is offline', { recoverable: true }),
    timeout: (url: string) => 
      new AppError('NETWORK_TIMEOUT', `Request timeout: ${url}`, { context: { url }, recoverable: true }),
    cors: (url: string) => 
      new AppError('NETWORK_CORS_ERROR', `CORS error: ${url}`, { context: { url }, recoverable: false }),
  },
  
  validation: (field: string, message: string, context: ErrorContext = {}) => 
    new AppError('VALIDATION_ERROR', `Validation failed for ${field}: ${message}`, { context, recoverable: false }),
  
  unknown: (error: unknown, context: ErrorContext = {}) => 
    AppError.fromUnknown(error, 'UNKNOWN_ERROR', context),
};

// ===== Utilidades de tipo =====

export type ErrorCodeCategory = 
  | 'youtube' 
  | 'queue' 
  | 'playback' 
  | 'search' 
  | 'auth' 
  | 'djMix' 
  | 'settings' 
  | 'network' 
  | 'validation' 
  | 'unknown';

export function getErrorCategory(code: ErrorCode): ErrorCodeCategory {
  if (code.startsWith('YT_') || code === 'YT_WORKER_UNAVAILABLE') return 'youtube';
  if (code.startsWith('QUEUE_')) return 'queue';
  if (code.startsWith('PLAYBACK_') || code.startsWith('AUDIO_') || code.startsWith('VIDEO_') || code === 'NEXT_TRACK_FAILED') return 'playback';
  if (code.startsWith('SEARCH_')) return 'search';
  if (code.startsWith('AUTH_')) return 'auth';
  if (code.startsWith('DJ_MIX_')) return 'djMix';
  if (code.startsWith('SETTINGS_')) return 'settings';
  if (code.startsWith('NETWORK_')) return 'network';
  if (code === 'VALIDATION_ERROR') return 'validation';
  return 'unknown';
}

export function isRecoverableCode(code: ErrorCode): boolean {
  const nonRecoverable: ErrorCode[] = [
    'YT_API_NOT_FOUND',
    'YT_API_PARSE_ERROR',
    'QUEUE_EMPTY',
    'QUEUE_INDEX_INVALID',
    'SEARCH_PARSE_ERROR',
    'SEARCH_EMPTY_RESULTS',
    'SETTINGS_INVALID',
    'SETTINGS_MIGRATION_FAILED',
    'NETWORK_CORS_ERROR',
    'VALIDATION_ERROR',
    'PERMISSION_DENIED',
    'NOT_IMPLEMENTED'
  ];
  return !nonRecoverable.includes(code);
}