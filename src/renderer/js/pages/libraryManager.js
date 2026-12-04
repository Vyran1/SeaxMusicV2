/**
 * Library Manager - Gestiona Tu Biblioteca con drag & drop
 */

class LibraryManager {
  constructor() {
    this.currentView = 'grid'; // 'grid' o 'list'
    this.sortBy = 'custom'; // 'custom', 'recent', 'title', 'artist'
    this.draggedItem = null;
    this.draggedIndex = null;
    this.isLibraryActive = false;
    this.pageSize = 48;
    this.visibleCount = 48;
    this.displayedFavorites = [];
    this.allFavorites = [];
    this.filterTimer = null;
    this.loadMoreObserver = null;

    this.init();
  }
  
  init() {
    // Escuchar navegación a biblioteca
    document.querySelectorAll('.nav-item').forEach(item => {
      if (item.textContent.includes('Tu Biblioteca')) {
        item.addEventListener('click', (e) => {
          e.preventDefault();
          this.showLibrary(true);
        });
      }
      if (item.textContent.includes('Playlists')) {
        item.addEventListener('click', (e) => {
          e.preventDefault();
          this.showPlaylistsSection(true);
        });
      }
    });
  }
  
  async showLibrary(addToHistory = true) {
    Logger.debug('[LIBRARY] Mostrando biblioteca...');
    
    // Agregar al historial de navegación
    if (addToHistory && window.navigationHistory) {
      window.navigationHistory.navigateTo('library');
    }
    
    // Marcar nav item como activo
    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.remove('active');
      if (item.textContent.includes('Tu Biblioteca')) {
        item.classList.add('active');
      }
    });
    
    // Cargar HTML de biblioteca
    const contentArea = document.querySelector('.content-area');
    if (!contentArea) return;
    
    try {
      const response = await fetch('./html/library.html');
      const html = await response.text();
      contentArea.innerHTML = html;
      
      this.isLibraryActive = true;
      this.setupEventListeners();
      this.loadFavorites();
    } catch (error) {
      console.error('[LIBRARY] Error cargando biblioteca:', error);
      this.showInlineLibrary(contentArea);
    }
  }
  
  async showPlaylistsSection(addToHistory = true) {
    Logger.debug('[PLAYLISTS] Mostrando sección de playlists...');

    if (addToHistory && window.navigationHistory) {
      window.navigationHistory.navigateTo('playlists');
    }

    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.remove('active');
      if (item.textContent.includes('Playlists')) {
        item.classList.add('active');
      }
    });

    const contentArea = document.querySelector('.content-area');
    if (!contentArea) return;

    try {
      const response = await fetch('./html/playlists.html');
      const html = await response.text();
      contentArea.innerHTML = html;

      this.isLibraryActive = false;

      const createBtn = document.getElementById('playlistsCreateBtn');
      createBtn?.addEventListener('click', () => {
        window.playlistManager?.openModal?.();
      });

      const importBtn = document.getElementById('playlistsImportBtn');
      const importInput = document.getElementById('playlistsImportFile');
      importBtn?.addEventListener('click', () => importInput?.click());
      importInput?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            window.playlistManager?.importPlaylistFromJson?.(reader.result);
          }
          importInput.value = '';
        };
        reader.readAsText(file);
      });

      if (window.playlistManager?.renderPlaylistsHome) {
        window.playlistManager.renderPlaylistsHome();
      } else if (window.libraryManager?.renderGlobalPlaylists) {
        this.renderGlobalPlaylists();
      }
    } catch (error) {
      console.error('[PLAYLISTS] Error cargando playlists:', error);
      if (window.playlistManager?.renderPlaylistsHome) {
        window.playlistManager.renderPlaylistsHome();
      }
    }
  }
  
  // Fallback si no puede cargar el HTML externo
  showInlineLibrary(contentArea) {
    contentArea.innerHTML = `
      <div class="library-page">
        <div class="library-header">
          <div class="library-header-bg"></div>
          <div class="library-header-content">
            <div class="library-icon">
              <i class="fas fa-music"></i>
            </div>
            <div class="library-info">
              <span class="library-label">COLECCIÓN</span>
              <h1 class="library-title">Tu Biblioteca</h1>
              <p class="library-description">
                <span id="libraryCount">0</span> canciones que te encantan
              </p>
            </div>
          </div>
        </div>
        
        <div class="library-controls">
          <button class="library-play-btn" id="playAllLibrary">
            <i class="fas fa-play"></i>
          </button>
          <button class="library-shuffle-btn" id="shuffleLibrary">
            <i class="fas fa-random"></i>
          </button>
          <div class="library-sort">
            <select id="librarySortBy">
              <option value="custom">Orden personalizado</option>
              <option value="recent">Recién añadidos</option>
              <option value="title">Título A-Z</option>
              <option value="artist">Artista A-Z</option>
            </select>
          </div>
          <div class="library-search-container">
            <i class="fas fa-search search-icon"></i>
            <input type="text" id="librarySearchInput" placeholder="Buscar en tu biblioteca...">
          </div>
          <div class="library-view-toggle">
            <button class="view-btn active" data-view="grid" title="Vista de cuadrícula">
              <i class="fas fa-th-large"></i>
            </button>
            <button class="view-btn" data-view="list" title="Vista de lista">
              <i class="fas fa-list"></i>
            </button>
          </div>
        </div>
        
        <div class="library-content" id="libraryContent">
          <div class="library-grid" id="libraryGrid"></div>
          <div class="library-list hidden" id="libraryList">
            <div class="library-list-header">
              <div class="list-col-drag"></div>
              <div class="list-col-num">#</div>
              <div class="list-col-title">Título</div>
              <div class="list-col-artist">Artista</div>
              <div class="list-col-duration"><i class="far fa-clock"></i></div>
              <div class="list-col-actions"></div>
            </div>
            <div class="library-list-body" id="libraryListBody"></div>
          </div>
          <div class="library-load-more-wrap hidden" id="libraryLoadMoreWrap">
            <button type="button" class="library-load-more-btn" id="libraryLoadMoreBtn">
              <i class="fas fa-chevron-down"></i>
              <span>Cargar más</span>
            </button>
          </div>
        </div>
        
        <div class="library-empty hidden" id="libraryEmpty">
          <div class="empty-icon">
            <i class="far fa-heart"></i>
          </div>
          <h3 id="libraryEmptyTitle">Tu biblioteca está vacía</h3>
          <p id="libraryEmptyDesc">Las canciones que marques con ❤️ aparecerán aquí</p>
          <button class="empty-browse-btn" id="browseMusic">
            <i class="fas fa-search"></i>
            Explorar música
          </button>
        </div>

        <div class="library-global-playlists">
          <div class="library-global-header">
            <h2>Playlists de la comunidad</h2>
            <span>Explora lo que otros crearon</span>
          </div>
          <div class="library-global-grid" id="globalPlaylistsGrid"></div>
        </div>
      </div>
    `;
    
    this.isLibraryActive = true;
    this.setupEventListeners();
    this.loadFavorites();
  }
  
  setupEventListeners() {
    // Toggle de vista (grid/list)
    document.querySelectorAll('.view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        this.switchView(view);
      });
    });
    
    // Ordenar
    const sortSelect = document.getElementById('librarySortBy');
    if (sortSelect) {
      sortSelect.addEventListener('change', (e) => {
        this.sortBy = e.target.value;
        this.loadFavorites();
      });
    }
    
    // Buscar en tiempo real (con debounce para bibliotecas grandes)
    const searchInput = document.getElementById('librarySearchInput');
    if (searchInput) {
      searchInput.value = this.currentQuery || '';
      searchInput.addEventListener('input', (e) => {
        const value = e.target.value;
        this.currentQuery = value;
        if (this.filterTimer) clearTimeout(this.filterTimer);
        this.filterTimer = setTimeout(() => {
          this.filterFavorites(value.toLowerCase().trim());
        }, 120);
      });
    }

    document.getElementById('libraryLoadMoreBtn')?.addEventListener('click', () => {
      this.loadMoreItems();
    });

    this.setupDelegatedContainerEvents();
    this.setupLoadMoreObserver();
    this.switchView(this.currentView);
    
    // Play all
    const playAllBtn = document.getElementById('playAllLibrary');
    if (playAllBtn) {
      playAllBtn.addEventListener('click', () => this.playAll());
    }
    
    // Shuffle
    const shuffleBtn = document.getElementById('shuffleLibrary');
    if (shuffleBtn) {
      shuffleBtn.addEventListener('click', () => this.playAll(true));
    }
    
    // Browse music (cuando está vacío)
    const browseBtn = document.getElementById('browseMusic');
    if (browseBtn) {
      browseBtn.addEventListener('click', () => {
        const currentUser = this.getCurrentUser();
        if (!currentUser) {
          if (window.electronAPI && window.electronAPI.openYouTubeLoginWindow) {
            window.electronAPI.openYouTubeLoginWindow();
          }
          return;
        }
        // Volver a inicio
        document.querySelectorAll('.nav-item').forEach(item => {
          item.classList.remove('active');
          if (item.textContent.includes('Inicio')) {
            item.classList.add('active');
            item.click();
          }
        });
      });
    }
  }
  
  getCurrentUser() {
    try {
      const userData = localStorage.getItem('seaxmusic_user');
      return userData ? JSON.parse(userData) : null;
    } catch (e) {
      console.error('[LIBRARY] Error leyendo usuario:', e);
      return null;
    }
  }
  
  updateEmptyState(isLoggedOut) {
    const titleEl = document.getElementById('libraryEmptyTitle');
    const descEl = document.getElementById('libraryEmptyDesc');
    const browseBtn = document.getElementById('browseMusic');
    
    if (isLoggedOut) {
      if (titleEl) titleEl.textContent = 'Inicia sesión para ver tu biblioteca';
      if (descEl) descEl.textContent = 'Tus favoritos siguen guardados, inicia sesión para verlos';
      if (browseBtn) browseBtn.innerHTML = '<i class="fas fa-user-circle"></i> Iniciar sesión';
    } else {
      if (titleEl) titleEl.textContent = 'Tu biblioteca está vacía';
      if (descEl) descEl.textContent = 'Las canciones que marques con ❤️ aparecerán aquí';
      if (browseBtn) browseBtn.innerHTML = '<i class="fas fa-search"></i> Explorar música';
    }
  }
  
  switchView(view) {
    this.currentView = view;
    
    // Update toggle buttons
    document.querySelectorAll('.view-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    
    // Show/hide views
    const gridEl = document.getElementById('libraryGrid');
    const listEl = document.getElementById('libraryList');
    
    if (view === 'grid') {
      gridEl?.classList.remove('hidden');
      listEl?.classList.add('hidden');
    } else {
      gridEl?.classList.add('hidden');
      listEl?.classList.remove('hidden');
    }
  }
  
  async loadFavorites() {
    Logger.debug('[LIBRARY] Cargando favoritos...');
    
    const currentUser = this.getCurrentUser();
    if (!currentUser) {
      const countEl = document.getElementById('libraryCount');
      if (countEl) countEl.textContent = '0';
      
      const emptyEl = document.getElementById('libraryEmpty');
      const contentEl = document.getElementById('libraryContent');
      
      this.updateEmptyState(true);
      emptyEl?.classList.remove('hidden');
      contentEl?.classList.add('hidden');
      this.renderGlobalPlaylists();
      return;
    }
    
    let favorites = [];
    
    try {
      // Usar la API de Electron para obtener favoritos
      if (window.electronAPI && window.electronAPI.getFavorites) {
        favorites = await window.electronAPI.getFavorites();
      } else if (window.appState && window.appState.favorites) {
        favorites = window.appState.favorites;
      }
    } catch (e) {
      console.error('[LIBRARY] Error cargando favoritos:', e);
    }
    
    // Ordenar según el criterio seleccionado
    favorites = this.sortFavorites(favorites);
    
    // Guardar lista completa para el buscador
    this.allFavorites = favorites;
    
    // Actualizar contador
    const countEl = document.getElementById('libraryCount');
    if (countEl) {
      countEl.textContent = favorites.length;
    }
    
    // Mostrar vacío o contenido
    const emptyEl = document.getElementById('libraryEmpty');
    const contentEl = document.getElementById('libraryContent');
    
    if (favorites.length === 0) {
      this.updateEmptyState(false);
      emptyEl?.classList.remove('hidden');
      contentEl?.classList.add('hidden');
    } else {
      emptyEl?.classList.add('hidden');
      contentEl?.classList.remove('hidden');
      
      const query = (this.currentQuery || '').toLowerCase().trim();
      if (query) {
        this.filterFavorites(query);
      } else {
        this.isFiltering = false;
        const libraryPage = document.querySelector('.library-page');
        if (libraryPage) libraryPage.classList.remove('library-page-filtering');
        
        this.renderFavoritesBatch(favorites, true);
      }
    }

    this.renderGlobalPlaylists();
  }

  filterFavorites(query) {
    if (!this.allFavorites) return;

    const filtered = this.allFavorites.filter(fav => {
      const title = (fav.title || '').toLowerCase();
      const artist = (fav.artist || fav.channel || '').toLowerCase();
      return title.includes(query) || artist.includes(query);
    });

    this.isFiltering = query.length > 0;

    const libraryPage = document.querySelector('.library-page');
    if (libraryPage) {
      libraryPage.classList.toggle('library-page-filtering', this.isFiltering);
    }

    const countEl = document.getElementById('libraryCount');
    if (countEl) {
      countEl.textContent = filtered.length;
    }

    this.renderFavoritesBatch(filtered, true);
  }

  renderFavoritesBatch(list, reset = false) {
    this.displayedFavorites = Array.isArray(list) ? list : [];
    if (reset) {
      this.visibleCount = Math.min(this.pageSize, this.displayedFavorites.length);
      this.renderGrid(this.displayedFavorites.slice(0, this.visibleCount), 0, true);
      this.renderList(this.displayedFavorites.slice(0, this.visibleCount), 0, true);
    }
    this.updateLoadMoreControls();
  }

  loadMoreItems() {
    if (!this.displayedFavorites.length) return;
    const prevCount = this.visibleCount;
    if (prevCount >= this.displayedFavorites.length) return;

    this.visibleCount = Math.min(this.displayedFavorites.length, prevCount + this.pageSize);
    const slice = this.displayedFavorites.slice(prevCount, this.visibleCount);
    this.renderGrid(slice, prevCount, false);
    this.renderList(slice, prevCount, false);
    this.updateLoadMoreControls();
  }

  updateLoadMoreControls() {
    const wrap = document.getElementById('libraryLoadMoreWrap');
    const btn = document.getElementById('libraryLoadMoreBtn');
    if (!wrap || !btn) return;
    const remaining = Math.max(0, this.displayedFavorites.length - this.visibleCount);
    if (remaining > 0) {
      wrap.classList.remove('hidden');
      const label = btn.querySelector('span');
      if (label) {
        label.textContent = `Cargar más (${remaining} restantes)`;
      }
    } else {
      wrap.classList.add('hidden');
    }
  }

  setupLoadMoreObserver() {
    if (this.loadMoreObserver) {
      this.loadMoreObserver.disconnect();
      this.loadMoreObserver = null;
    }
    const wrap = document.getElementById('libraryLoadMoreWrap');
    if (!wrap || typeof IntersectionObserver === 'undefined') return;
    const root = document.querySelector('.content-area') || null;
    this.loadMoreObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some(entry => entry.isIntersecting)) {
          this.loadMoreItems();
        }
      },
      { root, rootMargin: '160px' }
    );
    this.loadMoreObserver.observe(wrap);
  }

  renderGlobalPlaylists() {
    const grid = document.getElementById('globalPlaylistsGrid');
    if (!grid) return;
    if (!window.playlistManager || typeof window.playlistManager.getGlobalPlaylists !== 'function') {
      grid.innerHTML = `<div class="playlist-empty-state">No hay playlists globales aún.</div>`;
      return;
    }

    const playlists = window.playlistManager.getGlobalPlaylists();
    if (!playlists || playlists.length === 0) {
      grid.innerHTML = `<div class="playlist-empty-state">No hay playlists globales aún.</div>`;
      return;
    }

    grid.innerHTML = '';
    playlists.forEach(playlist => {
      const card = document.createElement('div');
      card.className = 'global-playlist-card';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `Playlist ${playlist.name}`);
      const liked = window.playlistManager.isPlaylistLiked(playlist);
      const coverHtml = window.playlistManager.getPlaylistCoverHtml(playlist, 'large');
      const creatorName = playlist.creator?.name || 'Usuario';
      const creatorAvatar = playlist.creator?.avatar
        ? `<img src="${window.escapeHtml(playlist.creator.avatar)}" alt="">`
        : `<i class="fas fa-user"></i>`;
      const likeCount = playlist.likeCount || 0;

      card.innerHTML = `
        <div class="global-playlist-cover">
          ${coverHtml}
          <button class="global-like-btn ${liked ? 'liked' : ''}" title="Me gusta">
            <i class="${liked ? 'fas' : 'far'} fa-heart"></i>
          </button>
          <div class="global-like-count">${likeCount} likes</div>
        </div>
        <div class="global-playlist-info">
          <div class="global-playlist-title">${window.escapeHtml(playlist.name)}</div>
          <div class="global-playlist-creator">
            <span class="creator-avatar">${creatorAvatar}</span>
            <span class="creator-name">${window.escapeHtml(creatorName)}</span>
          </div>
        </div>
      `;

      card.querySelector('.global-like-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        window.playlistManager.togglePlaylistLike(playlist);
        this.renderGlobalPlaylists();
        window.playlistManager.refreshSidebar();
      });

      card.addEventListener('click', () => {
        window.playlistManager.showPlaylist(playlist.globalId || playlist.id);
      });

      grid.appendChild(card);
    });
  }
  
  sortFavorites(favorites) {
    const sorted = [...favorites];
    
    switch (this.sortBy) {
      case 'title':
        sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
        break;
      case 'artist':
        sorted.sort((a, b) => (a.artist || a.channel || '').localeCompare(b.artist || b.channel || ''));
        break;
      case 'recent':
        sorted.reverse(); // Asumiendo que los más recientes están al final
        break;
      case 'custom':
      default:
        // Mantener orden personalizado (guardado)
        break;
    }
    
    return sorted;
  }
  
  buildGridCardHtml(fav, index) {
    const videoId = String(fav.videoId || '').replace(/[^\w-]/g, '');
    const bgImage = window.escapeHtml(fav.thumbnail || `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`);
    const fallbackImage = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : './assets/img/icon.png';
    const title = window.escapeHtml(fav.title);
    const artist = window.escapeHtml(fav.artist || fav.channel) || 'Artista desconocido';
    return `
      <div class="library-card"
           data-index="${index}"
           data-video-id="${videoId}"
           tabindex="0"
           role="button"
           aria-label="${title || 'Sin título'} — ${artist}"
           style="--card-bg: url('${bgImage}');"
           draggable="true">
        <div class="library-card-drag" title="Arrastrar para reordenar">
          <i class="fas fa-grip-vertical"></i>
        </div>
        <button class="library-card-remove" title="Quitar de biblioteca" aria-label="Quitar de biblioteca">
          <i class="fas fa-times"></i>
        </button>
        <div class="library-card-image">
          <img src="${bgImage}"
               alt="${title}"
               loading="lazy"
               decoding="async"
               onerror="this.onerror=null; this.src='${fallbackImage}'; this.onerror=function(){this.src='./assets/img/icon.png'};">
          <button class="library-card-play" aria-label="Reproducir ${title || 'canción'}">
            <i class="fas fa-play"></i>
          </button>
          <button class="library-card-add-queue" title="Añadir a la cola" aria-label="Añadir a la cola">
            <i class="fas fa-plus"></i>
          </button>
        </div>
        <div class="library-card-title" title="${title}">${title || 'Sin título'}</div>
        <div class="library-card-artist">${artist}</div>
      </div>
    `;
  }

  renderGrid(favorites, startIndex = 0, replace = true) {
    const gridEl = document.getElementById('libraryGrid');
    if (!gridEl) return;

    const html = favorites.map((fav, offset) => this.buildGridCardHtml(fav, startIndex + offset)).join('');
    if (replace) {
      gridEl.innerHTML = html;
    } else {
      gridEl.insertAdjacentHTML('beforeend', html);
    }
  }

  buildListItemHtml(fav, index) {
    const videoId = String(fav.videoId || '').replace(/[^\w-]/g, '');
    const title = window.escapeHtml(fav.title);
    const artist = window.escapeHtml(fav.artist || fav.channel) || 'Artista desconocido';
    return `
      <div class="library-list-item"
           data-index="${index}"
           data-video-id="${videoId}"
           tabindex="0"
           role="button"
           aria-label="${title || 'Sin título'} — ${artist}"
           draggable="true">
        <div class="list-col-drag" title="Arrastrar para reordenar">
          <i class="fas fa-grip-vertical"></i>
        </div>
        <div class="list-col-num">${index + 1}</div>
        <div class="list-col-title">
          <div class="list-item-image">
            <img src="${window.escapeHtml(fav.thumbnail || `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`)}"
                 alt="${title}"
                 loading="lazy"
                 decoding="async"
                 onerror="this.onerror=null; this.src='https://i.ytimg.com/vi/${videoId}/hqdefault.jpg'; this.onerror=function(){this.src='./assets/img/icon.png'};">
          </div>
          <div class="list-item-info">
            <span class="list-item-name">${title || 'Sin título'}</span>
          </div>
        </div>
        <div class="list-col-artist">${artist}</div>
        <div class="list-col-duration">${fav.duration || '--:--'}</div>
        <div class="list-col-actions">
          <button class="list-action-btn add-queue-btn" title="Añadir a la cola" aria-label="Añadir a la cola">
            <i class="fas fa-plus"></i>
          </button>
          <button class="list-action-btn remove-btn" title="Quitar de biblioteca" aria-label="Quitar de biblioteca">
            <i class="fas fa-trash-alt"></i>
          </button>
        </div>
      </div>
    `;
  }

  renderList(favorites, startIndex = 0, replace = true) {
    const listBody = document.getElementById('libraryListBody');
    if (!listBody) return;

    const html = favorites.map((fav, offset) => this.buildListItemHtml(fav, startIndex + offset)).join('');
    if (replace) {
      listBody.innerHTML = html;
    } else {
      listBody.insertAdjacentHTML('beforeend', html);
    }
  }

  setupDelegatedContainerEvents() {
    const gridEl = document.getElementById('libraryGrid');
    const listBody = document.getElementById('libraryListBody');

    if (gridEl) {
      gridEl.addEventListener('click', (e) => {
        const card = e.target.closest('.library-card');
        if (!card) return;
        const videoId = card.dataset.videoId;
        if (e.target.closest('.library-card-remove')) {
          e.stopPropagation();
          this.removeFromLibrary(videoId);
          return;
        }
        if (e.target.closest('.library-card-add-queue')) {
          e.stopPropagation();
          this.addFavoriteToQueueById(videoId);
          return;
        }
        if (e.target.closest('.library-card-play') || !e.target.closest('.library-card-drag')) {
          this.playTrack(videoId);
        }
      });

      gridEl.addEventListener('dragstart', (e) => this.handleDragStart(e, 'grid'));
      gridEl.addEventListener('dragend', () => this.handleDragEnd());
      gridEl.addEventListener('dragover', (e) => this.handleDragOver(e));
      gridEl.addEventListener('dragleave', (e) => this.handleDragLeave(e));
      gridEl.addEventListener('drop', (e) => this.handleDrop(e, 'grid'));
    }

    if (listBody) {
      listBody.addEventListener('click', (e) => {
        const item = e.target.closest('.library-list-item');
        if (!item) return;
        const videoId = item.dataset.videoId;
        if (e.target.closest('.remove-btn')) {
          e.stopPropagation();
          this.removeFromLibrary(videoId);
          return;
        }
        if (e.target.closest('.add-queue-btn')) {
          e.stopPropagation();
          this.addFavoriteToQueueById(videoId);
          return;
        }
        if (!e.target.closest('.list-col-drag')) {
          this.playTrack(videoId);
        }
      });

      listBody.addEventListener('dragstart', (e) => this.handleDragStart(e, 'list'));
      listBody.addEventListener('dragend', () => this.handleDragEnd());
      listBody.addEventListener('dragover', (e) => this.handleDragOver(e));
      listBody.addEventListener('dragleave', (e) => this.handleDragLeave(e));
      listBody.addEventListener('drop', (e) => this.handleDrop(e, 'list'));
    }
  }

  async addFavoriteToQueueById(videoId) {
    if (!videoId || !window.addToQueue) return;
    let source = this.allFavorites;
    if (!source || source.length === 0) {
      if (window.electronAPI?.getFavorites) {
        source = await window.electronAPI.getFavorites();
      } else {
        source = window.appState?.favorites || [];
      }
    }
    const track = source.find(f => f.videoId === videoId);
    if (track) {
      window.addToQueue(track);
    }
  }
  
  handleDragStart(e, viewType) {
    if (this.isFiltering || this.sortBy !== 'custom') {
      e.preventDefault();
      return;
    }
    this.draggedItem = e.target.closest(viewType === 'grid' ? '.library-card' : '.library-list-item');
    if (!this.draggedItem) return;
    this.draggedIndex = parseInt(this.draggedItem.dataset.index, 10);

    this.draggedItem.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(this.draggedIndex));
  }
  
  handleDragEnd() {
    if (this.draggedItem) {
      this.draggedItem.classList.remove('dragging');
    }
    
    // Remover clase drag-over de todos los elementos
    document.querySelectorAll('.drag-over').forEach(el => {
      el.classList.remove('drag-over');
    });
    
    this.draggedItem = null;
    this.draggedIndex = null;
  }
  
  handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    
    const target = e.target.closest('.library-card, .library-list-item');
    if (target && target !== this.draggedItem) {
      target.classList.add('drag-over');
    }
  }
  
  handleDragLeave(e) {
    const target = e.target.closest('.library-card, .library-list-item');
    if (target) {
      target.classList.remove('drag-over');
    }
  }
  
  async handleDrop(e, viewType) {
    e.preventDefault();
    
    const target = e.target.closest(viewType === 'grid' ? '.library-card' : '.library-list-item');
    if (!target || target === this.draggedItem) return;
    
    const fromIndex = this.draggedIndex;
    const toIndex = parseInt(target.dataset.index);
    
    Logger.debug(`[LIBRARY] Moviendo de ${fromIndex} a ${toIndex}`);
    
    // Reordenar favoritos
    await this.reorderFavorites(fromIndex, toIndex);
    
    // Recargar vista
    this.loadFavorites();
  }

  async reorderFavorites(fromIndex, toIndex) {
    try {
      let favorites = [];
      
      if (window.electronAPI && window.electronAPI.getFavorites) {
        favorites = await window.electronAPI.getFavorites();
      } else if (window.appState && window.appState.favorites) {
        favorites = [...window.appState.favorites];
      }
      
      // Mover elemento
      const [movedItem] = favorites.splice(fromIndex, 1);
      favorites.splice(toIndex, 0, movedItem);
      
      // Guardar nuevo orden
      if (window.electronAPI && window.electronAPI.saveFavorites) {
        await window.electronAPI.saveFavorites(favorites);
      }
      
      if (window.appState) {
        window.appState.favorites = favorites;
      }
      
      Logger.debug('[LIBRARY] Orden guardado');
    } catch (e) {
      console.error('[LIBRARY] Error reordenando:', e);
    }
  }

  async playTrack(videoId, setQueueFromHere = true) {
    Logger.debug('[LIBRARY] Reproduciendo:', videoId);
    
    try {
      let favorites = [];
      
      if (window.electronAPI && window.electronAPI.getFavorites) {
        favorites = await window.electronAPI.getFavorites();
      } else if (window.appState && window.appState.favorites) {
        favorites = window.appState.favorites;
      }
      
      // Aplicar ordenamiento actual
      favorites = this.sortFavorites(favorites);
      
      const trackIndex = favorites.findIndex(f => f.videoId === videoId);
      const track = favorites[trackIndex];
      
      if (track) {
        // Sincronizar currentTrack en ambos estados
        if (window.appState) {
          window.appState.currentTrack = {
            videoId: track.videoId,
            title: track.title || 'Sin título',
            artist: track.artist || track.channel || 'Artista desconocido',
            channel: track.channel || track.artist || '',
            thumbnail: track.thumbnail || ''
          };
        }
        if (window.musicPlayer) {
          window.musicPlayer.currentTrack = window.appState.currentTrack;
        }

        // Actualizar UI
        const trackNameEl = document.getElementById('trackName');
        const trackArtistEl = document.getElementById('trackArtist');
        const trackImageEl = document.getElementById('trackImage');
        if (trackNameEl) trackNameEl.textContent = track.title || 'Sin título';
        if (trackArtistEl) trackArtistEl.textContent = track.artist || track.channel || 'Artista desconocido';
        if (trackImageEl && track.thumbnail) trackImageEl.src = track.thumbnail;

        // Actualizar botón like en todos lados
        if (window.updateLikeButton) window.updateLikeButton();
        if (window.musicPlayer?.updateLikeButton) window.musicPlayer.updateLikeButton();
        if (window.nowPlayingManager?.updateLikeButton) window.nowPlayingManager.updateLikeButton();

        // ⭐ Establecer cola desde esta posición
        if (setQueueFromHere && window.setPlayQueue && trackIndex >= 0) {
          window.setPlayQueue(favorites, trackIndex);
        }
        
        if (window.electronAPI && window.electronAPI.playAudio) {
          window.electronAPI.playAudio(
            `https://www.youtube.com/watch?v=${videoId}`,
            track.title || 'Sin título',
            track.artist || track.channel || 'Artista desconocido'
          );
        }
      }
    } catch (e) {
      console.error('[LIBRARY] Error reproduciendo:', e);
    }
  }
  
  async removeFromLibrary(videoId) {
    Logger.debug('[LIBRARY] Quitando de biblioteca:', videoId);
    
    try {
      if (window.electronAPI && window.electronAPI.toggleFavorite) {
        await window.electronAPI.toggleFavorite(videoId);
      }
      
      // También actualizar appState si existe
      if (window.appState && window.appState.favorites) {
        window.appState.favorites = window.appState.favorites.filter(f => f.videoId !== videoId);
      }
      
      // Recargar vista
      this.loadFavorites();
      
      // Actualizar like button en todos lados si la canción actual es la que se quitó
      if (window.appState && window.appState.currentTrack && 
          window.appState.currentTrack.videoId === videoId) {
        if (window.updateLikeButton) window.updateLikeButton();
        if (window.musicPlayer?.updateLikeButton) window.musicPlayer.updateLikeButton();
        if (window.nowPlayingManager?.updateLikeButton) window.nowPlayingManager.updateLikeButton();
      }
    } catch (e) {
      console.error('[LIBRARY] Error quitando de biblioteca:', e);
    }
  }
  
  async playAll(shuffle = false) {
    Logger.debug('[LIBRARY] Reproduciendo todo' + (shuffle ? ' (shuffle)' : ''));
    
    try {
      let favorites = [];
      
      if (window.electronAPI && window.electronAPI.getFavorites) {
        favorites = await window.electronAPI.getFavorites();
      } else if (window.appState && window.appState.favorites) {
        favorites = [...window.appState.favorites];
      }
      
      if (favorites.length === 0) return;
      
      // Aplicar el orden actual si no es shuffle
      if (!shuffle) {
        favorites = this.sortFavorites(favorites);
      } else {
        // Mezclar array (Fisher-Yates)
        for (let i = favorites.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [favorites[i], favorites[j]] = [favorites[j], favorites[i]];
        }
      }
      
      // ⭐ Establecer cola de reproducción con todas las canciones
      if (window.setPlayQueue) {
        window.setPlayQueue(favorites, 0);
      }
      
      // Reproducir primera canción
      const first = favorites[0];
      if (window.electronAPI && window.electronAPI.playAudio) {
        window.electronAPI.playAudio(
          `https://www.youtube.com/watch?v=${first.videoId}`,
          first.title || 'Sin título',
          first.artist || first.channel || 'Artista desconocido'
        );
      }
    } catch (e) {
      console.error('[LIBRARY] Error reproduciendo todo:', e);
    }
  }
  
  // Método para refrescar cuando se agregan/quitan favoritos desde fuera
  refresh() {
    if (this.isLibraryActive) {
      this.loadFavorites();
    }
  }
}

// Inicializar
const libraryManager = new LibraryManager();

// Exportar para uso global
window.libraryManager = libraryManager;
