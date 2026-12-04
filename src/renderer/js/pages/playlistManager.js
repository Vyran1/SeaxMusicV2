// Playlist Manager - Crear y gestionar playlists

class PlaylistManager {
  constructor() {
    this.playlists = [];
    this.activePlaylistId = null;
    this.modalMode = 'create';
    this.editingId = null;
    this.sequence = null;
    this.creationMode = 'manual';
    this.selectedArtists = [];
    this.searchTimer = null;
    this.djSearchTimer = null;
    this.searchQuery = '';
    this.searchResults = [];
    this.searchLoading = false;
    this.init();
  }

  init() {
    this.bindModal();
    this.loadSidebarSection();
    this.syncGlobalFromLocal();
    this.migrateDJCreators();
    window.addEventListener('dj-playlists-updated', () => {
      if (document.querySelector('.playlists-page')) {
        this.renderPlaylistsHome();
      }
      if (window.renderDJPlaylists) {
        window.renderDJPlaylists();
      }
    });
  }

  async loadSidebarSection() {
    const slot = document.getElementById('playlistSidebarSlot');
    if (!slot) return;
    try {
      const response = await fetch('./html/playlist-sidebar.html');
      const html = await response.text();
      slot.innerHTML = html;
    } catch (e) {
      slot.innerHTML = `
        <div class="playlist-section">
          <h3>Playlists</h3>
          <div class="playlist-actions">
            <button class="playlist-create-btn" id="createPlaylistBtn">
              <i class="fas fa-plus"></i>
              <span class="playlist-create-text">Nueva playlist</span>
            </button>
          </div>
          <div class="playlist-list"></div>
        </div>
      `;
    }
    this.bindSidebarCreate();
    this.refreshSidebar();
  }

  bindSidebarCreate() {
    const createBtn = document.getElementById('createPlaylistBtn');
    if (createBtn) {
      createBtn.addEventListener('click', () => this.openModal());
    }
  }

  bindModal() {
    const modal = document.getElementById('playlistModal');
    const closeBtn = document.getElementById('playlistModalClose');
    const cancelBtn = document.getElementById('playlistModalCancel');
    const saveBtn = document.getElementById('playlistModalSave');
    const nameInput = document.getElementById('playlistNameInput');
    const descInput = document.getElementById('playlistDescInput');
    const logoInput = document.getElementById('playlistLogoInput');
    const logoFile = document.getElementById('playlistLogoFile');
    const modeToggle = document.getElementById('playlistModeToggle');
    const djSearch = document.getElementById('djArtistSearch');
    const djSearchBtn = document.getElementById('djArtistSearchBtn');
    const coverUpload = document.querySelector('.playlist-cover-upload');

    if (!modal) return;

    closeBtn?.addEventListener('click', () => this.closeModal());
    cancelBtn?.addEventListener('click', () => this.closeModal());
    modal.addEventListener('click', (e) => {
      if (e.target === modal) this.closeModal();
    });

    nameInput?.addEventListener('input', () => this.updatePreview());
    descInput?.addEventListener('input', () => this.updatePreview());
    logoInput?.addEventListener('input', () => this.updatePreview());

    // ⭐ Click en el cover upload abre el selector de archivos
    coverUpload?.addEventListener('click', () => {
      logoFile?.click();
    });

    logoFile?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== 'string') return;
        this.compressCoverImage(result).then((optimized) => {
          logoInput.value = optimized || result;
          this.updatePreview();
        });
      };
      reader.readAsDataURL(file);
    });

    modeToggle?.querySelectorAll('.playlist-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.setCreationMode(btn.dataset.mode || 'manual');
      });
    });

    djSearch?.addEventListener('input', () => {
      if (this.djSearchTimer) clearTimeout(this.djSearchTimer);
      this.djSearchTimer = setTimeout(() => this.searchDJArtists(), 150);
    });
    djSearchBtn?.addEventListener('click', () => this.searchDJArtists(true));

    saveBtn?.addEventListener('click', () => this.saveModal());
  }

  getUserKey() {
    try {
      const userData = localStorage.getItem('seaxmusic_user');
      if (!userData) return 'guest';
      const user = JSON.parse(userData);
      return this.buildUserKeyFromUser(user);
    } catch (e) {
      return 'guest';
    }
  }

  buildUserKeyFromUser(user) {
    if (!user) return 'guest';
    const name = (user.name || '').trim().toLowerCase();
    const email = (user.email || '').trim().toLowerCase();
    const handle = (user.handle || '').trim().toLowerCase();
    const stable = `${email}|${name}|${handle}`.replace(/\|+$/, '');
    if (stable && stable !== '||') return stable;
    const id = (user.id || '').toString().trim();
    return id || 'guest';
  }

  getStorageKeyForUser(user) {
    const key = this.buildUserKeyFromUser(user);
    return `seaxmusic_playlists_${this.hashKey(key)}`;
  }

  getCurrentUser() {
    try {
      const userData = localStorage.getItem('seaxmusic_user');
      return userData ? JSON.parse(userData) : null;
    } catch (e) {
      return null;
    }
  }

  getCurrentStorageKey() {
    return this.getStorageKeyForUser(this.getCurrentUser());
  }

  hashKey(value) {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash << 5) - hash + value.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash).toString(16);
  }

  getStorageKey() {
    return this.getCurrentStorageKey();
  }

  loadPlaylists() {
    try {
      const data = localStorage.getItem(this.getStorageKey());
      this.playlists = data ? JSON.parse(data) : [];
      this.playlists = this.playlists.map(p => ({
        likedBy: p.likedBy || [],
        likeCount: p.likeCount || 0,
        creator: p.creator || this.getCurrentUserProfile(),
        ...p
      }));
    } catch (e) {
      this.playlists = [];
    }
    return this.playlists;
  }

  savePlaylists() {
    try {
      localStorage.setItem(this.getStorageKey(), JSON.stringify(this.playlists));
    } catch (e) {
      console.error('[PLAYLIST] Error guardando playlists:', e);
      window.uiUtils?.showNotification?.('Almacenamiento lleno: usa una imagen de portada más ligera', 'error');
    }
  }

  syncGlobalFromLocal() {
    this.loadPlaylists();
    this.playlists.forEach(playlist => {
      if (!playlist.globalId) {
        playlist.globalId = `gpl_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      }
      if (!playlist.creator) {
        playlist.creator = this.getCurrentUserProfile();
      }
      if (!Array.isArray(playlist.likedBy)) playlist.likedBy = [];
      if (typeof playlist.likeCount !== 'number') playlist.likeCount = playlist.likedBy.length;
      this.upsertGlobalPlaylist(playlist);
    });
    this.savePlaylists();
  }

  getGlobalPlaylists() {
    try {
      const raw = localStorage.getItem('seaxmusic_global_playlists');
      const list = raw ? JSON.parse(raw) : [];
      return list.map(p => ({
        likedBy: p.likedBy || [],
        likeCount: p.likeCount || (p.likedBy ? p.likedBy.length : 0),
        ...p
      }));
    } catch (e) {
      return [];
    }
  }

  saveGlobalPlaylists(playlists) {
    try {
      localStorage.setItem('seaxmusic_global_playlists', JSON.stringify(playlists));
    } catch (e) {
      console.error('[PLAYLIST] Error guardando playlists globales:', e);
    }
  }

  compressCoverImage(dataUrl, maxDim = 512, quality = 0.84) {
    return new Promise((resolve) => {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const width = img.naturalWidth || img.width;
          const height = img.naturalHeight || img.height;
          if (!width || !height || (width <= maxDim && height <= maxDim && dataUrl.length < 180_000)) {
            resolve(dataUrl);
            return;
          }
          const scale = Math.min(1, maxDim / Math.max(width, height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  getCurrentUserProfile() {
    const user = this.getCurrentUser();
    if (!user) return { key: 'guest', name: 'Usuario', avatar: '' };
    return {
      key: this.buildUserKeyFromUser(user),
      name: user.name || 'Usuario',
      avatar: user.avatar || ''
    };
  }

  upsertGlobalPlaylist(playlist) {
    const global = this.getGlobalPlaylists();
    const idx = global.findIndex(p => p.globalId === playlist.globalId);
    const payload = { ...playlist };
    if (idx === -1) {
      global.unshift(payload);
    } else {
      global[idx] = payload;
    }
    this.saveGlobalPlaylists(global);
  }

  isPlaylistLiked(playlist) {
    const user = this.getCurrentUserProfile();
    const likedBy = playlist.likedBy || [];
    return likedBy.includes(user.key);
  }

  togglePlaylistLike(playlist) {
    const user = this.getCurrentUserProfile();
    const global = this.getGlobalPlaylists();
    const idx = global.findIndex(p => p.globalId === playlist.globalId);
    if (idx === -1) return;
    const likedBy = new Set(global[idx].likedBy || []);
    if (likedBy.has(user.key)) {
      likedBy.delete(user.key);
    } else {
      likedBy.add(user.key);
    }
    global[idx].likedBy = Array.from(likedBy);
    global[idx].likeCount = global[idx].likedBy.length;
    this.saveGlobalPlaylists(global);
  }

  getPlaylistCoverHtml(playlist, size = 'medium') {
    const sizeClass = size === 'large' ? 'playlist-cover-large' : 
                      size === 'small' ? 'playlist-cover-small' : 'playlist-cover-medium';
    
    // Si tiene logo como collage JSON
    if (playlist.logo?.startsWith('{')) {
      try {
        const parsed = JSON.parse(playlist.logo);
        if (parsed.type === 'collage' && parsed.images?.length >= 4) {
          return `<div class="playlist-cover-collage ${sizeClass}">
            ${parsed.images.slice(0, 4).map(src => `<img src="${window.escapeHtml(src)}" alt="">`).join('')}
          </div>`;
        } else if (parsed.images?.length > 0) {
          return `<img src="${window.escapeHtml(parsed.images[0])}" alt="" class="${sizeClass}">`;
        }
      } catch (e) {}
    }
    
    // Si tiene logo normal
    if (playlist.logo) {
      return `<img src="${playlist.logo}" alt="" class="${sizeClass}">`;
    }
    
    // Generar collage de los primeros 4 tracks
    if (playlist.tracks && playlist.tracks.length >= 4) {
      const thumbs = playlist.tracks.slice(0, 4).map(t => 
        t.thumbnail || `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`
      );
      return `<div class="playlist-cover-collage ${sizeClass}">
        ${thumbs.map(src => `<img src="${window.escapeHtml(src)}" alt="">`).join('')}
      </div>`;
    }

    // Fallback: primera imagen o icono
    if (playlist.tracks?.length > 0) {
      const thumb = playlist.tracks[0].thumbnail || `https://i.ytimg.com/vi/${playlist.tracks[0].videoId}/hqdefault.jpg`;
      return `<img src="${window.escapeHtml(thumb)}" alt="" class="${sizeClass}">`;
    }
    
    return `<div class="${sizeClass} playlist-cover-empty"><i class="fas fa-music"></i></div>`;
  }

  openModal(playlist = null) {
    const modal = document.getElementById('playlistModal');
    const title = document.getElementById('playlistModalTitle');
    const nameInput = document.getElementById('playlistNameInput');
    const descInput = document.getElementById('playlistDescInput');
    const logoInput = document.getElementById('playlistLogoInput');
    const logoFile = document.getElementById('playlistLogoFile');

    if (!modal) return;

    this.modalMode = playlist ? 'edit' : 'create';
    this.editingId = playlist ? playlist.id : null;

    if (title) title.textContent = playlist ? 'Editar playlist' : 'Nueva playlist';
    if (nameInput) nameInput.value = playlist?.name || '';
    if (descInput) descInput.value = playlist?.description || '';
    if (logoInput) logoInput.value = playlist?.logo || '';
    if (logoFile) logoFile.value = '';

    this.selectedArtists = [];
    this.setCreationMode('manual');
    this.updatePreview();
    modal.classList.add('active');
  }

  closeModal() {
    const modal = document.getElementById('playlistModal');
    modal?.classList.remove('active');
  }

  updatePreview() {
    const nameInput = document.getElementById('playlistNameInput');
    const descInput = document.getElementById('playlistDescInput');
    const logoInput = document.getElementById('playlistLogoInput');
    const previewTitle = document.getElementById('playlistPreviewTitle');
    const previewCover = document.getElementById('playlistLogoPreview');
    const previewSubtitle = document.querySelector('.playlist-preview-subtitle');
    const previewMiniCover = document.querySelector('.preview-cover-mini');

    if (previewTitle) {
      if (this.creationMode === 'dj' && this.selectedArtists.length > 0) {
        previewTitle.textContent = `MIX DJ - ${this.selectedArtists.join(' & ')}`;
      } else {
        previewTitle.textContent = nameInput?.value?.trim() || 'Nombre de la playlist';
      }
    }
    if (previewSubtitle) {
      if (this.creationMode === 'dj') {
        previewSubtitle.textContent = 'MIX DJ automático • 0 canciones';
      } else {
        previewSubtitle.textContent = descInput?.value?.trim() || 'Lista personalizada';
      }
    }

    const logo = logoInput?.value?.trim();
    
    // Update main cover preview
    if (previewCover) {
      if (logo) {
        previewCover.innerHTML = `<img src="${window.escapeHtml(logo)}" alt="">`;
      } else {
        previewCover.innerHTML = '<i class="fas fa-music"></i>';
      }
    }
    
    // Update mini cover preview in preview card
    if (previewMiniCover) {
      if (logo) {
        previewMiniCover.innerHTML = `<img src="${window.escapeHtml(logo)}" alt="">`;
      } else {
        previewMiniCover.innerHTML = '<i class="fas fa-music"></i>';
      }
    }
  }

  async saveModal() {
    const nameInput = document.getElementById('playlistNameInput');
    const descInput = document.getElementById('playlistDescInput');
    const logoInput = document.getElementById('playlistLogoInput');

    this.loadPlaylists();

    if (this.creationMode === 'dj') {
      if (this.selectedArtists.length < 1) {
        window.uiUtils?.showNotification?.('Agrega al menos 1 artista para el MIX DJ', 'error');
        document.getElementById('djArtistSearch')?.focus();
        return;
      }
      if (this.isCreatingDJ) return;
      this.isCreatingDJ = true;
      if (window.appState) {
        window.appState.loaderAllowed = true;
      }
      if (typeof showLoader === 'function') {
        showLoader('Creando MIX DJ...');
        if (typeof updateLoaderStatus === 'function') {
          updateLoaderStatus('Buscando canciones oficiales del artista...');
        }
      }
      
      let created = null;
      try {
        created = await this.createDJMixPlaylist();
      } finally {
        if (typeof hideLoader === 'function') {
          hideLoader();
        }
        if (window.appState) {
          window.appState.loaderAllowed = false;
        }
        this.isCreatingDJ = false;
      }

      if (!created) return;
      this.playlists.unshift(created);
      this.savePlaylists();
      this.upsertGlobalPlaylist(created);
      this.refreshSidebar();
      this.closeModal();
      this.showPlaylist(created.id);
      return;
    }

    const name = nameInput?.value?.trim();
    if (!name) {
      window.uiUtils?.showNotification?.('Pon un nombre para la playlist', 'error');
      nameInput?.focus();
      return;
    }

    const logo = logoInput?.value?.trim() || '';
    const description = descInput?.value?.trim() || '';

    if (this.modalMode === 'edit' && this.editingId) {
      const idx = this.playlists.findIndex(p => p.id === this.editingId);
      if (idx !== -1) {
        this.playlists[idx].name = name;
        this.playlists[idx].logo = logo;
        this.playlists[idx].description = description;
        this.playlists[idx].updatedAt = new Date().toISOString();
        this.upsertGlobalPlaylist(this.playlists[idx]);
      }
    } else {
      const creator = this.getCurrentUserProfile();
      this.playlists.unshift({
        id: `pl_${Date.now()}`,
        globalId: `gpl_${Date.now()}`,
        name,
        logo,
        description,
        creator,
        likedBy: [],
        likeCount: 0,
        tracks: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      this.upsertGlobalPlaylist(this.playlists[0]);
    }

    this.savePlaylists();
    this.refreshSidebar();
    this.closeModal();

    if (this.modalMode === 'create') {
      const created = this.playlists[0];
      if (created) {
        this.showPlaylist(created.id);
      }
    } else if (this.editingId) {
      this.showPlaylist(this.editingId);
    }
  }

  setCreationMode(mode) {
    this.creationMode = mode === 'dj' ? 'dj' : 'manual';
    const toggle = document.getElementById('playlistModeToggle');
    const djPanel = document.getElementById('playlistDjPanel');
    const nameInput = document.getElementById('playlistNameInput');
    const descInput = document.getElementById('playlistDescInput');
    const logoInput = document.getElementById('playlistLogoInput');
    const logoFile = document.getElementById('playlistLogoFile');

    toggle?.querySelectorAll('.playlist-mode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === this.creationMode);
    });

    if (djPanel) {
      djPanel.classList.toggle('hidden', this.creationMode !== 'dj');
    }

    if (nameInput) nameInput.disabled = this.creationMode === 'dj';
    if (descInput) descInput.disabled = this.creationMode === 'dj';
    if (logoInput) logoInput.disabled = this.creationMode === 'dj';
    if (logoFile) logoFile.disabled = this.creationMode === 'dj';

    this.renderSelectedArtists();
    this.updatePreview();
  }

  async searchDJArtists(force = false) {
    const input = document.getElementById('djArtistSearch');
    const resultsEl = document.getElementById('djArtistResults');
    if (!input || !resultsEl) return;

    const query = input.value.trim();
    if (!force && query.length < 2) {
      resultsEl.innerHTML = '';
      return;
    }

    if (!window.electronAPI?.searchYouTube) {
      resultsEl.innerHTML = `<div class="playlist-empty-state">No hay buscador disponible.</div>`;
      return;
    }

    resultsEl.innerHTML = `<div class="playlist-empty-state">Buscando artistas...</div>`;
    try {
      const response = await window.electronAPI.searchYouTube(query);
      const videos = response?.videos || response?.results || [];
      const channels = [];
      const seen = new Set();
      videos.forEach(v => {
        const channel = v.channel || v.artist || '';
        if (!channel) return;
        const norm = channel.toLowerCase();
        if (seen.has(norm)) return;
        if (!norm.includes(query.toLowerCase())) return;
        seen.add(norm);
        channels.push(channel);
      });

      if (channels.length === 0) {
        resultsEl.innerHTML = `<div class="playlist-empty-state">No se encontraron artistas con ese nombre.</div>`;
        return;
      }

      resultsEl.innerHTML = '';
      channels.slice(0, 8).forEach(name => {
        const item = document.createElement('div');
        item.className = 'playlist-artist-item';
        item.innerHTML = `<span>${window.escapeHtml(name)}</span><button type="button">Agregar</button>`;
        item.querySelector('button')?.addEventListener('click', () => {
          this.addArtist(name);
        });
        resultsEl.appendChild(item);
      });
    } catch (e) {
      resultsEl.innerHTML = `<div class="playlist-empty-state">Error buscando artistas.</div>`;
    }
  }

  addArtist(name) {
    const normalized = name.trim();
    if (!normalized) return;
    if (this.selectedArtists.includes(normalized)) return;
    this.selectedArtists.push(normalized);
    this.renderSelectedArtists();
  }

  removeArtist(name) {
    this.selectedArtists = this.selectedArtists.filter(a => a !== name);
    this.renderSelectedArtists();
  }

  renderSelectedArtists() {
    const selectedEl = document.getElementById('djArtistSelected');
    if (!selectedEl) return;
    selectedEl.innerHTML = '';

    if (this.selectedArtists.length === 0) {
      selectedEl.innerHTML = `<div class="playlist-empty-state">Aún no agregas artistas.</div>`;
      return;
    }

    this.selectedArtists.forEach(name => {
      const item = document.createElement('div');
      item.className = 'playlist-artist-item';
      item.innerHTML = `<span>${window.escapeHtml(name)}</span><button type="button">Quitar</button>`;
      item.querySelector('button')?.addEventListener('click', () => this.removeArtist(name));
      selectedEl.appendChild(item);
    });

    if (this.creationMode === 'dj') {
      const previewTitle = document.getElementById('playlistPreviewTitle');
      const previewSubtitle = document.querySelector('.playlist-preview-subtitle');
      const mixName = this.selectedArtists.length > 0
        ? `MIX DJ - ${this.selectedArtists.join(' & ')}`
        : 'MIX DJ';
      if (previewTitle) previewTitle.textContent = mixName;
      if (previewSubtitle) previewSubtitle.textContent = 'MIX DJ automático • 0 canciones';
    }
  }

  async createDJMixPlaylist() {
    if (!window.djEngine?.generateDJPlaylistFromArtists) {
      window.uiUtils?.showNotification?.('DJ no disponible en este momento', 'error');
      return null;
    }
    const playlistData = await window.djEngine.generateDJPlaylistFromArtists(this.selectedArtists);
    if (!playlistData) {
      window.uiUtils?.showNotification?.('No se pudo crear el MIX DJ. Intenta con otro artista.', 'error');
      return null;
    }

    const now = new Date().toISOString();
    const user = this.getCurrentUser();
    const userName = user?.name || 'Usuario';
    const userAvatar = user?.avatar || '';
    return {
      id: `pl_dj_${Date.now()}`,
      globalId: `gpl_dj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: playlistData.name,
      logo: playlistData.logo || null,
      description: playlistData.description,
      creator: {
        key: this.getCurrentUserProfile().key,
        name: `🤖 DJ Seax • ${userName}`,
        avatar: './assets/img/icon.png',
        secondaryAvatar: userAvatar
      },
      likedBy: [],
      likeCount: 0,
      tracks: playlistData.tracks || [],
      createdAt: now,
      updatedAt: now,
      isDJGenerated: true,
      djArtists: this.selectedArtists
    };
  }

  refreshSidebar() {
    this.loadPlaylists();
    const list = document.querySelector('.playlist-list');
    if (!list) return;

    list.innerHTML = '';

    if (this.playlists.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'playlist-item';
      empty.textContent = 'Sin playlists';
      empty.style.opacity = '0.6';
      list.appendChild(empty);
    }

    if (this.playlists.length > 0) {
      this.playlists.forEach(playlist => {
        const item = document.createElement('div');
        item.className = 'playlist-item playlist-item-row';
        item.innerHTML = `
          <div class="playlist-item-cover">
            ${this.getPlaylistCoverHtml(playlist, 'small')}
          </div>
          <span>${window.escapeHtml(playlist.name)}</span>
        `;
        item.addEventListener('click', () => this.showPlaylist(playlist.id));
        list.appendChild(item);
      });
    }

    const likedPlaylists = this.getGlobalPlaylists().filter(pl => this.isPlaylistLiked(pl));
    if (likedPlaylists.length > 0) {
      const divider = document.createElement('div');
      divider.className = 'playlist-sidebar-divider';
      divider.textContent = 'Playlists que te gustan';
      list.appendChild(divider);

      likedPlaylists.forEach(playlist => {
        const item = document.createElement('div');
        item.className = 'playlist-item playlist-item-row';
        item.innerHTML = `
          <div class="playlist-item-cover">
            ${this.getPlaylistCoverHtml(playlist, 'small')}
          </div>
          <span>${window.escapeHtml(playlist.name)}</span>
        `;
        item.addEventListener('click', () => this.showPlaylist(playlist.globalId || playlist.id));
        list.appendChild(item);
      });
    }

    if (document.querySelector('.playlists-page')) {
      this.renderPlaylistsHome();
    }
  }

  migrateDJCreators() {
    const user = this.getCurrentUser();
    if (!user) return;
    const userKey = this.buildUserKeyFromUser(user);
    const userAvatar = user.avatar || '';
    let changed = false;
    this.loadPlaylists();
    this.playlists.forEach(p => {
      if (!p?.isDJGenerated) return;
      if (p.creator?.key === userKey) {
        if (!p.creator.avatar) {
          p.creator.avatar = './assets/img/icon.png';
          changed = true;
        }
        if (!p.creator.secondaryAvatar) {
          p.creator.secondaryAvatar = userAvatar;
          changed = true;
        }
      }
    });
    if (changed) this.savePlaylists();
  }

  deletePlaylistEverywhere(id) {
    if (!id) return;
    const globalList = this.getGlobalPlaylists();
    const filteredGlobal = globalList.filter(p => (p.globalId || p.id) !== id);
    if (filteredGlobal.length !== globalList.length) {
      this.saveGlobalPlaylists(filteredGlobal);
    }
    this.loadPlaylists();
    const filteredLocal = this.playlists.filter(p => (p.globalId || p.id) !== id);
    if (filteredLocal.length !== this.playlists.length) {
      this.playlists = filteredLocal;
      this.savePlaylists();
    }
    this.refreshSidebar();
    if (window.libraryManager?.renderGlobalPlaylists) {
      window.libraryManager.renderGlobalPlaylists();
    }
  }

  renderPlaylistsHome() {
    this.loadPlaylists();
    const userKey = this.getCurrentUserProfile().key;
    const globalOwned = (this.getGlobalPlaylists() || []).filter(p => (p.creator?.key || '') === userKey);
    const combined = [...this.playlists];
    globalOwned.forEach(pl => {
      if (!combined.find(p => (p.globalId || p.id) === (pl.globalId || pl.id))) {
        combined.push(pl);
      }
    });

    const userGrid = document.getElementById('userPlaylistsGrid');
    const userCount = document.getElementById('userPlaylistsCount');
    const userEmpty = document.getElementById('userPlaylistsEmpty');

    if (userCount) {
      userCount.textContent = `${combined.length} playlists`;
    }

    if (userGrid) {
      userGrid.innerHTML = '';
      if (combined.length === 0) {
        userEmpty?.classList.remove('hidden');
      } else {
        userEmpty?.classList.add('hidden');
        combined.forEach(playlist => {
          const card = document.createElement('div');
          card.className = 'global-playlist-card playlist-user-card';
          card.tabIndex = 0;
          card.setAttribute('role', 'button');
          card.setAttribute('aria-label', `Playlist ${playlist.name}`);
          const coverHtml = this.getPlaylistCoverHtml(playlist, 'large');
          const likeCount = playlist.likeCount || 0;
          const creatorName = playlist.creator?.name || 'Tu';
          const trackCount = (playlist.tracks || []).length;

          card.innerHTML = `
            <div class="global-playlist-cover">
              ${coverHtml}
              <div class="global-like-count">${trackCount} canciones</div>
            </div>
            <div class="global-playlist-info">
              <div class="global-playlist-title">${window.escapeHtml(playlist.name)}</div>
              <div class="playlist-card-meta">
                <span>${window.escapeHtml(creatorName)}</span>
                <span class="likes"><i class="fas fa-heart"></i> ${likeCount}</span>
              </div>
            </div>
          `;

          card.addEventListener('click', () => {
            this.showPlaylist(playlist.id);
          });

          userGrid.appendChild(card);
        });
      }
    }

    if (window.libraryManager?.renderGlobalPlaylists) {
      window.libraryManager.renderGlobalPlaylists();
    }

    if (window.renderDJPlaylists) {
      window.renderDJPlaylists();
    }
  }

  showPlaylist(id) {
    this.loadPlaylists();
    let playlist = this.playlists.find(p => p.id === id);
    let isGlobal = false;
    if (!playlist) {
      const global = this.getGlobalPlaylists();
      playlist = global.find(p => p.globalId === id || p.id === id);
      isGlobal = !!playlist;
    }
    if (!playlist) return;

    this.activePlaylistId = id;
    this.activePlaylistIsGlobal = isGlobal;
    this.trackFilterQuery = '';

    if (window.navigationHistory) {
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

    const count = playlist.tracks.length;
    const description = playlist.description || 'Lista personalizada';
    const globalMatch = playlist.globalId
      ? this.getGlobalPlaylists().find(p => p.globalId === playlist.globalId)
      : null;
    const creator = playlist.creator || globalMatch?.creator || { name: 'Usuario', avatar: '' };
    const currentKey = this.getCurrentUserProfile().key;
    const isOwnerKey = (creator.key || '') === currentKey;
    const isDJReadOnly = !!playlist.readOnly;
    const canEdit = isOwnerKey && !isDJReadOnly;
    const canDelete = isOwnerKey && !isDJReadOnly;
    this.activeIsOwner = canEdit;
    const creatorAvatar = creator.avatar
      ? `<img src="${window.escapeHtml(creator.avatar)}" alt="">`
      : `<i class="fas fa-user"></i>`;
    const creatorSecondaryAvatar = creator.secondaryAvatar
      ? `<img src="${window.escapeHtml(creator.secondaryAvatar)}" alt="">`
      : '';
    const creatorAvatarHtml = creatorSecondaryAvatar
      ? `<span class="creator-avatar-group">
           <span class="creator-avatar primary">${creatorAvatar}</span>
           <span class="creator-avatar secondary">${creatorSecondaryAvatar}</span>
         </span>`
      : `<span class="creator-avatar">${creatorAvatar}</span>`;
    const likeCount = globalMatch?.likeCount ?? playlist.likeCount ?? 0;
    const liked = globalMatch ? this.isPlaylistLiked(globalMatch) : this.isPlaylistLiked(playlist);

    // ⭐ Generar botones según permisos
    // ⭐ Botón de like solo si NO es dueño
    const likeButton = !isOwnerKey ? `
      <button class="playlist-like-btn ${liked ? 'liked' : ''}" id="playlistLikeBtn" title="Me gusta esta playlist">
        <i class="${liked ? 'fas' : 'far'} fa-heart"></i>
        <span>${likeCount}</span>
      </button>
    ` : `<span class="playlist-like-count"><i class="fas fa-heart"></i> ${likeCount}</span>`;
    
    // ⭐ Panel de agregar solo para dueños
    const addPanelHtml = canEdit ? `
      <div class="playlist-add-panel">
        <h3>Agregar canciones</h3>
        <div class="playlist-form-group">
          <input type="text" id="playlistAddSearch" placeholder="Buscar en favoritos e historial">
        </div>
        <div class="playlist-add-list" id="playlistAddList"></div>
      </div>
    ` : '';
    
    // ⭐ Botón agregar actual solo para dueños
    const addCurrentBtn = canEdit ? `
      <button class="playlist-action-btn ghost" id="playlistAddCurrent"><i class="fas fa-plus"></i> Agregar actual</button>
    ` : '';

    const ownerButtons = `
      ${canEdit ? `<button class="playlist-action-btn ghost" id="playlistEdit"><i class="fas fa-pen"></i> Editar</button>` : ''}
      ${canDelete ? `<button class="playlist-action-btn ghost" id="playlistDelete"><i class="fas fa-trash"></i> Eliminar</button>` : ''}
    `;

    contentArea.innerHTML = `
      <div class="playlist-page">
        <div class="playlist-hero">
          <div class="playlist-hero-cover">
            ${this.getPlaylistCoverHtml(playlist, 'large')}
          </div>
          <div class="playlist-hero-info">
            <span class="home-hero-greeting">Playlist</span>
            <h1>${window.escapeHtml(playlist.name)}</h1>
            <p id="playlistHeroSummary">${window.escapeHtml(description)} • ${count} canciones</p>
            <div class="playlist-creator">
              ${creatorAvatarHtml}
              <span class="creator-name">Creada por ${window.escapeHtml(creator.name || 'Usuario')}</span>
              ${likeButton}
            </div>
            <div class="playlist-hero-actions">
              <button class="playlist-action-btn primary" id="playlistPlay"><i class="fas fa-play"></i> Reproducir</button>
              <button class="playlist-action-btn ghost" id="playlistShuffle"><i class="fas fa-random"></i> Aleatorio</button>
              <button class="playlist-action-btn ghost" id="playlistAddToQueue" title="Añadir todas a la cola"><i class="fas fa-list-ul"></i> Añadir a cola</button>
              ${ownerButtons}
              <button class="playlist-action-btn ghost" id="playlistExport" title="Exportar playlist en JSON"><i class="fas fa-file-export"></i> Exportar</button>
              <button class="playlist-action-btn ghost" id="playlistCopy"><i class="fas fa-copy"></i> Copiar</button>
            </div>
          </div>
        </div>

        <div class="playlist-content ${!canEdit ? 'full-width' : ''}">
          <div class="playlist-tracks">
            <div class="playlist-tracks-header">
              <h3>Canciones</h3>
              <div class="playlist-tracks-tools">
                <div class="playlist-filter-wrap">
                  <i class="fas fa-search" aria-hidden="true"></i>
                  <input type="text" class="playlist-filter-input" id="playlistTracksFilter" placeholder="Filtrar canciones..." aria-label="Filtrar canciones de la playlist">
                </div>
                ${addCurrentBtn}
              </div>
            </div>
            <div class="playlist-track-list" id="playlistTrackList"></div>
          </div>
          ${addPanelHtml}
        </div>
      </div>
    `;

    this.renderPlaylistTracks(playlist);
    if (canEdit) {
      this.renderAddCandidates(playlist);
    }
    this.bindPlaylistActions(playlist, canEdit, canDelete);
  }
  bindPlaylistActions(playlist, canEdit = false, canDelete = false) {
    document.getElementById('playlistPlay')?.addEventListener('click', () => this.playPlaylist(playlist, false));
    document.getElementById('playlistShuffle')?.addEventListener('click', () => this.playPlaylist(playlist, true));
    document.getElementById('playlistAddToQueue')?.addEventListener('click', () => this.addPlaylistToQueue(playlist));
    document.getElementById('playlistExport')?.addEventListener('click', () => this.exportPlaylist(playlist));
    document.getElementById('playlistCopy')?.addEventListener('click', () => this.openCopyModal(playlist));

    const trackFilterInput = document.getElementById('playlistTracksFilter');
    trackFilterInput?.addEventListener('input', (e) => {
      this.trackFilterQuery = e.target.value.trim().toLowerCase();
      this.renderPlaylistTracks(playlist);
    });
    
    // ⭐ Like de playlist - solo si NO es dueño
    if (!canEdit || !this.activeIsOwner) {
      document.getElementById('playlistLikeBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.togglePlaylistLike(playlist);
        this.refreshSidebar();
        this.showPlaylist(playlist.id);
      });
    }
    
    // ⭐ Acciones de dueño
    if (canEdit) {
      document.getElementById('playlistEdit')?.addEventListener('click', () => this.openModal(playlist));
      if (canDelete) {
        document.getElementById('playlistDelete')?.addEventListener('click', () => this.deletePlaylist(playlist.id));
      }
      document.getElementById('playlistAddCurrent')?.addEventListener('click', () => {
        if (window.appState && window.appState.currentTrack) {
          this.addTrackToPlaylist(playlist.id, window.appState.currentTrack);
        }
      });

      const searchInput = document.getElementById('playlistAddSearch');
      if (searchInput) {
        searchInput.addEventListener('input', () => {
          const query = searchInput.value.trim();
          this.searchQuery = query;
          if (this.searchTimer) clearTimeout(this.searchTimer);
          this.searchTimer = setTimeout(() => {
            if (query.length >= 2) {
              this.searchYouTubeForPlaylist(query, playlist);
            } else {
              this.searchResults = [];
              this.searchLoading = false;
              this.renderAddCandidates(playlist);
            }
          }, 350);
        });
      }
    }
  }

  async deletePlaylist(id) {
    const confirmed = window.showConfirmModal
      ? await window.showConfirmModal({
          title: 'Eliminar playlist',
          message: '¿Seguro que deseas eliminar esta playlist? Esta acción no se puede deshacer.',
          confirmText: 'Eliminar',
          cancelText: 'Cancelar',
          danger: true
        })
      : confirm('¿Eliminar esta playlist?');
    if (!confirmed) return;
    this.loadPlaylists();
    const removed = this.playlists.find(p => p.id === id);
    this.playlists = this.playlists.filter(p => p.id !== id);
    this.savePlaylists();
    if (removed?.globalId) {
      const global = this.getGlobalPlaylists().filter(p => p.globalId !== removed.globalId);
      this.saveGlobalPlaylists(global);
    }
    this.refreshSidebar();
    if (window.navigationHistory) {
      window.navigationHistory.loadPage('home', false);
    }
  }

  openCopyModal(playlist) {
    const modal = document.getElementById('playlistCopyModal');
    const list = document.getElementById('playlistCopyList');
    const closeBtn = document.getElementById('playlistCopyClose');
    const cancelBtn = document.getElementById('playlistCopyCancel');
    if (!modal || !list) return;

    list.innerHTML = '';
    const accounts = this.getAccountsList();
    const currentKey = this.getStorageKey();

    if (accounts.length === 0) {
      list.innerHTML = `<div class="playlist-empty-state">No hay cuentas destino disponibles.</div>`;
    } else {
      accounts.forEach(acc => {
        const targetKey = this.getStorageKeyForUser(acc.user);
        const disabled = targetKey === currentKey;
        const item = document.createElement('div');
        item.className = 'account-switch-item';
        item.innerHTML = `
          <div class="account-avatar">
            ${acc.user.avatar ? `<img src="${window.escapeHtml(acc.user.avatar)}" alt="">` : `<i class="fas fa-user"></i>`}
          </div>
          <div class="account-info">
            <div class="account-name">${window.escapeHtml(acc.user.name || 'Usuario')}</div>
            <div class="account-email">${window.escapeHtml(acc.user.email || acc.user.handle || 'sin correo')}</div>
          </div>
          <div class="account-actions">
            <button class="account-use-btn" ${disabled ? 'disabled' : ''}>Copiar</button>
          </div>
        `;
        item.querySelector('.account-use-btn')?.addEventListener('click', () => {
          this.copyPlaylistToAccount(playlist, acc.user);
          modal.classList.remove('active');
        });
        list.appendChild(item);
      });
    }

    closeBtn?.addEventListener('click', () => modal.classList.remove('active'));
    cancelBtn?.addEventListener('click', () => modal.classList.remove('active'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('active');
    });
    modal.classList.add('active');
  }

  getAccountsList() {
    try {
      const raw = localStorage.getItem('seaxmusic_accounts');
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  copyPlaylistToAccount(playlist, user) {
    if (!playlist || !user) return;
    const targetKey = this.getStorageKeyForUser(user);
    let targetPlaylists = [];
    try {
      const raw = localStorage.getItem(targetKey);
      targetPlaylists = raw ? JSON.parse(raw) : [];
    } catch (e) {
      targetPlaylists = [];
    }
    targetPlaylists.unshift({
      ...playlist,
      id: `pl_${Date.now()}`,
      name: `${playlist.name} (copia)`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    localStorage.setItem(targetKey, JSON.stringify(targetPlaylists));
  }

  renderPlaylistTracks(playlist) {
    const list = document.getElementById('playlistTrackList');
    if (!list) return;

    list.innerHTML = '';

    if (playlist.tracks.length === 0) {
      list.innerHTML = `<div class="playlist-empty-state">Aún no hay canciones en esta playlist.</div>`;
      return;
    }

    const query = (this.trackFilterQuery || '').trim();
    const indexedTracks = playlist.tracks
      .map((track, originalIndex) => ({ track, originalIndex }))
      .filter(({ track }) => {
        if (!query) return true;
        const title = (track.title || '').toLowerCase();
        const artist = (track.artist || track.channel || '').toLowerCase();
        return title.includes(query) || artist.includes(query);
      });

    if (indexedTracks.length === 0) {
      list.innerHTML = `<div class="playlist-empty-state">Ninguna canción coincide con "${window.escapeHtml(query)}".</div>`;
      return;
    }

    const isOwner = !!this.activeIsOwner && !query;
    indexedTracks.forEach(({ track, originalIndex: index }) => {
      const item = document.createElement('div');
      item.className = 'playlist-track-item';
      if (isOwner) {
        item.setAttribute('draggable', 'true');
      }
      item.dataset.index = index;
      item.dataset.videoId = track.videoId || '';
      item.tabIndex = 0;
      item.setAttribute('role', 'button');
      item.setAttribute('aria-label', `${track.title || 'Sin título'} — ${track.artist || track.channel || 'SeaxMusic'}`);
      
      // ⭐ Verificar favorito de forma segura
      const liked = window.favoritesManager?.isFavorite?.(track.videoId) || false;
      
      item.innerHTML = `
        <div class="playlist-track-drag ${isOwner ? '' : 'disabled'}"><i class="fas fa-grip-vertical"></i></div>
        <div class="playlist-track-cover"><img src="${window.escapeHtml(track.thumbnail || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`)}" alt=""></div>
        <div class="playlist-track-info">
          <span class="playlist-track-title">${window.escapeHtml(track.title) || 'Sin título'}</span>
          <span class="playlist-track-artist">${window.escapeHtml(track.artist || track.channel) || 'SeaxMusic'}</span>
        </div>
        <div class="playlist-track-duration">${track.duration || ''}</div>
        <div class="playlist-track-actions">
          <button class="playlist-like-btn ${liked ? 'liked' : ''}" title="Me gusta">
            <i class="${liked ? 'fas' : 'far'} fa-heart"></i>
          </button>
          <button class="playlist-add-queue-btn" title="Añadir a la cola">
            <i class="fas fa-plus"></i>
          </button>
          <button data-action="remove" ${isOwner ? '' : 'disabled'}><i class="fas fa-times"></i></button>
        </div>
      `;
      
      // ⭐ Click handler para like con actualización visual inmediata
      const likeBtn = item.querySelector('.playlist-like-btn');
      likeBtn?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!window.favoritesManager) return;
        
        const isLiked = await window.favoritesManager.toggleFavorite(track);
        
        // Actualizar botón visual
        likeBtn.classList.toggle('liked', isLiked);
        const icon = likeBtn.querySelector('i');
        if (icon) {
          icon.className = isLiked ? 'fas fa-heart' : 'far fa-heart';
        }
        if (isLiked) {
          window.playLikeAnimation?.(likeBtn);
        }
        
        // Sincronizar con otros lugares
        if (window.musicPlayer?.updateLikeButton) {
          window.musicPlayer.updateLikeButton();
        }
        if (window.nowPlayingManager?.updateLikeButton) {
          window.nowPlayingManager.updateLikeButton();
        }
        if (window.libraryManager?.refresh) {
          window.libraryManager.refresh();
        }
      });

      // ⭐ Click handler para añadir a la cola
      const addQueueBtn = item.querySelector('.playlist-add-queue-btn');
      addQueueBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        window.addToQueue(track);
      });
      
      item.querySelector('[data-action="remove"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isOwner) this.removeTrackFromPlaylist(playlist.id, track.videoId);
      });
      
      // ⭐ Click en el track para reproducir desde esa posición
      item.addEventListener('click', (e) => {
        // Evitar reproducir si se hizo click en botones
        if (e.target.closest('button') || e.target.closest('.playlist-track-actions')) return;
        this.playTrackFromPlaylist(playlist, index);
      });
      
      if (isOwner) {
        item.addEventListener('dragstart', (e) => this.handleDragStart(e));
        item.addEventListener('dragover', (e) => this.handleDragOver(e));
        item.addEventListener('drop', (e) => this.handleDrop(e, playlist.id));
        item.addEventListener('dragend', (e) => this.handleDragEnd(e));
      }
      list.appendChild(item);
    });
  }

  renderAddCandidates(playlist) {
    const list = document.getElementById('playlistAddList');
    if (!list) return;

    const query = (document.getElementById('playlistAddSearch')?.value || '').trim().toLowerCase();
    let candidates = [];

    if (query.length >= 2 && this.searchResults.length > 0) {
      candidates = this.searchResults;
    } else if (query.length >= 2 && this.searchLoading) {
      list.innerHTML = `<div class="playlist-empty-state">Buscando en SeaxMusic...</div>`;
      return;
    } else {
      const favorites = (window.appState?.favorites || []);
      const history = (window.appState?.recentHistory || []);
      candidates = [...favorites, ...history].filter(track => track?.videoId);
    }

    list.innerHTML = '';

    if (candidates.length === 0) {
      list.innerHTML = `<div class="playlist-empty-state">No hay canciones para agregar.</div>`;
      return;
    }

    candidates.slice(0, 20).forEach(track => {
      const exists = playlist.tracks.some(t => t.videoId === track.videoId);
      const item = document.createElement('div');
      item.className = 'playlist-add-item';
      const thumbSrc = track.thumbnail || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
      const safeTitle = window.escapeHtml(track.title) || 'Sin t\u00edtulo';
      const safeArtist = window.escapeHtml(track.artist || track.channel) || 'SeaxMusic';
      item.innerHTML = `
        <img src="${window.escapeHtml(thumbSrc)}" alt="">
        <div>
          <div class="playlist-track-title">${safeTitle}</div>
          <div class="playlist-track-artist">${safeArtist}</div>
        </div>
        <button ${exists ? 'disabled' : ''}><i class="fas fa-plus"></i></button>
      `;
      item.querySelector('button')?.addEventListener('click', () => this.addTrackToPlaylist(playlist.id, track));
      list.appendChild(item);
    });
  }

  async searchYouTubeForPlaylist(query, playlist) {
    if (!window.electronAPI?.searchYouTube) return;
    this.searchLoading = true;
    this.searchResults = [];
    this.renderAddCandidates(playlist);
    try {
      const response = await window.electronAPI.searchYouTube(query);
      if (response?.success && Array.isArray(response.videos)) {
        this.searchResults = response.videos.map(video => ({
          videoId: video.videoId,
          title: video.title,
          artist: video.channel || video.artist || 'SeaxMusic',
          channel: video.channel || video.artist || 'SeaxMusic',
          thumbnail: video.thumbnail,
          duration: video.duration || ''
        }));
      }
    } catch (e) {
      console.error('[PLAYLIST] Error buscando en SeaxMusic:', e);
    } finally {
      this.searchLoading = false;
      this.renderAddCandidates(playlist);
    }
  }

  findPlaylistById(id) {
    this.loadPlaylists();
    let playlist = this.playlists.find(p => p.id === id);
    if (playlist) {
      return { playlist, isGlobal: false, globalList: null };
    }
    const globalList = this.getGlobalPlaylists();
    playlist = globalList.find(p => p.globalId === id || p.id === id);
    if (playlist) {
      return { playlist, isGlobal: true, globalList };
    }
    return { playlist: null, isGlobal: false, globalList: null };
  }

  persistPlaylistUpdate(playlist, isGlobal, globalList) {
    playlist.updatedAt = new Date().toISOString();
    if (isGlobal) {
      const list = globalList || this.getGlobalPlaylists();
      const idx = list.findIndex(p => p.globalId === playlist.globalId || p.id === playlist.id);
      if (idx !== -1) {
        list[idx] = playlist;
      }
      this.saveGlobalPlaylists(list);
    } else {
      this.savePlaylists();
      this.upsertGlobalPlaylist(playlist);
    }
  }

  refreshActivePlaylistView(playlist) {
    const currentId = playlist?.id || playlist?.globalId;
    if (!currentId || (this.activePlaylistId !== currentId && this.activePlaylistId !== playlist.id && this.activePlaylistId !== playlist.globalId)) {
      this.showPlaylist(currentId);
      return;
    }
    const summaryEl = document.getElementById('playlistHeroSummary');
    if (summaryEl) {
      const description = playlist.description || 'Lista personalizada';
      summaryEl.textContent = `${description} • ${playlist.tracks.length} canciones`;
    }
    const coverEl = document.querySelector('.playlist-hero-cover');
    if (coverEl) {
      coverEl.innerHTML = this.getPlaylistCoverHtml(playlist, 'large');
    }
    this.renderPlaylistTracks(playlist);
    if (this.activeIsOwner) {
      this.renderAddCandidates(playlist);
    }
  }

  addPlaylistToQueue(playlist) {
    if (!playlist?.tracks?.length || !window.appState) return;
    if (!Array.isArray(window.appState.playQueue)) {
      window.appState.playQueue = [];
    }
    let added = 0;
    playlist.tracks.forEach((track) => {
      if (!track?.videoId) return;
      if (window.appState.playQueue.some(item => item.videoId === track.videoId)) return;
      window.appState.playQueue.push(track);
      if (window.appState.originalPlayQueue) {
        window.appState.originalPlayQueue.push(track);
      }
      added++;
    });
    window.invalidateDjPreload?.();
    window.musicPlayer?.updateSkipPreviews?.();
    if (window.nowPlayingManager?.queuePanel?.classList.contains('active')) {
      window.nowPlayingManager.renderQueue();
    }
    window.uiUtils?.showNotification?.(
      added > 0
        ? `Añadidas ${added} canciones de "${playlist.name}" a la cola`
        : 'Todas las canciones ya estaban en la cola'
    );
  }

  exportPlaylist(playlist) {
    const io = window.PlaylistIO;
    const payload = io?.buildExportablePlaylist
      ? io.buildExportablePlaylist(playlist)
      : {
          format: 'seaxmusic-playlist-v1',
          name: playlist?.name || 'Playlist',
          description: playlist?.description || '',
          tracks: playlist?.tracks || []
        };
    if (!payload) return;

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (payload.name || 'playlist').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_') || 'playlist';
    a.href = url;
    a.download = `${safeName}.seaxplaylist.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    window.uiUtils?.showNotification?.(`Playlist "${payload.name}" exportada`);
  }

  importPlaylistFromJson(rawJson) {
    const io = window.PlaylistIO;
    if (!io?.parseImportedPlaylist) return;
    const result = io.parseImportedPlaylist(rawJson);
    if (!result.success) {
      window.uiUtils?.showNotification?.(result.error || 'No se pudo importar la playlist', 'error');
      return;
    }

    this.loadPlaylists();
    const now = new Date().toISOString();
    const created = {
      id: `pl_${Date.now()}`,
      globalId: `gpl_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: result.playlist.name,
      description: result.playlist.description,
      logo: '',
      creator: this.getCurrentUserProfile(),
      likedBy: [],
      likeCount: 0,
      tracks: result.playlist.tracks,
      createdAt: now,
      updatedAt: now
    };
    this.playlists.unshift(created);
    this.savePlaylists();
    this.upsertGlobalPlaylist(created);
    this.refreshSidebar();
    this.renderPlaylistsHome();
    window.uiUtils?.showNotification?.(`Importada "${created.name}" (${created.tracks.length} canciones)`);
  }

  addTrackToPlaylist(playlistId, track) {
    if (!track || !track.videoId) return;

    const result = this.findPlaylistById(playlistId);
    const playlist = result.playlist;
    if (!playlist) return;

    if (playlist.tracks.some(t => t.videoId === track.videoId)) return;

    playlist.tracks.push({
      videoId: track.videoId,
      title: track.title || 'Sin título',
      artist: track.artist || track.channel || 'SeaxMusic',
      channel: track.channel || track.artist || 'SeaxMusic',
      thumbnail: track.thumbnail || '',
      duration: track.duration || ''
    });
    this.persistPlaylistUpdate(playlist, result.isGlobal, result.globalList);
    this.refreshSidebar();
    this.refreshActivePlaylistView(playlist);
  }

  removeTrackFromPlaylist(playlistId, videoId) {
    const result = this.findPlaylistById(playlistId);
    const playlist = result.playlist;
    if (!playlist) return;

    playlist.tracks = playlist.tracks.filter(track => track.videoId !== videoId);
    this.persistPlaylistUpdate(playlist, result.isGlobal, result.globalList);
    this.refreshSidebar();
    this.refreshActivePlaylistView(playlist);
  }

  handleDragStart(e) {
    const item = e.target.closest('.playlist-track-item');
    if (!item) return;
    item.classList.add('dragging');
    e.dataTransfer.setData('text/plain', item.dataset.index);
    e.dataTransfer.effectAllowed = 'move';
  }

  handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }

  handleDrop(e, playlistId) {
    e.preventDefault();
    const fromIndex = parseInt(e.dataTransfer.getData('text/plain'), 10);
    const target = e.target.closest('.playlist-track-item');
    if (!target) return;
    const toIndex = parseInt(target.dataset.index, 10);
    if (Number.isNaN(fromIndex) || Number.isNaN(toIndex) || fromIndex === toIndex) return;

    const result = this.findPlaylistById(playlistId);
    const playlist = result.playlist;
    if (!playlist) return;

    const [moved] = playlist.tracks.splice(fromIndex, 1);
    playlist.tracks.splice(toIndex, 0, moved);
    this.persistPlaylistUpdate(playlist, result.isGlobal, result.globalList);
    this.refreshSidebar();
    this.refreshActivePlaylistView(playlist);
  }

  handleDragEnd(e) {
    const item = e.target.closest('.playlist-track-item');
    if (item) item.classList.remove('dragging');
  }

  playPlaylist(playlist, shuffle = false) {
    if (!playlist || playlist.tracks.length === 0) return;

    const queue = [...playlist.tracks];
    if (shuffle) {
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
    }

    if (window.setPlayQueue) {
      window.setPlayQueue(queue, 0);
    }

    this.setSequenceFromPlaylist(playlist);
    
    // ⭐ Guardar info de playlist actual para cover y Discord
    this.currentPlayingPlaylist = playlist;

    const first = queue[0];
    
    // ⭐ Obtener cover de la playlist
    const playlistCover = this.getPlaylistCover(playlist);
    const playlistDiscordCover = this.getPlaylistDiscordCover(playlist);
    
    // ⭐ Crear info de playlist para enviar a main
    const playlistInfo = {
      name: playlist.name,
      cover: playlistCover,
      discordCover: playlistDiscordCover,
      id: playlist.id || playlist.globalId
    };
    
    // ⭐ Actualizar UI del reproductor con info de playlist
    this.updatePlayerUIForPlaylist(first, playlistInfo);
    
    if (window.electronAPI) {
      // ⭐ Establecer playlist actual
      if (window.electronAPI.setCurrentPlaylist) {
        window.electronAPI.setCurrentPlaylist(playlistInfo);
      }
      
      // ⭐ Reproducir con info de playlist
      if (window.electronAPI.playAudioWithPlaylist) {
        window.electronAPI.playAudioWithPlaylist(
          `https://www.youtube.com/watch?v=${first.videoId}`,
          first.title || 'Sin título',
          first.artist || first.channel || 'SeaxMusic',
          playlistInfo
        );
      } else if (window.electronAPI.playAudio) {
        window.electronAPI.playAudio(
          `https://www.youtube.com/watch?v=${first.videoId}`,
          first.title || 'Sin título',
          first.artist || first.channel || 'SeaxMusic'
        );
      }
    }
  }
  
  // ⭐ Obtener URL del cover de la playlist (soporta collage JSON)
  getPlaylistCover(playlist) {
    if (playlist.logo) {
      // Si es un JSON de collage, extraer la primera imagen
      if (playlist.logo.startsWith('{')) {
        try {
          const parsed = JSON.parse(playlist.logo);
          if (parsed.type === 'collage' && parsed.images?.length > 0) {
            return parsed.images[0];
          }
        } catch (e) {}
      }
      return playlist.logo;
    }
    // Usar thumbnail del primer track como fallback
    if (playlist.tracks && playlist.tracks.length > 0) {
      const firstTrack = playlist.tracks[0];
      return firstTrack.thumbnail || `https://i.ytimg.com/vi/${firstTrack.videoId}/hqdefault.jpg`;
    }
    return null;
  }

  // 🎧 Cover optimizado para Discord (solo URLs http/https)
  getPlaylistDiscordCover(playlist) {
    if (!playlist) return null;

    const logo = playlist.logo || '';
    if (logo && logo.startsWith('http')) {
      return logo;
    }
    if (logo && logo.startsWith('{')) {
      try {
        const parsed = JSON.parse(logo);
        if (parsed.type === 'collage' && Array.isArray(parsed.images)) {
          const firstHttp = parsed.images.find(img => typeof img === 'string' && img.startsWith('http'));
          if (firstHttp) return firstHttp;
        }
      } catch (e) {}
    }

    if (playlist.tracks && playlist.tracks.length > 0) {
      const firstTrack = playlist.tracks[0];
      return firstTrack.thumbnail || `https://i.ytimg.com/vi/${firstTrack.videoId}/hqdefault.jpg`;
    }

    return null;
  }
  
  // ⭐ Actualizar UI del reproductor para playlist
  updatePlayerUIForPlaylist(track, playlistInfo) {
    // Actualizar appState
    if (window.appState) {
      window.appState.currentTrack = {
        videoId: track.videoId,
        title: track.title,
        artist: track.artist || track.channel || 'SeaxMusic',
        thumbnail: playlistInfo.cover || track.thumbnail || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`,
        playlistName: playlistInfo.name
      };
    }
    
    // Actualizar elementos del reproductor
    const trackNameEl = document.getElementById('trackName');
    const trackArtistEl = document.getElementById('trackArtist');
    const trackImageEl = document.getElementById('trackImage');
    
    if (trackNameEl) trackNameEl.textContent = track.title || 'Sin título';
    if (trackArtistEl) trackArtistEl.textContent = track.artist || track.channel || 'SeaxMusic';
    
    // ⭐ Usar cover de playlist si está disponible
    if (trackImageEl && playlistInfo.cover) {
      trackImageEl.src = playlistInfo.cover;
    } else if (trackImageEl) {
      trackImageEl.src = track.thumbnail || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
    }
    
    // Actualizar botón like
    if (window.updateLikeButton) {
      window.updateLikeButton();
    }
  }
  
  // ⭐ Reproducir un track específico de la playlist
  playTrackFromPlaylist(playlist, trackIndex) {
    if (!playlist || !playlist.tracks || trackIndex < 0 || trackIndex >= playlist.tracks.length) return;
    
    const queue = [...playlist.tracks];
    
    if (window.setPlayQueue) {
      window.setPlayQueue(queue, trackIndex);
    }
    
    this.setSequenceFromPlaylist(playlist);
    this.currentPlayingPlaylist = playlist;
    
    const track = queue[trackIndex];
    const playlistCover = this.getPlaylistCover(playlist);
    const playlistDiscordCover = this.getPlaylistDiscordCover(playlist);

    const playlistInfo = {
      name: playlist.name,
      cover: playlistCover,
      discordCover: playlistDiscordCover,
      id: playlist.id || playlist.globalId
    };
    
    // ⭐ Actualizar UI del reproductor
    this.updatePlayerUIForPlaylist(track, playlistInfo);
    
    if (window.electronAPI) {
      if (window.electronAPI.setCurrentPlaylist) {
        window.electronAPI.setCurrentPlaylist(playlistInfo);
      }
      
      if (window.electronAPI.playAudioWithPlaylist) {
        window.electronAPI.playAudioWithPlaylist(
          `https://www.youtube.com/watch?v=${track.videoId}`,
          track.title || 'Sin título',
          track.artist || track.channel || 'SeaxMusic',
          playlistInfo
        );
      } else if (window.electronAPI.playAudio) {
        window.electronAPI.playAudio(
          `https://www.youtube.com/watch?v=${track.videoId}`,
          track.title || 'Sin título',
          track.artist || track.channel || 'SeaxMusic'
        );
      }
    }
  }

  setSequenceFromPlaylist(playlist) {
    const userList = this.playlists.map(p => p.id);
    let index = userList.indexOf(playlist.id);
    let source = 'user';
    let list = userList;

    if (index === -1) {
      const global = this.getGlobalPlaylists();
      list = global.map(p => p.globalId || p.id);
      const key = playlist.globalId || playlist.id;
      index = list.indexOf(key);
      source = 'global';
    }

    if (index === -1) return;
    this.sequence = { list, index, source };
  }

  playNextPlaylistInSequence() {
    if (!this.sequence || !this.sequence.list.length) return false;
    const nextIndex = this.sequence.index + 1;
    if (nextIndex >= this.sequence.list.length) {
      this.sequence = null;
      return false;
    }
    const nextId = this.sequence.list[nextIndex];
    this.sequence.index = nextIndex;
    this.showPlaylist(nextId);
    const sourceList = this.sequence.source === 'global'
      ? this.getGlobalPlaylists()
      : this.playlists;
    const nextPlaylist = sourceList.find(p => (p.globalId || p.id) === nextId);
    if (!nextPlaylist || nextPlaylist.tracks.length === 0) return false;
    this.playPlaylist(nextPlaylist, false);
    return true;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    window.playlistManager = new PlaylistManager();
  });
} else {
  window.playlistManager = new PlaylistManager();
}
