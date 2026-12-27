import React, { useState, useEffect, useCallback } from 'react';
import {
  Copy,
  Check,
  Plus,
  Trash2,
  Sparkles,
  KeyRound,
  ShieldCheck,
  Link2,
} from 'lucide-react';
import { resolvePublicOrigin } from '../../shared/oauth.js';

export function AiPluginPanel({ form, getIdToken }) {
  const [tokens, setTokens] = useState([]);
  const [oauthGrants, setOauthGrants] = useState([]);
  const [oauthClients, setOauthClients] = useState([]);
  const [loading, setLoading] = useState(false);

  const [label, setLabel] = useState('');
  const [newToken, setNewToken] = useState('');

  const [oauthAppName, setOauthAppName] = useState('');
  const [oauthCustomRedirect, setOauthCustomRedirect] = useState('');
  const [newOauthClient, setNewOauthClient] = useState(null);

  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [activePlatform, setActivePlatform] = useState('gemini');

  const origin = resolvePublicOrigin({
    configuredOrigin: import.meta.env?.VITE_PUBLIC_ORIGIN || '',
    currentOrigin: typeof window !== 'undefined' ? window.location.origin : '',
  });
  const openApiUrl = `${origin}/api/ai/openapi.json`;
  const manifestUrl = `${origin}/api/ai/manifest.json`;
  const mcpUrl = `${origin}/api/ai/mcp`;
  const catalogUrl = `${origin}/api/ai/catalog`;
  const protectedResourceUrl = `${origin}/.well-known/oauth-protected-resource/api/ai/mcp`;
  const authServerMetaUrl = `${origin}/.well-known/oauth-authorization-server`;

  const displayToken = newToken || 'isf_ai_YOUR_TOKEN';

  const remoteMcpOAuthSnippet = JSON.stringify(
    {
      mcpServers: {
        isiform: {
          type: 'http',
          url: mcpUrl,
        },
      },
    },
    null,
    2
  );

  const geminiCliSnippet = JSON.stringify(
    {
      mcpServers: {
        isiform: {
          httpUrl: mcpUrl,
          headers: {
            Authorization: `Bearer ${displayToken}`,
          },
        },
      },
    },
    null,
    2
  );

  const stdioSnippet = JSON.stringify(
    {
      mcpServers: {
        isiform: {
          command: 'node',
          args: ['/path/to/isiform/plugins/mcp-server/index.js'],
          env: {
            ISIFORM_API_URL: origin,
            ISIFORM_API_KEY: displayToken,
          },
        },
      },
    },
    null,
    2
  );

  const promptStarter = form?.id
    ? `Use isiform to inspect my form "${form.title || 'Untitled'}" (formId: ${form.id}), suggest improvements for clarity and completion rate, and ask before updating or publishing it.`
    : `Use isiform to help me design a minimalist, high-converting form. First call isiform_get_catalog to check available field types, propose a clear structure, then create it as a draft.`;

  const copy = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1800);
  };

  const fetchAllAuthRecords = useCallback(async () => {
    if (!getIdToken) return;
    setLoading(true);
    setError('');
    try {
      const idToken = await getIdToken();
      if (!idToken) return;
      const headers = { Authorization: `Bearer ${idToken}` };
      const [tokensResp, grantsResp, clientsResp] = await Promise.all([
        fetch('/api/ai/tokens', { headers }),
        fetch('/api/ai/oauth/grants', { headers }),
        fetch('/api/ai/oauth/clients', { headers }),
      ]);

      if (tokensResp.ok) {
        const data = await tokensResp.json();
        setTokens(Array.isArray(data.tokens) ? data.tokens : []);
      }
      if (grantsResp.ok) {
        const data = await grantsResp.json();
        setOauthGrants(Array.isArray(data.grants) ? data.grants : []);
      }
      if (clientsResp.ok) {
        const data = await clientsResp.json();
        setOauthClients(Array.isArray(data.clients) ? data.clients : []);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load AI connections.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    fetchAllAuthRecords();
  }, [fetchAllAuthRecords]);

  const handleCreateToken = async (e) => {
    e.preventDefault();
    if (!getIdToken) {
      setError('Sign in to generate an AI access token.');
      return;
    }
    setError('');
    setNewToken('');
    try {
      const idToken = await getIdToken();
      const resp = await fetch('/api/ai/tokens', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ label: label.trim() || 'AI Form Designer' }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to create token.');
      setNewToken(data.token || '');
      setLabel('');
      await fetchAllAuthRecords();
    } catch (err) {
      setError(err?.message || 'Failed to create token.');
    }
  };

  const handleRevokeToken = async (tokenId) => {
    if (!getIdToken) return;
    setError('');
    try {
      const idToken = await getIdToken();
      const resp = await fetch(`/api/ai/tokens/${encodeURIComponent(tokenId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to revoke token.');
      }
      await fetchAllAuthRecords();
    } catch (err) {
      setError(err?.message || 'Failed to revoke token.');
    }
  };

  const handleCreateOAuthClient = async (e) => {
    e.preventDefault();
    if (!getIdToken) {
      setError('Sign in to create an OAuth client.');
      return;
    }
    setError('');
    setNewOauthClient(null);
    try {
      const idToken = await getIdToken();
      const extraRedirects = oauthCustomRedirect
        .split(/[\n,]+/)
        .map((u) => u.trim())
        .filter(Boolean);
      const resp = await fetch('/api/ai/oauth/clients', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          clientName: oauthAppName.trim() || 'Gemini Dev Mode Connector',
          redirectUris: extraRedirects,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to create OAuth client.');
      setNewOauthClient(data);
      setOauthAppName('');
      setOauthCustomRedirect('');
      await fetchAllAuthRecords();
    } catch (err) {
      setError(err?.message || 'Failed to create OAuth client.');
    }
  };

  const handleRevokeOAuthClient = async (clientId) => {
    if (!getIdToken) return;
    setError('');
    try {
      const idToken = await getIdToken();
      const resp = await fetch(`/api/ai/oauth/clients/${encodeURIComponent(clientId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to revoke OAuth client.');
      }
      await fetchAllAuthRecords();
    } catch (err) {
      setError(err?.message || 'Failed to revoke OAuth client.');
    }
  };

  const handleRevokeOAuthGrant = async (grantId) => {
    if (!getIdToken) return;
    setError('');
    try {
      const idToken = await getIdToken();
      const resp = await fetch(`/api/ai/oauth/grants/${encodeURIComponent(grantId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to disconnect AI app.');
      }
      await fetchAllAuthRecords();
    } catch (err) {
      setError(err?.message || 'Failed to disconnect AI app.');
    }
  };

  return (
    <div className="clean-section">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 className="section-heading" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
            <Sparkles size={15} /> AI Plugin &amp; Agents
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fg-muted)' }}>
            Connect Gemini Connected Apps, ChatGPT &amp; Codex, Claude &amp; Claude Code, or Cursor via standard <strong>OAuth 2.1 MCP</strong> or Personal Access Tokens.
          </p>
        </div>
      </div>

      {/* Platform Switcher */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[
          { id: 'gemini', label: 'Gemini Connected Apps' },
          { id: 'openai', label: 'OpenAI (ChatGPT & Codex)' },
          { id: 'claude', label: 'Claude & Claude Code' },
          { id: 'rest', label: 'CLI & Universal API' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`btn btn-xs ${activePlatform === tab.id ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActivePlatform(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Shared Remote MCP Server URL */}
      <div style={{ display: 'grid', gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
          Remote Streamable HTTP MCP Server URL (OAuth 2.1 + PKCE auto-discovered):
        </span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            readOnly
            aria-label="Remote MCP URL"
            className="doc-field-box"
            style={{ flex: '1 1 260px', fontFamily: 'var(--font-mono)', fontSize: 12 }}
            value={mcpUrl}
          />
          <button type="button" className="btn btn-outline btn-xs" onClick={() => copy('mcpUrl', mcpUrl)}>
            {copied === 'mcpUrl' ? <Check size={12} /> : <Copy size={12} />}
            {copied === 'mcpUrl' ? 'Copied' : 'Copy MCP URL'}
          </button>
        </div>
      </div>

      {activePlatform === 'gemini' && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-secondary)', lineHeight: 1.55 }}>
            In <strong>Gemini → Connectors → + Custom</strong> (or <strong>Gemini Dev Mode</strong>), paste the MCP Server URL above and click <strong>Next</strong>. Gemini discovers isiform&apos;s OAuth 2.1 endpoints automatically—sign in with Google to authorize. If using <strong>Additional settings → Show more</strong>, generate an optional OAuth Client ID &amp; Secret below.
          </p>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                Gemini CLI / Antigravity config (Bearer token option):
              </span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => copy('geminiCli', geminiCliSnippet)}>
                {copied === 'geminiCli' ? <Check size={11} /> : <Copy size={11} />}
                {copied === 'geminiCli' ? 'Copied' : 'Copy JSON'}
              </button>
            </div>
            <pre
              className="doc-field-box"
              style={{ margin: 0, fontSize: 11.5, fontFamily: 'var(--font-mono)', overflowX: 'auto', lineHeight: 1.45 }}
            >
              {geminiCliSnippet}
            </pre>
          </div>
        </div>
      )}

      {activePlatform === 'openai' && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-secondary)', lineHeight: 1.55 }}>
            For <strong>ChatGPT / Codex Plugins</strong>, connect the remote MCP URL above with OAuth 2.1 or load the bundled portable plugin package in <code className="kbd-hint">plugins/isiform-plugin/</code> (<code className="kbd-hint">plugin.json</code>, <code className="kbd-hint">.codex-plugin/plugin.json</code>, <code className="kbd-hint">.mcp.json</code>, and <code className="kbd-hint">skills/</code>). For legacy <strong>Custom GPT Actions</strong>, import the OpenAPI 3.1 URL below:
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              readOnly
              aria-label="ChatGPT OpenAPI URL"
              className="doc-field-box"
              style={{ flex: '1 1 260px', fontFamily: 'var(--font-mono)', fontSize: 12 }}
              value={openApiUrl}
            />
            <button type="button" className="btn btn-outline btn-xs" onClick={() => copy('openApi', openApiUrl)}>
              {copied === 'openApi' ? <Check size={12} /> : <Copy size={12} />}
              {copied === 'openApi' ? 'Copied' : 'Copy OpenAPI URL'}
            </button>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                Portable <code>.mcp.json</code> (OAuth 2.1 HTTP transport):
              </span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => copy('mcpOAuth', remoteMcpOAuthSnippet)}>
                {copied === 'mcpOAuth' ? <Check size={11} /> : <Copy size={11} />}
                {copied === 'mcpOAuth' ? 'Copied' : 'Copy JSON'}
              </button>
            </div>
            <pre
              className="doc-field-box"
              style={{ margin: 0, fontSize: 11.5, fontFamily: 'var(--font-mono)', overflowX: 'auto', lineHeight: 1.45 }}
            >
              {remoteMcpOAuthSnippet}
            </pre>
          </div>
        </div>
      )}

      {activePlatform === 'claude' && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-secondary)', lineHeight: 1.55 }}>
            In <strong>Claude web or desktop</strong>, add the MCP URL above as a custom remote connector—Claude authenticates automatically via OAuth 2.1. In <strong>Claude Code</strong>, install the repository plugin from <code className="kbd-hint">plugins/isiform-plugin/</code> (<code className="kbd-hint">.claude-plugin/plugin.json</code> + <code className="kbd-hint">.mcp.json</code> + form designer skill &amp; <code className="kbd-hint">/design-form</code> command):
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              readOnly
              aria-label="Claude Code add MCP command"
              className="doc-field-box"
              style={{ flex: '1 1 260px', fontFamily: 'var(--font-mono)', fontSize: 12 }}
              value={`claude mcp add --transport http isiform ${mcpUrl}`}
            />
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={() => copy('claudeCmd', `claude mcp add --transport http isiform ${mcpUrl}`)}
            >
              {copied === 'claudeCmd' ? <Check size={12} /> : <Copy size={12} />}
              {copied === 'claudeCmd' ? 'Copied' : 'Copy command'}
            </button>
          </div>
        </div>
      )}

      {activePlatform === 'rest' && (
        <div style={{ display: 'grid', gap: 8 }}>
          {[
            { key: 'prm', label: 'OAuth Protected Resource', val: protectedResourceUrl },
            { key: 'asm', label: 'OAuth Server Metadata', val: authServerMetaUrl },
            { key: 'manifest', label: 'AI Manifest', val: manifestUrl },
            { key: 'openapi', label: 'OpenAPI 3.1 Spec', val: openApiUrl },
            { key: 'catalog', label: 'Block & DSL Catalog (41)', val: catalogUrl },
          ].map((row) => (
            <div key={row.key} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)', minWidth: 165 }}>{row.label}</span>
              <input
                type="text"
                readOnly
                className="doc-field-box"
                style={{ flex: '1 1 220px', fontFamily: 'var(--font-mono)', fontSize: 12 }}
                value={row.val}
              />
              <button type="button" className="btn btn-outline btn-xs" onClick={() => copy(row.key, row.val)}>
                {copied === row.key ? <Check size={12} /> : <Copy size={12} />}
                {copied === row.key ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))}
          <div style={{ marginTop: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                Local stdio MCP bridge (optional):
              </span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => copy('stdioSnippet', stdioSnippet)}>
                {copied === 'stdioSnippet' ? <Check size={11} /> : <Copy size={11} />}
                {copied === 'stdioSnippet' ? 'Copied' : 'Copy JSON'}
              </button>
            </div>
            <pre
              className="doc-field-box"
              style={{ margin: 0, fontSize: 11.5, fontFamily: 'var(--font-mono)', overflowX: 'auto', lineHeight: 1.45 }}
            >
              {stdioSnippet}
            </pre>
          </div>
        </div>
      )}

      {/* Starter Prompt */}
      <div style={{ display: 'grid', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Starter prompt for your AI form designer:</span>
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => copy('prompt', promptStarter)}>
            {copied === 'prompt' ? <Check size={11} /> : <Copy size={11} />}
            {copied === 'prompt' ? 'Copied' : 'Copy prompt'}
          </button>
        </div>
        <div className="doc-field-box" style={{ fontSize: 12.5, lineHeight: 1.45, color: 'var(--fg)' }}>
          {promptStarter}
        </div>
      </div>

      {error && (
        <div style={{ fontSize: 12.5, color: 'var(--danger, #b91c1c)' }}>{error}</div>
      )}

      {/* Connected OAuth 2.1 AI Apps */}
      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 }}>
          <ShieldCheck size={14} /> Connected AI Apps (OAuth 2.1)
        </div>
        {loading ? (
          <div style={{ fontSize: 12.5, color: 'var(--fg-muted)' }}>Loading connected apps...</div>
        ) : oauthGrants.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--fg-muted)' }}>
            No AI apps authorized via OAuth yet. Connect Gemini, ChatGPT, or Claude to <code>{mcpUrl}</code> and approve access to see them here.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Connected app</th>
                  <th>Permissions</th>
                  <th>Last active</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {oauthGrants.map((grant) => (
                  <tr key={grant.id}>
                    <td style={{ fontWeight: 500 }}>{grant.clientName}</td>
                    <td style={{ fontSize: 12, color: 'var(--fg-muted)', fontFamily: 'var(--font-mono)' }}>
                      {(grant.scopes || []).join(' · ')}
                    </td>
                    <td className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                      {grant.lastUsedAt ? new Date(grant.lastUsedAt).toLocaleString() : 'Just now'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => handleRevokeOAuthGrant(grant.id)}
                        title="Disconnect app"
                      >
                        <Trash2 size={12} /> Disconnect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Optional Manual OAuth Clients (Gemini Dev Mode Additional settings) */}
      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'grid', gap: 10 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 }}>
            <Link2 size={14} /> OAuth Clients (Optional for Gemini Dev Mode)
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--fg-muted)' }}>
            Most connectors register automatically. Create a Client ID &amp; Secret here if a host asks for manual OAuth credentials under <em>Additional settings</em>.
          </p>
        </div>

        <form onSubmit={handleCreateOAuthClient} style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              aria-label="OAuth app name"
              className="doc-field-box"
              style={{ flex: '1 1 200px', maxWidth: 280 }}
              placeholder="App name (e.g. Gemini Dev Mode)"
              value={oauthAppName}
              onChange={(e) => setOauthAppName(e.target.value)}
              maxLength={100}
            />
            <input
              type="text"
              aria-label="Optional extra redirect URL"
              className="doc-field-box"
              style={{ flex: '1 1 220px' }}
              placeholder="Optional extra callback URL (https://...)"
              value={oauthCustomRedirect}
              onChange={(e) => setOauthCustomRedirect(e.target.value)}
            />
            <button type="submit" className="btn btn-outline btn-xs">
              <Plus size={12} /> Create OAuth client
            </button>
          </div>
        </form>

        {newOauthClient && (
          <div className="doc-field-box" style={{ display: 'grid', gap: 8, borderColor: 'var(--fg)' }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>
              Copy your OAuth Client Secret now — it will not be shown again:
            </span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)', minWidth: 88 }}>Client ID</span>
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12, wordBreak: 'break-all', flex: 1 }}>
                {newOauthClient.clientId}
              </code>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => copy('cid', newOauthClient.clientId)}
              >
                {copied === 'cid' ? <Check size={12} /> : <Copy size={12} />}
                {copied === 'cid' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)', minWidth: 88 }}>Client Secret</span>
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12, wordBreak: 'break-all', flex: 1 }}>
                {newOauthClient.clientSecret}
              </code>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => copy('csec', newOauthClient.clientSecret)}
              >
                {copied === 'csec' ? <Check size={12} /> : <Copy size={12} />}
                {copied === 'csec' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {oauthClients.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Client ID</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {oauthClients.map((c) => (
                  <tr key={c.clientId}>
                    <td style={{ fontWeight: 500 }}>{c.clientName}</td>
                    <td>
                      <span className="kbd-hint">{c.clientId}</span>
                    </td>
                    <td className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                      {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => handleRevokeOAuthClient(c.clientId)}
                        title="Revoke OAuth client"
                      >
                        <Trash2 size={12} /> Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Personal AI Access Tokens */}
      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 }}>
          <KeyRound size={14} /> Personal AI Access Tokens (CLI &amp; Scripts)
        </div>

        <form onSubmit={handleCreateToken} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            aria-label="AI token label"
            className="doc-field-box"
            style={{ flex: '1 1 220px', maxWidth: 320 }}
            placeholder="Token label (e.g. Gemini CLI, Cursor)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={80}
          />
          <button type="submit" className="btn btn-primary btn-xs">
            <Plus size={12} /> Generate token
          </button>
        </form>

        {newToken && (
          <div className="doc-field-box" style={{ display: 'grid', gap: 6, borderColor: 'var(--fg)' }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>
              Copy your new token now — it will not be shown again:
            </span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12, wordBreak: 'break-all', flex: 1 }}>
                {newToken}
              </code>
              <button type="button" className="btn btn-outline btn-xs" onClick={() => copy('newToken', newToken)}>
                {copied === 'newToken' ? <Check size={12} /> : <Copy size={12} />}
                {copied === 'newToken' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div style={{ fontSize: 12.5, color: 'var(--fg-muted)' }}>Loading tokens...</div>
        ) : tokens.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--fg-muted)' }}>
            No active personal AI tokens yet. Tokens are stored SHA-256 hashed and can be revoked anytime.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Label</th>
                  <th>Prefix</th>
                  <th>Last used</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tokens.map((t) => (
                  <tr key={t.id}>
                    <td style={{ fontWeight: 500 }}>{t.label}</td>
                    <td>
                      <span className="kbd-hint">{t.prefix}</span>
                    </td>
                    <td className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                      {t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleString() : 'Never'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => handleRevokeToken(t.id)}
                        title="Revoke token"
                      >
                        <Trash2 size={12} /> Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
