// Gestión de favoritos, pantalla de carga y persistencia de la última pista
let updateModalOpen = false;
const LAST_TRACK_KEY = 'seaxmusic_last_track';

function showLoader(message = 'Cargando tu música...') {
  if (window.appState && !window.appState.loaderAllowed && !window.appState.isSwitchingAccount) {
    Logger.debug('⏭️ Loader ignorado: no permitido en este estado');
    return;
  }
  const overlay = document.getElementById('loadingOverlay');
  const statusText = document.getElementById('loadingStatus');
  if (overlay) {
    overlay.style.display = 'flex';
    overlay.classList.remove('fade-out');
  }
  if (statusText) {
    statusText.textContent = message;
  }
}

function updateLoaderStatus(message) {
  const statusText = document.getElementById('loadingStatus');
  if (statusText) {
    statusText.textContent = message;
  }
}

function hideLoader() {
  if (updateModalOpen) {
    Logger.debug('⏳ Loader bloqueado: modal de actualización abierto');
    return;
  }

  const overlay = document.getElementById('loadingOverlay');
  if (overlay) {
    overlay.classList.add('fade-out');
    setTimeout(() => {
      overlay.style.display = 'none';
    }, 500);
  }
}

function checkAllContentLoaded() {
  const state = window.appState;
  if (state.contentLoaded.favorites && state.contentLoaded.history) {
    Logger.debug('✅ Todo el contenido cargado');
    setTimeout(() => hideLoader(), 300);
    if (state.isSwitchingAccount) {
      state.isSwitchingAccount = false;
    }
    state.loaderAllowed = false;
  }
}

async function loadFavoritesFromStorage() {
  const state = window.appState;
  try {
    const userData = localStorage.getItem('seaxmusic_user');
    if (!userData) {
      state.favorites = [];
      state.contentLoaded.favorites = true;
      checkAllContentLoaded();
      window.renderHomeModules?.();
      return;
    }
    if (window.electronAPI && window.electronAPI.getFavorites) {
      state.favorites = await window.electronAPI.getFavorites();
      Logger.debug('💖 Favoritos cargados:', state.favorites.length);
      window.loadFavoritesContent?.();
    }
  } catch (e) {
    console.error('Error cargando favoritos:', e);
    state.favorites = [];
  }
}

async function addToFavorites(video) {
  const state = window.appState;
  if (!state.favorites.some(v => v.videoId === video.videoId)) {
    try {
      if (window.electronAPI && window.electronAPI.addFavorite) {
        const result = await window.electronAPI.addFavorite(video);
        if (result.success) {
          state.favorites = result.favorites;
          window.loadFavoritesContent?.();
          return true;
        }
      }
    } catch (e) {
      console.error('Error agregando favorito:', e);
    }
  }
  return false;
}

async function removeFromFavorites(videoId) {
  const state = window.appState;
  try {
    if (window.electronAPI && window.electronAPI.removeFavorite) {
      const result = await window.electronAPI.removeFavorite(videoId);
      if (result.success) {
        state.favorites = result.favorites;
        window.loadFavoritesContent?.();
        return true;
      }
    }
  } catch (e) {
    console.error('Error eliminando favorito:', e);
  }
  return false;
}

function isFavorite(videoId) {
  return (window.appState.favorites || []).some(v => v.videoId === videoId);
}

function updateLikeButton() {
  const likeBtn = document.getElementById('likeBtn');
  const currentTrack = window.appState.currentTrack || window.musicPlayer?.currentTrack;
  if (!likeBtn || !currentTrack) return;

  const icon = likeBtn.querySelector('i');
  if (isFavorite(currentTrack.videoId)) {
    icon.classList.remove('far');
    icon.classList.add('fas');
    likeBtn.classList.add('liked');
  } else {
    icon.classList.remove('fas');
    icon.classList.add('far');
    likeBtn.classList.remove('liked');
  }
}

function saveCurrentTrack() {
  const state = window.appState;
  if (state.currentTrack?.videoId) {
    try {
      const sm = window.StorageManager;
      const payload = { ...state.currentTrack, savedAt: new Date().toISOString() };
      if (sm) sm.setJSON(sm.KEYS.LAST_TRACK, payload);
      else localStorage.setItem(LAST_TRACK_KEY, JSON.stringify(payload));
      Logger.debug('[PERSIST] 💾 Canción guardada:', state.currentTrack.title);
    } catch (e) {
      console.error('[PERSIST] Error guardando canción:', e);
    }
  }
}

function restoreLastTrack() {
  try {
    const sm = window.StorageManager;
    const saved = sm ? sm.get(sm.KEYS.LAST_TRACK) : localStorage.getItem(LAST_TRACK_KEY);
    if (saved) {
      const track = JSON.parse(saved);
      if (track?.videoId) {
        window.appState.currentTrack = track;

        const trackNameEl = document.getElementById('trackName');
        const trackArtistEl = document.getElementById('trackArtist');
        const trackImageEl = document.getElementById('trackImage');

        if (trackNameEl) trackNameEl.textContent = track.title || 'Sin título';
        if (trackArtistEl) trackArtistEl.textContent = track.artist || 'Artista desconocido';
        if (trackImageEl) trackImageEl.src = track.thumbnail || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;

        updateLikeButton();
        Logger.debug('[PERSIST] 🔄 Canción restaurada (pausada):', track.title);

        if (sm) sm.remove(sm.KEYS.LAST_TRACK);
        else localStorage.removeItem(LAST_TRACK_KEY);
        return true;
      }
    }
  } catch (e) {
    console.error('[PERSIST] Error restaurando canción:', e);
  }
  return false;
}

window.addEventListener('beforeunload', () => {
  saveCurrentTrack();
});

window.showLoader = showLoader;
window.updateLoaderStatus = updateLoaderStatus;
window.hideLoader = hideLoader;
window.checkAllContentLoaded = checkAllContentLoaded;
window.setUpdateModalOpen = (open) => { updateModalOpen = !!open; };
window.loadFavoritesFromStorage = loadFavoritesFromStorage;
window.updateLikeButton = updateLikeButton;
window.saveCurrentTrack = saveCurrentTrack;
window.restoreLastTrack = restoreLastTrack;

window.favoritesManager = {
  isFavorite: (videoId) => {
    if (!videoId) return false;
    const favorites = window.appState.favorites || [];
    return favorites.some(v => v && v.videoId === videoId);
  },
  addFavorite: (video) => addToFavorites(video),
  removeFavorite: (videoId) => removeFromFavorites(videoId),
  toggleFavorite: async (video) => {
    if (!video || !video.videoId) return false;
    if (window.appState.isSwitchingAccount) return false;

    const favorites = window.appState.favorites || [];
    const isCurrentlyFavorite = favorites.some(v => v && v.videoId === video.videoId);

    if (isCurrentlyFavorite) {
      await removeFromFavorites(video.videoId);
      return false;
    }
    await addToFavorites(video);
    return true;
  },
  getFavorites: () => window.appState.favorites || [],
  reload: async () => {
    await loadFavoritesFromStorage();
    return window.appState.favorites || [];
  }
};

if (window.electronAPI?.onFavoritesChanged) {
  window.electronAPI.onFavoritesChanged((favorites) => {
    window.appState.favorites = Array.isArray(favorites) ? favorites : [];
    window.loadFavoritesContent?.();
    updateLikeButton();
    window.libraryManager?.refresh();
  });
}
