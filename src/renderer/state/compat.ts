/**
 * Capa de compatibilidad: expone el store como window.appState
 * Permite migración gradual sin romper código existente
 */

import { getStore } from './index';
import type { AppState, TrackInfo } from '../../shared/types/store';

let _compatProxy: any = null;

function createCompatProxy(): any {
  const store = getStore();
  const state = store.state;
  
  // Handler para el Proxy que sincroniza con el store
  const handler: ProxyHandler<AppState> = {
    get(target: AppState, prop: string | symbol) {
      // Acceso directo al estado del store
      if (prop in target) {
        return (target as any)[prop];
      }
      // Métodos de compatibilidad
      return undefined;
    },
    set(target: AppState, prop: string | symbol, value: any) {
      // Interceptar escrituras y redirigir al store
      switch (prop) {
        case 'currentTrack':
          store.setCurrentTrack(value);
          return true;
        case 'playQueue':
          if (Array.isArray(value)) {
            store.setPlayQueue(value);
          }
          return true;
        case 'playQueueIndex':
          if (typeof value === 'number') {
            store.setPlayQueueIndex(value);
          }
          return true;
        case 'recentHistory':
          if (Array.isArray(value)) {
            // Sobrescribir historial completo
            store.patch({ recentHistory: value } as Partial<AppState>);
          }
          return true;
        case 'favorites':
          if (Array.isArray(value)) {
            store.setFavorites(value);
          }
          return true;
        case 'djMixEnabled':
          store.setDJMixState({ enabled: !!value });
          return true;
        case 'djMixInProgress':
          store.setDJMixState({ inProgress: !!value });
          return true;
        case 'djMixNextTrack':
          store.setDJMixState({ nextTrack: value });
          return true;
        case 'djMixTriggeredFor':
        case 'djMixPreloadedFor':
        case 'djMixInactiveStartedFor':
          // Estos son internos del DJ Mix, guardarlos en patch
          store.patch({ [prop]: value } as Partial<AppState>);
          return true;
        case 'originalPlayQueue':
          store.patch({ queue: { ...store.state.queue, originalPlayQueue: value } } as Partial<AppState>);
          return true;
        case 'nextVideoInfo':
          store.setNextVideoInfo(value);
          return true;
        case 'prevVideoInfo':
          store.setPrevVideoInfo(value);
          return true;
        case 'isLoggedIn':
        case 'youtubeUser':
          store.patch({ youtube: { ...store.state.youtube, [prop]: value } } as Partial<AppState>);
          return true;
        default:
          // Para otras propiedades, usar patch genérico
          store.patch({ [prop]: value } as Partial<AppState>);
          return true;
      }
    },
    deleteProperty(target: AppState, prop: string | symbol) {
      return false; // No permitir borrado
    }
  };

  // Crear proxy reactivo que siempre refleja el estado actual del store
  const proxy = new Proxy(state, handler);
  
  // Suscribirse a cambios del store para que el proxy se actualice
  // (El proxy ya accede a store.state directamente, así que siempre está actualizado)
  
  return proxy;
}

export function initCompatLayer(): void {
  if (typeof window === 'undefined') return;
  
  // Inicializar store si no existe
  try {
    getStore();
  } catch {
    // Store no inicializado aún, se hará en app.js
  }
  
  _compatProxy = createCompatProxy();
  window.appState = _compatProxy;
  
  console.log('[Compat] window.appState compatibility layer initialized');
}

export function getCompatProxy(): any {
  return _compatProxy;
}

// Helper para migración gradual: funciones que redirigen al store
export const compatAPI = {
  setPlayQueue: (tracks: TrackInfo[], startIndex = 0) => {
    const store = getStore();
    store.setPlayQueue(tracks, startIndex);
  },
  
  playNextInQueue: () => {
    const store = getStore();
    const { playQueue, playQueueIndex, repeatMode } = store.state.queue;
    const nextIndex = playQueueIndex + 1;
    
    if (nextIndex >= playQueue.length) {
      if (repeatMode === 'all') {
        store.setPlayQueueIndex(0);
      } else {
        return false;
      }
    } else {
      store.setPlayQueueIndex(nextIndex);
    }
    
    const track = store.state.queue.playQueue[store.state.queue.playQueueIndex];
    if (track) {
      // Emitir evento para que dispatchQueueTrack se entere
      window.dispatchEvent(new CustomEvent('queue-track-change', { detail: { track, direction: 'next' } }));
    }
    return true;
  },
  
  playPrevInQueue: () => {
    const store = getStore();
    const { playQueue, playQueueIndex, repeatMode } = store.state.queue;
    const prevIndex = playQueueIndex - 1;
    
    if (prevIndex < 0) {
      if (repeatMode === 'all') {
        store.setPlayQueueIndex(playQueue.length - 1);
      } else {
        store.setPlayQueueIndex(0);
        return false;
      }
    } else {
      store.setPlayQueueIndex(prevIndex);
    }
    
    const track = store.state.queue.playQueue[store.state.queue.playQueueIndex];
    if (track) {
      window.dispatchEvent(new CustomEvent('queue-track-change', { detail: { track, direction: 'prev' } }));
    }
    return true;
  },
  
  clearPlayQueue: () => {
    const store = getStore();
    store.clearQueue();
  },
  
  addToQueue: (track: TrackInfo) => {
    const store = getStore();
    if (!track?.videoId) return;
    if (store.state.queue.playQueue.some(t => t.videoId === track.videoId)) return;
    store.pushToQueue(track);
  },
  
  getAutomaticRadioRecommendations: (currentTrack: TrackInfo) => {
    // Mantener implementación existente en queueManager.js
    return window.RecommendationRadio?.getRecommendations({
      currentTrack,
      recentHistory: getStore().state.recentHistory || [],
      favorites: getStore().state.favorites || [],
      listenHistory: window.djEngine?.listenHistory || [],
      search: (query: string) => window.electronAPI?.searchYouTube(query),
      limit: 12
    }) || Promise.resolve([]);
  }
};