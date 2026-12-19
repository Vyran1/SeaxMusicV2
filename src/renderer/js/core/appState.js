// Estado global reactivo y constantes centralizadas de SeaxMusic
// NOW BACKED BY CENTRALIZED STORE (src/renderer/state/store.ts)

Logger.debug('🎵 SeaxMusic initializing...');

if (!window.electronAPI) {
  console.error('❌ Electron API not available');
}

const DJ_CONFIG = {
  MIX_MS: 600,
  LEAD_SEC: 180,
  CROSSFADE_MS: 6000,
  LEAD_START_SEC: 4,
  TRIGGER_MIN_SEC: 10,
  TRIGGER_MAX_SEC: 30,
  TRIGGER_RATIO: 0.05,
  THROTTLE_MS: 50,
  WINDOW_SIZE: 12,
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

// Inicializar store centralizado
let _store = null;
try {
  if (window.store && window.store.createStore) {
    _store = window.store.createStore();
  } else if (typeof createStore === 'function') {
    _store = createStore();
  }
} catch (e) {
  console.warn('[appState] Store not available yet, using legacy fallback');
}

// Fallback legacy state (para compatibilidad si store no está listo)
const _legacyState = {
  currentPlayerId: null,
  isPlaying: false,
  currentTrack: null,
  playlists: [],
  favorites: [],
  isLoggedIn: false,
  isSwitchingAccount: false,
  loaderAllowed: true,
  contentLoaded: { favorites: false, history: false },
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
  djMixInactiveStartedFor: null,
  originalPlayQueue: null,
  nextVideoInfo: null,
  prevVideoInfo: null,
  youtubeUser: null
};

// Mapeo de propiedades legacy -> store
const legacyToStore = {
  currentTrack: (s, v) => s.setCurrentTrack(v),
  playQueue: (s, v) => s.setPlayQueue(v),
  playQueueIndex: (s, v) => s.setPlayQueueIndex(v),
  recentHistory: (s, v) => s.patch({ recentHistory: v }),
  favorites: (s, v) => s.setFavorites(v),
  djMixEnabled: (s, v) => s.setDJMixState({ enabled: v }),
  djMixInProgress: (s, v) => s.setDJMixState({ inProgress: v }),
  djMixNextTrack: (s, v) => s.setDJMixState({ nextTrack: v }),
  nextVideoInfo: (s, v) => s.setNextVideoInfo(v),
  prevVideoInfo: (s, v) => s.setPrevVideoInfo(v),
  isLoggedIn: (s, v) => s.setYouTubeLogin(v),
  youtubeUser: (s, v) => s.patch({ youtube: { ...s.state.youtube, user: v } }),
  originalPlayQueue: (s, v) => s.patch({ queue: { ...s.state.queue, originalPlayQueue: v } }),
  isPlaying: (s, v) => s.patch({ ui: { ...s.state.ui, isPlaying: v } })
};

// Función para obtener estado (store o legacy)
function getState() {
  if (_store) return _store.state;
  return _legacyState;
}

// Función para establecer estado (store o legacy)
function setState(prop, value) {
  if (_store && legacyToStore[prop]) {
    legacyToStore[prop](_store, value);
  } else if (_store) {
    _store.patch({ [prop]: value });
  } else {
    _legacyState[prop] = value;
  }
}

// Listeners de compatibilidad
const _storeListeners = {};
const _allListeners = [];

function notifyListeners(prop, value, old) {
  const list = _storeListeners[prop];
  if (list) list.forEach(cb => { try { cb(value, old, prop); } catch (e) { console.error('[STORE] listener error', e); } });
  _allListeners.forEach(cb => { try { cb(prop, value, old); } catch (e) {} });
}

// Suscribirse al store si está disponible
if (_store) {
  // Suscribirse a cambios del store y notificar listeners legacy
  Object.keys(legacyToStore).forEach(prop => {
    _store.on(prop + 'Change', (value) => {
      notifyListeners(prop, value, undefined);
    });
  });
  // Para cambios genéricos
  _store.on('settingsChange', () => notifyListeners('settings', _store.state.settings, undefined));
  _store.on('queueChange', () => notifyListeners('playQueue', _store.state.queue.playQueue, undefined));
  _store.on('queueIndexChange', () => notifyListeners('playQueueIndex', _store.state.queue.playQueueIndex, undefined));
  _store.on('currentTrackChange', (v) => notifyListeners('currentTrack', v, undefined));
  _store.on('queueModeChange', () => {
    notifyListeners('djMixEnabled', _store.state.djMix.enabled, undefined);
    notifyListeners('djMixInProgress', _store.state.djMix.inProgress, undefined);
  });
  _store.on('nextVideoInfoChange', (v) => notifyListeners('nextVideoInfo', v, undefined));
  _store.on('prevVideoInfoChange', (v) => notifyListeners('prevVideoInfo', v, undefined));
  _store.on('youtubeLoginChange', (v) => notifyListeners('isLoggedIn', v, undefined));
  _store.on('youtubeUserChange', (v) => notifyListeners('youtubeUser', v, undefined));
  _store.on('toastAdd', () => notifyListeners('toasts', _store.state.ui.toastQueue, undefined));
  _store.on('toastRemove', () => notifyListeners('toasts', _store.state.ui.toastQueue, undefined));
}

// Proxy de compatibilidad que mantiene la misma API que antes
const appState = new Proxy({}, {
  set(target, prop, value) {
    const old = getState()[prop];
    if (old === value) return true;
    
    setState(prop, value);
    notifyListeners(prop, value, old);
    return true;
  },
  
  get(target, prop) {
    // API de suscripción legacy
    if (prop === 'subscribe') {
      return (key, cb) => {
        if (!_storeListeners[key]) _storeListeners[key] = [];
        _storeListeners[key].push(cb);
        // También suscribir al store si existe
        if (_store && _store.on) {
          const unsub = _store.on(key + 'Change', cb);
          return () => { unsub.unsubscribe(); };
        }
        return () => { _storeListeners[key] = _storeListeners[key].filter(f => f !== cb); };
      };
    }
    if (prop === 'subscribeAll') {
      return (cb) => {
        _allListeners.push(cb);
        if (_store) {
          // No hay evento genérico en store, usar subscribers individuales
        }
        return () => { 
          const idx = _allListeners.indexOf(cb);
          if (idx >= 0) _allListeners.splice(idx, 1);
        };
      };
    }
    
    // Obtener valor del store o legacy
    const state = getState();
    const v = state[prop];
    return typeof v === 'function' ? v.bind(state) : v;
  },
  
  has(target, prop) {
    return prop in getState();
  },
  
  ownKeys(_target) {
    return Object.keys(getState());
  },
  
  getOwnPropertyDescriptor(target, prop) {
    const state = getState();
    if (prop in state) {
      return { configurable: true, enumerable: true, value: state[prop] };
    }
    return undefined;
  }
});

// Inicializar DJ Mix desde localStorage
try {
  const sm = window.StorageManager;
  const val = sm ? sm.get(sm.KEYS.DJMIX) : localStorage.getItem('seaxmusic_djmix');
  appState.djMixEnabled = val === '1';
} catch (e) {
  appState.djMixEnabled = false;
}

// Exponer store directamente para migración gradual
if (_store) {
  window.store = _store;
}

window.appState = appState;
window.DJ_CONFIG = DJ_CONFIG;
window.APP_TIMINGS = APP_TIMINGS;

Logger.debug('✅ appState initialized with centralized store backing');