const fs = require('fs');
const path = require('path');

const LEGACY_ENCRYPTION_KEY = 'seaxmusic-secure-session-key-v2';
const PROFILE_VERSION = 1;
const PROFILE_FIELDS = new Set([
  'id', 'name', 'handle', 'email', 'avatar', 'youtubeConnected', 'loginDate', 'youtubeUser'
]);

function sanitizeProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('El perfil debe ser un objeto');
  }

  const profile = {};
  for (const [key, fieldValue] of Object.entries(value)) {
    if (!PROFILE_FIELDS.has(key)) continue;
    if (key === 'id' && (typeof fieldValue === 'string' || typeof fieldValue === 'number')) {
      profile.id = fieldValue;
    } else if (key === 'youtubeConnected' && typeof fieldValue === 'boolean') {
      profile.youtubeConnected = fieldValue;
    } else if (key === 'youtubeUser' && fieldValue && typeof fieldValue === 'object' && !Array.isArray(fieldValue)) {
      profile.youtubeUser = pickStrings(fieldValue, ['name', 'handle', 'avatar']);
    } else if (typeof fieldValue === 'string') {
      profile[key] = fieldValue.slice(0, key === 'avatar' ? 2_000_000 : 512);
    }
  }
  return profile;
}

function pickStrings(source, keys) {
  const result = {};
  for (const key of keys) {
    if (typeof source[key] === 'string') result[key] = source[key].slice(0, 512);
  }
  return result;
}

class EncryptedProfileStore {
  constructor({ filePath, backupPath, safeStorage, initialData = {} }) {
    this.filePath = filePath;
    this.backupPath = backupPath;
    this.safeStorage = safeStorage;
    this.data = sanitizeProfile(initialData);
  }

  get store() {
    return { ...this.data };
  }

  set(value) {
    this.data = sanitizeProfile({ ...this.data, ...value });
    this.persist();
  }

  clear() {
    this.data = {};
    this.persist({ backup: false });
    for (const filePath of [this.backupPath, `${this.filePath}.unreadable.bak`]) {
      try { fs.rmSync(filePath, { force: true }); } catch { }
    }
  }

  async persist({ backup = true } = {}) {
    const plaintext = JSON.stringify(this.data);
    const ciphertext = await this.safeStorage.encryptStringAsync(plaintext);
    const envelope = {
      version: PROFILE_VERSION,
      ciphertext: ciphertext.toString('base64')
    };
    if (backup && fs.existsSync(this.filePath)) {
      try {
        readEncryptedProfile(this.filePath, this.safeStorage);
        writeAtomically(this.backupPath, fs.readFileSync(this.filePath, 'utf8'));
      } catch {
        const unreadableBackup = `${this.filePath}.unreadable.bak`;
        if (!fs.existsSync(unreadableBackup)) fs.copyFileSync(this.filePath, unreadableBackup);
      }
    }
    writeAtomically(this.filePath, JSON.stringify(envelope));
  }
}

function writeAtomically(filePath, contents) {
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, contents, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    try { fs.rmSync(temporaryPath, { force: true }); } catch { }
    throw error;
  }
}

async function readEncryptedProfile(filePath, safeStorage) {
  try {
    const envelope = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (envelope.version !== PROFILE_VERSION || typeof envelope.ciphertext !== 'string') {
      throw new Error('Unsupported encrypted profile format');
    }
    let plaintext = await safeStorage.decryptStringAsync(Buffer.from(envelope.ciphertext, 'base64'));
    // Handle Buffer result from decryptStringAsync
    if (Buffer.isBuffer(plaintext)) {
      plaintext = plaintext.toString('utf8');
    }
    if (!plaintext || typeof plaintext !== 'string' || plaintext.trim() === '') {
      throw new Error('Decrypted profile is empty');
    }
    return sanitizeProfile(JSON.parse(plaintext));
  } catch (error) {
    throw new Error(`Failed to read encrypted profile: ${error.message}`);
  }
}

async function readEncryptedProfileRaw(filePath, safeStorage) {
  try {
    const envelope = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (envelope.version !== PROFILE_VERSION || typeof envelope.ciphertext !== 'string') {
      throw new Error('Unsupported encrypted profile format');
    }
    let plaintext = await safeStorage.decryptStringAsync(Buffer.from(envelope.ciphertext, 'base64'));
    // Handle Buffer result from decryptStringAsync
    if (Buffer.isBuffer(plaintext)) {
      plaintext = plaintext.toString('utf8');
    }
    return JSON.parse(plaintext);
  } catch (error) {
    throw new Error(`Failed to read encrypted profile raw: ${error.message}`);
  }
}

function readLegacyProfile({ legacyPath, Store }) {
  if (!fs.existsSync(legacyPath)) return null;

  const raw = fs.readFileSync(legacyPath, 'utf8').trim();
  try {
    const legacyStore = new Store({
      name: 'user-data',
      encryptionKey: LEGACY_ENCRYPTION_KEY,
      clearInvalidConfig: false
    });
    const stored = legacyStore.store;
    const safeStored = sanitizeProfile(stored);
    for (const key of Object.keys(stored)) {
      if (!PROFILE_FIELDS.has(key)) legacyStore.delete(key);
    }
    legacyStore.set(safeStored);
    if (Object.keys(safeStored).length > 0) return safeStored;
  } catch {
    // Older releases kept the profile as plain JSON. Keep this file until the
    // encrypted replacement and its recovery copy have both been written.
  }

  try {
    const parsed = JSON.parse(raw);
    return sanitizeProfile(parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed);
  } catch {
    return null;
  }
}

async function createProfileStore({ app, safeStorage, Store, logger }) {
  const directory = app.getPath('userData');
  const filePath = path.join(directory, 'user-profile.secure.json');
  const backupPath = `${filePath}.bak`;
  const legacyPath = path.join(directory, 'user-data.json');
  const backend = safeStorage.getSelectedStorageBackend?.();
  const canUseOsEncryption = safeStorage.isAsyncEncryptionAvailable() && backend !== 'basic_text';

  if (!canUseOsEncryption) {
    logger.warn(`[PROFILE] OS encryption unavailable (backend: ${backend || 'unknown'}); retaining legacy profile storage without deleting files.`);
    const legacyStore = new Store({
      name: 'user-data',
      encryptionKey: LEGACY_ENCRYPTION_KEY,
      clearInvalidConfig: false
    });
    try {
      const legacyData = legacyStore.store;
      const safeData = sanitizeProfile(legacyData);
      for (const key of Object.keys(legacyData)) {
        if (!PROFILE_FIELDS.has(key)) legacyStore.delete(key);
      }
      legacyStore.set(safeData);
    } catch (error) {
      logger.warn('[PROFILE] Legacy profile could not be sanitized; preserving it for recovery.', error);
    }
    return legacyStore;
  }

  let initialData = {};
  let sanitizeExistingFile = false;
  let recoveredFromCorruptFile = false;
  const hasLegacyFile = fs.existsSync(legacyPath);
  if (fs.existsSync(filePath)) {
    try {
      const rawProfile = await readEncryptedProfileRaw(filePath, safeStorage);
      initialData = sanitizeProfile(rawProfile);
      sanitizeExistingFile = JSON.stringify(rawProfile) !== JSON.stringify(initialData);
    } catch (error) {
      logger.error('[PROFILE] Encrypted profile could not be read; preserving it and trying legacy recovery.', error);
      const unreadableBackup = `${filePath}.unreadable.bak`;
      if (!fs.existsSync(unreadableBackup)) fs.copyFileSync(filePath, unreadableBackup);
      initialData = readLegacyProfile({ legacyPath, Store }) || {};
      recoveredFromCorruptFile = Object.keys(initialData).length > 0;
    }
  } else {
    initialData = readLegacyProfile({ legacyPath, Store }) || {};
  }

  const store = new EncryptedProfileStore({ filePath, backupPath, safeStorage, initialData });
  if ((!fs.existsSync(filePath) || recoveredFromCorruptFile) && (Object.keys(initialData).length > 0 || hasLegacyFile)) {
    try {
      await store.persist();
      const verified = await readEncryptedProfile(filePath, safeStorage);
      writeAtomically(backupPath, fs.readFileSync(filePath, 'utf8'));
      if (JSON.stringify(verified) !== JSON.stringify(sanitizeProfile(initialData))) {
        throw new Error('Profile migration verification failed');
      }
      if (hasLegacyFile && fs.existsSync(legacyPath)) fs.rmSync(legacyPath);
      logger.info('[PROFILE] Profile migrated to OS encryption with an encrypted recovery copy.');
    } catch (error) {
      logger.error('[PROFILE] Migration verification failed, keeping legacy:', error);
      // Keep legacy profile as fallback
      if (hasLegacyFile && fs.existsSync(legacyPath)) {
        initialData = readLegacyProfile({ legacyPath, Store }) || {};
      }
    }
  } else if (sanitizeExistingFile) {
    try {
      await store.persist();
      logger.info('[PROFILE] Removed legacy secrets from the encrypted profile.');
    } catch (error) {
      logger.warn('[PROFILE] Could not persist sanitized profile:', error);
    }
  }
  return store;
}

module.exports = {
  createProfileStore,
  sanitizeProfile,
  EncryptedProfileStore,
  readEncryptedProfile
};
