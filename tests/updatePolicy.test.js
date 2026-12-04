const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { shouldCheckForUpdates, shouldShowUpdateModal } = require('../src/main/utils/updatePolicy');

describe('update policy', () => {
  it('never checks or shows the update modal in development', () => {
    assert.equal(shouldCheckForUpdates({ isDevMode: true, isPackaged: false }), false);
    assert.equal(shouldCheckForUpdates({ isDevMode: true, isPackaged: true }), false);
    assert.equal(shouldShowUpdateModal(false), false);
  });

  it('checks and shows updates for packaged production builds', () => {
    assert.equal(shouldCheckForUpdates({ isDevMode: false, isPackaged: true }), true);
    assert.equal(shouldShowUpdateModal(true), true);
  });
});
