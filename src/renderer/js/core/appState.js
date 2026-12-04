// Estado global reactivo y constantes centralizadas de SeaxMusic
Logger.debug('🎵 SeaxMusic initializing...');

if (!window.electronAPI) {
  console.error('❌ Electron API not available');
}

const DJ_CONFIG = {
  MIX_MS: 600,              // fade simple (ms)
  LEAD_SEC: 180,            // preload 3min antes del final
  CROSSFADE_MS: 6000,       // crossfade equal-power 6s
  LEAD_START_SEC: 4,        // arrancar inactiva Xs antes del final
  TRIGGER_MIN_SEC: 10,
  TRIGGER_MAX_SEC: 30,
  TRIGGER_RATIO: 0.05,      // 5% de duración
  THROTTLE_MS: 50,          // throttle volumen IPC
  WINDOW_SIZE: 12,          // ventana búsqueda artista diverso
  MIN_CROSSFADE_MS: 1500,
  VIDEO_ENDED_FADE_MS: 2500
};

const APP_TIMINGS = {
  FOCUS_DELAY_MS: 100,
  FORCE_PLAY_DELAY_MS: 1200,
  FADE_IN_DELAY_MS: 250,
  DJ_SCHEDULER_DELAY_MS: 5000,
  HISTORY_LIMIT: 50,
  RECENT_PLAYED_LIMIT: 20
};

const _rawAppState = {
  currentPlayerId: null,
  isPlaying: false,
  currentTrack: null,
  playlists: [],
  favorites: [],
  isLoggedIn: false,
  isSwitchingAccount: false,
  loaderAllowed: true,
  contentLoaded: {
    favorites: false,
    history: false
  },
  playQueue: [],
  playQueueIndex: -1,
  recentHistory: [],
  djMixEnabled: false,
  djMixInProgress: false,
  djMixMs: DJ_CONFIG.MIX_MS,
  djMixLeadSec: DJ_CONFIG.LEAD_SEC,
  djMixCrossfadeMs: DJ_CONFIG.CROSSFADE_MS,
  djMixLeadStartSec: DJ_CONFIG.LEAD_START_SEC,
  djMixTriggeredFor: null,
  djMixPreloadedFor: null,
  djMixNextTrack: null,
  djMixInactiveStartedFor: null
};

const _storeListeners = {};
const appState = new Proxy(_rawAppState, {
  set(target, prop, value) {
    const old = target[prop];
    if (old === value) return true;
    target[prop] = value;
    const list = _storeListeners[prop];
    if (list) {
      list.forEach(cb => {
        try { cb(value, old, prop); } catch (e) { console.error('[STORE] listener error', e); }
      });
    }
    const all = _storeListeners['*'];
    if (all) {
      all.forEach(cb => {
        try { cb(prop, value, old); } catch (e) {}
      });
    }
    return true;
  },
  get(target, prop) {
    if (prop === 'subscribe') {
      return (key, cb) => {
        if (!_storeListeners[key]) _storeListeners[key] = [];
        _storeListeners[key].push(cb);
        return () => { _storeListeners[key] = _storeListeners[key].filter(f => f !== cb); };
      };
    }
    if (prop === 'subscribeAll') {
      return (cb) => {
        if (!_storeListeners['*']) _storeListeners['*'] = [];
        _storeListeners['*'].push(cb);
        return () => { _storeListeners['*'] = _storeListeners['*'].filter(f => f !== cb); };
      };
    }
    const v = target[prop];
    return typeof v === 'function' ? v.bind(target) : v;
  }
});

window.appState = appState;
window.DJ_CONFIG = DJ_CONFIG;
window.APP_TIMINGS = APP_TIMINGS;

try {
  const sm = window.StorageManager;
  const val = sm ? sm.get(sm.KEYS.DJMIX) : localStorage.getItem('seaxmusic_djmix');
  appState.djMixEnabled = val === '1';
} catch (e) {
  appState.djMixEnabled = false;
}
