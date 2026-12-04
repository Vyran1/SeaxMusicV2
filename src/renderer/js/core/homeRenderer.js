// Renderizado de módulos de Inicio, historial, Seax Vibes, DJ y esqueletos
async function checkInitialSession() {
  if (window.appState) {
    window.appState.loaderAllowed = true;
  }
  window.showLoader?.('Cargando tu música...');
  window.updateLoaderStatus?.('Conectando con SeaxMusic...');

  try {
    const userData = await window.electronAPI.loadUserData();
    if (userData && userData.isLoggedIn) {
      window.appState.isLoggedIn = true;
      window.updateLoaderStatus?.('Bienvenido de vuelta...');
    }
  } catch (e) {
    Logger.debug('No hay sesión previa');
  }

  loadFavoritesContent();
  loadRecentlyPlayed();
}

function loadFavoritesContent() {
  const userPlaylistGrid = document.getElementById('userPlaylistGrid');
  if (userPlaylistGrid) {
    renderUserPlaylist();
  }

  window.appState.contentLoaded.favorites = true;
  window.checkAllContentLoaded?.();

  renderHomeModules();
}

function loadRecentlyPlayed(silent = false) {
  const state = window.appState;
  const recentGrid = document.getElementById('recentGrid');

  const userData = localStorage.getItem('seaxmusic_user');
  if (!userData) {
    if (!silent && recentGrid) {
      recentGrid.innerHTML = `
        <div class="skeleton-card"><div class="skeleton-line"></div></div>
        <div class="skeleton-card"><div class="skeleton-line"></div></div>
        <div class="skeleton-card"><div class="skeleton-line"></div></div>
        <div class="skeleton-card"><div class="skeleton-line"></div></div>
      `;
    }
    state.recentHistory = [];
    state.contentLoaded.history = true;
    window.checkAllContentLoaded?.();
    renderHomeModules();
    return;
  }

  if (!silent && recentGrid) {
    recentGrid.innerHTML = `
      <div class="skeleton-card"><div class="skeleton-line"></div></div>
      <div class="skeleton-card"><div class="skeleton-line"></div></div>
      <div class="skeleton-card"><div class="skeleton-line"></div></div>
      <div class="skeleton-card"><div class="skeleton-line"></div></div>
      <div class="skeleton-card"><div class="skeleton-line"></div></div>
      <div class="skeleton-card"><div class="skeleton-line"></div></div>
    `;
    window.updateLoaderStatus?.('Cargando tu historial...');
  }

  if (window.electronAPI && window.electronAPI.getHistoryVideos) {
    window.electronAPI.getHistoryVideos()
      .then(response => {
        state.contentLoaded.history = true;
        if (response.success && response.videos.length > 0) {
          Logger.debug('📺 Historial recibido:', response.videos.length, 'videos');

          state.recentHistory = response.videos.map(v => ({
            videoId: v.videoId,
            title: v.title,
            artist: v.artist || v.channel,
            channel: v.channel,
            thumbnail: v.thumbnail,
            duration: v.duration
          }));

          displayVideosInGrid(recentGrid, response.videos);
        } else {
          displayPlaceholderContent(recentGrid, 'recent');
        }
        window.checkAllContentLoaded?.();
        renderHomeModules();
      })
      .catch(err => {
        console.error('Error cargando historial:', err);
        state.contentLoaded.history = true;
        displayPlaceholderContent(recentGrid, 'recent');
        window.checkAllContentLoaded?.();
        renderHomeModules();
      });
  } else {
    state.contentLoaded.history = true;
    displayPlaceholderContent(recentGrid, 'recent');
    window.checkAllContentLoaded?.();
    renderHomeModules();
  }
}

function createImageWithFallback(video) {
  const videoId = String(video.videoId || '').replace(/[^\w-]/g, '');
  const defaultImg = './assets/img/icon.png';

  const primarySrc = video.thumbnail && video.thumbnail.startsWith('http')
    ? video.thumbnail
    : (videoId ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg` : defaultImg);

  return `
    <img class="card-img" src="${window.escapeHtml(primarySrc)}"
         onerror="this.onerror=null; this.src='https://i.ytimg.com/vi/${videoId}/hqdefault.jpg'; this.onerror=function(){this.src='./assets/img/icon.png'};"
         alt="" loading="lazy" decoding="async">
  `;
}

function displayVideosInGrid(gridElement, videos) {
  if (!gridElement) return;
  gridElement.innerHTML = '';

  videos.forEach(video => {
    const card = document.createElement('div');
    card.className = 'music-card';
    card.setAttribute('data-video-id', video.videoId);
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');

    const artistName = video.channel || video.artist || 'SeaxMusic';
    const videoTitle = video.title || 'Sin título';
    card.setAttribute('aria-label', `${videoTitle} — ${artistName}`);

    card.innerHTML = `
      <div class="card-image">
        ${createImageWithFallback(video)}
        <div class="card-overlay">
          <button class="play-card-btn" aria-label="Reproducir ${window.escapeHtml(videoTitle)}"><i class="fas fa-play"></i></button>
          <button class="add-queue-card-btn" title="Añadir a la cola" aria-label="Añadir a la cola"><i class="fas fa-plus"></i></button>
        </div>
        ${video.duration ? `<span class="card-duration">${video.duration}</span>` : ''}
      </div>
      <div class="card-info">
        <p class="card-title" title="${window.escapeHtml(videoTitle)}">${window.escapeHtml(videoTitle)}</p>
        <p class="card-artist" title="${window.escapeHtml(artistName)}">${window.escapeHtml(artistName)}</p>
      </div>
    `;
    const fallbackBg = video.thumbnail || (video.videoId ? `https://i.ytimg.com/vi/${video.videoId}/maxresdefault.jpg` : './assets/img/icon.png');
    card.style.setProperty('--card-bg', `url('${fallbackBg}')`);

    const addQueueBtn = card.querySelector('.add-queue-card-btn');
    addQueueBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.addToQueue(video);
    });

    card.addEventListener('click', () => {
      Logger.debug('🎵 Reproduciendo:', videoTitle);

      window.appState.currentTrack = {
        videoId: video.videoId,
        title: videoTitle,
        artist: artistName,
        thumbnail: video.thumbnail,
        channel: artistName
      };

      document.getElementById('trackName').textContent = videoTitle;
      document.getElementById('trackArtist').textContent = artistName;
      document.getElementById('trackImage').src = video.thumbnail;

      window.updateLikeButton?.();

      if (window.electronAPI && window.electronAPI.playVideo) {
        window.electronAPI.playVideo(video.videoId, videoTitle, artistName);
      } else if (window.electronAPI && window.electronAPI.send) {
        window.electronAPI.send('play-audio', {
          url: video.url,
          title: videoTitle,
          artist: artistName
        });
      }
    });

    gridElement.appendChild(card);
  });
}

function displayPlaceholderContent(gridElement, type) {
  if (!gridElement) return;
  gridElement.innerHTML = '';

  const placeholderItems = type === 'featured'
    ? [
        { title: 'Mix Diario 1', icon: 'fa-music' },
        { title: 'Top Hits', icon: 'fa-fire' },
        { title: 'Descubrimiento', icon: 'fa-compass' }
      ]
    : [
        { title: 'Tu historial aparecerá aquí', icon: 'fa-history' }
      ];

  placeholderItems.forEach(item => {
    const card = document.createElement('div');
    card.className = 'music-card placeholder-card';
    card.innerHTML = `
      <div class="card-image" style="background: linear-gradient(135deg, #282828, #E13838);">
        <i class="fas ${item.icon}" style="font-size: 48px; color: rgba(255,255,255,0.3);"></i>
      </div>
      <p class="card-title">${window.escapeHtml(item.title)}</p>
    `;
    gridElement.appendChild(card);
  });
}

function getUniqueTracks(tracks = []) {
  const seen = new Set();
  return tracks.filter(track => {
    if (!track || !track.videoId || seen.has(track.videoId)) return false;
    seen.add(track.videoId);
    return true;
  });
}

function hashStringToSeed(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function mulberry32(seed) {
  return function () {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(list, seed) {
  const rng = mulberry32(seed);
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getSeaxVibesMix() {
  if (window.djEngine) {
    const djMix = window.djEngine.generateSeaxVibes();
    if (djMix?.tracks?.length >= 5) {
      Logger.debug('[SEAX VIBES] 🔥 Usando DJ Engine mix:', djMix.tracks.length, 'canciones');
      return djMix.tracks.slice(0, 12);
    }
  }

  const base = getUniqueTracks(window.appState.recentHistory || []);
  const seed = hashStringToSeed(new Date().toISOString().slice(0, 10));
  const shuffled = seededShuffle(base, seed);
  return shuffled.slice(0, 12);
}

function playTrack(track, queue = null, startIndex = 0) {
  if (!track || !track.videoId || !window.electronAPI) return;

  if (window.electronAPI.clearCurrentPlaylist) {
    window.electronAPI.clearCurrentPlaylist();
  }
  if (window.playlistManager) {
    window.playlistManager.currentPlayingPlaylist = null;
  }

  if (queue && window.setPlayQueue) {
    window.setPlayQueue(queue, startIndex);
  }

  window.electronAPI.playAudio(
    `https://www.youtube.com/watch?v=${track.videoId}`,
    track.title || 'Sin título',
    track.artist || track.channel || 'Artista desconocido'
  );
}

function renderHomeMusicGrid(gridEl, videos, emptyLabel) {
  if (!gridEl) return;
  gridEl.innerHTML = '';

  if (!videos || videos.length === 0) {
    gridEl.innerHTML = `
      <div class="music-card placeholder-card home-empty-card">
        <div class="card-image">
          <i class="fas fa-music" style="font-size: 40px; color: rgba(255,255,255,0.25);"></i>
        </div>
        <div class="card-info">
          <p class="card-title">${emptyLabel}</p>
          <p class="card-artist">Explora y vuelve aquí</p>
        </div>
      </div>
    `;
    return;
  }

  videos.forEach(video => {
    const card = document.createElement('div');
    card.className = 'music-card';
    if (video.videoId) {
      card.dataset.videoId = video.videoId;
    }
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');

    const artistName = video.channel || video.artist || 'SeaxMusic';
    const videoTitle = video.title || 'Sin título';
    card.setAttribute('aria-label', `${videoTitle} — ${artistName}`);

    card.innerHTML = `
      <div class="card-image">
        ${createImageWithFallback(video)}
        <div class="card-overlay">
          <button class="play-card-btn" aria-label="Reproducir ${window.escapeHtml(videoTitle)}"><i class="fas fa-play"></i></button>
          <button class="add-queue-card-btn" title="Añadir a la cola" aria-label="Añadir a la cola"><i class="fas fa-plus"></i></button>
        </div>
        ${video.duration ? `<span class="card-duration">${video.duration}</span>` : ''}
      </div>
      <div class="card-info">
        <p class="card-title" title="${window.escapeHtml(videoTitle)}">${window.escapeHtml(videoTitle)}</p>
        <p class="card-artist" title="${window.escapeHtml(artistName)}">${window.escapeHtml(artistName)}</p>
      </div>
    `;
    const fallbackBg = video.thumbnail || (video.videoId ? `https://i.ytimg.com/vi/${video.videoId}/maxresdefault.jpg` : './assets/img/icon.png');
    card.style.setProperty('--card-bg', `url('${fallbackBg}')`);

    const addQueueBtn = card.querySelector('.add-queue-card-btn');
    addQueueBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.addToQueue(video);
    });

    card.addEventListener('click', () => {
      playTrack(video);
    });

    gridEl.appendChild(card);
  });
}

function renderUserPlaylist() {
  const grid = document.getElementById('userPlaylistGrid');
  if (!grid) return;

  const userData = localStorage.getItem('seaxmusic_user');
  if (!userData) {
    grid.innerHTML = `<div class="empty-state-card">
      <i class="fas fa-user-lock"></i>
      <p>Inicia sesión para ver tus playlists</p>
    </div>`;
    return;
  }

  const userPlaylists = window.playlistManager?.playlists || [];

  if (userPlaylists.length === 0) {
    grid.innerHTML = `<div class="empty-state-card">
      <i class="fas fa-plus-circle"></i>
      <p>Crea tu primera playlist</p>
      <button class="create-playlist-cta" onclick="window.playlistManager?.openModal()">
        <i class="fas fa-plus"></i> Nueva playlist
      </button>
    </div>`;
    return;
  }

  grid.innerHTML = '';
  userPlaylists.slice(0, 6).forEach(playlist => {
    const card = document.createElement('div');
    card.className = 'music-card playlist-home-card';
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Playlist ${playlist.name}`);

    const trackCount = (playlist.tracks || []).length;
    const coverHtml = window.playlistManager?.getPlaylistCoverHtml(playlist, 'medium') || '<i class="fas fa-music"></i>';

    card.innerHTML = `
      <div class="card-image playlist-card-cover">
        ${coverHtml}
        <div class="card-overlay">
          <button class="play-card-btn" aria-label="Reproducir playlist ${window.escapeHtml(playlist.name)}"><i class="fas fa-play"></i></button>
        </div>
        <span class="card-badge">${trackCount} canciones</span>
      </div>
      <div class="card-info">
        <p class="card-title" title="${window.escapeHtml(playlist.name)}">${window.escapeHtml(playlist.name)}</p>
        <p class="card-artist">${window.escapeHtml(playlist.description || 'Tu playlist')}</p>
      </div>
    `;

    card.querySelector('.play-card-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.playlistManager?.playPlaylist(playlist, false);
    });

    card.addEventListener('click', () => {
      window.playlistManager?.showPlaylist(playlist.id);
    });

    grid.appendChild(card);
  });
}

function renderSeaxVibes() {
  const grid = document.getElementById('seaxVibesGrid');
  if (!grid) return;
  const mix = getSeaxVibesMix();
  renderHomeMusicGrid(grid, mix, 'Seax Vibes espera tus primeros plays');
}

function renderDJPlaylists() {
  const grid = document.getElementById('djPlaylistsGrid');
  if (!grid) return;

  if (!window.djEngine) {
    grid.innerHTML = `<div class="dj-loading">
      <i class="fas fa-spinner fa-spin"></i>
      <span>Analizando tu música...</span>
    </div>`;
    setTimeout(renderDJPlaylists, 500);
    return;
  }

  const playlists = window.djEngine.getAutoPlaylists();

  if (window.djEngine.autoPublishIfNeeded) {
    window.djEngine.autoPublishIfNeeded();
  }

  if (!playlists || playlists.length === 0) {
    grid.innerHTML = `<div class="dj-empty">
      <i class="fas fa-headphones-alt"></i>
      <h3>DJ Seax te está conociendo</h3>
      <p>Escucha más música para que pueda crear playlists personalizadas para ti</p>
    </div>`;
    return;
  }

  grid.innerHTML = '';

  playlists.forEach(playlist => {
    const card = document.createElement('div');
    card.className = 'dj-playlist-card';
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Playlist DJ ${playlist.name}`);
    card.style.setProperty('--accent-color', playlist.color || '#E13838');

    const thumbs = playlist.tracks.slice(0, 4).map(t =>
      t.thumbnail || `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`
    );

    const coverHtml = thumbs.length >= 4
      ? `<div class="dj-cover-collage">
          ${thumbs.map(src => `<img src="${window.escapeHtml(src)}" alt="" loading="lazy" decoding="async">`).join('')}
        </div>`
      : thumbs.length > 0
        ? `<img src="${window.escapeHtml(thumbs[0])}" alt="" class="dj-cover-single" loading="lazy" decoding="async">`
        : `<div class="dj-cover-icon"><i class="fas ${playlist.icon || 'fa-music'}"></i></div>`;

    card.innerHTML = `
      <div class="dj-card-cover">
        ${coverHtml}
        <div class="dj-card-overlay">
          <button class="dj-play-btn" aria-label="Reproducir ${window.escapeHtml(playlist.name)}"><i class="fas fa-play"></i></button>
        </div>
        <div class="dj-card-badge">
          <i class="fas ${playlist.icon || 'fa-magic'}"></i>
        </div>
      </div>
      <div class="dj-card-info">
        <h4>${window.escapeHtml(playlist.name)}</h4>
        <p>${window.escapeHtml(playlist.description)}</p>
        <span class="dj-track-count">${playlist.tracks.length} canciones</span>
      </div>
    `;

    card.querySelector('.dj-play-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.djEngine.playAutoPlaylist(playlist, false);
    });

    card.addEventListener('click', () => {
      const id = window.djEngine.ensureLocalDJPlaylist(playlist);
      if (id && window.playlistManager) {
        window.playlistManager.showPlaylist(id);
      } else {
        window.djEngine.playAutoPlaylist(playlist, true);
      }
    });

    grid.appendChild(card);
  });
}

function renderDynamicCards() {
  const container = document.getElementById('homeActionCards');
  if (!container) return;

  const unique = getUniqueTracks(window.appState.recentHistory || []);
  const resume = unique[0];
  const topPick = unique[2] || unique[1] || unique[0];
  const discover = unique[4] || unique[3] || unique[1];

  const cards = [
    {
      id: 'resume',
      title: 'Reanudar',
      subtitle: resume ? resume.title : 'Sin reproducción reciente',
      hint: resume ? (resume.artist || resume.channel || 'SeaxMusic') : 'Pon una canción',
      icon: 'fa-play',
      accent: 'accent',
      track: resume
    },
    {
      id: 'top',
      title: 'Top del día',
      subtitle: topPick ? topPick.title : 'Tu ranking personal',
      hint: topPick ? (topPick.artist || topPick.channel || 'SeaxMusic') : 'Historial vacío',
      icon: 'fa-bolt',
      accent: 'sun',
      track: topPick
    },
    {
      id: 'discover',
      title: 'Descubre',
      subtitle: discover ? discover.title : 'Busca algo nuevo',
      hint: discover ? (discover.artist || discover.channel || 'SeaxMusic') : 'Recomendaciones listas',
      icon: 'fa-compass',
      accent: 'night',
      track: discover
    }
  ];

  container.innerHTML = cards.map(card => `
    <button class="home-action-card ${card.accent}" data-action="${card.id}" ${card.track ? '' : 'data-empty="true"'}>
      <div class="action-card-icon"><i class="fas ${card.icon}"></i></div>
      <div class="action-card-text">
        <span class="action-card-title">${window.escapeHtml(card.title)}</span>
        <span class="action-card-subtitle">${window.escapeHtml(card.subtitle)}</span>
        <span class="action-card-hint">${window.escapeHtml(card.hint)}</span>
      </div>
      <div class="action-card-cta">
        <i class="fas fa-arrow-right"></i>
      </div>
    </button>
  `).join('');

  container.querySelectorAll('.home-action-card').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (action === 'resume' && resume) playTrack(resume);
      if (action === 'top' && topPick) playTrack(topPick);
      if (action === 'discover' && discover) playTrack(discover);
      if (!resume && action === 'resume') openSearchPage();
      if (!topPick && action === 'top') openSearchPage();
      if (!discover && action === 'discover') openSearchPage();
    });
  });
}

function renderMoments() {
  const grid = document.getElementById('momentsGrid');
  const subtitle = document.getElementById('momentsSubtitle');
  if (!grid) return;

  const hour = new Date().getHours();
  const momentLabel = hour < 12 ? 'Mañana' : hour < 19 ? 'Tarde' : 'Noche';
  if (subtitle) subtitle.textContent = `Mood perfecto para la ${momentLabel.toLowerCase()}`;

  const moments = [
    { id: 'morning', title: 'Aurora', subtitle: 'Sube la energía', icon: 'fa-sun', accent: 'sun' },
    { id: 'afternoon', title: 'Rojo Vivo', subtitle: 'Ritmo continuo', icon: 'fa-fire', accent: 'accent' },
    { id: 'night', title: 'Medianoche', subtitle: 'Vibe nocturna', icon: 'fa-moon', accent: 'night' }
  ];

  grid.innerHTML = moments.map(item => `
    <button class="moment-card ${item.accent}" data-moment="${item.id}">
      <div class="moment-card-icon"><i class="fas ${item.icon}"></i></div>
      <div class="moment-card-text">
        <span class="moment-title">${window.escapeHtml(item.title)}</span>
        <span class="moment-subtitle">${window.escapeHtml(item.subtitle)}</span>
      </div>
      <div class="moment-card-glow"></div>
    </button>
  `).join('');

  grid.querySelectorAll('.moment-card').forEach(btn => {
    btn.addEventListener('click', () => {
      const mix = getSeaxVibesMix();
      if (mix.length > 0) {
        playTrack(mix[0], mix, 0);
      } else {
        openSearchPage();
      }
    });
  });
}

function renderHeroResume() {
  const card = document.getElementById('heroResumeCard');
  if (!card) return;

  const cover = document.getElementById('heroResumeCover');
  const titleEl = document.getElementById('heroResumeTitle');
  const artistEl = document.getElementById('heroResumeArtist');
  const resumeBtn = document.getElementById('heroResumeBtn');

  const track = getUniqueTracks(window.appState.recentHistory || [])[0];

  if (track) {
    if (cover) cover.src = track.thumbnail || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
    if (titleEl) titleEl.textContent = track.title || 'Sin título';
    if (artistEl) artistEl.textContent = track.artist || track.channel || 'SeaxMusic';
    if (resumeBtn) resumeBtn.disabled = false;
    card.dataset.videoId = track.videoId;
  } else {
    if (titleEl) titleEl.textContent = 'Sin reproducción';
    if (artistEl) artistEl.textContent = 'Pon algo para empezar';
    if (resumeBtn) resumeBtn.disabled = true;
    card.dataset.videoId = '';
  }
}

function openSearchPage() {
  const navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(item => {
    if (item.textContent.includes('Buscar')) {
      item.click();
    }
  });
}

function wireHomeActions() {
  const playMixBtn = document.getElementById('heroPlayMix');
  const exploreBtn = document.getElementById('heroExplore');
  const resumeBtn = document.getElementById('heroResumeBtn');
  const djPublishBtn = document.getElementById('djPublishBtn');

  if (playMixBtn) {
    playMixBtn.onclick = () => {
      const mix = getSeaxVibesMix();
      if (mix.length > 0) {
        playTrack(mix[0], mix, 0);
      } else {
        openSearchPage();
      }
    };
  }

  if (exploreBtn) {
    exploreBtn.onclick = () => {
      openSearchPage();
    };
  }

  if (resumeBtn) {
    resumeBtn.onclick = () => {
      const track = getUniqueTracks(window.appState.recentHistory || [])[0];
      if (track) playTrack(track);
    };
  }

  if (djPublishBtn) {
    djPublishBtn.onclick = () => {
      if (!window.djEngine) {
        Logger.debug('[DJ] No hay DJ Engine disponible');
        return;
      }

      djPublishBtn.classList.add('publishing');
      djPublishBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Publicando...';

      setTimeout(() => {
        const created = window.djEngine.publishDJPlaylists();
        djPublishBtn.classList.remove('publishing');

        if (created && created.length > 0) {
          djPublishBtn.innerHTML = `<i class="fas fa-check"></i> ${created.length} publicada${created.length > 1 ? 's' : ''}`;
          window.playlistManager?.refreshSidebar?.();
          setTimeout(() => {
            djPublishBtn.innerHTML = '<i class="fas fa-share"></i> Publicar';
          }, 3000);
        } else {
          djPublishBtn.innerHTML = '<i class="fas fa-info-circle"></i> Ya publicadas hoy';
          setTimeout(() => {
            djPublishBtn.innerHTML = '<i class="fas fa-share"></i> Publicar';
          }, 2000);
        }
      }, 500);
    };
  }
}

function renderHomeModules() {
  updateSmartBanner();

  if (typeof renderDJPlaylists === 'function') {
    renderDJPlaylists();
  }
  const hasUser = !!localStorage.getItem('seaxmusic_user');
  const hasHistory = (window.appState.recentHistory || []).length > 0;
  const hasFavorites = (window.appState.favorites || []).length > 0;
  if (!hasUser && !hasHistory && !hasFavorites) {
    renderHomeSkeletons();
    return;
  }
  renderHeroResume();
  renderDynamicCards();
  renderTopArtists();
  renderSeaxVibes();
  renderDJPlaylists();
  renderMoments();
  renderUserPlaylist();
}

function updateSmartBanner() {
  const hero = document.querySelector('.home-hero');
  const greetingEl = document.getElementById('homeGreeting');
  const subtitleEl = document.querySelector('.home-hero-subtitle');

  if (!hero) return;

  const hour = new Date().getHours();
  let timeClass = '';
  let greetingText = '';
  let subtitleText = '';

  let userName = 'Usuario';
  try {
    const storedUser = localStorage.getItem('seaxmusic_user');
    if (storedUser) {
      const parsed = JSON.parse(storedUser);
      if (parsed && parsed.name) {
        userName = parsed.name;
      }
    }
  } catch (e) {
    console.error('[BANNER] Error leyendo usuario:', e);
  }

  if (hour >= 5 && hour < 12) {
    timeClass = 'hero-morning';
    greetingText = '☀️ Buenos días,';
    subtitleText = 'Comienza tu día con el ritmo ideal.';
  } else if (hour >= 12 && hour < 19) {
    timeClass = 'hero-afternoon';
    greetingText = '🌤️ Buenas tardes,';
    subtitleText = 'Mantén la energía en alto durante la tarde.';
  } else {
    timeClass = 'hero-night';
    greetingText = '🌙 Buenas noches,';
    subtitleText = 'Desconéctate o relájate con la mejor vibra nocturna.';
  }

  hero.classList.remove('hero-morning', 'hero-afternoon', 'hero-night');
  hero.classList.add(timeClass);

  if (greetingEl) greetingEl.textContent = greetingText;
  const nameEl = document.getElementById('homeBannerName');
  if (nameEl) nameEl.textContent = userName;
  if (subtitleEl) subtitleEl.textContent = subtitleText;
}

async function renderTopArtists() {
  const section = document.getElementById('topArtistsSection');
  const row = document.getElementById('topArtistsRow');
  if (!section || !row) return;

  const history = window.appState.recentHistory || [];
  const favorites = window.appState.favorites || [];
  const allTracks = [...history, ...favorites];

  const artistCounts = {};
  const artistSampleTracks = {};

  allTracks.forEach(track => {
    const artistName = (track.artist || track.channel || '').trim();
    if (!artistName || artistName === 'SeaxMusic') return;

    artistCounts[artistName] = (artistCounts[artistName] || 0) + 1;
    if (!artistSampleTracks[artistName]) {
      artistSampleTracks[artistName] = track;
    }
  });

  const sortedArtists = Object.keys(artistCounts).sort((a, b) => artistCounts[b] - artistCounts[a]);

  let artistsToRender = [];

  if (sortedArtists.length >= 3) {
    artistsToRender = sortedArtists.slice(0, 7).map(name => {
      const track = artistSampleTracks[name];
      return {
        name,
        thumbnail: track?.thumbnail || `https://i.ytimg.com/vi/${track?.videoId}/hqdefault.jpg`,
        videoId: track?.videoId
      };
    });
  } else {
    artistsToRender = [
      { name: 'Coldplay', videoId: 'Dx43yLgA-A8', thumbnail: 'https://i.ytimg.com/vi/Dx43yLgA-A8/hqdefault.jpg' },
      { name: 'Billie Eilish', videoId: 'q-H8786zYpI', thumbnail: 'https://i.ytimg.com/vi/q-H8786zYpI/hqdefault.jpg' },
      { name: 'The Weeknd', videoId: '4NRXx6U8ABQ', thumbnail: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/hqdefault.jpg' },
      { name: 'Dua Lipa', videoId: 'TUVcZfQe-Kw', thumbnail: 'https://i.ytimg.com/vi/TUVcZfQe-Kw/hqdefault.jpg' },
      { name: 'Bruno Mars', videoId: 'PMivT7MJ41M', thumbnail: 'https://i.ytimg.com/vi/PMivT7MJ41M/hqdefault.jpg' },
      { name: 'Adele', videoId: 'YQHsXMglC9I', thumbnail: 'https://i.ytimg.com/vi/YQHsXMglC9I/hqdefault.jpg' },
      { name: 'Eminem', videoId: 'uelHwf8o7_U', thumbnail: 'https://i.ytimg.com/vi/uelHwf8o7_U/hqdefault.jpg' }
    ];
  }

  row.innerHTML = artistsToRender.map(artist => {
    let thumb = artist.thumbnail || './assets/img/icon.png';
    if (artist.videoId && (!artist.thumbnail || artist.thumbnail.includes('i.ytimg.com'))) {
      thumb = `https://i.ytimg.com/vi/${artist.videoId}/hqdefault.jpg`;
    }
    return `
      <button class="artist-bubble-card" data-artist="${window.escapeHtml(artist.name)}">
        <div class="artist-avatar-container">
          <img class="artist-avatar-img" src="${window.escapeHtml(thumb)}"
               onerror="this.onerror=null; this.src='./assets/img/icon.png';"
               alt="${window.escapeHtml(artist.name)}" loading="lazy" decoding="async">
          <div class="artist-play-overlay">
            <i class="fas fa-play"></i>
          </div>
        </div>
        <span class="artist-bubble-name">${window.escapeHtml(artist.name)}</span>
      </button>
    `;
  }).join('');

  row.querySelectorAll('.artist-bubble-card').forEach(card => {
    card.addEventListener('click', async () => {
      const artistName = card.dataset.artist;
      if (!artistName) return;

      Logger.debug(`[ARTIST MIX] 🎧 Iniciando mix para el artista: ${artistName}`);
      window.showLoader?.(`Cargando Mix de ${artistName}...`);

      try {
        const localTracks = allTracks.filter(track => {
          const name = (track.artist || track.channel || '').toLowerCase();
          return name.includes(artistName.toLowerCase());
        });

        if (localTracks.length >= 3) {
          Logger.debug(`[ARTIST MIX] Usando ${localTracks.length} canciones locales para el mix.`);
          window.hideLoader?.();
          playTrack(localTracks[0], localTracks, 0);
          return;
        }

        if (window.electronAPI && window.electronAPI.searchYouTube) {
          Logger.debug(`[ARTIST MIX] Buscando canciones en YouTube para: ${artistName}`);
          const response = await window.electronAPI.searchYouTube(`${artistName} mix canciones`);
          window.hideLoader?.();

          if (response.success && response.videos && response.videos.length > 0) {
            const tracks = response.videos.map(v => ({
              videoId: v.videoId,
              title: v.title,
              artist: v.channel || v.artist || artistName,
              thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
              duration: v.duration
            }));

            playTrack(tracks[0], tracks, 0);
          } else {
            Logger.debug('[ARTIST MIX] No se encontraron videos, abriendo búsqueda');
            openSearchWithArtist(artistName);
          }
        } else {
          window.hideLoader?.();
          openSearchWithArtist(artistName);
        }
      } catch (err) {
        console.error('[ARTIST MIX] Error al reproducir mix:', err);
        window.hideLoader?.();
        openSearchWithArtist(artistName);
      }
    });
  });

  section.style.display = 'block';
}

function openSearchWithArtist(artistName) {
  openSearchPage();
  setTimeout(() => {
    if (window.searchManager) {
      if (window.searchManager.searchInput) {
        window.searchManager.searchInput.value = artistName;
      }
      window.searchManager.performSearch(artistName);
    }
  }, 200);
}

function renderHomeSkeletons() {
  renderSkeletonGrid(document.getElementById('seaxVibesGrid'), 6);
  renderSkeletonGrid(document.getElementById('djPlaylistsGrid'), 4);
  renderSkeletonGrid(document.getElementById('userPlaylistGrid'), 6);
  renderSkeletonCards(document.getElementById('homeActionCards'), 3);
  renderSkeletonCards(document.getElementById('momentsGrid'), 3);
  renderHeroResume();
}

function renderSkeletonGrid(container, count) {
  if (!container) return;
  container.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const card = document.createElement('div');
    card.className = 'music-card skeleton-card';
    card.innerHTML = `
      <div class="card-image skeleton-box"></div>
      <div class="card-info">
        <div class="skeleton-line"></div>
        <div class="skeleton-line short"></div>
      </div>
    `;
    container.appendChild(card);
  }
}

function renderSkeletonCards(container, count) {
  if (!container) return;
  container.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const card = document.createElement('div');
    card.className = 'home-action-card skeleton-card';
    card.innerHTML = `
      <div class="action-card-icon skeleton-box"></div>
      <div class="action-card-text">
        <div class="skeleton-line"></div>
        <div class="skeleton-line short"></div>
      </div>
      <div class="action-card-cta skeleton-box"></div>
    `;
    container.appendChild(card);
  }
}

window.playTrack = playTrack;
window.renderHomeModules = renderHomeModules;
window.renderDJPlaylists = renderDJPlaylists;
window.wireHomeActions = wireHomeActions;
window.updateSmartBanner = updateSmartBanner;
window.loadFavoritesContent = loadFavoritesContent;
window.loadHistoryContent = loadRecentlyPlayed;
window.loadRecentlyPlayed = loadRecentlyPlayed;
window.checkInitialSession = checkInitialSession;
window.displayVideosInGrid = displayVideosInGrid;
