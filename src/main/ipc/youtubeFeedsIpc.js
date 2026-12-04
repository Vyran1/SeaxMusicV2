const logger = require('../utils/logger');
const { createAuxYoutubeWindow } = require('../windows/youtubeWindow');
const { handleRendererRequest } = require('./ipcHelpers');

// ===== VIDEOS DESTACADOS (YOUTUBE HOME) =====
handleRendererRequest('get-featured-videos', async () => {
  logger.debug('[FEATURED] Solicitando videos destacados de YouTube...');

  try {
    const auxWindow = createAuxYoutubeWindow();

    return new Promise((resolve) => {
      auxWindow.loadURL('https://www.youtube.com');

      auxWindow.webContents.once('did-finish-load', async () => {
        logger.debug('[FEATURED] YouTube cargado, esperando contenido...');

        await new Promise(r => setTimeout(r, 2500));

        await auxWindow.webContents.executeJavaScript(`
          (async function() {
            for (let i = 0; i < 2; i++) {
              window.scrollTo(0, window.scrollY + 800);
              await new Promise(r => setTimeout(r, 500));
            }
            window.scrollTo(0, 0);
          })()
        `);

        await new Promise(r => setTimeout(r, 1000));

        try {
          const videos = await auxWindow.webContents.executeJavaScript(`
            (function() {
              const videos = [];
              const maxVideos = 6;

              logger.debug('[EXTRACT] ===== Inicio de extracción =====');
              logger.debug('[EXTRACT] URL:', window.location.href);
              logger.debug('[EXTRACT] DOM listo:', document.readyState);

              try {
                if (window.ytInitialData) {
                  logger.debug('[EXTRACT] ytInitialData encontrado en window');

                  const findVideos = (obj, depth = 0) => {
                    if (videos.length >= maxVideos || depth > 20) return;
                    if (!obj || typeof obj !== 'object') return;

                    if (obj.videoRenderer && obj.videoRenderer.videoId) {
                      const vr = obj.videoRenderer;
                      const videoId = vr.videoId;
                      const title = vr.title?.runs?.[0]?.text || vr.title?.simpleText || '';
                      const channel = vr.ownerText?.runs?.[0]?.text ||
                                     vr.longBylineText?.runs?.[0]?.text ||
                                     vr.shortBylineText?.runs?.[0]?.text || '';

                      if (title && !videos.some(v => v.videoId === videoId)) {
                        videos.push({
                          videoId: videoId,
                          title: title,
                          channel: channel || 'YouTube',
                          thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
                          url: 'https://www.youtube.com/watch?v=' + videoId,
                          duration: vr.lengthText?.simpleText || ''
                        });
                        logger.debug('[EXTRACT] Video encontrado:', title.substring(0, 40));
                      }
                    }

                    for (const key in obj) {
                      if (videos.length >= maxVideos) break;
                      const val = obj[key];
                      if (Array.isArray(val)) {
                        for (const item of val) {
                          if (videos.length >= maxVideos) break;
                          findVideos(item, depth + 1);
                        }
                      } else if (typeof val === 'object') {
                        findVideos(val, depth + 1);
                      }
                    }
                  };

                  findVideos(window.ytInitialData);
                }
              } catch (e) {
                console.error('[EXTRACT] Error con ytInitialData:', e);
              }

              if (videos.length < maxVideos) {
                logger.debug('[EXTRACT] Buscando en scripts del DOM...');
                const scripts = document.querySelectorAll('script');

                for (const script of scripts) {
                  if (videos.length >= maxVideos) break;
                  const text = script.textContent || '';

                  const videoIdMatches = text.match(/"videoId":"([a-zA-Z0-9_-]{11})"/g);
                  if (videoIdMatches) {
                    for (const match of videoIdMatches) {
                      if (videos.length >= maxVideos) break;
                      const videoId = match.match(/"videoId":"([a-zA-Z0-9_-]{11})"/)?.[1];

                      if (videoId && !videos.some(v => v.videoId === videoId)) {
                        const titleRegex = new RegExp('"videoId":"' + videoId + '"[^}]*"title":\\s*\\{[^}]*"text":\\s*"([^"]+)"', 's');
                        const titleMatch = text.match(titleRegex);
                        const title = titleMatch?.[1] || 'Video de YouTube';

                        videos.push({
                          videoId: videoId,
                          title: title,
                          channel: 'YouTube',
                          thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
                          url: 'https://www.youtube.com/watch?v=' + videoId,
                          duration: ''
                        });
                        logger.debug('[EXTRACT] Video de script:', videoId);
                      }
                    }
                  }
                }
              }

              if (videos.length < maxVideos) {
                logger.debug('[EXTRACT] Buscando en DOM renderizado...');

                const selectors = [
                  'ytd-rich-item-renderer',
                  'ytd-video-renderer',
                  'ytd-grid-video-renderer',
                  'ytd-compact-video-renderer'
                ];

                for (const selector of selectors) {
                  if (videos.length >= maxVideos) break;
                  const items = document.querySelectorAll(selector);

                  for (const item of items) {
                    if (videos.length >= maxVideos) break;

                    const link = item.querySelector('a[href*="/watch?v="]');
                    if (!link) continue;

                    const href = link.getAttribute('href') || '';
                    const videoMatch = href.match(/v=([a-zA-Z0-9_-]{11})/);
                    if (!videoMatch) continue;

                    const videoId = videoMatch[1];
                    if (videos.some(v => v.videoId === videoId)) continue;

                    const titleEl = item.querySelector('#video-title, [id="video-title"]');
                    const title = titleEl?.textContent?.trim() ||
                                 titleEl?.getAttribute('title') ||
                                 'Video';

                    const channelEl = item.querySelector('#channel-name, .ytd-channel-name, #text.ytd-channel-name');
                    const channel = channelEl?.textContent?.trim() || 'YouTube';

                    videos.push({
                      videoId: videoId,
                      title: title,
                      channel: channel,
                      thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
                      url: 'https://www.youtube.com/watch?v=' + videoId,
                      duration: ''
                    });
                    logger.debug('[EXTRACT] Video de DOM:', title.substring(0, 40));
                  }
                }
              }

              logger.debug('[EXTRACT] ===== Total videos:', videos.length, '=====');
              return videos;
            })()
          `);

          logger.debug('[FEATURED] Videos encontrados:', videos.length);
          resolve({ success: true, videos });
        } catch (error) {
          console.error('[FEATURED] Error extrayendo:', error);
          resolve({ success: false, videos: [] });
        }
      });

      setTimeout(() => {
        logger.debug('[FEATURED] Timeout alcanzado');
        resolve({ success: false, videos: [] });
      }, 35000);
    });
  } catch (error) {
    console.error('[FEATURED] Error:', error);
    return { success: false, videos: [] };
  }
});

// ===== HISTORIAL DE YOUTUBE =====
handleRendererRequest('get-history-videos', async () => {
  logger.debug('[HISTORY] Solicitando historial de YouTube...');

  try {
    const auxWindow = createAuxYoutubeWindow();

    return new Promise((resolve) => {
      auxWindow.loadURL('https://www.youtube.com/feed/history');

      auxWindow.webContents.once('did-finish-load', async () => {
        logger.debug('[HISTORY] Página de historial cargada, esperando contenido...');

        try {
          if (auxWindow.isDestroyed()) {
            logger.debug('[HISTORY] Ventana cerrada antes de completar');
            resolve([]);
            return;
          }

          await new Promise(r => setTimeout(r, 3000));

          if (auxWindow.isDestroyed()) {
            resolve([]);
            return;
          }

          for (let i = 0; i < 4; i++) {
            if (auxWindow.isDestroyed()) {
              resolve([]);
              return;
            }
            await auxWindow.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight)');
            await new Promise(r => setTimeout(r, 1200));
          }

          if (auxWindow.isDestroyed()) {
            resolve([]);
            return;
          }

          await new Promise(r => setTimeout(r, 1500));

          if (auxWindow.isDestroyed()) {
            resolve([]);
            return;
          }

          const extractHistoryScript = `
          (function() {
            const maxVideos = 10;
            const videos = [];

            logger.debug('[HISTORY] Extrayendo videos del historial...');

            if (window.location.href.includes('accounts.google.com') ||
                window.location.href.includes('ServiceLogin')) {
              logger.debug('[HISTORY] Redirigido a login');
              return { error: 'not-logged-in', videos: [] };
            }

            const cleanText = (text) => {
              if (!text) return '';
              return text.toString().replace(/\\s+/g, ' ').trim();
            };

            const isDurationLike = (text) => {
              if (!text) return false;
              return /^\\d{1,2}:\\d{2}$/.test(text) || /^\\d+\\s*(minutos?|segundos?)/i.test(text);
            };

            const historyItems = Array.from(document.querySelectorAll(
              '.ytLockupViewModelMetadata, .ytLockupMetadataViewModelTextContainer, yt-lockup-metadata-view-model'
            ));
            logger.debug('[HISTORY] Items de historial encontrados:', historyItems.length);

            for (const item of historyItems) {
              if (videos.length >= maxVideos) break;

              const link = item.querySelector('a.ytLockupMetadataViewModelTitle[href*="/watch?v="]');
              if (!link) continue;

              const href = link.getAttribute('href') || '';
              const videoMatch = href.match(/v=([a-zA-Z0-9_-]{11})/);
              if (!videoMatch) continue;

              const videoId = videoMatch[1];
              if (videos.some(v => v.videoId === videoId)) continue;

              let title = cleanText(link.querySelector('.ytAttributedStringHost')?.textContent || link.textContent);
              if (!title || isDurationLike(title)) {
                title = cleanText(link.getAttribute('aria-label') || '');
                if (title.includes('•')) {
                  title = title.split('•')[0].trim();
                }
              }
              if (!title || isDurationLike(title) || title.toLowerCase() === 'youtube') {
                continue;
              }

              const metadataContainer = item.closest('.ytLockupViewModelMetadata, .ytLockupMetadataViewModelTextContainer, yt-lockup-metadata-view-model') || item;
              let channel = 'YouTube';
              const channelEl = metadataContainer.querySelector(
                '.ytContentMetadataViewModelMetadataText, .ytAttributedStringHost.ytContentMetadataViewModelMetadataText, .ytLockupMetadataViewModelMetadataText'
              );
              if (channelEl) {
                channel = cleanText(channelEl.textContent || channelEl.getAttribute('title') || 'YouTube');
                channel = channel.split('•')[0].trim();
              }

              const ariaLabel = link.getAttribute('aria-label') || '';
              const durationMatch = ariaLabel.match(/(\\d+)\\s*minutos?\\s*y?\\s*(\\d+)?\\s*segundos?/i);
              let duration = '';
              if (durationMatch) {
                const mins = parseInt(durationMatch[1]) || 0;
                const secs = parseInt(durationMatch[2]) || 0;
                duration = mins + ':' + secs.toString().padStart(2, '0');
              }

              videos.push({
                videoId: videoId,
                title: title,
                channel: channel,
                thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
                url: 'https://www.youtube.com/watch?v=' + videoId,
                duration: duration
              });
              logger.debug('[HISTORY] Video:', title.substring(0, 40), '|', channel);
            }

            if (videos.length < maxVideos) {
              logger.debug('[HISTORY] Buscando en ytInitialData...');
              try {
                if (window.ytInitialData) {
                  const getTextFromRuns = (textObj) => {
                    if (!textObj) return '';
                    if (typeof textObj === 'string') return textObj.trim();
                    if (Array.isArray(textObj)) {
                      return textObj.map(t => t?.text || t).filter(Boolean).join('').trim();
                    }
                    if (textObj.runs?.length) {
                      return textObj.runs.map(r => r.text).join('').trim();
                    }
                    return textObj.simpleText?.trim() || textObj.text?.trim() || '';
                  };

                  const getChannelText = (obj) => {
                    if (!obj) return 'YouTube';
                    const candidates = [
                      obj.ownerText,
                      obj.longBylineText,
                      obj.shortBylineText,
                      obj.channelName,
                      obj.ownerText?.runs,
                      obj.shortBylineText?.runs,
                      obj.longBylineText?.runs,
                      obj.serviceEndpoint?.watchEndpoint?.videoId
                    ];
                    for (const candidate of candidates) {
                      const text = getTextFromRuns(candidate);
                      if (text) return text;
                    }
                    return 'YouTube';
                  };

                  const getVideoData = (item) => {
                    const videoId = item.videoId || item.videoId?.videoId;
                    if (!videoId) return null;

                    let title = '';
                    if (item.title) title = getTextFromRuns(item.title);
                    if (!title && item.headline) title = getTextFromRuns(item.headline);
                    if (!title && item.titleText) title = getTextFromRuns(item.titleText);
                    if (!title && item.name) title = getTextFromRuns(item.name);

                    let channel = getChannelText(item);
                    if (!channel && item.shortBylineText) channel = getTextFromRuns(item.shortBylineText);

                    let duration = item.lengthText?.simpleText || getTextFromRuns(item.lengthText) || '';
                    if (!duration && item.thumbnailOverlays) {
                      for (const overlay of item.thumbnailOverlays) {
                        const timeRenderer = overlay.thumbnailOverlayTimeStatusRenderer;
                        if (timeRenderer) {
                          duration = getTextFromRuns(timeRenderer.text);
                          if (duration) break;
                        }
                      }
                    }

                    if (!title) return null;
                    return { videoId, title, channel: channel || 'YouTube', duration };
                  };

                  const findVideos = (obj, depth = 0) => {
                    if (videos.length >= maxVideos || depth > 25) return;
                    if (!obj || typeof obj !== 'object') return;

                    const rendererKeys = [
                      'videoRenderer',
                      'compactVideoRenderer',
                      'playlistVideoRenderer',
                      'gridVideoRenderer',
                      'richItemRenderer'
                    ];

                    for (const key of rendererKeys) {
                      if (obj[key]) {
                        const data = getVideoData(obj[key]);
                        if (data && !videos.some(v => v.videoId === data.videoId)) {
                          videos.push({
                            videoId: data.videoId,
                            title: data.title,
                            channel: data.channel,
                            thumbnail: 'https://i.ytimg.com/vi/' + data.videoId + '/mqdefault.jpg',
                            url: 'https://www.youtube.com/watch?v=' + data.videoId,
                            duration: data.duration
                          });
                          logger.debug('[HISTORY] ytInitialData Video:', data.title.substring(0, 40));
                          if (videos.length >= maxVideos) return;
                        }
                      }
                    }

                    for (const key in obj) {
                      if (videos.length >= maxVideos) break;
                      const val = obj[key];
                      if (Array.isArray(val)) {
                        for (const item of val) {
                          if (videos.length >= maxVideos) break;
                          findVideos(item, depth + 1);
                        }
                      } else if (typeof val === 'object') {
                        findVideos(val, depth + 1);
                      }
                    }
                  };

                  findVideos(window.ytInitialData);
                }
              } catch (e) {
                console.error('[HISTORY] Error ytInitialData:', e);
              }
            }

            if (videos.length < maxVideos) {
              logger.debug('[HISTORY] Fallback: buscando links generales...');

              const allLinks = document.querySelectorAll('a[href*="/watch?v="]');

              for (const link of allLinks) {
                if (videos.length >= maxVideos) break;

                const href = link.getAttribute('href') || '';
                const videoMatch = href.match(/v=([a-zA-Z0-9_-]{11})/);
                if (!videoMatch) continue;

                const videoId = videoMatch[1];
                if (videos.some(v => v.videoId === videoId)) continue;

                let title = link.getAttribute('title') || link.textContent?.trim() || '';
                if (title.length > 200) title = title.substring(0, 100);

                if (title && title.length > 3) {
                  videos.push({
                    videoId: videoId,
                    title: title,
                    channel: 'YouTube',
                    thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
                    url: 'https://www.youtube.com/watch?v=' + videoId,
                    duration: ''
                  });
                }
              }
            }

            logger.debug('[HISTORY] Total encontrados:', videos.length);
            return { videos: videos.slice(0, maxVideos) };
          })()
        `;

          try {
            if (auxWindow.isDestroyed()) {
              logger.debug('[HISTORY] Ventana cerrada antes de extraer');
              resolve({ success: false, videos: [] });
              return;
            }

            const result = await auxWindow.webContents.executeJavaScript(extractHistoryScript);

            if (result.error === 'not-logged-in') {
              logger.debug('[HISTORY] Usuario no logueado');
              resolve({ success: false, videos: [], error: 'not-logged-in' });
            } else {
              logger.debug('[HISTORY] Videos del historial:', result.videos.length);
              resolve({ success: true, videos: result.videos });
            }
          } catch (error) {
            if (error.message && error.message.includes('destroyed')) {
              logger.debug('[HISTORY] Ventana cerrada durante extracción');
              resolve({ success: false, videos: [] });
            } else {
              console.error('[HISTORY] Error extrayendo:', error);
              resolve({ success: false, videos: [] });
            }
          }
        } catch (error) {
          if (error.message && error.message.includes('destroyed')) {
            logger.debug('[HISTORY] Ventana cerrada durante carga');
          } else {
            console.error('[HISTORY] Error en carga:', error);
          }
          resolve({ success: false, videos: [] });
        }
      });

      setTimeout(() => {
        logger.debug('[HISTORY] Timeout alcanzado');
        resolve({ success: false, videos: [] });
      }, 45000);
    });
  } catch (error) {
    console.error('[HISTORY] Error:', error);
    return { success: false, videos: [] };
  }
});

// ===== TOP 100 GLOBAL — YOUTUBE CHARTS =====
handleRendererRequest('get-youtube-charts', async () => {
  logger.debug('[CHARTS] Obteniendo Top 100 Global de YouTube Charts...');

  try {
    const auxWindow = createAuxYoutubeWindow();
    const chartsUrl = 'https://charts.youtube.com/charts/TopSongs/global/weekly';

    return new Promise((resolve) => {
      auxWindow.loadURL(chartsUrl);

      auxWindow.webContents.once('did-finish-load', async () => {
        logger.debug('[CHARTS] Página de YouTube Charts cargada, esperando renderizado...');

        await new Promise(r => setTimeout(r, 8000));

        for (let i = 0; i < 25; i++) {
          await auxWindow.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight)');
          await new Promise(r => setTimeout(r, 400));
        }
        await new Promise(r => setTimeout(r, 3000));

        const extractChartsScript = `
          (function() {
            const songs = [];
            const maxSongs = 100;

            logger.debug('[CHARTS] Iniciando extracción...');
            logger.debug('[CHARTS] URL:', window.location.href);

            try {
              const rows = document.querySelectorAll('ytmc-entry-row');
              logger.debug('[CHARTS] ytmc-entry-row encontrados:', rows.length);

              for (const row of rows) {
                if (songs.length >= maxSongs) break;

                const thumbnail = row.querySelector('img.tracks-thumbnail, img#thumbnail');
                let videoId = null;

                if (thumbnail) {
                  const endpoint = thumbnail.getAttribute('endpoint');
                  if (endpoint) {
                    try {
                      const endpointData = JSON.parse(endpoint);
                      const url = endpointData?.urlEndpoint?.url || '';
                      const match = url.match(/v=([a-zA-Z0-9_-]{11})/);
                      if (match) videoId = match[1];
                    } catch(e) {}
                  }
                }

                if (!videoId) {
                  const link = row.querySelector('a[href*="watch?v="]');
                  if (link) {
                    const href = link.getAttribute('href') || '';
                    const match = href.match(/v=([a-zA-Z0-9_-]{11})/);
                    if (match) videoId = match[1];
                  }
                }

                if (!videoId) {
                  const titleDiv = row.querySelector('#entity-title[endpoint]');
                  if (titleDiv) {
                    const endpoint = titleDiv.getAttribute('endpoint');
                    try {
                      const endpointData = JSON.parse(endpoint);
                      const url = endpointData?.urlEndpoint?.url || '';
                      const match = url.match(/v=([a-zA-Z0-9_-]{11})/);
                      if (match) videoId = match[1];
                    } catch(e) {}
                  }
                }

                if (!videoId || songs.some(s => s.videoId === videoId)) continue;

                let title = '';
                const titleEl = row.querySelector('#entity-title, .title');
                if (titleEl) {
                  title = titleEl.textContent?.trim() || '';
                }

                let artist = '';
                const artistEl = row.querySelector('#artist-names, .subtitle, .artistName');
                if (artistEl) {
                  const artistNames = artistEl.querySelectorAll('.artistName');
                  if (artistNames.length > 0) {
                    artist = Array.from(artistNames).map(a => a.textContent?.trim()).filter(a => a).join(', ');
                  } else {
                    artist = artistEl.textContent?.trim() || '';
                  }
                }

                let thumbnailUrl = 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg';
                if (thumbnail && thumbnail.src) {
                  thumbnailUrl = thumbnail.src.replace(/=w\\d+-h\\d+/, '=w480-h480');
                }

                if (title && title.length > 1) {
                  songs.push({
                    rank: songs.length + 1,
                    videoId: videoId,
                    title: title.substring(0, 150),
                    artist: artist || 'YouTube Music',
                    channel: artist || 'YouTube Music',
                    thumbnail: thumbnailUrl,
                    url: 'https://www.youtube.com/watch?v=' + videoId
                  });
                }
              }
            } catch (e) {
              logger.debug('[CHARTS] Error método 1:', e.message);
            }

            if (songs.length < 20) {
              logger.debug('[CHARTS] Método 2: Buscando en title-container...');
              try {
                const containers = document.querySelectorAll('.title-container');

                for (const container of containers) {
                  if (songs.length >= maxSongs) break;

                  const titleEl = container.querySelector('#entity-title');
                  const artistEl = container.querySelector('#artist-names');

                  if (!titleEl) continue;

                  let videoId = null;
                  const endpoint = titleEl.getAttribute('endpoint');
                  if (endpoint) {
                    try {
                      const endpointData = JSON.parse(endpoint);
                      const url = endpointData?.urlEndpoint?.url || '';
                      const match = url.match(/v=([a-zA-Z0-9_-]{11})/);
                      if (match) videoId = match[1];
                    } catch(e) {}
                  }

                  if (!videoId || songs.some(s => s.videoId === videoId)) continue;

                  const title = titleEl.textContent?.trim() || '';
                  let artist = '';
                  if (artistEl) {
                    const artistNames = artistEl.querySelectorAll('.artistName');
                    if (artistNames.length > 0) {
                      artist = Array.from(artistNames).map(a => a.textContent?.trim()).filter(a => a).join(', ');
                    } else {
                      artist = artistEl.textContent?.trim() || '';
                    }
                  }

                  if (title) {
                    songs.push({
                      rank: songs.length + 1,
                      videoId: videoId,
                      title: title.substring(0, 150),
                      artist: artist || 'YouTube Music',
                      channel: artist || 'YouTube Music',
                      thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
                      url: 'https://www.youtube.com/watch?v=' + videoId
                    });
                  }
                }
              } catch (e) {
                logger.debug('[CHARTS] Error método 2:', e.message);
              }
            }

            if (songs.length < 20) {
              logger.debug('[CHARTS] Método 3: Fallback links...');
              try {
                const allLinks = document.querySelectorAll('a[href*="watch?v="], [endpoint*="watch?v="]');

                for (const el of allLinks) {
                  if (songs.length >= maxSongs) break;

                  let videoId = null;
                  const href = el.getAttribute('href') || '';
                  const endpoint = el.getAttribute('endpoint') || '';

                  let match = href.match(/v=([a-zA-Z0-9_-]{11})/);
                  if (!match && endpoint) {
                    match = endpoint.match(/v=([a-zA-Z0-9_-]{11})/);
                  }

                  if (!match) continue;
                  videoId = match[1];

                  if (songs.some(s => s.videoId === videoId)) continue;

                  songs.push({
                    rank: songs.length + 1,
                    videoId: videoId,
                    title: 'Top ' + (songs.length + 1),
                    artist: 'YouTube Music',
                    channel: 'YouTube Music',
                    thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
                    url: 'https://www.youtube.com/watch?v=' + videoId
                  });
                }
              } catch (e) {
                logger.debug('[CHARTS] Error método 3:', e.message);
              }
            }

            logger.debug('[CHARTS] Total extraídos:', songs.length);
            return { songs: songs.slice(0, maxSongs) };
          })()
        `;

        try {
          const result = await auxWindow.webContents.executeJavaScript(extractChartsScript);
          logger.debug('[CHARTS] Top extraído:', result.songs?.length || 0, 'canciones');

          if (!result.songs || result.songs.length < 10) {
            logger.debug('[CHARTS] Pocos resultados de Charts, usando fallback de búsqueda...');

            const searchUrl = 'https://www.youtube.com/results?search_query=top+100+global+songs+2025&sp=EgIQAQ%253D%253D';

            await new Promise(r => {
              auxWindow.loadURL(searchUrl);
              auxWindow.webContents.once('did-finish-load', async () => {
                await new Promise(wait => setTimeout(wait, 3000));

                for (let i = 0; i < 10; i++) {
                  await auxWindow.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight)');
                  await new Promise(wait => setTimeout(wait, 400));
                }

                const fallbackScript = `
                  (function() {
                    const songs = [];
                    try {
                      if (window.ytInitialData) {
                        const findVideos = (obj, depth = 0) => {
                          if (songs.length >= 100 || depth > 25) return;
                          if (!obj || typeof obj !== 'object') return;

                          if (obj.videoRenderer && obj.videoRenderer.videoId) {
                            const vr = obj.videoRenderer;
                            const videoId = vr.videoId;

                            if (!songs.some(s => s.videoId === videoId)) {
                              songs.push({
                                rank: songs.length + 1,
                                videoId: videoId,
                                title: vr.title?.runs?.[0]?.text || 'Top ' + (songs.length + 1),
                                artist: vr.ownerText?.runs?.[0]?.text || 'YouTube Music',
                                channel: vr.ownerText?.runs?.[0]?.text || 'YouTube Music',
                                thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
                                url: 'https://www.youtube.com/watch?v=' + videoId,
                                duration: vr.lengthText?.simpleText || ''
                              });
                            }
                          }

                          for (const key in obj) {
                            if (songs.length >= 100) break;
                            const val = obj[key];
                            if (Array.isArray(val)) {
                              for (const item of val) findVideos(item, depth + 1);
                            } else if (typeof val === 'object') {
                              findVideos(val, depth + 1);
                            }
                          }
                        };
                        findVideos(window.ytInitialData);
                      }
                    } catch(e) {}
                    return { songs };
                  })()
                `;

                try {
                  const fbResult = await auxWindow.webContents.executeJavaScript(fallbackScript);
                  logger.debug('[CHARTS] Fallback extraído:', fbResult.songs?.length || 0);
                  resolve({ success: true, songs: fbResult.songs || [] });
                } catch (e) {
                  resolve({ success: true, songs: result.songs || [] });
                }
                r();
              });
            });
            return;
          }

          resolve({ success: true, songs: result.songs });
        } catch (error) {
          console.error('[CHARTS] Error extrayendo:', error);
          resolve({ success: false, songs: [] });
        }
      });

      setTimeout(() => {
        logger.debug('[CHARTS] Timeout alcanzado');
        resolve({ success: false, songs: [] });
      }, 60000);
    });
  } catch (error) {
    console.error('[CHARTS] Error:', error);
    return { success: false, songs: [] };
  }
});
