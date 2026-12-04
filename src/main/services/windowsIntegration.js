const path = require('path');
const zlib = require('zlib');
const { app, Menu, Tray, nativeImage } = require('electron');
const state = require('../state');
const logger = require('../utils/logger');

let trayInstance = null;
let cachedIcons = null;

// ===== Utilidad PNG RGBA pura para iconos nítidos de ThumbarButtons =====
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', zlib.deflateSync(raw)),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function renderGlyphIcon(painterFn) {
  const size = 32;
  const rgba = Buffer.alloc(size * size * 4);
  const samples = [0.125, 0.375, 0.625, 0.875];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < samples.length; sy++) {
        for (let sx = 0; sx < samples.length; sx++) {
          const nx = (x + samples[sx]) / size;
          const ny = (y + samples[sy]) / size;
          if (painterFn(nx, ny)) hits++;
        }
      }
      if (hits > 0) {
        const idx = (y * size + x) * 4;
        rgba[idx] = 245;
        rgba[idx + 1] = 245;
        rgba[idx + 2] = 247;
        rgba[idx + 3] = Math.round((hits / 16) * 255);
      }
    }
  }
  return nativeImage.createFromBuffer(encodeRgbaPng(size, size, rgba));
}

function getThumbarIcons() {
  if (cachedIcons) return cachedIcons;

  cachedIcons = {
    prev: renderGlyphIcon((x, y) => {
      const inBar = x >= 0.22 && x <= 0.31 && y >= 0.24 && y <= 0.76;
      const inTri = pointInTriangle(x, y, 0.35, 0.5, 0.76, 0.24, 0.76, 0.76);
      return inBar || inTri;
    }),
    play: renderGlyphIcon((x, y) => {
      return pointInTriangle(x, y, 0.28, 0.2, 0.8, 0.5, 0.28, 0.8);
    }),
    pause: renderGlyphIcon((x, y) => {
      const leftBar = x >= 0.27 && x <= 0.42 && y >= 0.22 && y <= 0.78;
      const rightBar = x >= 0.58 && x <= 0.73 && y >= 0.22 && y <= 0.78;
      return leftBar || rightBar;
    }),
    next: renderGlyphIcon((x, y) => {
      const inTri = pointInTriangle(x, y, 0.24, 0.24, 0.65, 0.5, 0.24, 0.76);
      const inBar = x >= 0.69 && x <= 0.78 && y >= 0.24 && y <= 0.76;
      return inBar || inTri;
    })
  };
  return cachedIcons;
}

function showAndFocusMainWindow() {
  const win = state.mainWindow;
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) {
    win.restore();
  }
  if (!win.isVisible()) {
    win.show();
  }
  win.focus();
  updateThumbarButtons();
}

function triggerPlayerAction(action) {
  const win = state.mainWindow;
  if (win && !win.isDestroyed()) {
    win.webContents.send('global-hotkey-triggered', { action });
    return;
  }
  const yt = state.getActiveYouTubeWindow();
  if (yt && !yt.isDestroyed()) {
    const map = { playPause: state.isPlaying ? 'pause' : 'play', next: 'next', prev: 'previous' };
    if (map[action]) {
      yt.webContents.send('youtube-control', map[action]);
    }
  }
}

function truncateText(text, maxLen = 42) {
  if (!text || typeof text !== 'string') return '';
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function updateTrayMenu() {
  if (!trayInstance || trayInstance.isDestroyed()) return;

  const track = state.lastVideoInfo;
  const title = track?.title ? truncateText(track.title, 34) : 'Listo para reproducir';
  const artist = track?.artist || track?.channel || '';
  const statusLabel = artist ? `${title} — ${truncateText(artist, 22)}` : title;

  trayInstance.setToolTip(
    track?.title
      ? `SeaxMusic: ${truncateText(track.title, 48)}`
      : 'SeaxMusic'
  );

  const menu = Menu.buildFromTemplate([
    { label: statusLabel, enabled: false },
    { type: 'separator' },
    {
      label: state.isPlaying ? 'Pausar' : 'Reproducir',
      click: () => triggerPlayerAction('playPause')
    },
    {
      label: 'Siguiente canción',
      click: () => triggerPlayerAction('next')
    },
    {
      label: 'Canción anterior',
      click: () => triggerPlayerAction('prev')
    },
    { type: 'separator' },
    {
      label: 'Abrir SeaxMusic',
      click: () => showAndFocusMainWindow()
    },
    {
      label: 'Salir',
      click: () => {
        state.isQuitting = true;
        app.quit();
      }
    }
  ]);

  trayInstance.setContextMenu(menu);
}

function updateThumbarButtons() {
  if (process.platform !== 'win32') return;
  const win = state.mainWindow;
  if (!win || win.isDestroyed()) return;

  try {
    const icons = getThumbarIcons();
    win.setThumbarButtons([
      {
        tooltip: 'Anterior',
        icon: icons.prev,
        click: () => triggerPlayerAction('prev')
      },
      {
        tooltip: state.isPlaying ? 'Pausar' : 'Reproducir',
        icon: state.isPlaying ? icons.pause : icons.play,
        click: () => triggerPlayerAction('playPause')
      },
      {
        tooltip: 'Siguiente',
        icon: icons.next,
        click: () => triggerPlayerAction('next')
      }
    ]);
  } catch (err) {
    logger.debug('[WINDOWS] Error actualizando ThumbarButtons:', err.message);
  }
}

function refreshWindowsIntegration() {
  updateTrayMenu();
  updateThumbarButtons();
}

function initWindowsIntegration() {
  if (trayInstance && !trayInstance.isDestroyed()) {
    refreshWindowsIntegration();
    return trayInstance;
  }

  try {
    const iconPath = path.join(__dirname, '../../renderer/assets/icons/icon.ico');
    const trayIcon = nativeImage.createFromPath(iconPath);
    trayInstance = new Tray(trayIcon);
    trayInstance.setToolTip('SeaxMusic');

    trayInstance.on('click', () => {
      const win = state.mainWindow;
      if (!win || win.isDestroyed()) return;
      if (win.isVisible() && !win.isMinimized() && win.isFocused()) {
        win.minimize();
      } else {
        showAndFocusMainWindow();
      }
    });

    trayInstance.on('double-click', () => {
      showAndFocusMainWindow();
    });

    updateTrayMenu();
  } catch (err) {
    logger.warn('[WINDOWS] No se pudo inicializar System Tray:', err.message);
  }

  updateThumbarButtons();
  return trayInstance;
}

function destroyWindowsIntegration() {
  if (trayInstance && !trayInstance.isDestroyed()) {
    try {
      trayInstance.destroy();
    } catch {
      // ignorar al cerrar
    }
  }
  trayInstance = null;
}

module.exports = {
  initWindowsIntegration,
  destroyWindowsIntegration,
  refreshWindowsIntegration,
  updateThumbarButtons,
  updateTrayMenu,
  showAndFocusMainWindow
};
