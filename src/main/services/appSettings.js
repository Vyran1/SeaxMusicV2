const Store = require('electron-store').default || require('electron-store');

const EQ_PRESETS = Object.freeze({
  flat: Object.freeze({
    id: 'flat',
    label: 'Plano (Original)',
    low: 0,
    mid: 0,
    high: 0
  }),
  bass: Object.freeze({
    id: 'bass',
    label: 'Bass Boost',
    low: 6.5,
    mid: -1,
    high: 1.5
  }),
  vocal: Object.freeze({
    id: 'vocal',
    label: 'Voz Nítida',
    low: -2,
    mid: 4.5,
    high: 2
  }),
  electronic: Object.freeze({
    id: 'electronic',
    label: 'Electrónica / Club',
    low: 5,
    mid: -1.5,
    high: 4.5
  }),
  acoustic: Object.freeze({
    id: 'acoustic',
    label: 'Acústico / Studio',
    low: 2,
    mid: 1.5,
    high: 3
  })
});

const DEFAULT_APP_SETTINGS = Object.freeze({
  minimizeToTray: false,
  discordRpcEnabled: true,
  discordRpcButtons: true,
  discordRpcShowPlaylist: true,
  eqPreset: 'flat',
  djCrossfadeMs: 6000
});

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
      if (typeof value !== 'boolean') {
        return { valid: false, error: `Valor booleano no válido para ${key}` };
      }
      return { valid: true, value };

    case 'eqPreset':
      if (typeof value !== 'string' || !Object.hasOwn(EQ_PRESETS, value)) {
        return { valid: false, error: 'Preset de ecualizador no válido' };
      }
      return { valid: true, value };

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

function getAppSettings() {
  const store = getSettingsStore();
  return {
    minimizeToTray: Boolean(store.get('minimizeToTray', DEFAULT_APP_SETTINGS.minimizeToTray)),
    discordRpcEnabled: Boolean(store.get('discordRpcEnabled', DEFAULT_APP_SETTINGS.discordRpcEnabled)),
    discordRpcButtons: Boolean(store.get('discordRpcButtons', DEFAULT_APP_SETTINGS.discordRpcButtons)),
    discordRpcShowPlaylist: Boolean(
      store.get('discordRpcShowPlaylist', DEFAULT_APP_SETTINGS.discordRpcShowPlaylist)
    ),
    eqPreset: validateAppSetting('eqPreset', store.get('eqPreset')).valid
      ? store.get('eqPreset')
      : DEFAULT_APP_SETTINGS.eqPreset,
    djCrossfadeMs: validateAppSetting('djCrossfadeMs', store.get('djCrossfadeMs')).valid
      ? validateAppSetting('djCrossfadeMs', store.get('djCrossfadeMs')).value
      : DEFAULT_APP_SETTINGS.djCrossfadeMs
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
  return { success: true, key, value: check.value, settings: getAppSettings() };
}

module.exports = {
  EQ_PRESETS,
  DEFAULT_APP_SETTINGS,
  validateAppSetting,
  getAppSettings,
  getAppSetting,
  setAppSetting
};
