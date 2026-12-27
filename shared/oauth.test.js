import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_OAUTH_SCOPES,
  MCP_SUPPORTED_PROTOCOL_VERSIONS,
  MCP_TOOL_REQUIRED_SCOPES,
  isInternalBackendHost,
  resolvePublicOrigin,
  normalizeOAuthScopes,
  hasRequiredScope,
  isValidOAuthRedirectUri,
  isMatchingMcpResource,
  buildProtectedResourceMetadata,
  buildAuthorizationServerMetadata,
  buildMcpWwwAuthenticateHeader,
  isValidPkceVerifier,
  computePkceS256Challenge,
  verifyPkceS256,
  buildRedirectWithParams,
  negotiateMcpProtocolVersion,
} from './oauth.js';
import { buildOpenApiSpec, buildAiPluginManifest, MCP_TOOLS } from './ai-plugin.js';

test('OAUTH-01: RFC 9728 Protected Resource Metadata is well-formed', () => {
  const meta = buildProtectedResourceMetadata({ baseUrl: 'https://isiform.dev/' });
  assert.equal(meta.resource, 'https://isiform.dev/api/ai/mcp');
  assert.deepEqual(meta.authorization_servers, ['https://isiform.dev']);
  assert.deepEqual(meta.scopes_supported, [...DEFAULT_OAUTH_SCOPES]);
  assert.deepEqual(meta.bearer_methods_supported, ['header']);
  assert.equal(meta.resource_documentation, 'https://isiform.dev/api/ai/manifest.json');
});

test('OAUTH-02: RFC 8414 Authorization Server Metadata advertises OAuth 2.1 + PKCE S256 + DCR', () => {
  const meta = buildAuthorizationServerMetadata({ baseUrl: 'https://isiform.dev' });
  assert.equal(meta.issuer, 'https://isiform.dev');
  assert.equal(meta.authorization_endpoint, 'https://isiform.dev/oauth/authorize');
  assert.equal(meta.token_endpoint, 'https://isiform.dev/oauth/token');
  assert.equal(meta.registration_endpoint, 'https://isiform.dev/oauth/register');
  assert.equal(meta.revocation_endpoint, 'https://isiform.dev/oauth/revoke');
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256']);
  assert.ok(meta.grant_types_supported.includes('authorization_code'));
  assert.ok(meta.grant_types_supported.includes('refresh_token'));
  assert.ok(meta.token_endpoint_auth_methods_supported.includes('none'));
  assert.ok(meta.token_endpoint_auth_methods_supported.includes('client_secret_post'));
  assert.ok(meta.token_endpoint_auth_methods_supported.includes('client_secret_basic'));
});

test('OAUTH-03: WWW-Authenticate header conforms to RFC 9728 and sanitizes header injection', () => {
  const header = buildMcpWwwAuthenticateHeader({
    baseUrl: 'https://isiform.dev',
    error: 'invalid_token',
    errorDescription: 'Expired "token"\r\nInjected: bad',
    scope: 'forms:read forms:write',
  });
  assert.ok(header.startsWith('Bearer '));
  assert.ok(header.includes('resource_metadata="https://isiform.dev/.well-known/oauth-protected-resource/api/ai/mcp"'));
  assert.ok(header.includes('error="invalid_token"'));
  assert.ok(header.includes('scope="forms:read forms:write"'));
  assert.ok(!header.includes('\r') && !header.includes('\n'));
});

test('OAUTH-04: PKCE S256 computes RFC 7636 challenge and rejects tampered or malformed verifiers', async () => {
  // RFC 7636 Appendix B test vector
  const rfcVerifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const rfcExpectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

  assert.equal(isValidPkceVerifier(rfcVerifier), true);
  assert.equal(isValidPkceVerifier('too-short'), false);
  assert.equal(isValidPkceVerifier('invalid spaces '.repeat(5)), false);

  const computed = await computePkceS256Challenge(rfcVerifier);
  assert.equal(computed, rfcExpectedChallenge);
  assert.equal(await verifyPkceS256(rfcVerifier, rfcExpectedChallenge), true);
  assert.equal(await verifyPkceS256(`${rfcVerifier}x`, rfcExpectedChallenge), false);
  assert.equal(await verifyPkceS256(rfcVerifier, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cN'), false);
});

test('OAUTH-05: Redirect URI validator allows safe HTTPS and loopback callbacks and blocks unsafe targets', () => {
  // Valid public HTTPS callbacks
  assert.equal(isValidOAuthRedirectUri('https://gemini.google.com/oauth/callback'), true);
  assert.equal(isValidOAuthRedirectUri('https://chatgpt.com/connector_platform_oauth_redirect'), true);
  assert.equal(isValidOAuthRedirectUri('https://claude.ai/api/mcp/auth_callback'), true);

  // Valid RFC 8252 loopback callbacks for local CLI / MCP hosts
  assert.equal(isValidOAuthRedirectUri('http://127.0.0.1:6274/oauth/callback'), true);
  assert.equal(isValidOAuthRedirectUri('http://localhost:3333/callback'), true);
  assert.equal(isValidOAuthRedirectUri('http://[::1]:8080/callback'), true);

  // Rejected unsafe schemes, remote HTTP, private/metadata IPs, fragments, credentials
  assert.equal(isValidOAuthRedirectUri('http://evil.example.com/callback'), false);
  assert.equal(isValidOAuthRedirectUri('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isValidOAuthRedirectUri('https://10.0.0.5/callback'), false);
  assert.equal(isValidOAuthRedirectUri('https://192.168.1.10/callback'), false);
  assert.equal(isValidOAuthRedirectUri('https://172.16.0.2/callback'), false);
  assert.equal(isValidOAuthRedirectUri('https://metadata.google.internal/callback'), false);
  assert.equal(isValidOAuthRedirectUri('https://service.local/callback'), false);
  assert.equal(isValidOAuthRedirectUri('https://gemini.google.com/oauth/callback#frag'), false);
  assert.equal(isValidOAuthRedirectUri('https://user:pass@gemini.google.com/callback'), false);
  assert.equal(isValidOAuthRedirectUri('javascript:alert(1)'), false);
  assert.equal(isValidOAuthRedirectUri('data:text/html,hi'), false);
});

test('OAUTH-06: Scope normalization, resource matching, redirect params, and MCP version negotiation', () => {
  assert.deepEqual(normalizeOAuthScopes('forms:read unknown:scope forms:write forms:read'), [
    'forms:read',
    'forms:write',
  ]);
  assert.deepEqual(normalizeOAuthScopes(''), [...DEFAULT_OAUTH_SCOPES]);
  assert.deepEqual(normalizeOAuthScopes('invalid:only', { fallbackToDefault: false }), []);

  assert.equal(hasRequiredScope(['forms:read'], 'forms:read'), true);
  assert.equal(hasRequiredScope(['forms:read'], 'forms:write'), false);

  assert.equal(isMatchingMcpResource('https://isiform.dev/api/ai/mcp', 'https://isiform.dev'), true);
  assert.equal(isMatchingMcpResource('https://isiform.dev/api/ai/mcp/', 'https://isiform.dev'), true);
  assert.equal(isMatchingMcpResource('https://other.example/api/ai/mcp', 'https://isiform.dev'), false);

  const redirected = buildRedirectWithParams('https://gemini.google.com/oauth/callback?foo=1', {
    code: 'abc',
    state: 'xyz',
  });
  const parsed = new URL(redirected);
  assert.equal(parsed.searchParams.get('foo'), '1');
  assert.equal(parsed.searchParams.get('code'), 'abc');
  assert.equal(parsed.searchParams.get('state'), 'xyz');

  assert.equal(negotiateMcpProtocolVersion('2025-03-26'), '2025-03-26');
  assert.equal(negotiateMcpProtocolVersion('2025-06-18'), '2025-06-18');
  assert.equal(negotiateMcpProtocolVersion('1999-01-01'), MCP_SUPPORTED_PROTOCOL_VERSIONS[0]);

  // Every MCP tool has a mapped required scope
  for (const tool of MCP_TOOLS) {
    assert.ok(MCP_TOOL_REQUIRED_SCOPES[tool.name], `Missing scope mapping for ${tool.name}`);
  }
});

test('OAUTH-07: OpenAPI spec and AI manifest advertise OAuth 2.1 without placeholder emails', () => {
  const openApi = buildOpenApiSpec({ baseUrl: 'https://isiform.dev' });
  assert.ok(openApi.components.securitySchemes.OAuth2);
  assert.equal(
    openApi.components.securitySchemes.OAuth2.flows.authorizationCode.authorizationUrl,
    'https://isiform.dev/oauth/authorize'
  );
  assert.equal(
    openApi.components.securitySchemes.OAuth2.flows.authorizationCode.tokenUrl,
    'https://isiform.dev/oauth/token'
  );

  const manifest = buildAiPluginManifest({ baseUrl: 'https://isiform.dev' });
  assert.equal(manifest.auth.type, 'oauth');
  assert.equal(manifest.auth.authorization_url, 'https://isiform.dev/oauth/authorize');
  assert.equal(manifest.auth.token_url, 'https://isiform.dev/oauth/token');
  assert.equal(manifest.auth.registration_url, 'https://isiform.dev/oauth/register');
  assert.equal(manifest.contact_email, undefined);
});

test('OAUTH-08: Portable OpenAI + Claude Code plugin bundle manifests and layout are valid', () => {
  const pluginDir = path.resolve('plugins/isiform-plugin');
  const rootManifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'plugin.json'), 'utf8'));
  const codexManifest = JSON.parse(fs.readFileSync(path.join(pluginDir, '.codex-plugin/plugin.json'), 'utf8'));
  const claudeManifest = JSON.parse(fs.readFileSync(path.join(pluginDir, '.claude-plugin/plugin.json'), 'utf8'));
  const mcpConfig = JSON.parse(fs.readFileSync(path.join(pluginDir, '.mcp.json'), 'utf8'));

  assert.equal(rootManifest.name, 'isiform');
  assert.equal(rootManifest.skills, './skills/');
  assert.equal(rootManifest.mcpServers, './.mcp.json');
  assert.ok(rootManifest.extensions?.['com.openai']?.interface?.displayName);

  assert.equal(codexManifest.name, 'isiform');
  assert.equal(codexManifest.mcpServers, './.mcp.json');

  assert.equal(claudeManifest.name, 'isiform');
  assert.ok(claudeManifest.displayName);
  // Claude Code spec requires ONLY plugin.json inside .claude-plugin/
  const claudeDirEntries = fs.readdirSync(path.join(pluginDir, '.claude-plugin'));
  assert.deepEqual(claudeDirEntries, ['plugin.json']);

  assert.equal(mcpConfig.mcpServers.isiform.type, 'http');
  assert.equal(mcpConfig.mcpServers.isiform.url, 'https://isiform.dev/api/ai/mcp');

  const skillText = fs.readFileSync(
    path.join(pluginDir, 'skills/isiform-form-designer/SKILL.md'),
    'utf8'
  );
  assert.match(skillText, /^---\s*\n[\s\S]*?name:\s*isiform-form-designer[\s\S]*?description:/);

  const cmdText = fs.readFileSync(path.join(pluginDir, 'commands/design-form.md'), 'utf8');
  assert.match(cmdText, /^---\s*\n[\s\S]*?description:/);
});

test('OAUTH-09: resolvePublicOrigin never exposes internal backend hosts (*.run.app, *.workers.dev, *.cloudfunctions.net)', () => {
  assert.equal(isInternalBackendHost('my-service-12345.asia-northeast1.run.app'), true);
  assert.equal(isInternalBackendHost('api-abc.a.run.app'), true);
  assert.equal(isInternalBackendHost('us-central1-proj.cloudfunctions.net'), true);
  assert.equal(isInternalBackendHost('isiform.account.workers.dev'), true);
  assert.equal(isInternalBackendHost('isiform.pages.dev'), true);
  assert.equal(isInternalBackendHost('isiform.dev'), false);
  assert.equal(isInternalBackendHost('forms.example.org'), false);
  assert.equal(isInternalBackendHost('localhost:3000'), false);

  // Never leaks Cloud Run backend host even when passed as currentOrigin or requestHost
  assert.equal(
    resolvePublicOrigin({
      currentOrigin: 'https://ais-dev-abc123.asia-northeast1.run.app',
      requestHost: 'ais-dev-abc123.asia-northeast1.run.app',
    }),
    'https://isiform.dev'
  );

  // Respects explicit PUBLIC_BASE_URL / configuredOrigin when public
  assert.equal(
    resolvePublicOrigin({
      configuredOrigin: 'https://forms.example.org/',
      requestHost: 'ais-pre-xyz.run.app',
    }),
    'https://forms.example.org'
  );

  // Ignores misconfigured internal backend origin and falls back safely
  assert.equal(
    resolvePublicOrigin({
      configuredOrigin: 'https://secret-backend.run.app',
      forwardedOrigin: 'https://isiform.dev',
    }),
    'https://isiform.dev'
  );

  // Preserves local development origin
  assert.equal(
    resolvePublicOrigin({
      currentOrigin: 'http://localhost:5173',
    }),
    'http://localhost:5173'
  );
});
