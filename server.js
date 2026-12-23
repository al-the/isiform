import express from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import {
  validateBlockStream,
  normalizeBlockStream,
  extractFormTitle,
  reconcileQuestions,
  buildAndVerifySubmission,
  createShortId,
} from './shared/engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        projectId: firebaseConfig.projectId,
      });

const adminAuth = getAuth(adminApp);
const adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Production HTTP security headers (route-aware frame-ancestors so /r/* remains embeddable)
app.use((req, res, next) => {
  const isPublicRespondentRoute = req.path.startsWith('/r/');
  const frameAncestors = isPublicRespondentRoute ? '*' : "'self'";

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  );
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (!isPublicRespondentRoute) {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' https://apis.google.com https://accounts.google.com https://www.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "media-src 'self' https:",
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com wss://*.firebaseio.com",
      "frame-src 'self' https:",
      `frame-ancestors ${frameAncestors}`,
      "object-src 'none'",
      "base-uri 'self'",
    ].join('; ')
  );
  next();
});

app.use(express.json({ limit: '512kb' }));

// Resolve visitor IP behind Cloudflare Pages / Cloud Run proxies
function getClientIp(req) {
  const cfIp = req.get('cf-connecting-ip');
  if (cfIp && typeof cfIp === 'string') {
    const candidate = cfIp.split(',')[0].trim();
    if (net.isIP(candidate)) return candidate;
  }
  return req.ip || 'unknown';
}

// Lightweight in-memory sliding-window per-IP rate limiter
function createRateLimiter({ windowMs, max, keyFn }) {
  const buckets = new Map();
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(k);
      else buckets.set(k, fresh);
    }
  }, Math.max(30_000, windowMs));
  timer.unref?.();

  return (req, res, next) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = keyFn ? keyFn(req) : getClientIp(req);
    const recent = (buckets.get(key) || []).filter((t) => t > cutoff);
    if (recent.length >= max) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

const respondRateLimit = createRateLimiter({ windowMs: 60_000, max: 20 });
const trackRateLimit = createRateLimiter({ windowMs: 60_000, max: 60 });
const publicFormRateLimit = createRateLimiter({ windowMs: 60_000, max: 120 });
const statsRateLimit = createRateLimiter({ windowMs: 60_000, max: 60 });
const webhookTestRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 10,
  keyFn: (req) => req.user?.uid || getClientIp(req),
});

// Strict URL validator for completion redirects (blocks javascript:, data:, etc.)
function sanitizeRedirectUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

// SSRF Protection: reject private, loopback, link-local (Cloud Run metadata), CGNAT, and internal IPs
function isPrivateOrReservedIp(ip) {
  const normalized = String(ip || '').trim().toLowerCase();
  if (!normalized) return true;

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:169.254.169.254 or ::ffff:a9fe:a9fe)
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (net.isIPv4(mapped)) return isPrivateOrReservedIp(mapped);
    const hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateOrReservedIp(ipv4);
      }
    }
    return true;
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & Cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (/^fe[89ab]/.test(normalized)) return true; // Link-local fe80::/10
    if (normalized.startsWith('ff')) return true; // Multicast ff00::/8
    if (normalized.startsWith('2001:db8:')) return true; // Documentation
    return false;
  }

  return true;
}

const BLOCKED_WEBHOOK_HOST_PATTERNS = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^metadata$/i,
  /^metadata\.google\.internal$/i,
];

async function validateSafeWebhookUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { safe: false, reason: 'Missing webhook URL.' };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { safe: false, reason: 'Invalid webhook URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { safe: false, reason: 'Webhook URLs must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { safe: false, reason: 'Webhook URLs must not contain embedded credentials.' };
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname || BLOCKED_WEBHOOK_HOST_PATTERNS.some((re) => re.test(hostname))) {
    return { safe: false, reason: 'Webhook target host is not allowed.' };
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      return { safe: false, reason: 'Webhook target IP address is private or reserved.' };
    }
    return { safe: true, url: parsed.toString() };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return { safe: false, reason: 'Unable to resolve webhook hostname.' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { safe: false, reason: 'Webhook hostname resolves to a private or reserved IP.' };
      }
    }
    return { safe: true, url: parsed.toString() };
  } catch {
    return { safe: false, reason: 'DNS resolution failed for webhook hostname.' };
  }
}

// Server-side cryptographic secret for HMAC-SHA256 webhook signing (never derived solely from public IDs)
const WEBHOOK_SECRET_DOC_REF = adminDb.collection('_meta').doc('webhook_signing');
let cachedWebhookMasterSecret = process.env.WEBHOOK_SIGNING_SECRET || '';

async function getWebhookMasterSecret() {
  if (cachedWebhookMasterSecret) return cachedWebhookMasterSecret;
  try {
    const snap = await WEBHOOK_SECRET_DOC_REF.get();
    if (snap.exists && typeof snap.data()?.secretHex === 'string' && snap.data().secretHex.length >= 64) {
      cachedWebhookMasterSecret = snap.data().secretHex;
      return cachedWebhookMasterSecret;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    await WEBHOOK_SECRET_DOC_REF.create({
      secretHex: generated,
      createdAt: new Date().toISOString(),
    }).catch(async () => {
      const retry = await WEBHOOK_SECRET_DOC_REF.get();
      if (retry.exists && retry.data()?.secretHex) {
        cachedWebhookMasterSecret = retry.data().secretHex;
      }
    });
    if (!cachedWebhookMasterSecret) cachedWebhookMasterSecret = generated;
    return cachedWebhookMasterSecret;
  } catch {
    cachedWebhookMasterSecret = crypto.randomBytes(32).toString('hex');
    return cachedWebhookMasterSecret;
  }
}

async function computeWebhookSignature(wh, ownerId, timestamp, bodyStr) {
  const masterSecret = await getWebhookMasterSecret();
  const perWebhookKey = crypto
    .createHmac('sha256', masterSecret)
    .update(`${wh.id}:${ownerId}:${wh.signingLabel || 'isiform'}`)
    .digest();
  return crypto
    .createHmac('sha256', perWebhookKey)
    .update(`${timestamp}.${bodyStr}`)
    .digest('hex');
}

function isValidEncryptedEnvelope(env) {
  if (!env || typeof env !== 'object' || Array.isArray(env)) return false;
  if (env.version !== 'E2EE_V1' && env.version !== 'E2EE_V2') return false;
  if (typeof env.ephemeralPublicKey !== 'string' || env.ephemeralPublicKey.length < 32 || env.ephemeralPublicKey.length > 1024) {
    return false;
  }
  if (typeof env.iv !== 'string' || env.iv.length < 12 || env.iv.length > 64) return false;
  if (typeof env.ciphertext !== 'string' || env.ciphertext.length < 16 || env.ciphertext.length > 200_000) {
    return false;
  }
  if (env.version === 'E2EE_V2') {
    if (typeof env.salt !== 'string' || env.salt.length < 16 || env.salt.length > 64) return false;
  }
  return true;
}

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) return res.status(401).json({ error: 'Empty ID token.' });
  try {
    req.user = await adminAuth.verifyIdToken(idToken);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}

function safeJsonParse(str, fallback) {
  if (!str || typeof str !== 'string') return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

async function dispatchFormWebhooks(formId, ownerId, eventPayload) {
  try {
    const snap = await adminDb
      .collection('webhooks')
      .where('ownerId', '==', ownerId)
      .where('formId', '==', formId)
      .get();

    if (snap.empty) return;
    const bodyStr = JSON.stringify(eventPayload);
    const timestamp = Math.floor(Date.now() / 1000);

    await Promise.allSettled(
      snap.docs.map(async (docSnap) => {
        const wh = docSnap.data();
        if (!wh.isActive || !wh.url) return;

        const urlCheck = await validateSafeWebhookUrl(wh.url);
        let statusCode = 0;
        let deliveryStatus = 'failed';

        if (urlCheck.safe) {
          const signature = await computeWebhookSignature(wh, ownerId, timestamp, bodyStr);
          try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 5000);
            const resp = await fetch(urlCheck.url, {
              method: 'POST',
              redirect: 'manual',
              headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'isiform-webhook/1.0',
                'X-Isiform-Event': eventPayload.eventType || 'FORM_RESPONSE',
                'X-Isiform-Signature': `t=${timestamp},v1=${signature}`,
              },
              body: bodyStr,
              signal: controller.signal,
            });
            clearTimeout(timer);
            statusCode = resp.status;
            deliveryStatus = resp.status >= 200 && resp.status < 300 ? 'delivered' : 'failed';
          } catch {
            statusCode = 0;
            deliveryStatus = 'failed';
          }
        }

        await docSnap.ref.update({
          deliveryCount: FieldValue.increment(1),
          lastDeliveryStatus: deliveryStatus,
          lastDeliveryCode: statusCode,
          lastDeliveredAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      })
    );
  } catch (err) {
    console.error('Webhook dispatch error:', err);
  }
}

const STATS_DOC_REF = adminDb.collection('_meta').doc('stats');
let publicStatsCache = { data: null, expiresAt: 0 };
const STATS_RECONCILE_INTERVAL_MS = 10 * 60 * 1000; // Reconcile background breakdown at most every 10 minutes

function isFormCurrentlyActive(form, nowMs) {
  if (form.status !== 'PUBLISHED') return false;
  if (form.isClosed) return false;
  const settings = safeJsonParse(form.settingsJson, {});
  if (settings.closeDate && new Date(settings.closeDate).getTime() < nowMs) return false;
  if (
    Number(settings.submissionLimit) > 0 &&
    Number(form.submissionCount || 0) >= Number(settings.submissionLimit)
  ) {
    return false;
  }
  return true;
}

async function computeAndPersistPlatformStats() {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const metaSnap = await STATS_DOC_REF.get();
  const stored = metaSnap.exists ? metaSnap.data() : {};

  // Avoid scanning the entire /forms collection on frequent hits once seeded
  const lastReconciledMs = stored.lastReconciledAt ? Date.parse(stored.lastReconciledAt) : 0;
  if (
    metaSnap.exists &&
    typeof stored.totalPublishedEver === 'number' &&
    lastReconciledMs > 0 &&
    nowMs - lastReconciledMs < STATS_RECONCILE_INTERVAL_MS
  ) {
    return stored;
  }

  const formsSnap = await adminDb
    .collection('forms')
    .select('status', 'isClosed', 'publishedAt', 'submissionCount', 'settingsJson')
    .get();

  let activePublishedForms = 0;
  let closedOrExpiredPublishedForms = 0;
  let draftForms = 0;
  let currentPublishedEverDocs = 0;
  let currentSubmissionsSum = 0;

  formsSnap.docs.forEach((d) => {
    const f = d.data() || {};
    currentSubmissionsSum += Number(f.submissionCount || 0);
    const wasPublished = f.status === 'PUBLISHED' || Boolean(f.publishedAt);
    if (wasPublished) {
      currentPublishedEverDocs += 1;
      if (isFormCurrentlyActive(f, nowMs)) {
        activePublishedForms += 1;
      } else {
        closedOrExpiredPublishedForms += 1;
      }
    } else {
      draftForms += 1;
    }
  });

  const totalPublishedEver = Math.max(
    Number(stored.totalPublishedEver || 0),
    currentPublishedEverDocs
  );
  const deletedPublishedForms = Math.max(0, totalPublishedEver - currentPublishedEverDocs);
  const inactivePublishedForms = closedOrExpiredPublishedForms + deletedPublishedForms;
  const totalSubmissionsEver = Math.max(
    Number(stored.totalSubmissionsEver || 0),
    currentSubmissionsSum
  );

  const snapshot = {
    totalPublishedEver,
    activePublishedForms,
    inactivePublishedForms,
    closedOrExpiredPublishedForms,
    deletedPublishedForms,
    draftForms,
    totalFormsCurrent: formsSnap.size,
    totalSubmissionsEver,
    totalPublishActions: Math.max(Number(stored.totalPublishActions || 0), totalPublishedEver),
    lastReconciledAt: nowIso,
    updatedAt: nowIso,
  };

  await STATS_DOC_REF.set(snapshot, { merge: true }).catch((err) => {
    console.error('Background stats persist error:', err);
  });

  return snapshot;
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'isiform' });
});

// Public route: lifetime count of all published forms ever released (active or inactive);
// detailed breakdown is kept updated in Firestore (_meta/stats) in the background for future use.
app.get('/api/public/stats', statsRateLimit, async (_req, res) => {
  try {
    const now = Date.now();
    if (publicStatsCache.data && now < publicStatsCache.expiresAt) {
      return res.json(publicStatsCache.data);
    }
    const snapshot = await computeAndPersistPlatformStats();
    const publicPayload = {
      publishedFormsCount: snapshot.totalPublishedEver,
      totalPublishedEver: snapshot.totalPublishedEver,
    };
    publicStatsCache = { data: publicPayload, expiresAt: now + 30_000 };
    return res.json(publicPayload);
  } catch (err) {
    console.error('Public stats error:', err);
    return res.json({ publishedFormsCount: 0, totalPublishedEver: 0 });
  }
});

// Author route: promote draft blocks to published blocks
app.post('/api/forms/:formId/publish', requireAuth, async (req, res) => {
  try {
    const { formId } = req.params;
    const formRef = adminDb.collection('forms').doc(formId);
    const snap = await formRef.get();

    if (!snap.exists) return res.status(404).json({ error: 'Form not found.' });
    const formData = snap.data();
    if (formData.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Forbidden: you do not own this form.' });
    }

    const incomingBlocks = Array.isArray(req.body?.blocks)
      ? req.body.blocks
      : safeJsonParse(formData.draftBlocksJson, []);

    const envelopeCheck = validateBlockStream(incomingBlocks);
    if (!envelopeCheck.valid) {
      return res.status(envelopeCheck.status).json({ error: envelopeCheck.error });
    }

    const isFirstPublish = !formData.publishedAt && formData.status !== 'PUBLISHED';
    const normalized = normalizeBlockStream(incomingBlocks);
    const existingQuestions = safeJsonParse(formData.questionsJson, []);
    const reconciled = reconcileQuestions(normalized, existingQuestions);
    const title = extractFormTitle(normalized);
    const now = new Date().toISOString();
    const serializedBlocks = JSON.stringify(normalized);
    const serializedQuestions = JSON.stringify(reconciled);

    if (serializedBlocks.length > 250_000 || serializedQuestions.length > 100_000) {
      return res.status(413).json({ error: 'Form schema exceeds maximum allowed size.' });
    }

    await formRef.update({
      title,
      status: 'PUBLISHED',
      hasDraftBlocks: false,
      draftBlocksJson: serializedBlocks,
      publishedBlocksJson: serializedBlocks,
      questionsJson: serializedQuestions,
      publishedAt: formData.publishedAt || now,
      updatedAt: now,
    });

    await STATS_DOC_REF.set(
      {
        ...(isFirstPublish ? { totalPublishedEver: FieldValue.increment(1) } : {}),
        totalPublishActions: FieldValue.increment(1),
        lastPublishedAt: now,
        updatedAt: now,
      },
      { merge: true }
    ).catch((err) => console.error('Publish stats update error:', err));
    publicStatsCache.expiresAt = 0;

    return res.json({
      id: formId,
      title,
      status: 'PUBLISHED',
      hasDraftBlocks: false,
      questions: reconciled,
      publishedAt: formData.publishedAt || now,
    });
  } catch (err) {
    console.error('Publish error:', err);
    return res.status(500).json({ error: 'Failed to publish form.' });
  }
});

// Author route: Submission Workflow Status Tracker update
const ALLOWED_WORKFLOW_STATUSES = new Set([
  'Submitted',
  'Under Review',
  'Approved',
  'Action Required',
]);

app.patch('/api/submissions/:submissionId/status', requireAuth, async (req, res) => {
  try {
    const { submissionId } = req.params;
    const subRef = adminDb.collection('submissions').doc(submissionId);
    const snap = await subRef.get();
    if (!snap.exists) return res.status(404).json({ error: 'Submission not found.' });
    const sub = snap.data();
    if (sub.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Forbidden: you do not own this submission.' });
    }

    const nextStatus = ALLOWED_WORKFLOW_STATUSES.has(req.body?.workflowStatus)
      ? req.body.workflowStatus
      : 'Submitted';
    const statusNote = String(req.body?.statusNote || '').slice(0, 280);

    const existingHidden = safeJsonParse(sub.hiddenFieldsJson, {});
    const updatedHidden = {
      ...existingHidden,
      _workflowStatus: nextStatus,
      _workflowNote: statusNote,
      _workflowUpdatedAt: new Date().toISOString(),
    };

    await subRef.update({
      hiddenFieldsJson: JSON.stringify(updatedHidden),
    });

    return res.json({
      id: submissionId,
      workflowStatus: nextStatus,
      statusNote,
      updatedAt: updatedHidden._workflowUpdatedAt,
    });
  } catch (err) {
    console.error('Workflow status update error:', err);
    return res.status(500).json({ error: 'Failed to update workflow status.' });
  }
});

// Public route: Non-PII Submission Receipt & Status Tracker (/track/:submissionId)
app.get('/api/public/track/:submissionId', trackRateLimit, async (req, res) => {
  try {
    const { submissionId } = req.params;
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(submissionId)) {
      return res.status(400).json({ error: 'Invalid reference ID.' });
    }
    const subSnap = await adminDb.collection('submissions').doc(submissionId).get();
    if (!subSnap.exists) {
      return res.status(404).json({ error: 'Reference ID not found.' });
    }
    const sub = subSnap.data();
    const formSnap = await adminDb.collection('forms').doc(sub.formId).get();
    const formTitle = formSnap.exists ? formSnap.data().title : 'Form Submission';
    const formSettings = formSnap.exists ? safeJsonParse(formSnap.data().settingsJson, {}) : {};

    if (formSettings.enableStatusTracker === false) {
      return res.status(403).json({ error: 'Status tracking is disabled for this form.' });
    }

    const hiddenMeta = safeJsonParse(sub.hiddenFieldsJson, {});
    const parsedResponses = safeJsonParse(sub.responsesJson, []);
    const isEncrypted = Boolean(
      parsedResponses &&
        !Array.isArray(parsedResponses) &&
        (parsedResponses.version === 'E2EE_V1' || parsedResponses.version === 'E2EE_V2')
    );

    return res.json({
      submissionId: sub.id,
      formId: sub.formId,
      formTitle,
      submittedAt: sub.submittedAt,
      isEncrypted,
      workflowStatus: hiddenMeta._workflowStatus || 'Submitted',
      statusNote: hiddenMeta._workflowNote || '',
      updatedAt: hiddenMeta._workflowUpdatedAt || sub.submittedAt,
    });
  } catch (err) {
    console.error('Track lookup error:', err);
    return res.status(500).json({ error: 'Failed to check submission status.' });
  }
});

// Author route: test webhook (protected against SSRF and rate-limited)
app.post('/api/webhooks/:webhookId/test', requireAuth, webhookTestRateLimit, async (req, res) => {
  try {
    const { webhookId } = req.params;
    const whRef = adminDb.collection('webhooks').doc(webhookId);
    const snap = await whRef.get();
    if (!snap.exists) return res.status(404).json({ error: 'Webhook not found.' });
    const wh = snap.data();
    if (wh.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Forbidden: you do not own this webhook.' });
    }

    const urlCheck = await validateSafeWebhookUrl(wh.url);
    if (!urlCheck.safe) {
      return res.status(400).json({ error: `Webhook blocked: ${urlCheck.reason}` });
    }

    const sampleEvent = {
      eventId: `evt_${createShortId(10)}`,
      eventType: 'FORM_RESPONSE',
      createdAt: new Date().toISOString(),
      testMode: true,
      data: {
        responseId: `sub_${createShortId(8)}`,
        formId: wh.formId,
        submittedAt: new Date().toISOString(),
        fields: [
          { key: 'DEMO01', label: 'Sample Question', type: 'INPUT_TEXT', value: 'isiform test ping' },
        ],
      },
    };

    const bodyStr = JSON.stringify(sampleEvent);
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = await computeWebhookSignature(wh, wh.ownerId, timestamp, bodyStr);

    let statusCode = 0;
    let deliveryStatus = 'failed';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(urlCheck.url, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'isiform-webhook/1.0',
          'X-Isiform-Event': 'FORM_RESPONSE',
          'X-Isiform-Signature': `t=${timestamp},v1=${signature}`,
        },
        body: bodyStr,
        signal: controller.signal,
      });
      clearTimeout(timer);
      statusCode = resp.status;
      deliveryStatus = resp.status >= 200 && resp.status < 300 ? 'delivered' : 'failed';
    } catch {
      statusCode = 0;
      deliveryStatus = 'failed';
    }

    const now = new Date().toISOString();
    await whRef.update({
      deliveryCount: FieldValue.increment(1),
      lastDeliveryStatus: deliveryStatus,
      lastDeliveryCode: statusCode,
      lastDeliveredAt: now,
      updatedAt: now,
    });

    return res.json({
      deliveryStatus,
      statusCode,
      signatureHeader: `t=${timestamp},v1=${signature.slice(0, 16)}...`,
    });
  } catch (err) {
    console.error('Webhook test error:', err);
    return res.status(500).json({ error: 'Failed to dispatch test webhook.' });
  }
});

// Public Respondent route: fetch published schema ONLY
app.get('/api/public/forms/:formId', publicFormRateLimit, async (req, res) => {
  try {
    const { formId } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(formId)) {
      return res.status(400).json({ error: 'Invalid form ID.' });
    }
    const snap = await adminDb.collection('forms').doc(formId).get();
    if (!snap.exists) return res.status(404).json({ error: 'Form not found.' });
    const form = snap.data();
    if (form.status !== 'PUBLISHED') {
      return res.status(404).json({ error: 'This form has not been published yet.' });
    }

    const settings = safeJsonParse(form.settingsJson, {});
    const blocks = safeJsonParse(form.publishedBlocksJson, []);
    const questions = safeJsonParse(form.questionsJson, []);

    let closedReason = null;
    if (form.isClosed) {
      closedReason = settings.closeMessage || 'This form is currently closed to new responses.';
    } else if (settings.closeDate && new Date(settings.closeDate).getTime() < Date.now()) {
      closedReason = settings.closeMessage || 'The closing date for this form has passed.';
    } else if (
      Number(settings.submissionLimit) > 0 &&
      Number(form.submissionCount || 0) >= Number(settings.submissionLimit)
    ) {
      closedReason = settings.closeMessage || 'This form has reached its maximum response limit.';
    }

    return res.json({
      id: form.id,
      title: form.title,
      isClosed: Boolean(closedReason),
      closedMessage: closedReason,
      blocks,
      questions,
      settings: {
        language: settings.language || 'en',
        submitButtonLabel: settings.submitButtonLabel || 'Submit',
        accentColor: settings.accentColor || '#111111',
        redirectOnCompletion: sanitizeRedirectUrl(settings.redirectOnCompletion),
        e2eeEnabled: Boolean(settings.e2eeEnabled && settings.e2eePublicKey),
        e2eePublicKey: settings.e2eeEnabled ? settings.e2eePublicKey || '' : '',
        enableReceipt: settings.enableReceipt !== false,
        enableStatusTracker: settings.enableStatusTracker !== false,
        allowPrefillLock: settings.allowPrefillLock !== false,
      },
      publishedAt: form.publishedAt,
    });
  } catch (err) {
    console.error('Public form fetch error:', err);
    return res.status(500).json({ error: 'Failed to load published form.' });
  }
});

// Helper: commit submission + increment counter atomically when submissionLimit > 0
async function persistSubmissionWithLimitCheck(formRef, submissionId, submissionDoc, submissionLimit, closeMessage) {
  const limit = Number(submissionLimit) || 0;
  const subRef = adminDb.collection('submissions').doc(submissionId);
  if (limit > 0) {
    await adminDb.runTransaction(async (tx) => {
      const freshSnap = await tx.get(formRef);
      if (!freshSnap.exists) {
        const err = new Error('Form not found.');
        err.statusCode = 404;
        throw err;
      }
      const fresh = freshSnap.data();
      if (fresh.isClosed || Number(fresh.submissionCount || 0) >= limit) {
        const err = new Error(closeMessage || 'This form has reached its submission limit.');
        err.statusCode = 403;
        throw err;
      }
      tx.set(subRef, submissionDoc);
      tx.update(formRef, { submissionCount: FieldValue.increment(1) });
    });
  } else {
    await subRef.set(submissionDoc);
    await formRef.update({ submissionCount: FieldValue.increment(1) });
  }
}

// Public Respondent route: supports both standard server-validated submissions and E2EE ciphertext submissions
app.post('/api/public/forms/:formId/respond', respondRateLimit, async (req, res) => {
  try {
    const { formId } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(formId)) {
      return res.status(400).json({ error: 'Invalid form ID.' });
    }
    const formRef = adminDb.collection('forms').doc(formId);
    const snap = await formRef.get();
    if (!snap.exists) return res.status(404).json({ error: 'Form not found.' });
    const form = snap.data();
    if (form.status !== 'PUBLISHED') {
      return res.status(403).json({ error: 'Form is not accepting live responses.' });
    }

    if (req.body?._hp_website && String(req.body._hp_website).trim() !== '') {
      return res.status(400).json({ error: 'Automated submission rejected.' });
    }

    const settings = safeJsonParse(form.settingsJson, {});
    if (form.isClosed) {
      return res.status(403).json({ error: settings.closeMessage || 'This form is closed.' });
    }
    if (settings.closeDate && new Date(settings.closeDate).getTime() < Date.now()) {
      return res.status(403).json({ error: settings.closeMessage || 'This form has passed its close date.' });
    }
    if (
      Number(settings.submissionLimit) > 0 &&
      Number(form.submissionCount || 0) >= Number(settings.submissionLimit)
    ) {
      return res.status(403).json({ error: settings.closeMessage || 'This form has reached its submission limit.' });
    }

    const safeRedirect = sanitizeRedirectUrl(settings.redirectOnCompletion);
    const submissionId = `sub_${createShortId(12)}`;
    const respondentId =
      typeof req.body?.respondentId === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(req.body.respondentId)
        ? req.body.respondentId
        : `resp_${createShortId(10)}`;
    const submittedAt = new Date().toISOString();

    // Branch A: End-to-End Encrypted Storage Mode (zero-knowledge ciphertext envelope)
    if (settings.e2eeEnabled && settings.e2eePublicKey) {
      const env = req.body?.encryptedEnvelope;
      if (!isValidEncryptedEnvelope(env)) {
        return res.status(400).json({
          error: 'This form requires a valid End-to-End Encrypted submission payload within size limits.',
        });
      }

      const cleanEnv = {
        version: env.version,
        algorithm: typeof env.algorithm === 'string' ? env.algorithm.slice(0, 64) : 'ECDH-P256-AES256GCM',
        ephemeralPublicKey: env.ephemeralPublicKey,
        ...(env.salt ? { salt: env.salt } : {}),
        iv: env.iv,
        ciphertext: env.ciphertext,
      };
      const serializedEnv = JSON.stringify(cleanEnv);
      if (serializedEnv.length > 200_000) {
        return res.status(413).json({ error: 'Encrypted submission exceeds maximum allowed size.' });
      }

      const submissionDoc = {
        id: submissionId,
        formId,
        ownerId: form.ownerId,
        respondentId,
        uniqueKeyHash: '',
        isCompleted: true,
        responsesJson: serializedEnv,
        calculatedFieldsJson: JSON.stringify({ encrypted: true }),
        hiddenFieldsJson: JSON.stringify({
          _workflowStatus: 'Submitted',
          _workflowNote: '',
          _workflowUpdatedAt: submittedAt,
          _storageMode: cleanEnv.version,
        }),
        submittedAt,
      };

      await persistSubmissionWithLimitCheck(
        formRef,
        submissionId,
        submissionDoc,
        settings.submissionLimit,
        settings.closeMessage
      );
      STATS_DOC_REF.set(
        { totalSubmissionsEver: FieldValue.increment(1), updatedAt: submittedAt },
        { merge: true }
      ).catch(() => {});

      dispatchFormWebhooks(formId, form.ownerId, {
        eventId: `evt_${createShortId(10)}`,
        eventType: 'FORM_RESPONSE_ENCRYPTED',
        createdAt: submittedAt,
        data: {
          responseId: submissionId,
          submissionId,
          formId,
          formName: form.title,
          version: cleanEnv.version,
          encryptedSubmission: cleanEnv,
        },
      });

      return res.status(201).json({
        submissionId,
        submittedAt,
        isEncrypted: true,
        redirectUrl: safeRedirect,
      });
    }

    // Branch B: Standard Storage Mode (Server-side engine validation & CALCULATE recomputation)
    const publishedBlocks = safeJsonParse(form.publishedBlocksJson, []);
    const questions = safeJsonParse(form.questionsJson, []);
    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const queryParams =
      req.body?.queryParams && typeof req.body.queryParams === 'object' ? req.body.queryParams : {};

    const verified = buildAndVerifySubmission({
      blocks: publishedBlocks,
      questions,
      answers,
      queryParams,
      metadata: { formTitle: form.title, now: Date.now() },
    });

    if (!verified.valid) {
      return res.status(422).json({
        error: 'Validation failed on one or more required or formatted fields.',
        validationErrors: verified.errors,
      });
    }

    const serializedResponses = JSON.stringify(verified.responses);
    if (serializedResponses.length > 200_000) {
      return res.status(413).json({ error: 'Submission payload exceeds maximum allowed size.' });
    }

    let uniqueKeyHash = '';
    if (settings.uniqueSubmissionKey) {
      const targetResp = verified.responses.find(
        (r) =>
          r.fieldUuid === settings.uniqueSubmissionKey ||
          r.questionId === settings.uniqueSubmissionKey
      );
      if (targetResp && targetResp.answer) {
        uniqueKeyHash = crypto
          .createHash('sha256')
          .update(`${formId}:${String(targetResp.answer).trim().toLowerCase()}`)
          .digest('hex');
        const dupSnap = await adminDb
          .collection('submissions')
          .where('formId', '==', formId)
          .where('uniqueKeyHash', '==', uniqueKeyHash)
          .limit(1)
          .get();
        if (!dupSnap.empty) {
          return res.status(409).json({
            error: 'A response with this unique identifier has already been submitted.',
          });
        }
      }
    }

    const submissionDoc = {
      id: submissionId,
      formId,
      ownerId: form.ownerId,
      respondentId,
      uniqueKeyHash,
      isCompleted: true,
      responsesJson: serializedResponses,
      calculatedFieldsJson: JSON.stringify(verified.calculatedFields),
      hiddenFieldsJson: JSON.stringify({
        ...verified.hiddenFields,
        _workflowStatus: 'Submitted',
        _workflowNote: '',
        _workflowUpdatedAt: submittedAt,
      }),
      submittedAt,
    };

    await persistSubmissionWithLimitCheck(
      formRef,
      submissionId,
      submissionDoc,
      settings.submissionLimit,
      settings.closeMessage
    );
    STATS_DOC_REF.set(
      { totalSubmissionsEver: FieldValue.increment(1), updatedAt: submittedAt },
      { merge: true }
    ).catch(() => {});

    dispatchFormWebhooks(formId, form.ownerId, {
      eventId: `evt_${createShortId(10)}`,
      eventType: 'FORM_RESPONSE',
      createdAt: submittedAt,
      data: {
        responseId: submissionId,
        submissionId,
        respondentId,
        formId,
        formName: form.title,
        createdAt: submittedAt,
        fields: verified.responses.map((r) => ({
          key: r.questionId,
          fieldUuid: r.fieldUuid,
          label: r.title,
          type: r.type,
          category: r.fieldCategory,
          value: r.answer,
        })),
      },
    });

    return res.status(201).json({
      submissionId,
      submittedAt,
      calculatedFields: verified.calculatedFields,
      redirectUrl: safeRedirect,
    });
  } catch (err) {
    if (err?.statusCode === 403 || err?.statusCode === 404) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('Submission error:', err);
    return res.status(500).json({ error: 'Failed to record form response.' });
  }
});

const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(PORT, HOST, () => {
  console.log(`isiform server listening at http://localhost:${PORT}`);
});
