import React, { useState, useEffect, useCallback } from 'react';
import { Copy, Check, Plus, Trash2, Sparkles, KeyRound } from 'lucide-react';

export function AiPluginPanel({ form, getIdToken }) {
  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(false);
  const [label, setLabel] = useState('');
  const [newToken, setNewToken] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [activePlatform, setActivePlatform] = useState('mcp');

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://isiform.dev';
  const openApiUrl = `${origin}/api/ai/openapi.json`;
  const manifestUrl = `${origin}/api/ai/manifest.json`;
  const mcpUrl = `${origin}/api/ai/mcp`;
  const catalogUrl = `${origin}/api/ai/catalog`;

  const displayToken = newToken || 'isf_ai_YOUR_TOKEN';

  const mcpSnippet = JSON.stringify(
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

  const fetchTokens = useCallback(async () => {
    if (!getIdToken) return;
    setLoading(true);
    setError('');
    try {
      const idToken = await getIdToken();
      if (!idToken) return;
      const resp = await fetch('/api/ai/tokens', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) throw new Error('Unable to load AI access tokens.');
      const data = await resp.json();
      setTokens(Array.isArray(data.tokens) ? data.tokens : []);
    } catch (err) {
      setError(err?.message || 'Unable to load AI access tokens.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    fetchTokens();
  }, [fetchTokens]);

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
      await fetchTokens();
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
      await fetchTokens();
    } catch (err) {
      setError(err?.message || 'Failed to revoke token.');
    }
  };

  return (
    <div className="clean-section">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 className="section-heading" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
            <Sparkles size={15} /> AI Plugin & Agents
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fg-muted)' }}>
            Connect ChatGPT, Gemini, Claude, Cursor, Antigravity, or any MCP/OpenAPI agent to design, validate, and publish forms.
          </p>
        </div>
      </div>

      {/* Platform Switcher */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[
          { id: 'mcp', label: 'Gemini / Claude / Cursor (MCP)' },
          { id: 'chatgpt', label: 'ChatGPT Custom GPT' },
          { id: 'rest', label: 'Universal API / Manifest' },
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

      {activePlatform === 'mcp' && (
        <div style={{ display: 'grid', gap: 10 }}>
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
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                Remote HTTP MCP config (Gemini CLI / Antigravity / MCP hosts):
              </span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => copy('mcpSnippet', mcpSnippet)}>
                {copied === 'mcpSnippet' ? <Check size={11} /> : <Copy size={11} />}
                Copy JSON
              </button>
            </div>
            <pre
              className="doc-field-box"
              style={{ margin: 0, fontSize: 11.5, fontFamily: 'var(--font-mono)', overflowX: 'auto', lineHeight: 1.45 }}
            >
              {mcpSnippet}
            </pre>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                Local stdio MCP bridge (optional):
              </span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => copy('stdioSnippet', stdioSnippet)}>
                {copied === 'stdioSnippet' ? <Check size={11} /> : <Copy size={11} />}
                Copy JSON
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

      {activePlatform === 'chatgpt' && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-muted)' }}>
            In ChatGPT → <strong>Explore GPTs → Create → Actions → Import from URL</strong>, paste this OpenAPI 3.1 URL and set Authentication to <strong>API Key (Bearer)</strong> with your token below.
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
        </div>
      )}

      {activePlatform === 'rest' && (
        <div style={{ display: 'grid', gap: 8 }}>
          {[
            { key: 'manifest', label: 'AI Manifest', val: manifestUrl },
            { key: 'openapi', label: 'OpenAPI 3.1 Spec', val: openApiUrl },
            { key: 'catalog', label: 'Block & DSL Catalog (41 types)', val: catalogUrl },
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
                Copy
              </button>
            </div>
          ))}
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

      {/* Personal AI Access Tokens */}
      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 }}>
          <KeyRound size={14} /> Personal AI Access Tokens
        </div>

        <form onSubmit={handleCreateToken} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            aria-label="AI token label"
            className="doc-field-box"
            style={{ flex: '1 1 220px', maxWidth: 320 }}
            placeholder="Token label (e.g. Gemini CLI, ChatGPT)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={80}
          />
          <button type="submit" className="btn btn-primary btn-xs">
            <Plus size={12} /> Generate token
          </button>
        </form>

        {error && (
          <div style={{ fontSize: 12.5, color: 'var(--danger, #b91c1c)' }}>{error}</div>
        )}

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
            No active AI tokens yet. Tokens are stored SHA-256 hashed and can be revoked anytime.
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
                    <td style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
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
