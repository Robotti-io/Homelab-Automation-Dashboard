const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(process.cwd(), 'data');
const SECRETS_FILE = path.join(DATA_DIR, 'scheduled-job-secrets.enc.json');

function createSecretStoreError(message, statusCode = 500) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function hasPassphraseConfigured() {
  return Boolean(process.env.SCHEDULED_JOBS_SECRET_PASSPHRASE);
}

function getPassphrase(required = false) {
  const passphrase = process.env.SCHEDULED_JOBS_SECRET_PASSPHRASE || '';
  if (required && !passphrase) {
    throw createSecretStoreError('SCHEDULED_JOBS_SECRET_PASSPHRASE must be set before accessing scheduled job secrets.', 400);
  }
  return passphrase;
}

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32);
}

function encryptPayload(payload) {
  const passphrase = getPassphrase(true);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    version: 1,
    algorithm: 'aes-256-gcm',
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

function decryptPayload(envelope) {
  if (!envelope || typeof envelope !== 'object' || !envelope.ciphertext) {
    return {};
  }

  const passphrase = getPassphrase(true);

  try {
    const salt = Buffer.from(envelope.salt, 'base64');
    const iv = Buffer.from(envelope.iv, 'base64');
    const authTag = Buffer.from(envelope.authTag, 'base64');
    const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
    const key = deriveKey(passphrase, salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(plaintext);
  } catch {
    throw createSecretStoreError('Unable to decrypt scheduled job secrets. Check the configured passphrase and encrypted secrets file.', 500);
  }
}

function writeEnvelope(envelope) {
  ensureDataDir();
  const tempFile = `${SECRETS_FILE}.tmp`;
  const backupFile = `${SECRETS_FILE}.bak`;

  fs.writeFileSync(tempFile, JSON.stringify(envelope, null, 2));
  if (fs.existsSync(SECRETS_FILE)) {
    fs.copyFileSync(SECRETS_FILE, backupFile);
  }
  fs.renameSync(tempFile, SECRETS_FILE);
}

function readAllSecrets() {
  ensureDataDir();
  if (!fs.existsSync(SECRETS_FILE)) {
    return {};
  }
  return decryptPayload(JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8')));
}

function deepMerge(target, patch) {
  if (Array.isArray(patch)) {
    return patch.slice();
  }

  if (!patch || typeof patch !== 'object') {
    return patch;
  }

  const source = target && typeof target === 'object' ? target : {};
  const nextValue = { ...source };
  Object.keys(patch).forEach((key) => {
    nextValue[key] = deepMerge(source[key], patch[key]);
  });
  return nextValue;
}

function buildPresence(schemaNode, secretNode) {
  if (!schemaNode || typeof schemaNode !== 'object') {
    return {};
  }

  if (schemaNode.type === 'string') {
    return { configured: typeof secretNode === 'string' && secretNode.length > 0 };
  }

  const presence = {};
  Object.keys(schemaNode.properties || {}).forEach((key) => {
    presence[key] = buildPresence(schemaNode.properties[key], secretNode ? secretNode[key] : undefined);
  });

  return presence;
}

function initialize() {
  ensureDataDir();
  if (fs.existsSync(SECRETS_FILE) && !hasPassphraseConfigured()) {
    throw createSecretStoreError('SCHEDULED_JOBS_SECRET_PASSPHRASE must be set before starting with existing scheduled job secrets.', 500);
  }
}

function updateJobSecrets(jobId, secretPatch) {
  const secretsByJobId = readAllSecrets();
  const nextSecrets = {
    ...secretsByJobId,
    [jobId]: deepMerge(secretsByJobId[jobId], secretPatch),
  };
  writeEnvelope(encryptPayload(nextSecrets));
}

function getJobSecrets(jobId) {
  return readAllSecrets()[jobId] || {};
}

function getSecretPresence(jobId, secretSchema) {
  const secretNode = fs.existsSync(SECRETS_FILE) ? getJobSecrets(jobId) : {};
  return buildPresence(secretSchema, secretNode);
}

module.exports = {
  getJobSecrets,
  getSecretPresence,
  hasPassphraseConfigured,
  initialize,
  updateJobSecrets,
};
