// UI interaction logic

// ===== SISTEMA DE NAVEGACIÓN CON HISTORIAL =====
const navigationHistory = {
  history: ['home'],  // Stack de páginas visitadas
  currentIndex: 0,    // Índice actual en el historial
  
  // Navegar a una nueva página
  navigateTo(page) {
    // Si estamos en medio del historial, eliminar las páginas adelante
    if (this.currentIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.currentIndex + 1);
    }
    // No agregar si ya estamos en esa página
    if (this.history[this.currentIndex] !== page) {
      this.history.push(page);
      this.currentIndex = this.history.length - 1;
    }
    this.updateButtons();
    Logger.debug('[NAV] Historial:', this.history, 'Índice:', this.currentIndex);
  },
  
  // Ir atrás
  goBack() {
    if (this.currentIndex > 0) {
      this.currentIndex--;
      const page = this.history[this.currentIndex];
      this.loadPage(page, false);
      this.updateButtons();
    }
  },
  
  // Ir adelante
  goForward() {
    if (this.currentIndex < this.history.length - 1) {
      this.currentIndex++;
      const page = this.history[this.currentIndex];
      this.loadPage(page, false);
      this.updateButtons();
    }
  },
  
  // Cargar una página sin agregar al historial
  loadPage(page, addToHistory = true) {
    Logger.debug('[NAV] Cargando página:', page);
    
    if (page === 'home') {
      showHomePage(addToHistory);
    } else if (page === 'library') {
      if (window.libraryManager) {
        window.libraryManager.showLibrary(addToHistory);
      }
    } else if (page === 'playlists') {
      if (window.libraryManager) {
        window.libraryManager.showPlaylistsSection(addToHistory);
      }
    } else if (page === 'search') {
      if (window.searchManager) {
        window.searchManager.showSearchPage(addToHistory);
      }
    } else if (page === 'dev') {
      if (window.devManager) {
        window.devManager.showDevPage(addToHistory);
      }
    } else if (page === 'config') {
      if (window.configManager) {
        window.configManager.showConfigPage(addToHistory);
      }
    }
  },
  
  // Actualizar estado de los botones
  updateButtons() {
    const backBtn = document.getElementById('backBtn');
    const forwardBtn = document.getElementById('forwardBtn');
    
    if (backBtn) {
      backBtn.disabled = this.currentIndex <= 0;
      backBtn.style.opacity = this.currentIndex <= 0 ? '0.3' : '1';
    }
    if (forwardBtn) {
      forwardBtn.disabled = this.currentIndex >= this.history.length - 1;
      forwardBtn.style.opacity = this.currentIndex >= this.history.length - 1 ? '0.3' : '1';
    }
  }
};

// Exponer globalmente
window.navigationHistory = navigationHistory;

// Event listeners para botones de navegación
document.getElementById('backBtn').addEventListener('click', () => {
  Logger.debug('[NAV] Back button clicked');
  navigationHistory.goBack();
});

document.getElementById('forwardBtn').addEventListener('click', () => {
  Logger.debug('[NAV] Forward button clicked');
  navigationHistory.goForward();
});

// Actualizar botones al inicio
navigationHistory.updateButtons();

// ===== MARQUEE DE TITULOS EN HOVER =====
const MARQUEE_SELECTORS = [
  '.track-name',
  '.playlist-track-title',
  '.mini-current .mini-title',
  '.nowplaying-title',
  '.card-title',
  '.library-card-title',
  '.chart-title',
  '.carousel-item-title'
];

function shouldMarquee(el) {
  if (!el) return false;
  if (!el.textContent || !el.textContent.trim()) return false;
  // Medir overflow solo cuando no hay wrapper aplicado
  return el.scrollWidth > el.clientWidth + 4;
}

function applyMarquee(el) {
  if (el.dataset.marqueeApplied === '1') return;
  const text = (el.textContent || '').trim();
  if (!text) return;

  el.dataset.marqueeText = text;
  el.textContent = '';

  const track = document.createElement('span');
  track.className = 'marquee-track';

  const spanA = document.createElement('span');
  spanA.className = 'marquee-text';
  spanA.textContent = text;

  const spanB = document.createElement('span');
  spanB.className = 'marquee-text';
  spanB.textContent = text;

  track.appendChild(spanA);
  track.appendChild(spanB);
  el.appendChild(track);

  el.classList.add('marquee-hover');
  el.classList.add('marquee-auto');
  el.dataset.marqueeApplied = '1';
}

function removeMarquee(el) {
  if (el.dataset.marqueeApplied !== '1') return;
  const hasTrack = !!el.querySelector('.marquee-track');
  const currentText = (el.textContent || '').trim();
  const text = hasTrack ? (el.dataset.marqueeText || '') : (currentText || (el.dataset.marqueeText || ''));
  el.textContent = text;
  el.classList.remove('marquee-hover');
  el.classList.remove('marquee-auto');
  delete el.dataset.marqueeApplied;
  el.dataset.marqueeText = text;
}

function refreshMarquee(root = document) {
  const selector = MARQUEE_SELECTORS.join(',');
  root.querySelectorAll(selector).forEach(el => {
    if (el.dataset.marqueeApplied === '1') {
      const track = el.querySelector('.marquee-track');
      // Si el contenido fue reemplazado (sin track), resetear
      if (!track) {
        removeMarquee(el);
      } else {
        // Si ya no desborda, quitar marquee
        if (track.scrollWidth <= el.clientWidth + 4) {
          removeMarquee(el);
        }
      }
    }

    if (el.dataset.marqueeApplied !== '1' && shouldMarquee(el)) {
      applyMarquee(el);
    }
  });
}

let marqueeRaf = null;
function scheduleMarqueeRefresh() {
  if (marqueeRaf) cancelAnimationFrame(marqueeRaf);
  marqueeRaf = requestAnimationFrame(() => refreshMarquee());
}

// Initial + reactive updates
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', scheduleMarqueeRefresh);
} else {
  scheduleMarqueeRefresh();
}

window.addEventListener('resize', scheduleMarqueeRefresh);

const marqueeObserverTarget = document.body || document.documentElement;
if (marqueeObserverTarget) {
  const marqueeObserver = new MutationObserver(() => {
    scheduleMarqueeRefresh();
  });
  marqueeObserver.observe(marqueeObserverTarget, {
    childList: true,
    subtree: true,
    characterData: true
  });
}

// Exponer para actualizaciones inmediatas desde otros módulos
window.refreshMarquee = refreshMarquee;
window.scheduleMarqueeRefresh = scheduleMarqueeRefresh;

// ⭐ Función global para mostrar la página de inicio con banner
function showHomePage(addToHistory = true) {
  Logger.debug('[NAV] Mostrando página de inicio');
  
  // Agregar al historial de navegación
  if (addToHistory && window.navigationHistory) {
    window.navigationHistory.navigateTo('home');
  }
  
  // Marcar Inicio como activo
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.remove('active');
    if (item.textContent.includes('Inicio')) {
      item.classList.add('active');
    }
  });
  
  // ⭐ NO limpiar cola de reproducción al navegar - la música debe seguir reproduciendo
  // La cola solo se limpia cuando el usuario inicia una nueva reproducción
  
  // Marcar biblioteca como no activa
  if (window.libraryManager) {
    window.libraryManager.isLibraryActive = false;
  }
  
  // Restaurar contenido de inicio con banner
  const contentArea = document.querySelector('.content-area');
  if (contentArea) {
    // Obtener nombre del usuario
    const userName = document.getElementById('userName')?.textContent || 'Usuario';
    const greeting = getGreeting();
    
    contentArea.innerHTML = `
      <div class="home-hero">
        <div class="home-hero-bg"></div>
        <div class="home-hero-content">
          <div class="hero-mark">
            <span class="hero-chip">Seax Vibes</span>
            <div class="hero-icon"><i class="fas fa-wave-square"></i></div>
          </div>
          <div class="home-hero-text">
            <span class="home-hero-greeting" id="homeGreeting">${greeting}</span>
            <h1 class="home-hero-title" id="homeBannerName">${window.escapeHtml(userName)}</h1>
            <p class="home-hero-subtitle">Tu mundo musical, curado para este momento.</p>
          </div>
          <div class="home-hero-actions">
            <button class="hero-btn primary" id="heroPlayMix"><i class="fas fa-play"></i> Reproducir Seax Vibes</button>
            <button class="hero-btn ghost" id="heroExplore"><i class="fas fa-compass"></i> Explorar</button>
          </div>
        </div>
        <div class="home-hero-panel" id="heroResumeCard">
          <div class="hero-resume-cover">
            <img id="heroResumeCover" src="./assets/img/icon.png" alt="">
          </div>
          <div class="hero-resume-info">
            <span class="hero-resume-label">Reanudar</span>
            <h3 id="heroResumeTitle">Sin reproducción</h3>
            <p id="heroResumeArtist">Pon algo para empezar</p>
          </div>
          <button class="hero-resume-btn" id="heroResumeBtn" aria-label="Reanudar reproducción">
            <i class="fas fa-play"></i>
          </button>
        </div>
      </div>

      <section class="home-row top-artists-section" id="topArtistsSection" style="display: none;">
        <div class="home-row-header">
          <div>
            <h2>Tus Artistas Favoritos</h2>
            <span>Los que más suenan en tu reproductor</span>
          </div>
        </div>
        <div class="top-artists-row-container">
          <div class="top-artists-row" id="topArtistsRow"></div>
        </div>
      </section>

      <section class="home-row">
        <div class="home-row-header">
          <div>
            <h2>Para ti</h2>
            <span>Accesos dinámicos</span>
          </div>
        </div>
        <div class="home-action-cards" id="homeActionCards"></div>
      </section>

      <section class="home-row">
        <div class="home-row-header">
          <div>
            <h2>Seax Vibes</h2>
            <span>Mix automático según tu historial</span>
          </div>
        </div>
        <div class="card-grid vibes-grid" id="seaxVibesGrid"></div>
      </section>

      <section class="home-row dj-section">
        <div class="home-row-header">
          <div>
            <h2><i class="fas fa-headphones-alt"></i> DJ Seax</h2>
            <span>Playlists creadas especialmente para ti</span>
          </div>
          <button class="dj-publish-btn" id="djPublishBtn" title="Publicar en Comunidad">
            <i class="fas fa-share"></i> Publicar
          </button>
        </div>
        <div class="dj-playlists-grid" id="djPlaylistsGrid"></div>
      </section>

      <section class="home-row home-moments">
        <div class="home-row-header">
          <div>
            <h2>Momentos</h2>
            <span id="momentsSubtitle">Elige un mood para esta hora</span>
          </div>
        </div>
        <div class="moments-grid" id="momentsGrid"></div>
      </section>

      <section class="home-row">
        <div class="home-row-header">
          <div>
            <h2>Tus Playlists</h2>
            <span>Tus listas personalizadas</span>
          </div>
        </div>
        <div class="card-grid" id="userPlaylistGrid"></div>
      </section>

      <section class="home-row recently-played">
        <div class="home-row-header">
          <div>
            <h2>Reproducidos recientemente</h2>
            <span>Tu rastro musical</span>
          </div>
        </div>
        <div class="card-grid" id="recentGrid"></div>
      </section>
    `;
    
    if (window.wireHomeActions) {
      window.wireHomeActions();
    }
    
    // Recargar contenido
    if (window.loadFavoritesContent) {
      window.loadFavoritesContent();
    }
    if (window.loadRecentlyPlayed) {
      window.loadRecentlyPlayed();
    }
    if (window.renderHomeModules) {
      window.renderHomeModules();
    }
    if (window.renderDJPlaylists) {
      setTimeout(() => window.renderDJPlaylists(), 200);
    }
  }
}

// ⭐ Obtener saludo según la hora
function getGreeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return '☀️ Buenos días,';
  } else if (hour >= 12 && hour < 19) {
    return '🌤️ Buenas tardes,';
  } else {
    return '🌙 Buenas noches,';
  }
}

// Exponer globalmente
window.showHomePage = showHomePage;
window.getGreeting = getGreeting;

// Sidebar navigation
function initSidebarToggle() {
  const sidebar = document.querySelector('.sidebar');
  const toggle = document.getElementById('sidebarToggle');
  if (!sidebar || !toggle) return;

  const setState = (collapsed) => {
    sidebar.classList.toggle('collapsed', collapsed);
    toggle.innerHTML = `<i class="fas ${collapsed ? 'fa-indent' : 'fa-outdent'}"></i>`;
    toggle.title = collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral';
    toggle.setAttribute('aria-label', collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral');
  };

  const savedCollapsed = localStorage.getItem('sidebarCollapsed') === 'true';
  setState(savedCollapsed);

  toggle.addEventListener('click', () => {
    const collapsed = !sidebar.classList.contains('collapsed');
    setState(collapsed);
    localStorage.setItem('sidebarCollapsed', collapsed);
  });
}

function initHeaderQuickSearch() {
  const quickSearch = document.getElementById('headerQuickSearch');
  if (!quickSearch) return;

  quickSearch.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const query = quickSearch.value.trim();
    if (!query) return;
    if (window.searchManager) {
      window.searchManager.showSearchPage(true).then(() => {
        if (window.searchManager.searchInput) {
          window.searchManager.searchInput.value = query;
        }
        window.searchManager.performSearch(query);
      });
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      quickSearch.focus();
      quickSearch.select();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initSidebarToggle();
  initHeaderQuickSearch();
});

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    
    const navText = item.textContent.trim();
    
    // Si es "Tu Biblioteca", dejar que libraryManager lo maneje
    if (navText.includes('Tu Biblioteca')) {
      return; // libraryManager.js ya tiene su propio listener
    }
    
    // Si es "Playlists", dejar que libraryManager lo maneje
    if (navText.includes('Playlists')) {
      return;
    }
    
    // Si es "Inicio", mostrar la página de inicio
    if (navText.includes('Inicio')) {
      showHomePage();
      return;
    }
    
    // Si es "Buscar", ya tiene su propio comportamiento
    if (navText.includes('Buscar')) {
      // searchManager lo maneja
      return;
    }
    
    // Remove active class from all items
    document.querySelectorAll('.nav-item').forEach(nav => {
      nav.classList.remove('active');
    });
    
    // Add active class to clicked item
    item.classList.add('active');
    
    Logger.debug('Navigate to:', navText);
  });
});

// Create music card element
function createMusicCard(item) {
  const card = document.createElement('div');
  card.className = 'music-card';
  card.style.cssText = `
    background-color: var(--bg-secondary);
    border-radius: 8px;
    padding: 16px;
    cursor: pointer;
    transition: all 0.2s;
  `;
  const bgImage = item.image || './assets/img/icon.png';
  card.style.setProperty('--card-bg', `url('${bgImage}')`);
  
  card.addEventListener('mouseenter', () => {
    card.style.backgroundColor = 'var(--bg-tertiary)';
  });
  
  card.addEventListener('mouseleave', () => {
    card.style.backgroundColor = 'var(--bg-secondary)';
  });
  
  const image = document.createElement('div');
  image.style.cssText = `
    width: 100%;
    aspect-ratio: 1;
    background-color: var(--bg-tertiary);
    border-radius: 4px;
    margin-bottom: 12px;
    background-image: url('${item.image}');
    background-size: cover;
    background-position: center;
  `;
  
  const title = document.createElement('div');
  title.textContent = item.title;
  title.style.cssText = `
    font-size: 14px;
    font-weight: 600;
    margin-bottom: 4px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `;
  
  const subtitle = document.createElement('div');
  subtitle.textContent = item.subtitle || item.type;
  subtitle.style.cssText = `
    font-size: 12px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `;
  
  card.appendChild(image);
  card.appendChild(title);
  card.appendChild(subtitle);
  
  return card;
}

// Add playlist to sidebar
function addPlaylistToSidebar(playlist) {
  const playlistList = document.querySelector('.playlist-list');
  
  const item = document.createElement('div');
  item.className = 'playlist-item';
  item.style.cssText = `
    padding: 8px 12px;
    color: var(--text-secondary);
    cursor: pointer;
    border-radius: 4px;
    font-size: 14px;
    transition: all 0.2s;
  `;
  
  item.textContent = playlist.name;
  
  item.addEventListener('mouseenter', () => {
    item.style.backgroundColor = 'var(--bg-tertiary)';
    item.style.color = 'var(--text-primary)';
  });
  
  item.addEventListener('mouseleave', () => {
    item.style.backgroundColor = 'transparent';
    item.style.color = 'var(--text-secondary)';
  });
  
  item.addEventListener('click', () => {
    Logger.debug('Open playlist:', playlist.name);
    // TODO: Load playlist content
  });
  
  playlistList.appendChild(item);
}

// Show notification
function showNotification(message, type = 'info') {
  document.querySelectorAll('.seax-notification-toast').forEach((el) => el.remove());

  const notification = document.createElement('div');
  notification.className = `seax-notification-toast${type === 'error' ? ' error' : ''}`;
  notification.textContent = message;
  document.body.appendChild(notification);

  setTimeout(() => {
    notification.style.opacity = '0';
    notification.style.transform = 'translateY(8px)';
    notification.style.transition = 'opacity 180ms ease, transform 180ms ease';
    setTimeout(() => {
      notification.remove();
    }, 200);
  }, 3000);
}

// Add CSS animations
const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from {
      transform: translateX(100%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
  
  @keyframes slideOut {
    from {
      transform: translateX(0);
      opacity: 1;
    }
    to {
      transform: translateX(100%);
      opacity: 0;
    }
  }
`;
document.head.appendChild(style);

// Export utility functions
window.uiUtils = {
  createMusicCard,
  addPlaylistToSidebar,
  showNotification
};

// ===== MODAL DE CONFIRMACIÓN ESTILO WINDOWS 11 =====
let activeConfirmResolve = null;

window.showConfirmModal = function showConfirmModal(options = {}) {
  const modal = document.getElementById('confirmModal');
  if (!modal) {
    return Promise.resolve(window.confirm(options.message || '¿Confirmar acción?'));
  }

  if (typeof activeConfirmResolve === 'function') {
    activeConfirmResolve(false);
    activeConfirmResolve = null;
  }

  const titleEl = document.getElementById('confirmModalTitle');
  const messageEl = document.getElementById('confirmModalMessage');
  const confirmBtn = document.getElementById('confirmModalConfirm');
  const cancelBtn = document.getElementById('confirmModalCancel');
  const closeBtn = document.getElementById('confirmModalClose');
  const iconEl = document.getElementById('confirmModalIcon');

  const isDanger = options.danger !== false;
  if (titleEl) titleEl.textContent = options.title || 'Confirmar acción';
  if (messageEl) messageEl.textContent = options.message || '¿Deseas continuar?';
  if (confirmBtn) {
    confirmBtn.textContent = options.confirmText || 'Confirmar';
    confirmBtn.className = `playlist-btn ${isDanger ? 'danger' : 'primary'}`;
  }
  if (cancelBtn) cancelBtn.textContent = options.cancelText || 'Cancelar';
  if (iconEl) {
    iconEl.className = `confirm-modal-icon${isDanger ? '' : ' info'}`;
    iconEl.innerHTML = `<i class="fas ${isDanger ? 'fa-exclamation-triangle' : 'fa-question-circle'}"></i>`;
  }

  modal.classList.add('active');
  setTimeout(() => (isDanger ? cancelBtn : confirmBtn)?.focus?.(), 30);

  return new Promise((resolve) => {
    let settled = false;
    const cleanup = (result) => {
      if (settled) return;
      settled = true;
      activeConfirmResolve = null;
      modal.classList.remove('active');
      confirmBtn?.removeEventListener('click', onConfirm);
      cancelBtn?.removeEventListener('click', onCancel);
      closeBtn?.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKeydown);
      resolve(Boolean(result));
    };

    const onConfirm = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => {
      if (e.target === modal) cleanup(false);
    };
    const onKeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cleanup(false);
      }
    };

    activeConfirmResolve = cleanup;
    confirmBtn?.addEventListener('click', onConfirm);
    cancelBtn?.addEventListener('click', onCancel);
    closeBtn?.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeydown);
  });
};

// ===== MENÚ CONTEXTUAL (CLIC DERECHO) EN CANCIONES =====
function extractTrackFromElement(targetEl) {
  if (!targetEl) return null;

  const queueItem = targetEl.closest('.np-queue-item[data-index]');
  if (queueItem) {
    const idx = parseInt(queueItem.dataset.index, 10);
    const queue = window.appState?.playQueue || [];
    const track = queue[idx];
    if (track?.videoId) return { ...track };
  }

  const card = targetEl.closest(
    '.music-card[data-video-id], .library-card[data-video-id], .library-list-item[data-video-id], .playlist-track-item[data-video-id], #heroResumeCard[data-video-id]'
  );
  if (!card) return null;

  const videoId = card.dataset.videoId?.trim();
  if (!videoId) return null;

  const title =
    card.querySelector('.card-title, .library-card-title, .list-item-name, .playlist-track-title, #heroResumeTitle')?.textContent?.trim() ||
    'Sin título';
  const artist =
    card.querySelector('.card-artist, .library-card-artist, .list-col-artist, .playlist-track-artist, #heroResumeArtist')?.textContent?.trim() ||
    'SeaxMusic';
  const imgEl = card.querySelector('img');
  const thumbnail = imgEl?.getAttribute('src') || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return {
    videoId,
    title,
    artist,
    channel: artist,
    thumbnail,
    url: `https://www.youtube.com/watch?v=${videoId}`
  };
}

function positionFloatingBox(el, x, y, fallbackW = 250, fallbackH = 290) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rect = el.getBoundingClientRect();
  const w = Math.max(el.offsetWidth || 0, Math.round(rect.width || 0)) || fallbackW;
  const h = Math.max(el.offsetHeight || 0, Math.round(rect.height || 0)) || fallbackH;
  const playerBarClearance = document.getElementById('nowPlayingPage')?.classList.contains('active') ? 14 : 92;
  const maxY = Math.max(44, vh - h - playerBarClearance);
  const clampedX = Math.max(10, Math.min(x, vw - w - 12));
  const clampedY = Math.max(44, Math.min(y, maxY));
  el.style.left = `${clampedX}px`;
  el.style.top = `${clampedY}px`;
}

function initTrackContextMenu() {
  if (document.getElementById('trackContextMenu')) return;

  const menu = document.createElement('div');
  menu.id = 'trackContextMenu';
  menu.className = 'track-context-menu';
  menu.setAttribute('role', 'menu');

  const submenu = document.createElement('div');
  submenu.id = 'trackContextSubmenu';
  submenu.className = 'track-context-submenu';
  submenu.setAttribute('role', 'menu');

  document.body.appendChild(menu);
  document.body.appendChild(submenu);

  const hideMenu = () => {
    menu.classList.remove('active');
    submenu.classList.remove('active');
  };

  const renderPlaylistSubmenu = (track, anchorItem) => {
    submenu.innerHTML = '';
    const pm = window.playlistManager;
    const playlists = pm?.loadPlaylists ? pm.loadPlaylists() : (pm?.playlists || []);

    if (!playlists || playlists.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'track-context-empty';
      empty.textContent = 'No tienes playlists locales';
      submenu.appendChild(empty);
    } else {
      playlists.forEach((pl) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'track-context-item';
        const alreadyIn = Array.isArray(pl.tracks) && pl.tracks.some((t) => t.videoId === track.videoId);
        btn.innerHTML = `<i class="fas ${alreadyIn ? 'fa-check' : 'fa-music'}"></i><span class="track-context-item-label">${window.escapeHtml?.(pl.name) || pl.name}</span>`;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          hideMenu();
          if (alreadyIn) {
            showNotification(`Ya está en "${pl.name}"`);
          } else {
            pm?.addTrackToPlaylist?.(pl.id, track);
            showNotification(`Añadida a "${pl.name}"`);
          }
        });
        submenu.appendChild(btn);
      });
    }

    submenu.classList.add('active');
    const anchorRect = anchorItem.getBoundingClientRect();
    const subRect = submenu.getBoundingClientRect();
    const fitsRight = anchorRect.right + (subRect.width || 220) + 12 <= window.innerWidth;
    const subX = fitsRight ? anchorRect.right + 4 : anchorRect.left - (subRect.width || 220) - 4;
    positionFloatingBox(submenu, subX, anchorRect.top, 220, 220);
  };

  const openMenuForTrack = (track, clientX, clientY) => {
    const isLiked = window.favoritesManager?.isFavorite?.(track.videoId) || false;
    const thumb = track.thumbnail || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
    const esc = window.escapeHtml || ((s) => String(s || ''));

    menu.innerHTML = `
      <div class="track-context-header">
        <img class="track-context-thumb" src="${esc(thumb)}" alt="" onerror="this.src='./assets/img/icon.png'">
        <div class="track-context-meta">
          <div class="track-context-title">${esc(track.title)}</div>
          <div class="track-context-artist">${esc(track.artist)}</div>
        </div>
      </div>
      <button type="button" class="track-context-item" data-ctx="play">
        <i class="fas fa-play"></i>
        <span class="track-context-item-label">Reproducir ahora</span>
      </button>
      <button type="button" class="track-context-item" data-ctx="queue">
        <i class="fas fa-plus"></i>
        <span class="track-context-item-label">Añadir a la cola</span>
      </button>
      <button type="button" class="track-context-item" data-ctx="favorite">
        <i class="${isLiked ? 'fas' : 'far'} fa-heart"></i>
        <span class="track-context-item-label">${isLiked ? 'Quitar de favoritos' : 'Añadir a favoritos'}</span>
      </button>
      <button type="button" class="track-context-item" data-ctx="playlist">
        <i class="fas fa-list-ul"></i>
        <span class="track-context-item-label">Añadir a playlist</span>
        <i class="fas fa-chevron-right track-context-chevron"></i>
      </button>
      <div class="track-context-sep"></div>
      <button type="button" class="track-context-item" data-ctx="searchArtist">
        <i class="fas fa-search"></i>
        <span class="track-context-item-label">Buscar "${esc(track.artist)}"</span>
      </button>
    `;

    submenu.classList.remove('active');
    menu.classList.add('active');
    positionFloatingBox(menu, clientX, clientY, 255, 290);

    menu.querySelector('[data-ctx="play"]')?.addEventListener('click', () => {
      hideMenu();
      if (window.appState) {
        window.appState.currentTrack = { ...track };
      }
      if (window.updateTrackInfo) {
        window.updateTrackInfo(track);
      }
      if (window.playTrack) {
        window.playTrack(track);
      } else if (window.electronAPI?.playVideo) {
        window.electronAPI.playVideo(track.videoId, track.title, track.artist);
      }
    });

    menu.querySelector('[data-ctx="queue"]')?.addEventListener('click', () => {
      hideMenu();
      window.addToQueue?.(track);
    });

    menu.querySelector('[data-ctx="favorite"]')?.addEventListener('click', async () => {
      hideMenu();
      if (!window.favoritesManager?.toggleFavorite) return;
      const nowLiked = await window.favoritesManager.toggleFavorite(track);
      window.musicPlayer?.updateLikeButton?.();
      window.nowPlayingManager?.updateLikeButton?.();
      window.libraryManager?.refresh?.();
      showNotification(nowLiked ? 'Añadida a favoritos' : 'Quitada de favoritos');
    });

    const playlistBtn = menu.querySelector('[data-ctx="playlist"]');
    playlistBtn?.addEventListener('mouseenter', () => renderPlaylistSubmenu(track, playlistBtn));
    playlistBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderPlaylistSubmenu(track, playlistBtn);
    });

    menu.querySelector('[data-ctx="searchArtist"]')?.addEventListener('click', () => {
      hideMenu();
      const artistQuery = track.artist && track.artist !== 'SeaxMusic' ? track.artist : track.title;
      if (!artistQuery) return;
      if (window.searchManager?.showSearchPage) {
        window.searchManager.showSearchPage(true).then(() => {
          if (window.searchManager.searchInput) {
            window.searchManager.searchInput.value = artistQuery;
          }
          window.searchManager.performSearch?.(artistQuery);
        });
      }
    });
  };

  document.addEventListener('contextmenu', (e) => {
    const track = extractTrackFromElement(e.target);
    if (!track) {
      hideMenu();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    openMenuForTrack(track, e.clientX, e.clientY);
  });

  document.addEventListener('click', (e) => {
    if (!menu.classList.contains('active')) return;
    if (e.target.closest('#trackContextMenu') || e.target.closest('#trackContextSubmenu')) return;
    hideMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.classList.contains('active')) {
      hideMenu();
    }
  });

  window.addEventListener('blur', hideMenu);
  window.addEventListener('resize', hideMenu);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTrackContextMenu);
} else {
  initTrackContextMenu();
}

