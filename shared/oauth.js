// Isomorphic zero-DOM OAuth 2.1 + MCP discovery helpers (RFC 9728, RFC 8414, RFC 7591, RFC 7636, RFC 8707)
// Shared identically between server.js, worker/index.js, and React consent/settings UI.

export const DEFAULT_PUBLIC_ORIGIN = 'https://isiform.dev';

export const OAUTH_SCOPE_DEFINITIONS = Object.freeze([
  {
    scope: 'forms:read',
    title: 'View forms & block catalog',
    description: 'List your forms, inspect question structures, validate drafts, and read the 41-block catalog.',
  },
  {
    scope: 'forms:write',
    title: 'Create, edit & publish forms',
    description: 'Draft new forms, update or append fields, close/reopen, and publish live links. Never deletes forms.',
  },
  {
    scope: 'submissions:read',
    title: 'View non-encrypted responses',
    description: 'Read recent submissions and workflow statuses. End-to-end encrypted (E2EE) answers remain zero-knowledge and unreadable.',
  },
]);

export const OAUTH_SUPPORTED_SCOPES = Object.freeze(
  OAUTH_SCOPE_DEFINITIONS.map((item) => item.scope)
);

export const OAUTH_SCOPE_SET = new Set(OAUTH_SUPPORTED_SCOPES);

export const DEFAULT_OAUTH_SCOPES = Object.freeze([...OAUTH_SUPPORTED_SCOPES]);

export const MCP_SUPPORTED_PROTOCOL_VERSIONS = Object.freeze([
  '2025-06-18',
  '2025-03-26',
]);

export const MCP_TOOL_REQUIRED_SCOPES = Object.freeze({
  isiform_get_catalog: 'forms:read',
  isiform_list_forms: 'forms:read',
  isiform_get_form: 'forms:read',
  isiform_validate_form: 'forms:read',
  isiform_create_form: 'forms:write',
  isiform_update_form: 'forms:write',
  isiform_publish_form: 'forms:write',
  isiform_list_submissions: 'submissions:read',
});

export const DEFAULT_MANUAL_OAUTH_REDIRECT_URIS = Object.freeze([
  'https://gemini.google.com/oauth/callback',
  'https://chatgpt.com/connector_platform_oauth_redirect',
  'https://claude.ai/api/mcp/auth_callback',
  'http://127.0.0.1:6274/oauth/callback',
  'http://localhost:6274/oauth/callback',
]);

export function normalizeBaseUrl(rawBaseUrl) {
  const clean = String(rawBaseUrl || DEFAULT_PUBLIC_ORIGIN).trim().replace(/\/+$/, '');
  return clean || DEFAULT_PUBLIC_ORIGIN;
}

const INTERNAL_BACKEND_HOST_SUFFIXES = [
  '.run.app',
  '.a.run.app',
  '.cloudfunctions.net',
  '.workers.dev',
  '.pages.dev',
];

export function isInternalBackendHost(hostname) {
  const host = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/:\d+$/, '');
  if (!host) return false;
  return INTERNAL_BACKEND_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function parseSafeOrigin(rawOrigin) {
  if (typeof rawOrigin !== 'string') return null;
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    return { origin: parsed.origin, hostname: parsed.hostname.toLowerCase(), protocol: parsed.protocol };
  } catch {
    return null;
  }
}

function isLocalDevHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

/**
 * Resolves the canonical public origin for UI copy, OAuth metadata, OpenAPI specs, and AI links.
 * Never exposes internal backend hostnames (*.run.app, *.cloudfunctions.net, *.workers.dev, *.pages.dev).
 */
export function resolvePublicOrigin({
  configuredOrigin = '',
  forwardedOrigin = '',
  currentOrigin = '',
  requestHost = '',
  requestProto = 'https',
  fallbackOrigin = DEFAULT_PUBLIC_ORIGIN,
} = {}) {
  const safeFallback = normalizeBaseUrl(fallbackOrigin);

  const explicit = parseSafeOrigin(configuredOrigin);
  if (explicit && !isInternalBackendHost(explicit.hostname)) {
    return explicit.origin;
  }

  const forwarded = parseSafeOrigin(forwardedOrigin);
  if (forwarded && !isInternalBackendHost(forwarded.hostname)) {
    if (forwarded.protocol === 'https:' || isLocalDevHost(forwarded.hostname)) {
      return forwarded.origin;
    }
  }

  const current = parseSafeOrigin(currentOrigin);
  if (current && !isInternalBackendHost(current.hostname)) {
    if (current.protocol === 'https:' || isLocalDevHost(current.hostname)) {
      return current.origin;
    }
  }

  const cleanHost = String(requestHost || '').split(',')[0].trim();
  if (cleanHost) {
    const hostOnly = cleanHost.replace(/:\d+$/, '').toLowerCase();
    if (!isInternalBackendHost(hostOnly)) {
      const proto = requestProto === 'http' && isLocalDevHost(hostOnly) ? 'http' : 'https';
      const candidate = parseSafeOrigin(`${proto}://${cleanHost}`);
      if (candidate && (candidate.protocol === 'https:' || isLocalDevHost(candidate.hostname))) {
        return candidate.origin;
      }
    }
  }

  return safeFallback;
}

export function normalizeOAuthScopes(rawScope, { fallbackToDefault = true } = {}) {
  let parts = [];
  if (Array.isArray(rawScope)) {
    parts = rawScope.flatMap((entry) => String(entry || '').trim().split(/\s+/));
  } else if (typeof rawScope === 'string') {
    parts = rawScope.trim().split(/\s+/);
  }
  const seen = new Set();
  const valid = [];
  for (const token of parts) {
    const clean = token.trim();
    if (!clean || seen.has(clean)) continue;
    if (OAUTH_SCOPE_SET.has(clean)) {
      seen.add(clean);
      valid.push(clean);
    }
  }
  if (valid.length === 0 && fallbackToDefault) {
    return [...DEFAULT_OAUTH_SCOPES];
  }
  return valid;
}

export function hasRequiredScope(grantedScopes, requiredScope) {
  if (!requiredScope) return true;
  if (!Array.isArray(grantedScopes)) return false;
  return grantedScopes.includes(requiredScope);
}

function isLoopbackHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

function isPrivateIpv4Host(hostname) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const [a, b] = [Number(match[1]), Number(match[2])];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

/**
 * Validates an OAuth 2.1 redirect URI:
 * - Requires https:// for remote callbacks (blocks private IPs & metadata hosts)
 * - Permits http://localhost, http://127.0.0.1, http://[::1] for local CLI/IDE MCP hosts (RFC 8252)
 * - Blocks fragments (#), embedded credentials, and non-HTTP(S) schemes (javascript:, data:, etc.)
 */
export function isValidOAuthRedirectUri(rawUri) {
  if (typeof rawUri !== 'string') return false;
  const trimmed = rawUri.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return false;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.hash) return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return false;

  if (parsed.protocol === 'http:') {
    return isLoopbackHost(host);
  }

  if (parsed.protocol === 'https:') {
    if (isLoopbackHost(host)) return true;
    if (host.endsWith('.internal') || host.endsWith('.local') || host === 'metadata') {
      return false;
    }
    if (isPrivateIpv4Host(host)) return false;
    return host.includes('.');
  }

  return false;
}

export function normalizeResourceUri(rawResource, baseUrl = DEFAULT_PUBLIC_ORIGIN) {
  const cleanBase = normalizeBaseUrl(baseUrl);
  const canonicalMcp = `${cleanBase}/api/ai/mcp`;
  if (!rawResource || typeof rawResource !== 'string') return canonicalMcp;
  const trimmed = rawResource.trim().replace(/\/+$/, '');
  if (!trimmed) return canonicalMcp;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
  if (parsed.hash) return '';
  return parsed.toString().replace(/\/+$/, '');
}

export function isMatchingMcpResource(rawResource, baseUrl = DEFAULT_PUBLIC_ORIGIN) {
  if (!rawResource) return true;
  const cleanBase = normalizeBaseUrl(baseUrl);
  const normalized = normalizeResourceUri(rawResource, cleanBase);
  if (!normalized) return false;
  const allowed = new Set([
    `${cleanBase}/api/ai/mcp`,
    `${cleanBase}/api/ai`,
    cleanBase,
  ]);
  return allowed.has(normalized);
}

/**
 * RFC 9728: OAuth 2.0 Protected Resource Metadata
 * Served at /.well-known/oauth-protected-resource and /.well-known/oauth-protected-resource/api/ai/mcp
 */
export function buildProtectedResourceMetadata({
  baseUrl = DEFAULT_PUBLIC_ORIGIN,
  resourcePath = '/api/ai/mcp',
} = {}) {
  const cleanBase = normalizeBaseUrl(baseUrl);
  const normalizedPath = resourcePath.startsWith('/') ? resourcePath : `/${resourcePath}`;
  return {
    resource: `${cleanBase}${normalizedPath}`,
    authorization_servers: [cleanBase],
    scopes_supported: [...OAUTH_SUPPORTED_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'isiform MCP Server',
    resource_documentation: `${cleanBase}/api/ai/manifest.json`,
  };
}

/**
 * RFC 8414: OAuth 2.0 Authorization Server Metadata
 * Served at /.well-known/oauth-authorization-server and /.well-known/openid-configuration
 */
export function buildAuthorizationServerMetadata({ baseUrl = DEFAULT_PUBLIC_ORIGIN } = {}) {
  const cleanBase = normalizeBaseUrl(baseUrl);
  return {
    issuer: cleanBase,
    authorization_endpoint: `${cleanBase}/oauth/authorize`,
    token_endpoint: `${cleanBase}/oauth/token`,
    registration_endpoint: `${cleanBase}/oauth/register`,
    revocation_endpoint: `${cleanBase}/oauth/revoke`,
    scopes_supported: [...OAUTH_SUPPORTED_SCOPES],
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: [
      'none',
      'client_secret_post',
      'client_secret_basic',
    ],
    revocation_endpoint_auth_methods_supported: [
      'none',
      'client_secret_post',
      'client_secret_basic',
    ],
    code_challenge_methods_supported: ['S256'],
    service_documentation: 'https://github.com/al-the/isiform/blob/main/plugins/README.md',
  };
}

function escapeHeaderParam(val) {
  return String(val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

/**
 * Builds an RFC 9728 + RFC 6750 compliant WWW-Authenticate header for MCP 401/403 responses.
 */
export function buildMcpWwwAuthenticateHeader({
  baseUrl = DEFAULT_PUBLIC_ORIGIN,
  error = '',
  errorDescription = '',
  scope = DEFAULT_OAUTH_SCOPES.join(' '),
} = {}) {
  const cleanBase = normalizeBaseUrl(baseUrl);
  const metadataUrl = `${cleanBase}/.well-known/oauth-protected-resource/api/ai/mcp`;
  const parts = [
    `realm="isiform"`,
    `resource_metadata="${escapeHeaderParam(metadataUrl)}"`,
  ];
  if (scope) {
    parts.push(`scope="${escapeHeaderParam(scope)}"`);
  }
  if (error) {
    parts.push(`error="${escapeHeaderParam(error)}"`);
  }
  if (errorDescription) {
    parts.push(`error_description="${escapeHeaderParam(errorDescription)}"`);
  }
  return `Bearer ${parts.join(', ')}`;
}

export function isValidPkceVerifier(verifier) {
  return typeof verifier === 'string' && /^[A-Za-z0-9._~-]{43,128}$/.test(verifier);
}

export function isValidPkceChallenge(challenge) {
  return typeof challenge === 'string' && /^[A-Za-z0-9_-]{43,128}$/.test(challenge);
}

function bytesToBase64Url(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64url');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function computePkceS256Challenge(codeVerifier) {
  if (!isValidPkceVerifier(codeVerifier)) return '';
  const data = new TextEncoder().encode(codeVerifier);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return bytesToBase64Url(new Uint8Array(digest));
}

function constantTimeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPkceS256(codeVerifier, expectedChallenge) {
  if (!isValidPkceVerifier(codeVerifier) || !isValidPkceChallenge(expectedChallenge)) {
    return false;
  }
  const computed = await computePkceS256Challenge(codeVerifier);
  return constantTimeEqualStrings(computed, expectedChallenge);
}

export function buildRedirectWithParams(redirectUri, params = {}) {
  const parsed = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      parsed.searchParams.set(key, String(value));
    }
  }
  return parsed.toString();
}

export function negotiateMcpProtocolVersion(requestedVersion) {
  const clean = String(requestedVersion || '').trim();
  if (MCP_SUPPORTED_PROTOCOL_VERSIONS.includes(clean)) {
    return clean;
  }
  return MCP_SUPPORTED_PROTOCOL_VERSIONS[0];
}
