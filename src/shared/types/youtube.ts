/**
 * Tipos para YouTube Internal API (youtubei/v1/next)
 * Basado en ingeniería inversa de respuestas reales.
 */

/** Parámetros de contexto del cliente (client context) */
export interface YTClientContext {
  clientName: 'WEB' | 'WEB_EMBEDDED' | 'WEB_MUSIC' | 'TV_EMBEDDED' | 'IOS' | 'ANDROID';
  clientVersion: string;
  hl?: string;
  gl?: string;
  timeZone?: string;
  utcOffsetMinutes?: number;
  deviceExperimentId?: string;
  rolloutToken?: string;
}

/** Request completo para youtubei/v1/next */
export interface YTNextRequest {
  videoId: string;
  context: {
    client: YTClientContext;
    user?: { lockedSafetyMode: boolean };
    request?: { useSsl: boolean; internalExperimentFlags: string[] };
  };
  params?: string; // base64 encoded continuation params
  playlistId?: string;
  playlistIndex?: number;
}

/** Respuesta simplificada de nextVideoRenderer */
export interface YTNextVideoRenderer {
  videoId: string;
  title: { runs: { text: string }[]; accessibility?: { accessibilityData: { label: string } } };
  thumbnail: { thumbnails: { url: string; width: number; height: number }[] };
  channelTitle: string;
  channelId?: string;
  lengthSeconds?: string;
  viewCountText?: { runs: { text: string }[] };
  publishedTimeText?: { runs: { text: string }[] };
  badges?: { metadataBadgeRenderer: { style: string; label: string } }[];
  navigationEndpoint?: {
    watchEndpoint?: { videoId: string; playlistId?: string; index?: number };
  };
  trackingParams?: string;
}

/** Respuesta de playlistPanelVideoRenderer (para mixes/playlists) */
export interface YTPlaylistPanelVideoRenderer {
  videoId: string;
  title: { runs: { text: string }[] };
  thumbnail: { thumbnails: { url: string; width: number; height: number }[] };
  shortBylineText: { runs: { text: string }[] };
  lengthText?: { runs: { text: string }[] };
  navigationEndpoint: {
    watchEndpoint: { videoId: string; playlistId?: string; index?: number };
  };
}

/** Contenedor de respuesta watchNext */
export interface YTWatchNextResponse {
  contents: {
    singleColumnWatchNextResults: {
      results: {
        results: {
          contents: Array<{
            nextVideoRenderer?: YTNextVideoRenderer;
            compactVideoRenderer?: YTNextVideoRenderer;
            playlistPanelVideoRenderer?: YTPlaylistPanelVideoRenderer;
            // otros tipos ignorados
          }>;
        };
      };
    };
  };
  responseContext: { serviceTrackingParams: unknown[] };
  trackingParams: string;
}

/** Info normalizada que usa la app (nextVideoInfo) */
export interface NextVideoInfo {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration?: number; // segundos
  playlistId?: string;
  playlistIndex?: number;
  isVerified?: boolean;
  isLive?: boolean;
  isUpcoming?: boolean;
  raw?: YTNextVideoRenderer | YTPlaylistPanelVideoRenderer;
}

/** Configuración del cliente YouTube API */
export interface YTApiConfig {
  baseUrl: string;
  clientName: YTClientContext['clientName'];
  clientVersion: string;
  defaultParams: Record<string, string>;
  timeoutMs: number;
  maxRetries: number;
  cacheTtlMs: number;
}

/** Errores tipados de la API */
export class YTApiError extends Error {
  constructor(
    public readonly code: 'NETWORK_ERROR' | 'UNAUTHORIZED' | 'RATE_LIMITED' | 'PARSE_ERROR' | 'NOT_FOUND' | 'UNKNOWN',
    message: string,
    public readonly status?: number,
    public readonly context?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'YTApiError';
  }
}

/** Cliente HTTP minimalista para youtubei */
export interface YTHttpClient {
  post<T>(url: string, body: unknown, headers: Record<string, string>): Promise<T>;
}