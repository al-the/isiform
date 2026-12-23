import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  PanelLeft,
  Plus,
  LogOut,
  LogIn,
  ExternalLink,
  Trash2,
  Lock,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
  getStandaloneBrowserUrl,
  isEmbeddedIframe,
} from './firebase.js';
import {
  createShortId,
  extractFormTitle,
  normalizeBlockStream,
  reconcileQuestions,
} from '../shared/engine.js';
import {
  createStarterShowcaseTemplate,
  DEFAULT_FORM_SETTINGS,
  TEMPLATE_GALLERY,
} from '../shared/templates.js';
import BlockStreamEditor from './components/BlockStreamEditor.jsx';
import RespondentRuntime from './components/RespondentRuntime.jsx';
import {
  SubmissionsPanel,
  SharePanel,
  SettingsAndWebhooksPanel,
} from './components/SubmissionsAndIntegrations.jsx';

function parseSafe(str, fallback) {
  if (!str || typeof str !== 'string') return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

// Public FormSG-style Non-PII Submission Receipt & Workflow Status Tracker (/track/:submissionId)
function PublicStatusTrackerRoute({ submissionId }) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [record, setRecord] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadStatus() {
      try {
        const resp = await fetch(`/api/public/track/${encodeURIComponent(submissionId)}`);
        const data = await resp.json();
        if (!resp.ok) throw new Error(data?.error || 'Reference not found.');
        if (active) setRecord(data);
      } catch (err) {
        if (active) setErrorMsg(err?.message || 'Unable to check status.');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadStatus();
    return () => {
      active = false;
    };
  }, [submissionId]);

  return (
    <main className="tally-page">
      {loading ? (
        <p style={{ color: 'var(--fg-muted)' }}>Checking reference...</p>
      ) : errorMsg || !record ? (
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em', margin: '0 0 8px' }}>
            Reference unavailable
          </h1>
          <p style={{ color: 'var(--fg-secondary)' }}>{errorMsg}</p>
        </div>
      ) : (
        <div>
          <span className={`pill-status ${record.workflowStatus === 'Approved' ? 'live' : ''}`}>
            {record.workflowStatus}
          </span>
          <h1 style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em', margin: '12px 0 6px' }}>
            {record.formTitle}
          </h1>
          <div className="receipt-box">
            <div style={{ fontSize: 13.5, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div>
                <span style={{ color: 'var(--fg-muted)' }}>Reference ID: </span>
                <code style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                  {record.submissionId}
                </code>
              </div>
              <div>
                <span style={{ color: 'var(--fg-muted)' }}>Current status: </span>
                <strong>{record.workflowStatus}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--fg-muted)' }}>Submitted: </span>
                <span>{new Date(record.submittedAt).toLocaleString()}</span>
              </div>
              <div>
                <span style={{ color: 'var(--fg-muted)' }}>Last updated: </span>
                <span>{new Date(record.updatedAt).toLocaleString()}</span>
              </div>
              {record.statusNote && (
                <div>
                  <span style={{ color: 'var(--fg-muted)' }}>Reviewer note: </span>
                  <span>{record.statusNote}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function PublicRespondentRoute({ formId }) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [publicForm, setPublicForm] = useState(null);

  const queryParams = useMemo(() => {
    const out = {};
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      for (const [k, v] of sp.entries()) out[k] = v;
    }
    return out;
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchPublished() {
      setLoading(true);
      setErrorMsg('');
      try {
        const resp = await fetch(`/api/public/forms/${encodeURIComponent(formId)}`);
        const data = await resp.json();
        if (!resp.ok) throw new Error(data?.error || 'Published form unavailable.');
        if (active) {
          setPublicForm(data);
          document.title = `${data.title || 'Form'} — isiform`;
        }
      } catch (err) {
        if (active) setErrorMsg(err?.message || 'Unable to load form.');
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchPublished();
    return () => {
      active = false;
    };
  }, [formId]);

  const handleSubmitLiveResponse = async (bodyPayload) => {
    const resp = await fetch(`/api/public/forms/${encodeURIComponent(formId)}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || 'Submission rejected.');
    return data;
  };

  if (loading) {
    return (
      <main className="tally-page">
        <p style={{ color: 'var(--fg-muted)' }}>Loading...</p>
      </main>
    );
  }

  if (errorMsg || !publicForm) {
    return (
      <main className="tally-page">
        <h1 style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em', margin: '0 0 8px' }}>
          Form not found
        </h1>
        <p style={{ color: 'var(--fg-secondary)', margin: '0 0 20px' }}>{errorMsg}</p>
        <a href="/" className="btn btn-outline">
          Create a form with isiform
        </a>
      </main>
    );
  }

  if (publicForm.isClosed) {
    return (
      <main className="tally-page">
        <h1 style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em', margin: '0 0 8px' }}>
          {publicForm.title}
        </h1>
        <p style={{ color: 'var(--fg-secondary)' }}>
          {publicForm.closedMessage || 'This form is closed to new responses.'}
        </p>
      </main>
    );
  }

  return (
    <main>
      <RespondentRuntime
        formId={publicForm.id}
        title={publicForm.title}
        blocks={publicForm.blocks}
        questions={publicForm.questions || []}
        settings={publicForm.settings}
        isPreviewMode={false}
        initialQueryParams={queryParams}
        onSubmitLiveResponse={handleSubmitLiveResponse}
      />
    </main>
  );
}

function makeUnsavedWorkingForm(templateBuilder = createStarterShowcaseTemplate) {
  const built = templateBuilder();
  const id = createShortId(6);
  const now = new Date().toISOString();
  return {
    id,
    title: built.title,
    status: 'DRAFT',
    hasDraftBlocks: true,
    isClosed: false,
    blocks: built.blocks,
    publishedBlocks: [],
    questions: built.questions,
    settings: { ...DEFAULT_FORM_SETTINGS, ...(built.settings || {}) },
    submissionCount: 0,
    createdAt: now,
    updatedAt: now,
    publishedAt: '',
    isPersisted: false,
  };
}

export default function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const respondentMatch = pathname.match(/^\/r\/([a-zA-Z0-9_-]+)/);
  if (respondentMatch) return <PublicRespondentRoute formId={respondentMatch[1]} />;

  const trackerMatch = pathname.match(/^\/track\/([a-zA-Z0-9_-]+)/);
  if (trackerMatch) return <PublicStatusTrackerRoute submissionId={trackerMatch[1]} />;

  return <StudioWorkspace />;
}

function StudioWorkspace() {
  const [user, setUser] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [standalonePromptUrl, setStandalonePromptUrl] = useState(
    isEmbeddedIframe() ? getStandaloneBrowserUrl() : ''
  );
  const [toastMsg, setToastMsg] = useState('');

  const [cloudForms, setCloudForms] = useState([]);
  const [cloudSubmissions, setCloudSubmissions] = useState([]);
  const [cloudWebhooks, setCloudWebhooks] = useState([]);

  const [workingForm, setWorkingForm] = useState(() => makeUnsavedWorkingForm());
  const [activeTab, setActiveTab] = useState('editor'); // 'editor' | 'preview' | 'submissions' | 'share' | 'settings' | 'templates'
  const [busyAction, setBusyAction] = useState('');

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 3200);
  };

  useEffect(() => {
    let unsubForms = null;
    let unsubSubs = null;
    let unsubWebhooks = null;

    const cleanup = () => {
      unsubForms?.();
      unsubSubs?.();
      unsubWebhooks?.();
      unsubForms = null;
      unsubSubs = null;
      unsubWebhooks = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      cleanup();
      setUser(currentUser);

      if (!currentUser) {
        setCloudForms([]);
        setCloudSubmissions([]);
        setCloudWebhooks([]);
        return;
      }

      unsubForms = onSnapshot(
        query(collection(db, 'forms'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          setCloudForms(
            snap.docs
              .map((d) => d.data())
              .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'forms')
      );

      unsubSubs = onSnapshot(
        query(collection(db, 'submissions'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          setCloudSubmissions(
            snap.docs
              .map((d) => d.data())
              .sort((a, b) =>
                String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
              )
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'submissions')
      );

      unsubWebhooks = onSnapshot(
        query(collection(db, 'webhooks'), where('ownerId', '==', currentUser.uid)),
        (snap) => setCloudWebhooks(snap.docs.map((d) => d.data())),
        (err) => handleFirestoreError(err, OperationType.LIST, 'webhooks')
      );
    });

    return () => {
      cleanup();
      unsubAuth();
    };
  }, []);

  const ensureSignedInUser = async () => {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGoogle();
    if (res.needsStandaloneWindow) {
      setStandalonePromptUrl(res.standaloneUrl || getStandaloneBrowserUrl());
      showToast('Open in a full browser tab to sign in with Google.');
      return null;
    }
    return res.user;
  };

  const selectCloudForm = (docData) => {
    const draftBlocks = normalizeBlockStream(parseSafe(docData.draftBlocksJson, []));
    const pubBlocks = parseSafe(docData.publishedBlocksJson, []);
    const questions = parseSafe(docData.questionsJson, reconcileQuestions(draftBlocks));
    const settings = { ...DEFAULT_FORM_SETTINGS, ...parseSafe(docData.settingsJson, {}) };
    setWorkingForm({
      id: docData.id,
      title: docData.title || extractFormTitle(draftBlocks),
      status: docData.status || 'DRAFT',
      hasDraftBlocks: Boolean(docData.hasDraftBlocks),
      isClosed: Boolean(docData.isClosed),
      blocks: draftBlocks,
      publishedBlocks: pubBlocks,
      questions,
      settings,
      submissionCount: Number(docData.submissionCount || 0),
      createdAt: docData.createdAt,
      updatedAt: docData.updatedAt,
      publishedAt: docData.publishedAt || '',
      isPersisted: true,
    });
    setDrawerOpen(false);
  };

  const handleBlocksChange = (nextBlocks) => {
    const nextTitle = extractFormTitle(nextBlocks);
    const nextQuestions = reconcileQuestions(nextBlocks, workingForm.questions);
    setWorkingForm((prev) => ({
      ...prev,
      title: nextTitle,
      blocks: nextBlocks,
      questions: nextQuestions,
      hasDraftBlocks: true,
    }));
  };

  const persistDraftDocument = async (signedInUser, normalized, reconciled, title) => {
    const now = new Date().toISOString();
    const formDocRef = doc(db, 'forms', workingForm.id);
    const alreadyExists =
      Boolean(workingForm.isPersisted) || cloudForms.some((f) => f.id === workingForm.id);

    if (alreadyExists) {
      try {
        await updateDoc(formDocRef, {
          title: title.slice(0, 300),
          hasDraftBlocks: true,
          isClosed: Boolean(workingForm.isClosed),
          draftBlocksJson: JSON.stringify(normalized),
          questionsJson: JSON.stringify(reconciled),
          settingsJson: JSON.stringify(workingForm.settings || DEFAULT_FORM_SETTINGS),
          updatedAt: now,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `forms/${workingForm.id}`);
      }
    } else {
      const createPayload = {
        id: workingForm.id,
        ownerId: signedInUser.uid,
        title: title.slice(0, 300),
        status: 'DRAFT',
        hasDraftBlocks: true,
        isClosed: Boolean(workingForm.isClosed),
        draftBlocksJson: JSON.stringify(normalized),
        publishedBlocksJson: '[]',
        questionsJson: JSON.stringify(reconciled),
        settingsJson: JSON.stringify(workingForm.settings || DEFAULT_FORM_SETTINGS),
        submissionCount: 0,
        createdAt: now,
        updatedAt: now,
        publishedAt: '',
      };
      try {
        await setDoc(formDocRef, createPayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `forms/${workingForm.id}`);
      }
    }
    return now;
  };

  const handleSaveDraft = async () => {
    setBusyAction('save');
    try {
      const signedInUser = await ensureSignedInUser();
      if (!signedInUser) return null;
      const normalized = normalizeBlockStream(workingForm.blocks);
      const reconciled = reconcileQuestions(normalized, workingForm.questions);
      const title = extractFormTitle(normalized);
      const now = await persistDraftDocument(signedInUser, normalized, reconciled, title);
      setWorkingForm((prev) => ({
        ...prev,
        title,
        blocks: normalized,
        questions: reconciled,
        hasDraftBlocks: true,
        updatedAt: now,
        isPersisted: true,
      }));
      showToast('Draft saved');
      return signedInUser;
    } finally {
      setBusyAction('');
    }
  };

  const handlePublishForm = async () => {
    setBusyAction('publish');
    try {
      const signedInUser = await ensureSignedInUser();
      if (!signedInUser) return;
      const normalized = normalizeBlockStream(workingForm.blocks);
      const reconciled = reconcileQuestions(normalized, workingForm.questions);
      const title = extractFormTitle(normalized);
      await persistDraftDocument(signedInUser, normalized, reconciled, title);

      const idToken = await signedInUser.getIdToken();
      const resp = await fetch(`/api/forms/${encodeURIComponent(workingForm.id)}/publish`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ blocks: normalized }),
      });
      const result = await resp.json();
      if (!resp.ok) throw new Error(result?.error || 'Publish failed.');

      setWorkingForm((prev) => ({
        ...prev,
        title: result.title,
        status: 'PUBLISHED',
        hasDraftBlocks: false,
        blocks: normalized,
        publishedBlocks: normalized,
        questions: result.questions || reconciled,
        publishedAt: result.publishedAt,
        updatedAt: result.publishedAt,
        isPersisted: true,
      }));
      showToast('Published');
    } catch (err) {
      showToast(err?.message || 'Unable to publish.');
    } finally {
      setBusyAction('');
    }
  };

  const handleDeleteForm = async (targetFormId) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'forms', targetFormId));
      if (workingForm.id === targetFormId) setWorkingForm(makeUnsavedWorkingForm());
      showToast('Deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `forms/${targetFormId}`);
    }
  };

  const handleUpdateSettings = async (patch) => {
    const merged = { ...workingForm.settings, ...patch };
    setWorkingForm((prev) => ({ ...prev, settings: merged }));
    const exists =
      Boolean(workingForm.isPersisted) || cloudForms.some((f) => f.id === workingForm.id);
    if (exists && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'forms', workingForm.id), {
          settingsJson: JSON.stringify(merged),
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `forms/${workingForm.id}`);
      }
    }
  };

  const handleToggleClosed = async (closedBool) => {
    setWorkingForm((prev) => ({ ...prev, isClosed: closedBool }));
    const exists =
      Boolean(workingForm.isPersisted) || cloudForms.some((f) => f.id === workingForm.id);
    if (exists && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'forms', workingForm.id), {
          isClosed: closedBool,
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `forms/${workingForm.id}`);
      }
    }
  };

  const handleUpdateWorkflowStatus = async (submissionId, workflowStatus) => {
    const signedInUser = await ensureSignedInUser();
    if (!signedInUser) return;
    const token = await signedInUser.getIdToken();
    const resp = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ workflowStatus }),
    });
    if (resp.ok) showToast(`Status updated to ${workflowStatus}`);
  };

  const handleCreateWebhook = async ({ url, description, signingLabel }) => {
    const signedInUser = await ensureSignedInUser();
    if (!signedInUser) return;
    if (!workingForm.isPersisted && !cloudForms.some((f) => f.id === workingForm.id)) {
      await handleSaveDraft();
    }
    const id = `wh_${createShortId(10)}`;
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'webhooks', id), {
        id,
        formId: workingForm.id,
        ownerId: signedInUser.uid,
        url,
        description,
        signingLabel,
        isActive: true,
        deliveryCount: 0,
        lastDeliveryStatus: 'idle',
        lastDeliveryCode: 0,
        lastDeliveredAt: '',
        createdAt: now,
        updatedAt: now,
      });
      showToast('Webhook added');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `webhooks/${id}`);
    }
  };

  const handleToggleWebhook = async (whId, isActive) => {
    try {
      await updateDoc(doc(db, 'webhooks', whId), {
        isActive,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `webhooks/${whId}`);
    }
  };

  const handleDeleteWebhook = async (whId) => {
    try {
      await deleteDoc(doc(db, 'webhooks', whId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `webhooks/${whId}`);
    }
  };

  const handleTestWebhook = async (whId) => {
    const signedInUser = await ensureSignedInUser();
    if (!signedInUser) throw new Error('Sign in required.');
    const token = await signedInUser.getIdToken();
    const resp = await fetch(`/api/webhooks/${encodeURIComponent(whId)}/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || 'Webhook test failed.');
    return data;
  };

  const handleDeleteSubmission = async (subId) => {
    try {
      await deleteDoc(doc(db, 'submissions', subId));
      showToast('Response deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `submissions/${subId}`);
    }
  };

  const formSubmissions = useMemo(
    () => cloudSubmissions.filter((s) => s.formId === workingForm.id),
    [cloudSubmissions, workingForm.id]
  );

  const formWebhooks = useMemo(
    () => cloudWebhooks.filter((w) => w.formId === workingForm.id),
    [cloudWebhooks, workingForm.id]
  );

  const isPersistedInList = cloudForms.some((f) => f.id === workingForm.id);

  return (
    <div>
      {/* Minimalist 48px Tally Top Header */}
      <header className="tally-topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-btn"
            title="Workspace forms"
            aria-label="Open workspace forms drawer"
            onClick={() => setDrawerOpen(true)}
          >
            <PanelLeft size={16} />
          </button>

          <a href="/" className="brand-btn">
            <span className="brand-dot">i</span>
            <span>isiform</span>
          </a>

          <span className="breadcrumb-sep">/</span>
          <span className="breadcrumb-title">{workingForm.title || 'Untitled'}</span>

          {workingForm.status === 'PUBLISHED' && !workingForm.hasDraftBlocks ? (
            <span className="pill-status live">Published</span>
          ) : (
            <span className="pill-status">Draft</span>
          )}

          {workingForm.settings?.e2eeEnabled && (
            <span className="pill-status e2ee" title="End-to-End Encrypted Storage Mode">
              <Lock size={10} /> E2EE
            </span>
          )}
        </div>

        <div className="topbar-right">
          {toastMsg && (
            <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-secondary)', marginRight: 6 }}>
              {toastMsg}
            </span>
          )}

          <nav style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }} aria-label="Editor navigation">
            <button
              type="button"
              id="tab-editor"
              className={`nav-link ${activeTab === 'editor' ? 'active' : ''}`}
              onClick={() => setActiveTab('editor')}
            >
              Build
            </button>
            <button
              type="button"
              id="tab-preview"
              className={`nav-link ${activeTab === 'preview' ? 'active' : ''}`}
              onClick={() => setActiveTab('preview')}
            >
              Preview
            </button>
            <button
              type="button"
              id="tab-submissions"
              className={`nav-link ${activeTab === 'submissions' ? 'active' : ''}`}
              onClick={() => setActiveTab('submissions')}
            >
              Responses{formSubmissions.length > 0 ? ` (${formSubmissions.length})` : ''}
            </button>
            <button
              type="button"
              id="tab-share"
              className={`nav-link ${activeTab === 'share' ? 'active' : ''}`}
              onClick={() => setActiveTab('share')}
            >
              Share
            </button>
            <button
              type="button"
              id="tab-settings"
              className={`nav-link ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              Settings
            </button>
            <button
              type="button"
              id="tab-templates"
              className={`nav-link ${activeTab === 'templates' ? 'active' : ''}`}
              onClick={() => setActiveTab('templates')}
            >
              Templates
            </button>
          </nav>

          <span className="topbar-divider" />

          {workingForm.status === 'PUBLISHED' && isPersistedInList && (
            <a
              href={`/r/${workingForm.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn"
              title="Open live form"
            >
              <ExternalLink size={14} />
            </a>
          )}

          <button
            type="button"
            id="btn-save-draft"
            className="btn btn-ghost"
            disabled={busyAction !== ''}
            onClick={handleSaveDraft}
          >
            {busyAction === 'save' ? 'Saving...' : 'Save'}
          </button>

          <button
            type="button"
            id="btn-publish-form"
            className="btn btn-primary"
            disabled={busyAction !== ''}
            onClick={handlePublishForm}
          >
            {busyAction === 'publish' ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </header>

      {/* Embedded Webview Sign-In Helper (only when running inside an iframe preview) */}
      {standalonePromptUrl && !user && (
        <div
          style={{
            padding: '8px 18px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-subtle)',
            fontSize: 12.5,
            display: 'flex',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          <span style={{ color: 'var(--fg-secondary)' }}>
            To save or publish with Google Sign-In:
          </span>
          <a
            href={standalonePromptUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--fg)', fontWeight: 600 }}
          >
            Open in Browser to Sign In
          </a>
        </div>
      )}

      {/* Slide-Over Workspace Drawer (Hidden by default so canvas is 100% clean white!) */}
      {drawerOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />
          <aside className="workspace-drawer" aria-label="Workspace forms">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>Workspace</span>
              <div style={{ display: 'inline-flex', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => {
                    setWorkingForm(makeUnsavedWorkingForm(TEMPLATE_GALLERY[0].build));
                    setActiveTab('editor');
                    setDrawerOpen(false);
                  }}
                >
                  <Plus size={12} /> Blank
                </button>
                <button type="button" className="icon-btn" onClick={() => setDrawerOpen(false)}>
                  <X size={15} />
                </button>
              </div>
            </div>

            <p className="drawer-section-label">My Forms</p>
            <div className="drawer-form-list">
              {!isPersistedInList && (
                <button
                  type="button"
                  className="drawer-form-item active"
                  onClick={() => {
                    setActiveTab('editor');
                    setDrawerOpen(false);
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {workingForm.title || 'Untitled'}
                  </span>
                  <span className="pill-status">Draft</span>
                </button>
              )}

              {cloudForms.map((f) => (
                <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <button
                    type="button"
                    className={`drawer-form-item ${workingForm.id === f.id ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => {
                      selectCloudForm(f);
                      setActiveTab('editor');
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {f.title || 'Untitled'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="gutter-icon danger"
                    title="Delete form"
                    onClick={() => handleDeleteForm(f.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
              {user ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {user.email || user.displayName}
                  </span>
                  <button type="button" className="icon-btn" title="Sign out" onClick={signOutUser}>
                    <LogOut size={14} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ width: '100%' }}
                  onClick={ensureSignedInUser}
                >
                  <LogIn size={14} /> Sign in with Google
                </button>
              )}
            </div>
          </aside>
        </>
      )}

      {/* Main Pure White Viewport */}
      <main>
        {activeTab === 'editor' && (
          <BlockStreamEditor
            blocks={workingForm.blocks}
            e2eeEnabled={Boolean(workingForm.settings?.e2eeEnabled)}
            onChangeBlocks={handleBlocksChange}
            onOpenEncryptionSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'preview' && (
          <RespondentRuntime
            formId={workingForm.id}
            title={workingForm.title}
            blocks={workingForm.blocks}
            questions={workingForm.questions}
            settings={workingForm.settings}
            isPreviewMode
          />
        )}

        {activeTab === 'submissions' && (
          <SubmissionsPanel
            form={workingForm}
            questions={workingForm.questions}
            submissions={formSubmissions}
            onDeleteSubmission={handleDeleteSubmission}
            onUpdateWorkflowStatus={handleUpdateWorkflowStatus}
          />
        )}

        {activeTab === 'share' && (
          <SharePanel
            form={workingForm}
            questions={workingForm.questions}
            isSavedToCloud={isPersistedInList}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsAndWebhooksPanel
            form={workingForm}
            settings={workingForm.settings}
            questions={workingForm.questions}
            webhooks={formWebhooks}
            onUpdateSettings={handleUpdateSettings}
            onToggleClosed={handleToggleClosed}
            onCreateWebhook={handleCreateWebhook}
            onToggleWebhook={handleToggleWebhook}
            onDeleteWebhook={handleDeleteWebhook}
            onTestWebhook={handleTestWebhook}
          />
        )}

        {activeTab === 'templates' && (
          <div className="clean-view">
            <div className="clean-section">
              <div>
                <h1 style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.025em', margin: '0 0 4px' }}>
                  Templates
                </h1>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fg-muted)' }}>
                  Minimalist document templates ready to customize.
                </p>
              </div>
              <div className="template-list">
                {TEMPLATE_GALLERY.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="template-card"
                    onClick={() => {
                      setWorkingForm(makeUnsavedWorkingForm(tpl.build));
                      setActiveTab('editor');
                      showToast(`Loaded ${tpl.name}`);
                    }}
                  >
                    <div>
                      <span className="pill-status" style={{ marginBottom: 10 }}>
                        {tpl.category}
                      </span>
                      <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
                        {tpl.name}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--fg-muted)' }}>{tpl.summary}</div>
                    </div>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>Use template →</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
