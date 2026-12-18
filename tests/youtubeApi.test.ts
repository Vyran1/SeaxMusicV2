/**
 * Unit tests para YTApiClient (YouTube Internal API)
 * Usa MSW para mockear youtubei/v1/next
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { YTApiClient, createYTApiClient } from '../src/worker/youtubeApi';
import { YTApiError, NextVideoInfo, YTWatchNextResponse } from '../src/shared/types/youtube';

// Mock fetch global
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Helper para crear respuesta mock de watchNext
function createMockWatchNextResponse(overrides: Partial<YTWatchNextResponse> = {}): YTWatchNextResponse {
  const defaultRenderer = {
    videoId: 'dQw4w9WgXcQ',
    title: { runs: [{ text: 'Rick Astley - Never Gonna Give You Up (Official Music Video)' }] },
    thumbnail: {
      thumbnails: [
        { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg', width: 320, height: 180 },
        { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', width: 480, height: 360 }
      ]
    },
    channelTitle: 'Rick Astley',
    lengthSeconds: '212',
    badges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED', label: 'Verified' } }]
  };

  return {
    contents: {
      singleColumnWatchNextResults: {
        results: {
          results: {
            contents: [
              { nextVideoRenderer: { ...defaultRenderer, ...overrides.renderer } }
            ]
          }
        }
      }
    },
    responseContext: { serviceTrackingParams: [] },
    trackingParams: 'test',
    ...overrides
  };
}

describe('YTApiClient', () => {
  let client: YTApiClient;

  beforeEach(() => {
    vi.clearAllMocks();
    client = createYTApiClient({ timeoutMs: 5000, maxRetries: 0 });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it('fetchNext devuelve NextVideoInfo parseado correctamente', async () => {
    const mockResponse = createMockWatchNextResponse();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse
    });

    const result = await client.fetchNext('dQw4w9WgXcQ');

    expect(result).not.toBeNull();
    expect(result?.videoId).toBe('dQw4w9WgXcQ');
    expect(result?.title).toContain('Never Gonna Give You Up');
    expect(result?.channel).toBe('Rick Astley');
    expect(result?.thumbnail).toContain('hqdefault.jpg'); // best quality
    expect(result?.duration).toBe(212);
    expect(result?.isVerified).toBe(true);
  });

  it('fetchNext usa cache en segunda llamada', async () => {
    const mockResponse = createMockWatchNextResponse();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse
    });

    // Primera llamada
    await client.fetchNext('dQw4w9WgXcQ');
    // Segunda llamada (debe usar cache)
    const result = await client.fetchNext('dQw4w9WgXcQ');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result?.videoId).toBe('dQw4w9WgXcQ');
  });

  it('fetchNext maneja error 401 (UNAUTHORIZED)', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Unauthorized' })
    });

    try {
      await client.fetchNext('dQw4w9WgXcQ');
    } catch (error) {
      expect(error).toBeInstanceOf(YTApiError);
      expect((error as YTApiError).code).toBe('UNAUTHORIZED');
    }
  });

  it('fetchNext maneja error 429 (RATE_LIMITED)', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({ error: 'Rate limited' })
    });

    await expect(client.fetchNext('dQw4w9WgXcQ')).rejects.toMatchObject({
      code: 'RATE_LIMITED'
    });
  });

  it('fetchNext maneja error 404 (NOT_FOUND)', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ error: 'Not found' })
    });

    await expect(client.fetchNext('invalid')).rejects.toMatchObject({
      code: 'NOT_FOUND'
    });
  });

  it('fetchNext maneja error de red (NETWORK_ERROR)', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    await expect(client.fetchNext('dQw4w9WgXcQ')).rejects.toMatchObject({
      code: 'NETWORK_ERROR'
    });
  });

  it('fetchNext parsea playlistPanelVideoRenderer (mixes)', async () => {
    const playlistRenderer = {
      videoId: 'mix123',
      title: { runs: [{ text: 'Mix - Pop Hits 2024' }] },
      thumbnail: {
        thumbnails: [{ url: 'https://i.ytimg.com/vi/mix123/mqdefault.jpg', width: 320, height: 180 }]
      },
      shortBylineText: { runs: [{ text: 'Various Artists' }] },
      lengthText: { runs: [{ text: '3:45' }] },
      navigationEndpoint: {
        watchEndpoint: { videoId: 'mix123', playlistId: 'PL123', index: 1 }
      }
    };

    const mockResponse = createMockWatchNextResponse({
      contents: {
        singleColumnWatchNextResults: {
          results: {
            results: {
              contents: [{ playlistPanelVideoRenderer: playlistRenderer }]
            }
          }
        }
      }
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse
    });

    const result = await client.fetchNext('current123');

    expect(result).not.toBeNull();
    expect(result?.videoId).toBe('mix123');
    expect(result?.title).toBe('Mix - Pop Hits 2024');
    expect(result?.channel).toBe('Various Artists');
    expect(result?.duration).toBe(225); // 3:45 = 225s
    expect(result?.playlistId).toBe('PL123');
    expect(result?.playlistIndex).toBe(1);
  });

  it('fetchNext devuelve null si no hay renderers válidos', async () => {
    const mockResponse = createMockWatchNextResponse({
      contents: {
        singleColumnWatchNextResults: {
          results: {
            results: {
              contents: [{ someOtherRenderer: {} }]
            }
          }
        }
      }
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse
    });

    const result = await client.fetchNext('dQw4w9WgXcQ');
    expect(result).toBeNull();
  });

  it('setCookies filtra solo cookies de youtube/google', async () => {
    const cookies = [
      { name: 'SID', value: 'abc', domain: '.youtube.com', path: '/', secure: true, httpOnly: true },
      { name: 'OTHER', value: 'xyz', domain: '.example.com', path: '/', secure: false, httpOnly: false }
    ];
    client.setCookies(cookies);

    // Verificar que se usan en headers (test indirecto via fetch)
    const mockResponse = createMockWatchNextResponse();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse
    });

    // Use a different videoId to avoid cache from previous tests
    const result = await client.fetchNext('differentVideoId123');
    expect(result).toBeTruthy();

    const fetchCalls = mockFetch.mock.calls;
    expect(fetchCalls.length).toBeGreaterThan(0);
    const fetchCall = fetchCalls[0];
    // fetch(url, options) -> options is at index 1
    const options = fetchCall[1] as RequestInit;
    const headers = options.headers as Record<string, string>;
    expect(headers.Cookie).toContain('SID=abc');
    expect(headers.Cookie).not.toContain('OTHER=');
  });

  it('pruneCache elimina entradas expiradas', async () => {
    const mockResponse = createMockWatchNextResponse();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse
    });

    await client.fetchNext('dQw4w9WgXcQ');

    // Manipular cache para expirar
    const cache = (client as any).cache;
    const entry = cache.get('dQw4w9WgXcQ:');
    if (entry) entry.expiresAt = Date.now() - 1000;

    client.pruneCache();
    expect(cache.size).toBe(0);
  });
});

describe('createYTApiClient factory', () => {
  it('crea cliente con config por defecto', () => {
    const client = createYTApiClient();
    expect(client).toBeInstanceOf(YTApiClient);
  });

  it('permite sobrescribir config', () => {
    const client = createYTApiClient({ timeoutMs: 10000, maxRetries: 5 });
    expect((client as any).config.timeoutMs).toBe(10000);
    expect((client as any).config.maxRetries).toBe(5);
  });
});