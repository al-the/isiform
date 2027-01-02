// Client-side End-to-End Encryption (Zero-Knowledge Storage Mode)
// E2EE_V2 uses Web Crypto ECDH (P-256) + HKDF-SHA-256 (random 16-byte salt + domain info) + AES-256-GCM with AAD.
// Backward-compatible decryption for legacy E2EE_V1 envelopes is preserved.

function bytesToBase64(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function getCryptoSubtle() {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (!c?.subtle) throw new Error('Web Crypto API is unavailable in this environment.');
  return c;
}

export async function generateFormKeypair() {
  const c = getCryptoSubtle();
  const keyPair = await c.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const pubJwk = await c.subtle.exportKey('jwk', keyPair.publicKey);
  const privJwk = await c.subtle.exportKey('jwk', keyPair.privateKey);

  return {
    publicKey: btoa(JSON.stringify(pubJwk)),
    secretKey: `isiform_sk_${btoa(JSON.stringify(privJwk))}`,
  };
}

// Legacy E2EE_V1 key derivation (SHA-256 over shared ECDH bits) kept for backward-compatible decryption
async function deriveAesGcmKeyV1(privateCryptoKey, publicCryptoKey) {
  const c = getCryptoSubtle();
  const sharedBits = await c.subtle.deriveBits(
    { name: 'ECDH', public: publicCryptoKey },
    privateCryptoKey,
    256
  );
  const digest = await c.subtle.digest('SHA-256', sharedBits);
  return c.subtle.importKey(
    'raw',
    digest,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

// Hardened E2EE_V2/V3 key derivation (HKDF-SHA-256 with random 16-byte salt & versioned domain info)
async function deriveAesGcmKeyHkdf(privateCryptoKey, publicCryptoKey, saltBytes, infoLabel) {
  const c = getCryptoSubtle();
  const sharedBits = await c.subtle.deriveBits(
    { name: 'ECDH', public: publicCryptoKey },
    privateCryptoKey,
    256
  );
  const hkdfBaseKey = await c.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const info = new TextEncoder().encode(infoLabel);
  return c.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBytes,
      info,
    },
    hkdfBaseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function computePublicKeyThumbprint(encodedPublicKey) {
  const c = getCryptoSubtle();
  const raw = new TextEncoder().encode(String(encodedPublicKey || '').trim());
  const digest = await c.subtle.digest('SHA-256', raw);
  return bytesToBase64(new Uint8Array(digest)).slice(0, 32);
}

async function computePublicKeyThumbprintFromPrivateJwk(privJwk) {
  // Reconstruct canonical public JWK coordinates (crv, kty, x, y) for stable thumbprint matching
  const canonical = JSON.stringify({
    crv: privJwk?.crv || 'P-256',
    kty: privJwk?.kty || 'EC',
    x: privJwk?.x || '',
    y: privJwk?.y || '',
  });
  const c = getCryptoSubtle();
  const digest = await c.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return bytesToBase64(new Uint8Array(digest)).slice(0, 32);
}

function buildEnvelopeAad(version, algorithm, ephemeralPublicKey, saltB64, { formId = '', keyThumbprint = '' } = {}) {
  if (version === 'E2EE_V3') {
    return new TextEncoder().encode(
      `${version}|${algorithm}|${String(formId)}|${String(keyThumbprint)}|${ephemeralPublicKey}|${saltB64}`
    );
  }
  return new TextEncoder().encode(`${version}|${algorithm}|${ephemeralPublicKey}|${saltB64}`);
}

export async function encryptSubmissionPayload(encodedPublicKey, payloadObj, options = {}) {
  const c = getCryptoSubtle();
  const recipientPubJwk = JSON.parse(atob(encodedPublicKey));
  const recipientPubKey = await c.subtle.importKey(
    'jwk',
    recipientPubJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const ephemeralPair = await c.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const ephemeralPubJwk = await c.subtle.exportKey('jwk', ephemeralPair.publicKey);
  const ephemeralPublicKey = btoa(JSON.stringify(ephemeralPubJwk));

  const cleanFormId = typeof options?.formId === 'string' ? options.formId.trim() : '';
  const useV3 = Boolean(cleanFormId);
  const version = useV3 ? 'E2EE_V3' : 'E2EE_V2';
  const algorithm = 'ECDH-P256-HKDF-AES256GCM';
  const saltBytes = c.getRandomValues(new Uint8Array(16));
  const saltB64 = bytesToBase64(saltBytes);
  const infoLabel = useV3
    ? 'isiform-e2ee-v3|ECDH-P256-HKDF-AES256GCM'
    : 'isiform-e2ee-v2|ECDH-P256-HKDF-AES256GCM';
  const aesKey = await deriveAesGcmKeyHkdf(
    ephemeralPair.privateKey,
    recipientPubKey,
    saltBytes,
    infoLabel
  );

  const keyThumbprint = useV3
    ? await computePublicKeyThumbprintFromPrivateJwk(recipientPubJwk)
    : '';
  const iv = c.getRandomValues(new Uint8Array(12));
  const additionalData = buildEnvelopeAad(version, algorithm, ephemeralPublicKey, saltB64, {
    formId: cleanFormId,
    keyThumbprint,
  });
  const encodedPlaintext = new TextEncoder().encode(JSON.stringify(payloadObj));
  const cipherBuffer = await c.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData },
    aesKey,
    encodedPlaintext
  );

  return {
    version,
    algorithm,
    ...(useV3 ? { formId: cleanFormId, keyThumbprint } : {}),
    ephemeralPublicKey,
    salt: saltB64,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(cipherBuffer),
  };
}

export async function decryptSubmissionPayload(secretKeyString, envelope, options = {}) {
  const c = getCryptoSubtle();
  if (
    !secretKeyString ||
    !envelope ||
    (envelope.version !== 'E2EE_V1' && envelope.version !== 'E2EE_V2' && envelope.version !== 'E2EE_V3')
  ) {
    throw new Error('Invalid encrypted envelope or secret key.');
  }
  const cleanB64 = secretKeyString.trim().replace(/^isiform_sk_/, '');
  const privJwk = JSON.parse(atob(cleanB64));
  const privKey = await c.subtle.importKey(
    'jwk',
    privJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );

  const ephPubJwk = JSON.parse(atob(envelope.ephemeralPublicKey));
  const ephPubKey = await c.subtle.importKey(
    'jwk',
    ephPubJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const iv = base64ToBytes(envelope.iv);
  if (iv.byteLength !== 12) {
    throw new Error('Invalid AES-GCM IV length.');
  }
  const ciphertext = base64ToBytes(envelope.ciphertext);

  let plainBuffer;
  if (envelope.version === 'E2EE_V3') {
    if (!envelope.salt) throw new Error('Missing salt in E2EE_V3 envelope.');
    const expectedFormId = typeof options?.expectedFormId === 'string' ? options.expectedFormId.trim() : '';
    const envelopeFormId = typeof envelope.formId === 'string' ? envelope.formId.trim() : '';
    if (expectedFormId && envelopeFormId && envelopeFormId !== expectedFormId) {
      throw new Error('Encrypted submission belongs to a different form (formId mismatch).');
    }
    const boundFormId = expectedFormId || envelopeFormId;
    const derivedThumbprint = await computePublicKeyThumbprintFromPrivateJwk(privJwk);
    if (envelope.keyThumbprint && envelope.keyThumbprint !== derivedThumbprint) {
      throw new Error('Encrypted submission key thumbprint mismatch.');
    }
    const saltBytes = base64ToBytes(envelope.salt);
    const aesKey = await deriveAesGcmKeyHkdf(
      privKey,
      ephPubKey,
      saltBytes,
      'isiform-e2ee-v3|ECDH-P256-HKDF-AES256GCM'
    );
    const additionalData = buildEnvelopeAad(
      'E2EE_V3',
      envelope.algorithm || 'ECDH-P256-HKDF-AES256GCM',
      envelope.ephemeralPublicKey,
      envelope.salt,
      { formId: boundFormId, keyThumbprint: derivedThumbprint }
    );
    plainBuffer = await c.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData },
      aesKey,
      ciphertext
    );
  } else if (envelope.version === 'E2EE_V2') {
    if (!envelope.salt) throw new Error('Missing salt in E2EE_V2 envelope.');
    const saltBytes = base64ToBytes(envelope.salt);
    const aesKey = await deriveAesGcmKeyHkdf(
      privKey,
      ephPubKey,
      saltBytes,
      'isiform-e2ee-v2|ECDH-P256-HKDF-AES256GCM'
    );
    const additionalData = buildEnvelopeAad(
      envelope.version,
      envelope.algorithm || 'ECDH-P256-HKDF-AES256GCM',
      envelope.ephemeralPublicKey,
      envelope.salt
    );
    plainBuffer = await c.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData },
      aesKey,
      ciphertext
    );
  } else {
    const aesKey = await deriveAesGcmKeyV1(privKey, ephPubKey);
    plainBuffer = await c.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ciphertext);
  }

  return JSON.parse(new TextDecoder().decode(plainBuffer));
}

// =============================================================================
// Client-side File Attachment E2EE (FILE_E2EE_V1: AES-256-GCM per-file key)
// =============================================================================

export const FILE_E2EE_VERSION = 'FILE_E2EE_V1';
export const FILE_E2EE_ALGORITHM = 'AES-256-GCM';

export const SAFE_PREVIEW_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

export function normalizeMimeType(rawType) {
  return String(rawType || '').split(';')[0].trim().toLowerCase();
}

export function isSafePreviewMimeType(rawType) {
  return SAFE_PREVIEW_MIME_TYPES.has(normalizeMimeType(rawType));
}

export function isEncryptedFileAttachment(val) {
  return Boolean(
    val &&
      typeof val === 'object' &&
      val.__isiformEncryptedFile === true &&
      typeof val.key === 'string' &&
      typeof val.aesKeyB64 === 'string' &&
      typeof val.ivB64 === 'string'
  );
}

function buildFileAad(version, formId, algorithm) {
  return new TextEncoder().encode(`${version}|${String(formId || '')}|${algorithm}`);
}

export async function encryptFileBuffer(plainBuffer, { formId, fileName, fileType } = {}) {
  const c = getCryptoSubtle();
  if (!plainBuffer || typeof plainBuffer.byteLength !== 'number') {
    throw new Error('Invalid file buffer.');
  }
  const aesKey = await c.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const rawKeyBytes = new Uint8Array(await c.subtle.exportKey('raw', aesKey));
  const ivBytes = c.getRandomValues(new Uint8Array(12));
  const version = FILE_E2EE_VERSION;
  const algorithm = FILE_E2EE_ALGORITHM;
  const additionalData = buildFileAad(version, formId, algorithm);

  const encryptedBuffer = await c.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes, additionalData },
    aesKey,
    plainBuffer
  );

  const safeType = normalizeMimeType(fileType) || 'application/octet-stream';
  const encryptedBlob = new Blob([encryptedBuffer], { type: 'application/octet-stream' });

  return {
    encryptedBuffer,
    encryptedBlob,
    metadata: {
      __isiformEncryptedFile: true,
      version,
      algorithm,
      aesKeyB64: bytesToBase64(rawKeyBytes),
      ivB64: bytesToBase64(ivBytes),
      name: String(fileName || 'attachment'),
      type: safeType,
      size: plainBuffer.byteLength,
      encryptedSize: encryptedBuffer.byteLength,
    },
  };
}

export async function decryptFileBuffer(encryptedBuffer, fileDescriptor, formId) {
  const c = getCryptoSubtle();
  if (!isEncryptedFileAttachment(fileDescriptor)) {
    throw new Error('Invalid encrypted file descriptor.');
  }
  if (fileDescriptor.version && fileDescriptor.version !== FILE_E2EE_VERSION) {
    throw new Error('Unsupported encrypted file format.');
  }
  const rawKeyBytes = base64ToBytes(fileDescriptor.aesKeyB64);
  if (rawKeyBytes.byteLength !== 32) {
    throw new Error('Invalid file encryption key length.');
  }
  const ivBytes = base64ToBytes(fileDescriptor.ivB64);
  if (ivBytes.byteLength !== 12) {
    throw new Error('Invalid file encryption IV length.');
  }
  const algorithm = fileDescriptor.algorithm || FILE_E2EE_ALGORITHM;
  const aesKey = await c.subtle.importKey(
    'raw',
    rawKeyBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const additionalData = buildFileAad(FILE_E2EE_VERSION, formId, algorithm);

  return c.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes, additionalData },
    aesKey,
    encryptedBuffer
  );
}

export function createDecryptedFileBlob(plainBuffer, rawMimeType) {
  const normalized = normalizeMimeType(rawMimeType);
  const blobType = isSafePreviewMimeType(normalized)
    ? normalized
    : 'application/octet-stream';
  return new Blob([plainBuffer], { type: blobType });
}

export function redactEncryptedFileKeysForDisplay(value) {
  if (Array.isArray(value)) {
    return value.map(redactEncryptedFileKeysForDisplay);
  }
  if (value && typeof value === 'object') {
    if (value.__isiformEncryptedFile === true) {
      return {
        ...value,
        aesKeyB64: value.aesKeyB64 ? '[redacted in view]' : '',
      };
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactEncryptedFileKeysForDisplay(v);
    }
    return out;
  }
  return value;
}

