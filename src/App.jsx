import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
  ExternalLink,
  Lock,
  PenLine,
  Eye,
  Inbox,
  Share2,
  MoreHorizontal,
  SlidersHorizontal,
  LayoutGrid,
  Save,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import {
  auth,
  db,
  ensureFirebaseReady,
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
  extractFormDescription,
  buildFormShareMeta,
  isTransparentEmbedParams,
  normalizeBlockStream,
  cloneBlocksForDuplicate,
  reconcileQuestions,
} from '../shared/engine.js';
import {
  DEFAULT_FORM_SETTINGS,
  TEMPLATE_GALLERY,
} from '../shared/templates.js';
import BlockStreamEditor from './components/BlockStreamEditor.jsx';
import RespondentRuntime from './components/RespondentRuntime.jsx';
import LandingPage from './components/LandingPage.jsx';
import RoadmapPage from './components/RoadmapPage.jsx';
import CybersecurityPage from './components/CybersecurityPage.jsx';
import OAuthConsentPage from './components/OAuthConsentPage.jsx';
import WorkspaceSidebar from './components/WorkspaceSidebar.jsx';
import PetitionCounterBar from './components/PetitionCounterBar.jsx';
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

function setMetaTag(attr, key, content) {
  if (typeof document === 'undefined') return;
  let tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function setRobotsMeta(content) {
  setMetaTag('name', 'robots', content);
}

// Public Non-PII Submission Receipt & Workflow Status Tracker (/track/:submissionId)
function PublicStatusTrackerRoute({ submissionId }) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [record, setRecord] = useState(null);

  useEffect(() => {
    document.title = 'Submission status — isiform';
    setRobotsMeta('noindex, nofollow');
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
    <div className="zen-shell">
      <main className="zen-main porcelain-stage">
        <div className="doc-page">
          {loading ? (
            <p style={{ color: 'var(--fg-muted)', margin: 0 }}>Checking reference...</p>
          ) : errorMsg || !record ? (
            <div>
              <h1 className="page-heading" style={{ marginBottom: 8 }}>
                Reference unavailable
              </h1>
              <p style={{ color: 'var(--fg-secondary)', margin: 0 }}>{errorMsg}</p>
            </div>
          ) : (
            <div>
              <div className="meta-inline-list" style={{ marginBottom: 12 }}>
                <span
                  className={`inline-status ${record.workflowStatus === 'Approved' ? 'live' : ''}`}
                >
                  {record.workflowStatus === 'Approved' && <CheckCircle2 size={14} />}
                  {record.workflowStatus}
                </span>
                <span className="meta-sep">·</span>
                <span>Submission status</span>
              </div>
              <h1 className="page-heading" style={{ marginBottom: 6 }}>
                {record.formTitle}
              </h1>
              <div className="receipt-box">
                <div style={{ fontSize: 13.5, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <span style={{ color: 'var(--fg-muted)' }}>Reference ID: </span>
                    <code
                      className="tabular-nums"
                      style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}
                    >
                      {record.submissionId}
                    </code>
                  </div>
                  <div>
                    <span style={{ color: 'var(--fg-muted)' }}>Current status: </span>
                    <strong>{record.workflowStatus}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--fg-muted)' }}>Submitted: </span>
                    <span className="tabular-nums">
                      {new Date(record.submittedAt).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--fg-muted)' }}>Last updated: </span>
                    <span className="tabular-nums">
                      {new Date(record.updatedAt).toLocaleString()}
                    </span>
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
        </div>
        <footer className="published-trademark">
          <a href="/" className="published-trademark-link" aria-label="Powered by isiform">
            <span>Made with</span>
            <span className="brand-schoolbell published-trademark-logo">isiform</span>
          </a>
        </footer>
      </main>
    </div>
  );
}

function PublicRespondentRoute({ formId }) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [publicForm, setPublicForm] = useState(null);
  const [liveSubmissionCount, setLiveSubmissionCount] = useState(0);

  const queryParams = useMemo(() => {
    const out = {};
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      for (const [k, v] of sp.entries()) out[k] = v;
    }
    return out;
  }, []);

  const isTransparentEmbed = useMemo(() => isTransparentEmbedParams(queryParams), [queryParams]);
  const openLinksInNewTab = useMemo(
    () => isEmbeddedIframe() || isTransparentEmbed,
    [isTransparentEmbed]
  );
  const zenShellClassName = isTransparentEmbed ? 'zen-shell is-transparent-embed' : 'zen-shell';

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.documentElement.classList.toggle('is-transparent-embed', isTransparentEmbed);
    document.body?.classList.toggle('is-transparent-embed', isTransparentEmbed);
    return () => {
      document.documentElement.classList.remove('is-transparent-embed');
      document.body?.classList.remove('is-transparent-embed');
    };
  }, [isTransparentEmbed]);

  useEffect(() => {
    setRobotsMeta('noindex, follow');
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
          setLiveSubmissionCount(Number(data.submissionCount || 0));
          const description =
            typeof data.description === 'string' && data.description.trim()
              ? data.description.trim()
              : extractFormDescription(data.blocks);
          const meta = buildFormShareMeta({
            formId: data.id || formId,
            title: data.title || extractFormTitle(data.blocks),
            description,
            origin: typeof window !== 'undefined' ? window.location.origin : 'https://isiform.dev',
          });
          document.title = meta.pageTitle;
          setMetaTag('name', 'description', meta.description);
          setMetaTag('property', 'og:site_name', meta.siteName);
          setMetaTag('property', 'og:title', meta.title);
          setMetaTag('property', 'og:description', meta.description);
          setMetaTag('property', 'og:url', meta.url);
          setMetaTag('property', 'og:image', meta.imageUrl);
          setMetaTag('name', 'twitter:title', meta.title);
          setMetaTag('name', 'twitter:description', meta.description);
          setMetaTag('name', 'twitter:image', meta.imageUrl);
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

  const petitionModeActive = Boolean(publicForm?.settings?.petitionModeEnabled);

  // Live petition count polling (visibility-aware so background tabs do not poll)
  useEffect(() => {
    if (!petitionModeActive || !formId) return undefined;
    let active = true;
    let inFlight = false;

    const refreshPetitionCount = async () => {
      if (!active || inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      inFlight = true;
      try {
        const resp = await fetch(`/api/public/forms/${encodeURIComponent(formId)}/petition`, {
          cache: 'no-store',
        });
        if (!resp.ok) return;
        const data = await resp.json();
        if (!active) return;
        if (typeof data?.submissionCount === 'number' && Number.isFinite(data.submissionCount)) {
          setLiveSubmissionCount(Math.max(0, Math.floor(data.submissionCount)));
        }
        if (typeof data?.petitionGoal === 'number' || typeof data?.petitionLabel === 'string') {
          setPublicForm((prev) => {
            if (!prev) return prev;
            const nextGoal =
              typeof data.petitionGoal === 'number'
                ? data.petitionGoal
                : prev.settings?.petitionGoal;
            const nextLabel =
              typeof data.petitionLabel === 'string'
                ? data.petitionLabel
                : prev.settings?.petitionLabel;
            if (
              prev.settings?.petitionGoal === nextGoal &&
              prev.settings?.petitionLabel === nextLabel
            ) {
              return prev;
            }
            return {
              ...prev,
              settings: {
                ...prev.settings,
                petitionGoal: nextGoal,
                petitionLabel: nextLabel,
              },
            };
          });
        }
      } catch {
        // Silently ignore transient polling network errors
      } finally {
        inFlight = false;
      }
    };

    const intervalId = setInterval(refreshPetitionCount, 6000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshPetitionCount();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      active = false;
      clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [formId, petitionModeActive]);

  const handleSubmitLiveResponse = async (bodyPayload) => {
    const resp = await fetch(`/api/public/forms/${encodeURIComponent(formId)}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || 'Submission rejected.');
    if (typeof data?.submissionCount === 'number' && Number.isFinite(data.submissionCount)) {
      setLiveSubmissionCount(Math.max(0, Math.floor(data.submissionCount)));
    } else if (petitionModeActive) {
      setLiveSubmissionCount((prev) => prev + 1);
    }
    return data;
  };

  if (loading) {
    return (
      <div className={zenShellClassName}>
        <main className="zen-main porcelain-stage">
          <div className="doc-page">
            <p style={{ color: 'var(--fg-muted)', margin: 0 }}>Loading form...</p>
          </div>
        </main>
      </div>
    );
  }

  if (errorMsg || !publicForm) {
    return (
      <div className={zenShellClassName}>
        <main className="zen-main porcelain-stage">
          <div className="doc-page">
            <h1 className="page-heading" style={{ marginBottom: 10 }}>
              Form not found
            </h1>
            <p style={{ color: 'var(--fg-secondary)', margin: '0 0 24px' }}>{errorMsg}</p>
            <a
              href="/"
              className="btn btn-outline"
              target={openLinksInNewTab ? '_blank' : undefined}
              rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
            >
              Create a form with isiform
            </a>
          </div>
          <footer className="published-trademark">
            <a
              href="/"
              className="published-trademark-link"
              target={openLinksInNewTab ? '_blank' : undefined}
              rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
              aria-label="Powered by isiform"
            >
              <span>Made with</span>
              <span className="brand-schoolbell published-trademark-logo">isiform</span>
            </a>
          </footer>
        </main>
      </div>
    );
  }

  if (publicForm.isClosed) {
    return (
      <div className={zenShellClassName}>
        <main className="zen-main porcelain-stage">
          {petitionModeActive && (
            <PetitionCounterBar
              count={liveSubmissionCount}
              settings={publicForm.settings}
              isClosed
              isOutsideForm
            />
          )}
          <div className="doc-page">
            <h1 className="page-heading" style={{ marginBottom: 10 }}>
              {publicForm.title}
            </h1>
            <p style={{ color: 'var(--fg-secondary)', margin: 0 }}>
              {publicForm.closedMessage || 'This form is currently suspended and not accepting responses.'}
            </p>
          </div>
          <footer className="published-trademark">
            <a
              href="/"
              className="published-trademark-link"
              target={openLinksInNewTab ? '_blank' : undefined}
              rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
              aria-label="Powered by isiform"
            >
              <span>Made with</span>
              <span className="brand-schoolbell published-trademark-logo">isiform</span>
            </a>
          </footer>
        </main>
      </div>
    );
  }

  return (
    <div className={zenShellClassName}>
      <main className="zen-main">
        <RespondentRuntime
          formId={publicForm.id}
          title={publicForm.title}
          blocks={publicForm.blocks}
          questions={publicForm.questions || []}
          settings={publicForm.settings}
          submissionCount={liveSubmissionCount}
          isPreviewMode={false}
          isTransparentEmbed={isTransparentEmbed}
          initialQueryParams={queryParams}
          onSubmitLiveResponse={handleSubmitLiveResponse}
        />
      </main>
    </div>
  );
}

const LOCAL_WORKSPACES_KEY = 'isiform_local_workspaces_v1';
const ACTIVE_WORKSPACE_KEY = 'isiform_active_workspace_v1';
const DEFAULT_LOCAL_WORKSPACES = [{ id: 'ws_personal', name: 'Personal' }];

function loadLocalWorkspaces() {
  if (typeof window === 'undefined') return DEFAULT_LOCAL_WORKSPACES;
  try {
    const raw = window.localStorage.getItem(LOCAL_WORKSPACES_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.length > 0) {
      const valid = parsed
        .filter((w) => w && typeof w.id === 'string' && typeof w.name === 'string' && w.name.trim())
        .map((w) => ({ id: w.id, name: w.name.trim().slice(0, 80) }));
      if (valid.length > 0) return valid;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LOCAL_WORKSPACES;
}

function loadSavedActiveWorkspaceId() {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(ACTIVE_WORKSPACE_KEY) || '';
  } catch {
    return '';
  }
}

function makeUnsavedWorkingForm(templateBuilder = TEMPLATE_GALLERY[0].build, workspaceId = '') {
  const built = templateBuilder();
  const id = createShortId(6);
  const now = new Date().toISOString();
  return {
    id,
    workspaceId: workspaceId || '',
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
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [startInEditor, setStartInEditor] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((nextPath, { openEditor = false } = {}) => {
    setStartInEditor(openEditor);
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  const respondentMatch = pathname.match(/^\/r\/([a-zA-Z0-9_-]+)/);
  if (respondentMatch) return <PublicRespondentRoute formId={respondentMatch[1]} />;

  const trackerMatch = pathname.match(/^\/track\/([a-zA-Z0-9_-]+)/);
  if (trackerMatch) return <PublicStatusTrackerRoute submissionId={trackerMatch[1]} />;

  if (/^\/oauth\/authorize\/?$/i.test(pathname)) {
    return <OAuthConsentPage />;
  }

  if (/^\/(?:roadmap|timeline|changelog)\/?$/i.test(pathname)) {
    return (
      <RoadmapPage
        onNavigateHome={() => navigateTo('/', { openEditor: false })}
        onStartDraft={() => navigateTo('/', { openEditor: true })}
      />
    );
  }

  const cyberDetailMatch = pathname.match(/^\/cybersecurity\/([a-zA-Z0-9_-]+)\/?$/i);
  if (cyberDetailMatch || /^\/cybersecurity\/?$/i.test(pathname)) {
    return (
      <CybersecurityPage
        reportSlug={cyberDetailMatch ? cyberDetailMatch[1] : ''}
        onNavigateHome={() => navigateTo('/', { openEditor: false })}
        onStartDraft={() => navigateTo('/', { openEditor: true })}
        onNavigatePath={(next) => navigateTo(next, { openEditor: false })}
      />
    );
  }

  return (
    <StudioWorkspace
      initialOpenEditor={startInEditor}
      onOpenRoadmap={() => navigateTo('/roadmap')}
    />
  );
}

function StudioWorkspace({ initialOpenEditor = false, onOpenRoadmap }) {
  const [showLanding, setShowLanding] = useState(!initialOpenEditor);
  const [user, setUser] = useState(null);
  const getIdToken = useCallback(async () => {
    if (!user) return null;
    return user.getIdToken();
  }, [user]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [standalonePromptUrl, setStandalonePromptUrl] = useState(
    isEmbeddedIframe() ? getStandaloneBrowserUrl() : ''
  );
  const [toastMsg, setToastMsg] = useState('');

  const [cloudForms, setCloudForms] = useState([]);
  const [cloudWorkspaces, setCloudWorkspaces] = useState([]);
  const [localWorkspaces, setLocalWorkspaces] = useState(() => loadLocalWorkspaces());
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(() => loadSavedActiveWorkspaceId());
  const [cloudSubmissions, setCloudSubmissions] = useState([]);
  const [submissionsHydrated, setSubmissionsHydrated] = useState(false);
  const [cloudWebhooks, setCloudWebhooks] = useState([]);

  const [workingForm, setWorkingForm] = useState(() => makeUnsavedWorkingForm());
  const [activeTab, setActiveTab] = useState('editor'); // 'editor' | 'preview' | 'submissions' | 'share' | 'settings' | 'templates'
  const [settingsSectionRequest, setSettingsSectionRequest] = useState(null);
  const [busyAction, setBusyAction] = useState('');
  const [notificationPermission, setNotificationPermission] = useState(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission || 'default';
  });
  const [browserNotificationsEnabled, setBrowserNotificationsEnabled] = useState(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    try {
      const saved = window.localStorage.getItem('isiform_browser_notifications_v1');
      if (saved === 'off') return false;
      if (saved === 'on') return window.Notification.permission === 'granted';
      return window.Notification.permission === 'granted';
    } catch {
      return window.Notification.permission === 'granted';
    }
  });

  const latestWorkingFormRef = useRef(workingForm);
  latestWorkingFormRef.current = workingForm;
  const cloudFormsRef = useRef(cloudForms);
  cloudFormsRef.current = cloudForms;
  const browserNotificationsEnabledRef = useRef(browserNotificationsEnabled);
  browserNotificationsEnabledRef.current = browserNotificationsEnabled;
  const submissionsHydratedRef = useRef(false);
  const seenSubmissionIdsRef = useRef(new Set());
  const syncedOwnerEmailFormsRef = useRef(new Set());
  const selectCloudFormRef = useRef(null);
  const showToastRef = useRef(null);
  const historyRef = useRef({
    formId: workingForm.id,
    past: [],
    future: [],
    lastInputAt: 0,
    lastBlockUuid: '',
  });

  const workspaces = useMemo(() => {
    if (cloudWorkspaces.length > 0) return cloudWorkspaces;
    return user ? DEFAULT_LOCAL_WORKSPACES : localWorkspaces;
  }, [cloudWorkspaces, localWorkspaces, user]);

  const resolvedActiveWorkspaceId = useMemo(() => {
    if (workspaces.some((w) => w.id === activeWorkspaceId)) return activeWorkspaceId;
    return workspaces[0]?.id || 'ws_personal';
  }, [workspaces, activeWorkspaceId]);

  const persistableActiveWorkspaceId = useMemo(
    () => (cloudWorkspaces.some((w) => w.id === resolvedActiveWorkspaceId) ? resolvedActiveWorkspaceId : ''),
    [cloudWorkspaces, resolvedActiveWorkspaceId]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(LOCAL_WORKSPACES_KEY, JSON.stringify(localWorkspaces));
    } catch {
      // ignore storage errors
    }
  }, [localWorkspaces]);

  useEffect(() => {
    if (typeof window === 'undefined' || !resolvedActiveWorkspaceId) return;
    try {
      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, resolvedActiveWorkspaceId);
    } catch {
      // ignore storage errors
    }
  }, [resolvedActiveWorkspaceId]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setMobileMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 3200);
  };
  showToastRef.current = showToast;

  const handleToggleBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      setBrowserNotificationsEnabled(false);
      showToast('Browser notifications are not supported in this browser.');
      return;
    }

    const currentPerm = window.Notification.permission;
    setNotificationPermission(currentPerm);

    if (browserNotificationsEnabled && currentPerm === 'granted') {
      setBrowserNotificationsEnabled(false);
      try {
        window.localStorage.setItem('isiform_browser_notifications_v1', 'off');
      } catch {
        // Ignore storage errors
      }
      showToast('Browser response alerts paused');
      return;
    }

    if (currentPerm === 'denied') {
      setBrowserNotificationsEnabled(false);
      showToast('Notifications are blocked in your browser site settings.');
      return;
    }

    let nextPerm = currentPerm;
    if (currentPerm === 'default') {
      try {
        nextPerm = await window.Notification.requestPermission();
      } catch {
        nextPerm = window.Notification.permission || 'denied';
      }
      setNotificationPermission(nextPerm);
    }

    if (nextPerm === 'granted') {
      setBrowserNotificationsEnabled(true);
      try {
        window.localStorage.setItem('isiform_browser_notifications_v1', 'on');
      } catch {
        // Ignore storage errors
      }
      showToast('Live browser alerts enabled for new responses');
    } else {
      setBrowserNotificationsEnabled(false);
      showToast(
        isEmbeddedIframe()
          ? 'Open in a full browser tab to allow browser notifications.'
          : 'Browser notification permission was not granted.'
      );
    }
  };

  useEffect(() => {
    let unsubForms = null;
    let unsubWorkspaces = null;
    let unsubSubs = null;
    let unsubWebhooks = null;

    const cleanup = () => {
      unsubForms?.();
      unsubWorkspaces?.();
      unsubSubs?.();
      unsubWebhooks?.();
      unsubForms = null;
      unsubWorkspaces = null;
      unsubSubs = null;
      unsubWebhooks = null;
    };

    let cancelled = false;
    let unsubAuth = null;

    ensureFirebaseReady().then(({ auth: activeAuth, db: activeDb }) => {
      if (cancelled || !activeAuth || !activeDb) return;

      unsubAuth = onAuthStateChanged(activeAuth, (currentUser) => {
        cleanup();
        submissionsHydratedRef.current = false;
        setSubmissionsHydrated(false);
        seenSubmissionIdsRef.current.clear();
        syncedOwnerEmailFormsRef.current.clear();
        setUser(currentUser);

        if (!currentUser) {
          setCloudForms([]);
          setCloudWorkspaces([]);
          setCloudSubmissions([]);
          setCloudWebhooks([]);
          return;
        }

        unsubWorkspaces = onSnapshot(
          query(collection(activeDb, 'workspaces'), where('ownerId', '==', currentUser.uid)),
          (snap) => {
            setCloudWorkspaces(
              snap.docs
                .map((d) => d.data())
                .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'workspaces')
        );

        unsubForms = onSnapshot(
          query(collection(activeDb, 'forms'), where('ownerId', '==', currentUser.uid)),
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
          query(collection(activeDb, 'submissions'), where('ownerId', '==', currentUser.uid)),
          (snap) => {
            const allSubs = snap.docs
              .map((d) => d.data())
              .sort((a, b) =>
                String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
              );
            setCloudSubmissions(allSubs);

            if (!submissionsHydratedRef.current) {
              snap.docs.forEach((d) => seenSubmissionIdsRef.current.add(d.id));
              submissionsHydratedRef.current = true;
              setSubmissionsHydrated(true);
              return;
            }

            const newlyAdded = [];
            snap.docChanges().forEach((change) => {
              if (change.type === 'added' && !seenSubmissionIdsRef.current.has(change.doc.id)) {
                seenSubmissionIdsRef.current.add(change.doc.id);
                newlyAdded.push(change.doc.data());
              }
            });

            if (newlyAdded.length === 0) return;

            newlyAdded.forEach((sub) => {
              const matchedForm = cloudFormsRef.current.find((f) => f.id === sub.formId);
              const formTitle =
                matchedForm?.title ||
                (latestWorkingFormRef.current?.id === sub.formId
                  ? latestWorkingFormRef.current?.title
                  : '') ||
                'Your form';

              showToastRef.current?.(`New response · ${formTitle}`);

              if (
                browserNotificationsEnabledRef.current &&
                typeof window !== 'undefined' &&
                'Notification' in window &&
                window.Notification.permission === 'granted'
              ) {
                try {
                  const notif = new window.Notification(`New response · ${formTitle}`, {
                    body: `Reference ${sub.id || 'recorded'} just arrived. Click to view responses.`,
                    icon: '/favicon.ico',
                    tag: `isiform-sub-${sub.id || Date.now()}`,
                  });
                  notif.onclick = () => {
                    try {
                      window.focus();
                    } catch {
                      // Ignore focus errors
                    }
                    const targetForm = cloudFormsRef.current.find((f) => f.id === sub.formId);
                    if (targetForm && latestWorkingFormRef.current?.id !== targetForm.id) {
                      selectCloudFormRef.current?.(targetForm);
                    }
                    setShowLanding(false);
                    setActiveTab('submissions');
                    notif.close();
                  };
                } catch {
                  // Ignore Notification constructor errors in restricted contexts
                }
              }
            });
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'submissions')
        );

        unsubWebhooks = onSnapshot(
          query(collection(activeDb, 'webhooks'), where('ownerId', '==', currentUser.uid)),
          (snap) => setCloudWebhooks(snap.docs.map((d) => d.data())),
          (err) => handleFirestoreError(err, OperationType.LIST, 'webhooks')
        );
      });
    });

    return () => {
      cancelled = true;
      cleanup();
      unsubAuth?.();
    };
  }, []);

  const ensureSignedInUser = async () => {
    if (auth?.currentUser) return auth.currentUser;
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
      workspaceId: docData.workspaceId || '',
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
  selectCloudFormRef.current = selectCloudForm;

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return undefined;
    const syncPerm = () => {
      const perm = window.Notification.permission || 'default';
      setNotificationPermission(perm);
      if (perm !== 'granted') {
        setBrowserNotificationsEnabled(false);
      }
    };
    window.addEventListener('focus', syncPerm);
    return () => window.removeEventListener('focus', syncPerm);
  }, []);

  const handleBlocksChange = useCallback((nextBlocks, options = {}) => {
    const current = latestWorkingFormRef.current;
    const h = historyRef.current;
    if (h.formId !== current.id) {
      h.formId = current.id;
      h.past = [];
      h.future = [];
      h.lastInputAt = 0;
      h.lastBlockUuid = '';
    }

    const now = Date.now();
    const immediate = Boolean(options?.immediate);
    const activeBlockUuid = options?.blockUuid || '';
    const sameLength =
      Array.isArray(current.blocks) &&
      Array.isArray(nextBlocks) &&
      current.blocks.length === nextBlocks.length;
    const shouldCoalesce =
      !immediate &&
      sameLength &&
      activeBlockUuid &&
      h.lastBlockUuid === activeBlockUuid &&
      now - h.lastInputAt < 750 &&
      h.past.length > 0;

    if (!shouldCoalesce) {
      h.past.push({
        blocks: current.blocks,
        questions: current.questions,
      });
      if (h.past.length > 60) h.past.shift();
    }
    h.future = [];
    h.lastInputAt = immediate ? 0 : now;
    h.lastBlockUuid = immediate ? '' : activeBlockUuid;

    const nextTitle = extractFormTitle(nextBlocks);
    const nextQuestions = reconcileQuestions(nextBlocks, current.questions);
    setWorkingForm((prev) => ({
      ...prev,
      title: nextTitle,
      blocks: nextBlocks,
      questions: nextQuestions,
      hasDraftBlocks: true,
    }));
  }, []);

  const handleUndo = useCallback(() => {
    const current = latestWorkingFormRef.current;
    const h = historyRef.current;
    if (h.formId !== current.id || h.past.length === 0) return false;
    const prevSnapshot = h.past.pop();
    h.future.push({
      blocks: current.blocks,
      questions: current.questions,
    });
    h.lastInputAt = 0;
    h.lastBlockUuid = '';
    const nextTitle = extractFormTitle(prevSnapshot.blocks);
    setWorkingForm((prev) => ({
      ...prev,
      title: nextTitle,
      blocks: prevSnapshot.blocks,
      questions: prevSnapshot.questions,
      hasDraftBlocks: true,
    }));
    return true;
  }, []);

  const handleRedo = useCallback(() => {
    const current = latestWorkingFormRef.current;
    const h = historyRef.current;
    if (h.formId !== current.id || h.future.length === 0) return false;
    const nextSnapshot = h.future.pop();
    h.past.push({
      blocks: current.blocks,
      questions: current.questions,
    });
    h.lastInputAt = 0;
    h.lastBlockUuid = '';
    const nextTitle = extractFormTitle(nextSnapshot.blocks);
    setWorkingForm((prev) => ({
      ...prev,
      title: nextTitle,
      blocks: nextSnapshot.blocks,
      questions: nextSnapshot.questions,
      hasDraftBlocks: true,
    }));
    return true;
  }, []);

  const persistDraftDocument = async (signedInUser, normalized, reconciled, title) => {
    const now = new Date().toISOString();
    const formDocRef = doc(db, 'forms', workingForm.id);
    const existingCloudForm = cloudForms.find((f) => f.id === workingForm.id);
    const alreadyExists = Boolean(workingForm.isPersisted) || Boolean(existingCloudForm);
    const targetWorkspaceId =
      workingForm.workspaceId && cloudWorkspaces.some((w) => w.id === workingForm.workspaceId)
        ? workingForm.workspaceId
        : persistableActiveWorkspaceId;

    if (alreadyExists) {
      const updatePayload = {
        title: title.slice(0, 300),
        hasDraftBlocks: true,
        isClosed: Boolean(workingForm.isClosed),
        draftBlocksJson: JSON.stringify(normalized),
        questionsJson: JSON.stringify(reconciled),
        settingsJson: JSON.stringify(workingForm.settings || DEFAULT_FORM_SETTINGS),
        updatedAt: now,
      };
      if (targetWorkspaceId && !existingCloudForm?.workspaceId) {
        updatePayload.workspaceId = targetWorkspaceId;
      }
      try {
        await updateDoc(formDocRef, updatePayload);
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
        ...(targetWorkspaceId ? { workspaceId: targetWorkspaceId } : {}),
      };
      try {
        await setDoc(formDocRef, createPayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `forms/${workingForm.id}`);
      }
    }
    return now;
  };

  const syncOwnerNotificationEndpoint = useCallback(
    async (targetFormId, enabledBool, authUser) => {
      const activeUser = authUser || auth?.currentUser;
      if (!activeUser || !targetFormId) return;
      try {
        const idToken = await activeUser.getIdToken();
        const resp = await fetch(
          `/api/forms/${encodeURIComponent(targetFormId)}/owner-notification`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ enabled: Boolean(enabledBool) }),
          }
        );
        if (resp.ok) {
          const cacheKey = `${activeUser.uid}:${targetFormId}`;
          if (enabledBool) syncedOwnerEmailFormsRef.current.add(cacheKey);
          else syncedOwnerEmailFormsRef.current.delete(cacheKey);
        }
      } catch {
        // Non-blocking sync; Firestore settingsJson remains source of truth
      }
    },
    []
  );

  const handleSaveDraft = async () => {
    setBusyAction('save');
    try {
      const signedInUser = await ensureSignedInUser();
      if (!signedInUser) return null;
      const normalized = normalizeBlockStream(workingForm.blocks);
      const reconciled = reconcileQuestions(normalized, workingForm.questions);
      const title = extractFormTitle(normalized);
      const now = await persistDraftDocument(signedInUser, normalized, reconciled, title);
      if (workingForm.settings?.notifyOwnerByEmail) {
        syncOwnerNotificationEndpoint(workingForm.id, true, signedInUser);
      }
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

      syncOwnerNotificationEndpoint(
        workingForm.id,
        Boolean(workingForm.settings?.notifyOwnerByEmail),
        signedInUser
      );

      setWorkingForm((prev) => ({
        ...prev,
        title: result.title,
        status: 'PUBLISHED',
        hasDraftBlocks: false,
        isClosed: false,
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

  const handleSelectWorkspace = (wsId) => {
    setActiveWorkspaceId(wsId);
  };

  const handleCreateWorkspace = async (rawName) => {
    const trimmed = String(rawName || '').trim().slice(0, 80);
    if (!trimmed) return;

    const currentUser = auth?.currentUser;
    if (!currentUser) {
      const newId = `ws_${createShortId(8)}`;
      setLocalWorkspaces((prev) => [...prev, { id: newId, name: trimmed }]);
      setActiveWorkspaceId(newId);
      showToast(`Created "${trimmed}"`);
      return;
    }

    if (cloudWorkspaces.length === 0) {
      const personalId = `ws_${createShortId(8)}`;
      const personalNow = new Date(Date.now() - 1000).toISOString();
      try {
        await setDoc(doc(db, 'workspaces', personalId), {
          id: personalId,
          ownerId: currentUser.uid,
          name: 'Personal',
          createdAt: personalNow,
          updatedAt: personalNow,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `workspaces/${personalId}`);
      }
    }

    const newId = `ws_${createShortId(8)}`;
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'workspaces', newId), {
        id: newId,
        ownerId: currentUser.uid,
        name: trimmed,
        createdAt: now,
        updatedAt: now,
      });
      setActiveWorkspaceId(newId);
      showToast(`Created "${trimmed}"`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `workspaces/${newId}`);
    }
  };

  const handleRenameWorkspace = async (wsId, rawName) => {
    const trimmed = String(rawName || '').trim().slice(0, 80);
    if (!trimmed) return;

    const currentUser = auth?.currentUser;
    if (!currentUser) {
      setLocalWorkspaces((prev) =>
        prev.map((w) => (w.id === wsId ? { ...w, name: trimmed } : w))
      );
      showToast('Workspace renamed');
      return;
    }

    if (cloudWorkspaces.length === 0) {
      const newId = `ws_${createShortId(8)}`;
      const now = new Date().toISOString();
      try {
        await setDoc(doc(db, 'workspaces', newId), {
          id: newId,
          ownerId: currentUser.uid,
          name: trimmed,
          createdAt: now,
          updatedAt: now,
        });
        setActiveWorkspaceId(newId);
        showToast('Workspace renamed');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `workspaces/${newId}`);
      }
      return;
    }

    try {
      await updateDoc(doc(db, 'workspaces', wsId), {
        name: trimmed,
        updatedAt: new Date().toISOString(),
      });
      showToast('Workspace renamed');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `workspaces/${wsId}`);
    }
  };

  const handleDeleteWorkspace = async (wsId) => {
    if (workspaces.length <= 1) return;
    const remaining = workspaces.filter((w) => w.id !== wsId);
    const fallbackWs = remaining[0];
    if (!fallbackWs) return;

    const primaryId = workspaces[0]?.id || 'ws_personal';
    const currentUser = auth?.currentUser;

    if (!currentUser) {
      setLocalWorkspaces(remaining);
      if (resolvedActiveWorkspaceId === wsId) setActiveWorkspaceId(fallbackWs.id);
      if ((workingForm.workspaceId || primaryId) === wsId) {
        setWorkingForm((prev) => ({ ...prev, workspaceId: fallbackWs.id }));
      }
      showToast('Workspace deleted');
      return;
    }

    const now = new Date().toISOString();
    const affectedForms = cloudForms.filter((f) => (f.workspaceId || primaryId) === wsId);
    try {
      await Promise.all(
        affectedForms.map((f) =>
          updateDoc(doc(db, 'forms', f.id), {
            workspaceId: fallbackWs.id,
            updatedAt: now,
          })
        )
      );
      await deleteDoc(doc(db, 'workspaces', wsId));
      if (resolvedActiveWorkspaceId === wsId) setActiveWorkspaceId(fallbackWs.id);
      if ((workingForm.workspaceId || primaryId) === wsId) {
        setWorkingForm((prev) => ({ ...prev, workspaceId: fallbackWs.id }));
      }
      showToast('Workspace deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `workspaces/${wsId}`);
    }
  };

  const handleDuplicateForm = async (sourceForm) => {
    // Only allow duplicating saved drafts and published forms (never unsaved local drafts)
    if (!sourceForm || sourceForm.isUnsavedDraft || !sourceForm.id) return;
    const isPersistedCloud = cloudForms.some((f) => f.id === sourceForm.id);
    if (!isPersistedCloud) return;

    const signedInUser = auth?.currentUser || (await ensureSignedInUser());
    if (!signedInUser) return;

    const isCurrentWorking = sourceForm.id === workingForm.id;
    const parsedDraft = parseSafe(sourceForm.draftBlocksJson, []);
    const parsedPublished = parseSafe(sourceForm.publishedBlocksJson, []);
    const rawBlocks = isCurrentWorking
      ? workingForm.blocks
      : parsedDraft.length > 0
      ? parsedDraft
      : parsedPublished;

    const normalizedSource = normalizeBlockStream(rawBlocks);
    const baseTitle =
      (isCurrentWorking ? workingForm.title : sourceForm.title) ||
      extractFormTitle(normalizedSource) ||
      'Untitled';
    const copyTitle = `${baseTitle} (Copy)`.slice(0, 300);

    const duplicatedBlocks = cloneBlocksForDuplicate(normalizedSource, copyTitle);
    const reconciled = reconcileQuestions(duplicatedBlocks, []);
    const rawSettings = isCurrentWorking
      ? workingForm.settings || DEFAULT_FORM_SETTINGS
      : { ...DEFAULT_FORM_SETTINGS, ...parseSafe(sourceForm.settingsJson, {}) };
    const settings = JSON.parse(JSON.stringify(rawSettings));
    // Never reuse an existing E2EE keypair across duplicated forms (RISK-19)
    settings.e2eeEnabled = false;
    settings.e2eePublicKey = '';

    const sourceWsId = sourceForm.workspaceId || persistableActiveWorkspaceId;
    const targetWsId = cloudWorkspaces.some((w) => w.id === sourceWsId)
      ? sourceWsId
      : persistableActiveWorkspaceId;

    let newId = createShortId(6);
    while (newId === sourceForm.id || cloudForms.some((f) => f.id === newId)) {
      newId = createShortId(6);
    }

    const now = new Date().toISOString();
    const createPayload = {
      id: newId,
      ownerId: signedInUser.uid,
      title: copyTitle,
      status: 'DRAFT',
      hasDraftBlocks: true,
      isClosed: false,
      draftBlocksJson: JSON.stringify(duplicatedBlocks),
      publishedBlocksJson: '[]',
      questionsJson: JSON.stringify(reconciled),
      settingsJson: JSON.stringify(settings),
      submissionCount: 0,
      createdAt: now,
      updatedAt: now,
      publishedAt: '',
      ...(targetWsId ? { workspaceId: targetWsId } : {}),
    };

    try {
      await setDoc(doc(db, 'forms', newId), createPayload);
      if (settings?.notifyOwnerByEmail) {
        syncOwnerNotificationEndpoint(newId, true, signedInUser);
      }
      setCloudForms((prev) =>
        prev.some((f) => f.id === newId) ? prev : [createPayload, ...prev]
      );
      historyRef.current = {
        formId: newId,
        past: [],
        future: [],
        lastInputAt: 0,
        lastBlockUuid: '',
      };
      setWorkingForm({
        id: newId,
        workspaceId: targetWsId,
        title: copyTitle,
        status: 'DRAFT',
        hasDraftBlocks: true,
        isClosed: false,
        blocks: duplicatedBlocks,
        publishedBlocks: [],
        questions: reconciled,
        settings,
        submissionCount: 0,
        createdAt: now,
        updatedAt: now,
        publishedAt: '',
        isPersisted: true,
      });
      setActiveTab('editor');
      showToast('Duplicated as new draft');
    } catch (err) {
      showToast(err?.message || 'Unable to duplicate form.');
      handleFirestoreError(err, OperationType.CREATE, `forms/${newId}`);
    }
  };

  const handleTogglePublishForm = async (formDoc) => {
    try {
      const signedInUser = auth?.currentUser || (await ensureSignedInUser());
      if (!signedInUser) return;

      if (formDoc.status === 'PUBLISHED') {
        const nextSuspended = !Boolean(formDoc.isClosed);
        const now = new Date().toISOString();
        try {
          await updateDoc(doc(db, 'forms', formDoc.id), {
            isClosed: nextSuspended,
            updatedAt: now,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `forms/${formDoc.id}`);
        }
        setCloudForms((prev) =>
          prev.map((f) =>
            f.id === formDoc.id ? { ...f, isClosed: nextSuspended, updatedAt: now } : f
          )
        );
        if (workingForm.id === formDoc.id) {
          setWorkingForm((prev) => ({
            ...prev,
            isClosed: nextSuspended,
            updatedAt: now,
          }));
        }
        showToast(nextSuspended ? 'Form suspended' : 'Form live again');
        return;
      }

      if (formDoc.isUnsavedDraft || formDoc.id === workingForm.id) {
        await handlePublishForm();
        return;
      }

      const idToken = await signedInUser.getIdToken();
      const blocks = normalizeBlockStream(parseSafe(formDoc.draftBlocksJson, []));
      const resp = await fetch(`/api/forms/${encodeURIComponent(formDoc.id)}/publish`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ blocks }),
      });
      const rawBody = await resp.text();
      const result = parseSafe(rawBody, {});
      if (!resp.ok) throw new Error(result?.error || 'Publish failed.');

      const docSettings = parseSafe(formDoc.settingsJson, {});
      if (docSettings?.notifyOwnerByEmail) {
        syncOwnerNotificationEndpoint(formDoc.id, true, signedInUser);
      }

      if (workingForm.id === formDoc.id) {
        setWorkingForm((prev) => ({
          ...prev,
          title: result.title || prev.title,
          status: 'PUBLISHED',
          hasDraftBlocks: false,
          isClosed: false,
          blocks,
          publishedBlocks: blocks,
          questions: result.questions || prev.questions,
          publishedAt: result.publishedAt,
          updatedAt: result.publishedAt,
          isPersisted: true,
        }));
      }
      showToast('Published');
    } catch (err) {
      showToast(err?.message || 'Unable to update form status.');
    }
  };

  const handleDeleteForm = async (targetFormId) => {
    const isPersistedCloud = cloudForms.some((f) => f.id === targetFormId);
    if (!isPersistedCloud) {
      if (workingForm.id === targetFormId) {
        setWorkingForm(makeUnsavedWorkingForm(TEMPLATE_GALLERY[0].build, persistableActiveWorkspaceId));
      }
      showToast('Draft cleared');
      return;
    }

    if (!auth?.currentUser) return;
    syncOwnerNotificationEndpoint(targetFormId, false, auth?.currentUser);
    try {
      await deleteDoc(doc(db, 'forms', targetFormId));
      if (workingForm.id === targetFormId) {
        setWorkingForm(makeUnsavedWorkingForm(TEMPLATE_GALLERY[0].build, persistableActiveWorkspaceId));
      }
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
    if (exists && auth?.currentUser) {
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

  const handleToggleOwnerEmailNotifications = async (nextEnabled) => {
    const wantEnabled = Boolean(nextEnabled);
    let activeUser = auth?.currentUser;
    if (wantEnabled && !activeUser) {
      activeUser = await ensureSignedInUser();
      if (!activeUser) return;
    }
    if (wantEnabled && !activeUser?.email) {
      showToast('Your sign-in account does not have an email address.');
      return;
    }

    const merged = { ...workingForm.settings, notifyOwnerByEmail: wantEnabled };
    setWorkingForm((prev) => ({ ...prev, settings: merged }));

    const exists =
      Boolean(workingForm.isPersisted) || cloudForms.some((f) => f.id === workingForm.id);
    if (exists && activeUser) {
      try {
        await updateDoc(doc(db, 'forms', workingForm.id), {
          settingsJson: JSON.stringify(merged),
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `forms/${workingForm.id}`);
      }
      await syncOwnerNotificationEndpoint(workingForm.id, wantEnabled, activeUser);
    }

    showToast(
      wantEnabled
        ? `Email alerts on · ${activeUser.email}`
        : 'Owner email alerts paused'
    );
  };

  useEffect(() => {
    if (!user?.email || !workingForm.id || !workingForm.settings?.notifyOwnerByEmail) return;
    const isPersisted =
      Boolean(workingForm.isPersisted) || cloudForms.some((f) => f.id === workingForm.id);
    if (!isPersisted) return;
    const cacheKey = `${user.uid}:${workingForm.id}`;
    if (syncedOwnerEmailFormsRef.current.has(cacheKey)) return;
    syncOwnerNotificationEndpoint(workingForm.id, true, user);
  }, [
    user,
    workingForm.id,
    workingForm.isPersisted,
    workingForm.settings?.notifyOwnerByEmail,
    cloudForms,
    syncOwnerNotificationEndpoint,
  ]);

  const handleToggleClosed = async (closedBool) => {
    setWorkingForm((prev) => ({ ...prev, isClosed: closedBool }));
    const exists =
      Boolean(workingForm.isPersisted) || cloudForms.some((f) => f.id === workingForm.id);
    if (exists && auth?.currentUser) {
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
    const signedInUser = await ensureSignedInUser();
    if (!signedInUser) return;
    try {
      const token = await signedInUser.getIdToken();
      const resp = await fetch(`/api/submissions/${encodeURIComponent(subId)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        showToast(data?.error || 'Unable to delete response.');
        return;
      }
      if (typeof data?.submissionCount === 'number' && Number.isFinite(data.submissionCount)) {
        const nextCount = Math.max(0, Math.floor(data.submissionCount));
        setWorkingForm((prev) =>
          prev.id === data.formId ? { ...prev, submissionCount: nextCount } : prev
        );
      }
      showToast('Response deleted');
    } catch (err) {
      showToast(err?.message || 'Unable to delete response.');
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

  const activeCloudForm = useMemo(
    () => cloudForms.find((f) => f.id === workingForm.id) || null,
    [cloudForms, workingForm.id]
  );
  const isPersistedInList = Boolean(activeCloudForm);
  const activeSubmissionCount =
    submissionsHydrated && isPersistedInList
      ? formSubmissions.length
      : Math.max(
          0,
          Number(activeCloudForm?.submissionCount ?? workingForm.submissionCount ?? 0) || 0
        );

  const isPublishedSuspended = workingForm.status === 'PUBLISHED' && Boolean(workingForm.isClosed);
  const isPublishedSynced =
    workingForm.status === 'PUBLISHED' && !workingForm.hasDraftBlocks && !workingForm.isClosed;
  const workingStatusLabel = isPublishedSuspended
    ? 'Suspended'
    : isPublishedSynced
    ? 'Published'
    : 'Draft';
  const isMoreTabActive = activeTab === 'settings' || activeTab === 'templates';

  if (showLanding) {
    return (
      <LandingPage
        onStartDraft={() => {
          setActiveTab('editor');
          setShowLanding(false);
        }}
        onSelectTemplate={(templateId) => {
          const tpl = TEMPLATE_GALLERY.find((item) => item.id === templateId);
          if (tpl) {
            setWorkingForm(makeUnsavedWorkingForm(tpl.build, persistableActiveWorkspaceId));
            showToast(`Loaded ${tpl.name}`);
          }
          setActiveTab('editor');
          setShowLanding(false);
        }}
        onOpenRoadmap={onOpenRoadmap}
      />
    );
  }

  return (
    <div className="zen-shell">
      {/* 3-Zone Transparent Header (Desktop & Mobile) */}
      <header className="studio-topbar">
        <div className="topbar-zone-left">
          <button
            type="button"
            className="icon-btn"
            title="Workspace forms"
            aria-label="Open workspace forms drawer"
            onClick={() => {
              setMobileMoreOpen(false);
              setDrawerOpen(true);
            }}
          >
            <PanelLeft size={18} />
          </button>

          <a
            href="/"
            className="brand-schoolbell-link"
            aria-label="isiform home"
            onClick={(e) => {
              e.preventDefault();
              setShowLanding(true);
            }}
          >
            <span className="brand-schoolbell">isiform</span>
          </a>
        </div>

        <nav className="topbar-zone-center" aria-label="Editor navigation">
          <button
            type="button"
            id="tab-editor"
            className={`nav-link ${activeTab === 'editor' ? 'active' : ''}`}
            onClick={() => setActiveTab('editor')}
          >
            Draft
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
            id="tab-settings"
            className={`nav-link ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => {
              setSettingsSectionRequest(null);
              setActiveTab('settings');
            }}
          >
            Settings
          </button>
          <button
            type="button"
            id="tab-submissions"
            className={`nav-link ${activeTab === 'submissions' ? 'active' : ''}`}
            onClick={() => setActiveTab('submissions')}
          >
            <span>Responses</span>
            {formSubmissions.length > 0 && (
              <span className="nav-count tabular-nums">{formSubmissions.length}</span>
            )}
          </button>
          <button
            type="button"
            id="tab-share"
            className={`nav-link ${activeTab === 'share' ? 'active' : ''}`}
            onClick={() => setActiveTab('share')}
          >
            Share
          </button>
        </nav>

        <div className="topbar-zone-right">
          {workingForm.status === 'PUBLISHED' && isPersistedInList && (
            <a
              href={`/r/${workingForm.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn desktop-only"
              title="Open live form"
              aria-label="Open live form"
            >
              <ExternalLink size={16} />
            </a>
          )}

          <button
            type="button"
            id="btn-save-draft"
            className="btn btn-ghost desktop-only"
            disabled={busyAction !== ''}
            onClick={handleSaveDraft}
          >
            {busyAction === 'save' ? 'Saving...' : 'Save'}
          </button>

          <button
            type="button"
            id="btn-publish-form"
            className="btn btn-primary mobile-compact-cta"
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
            position: 'relative',
            zIndex: 2,
            padding: '6px 18px',
            background: 'transparent',
            fontSize: 12.5,
            display: 'flex',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: '4px 10px',
            textAlign: 'center',
          }}
        >
          <span style={{ color: 'var(--fg-muted)' }}>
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

      {/* Slide-Over Workspace Drawer */}
      <WorkspaceSidebar
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        user={user}
        onSignIn={ensureSignedInUser}
        onSignOut={signOutUser}
        workspaces={workspaces}
        activeWorkspaceId={resolvedActiveWorkspaceId}
        onSelectWorkspace={handleSelectWorkspace}
        onCreateWorkspace={handleCreateWorkspace}
        onRenameWorkspace={handleRenameWorkspace}
        onDeleteWorkspace={handleDeleteWorkspace}
        forms={cloudForms}
        workingForm={workingForm}
        isPersistedInList={isPersistedInList}
        onSelectForm={(f) => {
          if (f) selectCloudForm(f);
          setActiveTab('editor');
          setDrawerOpen(false);
        }}
        onCreateBlankForm={() => {
          setWorkingForm(
            makeUnsavedWorkingForm(TEMPLATE_GALLERY[0].build, persistableActiveWorkspaceId)
          );
          setActiveTab('editor');
          setDrawerOpen(false);
        }}
        onDuplicateForm={handleDuplicateForm}
        onTogglePublishForm={handleTogglePublishForm}
        onDeleteForm={handleDeleteForm}
        onOpenTemplates={() => setActiveTab('templates')}
      />

      {/* Main Porcelain Viewport */}
      <main className="zen-main">
        {activeTab === 'editor' && (
          <BlockStreamEditor
            blocks={workingForm.blocks}
            formStatusLabel={workingStatusLabel}
            isPublishedLive={isPublishedSynced}
            e2eeEnabled={Boolean(workingForm.settings?.e2eeEnabled)}
            onChangeBlocks={handleBlocksChange}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onOpenEncryptionSettings={() => {
              setSettingsSectionRequest({ section: 'e2ee', nonce: Date.now() });
              setActiveTab('settings');
            }}
          />
        )}

        {activeTab === 'preview' && (
          <RespondentRuntime
            formId={workingForm.id}
            title={workingForm.title}
            blocks={workingForm.blocks}
            questions={workingForm.questions}
            settings={workingForm.settings}
            submissionCount={activeSubmissionCount}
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
            browserNotificationsEnabled={browserNotificationsEnabled}
            notificationPermission={notificationPermission}
            onToggleBrowserNotifications={handleToggleBrowserNotifications}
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
            submissionCount={activeSubmissionCount}
            getIdToken={user ? getIdToken : null}
            ownerEmail={user?.email || ''}
            openSectionRequest={settingsSectionRequest}
            onUpdateSettings={handleUpdateSettings}
            onToggleClosed={handleToggleClosed}
            onToggleOwnerEmailNotifications={handleToggleOwnerEmailNotifications}
            onCreateWebhook={handleCreateWebhook}
            onToggleWebhook={handleToggleWebhook}
            onDeleteWebhook={handleDeleteWebhook}
            onTestWebhook={handleTestWebhook}
            browserNotificationsEnabled={browserNotificationsEnabled}
            notificationPermission={notificationPermission}
            onToggleBrowserNotifications={handleToggleBrowserNotifications}
          />
        )}

        {activeTab === 'templates' && (
          <div className="clean-view">
            <div className="clean-section">
              <div>
                <h1 className="page-heading" style={{ marginBottom: 6 }}>
                  Templates
                </h1>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--fg-muted)' }}>
                  Serene, ready-to-customize form blueprints with logic and encryption support.
                </p>
              </div>
              <div className="template-list">
                {TEMPLATE_GALLERY.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="template-card"
                    onClick={() => {
                      setWorkingForm(makeUnsavedWorkingForm(tpl.build, persistableActiveWorkspaceId));
                      setActiveTab('editor');
                      showToast(`Loaded ${tpl.name}`);
                    }}
                  >
                    <div>
                      <div className="template-card-kicker">{tpl.category}</div>
                      <div className="template-card-title">{tpl.name}</div>
                      <div className="template-card-summary">{tpl.summary}</div>
                    </div>
                    <span className="template-card-cta">
                      Use template <ArrowRight size={14} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Dock (<= 768px) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === 'editor' ? 'active' : ''}`}
          onClick={() => {
            setMobileMoreOpen(false);
            setActiveTab('editor');
          }}
        >
          <PenLine size={19} />
          <span>Draft</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${activeTab === 'preview' ? 'active' : ''}`}
          onClick={() => {
            setMobileMoreOpen(false);
            setActiveTab('preview');
          }}
        >
          <Eye size={19} />
          <span>Preview</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${activeTab === 'submissions' ? 'active' : ''}`}
          onClick={() => {
            setMobileMoreOpen(false);
            setActiveTab('submissions');
          }}
        >
          <Inbox size={19} />
          <span className="tabular-nums">
            {formSubmissions.length > 0 ? `Inbox (${formSubmissions.length})` : 'Responses'}
          </span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${activeTab === 'share' ? 'active' : ''}`}
          onClick={() => {
            setMobileMoreOpen(false);
            setActiveTab('share');
          }}
        >
          <Share2 size={19} />
          <span>Share</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${mobileMoreOpen || isMoreTabActive ? 'active' : ''}`}
          aria-expanded={mobileMoreOpen}
          onClick={() => setMobileMoreOpen((prev) => !prev)}
        >
          <MoreHorizontal size={19} />
          <span>More</span>
        </button>
      </nav>

      {/* Frosted Mobile "More" Bottom Sheet */}
      {mobileMoreOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setMobileMoreOpen(false)} />
          <div className="mobile-more-sheet" role="dialog" aria-label="More workspace options">
            <div className="mobile-sheet-handle" />
            <div
              className="meta-inline-list"
              style={{ padding: '0 14px 8px', justifyContent: 'space-between' }}
            >
              <span>{workingForm.title || 'Untitled form'}</span>
              <span className={isPublishedSynced ? 'meta-status-live' : 'meta-status-draft'}>
                {workingStatusLabel}
              </span>
            </div>

            <button
              type="button"
              className={`mobile-sheet-row ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => {
                setSettingsSectionRequest(null);
                setActiveTab('settings');
                setMobileMoreOpen(false);
              }}
            >
              <span className="mobile-sheet-row-left">
                <SlidersHorizontal size={18} />
                <span>Settings</span>
              </span>
              {workingForm.settings?.e2eeEnabled && (
                <span className="inline-status e2ee" style={{ fontSize: 12 }}>
                  <Lock size={12} /> E2EE
                </span>
              )}
            </button>

            <button
              type="button"
              className={`mobile-sheet-row ${activeTab === 'templates' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('templates');
                setMobileMoreOpen(false);
              }}
            >
              <span className="mobile-sheet-row-left">
                <LayoutGrid size={18} />
                <span>Templates</span>
              </span>
            </button>

            <button
              type="button"
              className="mobile-sheet-row"
              disabled={busyAction !== ''}
              onClick={async () => {
                setMobileMoreOpen(false);
                await handleSaveDraft();
              }}
            >
              <span className="mobile-sheet-row-left">
                <Save size={18} />
                <span>{busyAction === 'save' ? 'Saving draft...' : 'Save draft'}</span>
              </span>
            </button>

            {workingForm.status === 'PUBLISHED' && isPersistedInList && (
              <a
                href={`/r/${workingForm.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mobile-sheet-row"
                onClick={() => setMobileMoreOpen(false)}
              >
                <span className="mobile-sheet-row-left">
                  <ExternalLink size={18} />
                  <span>Open live form</span>
                </span>
              </a>
            )}
          </div>
        </>
      )}

      {/* Floating Prismatic Mist Toast */}
      {toastMsg && (
        <div className="zen-toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
