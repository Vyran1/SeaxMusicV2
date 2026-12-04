const logger = require('../utils/logger');
const state = require('../state');
const { createYouTubeWindow, createAuxYoutubeWindow } = require('../windows/youtubeWindow');
const { isYouTubeVideoUrl } = require('../utils/youtubeUrl');
const youtubeSearch = require('../services/youtubeSearch');
const { IPC_TIMINGS, handleRendererRequest } = require('./ipcHelpers');

// ===== BÚSQUEDA DE YOUTUBE — INNERTUBE + FALLBACK =====
handleRendererRequest('search-youtube', async (event, query) => {
  if (typeof query !== 'string' || !query.trim() || query.length > 300) {
    return { success: false, videos: [], continuation: null, error: 'Consulta no válida' };
  }
  logger.debug('[SEARCH] Buscando en YouTube (Innertube):', query);
  try {
    const { videos, continuation } = await youtubeSearch.searchVideos(query, IPC_TIMINGS.SEARCH_TIMEOUT_MS);
    return {
      success: videos.length > 0,
      videos: videos.slice(0, 50),
      continuation: videos.length >= 20 ? continuation : null
    };
  } catch (e) {
    console.warn('[SEARCH] Innertube falló, usando fallback browser:', e.message);
    const fb = await fallbackBrowserSearch(query);
    if (!fb.success && state.mainWindow && !state.mainWindow.isDestroyed()) {
      state.mainWindow.webContents.send('show-toast', { type: 'error', message: `Búsqueda falló: ${e.message}` });
    }
    return fb;
  }
});

handleRendererRequest('search-youtube-more', async (event, continuation) => {
  if (typeof continuation !== 'string' || !continuation || continuation.length > 10000) {
    return { success: false, videos: [], continuation: null };
  }
  logger.debug('[SEARCH] Cargando más resultados...');
  try {
    const { videos, continuation: next } = await youtubeSearch.searchMore(continuation, IPC_TIMINGS.SEARCH_TIMEOUT_MS);
    return { success: videos.length > 0, videos, continuation: next };
  } catch (e) {
    return { success: false, videos: [], continuation: null };
  }
});

async function fallbackBrowserSearch(query, retries = 1) {
  logger.debug('[SEARCH] Fallback browser para:', query);
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const auxWindow = createAuxYoutubeWindow();
      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
      const result = await new Promise((resolve) => {
        let settled = false;
        const timeout = setTimeout(() => {
          if (!settled) { settled = true; resolve({ success: false, videos: [] }); }
        }, IPC_TIMINGS.SEARCH_TIMEOUT_MS);
        auxWindow.loadURL(searchUrl);
        auxWindow.webContents.once('did-finish-load', async () => {
          if (settled) return;
          await new Promise(r => setTimeout(r, 2000));
          for (let i = 0; i < 3; i++) {
            try { await auxWindow.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight)'); } catch {}
            await new Promise(r => setTimeout(r, 500));
          }
          const extractScript = `
            (function() {
              const maxVideos = 30;
              const videos = [];
              try {
                if (window.ytInitialData) {
                  const findVideos = (obj, depth) => {
                    if (videos.length >= maxVideos || depth > 25) return;
                    if (!obj || typeof obj !== 'object') return;
                    if (obj.videoRenderer && obj.videoRenderer.videoId) {
                      const vr = obj.videoRenderer;
                      const title = vr.title?.runs?.[0]?.text || vr.title?.simpleText || '';
                      if (title && !videos.some(v => v.videoId === vr.videoId)) {
                        videos.push({
                          videoId: vr.videoId, title,
                          channel: vr.ownerText?.runs?.[0]?.text || vr.shortBylineText?.runs?.[0]?.text || 'YouTube',
                          artist: vr.ownerText?.runs?.[0]?.text || vr.shortBylineText?.runs?.[0]?.text || 'YouTube',
                          thumbnail: vr.thumbnail?.thumbnails?.[0]?.url || 'https://i.ytimg.com/vi/'+vr.videoId+'/hqdefault.jpg',
                          url: 'https://www.youtube.com/watch?v='+vr.videoId,
                          duration: vr.lengthText?.simpleText || '',
                          isVerified: !!(vr.ownerBadges?.some(b => b.metadataBadgeRenderer?.style?.includes('VERIFIED')))
                        });
                      }
                    }
                    for (const key in obj) {
                      if (videos.length >= maxVideos) break;
                      const val = obj[key];
                      if (Array.isArray(val)) val.forEach(v => findVideos(v, depth+1));
                      else if (typeof val === 'object') findVideos(val, depth+1);
                    }
                  };
                  findVideos(window.ytInitialData, 0);
                }
              } catch(e) {}
              return { videos: videos.slice(0, 30) };
            })()
          `;
          try {
            const r = await auxWindow.webContents.executeJavaScript(extractScript);
            if (!settled) { settled = true; clearTimeout(timeout); resolve({ success: true, videos: r.videos || [] }); }
          } catch { if (!settled) { settled = true; clearTimeout(timeout); resolve({ success: false, videos: [] }); } }
        });
      });
      if (result.success && result.videos.length > 0) return result;
      if (attempt < retries) {
        console.warn(`[SEARCH] Fallback intento ${attempt + 1} falló, reintentando...`);
        await new Promise(r => setTimeout(r, 1000));
      } else {
        return result;
      }
    } catch { if (attempt === retries) return { success: false, videos: [] }; }
  }
  return { success: false, videos: [] };
}

// ===== APERTURA / CIERRE DE VENTANA YOUTUBE =====
handleRendererRequest('open-youtube-window', async (_event, payload = {}) => {
  const { videoUrl } = payload;
  try {
    if (!isYouTubeVideoUrl(videoUrl)) {
      return { success: false, error: 'URL de video de YouTube no válida' };
    }
    if (state.youtubeWindow && !state.youtubeWindow.isDestroyed()) {
      if (state.youtubeWindow.webContents.isAudioMuted()) {
        state.youtubeWindow.webContents.setAudioMuted(false);
        logger.debug('[VOLUME] Unmuted active YouTube window for open-youtube-window (reused)');
      }
      logger.debug('[REUSE] Reutilizando ventana de YouTube existente');
      state.youtubeWindow.loadURL(videoUrl);
      return { success: true, reused: true };
    }

    state.youtubeWindow = createYouTubeWindow(false);

    if (state.youtubeWindow && !state.youtubeWindow.isDestroyed()) {
      if (state.youtubeWindow.webContents.isAudioMuted()) {
        state.youtubeWindow.webContents.setAudioMuted(false);
        logger.debug('[VOLUME] Unmuted active YouTube window for open-youtube-window (new)');
      }
    }

    logger.debug('[URL] Abriendo YouTube en nueva ventana:', videoUrl);
    state.youtubeWindow.loadURL(videoUrl);

    state.youtubeWindow.webContents.on('did-finish-load', () => {
      logger.debug('[WINDOW] YouTube cargado - Inyectando script de monitoreo');

      const detectionScript = `
        (function() {
          logger.debug('[SCRIPT] YouTube monitoring script injected');
          
          let lastLoginStatus = null;
          let loginCheckInterval = null;
          
          function getLoginStatus() {
            try {
              const loginBtn = document.querySelector('a[aria-label="Acceder"], a[href*="ServiceLogin"], a[href*="signin"]');
              const logoutBtn = document.querySelector('a[href="/logout"], a[href*="logout"]');
              const userMenu = document.querySelector('button[aria-label*="Create a post"], a[href="/channel/"]');
              const userIcon = document.querySelector('ytd-topbar-menu-button-renderer button img');
              const menuSection = document.querySelector('yt-multi-page-menu-section-renderer a[href="/logout"]');
              
              const isLoggedIn = !!(logoutBtn || menuSection || userMenu || userIcon);
              const isLoggedOut = !!loginBtn && !logoutBtn && !menuSection;
              
              return { isLoggedIn, isLoggedOut };
            } catch (error) {
              console.error('Error getting login status:', error);
              return { isLoggedIn: false, isLoggedOut: false };
            }
          }
          
          function checkYouTubeStatus() {
            try {
              const status = getLoginStatus();
              const currentStatus = status.isLoggedIn;
              
              if (currentStatus !== lastLoginStatus && lastLoginStatus !== null) {
                lastLoginStatus = currentStatus;
                
                if (currentStatus === true) {
                  logger.debug('[OK] Usuario LOGUEADO en YouTube');
                  if (window.youtubeAPI && window.youtubeAPI.notifyLogin) {
                    window.youtubeAPI.notifyLogin({
                      isLoggedIn: true,
                      timestamp: new Date().toISOString(),
                      userName: 'YouTube User',
                      userEmail: 'user@youtube.com'
                    });
                  }
                } else if (currentStatus === false) {
                  logger.debug('[LOGOUT] Usuario DESLOGUEADO en YouTube');
                  if (window.youtubeAPI && window.youtubeAPI.notifyLogout) {
                    window.youtubeAPI.notifyLogout({
                      isLoggedIn: false,
                      timestamp: new Date().toISOString()
                    });
                  }
                }
              } else if (lastLoginStatus === null) {
                lastLoginStatus = currentStatus;
                logger.debug('[INIT] Estado inicial:', currentStatus ? 'LOGGED IN' : 'NOT LOGGED IN');
              }
            } catch (error) {
              console.error('Error checking YouTube status:', error);
            }
          }
          
          let observer;
          try {
            const config = {
              childList: true,
              subtree: true
            };
            
            const observeTarget = document.body || document.documentElement;
            
            if (observeTarget) {
              observer = new MutationObserver(() => {
                checkYouTubeStatus();
              });
              
              observer.observe(observeTarget, config);
              logger.debug('[OBSERVER] MutationObserver iniciado');
            }
          } catch (error) {
            console.error('Error creating MutationObserver:', error);
          }
          
          setTimeout(() => {
            loginCheckInterval = setInterval(() => {
              checkYouTubeStatus();
            }, 2000);
            
            checkYouTubeStatus();
          }, 2000);
          
          window.addEventListener('beforeunload', () => {
            if (observer) observer.disconnect();
            if (loginCheckInterval) clearInterval(loginCheckInterval);
          });
          
          logger.debug('[OK] YouTube monitoring completamente iniciado');
        })();
      `;

      state.youtubeWindow.webContents.executeJavaScript(detectionScript)
        .then(() => logger.debug('[OK] Script de monitoreo inyectado'))
        .catch(err => console.error('Error inyectando script:', err));
    });

    if (process.argv.includes('--dev')) {
      state.youtubeWindow.webContents.openDevTools();
    }

    const ytWin = state.youtubeWindow;
    state.youtubeWindow.on('closed', () => {
      if (state.youtubeWindow === ytWin) {
        state.youtubeWindow = null;
      }
    });

    return { success: true, created: true };
  } catch (error) {
    console.error('Error opening YouTube window:', error);
    return { success: false, error: error.message };
  }
});

handleRendererRequest('close-youtube-window', async () => {
  if (state.youtubeWindow && !state.youtubeWindow.isDestroyed()) {
    state.youtubeWindow.close();
    state.youtubeWindow = null;
    return { success: true };
  }
  return { success: false, error: 'YouTube window not found' };
});
