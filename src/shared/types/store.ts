/**
 * Tipos para el Store centralizado
 * Define el esquema completo del estado de la aplicación y eventos tipados
 */

// ===== Estado principal =====

export interface TrackInfo {
  videoId: string;
  title: string;
  artist: string;
  channel: string;
  thumbnail?: string;
  channelAvatar?: string;
  duration?: number;
  playlistId?: string;
  playlistIndex?: number;
  isVerified?: boolean;
  isLive?: boolean;
}

export interface SearchResult {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration?: number;
  viewCount?: string;
  publishedTime?: string;
  isVerified?: boolean;
  isLive?: boolean;
}

export interface SearchState {
  query: string;
  results: SearchResult[];
  currentResults: SearchResult[]; // deduplicados para UI
  continuation?: string;
  isLoading: boolean;
  filter: 'all' | 'music' | 'short' | 'long';
  sortBy: 'relevance' | 'date' | 'viewCount' | 'rating';
}

export interface QueueState {
  playQueue: TrackInfo[];
  playQueueIndex: number;
  repeatMode: 'off' | 'all' | 'one';
  shuffleMode: boolean;
}

export interface DJMixState {
  enabled: boolean;
  inProgress: boolean;
  nextTrack: TrackInfo | null;
  crossfadeMs: number;
}

export interface UIState {
  currentPage: 'home' | 'search' | 'nowPlaying' | 'favorites' | 'playlists' | 'settings' | 'history';
  isFullscreen: boolean;
  videoViewVisible: boolean;
  pipCollapsed: boolean;
  toastQueue: ToastMessage[];
  updateModalOpen: boolean;
  loaderVisible: boolean;
  loaderStatus: string;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
  duration?: number;
  action?: { label: string; handler: () => void };
}

export interface YouTubeState {
  isLoggedIn: boolean;
  user: { name: string; avatar: string; channelId?: string } | null;
  nextVideoInfo: TrackInfo | null;
  prevVideoInfo: TrackInfo | null;
}

export interface SettingsState {
  // Audio
  eqEnabled: boolean;
  eqPreset: string;
  eqBands: number[];
  preamp: number;
  volume: number;
  audioQuality: 'low' | 'medium' | 'high' | 'auto';
  // UI
  theme: 'dark' | 'light' | 'system';
  accentColor: string;
  alwaysOnTop: boolean;
  startMinimized: boolean;
  minimizeToTray: boolean;
  closeToTray: boolean;
  // Discord RPC
  discordRpcEnabled: boolean;
  discordRpcButtons: boolean;
  discordRpcShowPlaylist: boolean;
  // DJ Mix
  djMixEnabled: boolean;
  djMixMs: number;
  // Hotkeys
  hotkeysEnabled: boolean;
  hotkeys: Record<string, string>;
  // Advanced
  hardwareAcceleration: boolean;
  backgroundPlayback: boolean;
}

// ===== Estado completo tipado =====

export interface AppState {
  // Core
  currentTrack: TrackInfo | null;
  queue: QueueState;
  search: SearchState;
  djMix: DJMixState;
  ui: UIState;
  youtube: YouTubeState;
  settings: SettingsState;
  // History
  recentHistory: TrackInfo[];
  favorites: TrackInfo[];
  playlists: PlaylistInfo[];
  // Session
  sessionId: string;
  appVersion: string;
}

export interface PlaylistInfo {
  id: string;
  name: string;
  tracks: TrackInfo[];
  createdAt: number;
  updatedAt: number;
  cover?: string;
  description?: string;
}

// ===== Eventos tipados =====

export type StateEventMap = {
  // Current track
  'currentTrackChange': TrackInfo | null;
  'currentTrackTitleChange': string;
  'currentTrackArtistChange': string;
  // Queue
  'queueChange': TrackInfo[];
  'queueIndexChange': number;
  'queueModeChange': { repeatMode: QueueState['repeatMode']; shuffleMode: boolean };
  'queueEnd': void;
  // Search
  'searchResultsChange': SearchResult[];
  'searchQueryChange': string;
  'searchLoadingChange': boolean;
  'searchContinuationChange': string | undefined;
  // DJ Mix
  'djMixChange': DJMixState;
  'djMixNextTrackChange': TrackInfo | null;
  // UI
  'pageChange': UIState['currentPage'];
  'fullscreenChange': boolean;
  'toastAdd': ToastMessage;
  'toastRemove': string;
  'loaderChange': { visible: boolean; status: string };
  // YouTube
  'youtubeLoginChange': boolean;
  'youtubeUserChange': YouTubeState['user'];
  'nextVideoInfoChange': TrackInfo | null;
  'prevVideoInfoChange': TrackInfo | null;
  // Settings
  'settingsChange': Partial<SettingsState>;
  'settingChange': { key: keyof SettingsState; value: any };
  // History/Favorites
  'historyChange': TrackInfo[];
  'favoritesChange': TrackInfo[];
  'playlistsChange': PlaylistInfo[];
  // Persistence
  'persistQueue': void;
  'hydrateComplete': void;
  // Error handling
  'errorReported': {
    id: string;
    code: string;
    message: string;
    context: Record<string, any>;
    recoverable: boolean;
    timestamp: number;
    count: number;
  };
  'errorRetry': { error: any; code: string };
  'requestYouTubeRelogin': void;
  'requestPlayNext': void;
  'requestRetrySearch': { query: string };
  'requestRetryPlayback': void;
};

// ===== Tipos para suscripción =====

export type StateEventKey = keyof StateEventMap;
export type StateEventPayload<K extends StateEventKey> = StateEventMap[K];

export interface StoreSubscriber<K extends StateEventKey = StateEventKey> {
  (payload: StateEventPayload<K>): void;
}

export interface StoreSubscription {
  unsubscribe: () => void;
}

// ===== Signal types (reactividad granular) =====

export interface Signal<T> {
  value: T;
  subscribe: (callback: (value: T) => void) => () => void;
  peek: () => T;
}

export interface Computed<T> {
  value: T;
  subscribe: (callback: (value: T) => void) => () => void;
}

// ===== Store interface =====

export interface Store {
  // Estado completo (read-only proxy)
  readonly state: Readonly<AppState>;
  
  // Signals granulares para reactividad fina
  readonly signals: {
    currentTrack: Signal<TrackInfo | null>;
    playQueue: Signal<TrackInfo[]>;
    playQueueIndex: Signal<number>;
    repeatMode: Signal<QueueState['repeatMode']>;
    shuffleMode: Signal<boolean>;
    searchResults: Signal<SearchResult[]>;
    searchQuery: Signal<string>;
    searchLoading: Signal<boolean>;
    nextVideoInfo: Signal<TrackInfo | null>;
    currentPage: Signal<UIState['currentPage']>;
    isFullscreen: Signal<boolean>;
    youtubeLoggedIn: Signal<boolean>;
    youtubeUser: Signal<YouTubeState['user']>;
    volume: Signal<number>;
    eqEnabled: Signal<boolean>;
    // ... más signals según necesidad
  };
  
  // Computed signals
  readonly computed: {
    currentTrackTitle: Computed<string>;
    currentTrackArtist: Computed<string>;
    hasNextInQueue: Computed<boolean>;
    hasPrevInQueue: Computed<boolean>;
    queueLength: Computed<number>;
    isPlaying: Computed<boolean>;
  };
  
  // Mutaciones (única forma de cambiar estado)
  patch: (partial: Partial<AppState>) => void;
  setCurrentTrack: (track: TrackInfo | null) => void;
  setPlayQueue: (queue: TrackInfo[], index?: number) => void;
  setPlayQueueIndex: (index: number) => void;
  pushToQueue: (track: TrackInfo) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  setRepeatMode: (mode: QueueState['repeatMode']) => void;
  setShuffleMode: (enabled: boolean) => void;
  setSearchResults: (results: SearchResult[], query?: string) => void;
  appendSearchResults: (results: SearchResult[]) => void;
  setSearchQuery: (query: string) => void;
  setSearchLoading: (loading: boolean) => void;
  setSearchContinuation: (token: string | undefined) => void;
  setDJMixState: (state: Partial<DJMixState>) => void;
  setNextVideoInfo: (info: TrackInfo | null) => void;
  setPrevVideoInfo: (info: TrackInfo | null) => void;
  setCurrentPage: (page: UIState['currentPage']) => void;
  setFullscreen: (enabled: boolean) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => string;
  removeToast: (id: string) => void;
  setLoader: (visible: boolean, status?: string) => void;
  setYouTubeLogin: (loggedIn: boolean, user?: YouTubeState['user']) => void;
  setSetting: <K extends keyof SettingsState>(key: K, value: SettingsState[K]) => void;
  addToHistory: (track: TrackInfo) => void;
  addFavorite: (track: TrackInfo) => void;
  removeFavorite: (videoId: string) => void;
  setFavorites: (tracks: TrackInfo[]) => void;
  setPlaylists: (playlists: PlaylistInfo[]) => void;
  
  // Eventos
  on<K extends StateEventKey>(event: K, handler: StoreSubscriber<K>): StoreSubscription;
  off<K extends StateEventKey>(event: K, handler: StoreSubscriber<K>): void;
  emit<K extends StateEventKey>(event: K, payload: StateEventPayload<K>): void;
  
  // Persistencia
  persist: (keys: (keyof AppState)[], storage?: 'local' | 'session') => void;
  hydrate: () => Promise<void>;
  clearPersisted: (keys?: (keyof AppState)[]) => void;
  
  // DevTools
  getSnapshot: () => AppState;
  timeTravel: (snapshot: AppState) => void;
}