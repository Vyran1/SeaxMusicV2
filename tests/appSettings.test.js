const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  EQ_PRESETS,
  DEFAULT_APP_SETTINGS,
  validateAppSetting
} = require('../src/main/services/appSettings');

describe('appSettings validation & EQ presets', () => {
  it('exposes valid default settings and 5 EQ presets', () => {
    assert.equal(DEFAULT_APP_SETTINGS.minimizeToTray, false);
    assert.equal(DEFAULT_APP_SETTINGS.discordRpcEnabled, true);
    assert.equal(DEFAULT_APP_SETTINGS.discordRpcButtons, true);
    assert.equal(DEFAULT_APP_SETTINGS.discordRpcShowPlaylist, true);
    assert.equal(DEFAULT_APP_SETTINGS.eqPreset, 'flat');
    assert.equal(DEFAULT_APP_SETTINGS.djCrossfadeMs, 6000);
    assert.deepEqual(Object.keys(EQ_PRESETS), ['flat', 'bass', 'vocal', 'electronic', 'acoustic']);
  });

  it('validates booleans for tray and Discord RPC toggles', () => {
    assert.deepEqual(validateAppSetting('minimizeToTray', true), { valid: true, value: true });
    assert.deepEqual(validateAppSetting('discordRpcEnabled', false), { valid: true, value: false });
    assert.deepEqual(validateAppSetting('discordRpcButtons', false), { valid: true, value: false });
    assert.deepEqual(validateAppSetting('discordRpcShowPlaylist', true), { valid: true, value: true });
    assert.equal(validateAppSetting('minimizeToTray', 'true').valid, false);
    assert.equal(validateAppSetting('discordRpcEnabled', 1).valid, false);
    assert.equal(validateAppSetting('discordRpcButtons', 'no').valid, false);
  });

  it('validates EQ presets against whitelist', () => {
    assert.deepEqual(validateAppSetting('eqPreset', 'bass'), { valid: true, value: 'bass' });
    assert.equal(validateAppSetting('eqPreset', 'unknown').valid, false);
    assert.equal(validateAppSetting('eqPreset', null).valid, false);
  });

  it('clamps and rounds DJ crossfade duration to 500ms steps', () => {
    assert.deepEqual(validateAppSetting('djCrossfadeMs', 6200), { valid: true, value: 6000 });
    assert.deepEqual(validateAppSetting('djCrossfadeMs', 200), { valid: true, value: 1500 });
    assert.deepEqual(validateAppSetting('djCrossfadeMs', 20000), { valid: true, value: 10000 });
    assert.equal(validateAppSetting('djCrossfadeMs', NaN).valid, false);
  });

  it('rejects unknown setting keys', () => {
    assert.equal(validateAppSetting('evilKey', true).valid, false);
  });
});
