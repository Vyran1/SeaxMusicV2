const logger = require('../utils/logger');
const { autoUpdater } = require('electron-updater');
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const { shouldShowUpdateModal } = require('../utils/updatePolicy');

class AppUpdater {
    constructor() {
        this.updateAvailable = false;
        this.updateDownloaded = false;
        this.updateWindow = null;
        this.mainWindow = null;
        this.pendingUpdateInfo = null;
        this.enrichedCommits = [];
        this._minimizeMainHandler = null;
        this._restoreMainHandler = null;
        this._focusMainHandler = null;
        this._closeMainHandler = null;
        this._allowClose = false;
        
        // GitHub repo info para obtener releases (repo público)
        this.githubOwner = 'Vyran1';
        this.githubRepo = 'SeaxMusicV2';
        
        // Ruta para persistir actualización pendiente
        this.updateInfoPath = path.join(app.getPath('userData'), 'pending-update.json');
        
        this.configureAutoUpdater();
        this.setupEventListeners();
    }
    
    configureAutoUpdater() {
        logger.debug('🔧 [AUTO-UPDATER] Configurando...');
        
        // Configuración básica
        autoUpdater.autoDownload = true;
        autoUpdater.autoInstallOnAppQuit = false;
        
        // Configurar para GitHub público (sin token)
        const feedURL = {
            provider: 'github',
            owner: this.githubOwner,
            repo: this.githubRepo,
            releaseType: 'release'
        };

        logger.debug('🔧 [AUTO-UPDATER] Feed URL config:', JSON.stringify(feedURL));
        
        try {
            autoUpdater.setFeedURL(feedURL);
            logger.debug('✅ [AUTO-UPDATER] Feed URL configurado correctamente');
        } catch (err) {
            console.error('❌ [AUTO-UPDATER] Error configurando Feed URL:', err.message);
        }
        
        // Sin headers de autenticación (repo público)
    }
    
    /**
     * 🔍 DIAGNÓSTICO: Verificar acceso a GitHub y latest release
     */
    async diagnoseGitHubAccess() {
        const mainWindow = BrowserWindow.getAllWindows()[0];
        const sendLog = (msg) => {
            logger.debug(msg);
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
                    mainWindow.webContents.send('update-log', msg);
                }
            }
        };
        
        sendLog('🔍 [DIAGNÓSTICO] Verificando acceso a GitHub...');
        
        return new Promise((resolve) => {
            // Verificar latest release
        const options = {
            hostname: 'api.github.com',
            path: `/repos/${this.githubOwner}/${this.githubRepo}/releases/latest`,
            method: 'GET',
            headers: {
                'User-Agent': 'SeaxMusic-Updater',
                'Accept': 'application/vnd.github.v3+json'
            }
        };
            
            sendLog(`🔍 [DIAGNÓSTICO] URL: https://api.github.com${options.path}`);
            
            const req = https.request(options, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    sendLog(`🔍 [DIAGNÓSTICO] Status: ${res.statusCode}`);
                    
                    if (res.statusCode === 200) {
                        try {
                            const release = JSON.parse(data);
                            sendLog(`✅ [DIAGNÓSTICO] Latest release: v${release.tag_name}`);
                            sendLog(`✅ [DIAGNÓSTICO] Assets: ${release.assets.map(a => a.name).join(', ')}`);
                            
                            // Verificar si latest.yml existe
                            const latestYml = release.assets.find(a => a.name === 'latest.yml');
                            if (latestYml) {
                                sendLog(`✅ [DIAGNÓSTICO] latest.yml encontrado!`);
                            } else {
                                sendLog(`❌ [DIAGNÓSTICO] latest.yml NO encontrado en assets!`);
                            }
                            
                            resolve({ success: true, release });
                        } catch (e) {
                            sendLog(`❌ [DIAGNÓSTICO] Error parseando: ${e.message}`);
                            resolve({ success: false, error: e.message });
                        }
                    } else if (res.statusCode === 401) {
                        sendLog(`❌ [DIAGNÓSTICO] ERROR 401: No autorizado`);
                        resolve({ success: false, error: 'No autorizado' });
                    } else if (res.statusCode === 404) {
                        sendLog(`❌ [DIAGNÓSTICO] ERROR 404: Repo no encontrado o sin releases`);
                        resolve({ success: false, error: 'Repo no encontrado' });
                    } else {
                        sendLog(`❌ [DIAGNÓSTICO] ERROR ${res.statusCode}: ${data}`);
                        resolve({ success: false, error: `Status ${res.statusCode}` });
                    }
                });
            });
            
            req.on('error', (e) => {
                sendLog(`❌ [DIAGNÓSTICO] Error de red: ${e.message}`);
                resolve({ success: false, error: e.message });
            });
            
            req.end();
        });
    }
    
    /**
     * Comparar versiones: retorna true si a > b
     */
    isVersionGreater(a, b) {
        if (!a || !b) return false;
        // Limpiar prefijo 'v' si existe
        const cleanA = a.replace(/^v/, '');
        const cleanB = b.replace(/^v/, '');
        const pa = cleanA.split('.').map(Number);
        const pb = cleanB.split('.').map(Number);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
            const numA = pa[i] || 0;
            const numB = pb[i] || 0;
            if (numA > numB) return true;
            if (numA < numB) return false;
        }
        return false;
    }
    
    /**
     * Obtener releases de GitHub
     */
    async fetchGitHubReleases() {
        return new Promise((resolve) => {
        const options = {
            hostname: 'api.github.com',
            path: `/repos/${this.githubOwner}/${this.githubRepo}/releases`,
            method: 'GET',
            headers: {
                'User-Agent': 'SeaxMusic-Updater',
                'Accept': 'application/vnd.github.v3+json'
            }
        };
            
            const req = https.request(options, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        if (res.statusCode === 200) {
                            const releases = JSON.parse(data);
                            resolve(releases);
                        } else {
                            logger.debug('⚠️ GitHub API respondió con:', res.statusCode);
                            resolve([]);
                        }
                    } catch (e) {
                        console.error('❌ Error parseando releases:', e);
                        resolve([]);
                    }
                });
            });
            
            req.on('error', (e) => {
                console.error('❌ Error obteniendo releases de GitHub:', e);
                resolve([]);
            });
            
            req.end();
        });
    }

    getCleanTag(tag) {
        if (!tag) return '';
        return tag.toString().trim().replace(/^v/, '');
    }

    async fetchGitHubCommits(perPage = 10) {
        return new Promise((resolve) => {
            const options = {
                hostname: 'api.github.com',
                path: `/repos/${this.githubOwner}/${this.githubRepo}/commits?per_page=${perPage}`,
                method: 'GET',
                headers: {
                    'User-Agent': 'SeaxMusic-Updater',
                    'Accept': 'application/vnd.github.v3+json'
                }
            };

            const req = https.request(options, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        if (res.statusCode === 200) {
                            const commits = JSON.parse(data);
                            resolve(commits.map(c => ({
                                sha: c.sha,
                                message: c.commit.message.split('\n')[0],
                                author: (c.commit.author && c.commit.author.name) || (c.author && c.author.login) || 'Desconocido',
                                date: c.commit.author ? c.commit.author.date : '',
                                url: c.html_url || (c.author && c.author.html_url) || ''
                            })));
                        } else {
                            logger.debug('⚠️ GitHub commits responded with:', res.statusCode);
                            resolve([]);
                        }
                    } catch (e) {
                        console.error('❌ Error parseando commits:', e);
                        resolve([]);
                    }
                });
            });

            req.on('error', (e) => {
                console.error('❌ Error obteniendo commits de GitHub:', e);
                resolve([]);
            });

            req.end();
        });
    }

async fetchReleaseCommits(currentVersion, latestTag) {
  const current = this.getCleanTag(currentVersion);
  const latest = this.getCleanTag(latestTag);
  if (!latest) return [];

  const compareFrom = `v${current}`;
  const compareTo = `v${latest}`;
        const comparePath = `/repos/${this.githubOwner}/${this.githubRepo}/compare/${compareFrom}...${compareTo}`;
        const options = {
            hostname: 'api.github.com',
            path: comparePath,
            method: 'GET',
            headers: {
                'User-Agent': 'SeaxMusic-Updater',
                'Accept': 'application/vnd.github.v3+json'
            }
        };

        return new Promise((resolve) => {
            const req = https.request(options, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', async () => {
                    try {
                        if (res.statusCode === 200) {
                            const result = JSON.parse(data);
                            if (Array.isArray(result.commits) && result.commits.length > 0) {
                                resolve(result.commits.map(c => ({
                                    sha: c.sha,
                                    message: c.commit.message.split('\n')[0],
                                    author: (c.commit.author && c.commit.author.name) || (c.author && c.author.login) || 'Desconocido',
                                    date: c.commit.author ? c.commit.author.date : '',
                                    url: c.html_url || ''
                                })));
                                return;
                            }
                        }
                        // Fallback: obtener commits recientes si compare falla
                        resolve(await this.fetchGitHubCommits(10));
                    } catch (e) {
                        console.error('❌ Error parseando compare commits:', e);
                        resolve(await this.fetchGitHubCommits(10));
                    }
                });
            });

            req.on('error', async (e) => {
                console.error('❌ Error comparando versiones en GitHub:', e);
                resolve(await this.fetchGitHubCommits(10));
            });

            req.end();
        });
    }
    
    /**
     * Formatear releases de GitHub para el modal
     */
    formatReleasesForModal(releases, currentVersion) {
        if (!releases || releases.length === 0) return [];
        
        return releases
            .filter(r => !r.draft && !r.prerelease)
            .filter(r => this.isVersionGreater(r.tag_name, currentVersion))
            .map(r => ({
                version: r.tag_name.replace(/^v/, ''),
                notes: r.body || 'Sin notas de versión',
                date: r.published_at ? r.published_at.split('T')[0] : '',
                releaseUrl: r.html_url || `https://github.com/${this.githubOwner}/${this.githubRepo}/releases/tag/${r.tag_name}`
            }))
            .sort((a, b) => this.isVersionGreater(a.version, b.version) ? -1 : 1);
    }
    
    /**
     * Cargar actualización pendiente desde archivo
     */
    loadPendingUpdate() {
        try {
            if (fs.existsSync(this.updateInfoPath)) {
                const data = fs.readFileSync(this.updateInfoPath, 'utf8');
                this.pendingUpdateInfo = JSON.parse(data);
                logger.debug('📦 Actualización pendiente cargada:', this.pendingUpdateInfo.version);
                return this.pendingUpdateInfo;
            }
        } catch (e) {
            console.error('❌ Error cargando actualización pendiente:', e);
        }
        return null;
    }
    
    /**
     * Guardar actualización pendiente
     */
    savePendingUpdate(info) {
        try {
            const saveData = {
                version: info.version,
                releaseNotes: info.releaseNotes,
                releaseDate: info.releaseDate,
                releaseUrl: info.releaseUrl || `https://github.com/${this.githubOwner}/${this.githubRepo}/releases/tag/v${info.version}`,
                commitList: info.commitList || [],
                timestamp: new Date().toISOString()
            };
            fs.writeFileSync(this.updateInfoPath, JSON.stringify(saveData, null, 2), 'utf8');
            logger.debug('💾 Actualización pendiente guardada:', info.version);
        } catch (e) {
            console.error('❌ Error guardando actualización pendiente:', e);
        }
    }
    
    /**
     * Limpiar actualización pendiente
     */
    clearPendingUpdate() {
        try {
            if (fs.existsSync(this.updateInfoPath)) {
                fs.unlinkSync(this.updateInfoPath);
                logger.debug('🗑️ Actualización pendiente eliminada');
            }
            this.pendingUpdateInfo = null;
        } catch (e) {
            console.error('❌ Error limpiando actualización pendiente:', e);
        }
    }
    
    /**
     * Verificar y mostrar actualización pendiente al iniciar
     */
    async checkAndShowPendingUpdate() {
        const pending = this.loadPendingUpdate();
        const currentVersion = app.getVersion();
        
        if (pending) {
            // Verificar que la versión pendiente sea MAYOR que la actual
            if (this.isVersionGreater(pending.version, currentVersion)) {
                logger.debug('🔔 Mostrando actualización pendiente:', pending.version, '> actual:', currentVersion);
                
                if ((!pending.releaseNotes || (Array.isArray(pending.releaseNotes) && pending.releaseNotes.length === 0))) {
                    const releases = await this.fetchGitHubReleases();
                    const formattedReleases = this.formatReleasesForModal(releases, currentVersion);
                    if (formattedReleases.length > 0) {
                        pending.releaseNotes = formattedReleases;
                    }
                }

                if (!pending.releaseUrl) {
                    pending.releaseUrl = `https://github.com/${this.githubOwner}/${this.githubRepo}/releases/tag/v${pending.version}`;
                }

                if (!Array.isArray(pending.commitList) || pending.commitList.length === 0) {
                    pending.commitList = await this.fetchReleaseCommits(currentVersion, pending.version);
                }
                
                setTimeout(() => {
                    this.promptInstallUpdate(pending);
                }, 1500);
                return true;
            } else {
                // Si la versión pendiente es igual o menor, eliminarla
                logger.debug('🗑️ Versión pendiente obsoleta:', pending.version, '<= actual:', currentVersion);
                this.clearPendingUpdate();
            }
        }
        return false;
    }
    
    setupEventListeners() {
        // Verificando actualizaciones
        autoUpdater.on('checking-for-update', () => {
            logger.debug('🔍 [UPDATE-EVENT] Buscando actualizaciones...');
            this.sendStatusToWindow('checking-for-update');
            this.sendLogToRenderer('🔍 Buscando actualizaciones...');
        });
        
        // Actualización disponible
        autoUpdater.on('update-available', (info) => {
            logger.debug('✅ [UPDATE-EVENT] Actualización disponible:', info.version);
            logger.debug('✅ [UPDATE-EVENT] Info completa:', JSON.stringify(info, null, 2));
            this.updateAvailable = true;
            this.sendStatusToWindow('update-available', info);
            this.sendLogToRenderer('✅ Actualización disponible: ' + info.version);
        });
        
        // No hay actualizaciones
        autoUpdater.on('update-not-available', (info) => {
            logger.debug('ℹ️ [UPDATE-EVENT] No hay actualizaciones disponibles');
            logger.debug('ℹ️ [UPDATE-EVENT] Versión actual es la más reciente:', info ? info.version : 'unknown');
            this.sendStatusToWindow('update-not-available', info);
            this.sendLogToRenderer('ℹ️ No hay actualizaciones - versión actual: ' + (info ? info.version : 'unknown'));
        });
        
        // Error en la actualización
        autoUpdater.on('error', (err) => {
            const msg = err && err.message ? err.message : 'Error desconocido';
            console.error('❌ [UPDATE-EVENT] Error en auto-updater:', msg);
            if (err && err.stack) {
                console.error('❌ [UPDATE-EVENT] Stack:', err.stack);
            }

            // Si ya hay update disponible/descargado, tratar como no crítico
            if (this.updateAvailable || this.updateDownloaded) {
                this.sendLogToRenderer('⚠️ Error no crítico en updater: ' + msg);
                return;
            }

            this.sendStatusToWindow('error', msg);
            this.sendLogToRenderer('❌ ERROR: ' + msg);
        });
        
        // Progreso de descarga
        autoUpdater.on('download-progress', (progressObj) => {
            const logMessage = `Velocidad: ${this.formatBytes(progressObj.bytesPerSecond)}/s - ` +
                              `${Math.round(progressObj.percent)}% - ` +
                              `${this.formatBytes(progressObj.transferred)} / ${this.formatBytes(progressObj.total)}`;
            logger.debug('📥', logMessage);
            this.sendStatusToWindow('download-progress', progressObj);
            this.sendLogToRenderer('📥 Descargando: ' + Math.round(progressObj.percent) + '%');
        });
        
        // Actualización descargada
        autoUpdater.on('update-downloaded', async (info) => {
            logger.debug('✅ Actualización descargada:', info.version);
            this.sendLogToRenderer('✅ Actualización descargada: ' + info.version);
            this.updateDownloaded = true;
            
            // Obtener releases de GitHub para mostrar en el modal
            const currentVersion = app.getVersion();
            const releases = await this.fetchGitHubReleases();
            const formattedReleases = this.formatReleasesForModal(releases, currentVersion);
            
            // Enriquecer info con releases de GitHub
            const enrichedInfo = {
                ...info,
                releaseNotes: formattedReleases.length > 0 ? formattedReleases : info.releaseNotes,
                releaseDate: info.releaseDate || new Date().toISOString(),
                releaseUrl: info.releaseUrl || `https://github.com/${this.githubOwner}/${this.githubRepo}/releases/tag/v${info.version}`,
                commitList: Array.isArray(info.commitList) && info.commitList.length > 0 ? info.commitList : (this.enrichedCommits || [])
            };
            
            // Guardar como pendiente
            this.savePendingUpdate(enrichedInfo);
            
            this.sendStatusToWindow('update-downloaded', enrichedInfo);
            
            // Mostrar modal de actualización
            this.promptInstallUpdate(enrichedInfo);
        });
    }
    
    // Verificar actualizaciones manualmente
    checkForUpdates() {
        if (!app.isPackaged) {
            logger.debug('🔧 No se verifican actualizaciones en modo desarrollo');
            return Promise.resolve({ updateAvailable: false });
        }
        
        return autoUpdater.checkForUpdates();
    }
    
    // Verificar actualizaciones silenciosamente (al iniciar la app)
    async checkForUpdatesAndNotify() {
        // Log inmediato al entrar
        const mainWin = BrowserWindow.getAllWindows()[0];
        const log = (msg) => {
            logger.debug('[UPDATER] ' + msg);
            if (mainWin && !mainWin.isDestroyed()) {
                if (mainWin && !mainWin.isDestroyed()) {
                    mainWin.webContents.send('update-log', msg);
                }
            }
        };
        
        log('🚀 ENTRANDO a checkForUpdatesAndNotify');
        log('🚀 app.isPackaged = ' + app.isPackaged);
        
        if (!app.isPackaged) {
            log('🔧 Modo desarrollo - saltando verificación');
            return;
        }
        
        log('🔍 Verificando... Versión actual: ' + app.getVersion());
        log('🔍 Iniciando diagnóstico de acceso a GitHub...');
        
        try {
            const diagnosis = await this.diagnoseGitHubAccess();
            
            log('📊 Diagnóstico resultado: ' + (diagnosis.success ? 'OK' : 'FALLO'));
            
            if (!diagnosis.success) {
                log('❌ No se puede acceder a GitHub: ' + diagnosis.error);
                return;
            }
            
            // Verificar si hay versión más nueva
            const latestVersion = diagnosis.release.tag_name.replace(/^v/, '');
            const currentVersion = app.getVersion();
            
            log(`📊 Comparando: actual=${currentVersion} vs GitHub=${latestVersion}`);
            
            if (!this.isVersionGreater(latestVersion, currentVersion)) {
                log('✅ Ya tienes la última versión!');
                return;
            }
            
            log(`🆕 Nueva versión disponible: ${latestVersion}`);
            log('⏳ Recopilando commits y notas antes de descargar...');
            
            this.enrichedCommits = await this.fetchReleaseCommits(currentVersion, latestVersion);
            log(`📝 Commits encontrados: ${this.enrichedCommits.length}`);
            
            log('⏳ Iniciando descarga con electron-updater...');
            autoUpdater.checkForUpdatesAndNotify()
                .then(result => {
                    log('📩 electron-updater Promise resuelta');
                    if (result) {
                        log('✅ Resultado: v' + result.updateInfo.version);
                    } else {
                        log('ℹ️ Resultado: null');
                    }
                })
                .catch(err => {
                    log('❌ Error en electron-updater: ' + err.message);
                });
        } catch (err) {
            log('❌ Error en diagnóstico: ' + err.message);
            log('❌ Stack: ' + err.stack);
        }
    }
    
    // Instalar actualización y reiniciar
    quitAndInstall() {
        autoUpdater.quitAndInstall(false, true);
    }
    
    // Preguntar si quiere instalar la actualización
    promptInstallUpdate(info) {
  // Nunca bloquear el flujo de desarrollo con la ventana modal de producción.
  if (!shouldShowUpdateModal(app.isPackaged)) {
    logger.debug('🔧 Modo desarrollo: Modal de actualización omitido');
    return;
  }
  logger.debug('📦 Mostrando modal de actualización de producción');
        
        this.mainWindow = BrowserWindow.getAllWindows()[0];
        if (!this.mainWindow) return;

        // Si ya existe una ventana de update, solo enfocarla
        if (this.updateWindow && !this.updateWindow.isDestroyed()) {
            this.updateWindow.focus();
            return;
        }
        
        this._allowClose = false;

        this.updateWindow = new BrowserWindow({
            width: 900,
            height: 520,
            minWidth: 900,
            minHeight: 520,
            maxWidth: 900,
            maxHeight: 520,
            parent: this.mainWindow,
            modal: true,
            resizable: false,
            minimizable: false,
            maximizable: false,
            movable: false,
            closable: false,
            show: false,
            frame: false,
            backgroundColor: '#232323',
            skipTaskbar: true,
            alwaysOnTop: true,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: true,
                webSecurity: true,
                preload: require('path').join(__dirname, '../../preload/scripts/updatePreload.js')
            }
        });

        // Bloquear mainWindow
        this.mainWindow.setEnabled(false);
        
        // Sincronizar minimizar/restaurar
        this._minimizeMainHandler = () => {
            if (this.updateWindow && !this.updateWindow.isDestroyed()) {
                this.updateWindow.minimize();
            }
        };
        this.mainWindow.on('minimize', this._minimizeMainHandler);
        
        this._restoreMainHandler = () => {
            if (this.updateWindow && !this.updateWindow.isDestroyed()) {
                this.updateWindow.restore();
                this.updateWindow.show();
                this.updateWindow.focus();
            }
        };
        this.mainWindow.on('restore', this._restoreMainHandler);
        
        // Cuando se cierra el main, cerrar el modal también (sin instalar)
        this._closeMainHandler = () => {
            logger.debug('🔒 Main cerrado - cerrando modal de update (sin instalar)');
            // Guardar la actualización pendiente para el próximo inicio
            this.savePendingUpdate(info);
            this.closeUpdateWindow();
        };
        this.mainWindow.on('close', this._closeMainHandler);
        
        // Mantener foco en updateWindow
        this._focusMainHandler = () => {
            if (this.updateWindow && !this.updateWindow.isDestroyed()) {
                setTimeout(() => this.updateWindow.focus(), 50);
            }
        };
        this.mainWindow.on('focus', this._focusMainHandler);

        const isDev = !app.isPackaged;
        const path = require('path');
        
        // Determinar la ruta base según el entorno
        // En Dev: src/main/services -> ../../renderer/html/update.html
        // En Prod: suele ser la misma estructura dentro de app.asar
        let updatePath = path.join(__dirname, '../../renderer/html/update.html');
        
        // Fallback para producción si la estructura cambia
        if (!isDev && !require('fs').existsSync(updatePath)) {
            // Intentar ruta alternativa sin 'src' si el build lo aplana
            updatePath = path.join(__dirname, '../renderer/html/update.html');
        }

        logger.debug(`[UPDATE] Entorno: ${isDev ? 'DEV' : 'PROD'}`);
        logger.debug(`[UPDATE] Cargando modal desde: ${updatePath}`);

  this.updateWindow.loadFile(updatePath);

  this.updateWindow.webContents.once('did-finish-load', async () => {
    if (this.updateWindow && !this.updateWindow.isDestroyed()) {
      let themeData = null;
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        try {
          themeData = await this.mainWindow.webContents.executeJavaScript(
            `(() => { try { const n = localStorage.getItem('seaxmusic_theme') || 'rojo'; return { themeName: n }; } catch(e) { return null; } })()`
          );
        } catch (e) {
          logger.debug('⚠️ No se pudo leer tema del mainWindow:', e.message);
        }
      }

      if (themeData) {
        this.updateWindow.webContents.send('update-theme', themeData);
      }

      const updateData = {
        currentVersion: app.getVersion(),
        version: info.version,
        releaseNotes: info.releaseNotes,
        releaseDate: info.releaseDate || new Date().toISOString(),
        releaseUrl: info.releaseUrl || `https://github.com/${this.githubOwner}/${this.githubRepo}/releases/tag/v${info.version}`,
        commitList: info.commitList || []
      };
      this.updateWindow.webContents.send('update-info', updateData);
    }
  });

    this.updateWindow.once('ready-to-show', () => {
      this.updateWindow.show();
      this.updateWindow.focus();

      // DevTools para debug en modo dev
      if (process.argv.includes('--dev')) {
        this.updateWindow.webContents.openDevTools({ mode: 'detach' });
      }

      // Notificar al main renderer que el modal se abrió
      if (this.mainWindow && !this.mainWindow.isDestroyed() && this.mainWindow.webContents && !this.mainWindow.webContents.isDestroyed()) {
        this.mainWindow.webContents.send('update-modal-opened');
      }
    });

        // Prevenir cierre accidental
        this.updateWindow.on('close', (e) => {
            if (!this._allowClose) {
                e.preventDefault();
                this.updateWindow.show();
                this.updateWindow.focus();
            }
        });

  // IPC: Actualizar ahora
  ipcMain.removeAllListeners('update-install');
  ipcMain.on('update-install', (event) => {
    if (!this.updateWindow || this.updateWindow.isDestroyed() || this.updateWindow.webContents !== event?.sender) return;
            logger.debug('🚀 Usuario eligió instalar actualización');
            
            if (!app.isPackaged) {
                logger.debug('DEV MODE: install skipped - mostrando mensaje');
                // En modo dev, mostrar mensaje en lugar de cerrar silenciosamente
                if (this.updateWindow && !this.updateWindow.isDestroyed()) {
                    if (this.updateWindow && !this.updateWindow.isDestroyed()) {
                        this.updateWindow.webContents.send('update-dev-mode', {
                        message: 'Modo desarrollo: La instalación se omite. En producción, la app se reiniciaría para actualizar.'
                        });
                    }
                }
                return;
            }
            
            this.clearPendingUpdate();
            this.closeUpdateWindow();
            
            if (this.updateDownloaded) {
                this.quitAndInstall();
            }
        });

        // IPC: Más tarde
        ipcMain.removeAllListeners('update-later');
        ipcMain.on('update-later', (event) => {
          if (!this.updateWindow || this.updateWindow.isDestroyed() || this.updateWindow.webContents !== event?.sender) return;
            logger.debug('⏰ Usuario pospuso la actualización');
            // Guardar para mostrar en próximo inicio
            this.savePendingUpdate(info);
            this.closeUpdateWindow();
        });

        // Al cerrar ventana
        this.updateWindow.on('closed', () => {
            this.cleanupWindowSync();
            if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                this.mainWindow.setEnabled(true);
                if (this.mainWindow.webContents && !this.mainWindow.webContents.isDestroyed()) {
                    this.mainWindow.webContents.send('update-modal-closed');
                }
            }
            this.updateWindow = null;
        });
    }
    
    /**
     * Limpiar sincronización de ventanas
     */
    cleanupWindowSync() {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            if (this._minimizeMainHandler) {
                this.mainWindow.removeListener('minimize', this._minimizeMainHandler);
            }
            if (this._restoreMainHandler) {
                this.mainWindow.removeListener('restore', this._restoreMainHandler);
            }
            if (this._focusMainHandler) {
                this.mainWindow.removeListener('focus', this._focusMainHandler);
            }
            if (this._closeMainHandler) {
                this.mainWindow.removeListener('close', this._closeMainHandler);
            }
            try {
                this.mainWindow.setEnabled(true);
            } catch (e) {}
        }
        this._minimizeMainHandler = null;
        this._restoreMainHandler = null;
        this._focusMainHandler = null;
        this._closeMainHandler = null;
    }
    
    /**
     * Cerrar ventana de update de forma segura
     */
    closeUpdateWindow() {
        if (this.updateWindow && !this.updateWindow.isDestroyed()) {
            this._allowClose = true;
            this.cleanupWindowSync();
            this.updateWindow.close();
            this.updateWindow = null;
        }
    }
    
    // Enviar estado a la ventana del renderer
    sendStatusToWindow(status, data = null) {
        const mainWindow = BrowserWindow.getAllWindows()[0];
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
            mainWindow.webContents.send('update-status', { status, data });
        }
    }
    
    // Enviar logs al renderer para debug
    sendLogToRenderer(message) {
        const mainWindow = BrowserWindow.getAllWindows()[0];
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
            mainWindow.webContents.send('update-log', message);
        }
    }
    
    // Formatear bytes para mostrar
    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
}

module.exports = AppUpdater;
