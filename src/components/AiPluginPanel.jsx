import React, { useState, useEffect, useCallback } from 'react';
import {
  Copy,
  Check,
  Plus,
  Trash2,
  Sparkles,
  KeyRound,
  ShieldCheck,
  RefreshCw,
  ChevronDown,
  Server,
  Link2,
} from 'lucide-react';
import { resolvePublicOrigin } from '../../shared/oauth.js';

const SCOPE_LABELS = {
  'forms:read': 'View forms',
  'forms:write': 'Edit & publish',
  'submissions:read': 'View responses',
};

function isOfficialGoogleRedirectHost(redirectHost) {
  const host = String(redirectHost || '').trim().toLowerCase().split(':')[0];
  return (
    host === 'gemini.google.com' ||
    host === 'oauth-redirect.googleusercontent.com' ||
    host.endsWith('.googleusercontent.com')
  );
}

function formatConnectedAppName(rawName, redirectHost = '') {
  const clean = String(rawName || '').trim();
  if (!clean) return 'AI Assistant';
  if (/^google$/i.test(clean) && isOfficialGoogleRedirectHost(redirectHost)) {
    return 'Google Gemini';
  }
  return clean;
}

function formatFriendlyScopes(scopes) {
  if (!Array.isArray(scopes) || scopes.length === 0) return 'Standard form access';
  return scopes.map((s) => SCOPE_LABELS[s] || s).join(' · ');
}

function formatLastActive(isoString) {
  if (!isoString) return 'Just now';
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function AiPluginPanel({
  form,
  getIdToken,
  embedded = false,
  onConnectedCountChange,
}) {
  const [tokens, setTokens] = useState([]);
  const [oauthGrants, setOauthGrants] = useState([]);
  const [oauthClients, setOauthClients] = useState([]);
  const [signedIn, setSignedIn] = useState(true);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [label, setLabel] = useState('');
  const [newToken, setNewToken] = useState('');

  const [oauthAppName, setOauthAppName] = useState('');
  const [oauthCustomRedirect, setOauthCustomRedirect] = useState('');
  const [newOauthClient, setNewOauthClient] = useState(null);

  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const origin = resolvePublicOrigin({
    configuredOrigin: import.meta.env.VITE_PUBLIC_ORIGIN || '',
    currentOrigin: typeof window !== 'undefined' ? window.location.origin : '',
  });
  const mcpUrl = `${origin}/api/ai/mcp`;
  const displayToken = newToken || 'isf_ai_YOUR_TOKEN';

  const standardMcpOAuthSnippet = JSON.stringify(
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

  const bearerMcpSnippet = JSON.stringify(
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
    ? `Look at my isiform "${form.title || 'Untitled'}" (ID: ${form.id}) and suggest clearer questions before updating it.`
    : `Create a short, friendly event registration form as a draft on isiform with name, email, and attendance.`;

  const copy = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1800);
  };

  const fetchAllAuthRecords = useCallback(
    async ({ silent = false } = {}) => {
      if (!getIdToken) {
        setSignedIn(false);
        return;
      }
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');
      try {
        const idToken = await getIdToken();
        if (!idToken) {
          setSignedIn(false);
          setOauthGrants([]);
          setOauthClients([]);
          setTokens([]);
          return;
        }
        setSignedIn(true);
        const requestInit = {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: {
            Authorization: `Bearer ${idToken}`,
            Accept: 'application/json',
          },
        };
        const [grantsResp, tokensResp, clientsResp] = await Promise.all([
          fetch('/api/ai/oauth/grants', requestInit),
          fetch('/api/ai/tokens', requestInit),
          fetch('/api/ai/oauth/clients', requestInit),
        ]);

        if (grantsResp.ok) {
          const data = await grantsResp.json();
          setOauthGrants(Array.isArray(data.grants) ? data.grants : []);
        } else {
          const errData = await grantsResp.json().catch(() => ({}));
          setError(errData?.error || 'Could not refresh connected AI assistants.');
        }

        if (tokensResp.ok) {
          const data = await tokensResp.json();
          setTokens(Array.isArray(data.tokens) ? data.tokens : []);
        }

        if (clientsResp.ok) {
          const data = await clientsResp.json();
          setOauthClients(Array.isArray(data.clients) ? data.clients : []);
        }
      } catch (err) {
        setError(err?.message || 'Unable to load connected AI assistants.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getIdToken]
  );

  useEffect(() => {
    fetchAllAuthRecords();
  }, [fetchAllAuthRecords]);

  useEffect(() => {
    onConnectedCountChange?.(oauthGrants.length);
  }, [oauthGrants.length, onConnectedCountChange]);

  // Auto-refresh when returning to this tab after approving Gemini in another tab
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    const handleFocusRefresh = () => {
      if (document.visibilityState === 'visible') {
        fetchAllAuthRecords({ silent: true });
      }
    };
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);
    return () => {
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [fetchAllAuthRecords]);

  const handleRevokeOAuthGrant = async (grantId) => {
    if (!getIdToken) return;
    setError('');
    try {
      const idToken = await getIdToken();
      const resp = await fetch(`/api/ai/oauth/grants/${encodeURIComponent(grantId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to disconnect AI assistant.');
      }
      await fetchAllAuthRecords({ silent: true });
    } catch (err) {
      setError(err?.message || 'Failed to disconnect AI assistant.');
    }
  };

  const handleCreateToken = async (e) => {
    e.preventDefault();
    if (!getIdToken) {
      setError('Sign in to generate an access token.');
      return;
    }
    setError('');
    setNewToken('');
    try {
      const idToken = await getIdToken();
      const resp = await fetch('/api/ai/tokens', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ label: label.trim() || 'MCP Client' }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to create token.');
      setNewToken(data.token || '');
      setLabel('');
      await fetchAllAuthRecords({ silent: true });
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
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to revoke token.');
      }
      await fetchAllAuthRecords({ silent: true });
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
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          clientName: oauthAppName.trim() || 'Gemini / Custom MCP Client',
          redirectUris: extraRedirects,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to create OAuth client.');
      setNewOauthClient(data);
      setOauthAppName('');
      setOauthCustomRedirect('');
      await fetchAllAuthRecords({ silent: true });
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
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to revoke OAuth client.');
      }
      await fetchAllAuthRecords({ silent: true });
    } catch (err) {
      setError(err?.message || 'Failed to revoke OAuth client.');
    }
  };

  return (
    <div className={embedded ? 'ai-panel-embedded' : 'clean-section'}>
      {!embedded && (
        <div>
          <h2
            className="section-heading"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 7, marginBottom: 4 }}
          >
            <Sparkles size={15} /> AI Assistant
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fg-muted)', lineHeight: 1.5 }}>
            Connect <strong>Google Gemini</strong> so it can help write, organize, and publish forms for you.
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-sm, 8px)',
            border: '1px solid var(--danger-border, #fecaca)',
            background: 'var(--danger-bg, #fef2f2)',
            fontSize: 12.5,
            color: 'var(--danger, #b91c1c)',
          }}
        >
          {error}
        </div>
      )}

      {/* 1. Currently Connected AI */}
      <div className="ai-card ai-card--subtle">
        <div className="ai-card-header">
          <span className="ai-card-title">
            <ShieldCheck size={15} /> Connected AI
          </span>
          {signedIn && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => fetchAllAuthRecords({ silent: true })}
              disabled={loading || refreshing}
              title="Refresh connected AI list"
            >
              <RefreshCw size={12} />
              {refreshing ? 'Checking...' : 'Refresh'}
            </button>
          )}
        </div>

        {!signedIn ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-muted)' }}>
            Sign in with Google to view and manage your connected AI assistants.
          </p>
        ) : loading ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-muted)' }}>
            Checking connected AI...
          </p>
        ) : oauthGrants.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-muted)', lineHeight: 1.5 }}>
            No AI connected yet. Follow the 3 quick steps below to link Google Gemini.
          </p>
        ) : (
          <div className="ai-connected-list">
            {oauthGrants.map((grant) => (
              <div key={grant.id} className="ai-connected-row">
                <div style={{ display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--fg)' }}>
                      {formatConnectedAppName(grant.clientName, grant.redirectHost)}
                    </span>
                    <span className="ai-status-pill">
                      <span className="ai-status-dot" aria-hidden="true" />
                      Connected
                    </span>
                    {grant.redirectHost && (
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11.5,
                          color: 'var(--fg-muted)',
                        }}
                      >
                        {grant.redirectHost}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--fg-muted)', lineHeight: 1.4 }}>
                    {formatFriendlyScopes(grant.scopes)}
                    <span style={{ margin: '0 6px' }}>·</span>
                    <span>Active {formatLastActive(grant.lastUsedAt || grant.createdAt)}</span>
                    {grant.clientId && (
                      <>
                        <span style={{ margin: '0 6px' }}>·</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
                          {grant.clientId}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => handleRevokeOAuthGrant(grant.id)}
                  title="Disconnect this AI assistant"
                >
                  <Trash2 size={12} /> Disconnect
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Simple 3-Step Google Gemini Setup */}
      <div className="ai-card">
        <div className="ai-card-header">
          <span className="ai-card-title">Connect Google Gemini</span>
          <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Takes less than 1 minute</span>
        </div>

        <ol className="ai-steps">
          <li className="ai-step">
            <span className="ai-step-num" aria-hidden="true">1</span>
            <div className="ai-step-body">
              <span>Copy your isiform connection link:</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="text"
                  readOnly
                  aria-label="isiform connection link"
                  className="doc-field-box"
                  style={{ flex: '1 1 240px', fontFamily: 'var(--font-mono)', fontSize: 12 }}
                  value={mcpUrl}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  onClick={() => copy('mcpUrl', mcpUrl)}
                >
                  {copied === 'mcpUrl' ? <Check size={12} /> : <Copy size={12} />}
                  {copied === 'mcpUrl' ? 'Copied' : 'Copy link'}
                </button>
              </div>
            </div>
          </li>

          <li className="ai-step">
            <span className="ai-step-num" aria-hidden="true">2</span>
            <div className="ai-step-body">
              <span>
                In <strong>Google Gemini</strong>, open <strong>Connectors</strong> →{' '}
                <strong>+ Custom</strong>, paste the link above, and click <strong>Next</strong>.
              </span>
            </div>
          </li>

          <li className="ai-step">
            <span className="ai-step-num" aria-hidden="true">3</span>
            <div className="ai-step-body">
              <span>
                Sign in to isiform and click <strong>Allow access</strong>. Gemini will appear under{' '}
                <strong>Connected AI</strong> above.
              </span>
            </div>
          </li>
        </ol>

        <div
          style={{
            borderTop: '1px solid var(--border-subtle, var(--border))',
            paddingTop: 12,
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
              Not sure what to ask? Try this in Gemini:
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => copy('prompt', promptStarter)}
            >
              {copied === 'prompt' ? <Check size={11} /> : <Copy size={11} />}
              {copied === 'prompt' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="doc-field-box" style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--fg)' }}>
            {promptStarter}
          </div>
        </div>
      </div>

      {/* 3. Progressive Disclosure: Standard MCP Server & Developer Options */}
      <details className="ai-disclosure">
        <summary className="ai-disclosure-summary">
          <span className="ai-disclosure-chevron" aria-hidden="true">
            <ChevronDown size={14} />
          </span>
          <Server size={14} style={{ color: 'var(--fg-muted)' }} />
          <span>Standard MCP Server &amp; Developer Options</span>
        </summary>

        <div className="ai-disclosure-content">
          {/* Standard MCP Config */}
          <div style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-secondary)', lineHeight: 1.55 }}>
              Use any standard <strong>Model Context Protocol (MCP)</strong> client (such as Gemini CLI, Antigravity, or custom tools) with Streamable HTTP and OAuth 2.1 auto-discovery, or a personal access token below.
            </p>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                  Standard MCP config (OAuth 2.1 HTTP):
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => copy('mcpOAuth', standardMcpOAuthSnippet)}
                >
                  {copied === 'mcpOAuth' ? <Check size={11} /> : <Copy size={11} />}
                  {copied === 'mcpOAuth' ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
              <pre
                className="doc-field-box"
                style={{ margin: 0, fontSize: 11.5, fontFamily: 'var(--font-mono)', overflowX: 'auto', lineHeight: 1.45 }}
              >
                {standardMcpOAuthSnippet}
              </pre>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                  HTTP MCP config with Bearer token (Gemini CLI / Antigravity):
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => copy('bearerMcp', bearerMcpSnippet)}
                >
                  {copied === 'bearerMcp' ? <Check size={11} /> : <Copy size={11} />}
                  {copied === 'bearerMcp' ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
              <pre
                className="doc-field-box"
                style={{ margin: 0, fontSize: 11.5, fontFamily: 'var(--font-mono)', overflowX: 'auto', lineHeight: 1.45 }}
              >
                {bearerMcpSnippet}
              </pre>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                  Local stdio MCP bridge (optional):
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => copy('stdioSnippet', stdioSnippet)}
                >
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

          {/* Personal Access Tokens */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
              <KeyRound size={13} /> Personal Access Tokens (CLI &amp; Scripts)
            </div>

            <form onSubmit={handleCreateToken} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                aria-label="Access token label"
                className="doc-field-box"
                style={{ flex: '1 1 200px', maxWidth: 300 }}
                placeholder="Label (e.g. Gemini CLI)"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={80}
              />
              <button type="submit" className="btn btn-outline btn-xs">
                <Plus size={12} /> Generate token
              </button>
            </form>

            {newToken && (
              <div className="doc-field-box" style={{ display: 'grid', gap: 6, borderColor: 'var(--fg)' }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                  Copy this token now — it will not be shown again:
                </span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12, wordBreak: 'break-all', flex: 1 }}>
                    {newToken}
                  </code>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => copy('newToken', newToken)}
                  >
                    {copied === 'newToken' ? <Check size={12} /> : <Copy size={12} />}
                    {copied === 'newToken' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            {tokens.length > 0 && (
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
                          {t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleDateString() : 'Never'}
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

          {/* Optional Manual OAuth Clients */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'grid', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
                <Link2 size={13} /> Manual OAuth Credentials (Optional)
              </div>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--fg-muted)' }}>
                Only needed if an MCP host asks for a manual Client ID and Secret under <em>Additional settings</em>.
              </p>
            </div>

            <form onSubmit={handleCreateOAuthClient} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                aria-label="OAuth app name"
                className="doc-field-box"
                style={{ flex: '1 1 180px', maxWidth: 240 }}
                placeholder="Client name (e.g. Custom MCP)"
                value={oauthAppName}
                onChange={(e) => setOauthAppName(e.target.value)}
                maxLength={100}
              />
              <input
                type="text"
                aria-label="Optional extra callback URL"
                className="doc-field-box"
                style={{ flex: '1 1 200px' }}
                placeholder="Optional callback URL (https://...)"
                value={oauthCustomRedirect}
                onChange={(e) => setOauthCustomRedirect(e.target.value)}
              />
              <button type="submit" className="btn btn-outline btn-xs">
                <Plus size={12} /> Create credentials
              </button>
            </form>

            {newOauthClient && (
              <div className="doc-field-box" style={{ display: 'grid', gap: 8, borderColor: 'var(--fg)' }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                  Copy your Client Secret now — it will not be shown again:
                </span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)', minWidth: 86 }}>Client ID</span>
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
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)', minWidth: 86 }}>Client Secret</span>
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
        </div>
      </details>
    </div>
  );
}
