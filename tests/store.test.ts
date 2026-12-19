/**
 * Unit tests para el Store centralizado
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createStore, getStore, resetStore } from '../src/renderer/state';
import type { TrackInfo, Store } from '../src/shared/types/store';

// Mock localStorage/sessionStorage para Node
const createStorageMock = () => {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
    get length() { return store.size; },
    key: (index: number) => Array.from(store.keys())[index] ?? null
  };
};

const mockLocalStorage = createStorageMock();
const mockSessionStorage = createStorageMock();

vi.stubGlobal('localStorage', mockLocalStorage);
vi.stubGlobal('sessionStorage', mockSessionStorage);

describe('Centralized Store', () => {
  let store: Store;

  beforeEach(() => {
    resetStore();
    store = createStore();
    // Limpiar localStorage
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    resetStore();
  });

  describe('Inicialización', () => {
    it('crea store con estado inicial correcto', () => {
      const state = store.state;
      expect(state.currentTrack).toBeNull();
      expect(state.queue.playQueue).toEqual([]);
      expect(state.queue.playQueueIndex).toBe(-1);
      expect(state.queue.repeatMode).toBe('off');
      expect(state.queue.shuffleMode).toBe(false);
      expect(state.search.query).toBe('');
      expect(state.search.results).toEqual([]);
      expect(state.ui.currentPage).toBe('home');
      expect(state.youtube.isLoggedIn).toBe(false);
      expect(state.settings.volume).toBe(0.7);
    });

    it('expone signals reactivos', () => {
      expect(store.signals.currentTrack).toBeDefined();
      expect(store.signals.playQueue).toBeDefined();
      expect(store.signals.playQueueIndex).toBeDefined();
      expect(typeof store.signals.currentTrack.subscribe).toBe('function');
    });

    it('expone computed signals', () => {
      expect(store.computed.currentTrackTitle).toBeDefined();
      expect(store.computed.hasNextInQueue).toBeDefined();
      expect(typeof store.computed.currentTrackTitle.subscribe).toBe('function');
    });
  });

  describe('Mutaciones de Current Track', () => {
    it('setCurrentTrack actualiza track y emite evento', () => {
      const track: TrackInfo = {
        videoId: 'abc123',
        title: 'Test Song',
        artist: 'Test Artist',
        channel: 'Test Channel',
        thumbnail: 'https://example.com/thumb.jpg'
      };

      const emitted: TrackInfo[] = [];
      store.on('currentTrackChange', (t) => emitted.push(t!));

      store.setCurrentTrack(track);

      expect(store.state.currentTrack).toEqual(track);
      expect(emitted).toHaveLength(1);
      expect(emitted[0]).toEqual(track);
    });

    it('setCurrentTrack a null limpia track', () => {
      store.setCurrentTrack({ videoId: '1', title: 'T', artist: 'A', channel: 'C' });
      store.setCurrentTrack(null);
      expect(store.state.currentTrack).toBeNull();
    });
  });

  describe('Mutaciones de Queue', () => {
    const track1: TrackInfo = { videoId: '1', title: 'Song 1', artist: 'Artist 1', channel: 'Ch1' };
    const track2: TrackInfo = { videoId: '2', title: 'Song 2', artist: 'Artist 2', channel: 'Ch2' };
    const track3: TrackInfo = { videoId: '3', title: 'Song 3', artist: 'Artist 3', channel: 'Ch3' };

    it('setPlayQueue establece cola completa con índice', () => {
      store.setPlayQueue([track1, track2, track3], 1);
      expect(store.state.queue.playQueue).toEqual([track1, track2, track3]);
      expect(store.state.queue.playQueueIndex).toBe(1);
    });

    it('setPlayQueue clampa índice fuera de rango', () => {
      store.setPlayQueue([track1], 5);
      expect(store.state.queue.playQueueIndex).toBe(0);
      store.setPlayQueue([track1, track2], -1);
      expect(store.state.queue.playQueueIndex).toBe(-1);
    });

    it('setPlayQueueIndex actualiza índice', () => {
      store.setPlayQueue([track1, track2, track3]);
      store.setPlayQueueIndex(2);
      expect(store.state.queue.playQueueIndex).toBe(2);
    });

    it('pushToQueue añade al final', () => {
      store.setPlayQueue([track1]);
      store.pushToQueue(track2);
      expect(store.state.queue.playQueue).toEqual([track1, track2]);
    });

    it('removeFromQueue elimina y ajusta índice', () => {
      store.setPlayQueue([track1, track2, track3], 1);
      store.removeFromQueue(0); // elimina track1
      expect(store.state.queue.playQueue).toEqual([track2, track3]);
      expect(store.state.queue.playQueueIndex).toBe(0); // ajustado de 1 a 0
    });

    it('removeFromQueue mantiene índice si elimina después', () => {
      store.setPlayQueue([track1, track2, track3], 0);
      store.removeFromQueue(2); // elimina track3
      expect(store.state.queue.playQueueIndex).toBe(0);
    });

    it('moveInQueue mueve elementos y actualiza índice', () => {
      store.setPlayQueue([track1, track2, track3], 0);
      store.moveInQueue(0, 2); // mueve track1 al final
      expect(store.state.queue.playQueue).toEqual([track2, track3, track1]);
      expect(store.state.queue.playQueueIndex).toBe(2); // track1 movido a índice 2
    });

    it('clearQueue vacía la cola', () => {
      store.setPlayQueue([track1, track2]);
      store.clearQueue();
      expect(store.state.queue.playQueue).toEqual([]);
      expect(store.state.queue.playQueueIndex).toBe(-1);
    });

    it('setRepeatMode actualiza modo', () => {
      store.setRepeatMode('all');
      expect(store.state.queue.repeatMode).toBe('all');
      store.setRepeatMode('one');
      expect(store.state.queue.repeatMode).toBe('one');
    });

    it('setShuffleMode actualiza modo', () => {
      store.setShuffleMode(true);
      expect(store.state.queue.shuffleMode).toBe(true);
      store.setShuffleMode(false);
      expect(store.state.queue.shuffleMode).toBe(false);
    });
  });

  describe('Mutaciones de Search', () => {
    const results = [
      { videoId: '1', title: 'Song 1', channel: 'Ch1', thumbnail: 't1.jpg' },
      { videoId: '2', title: 'Song 2', channel: 'Ch2', thumbnail: 't2.jpg' }
    ];

    it('setSearchResults establece resultados', () => {
      store.setSearchResults(results, 'test query');
      expect(store.state.search.currentResults).toEqual(results);
      expect(store.state.search.query).toBe('test query');
      expect(store.state.search.isLoading).toBe(false);
    });

    it('appendSearchResults añade resultados', () => {
      store.setSearchResults([results[0]]);
      store.appendSearchResults([results[1]]);
      expect(store.state.search.currentResults).toHaveLength(2);
    });

    it('setSearchLoading actualiza estado de carga', () => {
      store.setSearchLoading(true);
      expect(store.state.search.isLoading).toBe(true);
      store.setSearchLoading(false);
      expect(store.state.search.isLoading).toBe(false);
    });
  });

  describe('Mutaciones de YouTube', () => {
    it('setNextVideoInfo actualiza nextVideoInfo', () => {
      const info: TrackInfo = { videoId: 'next1', title: 'Next', artist: 'A', channel: 'C' };
      store.setNextVideoInfo(info);
      expect(store.state.youtube.nextVideoInfo).toEqual(info);
    });

    it('setPrevVideoInfo actualiza prevVideoInfo', () => {
      const info: TrackInfo = { videoId: 'prev1', title: 'Prev', artist: 'A', channel: 'C' };
      store.setPrevVideoInfo(info);
      expect(store.state.youtube.prevVideoInfo).toEqual(info);
    });

    it('setYouTubeLogin actualiza login y usuario', () => {
      store.setYouTubeLogin(true, { name: 'User', avatar: 'avatar.jpg' });
      expect(store.state.youtube.isLoggedIn).toBe(true);
      expect(store.state.youtube.user).toEqual({ name: 'User', avatar: 'avatar.jpg' });
    });
  });

  describe('Mutaciones de UI', () => {
    it('setCurrentPage actualiza página', () => {
      store.setCurrentPage('search');
      expect(store.state.ui.currentPage).toBe('search');
    });

    it('setFullscreen actualiza fullscreen', () => {
      store.setFullscreen(true);
      expect(store.state.ui.isFullscreen).toBe(true);
    });

    it('addToast añade toast y devuelve id', () => {
      const id = store.addToast({ type: 'info', message: 'Test' });
      expect(typeof id).toBe('string');
      expect(store.state.ui.toastQueue).toHaveLength(1);
    });

    it('removeToast elimina toast y emite evento', () => {
      const id = store.addToast({ type: 'info', message: 'Test' });
      const emitted: string[] = [];
      store.on('toastRemove', (tid) => emitted.push(tid));
      
      store.removeToast(id);
      expect(store.state.ui.toastQueue).toHaveLength(0);
      expect(emitted).toContain(id);
    });

    it('setLoader actualiza loader', () => {
      store.setLoader(true, 'Cargando...');
      expect(store.state.ui.loaderVisible).toBe(true);
      expect(store.state.ui.loaderStatus).toBe('Cargando...');
    });
  });

  describe('Mutaciones de Settings', () => {
    it('setSetting actualiza setting individual', () => {
      store.setSetting('volume', 0.5);
      expect(store.state.settings.volume).toBe(0.5);
      store.setSetting('eqEnabled', false);
      expect(store.state.settings.eqEnabled).toBe(false);
    });

    it('setSetting emite settingChange con key y value', () => {
      const emitted: { key: string; value: any }[] = [];
      store.on('settingChange', (e) => emitted.push(e));
      
      store.setSetting('volume', 0.3);
      expect(emitted).toContainEqual({ key: 'volume', value: 0.3 });
    });
  });

  describe('History y Favorites', () => {
    const track: TrackInfo = { videoId: 'h1', title: 'Hist', artist: 'A', channel: 'C' };

    it('addToHistory añade al inicio y elimina duplicados', () => {
      store.addToHistory(track);
      store.addToHistory({ ...track, videoId: 'h2' });
      store.addToHistory(track); // duplicado
      expect(store.state.recentHistory).toHaveLength(2);
      expect(store.state.recentHistory[0].videoId).toBe('h1');
    });

    it('addFavorite añade si no existe', () => {
      store.addFavorite(track);
      expect(store.state.favorites).toHaveLength(1);
      store.addFavorite(track); // duplicado
      expect(store.state.favorites).toHaveLength(1);
    });

    it('removeFavorite elimina por videoId', () => {
      store.addFavorite(track);
      store.removeFavorite('h1');
      expect(store.state.favorites).toHaveLength(0);
    });
  });

  describe('Event Bus', () => {
    it('on/off suscribe y desuscribe', () => {
      const handler = vi.fn();
      const sub = store.on('currentTrackChange', handler);
      store.setCurrentTrack({ videoId: '1', title: 'T', artist: 'A', channel: 'C' });
      expect(handler).toHaveBeenCalledTimes(1);
      
      sub.unsubscribe();
      store.setCurrentTrack({ videoId: '2', title: 'T2', artist: 'A', channel: 'C' });
      expect(handler).toHaveBeenCalledTimes(1); // no llamado de nuevo
    });

    it('emit llama a todos los suscriptores', () => {
      const h1 = vi.fn();
      const h2 = vi.fn();
      store.on('currentTrackChange', h1);
      store.on('currentTrackChange', h2);
      store.setCurrentTrack({ videoId: '1', title: 'T', artist: 'A', channel: 'C' });
      expect(h1).toHaveBeenCalled();
      expect(h2).toHaveBeenCalled();
    });
  });

  describe('Persistencia', () => {
    it('persist guarda claves especificadas en localStorage', () => {
      store.setSetting('volume', 0.8);
      store.persist(['settings', 'queue'], 'local');
      
      // Esperar debounce
      return new Promise<void>(resolve => setTimeout(() => {
        const saved = JSON.parse(localStorage.getItem('seax:state') || '{}');
        expect(saved.settings.volume).toBe(0.8);
        resolve();
      }, 600));
    });

    it('hydrate restaura estado guardado', async () => {
      const initialState = {
        settings: { ...store.state.settings, volume: 0.3 },
        queue: { playQueue: [], playQueueIndex: -1, repeatMode: 'off', shuffleMode: false }
      };
      localStorage.setItem('seax:state', JSON.stringify(initialState));
      
      resetStore();
      store = createStore();
      await store.hydrate();
      
      expect(store.state.settings.volume).toBe(0.3);
    });
  });

  describe('DevTools', () => {
    it('getSnapshot devuelve copia profunda', () => {
      store.setCurrentTrack({ videoId: '1', title: 'T', artist: 'A', channel: 'C' });
      const snap = store.getSnapshot();
      snap.currentTrack = { videoId: '2', title: 'T2', artist: 'A2', channel: 'C2' };
      expect(store.state.currentTrack?.videoId).toBe('1'); // original no mutado
    });

    it('timeTravel restaura snapshot', () => {
      store.setCurrentTrack({ videoId: '1', title: 'T', artist: 'A', channel: 'C' });
      const snap = store.getSnapshot();
      store.setCurrentTrack({ videoId: '2', title: 'T2', artist: 'A2', channel: 'C2' });
      store.timeTravel(snap);
      expect(store.state.currentTrack?.videoId).toBe('1');
    });
  });

  describe('Computed Signals', () => {
    it('currentTrackTitle refleja título actual', () => {
      expect(store.computed.currentTrackTitle.value).toBe('');
      store.setCurrentTrack({ videoId: '1', title: 'My Song', artist: 'A', channel: 'C' });
      expect(store.computed.currentTrackTitle.value).toBe('My Song');
    });

    it('hasNextInQueue detecta si hay siguiente', () => {
      store.setPlayQueue([
        { videoId: '1', title: 'T1', artist: 'A', channel: 'C' },
        { videoId: '2', title: 'T2', artist: 'A', channel: 'C' }
      ], 0);
      expect(store.computed.hasNextInQueue.value).toBe(true);
      store.setPlayQueueIndex(1);
      expect(store.computed.hasNextInQueue.value).toBe(false);
    });

    it('queueLength refleja longitud de cola', () => {
      expect(store.computed.queueLength.value).toBe(0);
      store.setPlayQueue([
        { videoId: '1', title: 'T1', artist: 'A', channel: 'C' }
      ]);
      expect(store.computed.queueLength.value).toBe(1);
    });
  });

  describe('Signals Reactivity', () => {
    it('signal.subscribe notifica cambios', () => {
      const values: (TrackInfo | null)[] = [];
      store.signals.currentTrack.subscribe(v => values.push(v));
      
      store.setCurrentTrack({ videoId: '1', title: 'T', artist: 'A', channel: 'C' });
      expect(values).toHaveLength(2); // initial null + new value
      expect(values[1]?.videoId).toBe('1');
    });

    it('signal.peek devuelve valor actual sin suscribir', () => {
      store.setCurrentTrack({ videoId: '1', title: 'T', artist: 'A', channel: 'C' });
      expect(store.signals.currentTrack.peek()?.videoId).toBe('1');
    });
  });
});