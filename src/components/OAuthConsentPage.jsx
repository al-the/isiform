import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Lock, ShieldCheck, LogIn, LogOut, AlertCircle, Check } from 'lucide-react';
import { auth, ensureFirebaseReady, signInWithGoogle, signOutUser } from '../firebase.js';

export default function OAuthConsentPage() {
  const [user, setUser] = useState(() => auth?.currentUser || null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingContext, setLoadingContext] = useState(true);
  const [context, setContext] = useState(null);
  const [selectedScopes, setSelectedScopes] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState('');

  const oauthParams = useMemo(() => {
    if (typeof window === 'undefined') return {};
    const sp = new URLSearchParams(window.location.search);
    return {
      response_type: sp.get('response_type') || '',
      client_id: sp.get('client_id') || '',
      redirect_uri: sp.get('redirect_uri') || '',
      scope: sp.get('scope') || '',
      state: sp.get('state') || '',
      code_challenge: sp.get('code_challenge') || '',
      code_challenge_method: sp.get('code_challenge_method') || '',
      resource: sp.get('resource') || '',
    };
  }, []);

  useEffect(() => {
    document.title = 'Authorize AI Assistant — isiform';
    let cancelled = false;
    let unsub = null;

    ensureFirebaseReady().then(({ auth: activeAuth }) => {
      if (cancelled) return;
      if (!activeAuth) {
        setAuthReady(true);
        return;
      }
      unsub = onAuthStateChanged(activeAuth, (current) => {
        setUser(current);
        setAuthReady(true);
      });
    });

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);

  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let active = true;
    async function fetchAuthorizeContext() {
      const requestInit = {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(oauthParams),
      };
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          return await fetch('/api/oauth/authorize-context', requestInit);
        } catch (err) {
          lastErr = err;
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 450));
          }
        }
      }
      throw lastErr || new Error('Unable to reach isiform authorization service.');
    }

    async function loadContext() {
      setLoadingContext(true);
      setErrorMsg('');
      try {
        const resp = await fetchAuthorizeContext();
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || 'Invalid OAuth authorization request.');
        }
        if (active) {
          setContext(data);
          setSelectedScopes(Array.isArray(data.scopes) ? data.scopes : []);
        }
      } catch (err) {
        if (active) {
          setErrorMsg(
            err?.message === 'Failed to fetch'
              ? 'Could not reach the authorization service. Check your connection or ad/privacy blocker and try again.'
              : err?.message || 'Unable to validate authorization request.'
          );
        }
      } finally {
        if (active) setLoadingContext(false);
      }
    }
    loadContext();
    return () => {
      active = false;
    };
  }, [oauthParams, retryNonce]);

  const toggleScope = (scopeName) => {
    setSelectedScopes((prev) =>
      prev.includes(scopeName) ? prev.filter((s) => s !== scopeName) : [...prev, scopeName]
    );
  };

  const handleSignIn = async () => {
    setErrorMsg('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(err?.message || 'Sign-in was cancelled or blocked.');
    }
  };

  const handleSwitchAccount = async () => {
    setErrorMsg('');
    try {
      await signOutUser();
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to sign out.');
    }
  };

  const handleDecision = async (decision) => {
    if (!context || !user) return;
    if (decision === 'allow' && selectedScopes.length === 0) {
      setErrorMsg('Select at least one permission to continue, or click Cancel.');
      return;
    }
    setSubmitting(decision);
    setErrorMsg('');
    try {
      let idToken = '';
      try {
        idToken = await user.getIdToken();
      } catch (tokenErr) {
        throw new Error(
          `Could not verify your sign-in session (${tokenErr?.message || 'network error'}). Please click Allow access again.`
        );
      }

      const payload = JSON.stringify({
        decision,
        clientId: context.clientId,
        redirectUri: context.redirectUri,
        state: oauthParams.state,
        codeChallenge: oauthParams.code_challenge,
        codeChallengeMethod: oauthParams.code_challenge_method,
        resource: context.resource,
        scopes: selectedScopes,
      });

      const requestInit = {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: payload,
      };

      let resp = null;
      let lastNetworkErr = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          resp = await fetch('/api/oauth/approve', requestInit);
          lastNetworkErr = null;
          break;
        } catch (netErr) {
          lastNetworkErr = netErr;
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 400 : 900));
          }
        }
      }

      if (lastNetworkErr || !resp) {
        throw new Error(
          'Network error while sending approval to isiform. Please check your connection or privacy blocker and click Allow access again.'
        );
      }

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.redirectUrl) {
        throw new Error(data.error || 'Unable to complete authorization.');
      }
      let safeRedirectUrl = '';
      try {
        const parsed = new URL(data.redirectUrl);
        const isLoopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLoopback)) {
          safeRedirectUrl = parsed.toString();
        }
      } catch {
        safeRedirectUrl = '';
      }
      if (!safeRedirectUrl) {
        throw new Error('Blocked unsafe OAuth redirect destination.');
      }
      window.location.assign(safeRedirectUrl);
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to complete authorization.');
      setSubmitting('');
    }
  };

  return (
    <div className="zen-shell">
      <main className="zen-main porcelain-stage">
        <div className="doc-page" style={{ maxWidth: 540 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <a
              href="/"
              className="brand-schoolbell"
              style={{ fontSize: 26, color: 'var(--fg)', textDecoration: 'none', lineHeight: 1 }}
            >
              isiform
            </a>
            <span style={{ fontSize: 12.5, color: 'var(--fg-muted)' }}>
              OAuth 2.1 · MCP Connector
            </span>
          </div>

          {loadingContext || !authReady ? (
            <p style={{ color: 'var(--fg-muted)', margin: '12px 0' }}>
              Verifying authorization request...
            </p>
          ) : !context ? (
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--danger)' }}>
                <AlertCircle size={18} />
                <h1 className="page-heading" style={{ fontSize: 20, margin: 0 }}>
                  Authorization request invalid
                </h1>
              </div>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--fg-secondary)', lineHeight: 1.6 }}>
                {errorMsg || 'This connection link is missing required OAuth 2.1 parameters.'}
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setRetryNonce((n) => n + 1)}
                >
                  Try again
                </button>
                <a href="/" className="btn btn-outline">
                  Return to isiform
                </a>
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 18 }}>
              <div>
                <h1 className="page-heading" style={{ fontSize: 22, marginBottom: 6 }}>
                  Authorize {context.clientName}
                </h1>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fg-muted)', lineHeight: 1.55 }}>
                  <span>{context.clientType === 'dynamic' ? 'Unverified dynamic app' : 'Your manual OAuth client'}</span>
                  <span style={{ margin: '0 6px' }}>·</span>
                  <span>Redirects to </span>
                  <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, color: 'var(--fg)' }}>
                    {context.redirectHost}
                  </strong>
                </p>
                {context.clientType === 'dynamic' && (
                  <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--fg-muted)', lineHeight: 1.45 }}>
                    Verify that <code style={{ fontFamily: 'var(--font-mono)' }}>{context.redirectHost}</code> belongs to the AI tool you expect before clicking Allow access.
                  </p>
                )}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  style={{
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--danger-border)',
                    background: 'var(--danger-bg)',
                    color: 'var(--danger)',
                    fontSize: 13,
                  }}
                >
                  {errorMsg}
                </div>
              )}

              {!user ? (
                <div
                  style={{
                    borderTop: '1px solid var(--border)',
                    paddingTop: 18,
                    display: 'grid',
                    gap: 14,
                  }}
                >
                  <p style={{ margin: 0, fontSize: 14, color: 'var(--fg-secondary)', lineHeight: 1.6 }}>
                    Sign in to your <strong>isiform</strong> account to review and approve access for{' '}
                    <strong>{context.clientName}</strong>.
                  </p>
                  <div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleSignIn}
                      style={{ minHeight: 42 }}
                    >
                      <LogIn size={15} /> Sign in with Google
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                      padding: '10px 14px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-subtle)',
                      fontSize: 13,
                    }}
                  >
                    <span>
                      Signed in as <strong>{user.email || user.displayName || 'isiform user'}</strong>
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={handleSwitchAccount}
                      disabled={submitting !== ''}
                    >
                      <LogOut size={12} /> Switch account
                    </button>
                  </div>

                  <div style={{ display: 'grid', gap: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg)' }}>
                      Requested workspace permissions
                    </div>
                    <div style={{ display: 'grid', gap: 8 }}>
                      {(context.scopeDetails || []).map((item) => {
                        const checked = selectedScopes.includes(item.scope);
                        return (
                          <label
                            key={item.scope}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 10,
                              padding: '11px 13px',
                              borderRadius: 'var(--radius-sm)',
                              border: `1px solid ${checked ? 'var(--border-strong)' : 'var(--border)'}`,
                              background: 'var(--bg)',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleScope(item.scope)}
                              disabled={submitting !== ''}
                              style={{ marginTop: 3 }}
                            />
                            <span style={{ display: 'grid', gap: 2 }}>
                              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--fg)' }}>
                                {item.title}{' '}
                                <span
                                  style={{
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: 11.5,
                                    fontWeight: 400,
                                    color: 'var(--fg-muted)',
                                  }}
                                >
                                  ({item.scope})
                                </span>
                              </span>
                              <span style={{ fontSize: 12.5, color: 'var(--fg-muted)', lineHeight: 1.45 }}>
                                {item.description}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 9,
                      fontSize: 12.5,
                      color: 'var(--fg-muted)',
                      lineHeight: 1.5,
                      borderTop: '1px solid var(--border-subtle)',
                      paddingTop: 14,
                    }}
                  >
                    <Lock size={14} style={{ flexShrink: 0, marginTop: 2, color: 'var(--success)' }} />
                    <span>
                      AI connectors can never delete forms, and responses on end-to-end encrypted (E2EE) forms stay zero-knowledge. You can disconnect this anytime in <strong>Settings → AI Assistant</strong>.
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      gap: 10,
                      flexWrap: 'wrap',
                      paddingTop: 4,
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={submitting !== ''}
                      onClick={() => handleDecision('deny')}
                      style={{ minHeight: 42 }}
                    >
                      {submitting === 'deny' ? 'Cancelling...' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={submitting !== '' || selectedScopes.length === 0}
                      onClick={() => handleDecision('allow')}
                      style={{ minHeight: 42 }}
                    >
                      {submitting === 'allow' ? (
                        'Authorizing...'
                      ) : (
                        <>
                          <Check size={15} /> Allow access
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <footer className="published-trademark">
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: 'var(--fg-muted)',
            }}
          >
            <ShieldCheck size={13} /> Secured with PKCE S256 · isiform.dev
          </span>
        </footer>
      </main>
    </div>
  );
}
