import {
  YTNextRequest,
  YTWatchNextResponse,
  YTNextVideoRenderer,
  YTPlaylistPanelVideoRenderer,
  NextVideoInfo,
  YTApiConfig,
  YTApiError,
  YTHttpClient
} from '../shared/types/youtube';

/**
 * Cliente tipado para youtubei/v1/next
 * Corre en el utility process (worker) para aislar memoria y crashes.
 */

const DEFAULT_CONFIG: YTApiConfig = {
  baseUrl: 'https://www.youtube.com/youtubei/v1/next',
  clientName: 'WEB',
  clientVersion: '2.20241211.00.00',
  defaultParams: {
    key: 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8' // YouTube Web API key pública
  },
  timeoutMs: 8000,
  maxRetries: 3,
  cacheTtlMs: 5 * 60 * 1000 // 5 minutos
};

interface CacheEntry {
  data: NextVideoInfo;
  expiresAt: number;
}

export class YTApiClient {
  private config: YTApiConfig;
  private httpClient: YTHttpClient;
  private cache = new Map<string, CacheEntry>();
  private cookies: Map<string, string> = new Map();
  private localStorage: Map<string, string> = new Map();

  constructor(config: Partial<YTApiConfig> = {}, httpClient?: YTHttpClient) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.httpClient = httpClient ?? {
      post: this.defaultHttpClient.bind(this)
    };
  }

  /** Establece cookies (recibidas del main process vía MessagePort) */
  setCookies(cookies: Array<{ name: string; value: string; domain: string; path: string }>) {
    this.cookies.clear();
    for (const c of cookies) {
      if (c.domain.includes('youtube.com') || c.domain.includes('google.com')) {
        this.cookies.set(c.name, c.value);
      }
    }
  }

  /** Establece localStorage (recibido del main process) */
  setLocalStorage(ls: Record<string, string>) {
    this.localStorage = new Map(Object.entries(ls));
  }

  /** Obtiene el siguiente video para un videoId dado */
  async fetchNext(videoId: string, params?: string): Promise<NextVideoInfo | null> {
    const cacheKey = `${videoId}:${params || ''}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const request: YTNextRequest = {
      videoId,
      context: {
        client: {
          clientName: this.config.clientName,
          clientVersion: this.config.clientVersion,
          hl: 'es',
          gl: 'ES',
          timeZone: 'Europe/Madrid',
          utcOffsetMinutes: 60
        },
        user: { lockedSafetyMode: false },
        request: { useSsl: true, internalExperimentFlags: [] }
      }
    };

    if (params) request.params = params;

    let lastError: Error | null = null;
    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        const response = await this.httpClient.post<YTWatchNextResponse>(
          this.config.baseUrl,
          request,
          this.buildHeaders()
        );
        const info = this.parseNextResponse(response);
        if (info) {
          this.cache.set(cacheKey, { data: info, expiresAt: Date.now() + this.config.cacheTtlMs });
          return info;
        }
        return null;
      } catch (error) {
        lastError = error as Error;
        if (error instanceof YTApiError && (error.code === 'UNAUTHORIZED' || error.code === 'NOT_FOUND')) {
          throw error; // no reintentar
        }
        if (attempt < this.config.maxRetries) {
          const delay = Math.min(1000 * 2 ** attempt, 8000) + Math.random() * 500;
          await new Promise(r => setTimeout(r, delay));
        }
      }
    }
    throw lastError;
  }

  /** Limpia cache expirado */
  pruneCache() {
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) this.cache.delete(key);
    }
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Origin': 'https://www.youtube.com',
      'Referer': 'https://www.youtube.com/',
      'X-YouTube-Client-Name': '1', // WEB
      'X-YouTube-Client-Version': this.config.clientVersion
    };

    // Cookie header si hay cookies
    if (this.cookies.size > 0) {
      headers['Cookie'] = Array.from(this.cookies.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    }
    return headers;
  }

  private async defaultHttpClient<T>(url: string, body: unknown, headers: Record<string, string>): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
        credentials: 'include'
      });

      clearTimeout(timeoutId);

      if (response.status === 401 || response.status === 403) {
        throw new YTApiError('UNAUTHORIZED', 'YouTube auth failed', response.status);
      }
      if (response.status === 429) {
        throw new YTApiError('RATE_LIMITED', 'YouTube rate limited', response.status);
      }
      if (response.status === 404) {
        throw new YTApiError('NOT_FOUND', 'Video not found', response.status);
      }
      if (!response.ok) {
        throw new YTApiError('NETWORK_ERROR', `HTTP ${response.status}`, response.status);
      }

      const data = await response.json() as T;
      return data;
    } catch (error) {
      clearTimeout(timeoutId);
      if (error instanceof YTApiError) throw error;
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new YTApiError('NETWORK_ERROR', 'Request timeout');
      }
      throw new YTApiError('NETWORK_ERROR', (error as Error).message);
    }
  }

  private parseNextResponse(response: YTWatchNextResponse): NextVideoInfo | null {
    try {
      const contents = response.contents?.singleColumnWatchNextResults?.results?.results?.contents;
      if (!Array.isArray(contents)) return null;

      // Buscar nextVideoRenderer o compactVideoRenderer (video individual)
      for (const item of contents) {
        const renderer = item.nextVideoRenderer || item.compactVideoRenderer;
        if (renderer?.videoId) {
          return this.normalizeRenderer(renderer);
        }
      }

      // Fallback: playlistPanelVideoRenderer (mixes/playlists)
      for (const item of contents) {
        const renderer = item.playlistPanelVideoRenderer;
        if (renderer?.videoId) {
          return this.normalizePlaylistRenderer(renderer);
        }
      }

      return null;
    } catch {
      return null;
    }
  }

  private normalizeRenderer(r: YTNextVideoRenderer): NextVideoInfo {
    const title = r.title?.runs?.map(x => x.text).join('') || 'Sin título';
    const thumbnails = r.thumbnail?.thumbnails || [];
    const bestThumb = thumbnails.reduce((best, t) => t.width > best.width ? t : best, thumbnails[0] || { url: '' });

    return {
      videoId: r.videoId,
      title,
      channel: r.channelTitle || 'Desconocido',
      thumbnail: bestThumb?.url || '',
      duration: r.lengthSeconds ? parseInt(r.lengthSeconds, 10) : undefined,
      isVerified: r.badges?.some(b => b.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_VERIFIED') || false,
      isLive: r.badges?.some(b => b.metadataBadgeRenderer?.label?.includes('En vivo')) || false,
      raw: r
    };
  }

  private normalizePlaylistRenderer(r: YTPlaylistPanelVideoRenderer): NextVideoInfo {
    const title = r.title?.runs?.map(x => x.text).join('') || 'Sin título';
    const thumbnails = r.thumbnail?.thumbnails || [];
    const bestThumb = thumbnails.reduce((best, t) => t.width > best.width ? t : best, thumbnails[0] || { url: '' });
    const channel = r.shortBylineText?.runs?.map(x => x.text).join('') || 'Desconocido';

    let duration: number | undefined;
    if (r.lengthText?.runs?.[0]?.text) {
      const parts = r.lengthText.runs[0].text.split(':').map(Number);
      if (parts.length === 2) duration = parts[0] * 60 + parts[1];
      else if (parts.length === 3) duration = parts[0] * 3600 + parts[1] * 60 + parts[2];
    }

    const nav = r.navigationEndpoint?.watchEndpoint;
    return {
      videoId: r.videoId,
      title,
      channel,
      thumbnail: bestThumb?.url || '',
      duration,
      playlistId: nav?.playlistId,
      playlistIndex: nav?.index,
      raw: r
    };
  }
}

/** Factory para crear cliente con config por defecto */
export function createYTApiClient(config?: Partial<YTApiConfig>): YTApiClient {
  return new YTApiClient(config);
}