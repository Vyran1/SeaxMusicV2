const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  EQ_FREQUENCIES,
  EQ_PRESETS,
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_APP_SETTINGS,
  validateAppSetting,
  validateAudioConfig,
  getAudioConfigPresets
} = require('../src/main/services/appSettings');

describe('appSettings validation & EQ presets', () => {
  it('exposes valid default settings and the 10-band EQ presets', () => {
    assert.equal(DEFAULT_APP_SETTINGS.minimizeToTray, false);
    assert.equal(DEFAULT_APP_SETTINGS.discordRpcEnabled, true);
    assert.equal(DEFAULT_APP_SETTINGS.discordRpcButtons, true);
    assert.equal(DEFAULT_APP_SETTINGS.discordRpcShowPlaylist, true);
    assert.equal(DEFAULT_APP_SETTINGS.eqEnabled, true);
    assert.equal(DEFAULT_APP_SETTINGS.eqPreset, 'flat');
    assert.equal(DEFAULT_APP_SETTINGS.eqPreamp, 0);
    assert.equal(DEFAULT_APP_SETTINGS.audioLimiter, true);
    assert.equal(DEFAULT_APP_SETTINGS.djCrossfadeMs, 6000);
    assert.deepEqual(Object.keys(EQ_PRESETS), [
      'flat',
      'bass',
      'vocal',
      'electronic',
      'acoustic',
      'rock',
      'pop',
      'jazz',
      'classical',
      'podcast',
      'custom'
    ]);
    assert.equal(EQ_FREQUENCIES.length, 10);
    assert.equal(DEFAULT_AUDIO_CONFIG.bands.length, 10);
  });

  it('validates booleans for tray, Discord RPC and audio toggles', () => {
    assert.deepEqual(validateAppSetting('minimizeToTray', true), { valid: true, value: true });
    assert.deepEqual(validateAppSetting('discordRpcEnabled', false), { valid: true, value: false });
    assert.deepEqual(validateAppSetting('discordRpcButtons', false), { valid: true, value: false });
    assert.deepEqual(validateAppSetting('discordRpcShowPlaylist', true), { valid: true, value: true });
    assert.deepEqual(validateAppSetting('eqEnabled', false), { valid: true, value: false });
    assert.deepEqual(validateAppSetting('audioLimiter', false), { valid: true, value: false });
    assert.equal(validateAppSetting('minimizeToTray', 'true').valid, false);
    assert.equal(validateAppSetting('discordRpcEnabled', 1).valid, false);
    assert.equal(validateAppSetting('discordRpcButtons', 'no').valid, false);
    assert.equal(validateAppSetting('eqEnabled', 'yes').valid, false);
  });

  it('validates EQ presets against whitelist', () => {
    for (const preset of Object.keys(EQ_PRESETS)) {
      assert.deepEqual(validateAppSetting('eqPreset', preset), { valid: true, value: preset });
    }
    assert.equal(validateAppSetting('eqPreset', 'unknown').valid, false);
    assert.equal(validateAppSetting('eqPreset', null).valid, false);
  });

  it('validates 10 EQ bands, clamps gain and rounds to half dB', () => {
    const bands = [7, 6, 4.4, 2, 0, -0.5, -0.5, 0, 1, 1.5];
    assert.deepEqual(validateAppSetting('eqBands', bands), {
      valid: true,
      value: [7, 6, 4.5, 2, 0, -0.5, -0.5, 0, 1, 1.5]
    });

    const clamped = validateAppSetting('eqBands', new Array(10).fill(40));
    assert.equal(clamped.valid, true);
    assert.deepEqual(clamped.value, new Array(10).fill(12));

    assert.equal(validateAppSetting('eqBands', [1, 2, 3]).valid, false);
    assert.equal(validateAppSetting('eqBands', new Array(10).fill('x')).valid, false);
    assert.equal(validateAppSetting('eqBands', 'flat').valid, false);
  });

  it('validates and clamps the preamp', () => {
    assert.deepEqual(validateAppSetting('eqPreamp', 3.2), { valid: true, value: 3 });
    assert.deepEqual(validateAppSetting('eqPreamp', -30), { valid: true, value: -12 });
    assert.deepEqual(validateAppSetting('eqPreamp', 30), { valid: true, value: 12 });
    assert.equal(validateAppSetting('eqPreamp', NaN).valid, false);
    assert.equal(validateAppSetting('eqPreamp', 'loud').valid, false);
  });

  it('builds a complete audio config from partial patches', () => {
    const bass = validateAudioConfig({ preset: 'bass' });
    assert.equal(bass.valid, true);
    assert.equal(bass.value.preset, 'bass');
    assert.deepEqual(bass.value.bands, [...EQ_PRESETS.bass.gains]);

    const flat = validateAudioConfig({});
    assert.equal(flat.valid, true);
    assert.deepEqual(flat.value.bands, [...EQ_PRESETS.flat.gains]);

    const custom = validateAudioConfig({ bands: new Array(10).fill(1) });
    assert.equal(custom.valid, true);
    assert.equal(custom.value.preset, 'custom');
    assert.deepEqual(custom.value.bands, new Array(10).fill(1));

    const toggles = validateAudioConfig({ enabled: false, limiter: false, preamp: 4 });
    assert.equal(toggles.valid, true);
    assert.equal(toggles.value.enabled, false);
    assert.equal(toggles.value.limiter, false);
    assert.equal(toggles.value.preamp, 4);

    assert.equal(validateAudioConfig(null).valid, false);
    assert.equal(validateAudioConfig({ bands: [0] }).valid, false);
    assert.equal(validateAudioConfig({ preset: 'unknown' }).valid, false);
  });

  it('exposes frequencies and presets for the renderer UI', () => {
    const meta = getAudioConfigPresets();
    assert.deepEqual(meta.frequencies, [...EQ_FREQUENCIES]);
    assert.equal(meta.minDb, -12);
    assert.equal(meta.maxDb, 12);
    assert.equal(meta.stepDb, 0.5);
    assert.equal(Object.hasOwn(meta.presets, 'custom'), false);
    assert.equal(Object.keys(meta.presets).length, 10);
    assert.deepEqual(meta.presets.rock.gains, [...EQ_PRESETS.rock.gains]);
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
