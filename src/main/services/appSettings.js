const Store = require('electron-store').default || require('electron-store');

// ===== AUDIO DSP: ecualizador gráfico de 10 bandas =====
// Frecuencias estándar de un EQ de plataforma musical.
const EQ_FREQUENCIES = Object.freeze([31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]);
const EQ_BAND_COUNT = EQ_FREQUENCIES.length;
const EQ_MIN_DB = -12;
const EQ_MAX_DB = 12;
const EQ_STEP_DB = 0.5;
const EQ_ZERO_BANDS = Object.freeze(new Array(EQ_BAND_COUNT).fill(0));

function sanitizeDb(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const clamped = Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, numeric));
  return Math.round(clamped / EQ_STEP_DB) * EQ_STEP_DB;
}

function sanitizeBands(rawBands) {
  if (!Array.isArray(rawBands) || rawBands.length !== EQ_BAND_COUNT) return null;
  const bands = [];
  for (const value of rawBands) {
    const db = sanitizeDb(value);
    if (db === null) return null;
    bands.push(db);
  }
  return bands;
}

function freezePreset(id, label, gains) {
  return Object.freeze({
    id,
    label,
    gains: Object.freeze(gains.map((value) => sanitizeDb(value) ?? 0))
  });
}

// Presets con curvas de 10 bandas. `custom` no tiene curva fija.
const EQ_PRESETS = Object.freeze({
  flat: freezePreset('flat', 'Plano (Original)', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  bass: freezePreset('bass', 'Bass Boost', [7, 6, 4.5, 2, 0, -0.5, -0.5, 0, 1, 1.5]),
  vocal: freezePreset('vocal', 'Voz Nítida', [-3, -2, -1, 0.5, 2.5, 4.5, 4, 2.5, 1, 0]),
  electronic: freezePreset('electronic', 'Electrónica / Club', [6, 5, 3, 1, 0, 0.5, 1.5, 3, 4.5, 4]),
  acoustic: freezePreset('acoustic', 'Acústico / Studio', [2, 1.5, 1, 0.5, 0, 0.5, 1, 2, 2.5, 2]),
  rock: freezePreset('rock', 'Rock', [5, 4, 2.5, 1, -0.5, -1, 0, 1.5, 3, 4]),
  pop: freezePreset('pop', 'Pop', [2, 1, 0, 1, 2, 3, 3, 2, 1, 0]),
  jazz: freezePreset('jazz', 'Jazz', [3, 2, 1, 0.5, 0, 0.5, 1, 1.5, 2, 2.5]),
  classical: freezePreset('classical', 'Clásica', [3, 2, 0.5, -0.5, -1, -0.5, 0, 1.5, 2.5, 3]),
  podcast: freezePreset('podcast', 'Podcast / Voz', [-4, -3, -1, 1, 3, 4.5, 4, 2.5, 0, -1]),
  custom: Object.freeze({ id: 'custom', label: 'Personalizado', gains: null })
});

const DEFAULT_AUDIO_CONFIG = Object.freeze({
  enabled: true,
  preset: 'flat',
  preamp: 0,
  bands: EQ_ZERO_BANDS,
  limiter: true
});

const DEFAULT_APP_SETTINGS = Object.freeze({
  minimizeToTray: false,
  discordRpcEnabled: true,
  discordRpcButtons: true,
  discordRpcShowPlaylist: true,
  eqEnabled: DEFAULT_AUDIO_CONFIG.enabled,
  eqPreset: DEFAULT_AUDIO_CONFIG.preset,
  eqPreamp: DEFAULT_AUDIO_CONFIG.preamp,
  eqBands: DEFAULT_AUDIO_CONFIG.bands,
  audioLimiter: DEFAULT_AUDIO_CONFIG.limiter,
  djCrossfadeMs: 6000
});

function isValidPreset(value) {
  return typeof value === 'string' && Object.hasOwn(EQ_PRESETS, value);
}

function validateAudioConfig(patch, base = DEFAULT_AUDIO_CONFIG) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { valid: false, error: 'Configuración de audio no válida' };
  }

  const current = {
    enabled: typeof base.enabled === 'boolean' ? base.enabled : DEFAULT_AUDIO_CONFIG.enabled,
    preset: isValidPreset(base.preset) ? base.preset : DEFAULT_AUDIO_CONFIG.preset,
    preamp: sanitizeDb(base.preamp) ?? DEFAULT_AUDIO_CONFIG.preamp,
    bands: sanitizeBands(base.bands) || [...EQ_ZERO_BANDS],
    limiter: typeof base.limiter === 'boolean' ? base.limiter : DEFAULT_AUDIO_CONFIG.limiter
  };
  const next = { ...current, bands: [...current.bands] };

  if (Object.hasOwn(patch, 'enabled')) {
    if (typeof patch.enabled !== 'boolean') {
      return { valid: false, error: 'El estado del ecualizador debe ser booleano' };
    }
    next.enabled = patch.enabled;
  }

  if (Object.hasOwn(patch, 'limiter')) {
    if (typeof patch.limiter !== 'boolean') {
      return { valid: false, error: 'El limitador debe ser booleano' };
    }
    next.limiter = patch.limiter;
  }

  if (Object.hasOwn(patch, 'preamp')) {
    const preamp = sanitizeDb(patch.preamp);
    if (preamp === null) {
      return { valid: false, error: 'Preamp no válido' };
    }
    next.preamp = preamp;
  }

  if (Object.hasOwn(patch, 'preset')) {
    if (!isValidPreset(patch.preset)) {
      return { valid: false, error: 'Preset de ecualizador no válido' };
    }
    next.preset = patch.preset;
    if (patch.preset !== 'custom' && !Object.hasOwn(patch, 'bands')) {
      next.bands = [...EQ_PRESETS[patch.preset].gains];
    }
  }

  if (Object.hasOwn(patch, 'bands')) {
    const bands = sanitizeBands(patch.bands);
    if (!bands) {
      return { valid: false, error: `El ecualizador debe tener ${EQ_BAND_COUNT} bandas válidas` };
    }
    next.bands = bands;
    if (!Object.hasOwn(patch, 'preset')) {
      next.preset = 'custom';
    }
  }

  return { valid: true, value: next };
}

let settingsStore = null;

function getSettingsStore() {
  if (!settingsStore) {
    settingsStore = new Store({
      name: 'app-settings',
      defaults: { ...DEFAULT_APP_SETTINGS }
    });
  }
  return settingsStore;
}

function validateAppSetting(key, value) {
  switch (key) {
    case 'minimizeToTray':
    case 'discordRpcEnabled':
    case 'discordRpcButtons':
    case 'discordRpcShowPlaylist':
    case 'eqEnabled':
    case 'audioLimiter':
      if (typeof value !== 'boolean') {
        return { valid: false, error: `Valor booleano no válido para ${key}` };
      }
      return { valid: true, value };

    case 'eqPreset':
      if (!isValidPreset(value)) {
        return { valid: false, error: 'Preset de ecualizador no válido' };
      }
      return { valid: true, value };

    case 'eqPreamp': {
      const preamp = sanitizeDb(value);
      if (preamp === null) {
        return { valid: false, error: 'Preamp de audio no válido' };
      }
      return { valid: true, value: preamp };
    }

    case 'eqBands': {
      const bands = sanitizeBands(value);
      if (!bands) {
        return { valid: false, error: `El ecualizador debe tener ${EQ_BAND_COUNT} bandas válidas` };
      }
      return { valid: true, value: bands };
    }

    case 'djCrossfadeMs': {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) {
        return { valid: false, error: 'Duración de crossfade no válida' };
      }
      const clamped = Math.max(1500, Math.min(10000, Math.round(numeric / 500) * 500));
      return { valid: true, value: clamped };
    }

    default:
      return { valid: false, error: 'Ajuste desconocido' };
  }
}

function getAudioConfig() {
  const store = getSettingsStore();
  const storedPreset = store.get('eqPreset', DEFAULT_AUDIO_CONFIG.preset);
  const preset = isValidPreset(storedPreset) ? storedPreset : DEFAULT_AUDIO_CONFIG.preset;
  // `has` distingue curvas guardadas de los defaults del store, para migrar
  // instalaciones antiguas que solo tenían eqPreset de 3 bandas.
  const storedBands = store.has('eqBands') ? sanitizeBands(store.get('eqBands')) : null;
  const presetGains = preset !== 'custom' && EQ_PRESETS[preset]?.gains
    ? [...EQ_PRESETS[preset].gains]
    : null;

  return {
    enabled: store.get('eqEnabled', DEFAULT_AUDIO_CONFIG.enabled) !== false,
    preset,
    preamp: sanitizeDb(store.get('eqPreamp', DEFAULT_AUDIO_CONFIG.preamp)) ?? DEFAULT_AUDIO_CONFIG.preamp,
    bands: storedBands || presetGains || [...EQ_ZERO_BANDS],
    limiter: store.get('audioLimiter', DEFAULT_AUDIO_CONFIG.limiter) !== false
  };
}

function getAudioConfigPresets() {
  const presets = {};
  for (const [id, preset] of Object.entries(EQ_PRESETS)) {
    if (id === 'custom') continue;
    presets[id] = { label: preset.label, gains: [...preset.gains] };
  }
  return {
    frequencies: [...EQ_FREQUENCIES],
    minDb: EQ_MIN_DB,
    maxDb: EQ_MAX_DB,
    stepDb: EQ_STEP_DB,
    presets
  };
}

function setAudioConfig(patch) {
  const check = validateAudioConfig(patch, getAudioConfig());
  if (!check.valid) {
    return { success: false, error: check.error };
  }

  const config = check.value;
  const store = getSettingsStore();
  store.set('eqEnabled', config.enabled);
  store.set('eqPreset', config.preset);
  store.set('eqBands', config.bands);
  store.set('eqPreamp', config.preamp);
  store.set('audioLimiter', config.limiter);

  return { success: true, config: getAudioConfig() };
}

function getAppSettings() {
  const audio = getAudioConfig();
  const store = getSettingsStore();
  const crossfade = validateAppSetting('djCrossfadeMs', store.get('djCrossfadeMs', DEFAULT_APP_SETTINGS.djCrossfadeMs));
  return {
    minimizeToTray: Boolean(store.get('minimizeToTray', DEFAULT_APP_SETTINGS.minimizeToTray)),
    discordRpcEnabled: Boolean(store.get('discordRpcEnabled', DEFAULT_APP_SETTINGS.discordRpcEnabled)),
    discordRpcButtons: Boolean(store.get('discordRpcButtons', DEFAULT_APP_SETTINGS.discordRpcButtons)),
    discordRpcShowPlaylist: Boolean(
      store.get('discordRpcShowPlaylist', DEFAULT_APP_SETTINGS.discordRpcShowPlaylist)
    ),
    eqEnabled: audio.enabled,
    eqPreset: audio.preset,
    eqPreamp: audio.preamp,
    eqBands: audio.bands,
    audioLimiter: audio.limiter,
    djCrossfadeMs: crossfade.valid ? crossfade.value : DEFAULT_APP_SETTINGS.djCrossfadeMs
  };
}

function getAppSetting(key) {
  const settings = getAppSettings();
  return Object.hasOwn(settings, key) ? settings[key] : undefined;
}

function setAppSetting(key, rawValue) {
  const check = validateAppSetting(key, rawValue);
  if (!check.valid) {
    return { success: false, error: check.error };
  }
  const store = getSettingsStore();
  store.set(key, check.value);

  // Mantener preset y curva sincronizados si se usa la API antigua.
  if (key === 'eqPreset' && check.value !== 'custom') {
    store.set('eqBands', [...EQ_PRESETS[check.value].gains]);
  } else if (key === 'eqBands') {
    store.set('eqPreset', 'custom');
  }

  return { success: true, key, value: check.value, settings: getAppSettings() };
}

module.exports = {
  EQ_FREQUENCIES,
  EQ_PRESETS,
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_APP_SETTINGS,
  validateAppSetting,
  validateAudioConfig,
  getAudioConfig,
  getAudioConfigPresets,
  setAudioConfig,
  getAppSettings,
  getAppSetting,
  setAppSetting
};
