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

// Hardened E2EE_V2 key derivation (HKDF-SHA-256 with random 16-byte salt & context info)
async function deriveAesGcmKeyV2(privateCryptoKey, publicCryptoKey, saltBytes) {
  const c = getCryptoSubtle();
  const sharedBits = await c.subtle.deriveBits(
    { name: 'ECDH', public: publicCryptoKey },
    privateCryptoKey,
    256
  );
  const hkdfBaseKey = await c.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const info = new TextEncoder().encode('isiform-e2ee-v2|ECDH-P256-HKDF-AES256GCM');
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

function buildEnvelopeAad(version, algorithm, ephemeralPublicKey, saltB64) {
  return new TextEncoder().encode(`${version}|${algorithm}|${ephemeralPublicKey}|${saltB64}`);
}

export async function encryptSubmissionPayload(encodedPublicKey, payloadObj) {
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

  const version = 'E2EE_V2';
  const algorithm = 'ECDH-P256-HKDF-AES256GCM';
  const saltBytes = c.getRandomValues(new Uint8Array(16));
  const saltB64 = bytesToBase64(saltBytes);
  const aesKey = await deriveAesGcmKeyV2(ephemeralPair.privateKey, recipientPubKey, saltBytes);

  const iv = c.getRandomValues(new Uint8Array(12));
  const additionalData = buildEnvelopeAad(version, algorithm, ephemeralPublicKey, saltB64);
  const encodedPlaintext = new TextEncoder().encode(JSON.stringify(payloadObj));
  const cipherBuffer = await c.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData },
    aesKey,
    encodedPlaintext
  );

  return {
    version,
    algorithm,
    ephemeralPublicKey,
    salt: saltB64,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(cipherBuffer),
  };
}

export async function decryptSubmissionPayload(secretKeyString, envelope) {
  const c = getCryptoSubtle();
  if (
    !secretKeyString ||
    !envelope ||
    (envelope.version !== 'E2EE_V1' && envelope.version !== 'E2EE_V2')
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
  const ciphertext = base64ToBytes(envelope.ciphertext);

  let plainBuffer;
  if (envelope.version === 'E2EE_V2') {
    if (!envelope.salt) throw new Error('Missing salt in E2EE_V2 envelope.');
    const saltBytes = base64ToBytes(envelope.salt);
    const aesKey = await deriveAesGcmKeyV2(privKey, ephPubKey, saltBytes);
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
