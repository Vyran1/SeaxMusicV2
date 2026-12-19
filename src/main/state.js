const { app, session, safeStorage } = require('electron');
const path = require('path');
const Store = require('electron-store').default || require('electron-store');
const { createProfileStore } = require('./services/profileStore');

// Ruta del archivo de sesión legacy
const userDataPath = path.join(app.getPath('userData'), 'user-data.json');

let sessionStore = null;

const state = {
  mainWindow: null,
  youtubeWindow: null,
  djWindow: null,
  loginWindow: null,
  auxYoutubeWindow: null,
  pipWindow: null,
  backendWindows: [],
  
  videoViewVisible: false,
  videoViewPrevBounds: null,
  videoViewCssKey: null,
  videoPreviewTimer: null,
  videoPreviewPrev: null,
  videoPreviewClients: 0,
  lastVideoInfo: null,
  lastTimeInfo: null,
  currentAppVolume: 0.7,
  powerSaveBlockerId: null,
  appUpdater: null,
  
  loginProcessed: false,
  isPlaying: false,
  isQuitting: false,
  repeatMode: 'off', // 'off', 'all', 'one'
  shuffleMode: false,
  currentVideoUrl: '',
  pipCollapsed: false,
  pipRestoreBounds: null,

  // Se inicializa tras app.whenReady, cuando safeStorage ya puede consultar el llavero.
  get sessionStore() {
    if (!sessionStore) throw new Error('El almacén de perfil aún no se ha inicializado');
    return sessionStore;
  },

  async initializeSessionStore(logger) {
    if (sessionStore) return sessionStore;
    sessionStore = await createProfileStore({ app, safeStorage, Store, logger });
    return sessionStore;
  },

  // Paths
  userDataPath,
  legacyFavoritesPath: path.join(app.getPath('userData'), 'favorites.json'),
  favoritesMigrationFlagPath: path.join(app.getPath('userData'), 'favorites.migrated'),

  // Sessions
  getYouTubeSession() {
    return session.fromPartition('persist:youtube');
  },

  getActiveYouTubeWindow() {
    return state.youtubeWindow && !state.youtubeWindow.isDestroyed() ? state.youtubeWindow : null;
  },

  getDjYouTubeWindow() {
    return state.djWindow && !state.djWindow.isDestroyed() ? state.djWindow : null;
  },

  isEventFromActiveYouTube(event) {
    const active = state.getActiveYouTubeWindow();
    return !!(active && event && event.sender === active.webContents);
  }
};

module.exports = state;
