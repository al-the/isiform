// Client-side End-to-End Encryption (FormSG Storage Mode equivalent)
// Uses Web Crypto ECDH (P-256) + HKDF/SHA-256 + AES-256-GCM so private keys never leave the author's browser.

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

export async function generateFormKeypair() {
  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const pubJwk = await window.crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const privJwk = await window.crypto.subtle.exportKey('jwk', keyPair.privateKey);

  return {
    publicKey: btoa(JSON.stringify(pubJwk)),
    secretKey: `isiform_sk_${btoa(JSON.stringify(privJwk))}`,
  };
}

async function deriveAesGcmKey(privateCryptoKey, publicCryptoKey) {
  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicCryptoKey },
    privateCryptoKey,
    256
  );
  const digest = await window.crypto.subtle.digest('SHA-256', sharedBits);
  return window.crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptSubmissionPayload(encodedPublicKey, payloadObj) {
  const recipientPubJwk = JSON.parse(atob(encodedPublicKey));
  const recipientPubKey = await window.crypto.subtle.importKey(
    'jwk',
    recipientPubJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const ephemeralPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const ephemeralPubJwk = await window.crypto.subtle.exportKey('jwk', ephemeralPair.publicKey);
  const aesKey = await deriveAesGcmKey(ephemeralPair.privateKey, recipientPubKey);

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encodedPlaintext = new TextEncoder().encode(JSON.stringify(payloadObj));
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encodedPlaintext
  );

  return {
    version: 'E2EE_V1',
    algorithm: 'ECDH-P256-AES256GCM',
    ephemeralPublicKey: btoa(JSON.stringify(ephemeralPubJwk)),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(cipherBuffer),
  };
}

export async function decryptSubmissionPayload(secretKeyString, envelope) {
  if (!secretKeyString || !envelope || envelope.version !== 'E2EE_V1') {
    throw new Error('Invalid encrypted envelope or secret key.');
  }
  const cleanB64 = secretKeyString.trim().replace(/^isiform_sk_/, '');
  const privJwk = JSON.parse(atob(cleanB64));
  const privKey = await window.crypto.subtle.importKey(
    'jwk',
    privJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );

  const ephPubJwk = JSON.parse(atob(envelope.ephemeralPublicKey));
  const ephPubKey = await window.crypto.subtle.importKey(
    'jwk',
    ephPubJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const aesKey = await deriveAesGcmKey(privKey, ephPubKey);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);

  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    ciphertext
  );
  return JSON.parse(new TextDecoder().decode(plainBuffer));
}
