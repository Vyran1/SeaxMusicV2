/**
 * Store centralizado - Punto de entrada público
 */

export { createStore, getStore, resetStore } from './store';
export { initCompatLayer, compatAPI } from './compat';
export type {
  AppState,
  TrackInfo,
  SearchResult,
  QueueState,
  DJMixState,
  UIState,
  YouTubeState,
  SettingsState,
  PlaylistInfo,
  ToastMessage,
  StateEventMap,
  StateEventKey,
  StateEventPayload,
  StoreSubscriber,
  StoreSubscription,
  Signal,
  Computed,
  Store
} from '../../shared/types/store';