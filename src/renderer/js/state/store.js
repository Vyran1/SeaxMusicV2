/**
 * Store centralizado - Versión JavaScript para carga directa via script tag
 * Implementación ligera (~200 líneas) sin dependencias externas
 */

(function(global) {
  'use strict';

  // ===== Utilidades =====

  function generateId() {
    return Date.now() + '-' + Math.random().toString(36).slice(2, 9);
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function isEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  // ===== Signal Implementation =====

  function createSignal(initialValue) {
    let value = initialValue;
    const subscribers = new Set();

    return {
      get value() { return value; },
      set value(newValue) {
        if (!isEqual(value, newValue)) {
          value = newValue;
          subscribers.forEach(cb => cb(value));
        }
      },
      subscribe(callback) {
        subscribers.add(callback);
        callback(value);
        return () => subscribers.delete(callback);
      },
      peek() { return value; }
    };
  }

  function createComputed(fn, deps) {
    let value = fn();
    const subscribers = new Set();

    const update = () => {
      const newValue = fn();
      if (!isEqual(value, newValue)) {
        value = newValue;
        subscribers.forEach(cb => cb(value));
      }
    };

    deps.forEach(dep => dep.subscribe(update));

    return {
      get value() { return value; },
      subscribe(callback) {
        subscribers.add(callback);
        callback(value);
        return () => subscribers.delete(callback);
      }
    };
  }

  // ===== Estado inicial =====

  const DEFAULT_SETTINGS = {
    eqEnabled: true,
    eqPreset: 'flat',
    eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    preamp: 0,
    volume: 0.7,
    audioQuality: 'auto',
    theme: 'system',
    accentColor: '#1db954',
    alwaysOnTop: false,
    startMinimized: false,
    minimizeToTray: true,
    closeToTray: false,
    discordRpcEnabled: true,
    discordRpcButtons: true,
    discordRpcShowPlaylist: true,
    djMixEnabled: false,
    djMixMs: 5000,
    hotkeysEnabled: true,
    hotkeys: {},
    hardwareAcceleration: true,
    backgroundPlayback: true
  };

  const INITIAL_STATE = {
    currentTrack: null,
    queue: {
      playQueue: [],
      playQueueIndex: -1,
      repeatMode: 'off',
      shuffleMode: false
    },
    search: {
      query: '',
      results: [],
      currentResults: [],
      continuation: undefined,
      isLoading: false,
      filter: 'all',
      sortBy: 'relevance'
    },
    djMix: {
      enabled: false,
      inProgress: false,
      nextTrack: null,
      crossfadeMs: 5000
    },
    ui: {
      currentPage: 'home',
      isFullscreen: false,
      videoViewVisible: false,
      pipCollapsed: false,
      toastQueue: [],
      updateModalOpen: false,
      loaderVisible: false,
      loaderStatus: ''
    },
    youtube: {
      isLoggedIn: false,
      user: null,
      nextVideoInfo: null,
      prevVideoInfo: null
    },
    settings: DEFAULT_SETTINGS,
    recentHistory: [],
    favorites: [],
    playlists: [],
    sessionId: generateId(),
    appVersion: '4.0.2'
  };

  // ===== Store Implementation =====

  class StoreImpl {
    constructor() {
      this._state = deepClone(INITIAL_STATE);
      this._listeners = new Map();
      this._signals = {};
      this._computed = {};
      this._persistKeys = [];
      this._persistStorage = 'local';
      this._persistDebounce = new Map();
      this._snapshots = [];
      this._maxSnapshots = 50;

      this.initSignals();
      this.initComputed();
    }

    initSignals() {
      this._signals.currentTrack = createSignal(this._state.currentTrack);
      this._signals.playQueue = createSignal(this._state.queue.playQueue);
      this._signals.playQueueIndex = createSignal(this._state.queue.playQueueIndex);
      this._signals.repeatMode = createSignal(this._state.queue.repeatMode);
      this._signals.shuffleMode = createSignal(this._state.queue.shuffleMode);
      this._signals.searchResults = createSignal(this._state.search.currentResults);
      this._signals.searchQuery = createSignal(this._state.search.query);
      this._signals.searchLoading = createSignal(this._state.search.isLoading);
      this._signals.nextVideoInfo = createSignal(this._state.youtube.nextVideoInfo);
      this._signals.prevVideoInfo = createSignal(this._state.youtube.prevVideoInfo);
      this._signals.youtubeLoggedIn = createSignal(this._state.youtube.isLoggedIn);
      this._signals.youtubeUser = createSignal(this._state.youtube.user);
      this._signals.currentPage = createSignal(this._state.ui.currentPage);
      this._signals.isFullscreen = createSignal(this._state.ui.isFullscreen);
      this._signals.volume = createSignal(this._state.settings.volume);
      this._signals.eqEnabled = createSignal(this._state.settings.eqEnabled);

      this.signals = {
        currentTrack: this._signals.currentTrack,
        playQueue: this._signals.playQueue,
        playQueueIndex: this._signals.playQueueIndex,
        repeatMode: this._signals.repeatMode,
        shuffleMode: this._signals.shuffleMode,
        searchResults: this._signals.searchResults,
        searchQuery: this._signals.searchQuery,
        searchLoading: this._signals.searchLoading,
        nextVideoInfo: this._signals.nextVideoInfo,
        currentPage: this._signals.currentPage,
        isFullscreen: this._signals.isFullscreen,
        youtubeLoggedIn: this._signals.youtubeLoggedIn,
        youtubeUser: this._signals.youtubeUser,
        volume: this._signals.volume,
        eqEnabled: this._signals.eqEnabled
      };
    }

    initComputed() {
      this._computed.currentTrackTitle = createComputed(
        () => this._state.currentTrack?.title || '',
        [this._signals.currentTrack]
      );
      this._computed.currentTrackArtist = createComputed(
        () => this._state.currentTrack?.artist || '',
        [this._signals.currentTrack]
      );
      this._computed.hasNextInQueue = createComputed(
        () => this._state.queue.playQueueIndex >= 0 &&
              this._state.queue.playQueueIndex + 1 < this._state.queue.playQueue.length,
        [this._signals.playQueue, this._signals.playQueueIndex]
      );
      this._computed.hasPrevInQueue = createComputed(
        () => this._state.queue.playQueueIndex > 0,
        [this._signals.playQueueIndex]
      );
      this._computed.queueLength = createComputed(
        () => this._state.queue.playQueue.length,
        [this._signals.playQueue]
      );
      this._computed.isPlaying = createComputed(
        () => this._state.ui.currentPage === 'nowPlaying' && this._state.currentTrack !== null,
        [this._signals.currentTrack, this._signals.currentPage]
      );

      this.computed = {
        currentTrackTitle: this._computed.currentTrackTitle,
        currentTrackArtist: this._computed.currentTrackArtist,
        hasNextInQueue: this._computed.hasNextInQueue,
        hasPrevInQueue: this._computed.hasPrevInQueue,
        queueLength: this._computed.queueLength,
        isPlaying: this._computed.isPlaying
      };
    }

    get state() {
      return new Proxy(this._state, {
        set: () => { throw new Error('Use store.patch() or setters to modify state'); },
        deleteProperty: () => { throw new Error('Cannot delete state properties'); }
      });
    }

    _patch(partial, emitEvents = true) {
      const oldState = deepClone(this._state);
      Object.assign(this._state, partial);
      this.syncSignalsFromState();
      if (emitEvents) this.emitChangedEvents(oldState);
      this.schedulePersist();
      this._snapshots.push(deepClone(oldState));
      if (this._snapshots.length > this._maxSnapshots) this._snapshots.shift();
    }

    syncSignalsFromState() {
      this._signals.currentTrack.value = this._state.currentTrack;
      this._signals.playQueue.value = this._state.queue.playQueue;
      this._signals.playQueueIndex.value = this._state.queue.playQueueIndex;
      this._signals.repeatMode.value = this._state.queue.repeatMode;
      this._signals.shuffleMode.value = this._state.queue.shuffleMode;
      this._signals.searchResults.value = this._state.search.currentResults;
      this._signals.searchQuery.value = this._state.search.query;
      this._signals.searchLoading.value = this._state.search.isLoading;
      this._signals.nextVideoInfo.value = this._state.youtube.nextVideoInfo;
      this._signals.prevVideoInfo.value = this._state.youtube.prevVideoInfo;
      this._signals.youtubeLoggedIn.value = this._state.youtube.isLoggedIn;
      this._signals.youtubeUser.value = this._state.youtube.user;
      this._signals.currentPage.value = this._state.ui.currentPage;
      this._signals.isFullscreen.value = this._state.ui.isFullscreen;
      this._signals.volume.value = this._state.settings.volume;
      this._signals.eqEnabled.value = this._state.settings.eqEnabled;
    }

    emitChangedEvents(oldState) {
      if (!isEqual(oldState.currentTrack, this._state.currentTrack)) {
        this.emit('currentTrackChange', this._state.currentTrack);
        if (oldState.currentTrack?.title !== this._state.currentTrack?.title) {
          this.emit('currentTrackTitleChange', this._state.currentTrack?.title || '');
        }
        if (oldState.currentTrack?.artist !== this._state.currentTrack?.artist) {
          this.emit('currentTrackArtistChange', this._state.currentTrack?.artist || '');
        }
      }
      if (!isEqual(oldState.queue.playQueue, this._state.queue.playQueue)) {
        this.emit('queueChange', this._state.queue.playQueue);
      }
      if (oldState.queue.playQueueIndex !== this._state.queue.playQueueIndex) {
        this.emit('queueIndexChange', this._state.queue.playQueueIndex);
      }
      if (oldState.queue.repeatMode !== this._state.queue.repeatMode ||
          oldState.queue.shuffleMode !== this._state.queue.shuffleMode) {
        this.emit('queueModeChange', {
          repeatMode: this._state.queue.repeatMode,
          shuffleMode: this._state.queue.shuffleMode
        });
      }
      if (oldState.queue.playQueue.length > 0 && this._state.queue.playQueue.length === 0) {
        this.emit('queueEnd', undefined);
      }
      if (!isEqual(oldState.search.currentResults, this._state.search.currentResults)) {
        this.emit('searchResultsChange', this._state.search.currentResults);
      }
      if (oldState.search.query !== this._state.search.query) {
        this.emit('searchQueryChange', this._state.search.query);
      }
      if (oldState.search.isLoading !== this._state.search.isLoading) {
        this.emit('searchLoadingChange', this._state.search.isLoading);
      }
      if (oldState.search.continuation !== this._state.search.continuation) {
        this.emit('searchContinuationChange', this._state.search.continuation);
      }
      if (!isEqual(oldState.djMix, this._state.djMix)) {
        this.emit('djMixChange', this._state.djMix);
      }
      if (!isEqual(oldState.djMix.nextTrack, this._state.djMix.nextTrack)) {
        this.emit('djMixNextTrackChange', this._state.djMix.nextTrack);
      }
      if (oldState.ui.currentPage !== this._state.ui.currentPage) {
        this.emit('pageChange', this._state.ui.currentPage);
      }
      if (oldState.ui.isFullscreen !== this._state.ui.isFullscreen) {
        this.emit('fullscreenChange', this._state.ui.isFullscreen);
      }
      if (oldState.ui.loaderVisible !== this._state.ui.loaderVisible ||
          oldState.ui.loaderStatus !== this._state.ui.loaderStatus) {
        this.emit('loaderChange', {
          visible: this._state.ui.loaderVisible,
          status: this._state.ui.loaderStatus
        });
      }
      if (oldState.youtube.isLoggedIn !== this._state.youtube.isLoggedIn) {
        this.emit('youtubeLoginChange', this._state.youtube.isLoggedIn);
      }
      if (!isEqual(oldState.youtube.user, this._state.youtube.user)) {
        this.emit('youtubeUserChange', this._state.youtube.user);
      }
      if (!isEqual(oldState.youtube.nextVideoInfo, this._state.youtube.nextVideoInfo)) {
        this.emit('nextVideoInfoChange', this._state.youtube.nextVideoInfo);
      }
      if (!isEqual(oldState.youtube.prevVideoInfo, this._state.youtube.prevVideoInfo)) {
        this.emit('prevVideoInfoChange', this._state.youtube.prevVideoInfo);
      }
      if (!isEqual(oldState.settings, this._state.settings)) {
        this.emit('settingsChange', this._state.settings);
        Object.keys(this._state.settings).forEach(key => {
          const k = key;
          if (!isEqual(oldState.settings[k], this._state.settings[k])) {
            this.emit('settingChange', { key: k, value: this._state.settings[k] });
          }
        });
      }
      if (!isEqual(oldState.recentHistory, this._state.recentHistory)) {
        this.emit('historyChange', this._state.recentHistory);
      }
      if (!isEqual(oldState.favorites, this._state.favorites)) {
        this.emit('favoritesChange', this._state.favorites);
      }
      if (!isEqual(oldState.playlists, this._state.playlists)) {
        this.emit('playlistsChange', this._state.playlists);
      }
    }

    // API pública
    patch(partial) { this._patch(partial); }
    setCurrentTrack(track) { this._patch({ currentTrack: track }); }
    setPlayQueue(queue, index = 0) {
      this._patch({
        queue: {
          ...this._state.queue,
          playQueue: queue,
          playQueueIndex: Math.min(index, Math.max(0, queue.length - 1))
        }
      });
    }
    setPlayQueueIndex(index) {
      const clamped = Math.min(index, Math.max(-1, this._state.queue.playQueue.length - 1));
      this._patch({ queue: { ...this._state.queue, playQueueIndex: clamped } });
    }
    pushToQueue(track) {
      const newQueue = [...this._state.queue.playQueue, track];
      this._patch({ queue: { ...this._state.queue, playQueue: newQueue } });
    }
    removeFromQueue(index) {
      const newQueue = this._state.queue.playQueue.filter((_, i) => i !== index);
      let newIndex = this._state.queue.playQueueIndex;
      if (index < newIndex) newIndex--;
      else if (index === newIndex) newIndex = Math.min(newIndex, newQueue.length - 1);
      this._patch({ queue: { ...this._state.queue, playQueue: newQueue, playQueueIndex: newIndex } });
    }
    moveInQueue(fromIndex, toIndex) {
      const newQueue = [...this._state.queue.playQueue];
      const [item] = newQueue.splice(fromIndex, 1);
      newQueue.splice(toIndex, 0, item);
      let newIndex = this._state.queue.playQueueIndex;
      if (fromIndex === newIndex) newIndex = toIndex;
      else if (fromIndex < newIndex && toIndex >= newIndex) newIndex--;
      else if (fromIndex > newIndex && toIndex <= newIndex) newIndex++;
      this._patch({ queue: { ...this._state.queue, playQueue: newQueue, playQueueIndex: newIndex } });
    }
    clearQueue() {
      this._patch({ queue: { ...this._state.queue, playQueue: [], playQueueIndex: -1 } });
    }
    setRepeatMode(mode) { this._patch({ queue: { ...this._state.queue, repeatMode: mode } }); }
    setShuffleMode(enabled) { this._patch({ queue: { ...this._state.queue, shuffleMode: enabled } }); }
    setSearchResults(results, query) {
      this._patch({
        search: {
          ...this._state.search,
          results,
          currentResults: results,
          query: query ?? this._state.search.query,
          isLoading: false
        }
      });
    }
    appendSearchResults(results) {
      const merged = [...this._state.search.currentResults, ...results];
      this._patch({
        search: {
          ...this._state.search,
          results: [...this._state.search.results, ...results],
          currentResults: merged
        }
      });
    }
    setSearchQuery(query) { this._patch({ search: { ...this._state.search, query } }); }
    setSearchLoading(loading) { this._patch({ search: { ...this._state.search, isLoading: loading } }); }
    setSearchContinuation(token) { this._patch({ search: { ...this._state.search, continuation: token } }); }
    setDJMixState(state) { this._patch({ djMix: { ...this._state.djMix, ...state } }); }
    setNextVideoInfo(info) { this._patch({ youtube: { ...this._state.youtube, nextVideoInfo: info } }); }
    setPrevVideoInfo(info) { this._patch({ youtube: { ...this._state.youtube, prevVideoInfo: info } }); }
    setCurrentPage(page) { this._patch({ ui: { ...this._state.ui, currentPage: page } }); }
    setFullscreen(enabled) { this._patch({ ui: { ...this._state.ui, isFullscreen: enabled } }); }
    addToast(toast) {
      const id = generateId();
      const newToast = { ...toast, id };
      const newQueue = [...this._state.ui.toastQueue, newToast];
      this._patch({ ui: { ...this._state.ui, toastQueue: newQueue } });
      this.emit('toastAdd', newToast);
      const duration = toast.duration ?? 5000;
      setTimeout(() => this.removeToast(id), duration);
      return id;
    }
    removeToast(id) {
      const newQueue = this._state.ui.toastQueue.filter(t => t.id !== id);
      if (newQueue.length !== this._state.ui.toastQueue.length) {
        this._patch({ ui: { ...this._state.ui, toastQueue: newQueue } });
        this.emit('toastRemove', id);
      }
    }
    setLoader(visible, status = '') {
      this._patch({ ui: { ...this._state.ui, loaderVisible: visible, loaderStatus: status } });
    }
    setYouTubeLogin(loggedIn, user) {
      this._patch({ youtube: { ...this._state.youtube, isLoggedIn: loggedIn, user: user ?? null } });
    }
    setSetting(key, value) {
      this._patch({ settings: { ...this._state.settings, [key]: value } });
    }
    addToHistory(track) {
      const history = [track, ...this._state.recentHistory.filter(t => t.videoId !== track.videoId)].slice(0, 100);
      this._patch({ recentHistory: history });
    }
    addFavorite(track) {
      if (!this._state.favorites.some(f => f.videoId === track.videoId)) {
        this._patch({ favorites: [...this._state.favorites, track] });
      }
    }
    removeFavorite(videoId) {
      this._patch({ favorites: this._state.favorites.filter(f => f.videoId !== videoId) });
    }
    setFavorites(tracks) { this._patch({ favorites: tracks }); }
    setPlaylists(playlists) { this._patch({ playlists }); }

    // Event Bus
    on(event, handler) {
      if (!this._listeners.has(event)) this._listeners.set(event, new Set());
      this._listeners.get(event).add(handler);
      return { unsubscribe: () => this.off(event, handler) };
    }
    off(event, handler) { this._listeners.get(event)?.delete(handler); }
    emit(event, payload) {
      this._listeners.get(event)?.forEach(handler => {
        try { handler(payload); } catch (err) { console.error('[Store] Error in ' + event + ' handler:', err); }
      });
    }

    // Persistencia
    persist(keys, storage = 'local') {
      this._persistKeys = keys;
      this._persistStorage = storage;
      this.schedulePersist();
    }
    schedulePersist() {
      const key = 'persist';
      const existing = this._persistDebounce.get(key);
      if (existing) clearTimeout(existing);
      this._persistDebounce.set(key, setTimeout(() => { this.doPersist(); this._persistDebounce.delete(key); }, 500));
    }
    doPersist() {
      try {
        const storage = this._persistStorage === 'local' ? localStorage : sessionStorage;
        const data = {};
        for (const key of this._persistKeys) {
          data[String(key)] = this._state[key];
        }
        storage.setItem('seax:state', JSON.stringify(data));
      } catch (err) { console.warn('[Store] Persist failed:', err); }
    }
    async hydrate() {
      try {
        const storage = this._persistStorage === 'local' ? localStorage : sessionStorage;
        const saved = storage.getItem('seax:state');
        if (saved) {
          const data = JSON.parse(saved);
          this._patch(data, false);
          this.emit('hydrateComplete', undefined);
        }
      } catch (err) { console.warn('[Store] Hydrate failed:', err); }
    }
    clearPersisted(keys) {
      try {
        const storage = this._persistStorage === 'local' ? localStorage : sessionStorage;
        if (keys) {
          const saved = storage.getItem('seax:state');
          if (saved) {
            const data = JSON.parse(saved);
            keys.forEach(k => delete data[String(k)]);
            storage.setItem('seax:state', JSON.stringify(data));
          }
        } else {
          storage.removeItem('seax:state');
        }
      } catch (err) { console.warn('[Store] Clear persisted failed:', err); }
    }

    // DevTools
    getSnapshot() { return deepClone(this._state); }
    timeTravel(snapshot) { this._patch(snapshot); }
  }

  // Singleton
  let _storeInstance = null;

  function createStore() {
    if (!_storeInstance) _storeInstance = new StoreImpl();
    return _storeInstance;
  }

  function getStore() {
    if (!_storeInstance) throw new Error('Store not initialized. Call createStore() first.');
    return _storeInstance;
  }

  function resetStore() { _storeInstance = null; }

  // Exponer globalmente
  global.createStore = createStore;
  global.getStore = getStore;
  global.resetStore = resetStore;
  global.Store = StoreImpl;

})(window);