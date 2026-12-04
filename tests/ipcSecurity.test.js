const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { isTrustedRenderer } = require('../src/main/utils/ipcSecurity');

describe('IPC renderer origin validation', () => {
  it('accepts a local renderer document', () => {
    const rendererUrl = pathToFileURL(path.resolve(__dirname, '../src/renderer/index.html')).href;
    assert.equal(isTrustedRenderer({ senderFrame: { url: rendererUrl } }), true);
  });

  it('rejects remote, malformed, and paths outside the renderer', () => {
    assert.equal(isTrustedRenderer({ senderFrame: { url: 'https://example.com/' } }), false);
    assert.equal(isTrustedRenderer({ senderFrame: { url: 'not a URL' } }), false);

    const mainProcessUrl = pathToFileURL(path.resolve(__dirname, '../src/main/main.js')).href;
    assert.equal(isTrustedRenderer({ senderFrame: { url: mainProcessUrl } }), false);
  });
});
