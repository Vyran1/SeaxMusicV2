// User Management Logic

function stripStoredCredentials(value) {
  if (Array.isArray(value)) return value.map(stripStoredCredentials);
  if (!value || typeof value !== 'object') return value;
  const safe = {};
  for (const [key, entry] of Object.entries(value)) {
    if (/password|token|secret|authorization/i.test(key)) continue;
    safe[key] = stripStoredCredentials(entry);
  }
  return safe;
}

class UserManager {
  constructor() {
    this.user = null;
    this.loginWindow = null;
    this.clickOutsideHandlerAdded = false; // Flag para evitar múltiples handlers
    this.loginNotificationShown = false; // Flag para evitar múltiples notificaciones
    this.contentReloadInProgress = false; // Flag para evitar múltiples recargas de contenido
    this.lastLoginProcessedAt = 0;
    this.loadUserData();
    this.initializeEventListeners();
    this.updateUserUI();

    // Listen for messages from child windows
    window.addEventListener('message', (event) => this.handleWindowMessage(event));
    
    // Listen for YouTube login from IPC
    if (window.electronAPI && window.electronAPI.onYouTubeUserLoggedIn) {
      window.electronAPI.onYouTubeUserLoggedIn((data) => {
        Logger.debug('[YOUTUBE] Mensaje recibido de YouTube:', data);
        if (data.success) {
          this.handleYouTubeLogin(data.user);
        }
      });
    }
    
    // Listen for YouTube logout from IPC
    if (window.electronAPI && window.electronAPI.onYouTubeUserLoggedOut) {
      window.electronAPI.onYouTubeUserLoggedOut((data) => {
        Logger.debug('[LOGOUT] YouTube logout detectado:', data);
        this.handleYouTubeLogout();
      });
    }
  }

  initializeEventListeners() {
    const userBtn = document.getElementById('userBtn');
    if (userBtn) {
      userBtn.addEventListener('click', () => this.toggleProfileMenu());
    }
  }
  
  getStoredUser() {
    try {
      const userData = localStorage.getItem('seaxmusic_user');
      if (!userData) return null;
      const parsed = JSON.parse(userData);
      const safeUser = stripStoredCredentials(parsed);
      if (JSON.stringify(safeUser) !== JSON.stringify(parsed)) {
        localStorage.setItem('seaxmusic_user', JSON.stringify(safeUser));
      }
      return safeUser;
    } catch (e) {
      console.error('[USER] Error leyendo usuario almacenado:', e);
      return null;
    }
  }
  
  buildUserKey(user) {
    if (!user) return '';
    const name = (user.name || '').trim().toLowerCase();
    const email = (user.email || '').trim().toLowerCase();
    const handle = (user.handle || '').trim().toLowerCase();
    const stable = `${email}|${name}|${handle}`.replace(/\|+$/, '');
    if (stable && stable !== '||') return stable;
    const id = (user.id || '').toString().trim();
    return id || 'guest';
  }

  getAccounts() {
    try {
      const raw = localStorage.getItem('seaxmusic_accounts');
      const parsed = raw ? JSON.parse(raw) : [];
      const accounts = stripStoredCredentials(parsed);
      if (JSON.stringify(parsed) !== JSON.stringify(accounts)) {
        localStorage.setItem('seaxmusic_accounts', JSON.stringify(accounts));
      }
      const currentKey = this.buildUserKey(this.user);
      accounts.sort((a, b) => {
        if (a.key === currentKey) return -1;
        if (b.key === currentKey) return 1;
        return new Date(b.lastUsed || 0) - new Date(a.lastUsed || 0);
      });
      return accounts;
    } catch (e) {
      console.error('[ACCOUNTS] Error leyendo cuentas:', e);
      return [];
    }
  }

  saveAccounts(accounts) {
    localStorage.setItem('seaxmusic_accounts', JSON.stringify(stripStoredCredentials(accounts)));
  }

  upsertAccount(user) {
    if (!user) {
      Logger.debug('[ACCOUNTS] No se puede guardar cuenta: usuario null');
      return;
    }
    const accounts = this.getAccounts();
    const key = this.buildUserKey(user);
    Logger.debug('[ACCOUNTS] Guardando cuenta con key:', key);
    const index = accounts.findIndex(acc => acc.key === key);
    const payload = { key, user: stripStoredCredentials(user), lastUsed: new Date().toISOString() };
    if (index === -1) {
      accounts.unshift(payload);
      Logger.debug('[ACCOUNTS] Nueva cuenta añadida');
    } else {
      accounts[index].lastUsed = new Date().toISOString();
      if (Object.keys(accounts[index].user || {}).length < Object.keys(payload.user || {}).length) {
        accounts[index].user = payload.user;
      }
      Logger.debug('[ACCOUNTS] Cuenta existente actualizada');
    }
    this.saveAccounts(accounts);
    Logger.debug('[ACCOUNTS] Total cuentas guardadas:', accounts.length);
  }

  saveCurrentAccountSnapshot() {
    const current = this.user || this.getStoredUser();
    if (!current) return;
    this.upsertAccount(current);
  }

  stopPlaybackForAccountChange() {
    try {
      if (window.musicPlayer) {
        window.musicPlayer.isPlaying = false;
        window.musicPlayer.currentTrack = null;
        window.musicPlayer.updatePlayButton?.();
      }
      if (window.electronAPI?.send) {
        window.electronAPI.send('audio-control', 'pause');
      }
      if (window.clearPlayQueue) {
        window.clearPlayQueue();
      }
      if (window.electronAPI?.clearCurrentPlaylist) {
        window.electronAPI.clearCurrentPlaylist();
      }
      if (window.appState) {
        window.appState.currentTrack = null;
      }
      const trackName = document.getElementById('trackName');
      const trackArtist = document.getElementById('trackArtist');
      const trackImage = document.getElementById('trackImage');
      if (trackName) trackName.textContent = 'Selecciona una canción';
      if (trackArtist) trackArtist.textContent = 'SeaxMusic';
      if (trackImage) {
        trackImage.src = './assets/img/icon.png';
        trackImage.style.display = 'block';
      }
      if (window.musicPlayer?.updateLikeButton) {
        window.musicPlayer.updateLikeButton();
      }
    } catch (e) {
      console.error('[ACCOUNT] Error deteniendo reproducción:', e);
    }
  }

  removeAccount(key) {
    const accounts = this.getAccounts().filter(acc => acc.key !== key);
    this.saveAccounts(accounts);
  }

  openAccountSwitcher() {
    this.closeProfileMenu();
    const modal = document.getElementById('accountSwitchModal');
    const list = document.getElementById('accountSwitchList');
    const closeBtn = document.getElementById('accountSwitchClose');
    const cancelBtn = document.getElementById('accountSwitchCancel');
    const addBtn = document.getElementById('accountSwitchAdd');
    if (!modal || !list) return;

    const renderList = () => {
      list.innerHTML = '';
      const accounts = this.getAccounts();
      const currentKey = this.buildUserKey(this.user);

      if (accounts.length === 0) {
        list.innerHTML = `
          <div class="switch-account-empty">
            <div class="switch-account-empty-icon"><i class="fas fa-users"></i></div>
            <p>No hay cuentas guardadas</p>
            <span>Añade tu cuenta de YouTube para sincronizar tus playlists y favoritos</span>
          </div>
        `;
      } else {
        accounts.forEach(acc => {
          const isActive = acc.key === currentKey;
          const item = document.createElement('div');
          item.className = `switch-account-item${isActive ? ' active' : ''}`;

          const lastUsed = acc.lastUsed ? this.formatRelativeTime(acc.lastUsed) : '';

          item.innerHTML = `
            <div class="switch-account-avatar">
              ${acc.user.avatar ? `<img src="${window.escapeHtml(acc.user.avatar)}" alt="">` : `<i class="fas fa-user"></i>`}
            </div>
            <div class="switch-account-info">
              <div class="switch-account-name">${window.escapeHtml(acc.user.name || 'Usuario')}</div>
              <div class="switch-account-email">${window.escapeHtml(acc.user.email || acc.user.handle || 'Sin correo')}</div>
            </div>
            <div class="switch-account-meta">
              ${isActive ? `<span class="switch-account-badge">Activa</span>` : ''}
              ${lastUsed ? `<span class="switch-account-time">${lastUsed}</span>` : ''}
              <button class="switch-account-remove" title="Eliminar cuenta"><i class="fas fa-times"></i></button>
            </div>
          `;

          item.addEventListener('click', (e) => {
            if (e.target.closest('.switch-account-remove')) return;
            if (isActive) {
              modal.classList.remove('active');
              return;
            }
            this.switchAccount(acc.user);
            modal.classList.remove('active');
          });

          item.querySelector('.switch-account-remove')?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.removeAccount(acc.key);
            if (acc.key === currentKey) {
              localStorage.removeItem('seaxmusic_user');
              this.user = null;
              this.updateUserUI();
            }
            renderList();
          });

          list.appendChild(item);
        });
      }
    };

    renderList();

    closeBtn?.addEventListener('click', () => modal.classList.remove('active'));
    cancelBtn?.addEventListener('click', () => modal.classList.remove('active'));
    addBtn?.addEventListener('click', () => {
      modal.classList.remove('active');
      this.openLoginWindow();
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('active');
    });
    modal.classList.add('active');
  }

  formatRelativeTime(timestamp) {
    if (!timestamp) return '';
    const now = Date.now();
    const diff = now - new Date(timestamp).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'ahora';
    if (mins < 60) return `hace ${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `hace ${hours}h`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'ayer';
    if (days < 7) return `hace ${days}d`;
    return new Date(timestamp).toLocaleDateString('es', { day: 'numeric', month: 'short' });
  }

  async switchAccount(user) {
    if (!user) return;
    if (typeof showLoader === 'function') {
      showLoader('Cambiando de cuenta...');
    }
    if (typeof updateLoaderStatus === 'function') {
      updateLoaderStatus('Sincronizando tu música...');
    }
    this.stopPlaybackForAccountChange();
    if (window.appState) {
      window.appState.isSwitchingAccount = true;
      window.appState.favorites = [];
      window.appState.recentHistory = [];
      window.appState.contentLoaded.favorites = false;
      window.appState.contentLoaded.history = false;
    }
    localStorage.setItem('seaxmusic_user', JSON.stringify(stripStoredCredentials(user)));
    this.user = user;
    window.djEngine?.reloadForCurrentUser?.();
    this.upsertAccount(user);
    if (window.electronAPI && window.electronAPI.saveUserData) {
      try {
        await window.electronAPI.saveUserData(user);
      } catch (err) {
        console.error('Error saving user data:', err);
      }
    }
    this.updateUserUI();
    this.closeProfileMenu();
    this.reloadAllContent();
    if (window.renderHomeModules) {
      window.renderHomeModules();
    }
    if (window.wireHomeActions) {
      window.wireHomeActions();
    }
    if (window.libraryManager) {
      window.libraryManager.refresh();
    }
    if (window.playlistManager) {
      window.playlistManager.refreshSidebar();
    }
    if (window.navigationHistory) {
      window.navigationHistory.loadPage('home', false);
    }
  }

  loadUserData() {
    const userData = localStorage.getItem('seaxmusic_user');
    if (userData) {
      try {
        this.user = stripStoredCredentials(JSON.parse(userData));
        localStorage.setItem('seaxmusic_user', JSON.stringify(this.user));
        this.upsertAccount(this.user);
      } catch (error) {
        console.error('Error parsing user data:', error);
        this.user = null;
      }
    }

    // Migrar cuentas existentes: asegurar lastUsed
    try {
      const raw = localStorage.getItem('seaxmusic_accounts');
      if (raw) {
        const accounts = JSON.parse(raw);
        let changed = false;
        const currentKey = this.buildUserKey(this.user);
        accounts.forEach(acc => {
          if (!acc.lastUsed) {
            acc.lastUsed = acc.key === currentKey ? new Date().toISOString() : '2025-01-01T00:00:00.000Z';
            changed = true;
          }
        });
        // Ordenar: activa primero, luego por lastUsed descendente
        accounts.sort((a, b) => {
          if (a.key === currentKey) return -1;
          if (b.key === currentKey) return 1;
          return new Date(b.lastUsed || 0) - new Date(a.lastUsed || 0);
        });
        if (changed) {
          this.saveAccounts(accounts);
        }
      }
    } catch (e) {
      console.error('[ACCOUNTS] Error migrando lastUsed:', e);
    }
  }

  updateUserUI() {
    const userAvatar = document.getElementById('userAvatar');
    const userIcon = document.getElementById('userIcon');
    const userName = document.getElementById('userName');
    const userBtn = document.getElementById('userBtn');

    if (this.user) {
      // User is logged in
      if (userAvatar) {
        // ⭐ userAvatar es un <img>, usar src correctamente
        if (this.user.avatar && this.user.avatar.startsWith('http')) {
          userAvatar.src = this.user.avatar;
          userAvatar.style.display = 'block';
          userAvatar.onerror = () => {
            // Si falla la carga, ocultar imagen
            userAvatar.style.display = 'none';
            if (userIcon) userIcon.style.display = 'block';
          };
        } else {
          // Sin avatar, mostrar icono
          userAvatar.style.display = 'none';
          if (userIcon) userIcon.style.display = 'block';
        }
      }

      if (userIcon && this.user.avatar && this.user.avatar.startsWith('http')) {
        userIcon.style.display = 'none';
      }

      if (userName) {
        userName.textContent = this.user.name || 'Usuario';
      }

      // Update home banner name if exists
      const homeBannerName = document.getElementById('homeBannerName');
      if (homeBannerName) {
        homeBannerName.textContent = this.user.name || 'Usuario';
      }

      if (userBtn) {
        userBtn.classList.add('logged-in');
      }
    } else {
      // User is not logged in
      if (userAvatar) {
        userAvatar.style.display = 'none';
      }

      if (userIcon) {
        userIcon.style.display = 'block';
      }

      if (userName) {
        userName.textContent = 'Usuario';
      }

      // Update home banner name if exists
      const homeBannerName = document.getElementById('homeBannerName');
      if (homeBannerName) {
        homeBannerName.textContent = 'Usuario';
      }

      if (userBtn) {
        userBtn.classList.remove('logged-in');
      }
    }
  }

  toggleProfileMenu() {
    if (!this.user) {
      // Not logged in, open login window
      this.openLoginWindow();
    } else {
      // Logged in, show profile menu
      const profileDropdown = document.getElementById('profileDropdown');
      if (profileDropdown) {
        const isVisible = profileDropdown.style.display !== 'none';
        profileDropdown.style.display = isVisible ? 'none' : 'block';

        if (!isVisible) {
          this.loadProfileMenu();
        }
      }
    }
  }

  openLoginWindow() {
    // Open YouTube login window directly (small window with Google Sign In)
    if (window.electronAPI && window.electronAPI.openYouTubeLoginWindow) {
      Logger.debug('[LOGIN] Opening YouTube login window...');
      window.electronAPI.openYouTubeLoginWindow();
    } else {
      console.error('[ERROR] Unable to open YouTube login window - electronAPI not available');
    }
  }

  loadProfileMenu() {
    const profileDropdown = document.getElementById('profileDropdown');
    if (!profileDropdown) return;

    // ⭐ Usar avatar real si está disponible, sino iniciales
    const initials = this.user.name.charAt(0).toUpperCase();
    let avatarHTML;
    
    if (this.user.avatar && this.user.avatar.startsWith('http')) {
      avatarHTML = `<img src="${window.escapeHtml(this.user.avatar)}" class="user-avatar" alt="${window.escapeHtml(this.user.name)}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
      <div class="user-avatar-fallback" style="display: none;">${initials}</div>`;
    } else {
      avatarHTML = `<div class="user-avatar-fallback">${initials}</div>`;
    }
    
    // ⭐ Mostrar handle si está disponible, sino el nombre
    const displayEmail = this.user.handle || this.user.email || '';

    // Create profile menu HTML - Premium Design
    const menuHTML = `
      <div class="profile-menu">
        <div class="user-info">
          ${avatarHTML}
          <div class="user-details">
            <div class="user-name">${window.escapeHtml(this.user.name || 'Usuario')}</div>
            <div class="user-email">${window.escapeHtml(displayEmail)}</div>
          </div>
        </div>

        <div class="menu-items">
          <button class="menu-item" id="settingsMenuItem">
            <i class="fas fa-cog"></i>
            <span>Configuración</span>
          </button>

          <button class="menu-item" id="switchAccountMenuItem">
            <i class="fas fa-users"></i>
            <span>Cambiar cuenta</span>
          </button>

          <button class="menu-item" id="accountMenuItem">
            <i class="fas fa-user-circle"></i>
            <span>Mi Cuenta</span>
          </button>

          <button class="menu-item" id="devMenuItem">
            <i class="fas fa-terminal"></i>
            <span>Dev</span>
          </button>

          <button class="menu-item" id="helpMenuItem">
            <i class="fas fa-life-ring"></i>
            <span>Centro de Ayuda</span>
          </button>
        </div>

        <div class="divider"></div>

        <button class="menu-item logout" id="logoutMenuItem">
          <i class="fas fa-sign-out-alt"></i>
          <span>Cerrar Sesión</span>
        </button>
      </div>
    `;

    profileDropdown.innerHTML = menuHTML;

    // Add event listeners
    document.getElementById('settingsMenuItem')?.addEventListener('click', () => this.openSettings());
    document.getElementById('switchAccountMenuItem')?.addEventListener('click', () => this.openAccountSwitcher());
    document.getElementById('accountMenuItem')?.addEventListener('click', () => this.openAccount());
    document.getElementById('devMenuItem')?.addEventListener('click', () => this.openDevModal());
    document.getElementById('helpMenuItem')?.addEventListener('click', () => this.openHelp());
    document.getElementById('logoutMenuItem')?.addEventListener('click', () => this.logout());

    // Close menu when clicking outside - solo añadir una vez
    if (!this.clickOutsideHandlerAdded) {
      this.clickOutsideHandlerAdded = true;
      document.addEventListener('click', (e) => {
        const userBtn = document.getElementById('userBtn');
        const dropdown = document.getElementById('profileDropdown');
        if (dropdown && !dropdown.contains(e.target) && !userBtn.contains(e.target)) {
          dropdown.style.display = 'none';
        }
      });
    }
  }

  handleWindowMessage(event) {
    // Handle messages from child windows (login, profile, etc)
    if (event.data && event.data.type === 'USER_LOGGED_IN') {
      const user = event.data.user;
      
      Logger.debug('👤 Usuario logueado:', user.name);
      
      const previousUser = this.getStoredUser();
      const previousKey = this.buildUserKey(previousUser);
      const nextKey = this.buildUserKey(user);
      
      // Update user
      this.user = user;
      
      // Save user to localStorage
      localStorage.setItem('seaxmusic_user', JSON.stringify(stripStoredCredentials(user)));

      this.upsertAccount(user);
      
      // Save user to JSON file via Electron IPC
      if (window.electronAPI && window.electronAPI.saveUserData) {
        window.electronAPI.saveUserData(user).catch(err => 
          console.error('Error saving user data:', err)
        );
      }
      
      // Update UI
      this.updateUserUI();
      this.closeProfileMenu();
      
      // Show notification
      this.showLoginNotification(user.name);
      
      if (previousKey !== nextKey) {
        if (typeof loadFavoritesFromStorage === 'function') {
          loadFavoritesFromStorage();
        }
        if (typeof loadFavoritesContent === 'function') {
          loadFavoritesContent();
        }
        if (typeof loadRecentlyPlayed === 'function') {
          loadRecentlyPlayed();
        }
      }
      
      if (window.renderHomeModules) {
        window.renderHomeModules();
      }
      if (window.wireHomeActions) {
        window.wireHomeActions();
      }
      if (window.libraryManager) {
        window.libraryManager.refresh();
      }
      if (window.playlistManager) {
        window.playlistManager.refreshSidebar();
      }
      
    } else if (event.data && event.data.type === 'USER_LOGGED_OUT') {
      Logger.debug('🚪 Sesión cerrada');
      
      this.user = null;
      
      // Clear localStorage
      localStorage.removeItem('seaxmusic_user');
      
      // Clear from JSON file via Electron IPC
      if (window.electronAPI && window.electronAPI.clearUserData) {
        window.electronAPI.clearUserData().catch(err => 
          console.error('Error clearing user data:', err)
        );
      }
      
      // Update UI
      this.updateUserUI();
      this.closeProfileMenu();
      
      if (window.appState) {
        window.appState.favorites = [];
        window.appState.recentHistory = [];
      }
      if (window.renderHomeModules) {
        window.renderHomeModules();
      }
      if (window.wireHomeActions) {
        window.wireHomeActions();
      }
      if (window.libraryManager) {
        window.libraryManager.refresh();
      }
      if (window.playlistManager) {
        window.playlistManager.refreshSidebar();
      }
    }
  }
  handleYouTubeLogin(user) {
    Logger.debug('✅ YouTube login manejado:', user);
    Logger.debug('[LOGIN] Datos recibidos - Nombre:', user?.name, 'Handle:', user?.handle, 'Email:', user?.email);
    
    const previousUser = this.getStoredUser();
    const previousKey = this.buildUserKey(previousUser);
    const nextKey = this.buildUserKey(user);
    
    Logger.debug('[LOGIN] Previous key:', previousKey, '| New key:', nextKey);
    
    const now = Date.now();
    const wasLoggedIn = !!window.appState?.isLoggedIn;

    // Si es la misma cuenta y ya estaba logueado, solo actualizar datos de perfil de forma no destructiva
    if (wasLoggedIn && previousKey === nextKey) {
      Logger.debug('[LOGIN] El usuario ya está logueado y es el mismo. Actualizando perfil de forma no destructiva.');
      this.user = user;
      localStorage.setItem('seaxmusic_user', JSON.stringify(stripStoredCredentials(user)));
      if (window.electronAPI && window.electronAPI.saveUserData) {
        window.electronAPI.saveUserData(user).catch(err => 
          console.error('Error saving user data:', err)
        );
      }
      this.updateUserUI();
      return;
    }
    
    const shouldNotify = !this.loginNotificationShown;
    const lastLoginTooSoon = now - this.lastLoginProcessedAt < 5000;
    
    this.user = user;
    if (window.appState) {
      window.appState.isLoggedIn = true;
    }
    
    // Save user to localStorage
    localStorage.setItem('seaxmusic_user', JSON.stringify(stripStoredCredentials(user)));
    Logger.debug('[LOGIN] Usuario guardado en localStorage');

    // ⭐ Cargar volumen guardado para este usuario
    if (window.musicPlayer && typeof window.musicPlayer.refreshVolumeForUser === 'function') {
      window.musicPlayer.refreshVolumeForUser(user);
    }

    // ⭐ Guardar en lista de cuentas
    this.upsertAccount(user);
    Logger.debug('[LOGIN] Cuenta guardada en lista de cuentas');
    
    // Save user to JSON file via Electron IPC
    if (window.electronAPI && window.electronAPI.saveUserData) {
      window.electronAPI.saveUserData(user).catch(err => 
        console.error('Error saving user data:', err)
      );
    }
    
    // Update UI
    this.updateUserUI();
    this.closeProfileMenu();
    
    if (window.appState) {
      window.appState.isSwitchingAccount = true;
      window.appState.favorites = [];
      window.appState.recentHistory = [];
    }
    if (window.libraryManager) {
      window.libraryManager.refresh();
    }
    if (window.playlistManager) {
      window.playlistManager.refreshSidebar();
    }
    if (window.renderHomeModules) {
      window.renderHomeModules();
    }
    if (window.wireHomeActions) {
      window.wireHomeActions();
    }
    
    // Show notification (solo una vez)
    if (shouldNotify) {
      this.loginNotificationShown = true;
      this.showLoginNotification(user.name);
    }
    
    // Reset flag después de un tiempo MUY largo para evitar loops
    setTimeout(() => {
      this.loginNotificationShown = false;
    }, 120000); // 2 minutos
    
    // ⭐ Recargar solo si venimos de logout o cambió de cuenta
    const shouldReload = !wasLoggedIn || previousKey !== nextKey;
    if (shouldReload && !lastLoginTooSoon) {
      this.reloadAllContent(true);
      this.lastLoginProcessedAt = now;
    } else {
      Logger.debug('[LOGIN] Sesión ya activa, se omite recarga del loader');
    }
    
    // ⭐ NO cerrar YouTube window después del login
    // La ventana de YouTube debe permanecer abierta para reproducir música
    Logger.debug('[LOGIN] Login completado - YouTube window permanece abierta para reproducción');
  }
  
  // ⭐ Recargar todo el contenido (historial, favoritos) con loader
  reloadAllContent(force = false) {
    // ⭐ Evitar múltiples recargas simultáneas
    if (this.contentReloadInProgress && !force) {
      Logger.debug('[RELOAD] Ya hay una recarga en progreso, ignorando...');
      return;
    }
    if (force) {
      this.contentReloadInProgress = false;
    }
    
    this.contentReloadInProgress = true;
    Logger.debug('🔄 Recargando todo el contenido...');
    
    // Mostrar loader
    if (typeof showLoader === 'function') {
      if (window.appState) {
        window.appState.loaderAllowed = true;
      }
      showLoader('Cargando tu música...');
    }
    if (typeof updateLoaderStatus === 'function') {
      updateLoaderStatus('Cargando historial de la nueva cuenta...');
    }
    
    // Resetear flags de contenido cargado
    if (window.appState) {
      window.appState.isSwitchingAccount = true;
      window.appState.favorites = [];
      window.appState.recentHistory = [];
      window.appState.contentLoaded.favorites = false;
      window.appState.contentLoaded.history = false;
    }
    
    // Esperar un poco para que YouTube cargue el perfil del nuevo usuario
    setTimeout(() => {
      // Recargar favoritos
      if (typeof loadFavoritesFromStorage === 'function') {
        loadFavoritesFromStorage();
      }
      if (typeof loadFavoritesContent === 'function') {
        loadFavoritesContent();
      }
      
      // Recargar historial
      if (typeof loadRecentlyPlayed === 'function') {
        loadRecentlyPlayed();
      }
      
      // Permitir nueva recarga después de 30 segundos
      setTimeout(() => {
        this.contentReloadInProgress = false;
      }, 30000);
    }, 2000);
  }

  handleYouTubeLogout() {
    Logger.debug('[LOGOUT] YouTube logout manejado');
    
    // ⭐ Resetear flags para permitir nuevo login
    this.loginNotificationShown = false;
    this.contentReloadInProgress = false;
    this.lastLoginProcessedAt = 0;

    this.stopPlaybackForAccountChange();
    
    // Guardar snapshot antes de limpiar sesión
    this.saveCurrentAccountSnapshot();

    // Clear user data
    this.user = null;
    if (window.appState) {
      window.appState.isLoggedIn = false;
    }
    
    // Clear solo la sesión actual (mantener cuentas guardadas)
    localStorage.removeItem('seaxmusic_user');

    // ⭐ Volver al volumen de invitado
    if (window.musicPlayer && typeof window.musicPlayer.refreshVolumeForUser === 'function') {
      window.musicPlayer.refreshVolumeForUser(null);
    }
    
    // Clear JSON file via Electron IPC
    if (window.electronAPI && window.electronAPI.clearUserData) {
      window.electronAPI.clearUserData().catch(err => 
        console.error('Error clearing user data:', err)
      );
    }
    
    // Update UI
    this.updateUserUI();
    this.closeProfileMenu();
    
    if (window.appState) {
      window.appState.favorites = [];
      window.appState.recentHistory = [];
    }
    if (window.libraryManager) {
      window.libraryManager.refresh();
    }
    if (window.playlistManager) {
      window.playlistManager.refreshSidebar();
    }
    if (window.renderHomeModules) {
      window.renderHomeModules();
    }
    if (window.wireHomeActions) {
      window.wireHomeActions();
    }
    
    // Show notification
    this.showLogoutNotification();
    
    // Close YouTube window
    if (window.electronAPI && window.electronAPI.closeYouTubeWindow) {
      window.electronAPI.closeYouTubeWindow().catch(err => 
        console.error('Error closing YouTube window:', err)
      );
    }
    
    // Después de logout, mostrar automáticamente el login la próxima vez
    // (esto se activa cuando el usuario vuelva a hacer clic en el botón de usuario)
    Logger.debug('[LOGOUT] Logout completado - el próximo clic en usuario mostrará login');
  }

  showLoginNotification(userName) {
    // Create notification
    const notification = document.createElement('div');
    notification.className = 'login-notification';
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: linear-gradient(135deg, #E13838, #FF0000);
      color: white;
      padding: 16px 24px;
      border-radius: 8px;
      font-weight: 600;
      box-shadow: 0 4px 12px rgba(225, 56, 56, 0.4);
      z-index: 10000;
      animation: slideIn 0.3s ease-out;
    `;
    notification.innerHTML = `<i class="fas fa-check-circle"></i> ¡Bienvenido ${window.escapeHtml(userName)}!`;
    document.body.appendChild(notification);
    
    // Remove after 3 seconds
    setTimeout(() => {
      notification.remove();
    }, 3000);
  }

  showLogoutNotification() {
    // Create notification
    const notification = document.createElement('div');
    notification.className = 'logout-notification';
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: linear-gradient(135deg, #666666, #333333);
      color: white;
      padding: 16px 24px;
      border-radius: 8px;
      font-weight: 600;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
      z-index: 10000;
      animation: slideIn 0.3s ease-out;
    `;
    notification.innerHTML = `<i class="fas fa-sign-out-alt"></i> Sesión cerrada`;
    document.body.appendChild(notification);
    
    // Remove after 3 seconds
    setTimeout(() => {
      notification.remove();
    }, 3000);
  }

  saveUserData() {
    const safeUser = stripStoredCredentials(this.user);
    localStorage.setItem('seaxmusic_user', JSON.stringify(safeUser));
    window.electronAPI?.saveUserData?.(safeUser)?.catch?.(err =>
      Logger.warn('No se pudo guardar el usuario en el proceso principal:', err));
  }

  clearUserData() {
    localStorage.removeItem('seaxmusic_user');
    window.electronAPI?.clearUserData?.()?.catch?.(err =>
      Logger.warn('No se pudo limpiar el usuario en el proceso principal:', err));
  }

  closeProfileMenu() {
    const profileDropdown = document.getElementById('profileDropdown');
    if (profileDropdown) {
      profileDropdown.style.display = 'none';
    }
  }

  openSettings() {
    this.closeProfileMenu();
    if (window.configManager) {
      window.configManager.showConfigPage();
    } else {
      Logger.debug('Configuración no disponible');
    }
  }

  // Secciones aún no implementadas: informan al usuario en lugar de no hacer nada
  openAccount() {
    this.closeProfileMenu();
    window.uiUtils?.showNotification('Configuración de cuenta: próximamente', 'info');
  }

  openHelp() {
    this.closeProfileMenu();
    window.uiUtils?.showNotification('Ayuda: próximamente', 'info');
  }

  openDevModal() {
    this.closeProfileMenu();
    const modal = document.getElementById('devAccessModal');
    const input = document.getElementById('devAccessCode');
    const submitBtn = document.getElementById('devAccessSubmit');
    const cancelBtn = document.getElementById('devAccessCancel');
    const closeBtn = document.getElementById('devAccessClose');
    const errorEl = document.getElementById('devAccessError');
    if (!modal) return;

    if (input) input.value = '';
    if (errorEl) errorEl.textContent = '';

    if (submitBtn) submitBtn.onclick = () => this.verifyDevCode();
    if (cancelBtn) cancelBtn.onclick = () => modal.classList.remove('active');
    if (closeBtn) closeBtn.onclick = () => modal.classList.remove('active');
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('active');
    });

    modal.classList.add('active');
    input?.focus();
  }

  verifyDevCode() {
    const modal = document.getElementById('devAccessModal');
    const input = document.getElementById('devAccessCode');
    const errorEl = document.getElementById('devAccessError');
    const code = input?.value?.trim();

    if (code !== '0613') {
      if (errorEl) errorEl.textContent = 'Código incorrecto';
      modal?.classList.add('shake');
      setTimeout(() => modal?.classList.remove('shake'), 400);
      return;
    }

    modal?.classList.remove('active');
    if (window.devManager?.showDevPage) {
      window.devManager.showDevPage(true);
    } else if (window.navigationHistory) {
      window.navigationHistory.loadPage('home', false);
    }
  }

  logout() {
    // Mostrar modal de confirmación bonito
    this.showLogoutModal();
  }
  
  showLogoutModal() {
    // Crear modal si no existe
    let modal = document.getElementById('logoutConfirmModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'logoutConfirmModal';
      modal.className = 'logout-confirm-overlay';
      modal.innerHTML = `
        <div class="logout-confirm-modal">
          <div class="logout-confirm-icon">
            <i class="fas fa-sign-out-alt"></i>
          </div>
          <h3 class="logout-confirm-title">¿Cerrar sesión?</h3>
          <p class="logout-confirm-text">Tendrás que volver a iniciar sesión con tu cuenta de SeaxMusic para acceder a tu música.</p>
          <div class="logout-confirm-actions">
            <button class="logout-confirm-btn cancel" id="logoutCancelBtn">Cancelar</button>
            <button class="logout-confirm-btn confirm" id="logoutConfirmBtn">Cerrar Sesión</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      
      // Estilos inline para el modal
      const style = document.createElement('style');
      style.textContent = `
        .logout-confirm-overlay {
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: rgba(0, 0, 0, 0.7);
          backdrop-filter: blur(4px);
          display: flex;
          align-items: center;
          justify-content: center;
          opacity: 0;
          visibility: hidden;
          transition: all 0.3s ease;
          z-index: 10000;
        }
        .logout-confirm-overlay.active {
          opacity: 1;
          visibility: visible;
        }
        .logout-confirm-modal {
          background: linear-gradient(180deg, #1e1e1e 0%, #121212 100%);
          border-radius: 16px;
          padding: 32px;
          width: 90%;
          max-width: 360px;
          text-align: center;
          border: 1px solid #333;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
          transform: scale(0.9) translateY(20px);
          transition: all 0.3s ease;
        }
        .logout-confirm-overlay.active .logout-confirm-modal {
          transform: scale(1) translateY(0);
        }
        .logout-confirm-icon {
          width: 64px;
          height: 64px;
          background: linear-gradient(135deg, #E13838 0%, #c62828 100%);
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto 20px;
          box-shadow: 0 8px 24px rgba(225, 56, 56, 0.3);
        }
        .logout-confirm-icon i {
          font-size: 28px;
          color: white;
        }
        .logout-confirm-title {
          font-size: 20px;
          font-weight: 600;
          color: #fff;
          margin-bottom: 12px;
        }
        .logout-confirm-text {
          font-size: 14px;
          color: #b3b3b3;
          line-height: 1.5;
          margin-bottom: 28px;
        }
        .logout-confirm-actions {
          display: flex;
          gap: 12px;
        }
        .logout-confirm-btn {
          flex: 1;
          padding: 12px 20px;
          border-radius: 8px;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
          border: none;
        }
        .logout-confirm-btn.cancel {
          background: #282828;
          color: #fff;
        }
        .logout-confirm-btn.cancel:hover {
          background: #3a3a3a;
        }
        .logout-confirm-btn.confirm {
          background: linear-gradient(135deg, #E13838 0%, #c62828 100%);
          color: white;
          box-shadow: 0 4px 12px rgba(225, 56, 56, 0.3);
        }
        .logout-confirm-btn.confirm:hover {
          transform: translateY(-2px);
          box-shadow: 0 6px 16px rgba(225, 56, 56, 0.4);
        }
      `;
      document.head.appendChild(style);
      
      // Event listeners
      document.getElementById('logoutCancelBtn').addEventListener('click', () => this.hideLogoutModal());
      document.getElementById('logoutConfirmBtn').addEventListener('click', () => this.confirmLogout());
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.hideLogoutModal();
      });
    }
    
    // Mostrar modal
    setTimeout(() => modal.classList.add('active'), 10);
  }
  
  hideLogoutModal() {
    const modal = document.getElementById('logoutConfirmModal');
    if (modal) {
      modal.classList.remove('active');
    }
  }
  
  confirmLogout() {
    this.hideLogoutModal();

    // Guardar snapshot antes de limpiar sesión
    this.saveCurrentAccountSnapshot();
    this.stopPlaybackForAccountChange();

    this.user = null;
    
    // Limpiar solo la sesión actual (mantener cuentas guardadas)
    localStorage.removeItem('seaxmusic_user');
    
    // Limpiar desde JSON file vía Electron IPC
    if (window.electronAPI && window.electronAPI.clearUserData) {
      window.electronAPI.clearUserData()
        .then(() => Logger.debug('[OK] Sesión y datos limpios'))
        .catch(err => console.error('Error limpiando datos:', err));
    }
    
    // Logout también de YouTube para limpiar sesión allá
    if (window.electronAPI && window.electronAPI.logoutYouTube) {
      window.electronAPI.logoutYouTube()
        .then(() => {
          Logger.debug('[OK] YouTube sesión cerrada');
          
          // Después de hacer logout, verificar que realmente se cerró
          // Esperar 3 segundos y luego chequear el estado
          setTimeout(() => {
            if (window.electronAPI && window.electronAPI.forceCheckYouTubeLogin) {
              window.electronAPI.forceCheckYouTubeLogin()
                .then(() => Logger.debug('[OK] Estado de YouTube verificado'))
                .catch(err => console.error('[ERROR] No se pudo verificar estado:', err));
            }
          }, 3000);
        })
        .catch(err => console.error('Error cerrando sesión de YouTube:', err));
    }
    
    this.updateUserUI();
    this.closeProfileMenu();
    
    if (window.libraryManager) {
      window.libraryManager.refresh();
    }
    Logger.debug('[LOGOUT] Sesión cerrada correctamente');
  }
}

// Initialize user manager when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    window.userManager = new UserManager();
  });
} else {
  window.userManager = new UserManager();
}






