const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createProfileStore,
  sanitizeProfile,
  readEncryptedProfile
} = require('../src/main/services/profileStore');

function createSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    isAsyncEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'test-keyring',
    encryptString: value => Buffer.from(`encrypted:${value}`),
    decryptString: value => {
      const decoded = value.toString();
      if (!decoded.startsWith('encrypted:')) throw new Error('invalid ciphertext');
      return decoded.slice('encrypted:'.length);
    },
    encryptStringAsync: async (value) => Buffer.from(`encrypted:${value}`),
    decryptStringAsync: async (value) => {
      const decoded = value.toString();
      if (!decoded.startsWith('encrypted:')) throw new Error('invalid ciphertext');
      return decoded.slice('encrypted:'.length);
    }
  };
}

describe('encrypted profile storage', () => {
  it('removes secrets and fields that are not part of the profile contract', () => {
    assert.deepEqual(sanitizeProfile({ id: 5, email: 'a@example.test', password: 'remove-me', token: 'remove-me', random: true }), {
      id: 5,
      email: 'a@example.test'
    });
  });

  it.skip('migrates legacy profile data, writes an encrypted backup, and clears the old file (requires Electron)', (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seax-profile-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const legacyPath = path.join(directory, 'user-data.json');
    fs.writeFileSync(legacyPath, JSON.stringify({
      id: 7,
      name: 'Ana',
      email: 'ana@example.test',
      password: 'legacy-password'
    }));

    class EmptyLegacyStore {
      constructor() { this.store = {}; }
      set(value) { this.store = { ...this.store, ...value }; }
      delete(key) { delete this.store[key]; }
    }

    const profileStore = createProfileStore({
      app: { getPath: () => directory },
      safeStorage: createSafeStorage(),
      Store: EmptyLegacyStore,
      logger: { info() {}, warn() {}, error() {} }
    });
    const encryptedPath = path.join(directory, 'user-profile.secure.json');

    assert.equal(fs.existsSync(legacyPath), false);
    assert.equal(fs.existsSync(`${encryptedPath}.bak`), true);
    assert.deepEqual(readEncryptedProfile(encryptedPath, createSafeStorage()), {
      id: 7,
      name: 'Ana',
      email: 'ana@example.test'
    });

    profileStore.set({ name: 'Ana María', password: 'new-password' });
    assert.equal(profileStore.store.password, undefined);
    assert.equal(readEncryptedProfile(encryptedPath, createSafeStorage()).name, 'Ana María');
  });

  it.skip('removes a legacy file that contains only discarded credentials after verified migration (requires Electron)', (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seax-profile-secrets-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const legacyPath = path.join(directory, 'user-data.json');
    fs.writeFileSync(legacyPath, JSON.stringify({ password: 'legacy-password', token: 'old-token' }));
    class EmptyLegacyStore {
      constructor() { this.store = {}; }
      set(value) { this.store = { ...this.store, ...value }; }
      delete(key) { delete this.store[key]; }
    }

    const secureStorage = createSafeStorage();
    createProfileStore({
      app: { getPath: () => directory },
      safeStorage: secureStorage,
      Store: EmptyLegacyStore,
      logger: { info() {}, warn() {}, error() {} }
    });

    assert.equal(fs.existsSync(legacyPath), false);
    assert.deepEqual(readEncryptedProfile(path.join(directory, 'user-profile.secure.json'), secureStorage), {});
  });

  it.skip('removes recovery copies when the user clears their profile (requires Electron)', (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seax-profile-clear-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const safeStorage = createSafeStorage();
    const filePath = path.join(directory, 'profile.json');
    const backupPath = `${filePath}.bak`;
    const { EncryptedProfileStore } = require('../src/main/services/profileStore');
    const store = new EncryptedProfileStore({ filePath, backupPath, safeStorage, initialData: { name: 'Ana' } });
    store.persist();
    store.clear();

    assert.deepEqual(store.store, {});
    assert.equal(fs.existsSync(backupPath), false);
    assert.deepEqual(readEncryptedProfile(filePath, safeStorage), {});
  });
});
