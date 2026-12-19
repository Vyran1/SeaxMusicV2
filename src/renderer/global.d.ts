// Declaraciones de tipos globales para el renderer

interface Window {
  // Estado global (compatibilidad)
  appState: any;
  
  // Configuración
  DJ_CONFIG: any;
  APP_TIMINGS: any;
  
  // Servicios
  StorageManager: any;
  RecommendationEngine: any;
  RecommendationRadio: any;
  djEngine: any;
  
  // Electron API
  electronAPI: any;
  
  // Módulos principales
  musicPlayer: any;
  nowPlayingManager: any;
  searchManager: any;
  playlistManager: any;
  favoritesManager: any;
  userManager: any;
  libraryManager: any;
  configManager: any;
  devManager: any;
  
  // Utilidades
  Logger: any;
  uiUtils: any;
  
  // Funciones globales
  setPlayQueue: (tracks: any[], startIndex?: number) => void;
  playNextInQueue: () => boolean;
  playPrevInQueue: () => boolean;
  playAutomaticRadioNext: () => Promise<boolean>;
  prepareAutomaticRadioNext: () => void;
  clearPlayQueue: () => void;
  addToQueue: (track: any) => void;
  updateTrackInfo: (track: any, direction: string) => void;
  invalidateDjPreload: () => void;
  runDjCrossfadeToNext: (track: any, fadeMs: number) => void;
  runDjMixTransition: (playFn: () => void) => void;
  ensureDjPreloadForCurrent: () => void;
  djMixImmediateSwap: (track: any) => Promise<boolean>;
  dispatchQueueTrack: (track: any, direction: string) => void;
  
  // Notificaciones
  showNotification: (message: string, type: string) => void;
  updateSmartBanner: () => void;
  updateLoaderStatus: (status: string) => void;
  hideLoader: () => void;
  setUpdateModalOpen: (open: boolean) => void;
  
  // Loading
  restoreLastTrack: () => void;
  loadFavoritesFromStorage: () => void;
  wireHomeActions: () => void;
  loadRecentlyPlayed: (force?: boolean) => void;
  checkInitialSession: () => void;
  scheduleMarqueeRefresh: () => void;
  updateLikeButton: () => void;
  fetchYTNextVideoInfo: (videoId: string) => Promise<void>;
  
  // Store (nuevo)
  store: any;
}