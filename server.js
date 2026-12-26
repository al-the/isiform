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
  extractFormDescription,
  buildFormShareMeta,
  injectFormMetaIntoHtml,
  reconcileQuestions,
  buildAndVerifySubmission,
  createShortId,
} from './shared/engine.js';
import {
  AI_PLUGIN_VERSION,
  MCP_TOOLS,
  MCP_PROMPTS,
  getAiCatalog,
  compileFieldSpecToBlocks,
  validateAndNormalizeAiFormInput,
  summarizeFormForAi,
  buildOpenApiSpec,
  buildAiPluginManifest,
} from './shared/ai-plugin.js';
import {
  isValidEmailAddress,
  buildOwnerNotificationEmail,
} from './shared/email.js';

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

async function countTotalAuthUsers() {
  let total = 0;
  let pageToken;
  try {
    do {
      const res = await adminAuth.listUsers(1000, pageToken);
      total += res.users.length;
      pageToken = res.pageToken;
    } while (pageToken);
    return total;
  } catch (err) {
    console.error('Auth user count error:', err);
    return null;
  }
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
    typeof stored.totalUsers === 'number' &&
    lastReconciledMs > 0 &&
    nowMs - lastReconciledMs < STATS_RECONCILE_INTERVAL_MS
  ) {
    return stored;
  }

  const [formsSnap, authUserCount] = await Promise.all([
    adminDb
      .collection('forms')
      .select('status', 'isClosed', 'publishedAt', 'submissionCount', 'settingsJson')
      .get(),
    countTotalAuthUsers(),
  ]);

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
  const totalUsers =
    authUserCount !== null ? authUserCount : Number(stored.totalUsers || 0);

  const snapshot = {
    totalPublishedEver,
    activePublishedForms,
    inactivePublishedForms,
    closedOrExpiredPublishedForms,
    deletedPublishedForms,
    draftForms,
    totalFormsCurrent: formsSnap.size,
    totalSubmissionsEver,
    totalUsers,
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
      isClosed: false,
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

// Author route: suspend or resume a published form (sets isClosed)
async function handleSuspendFormRoute(req, res) {
  try {
    const { formId } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(formId)) {
      return res.status(400).json({ error: 'Invalid form ID.' });
    }
    const formRef = adminDb.collection('forms').doc(formId);
    const snap = await formRef.get();

    if (!snap.exists) return res.status(404).json({ error: 'Form not found.' });
    const formData = snap.data();
    if (formData.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Forbidden: you do not own this form.' });
    }

    const suspended = req.body?.suspended !== undefined ? Boolean(req.body.suspended) : true;
    const now = new Date().toISOString();
    await formRef.update({
      isClosed: suspended,
      updatedAt: now,
    });
    publicStatsCache.expiresAt = 0;

    return res.json({
      id: formId,
      status: formData.status,
      isClosed: suspended,
      updatedAt: now,
    });
  } catch (err) {
    console.error('Suspend error:', err);
    return res.status(500).json({ error: 'Failed to update form suspension status.' });
  }
}

app.post('/api/forms/:formId/suspend', requireAuth, handleSuspendFormRoute);
app.post('/api/forms/:formId/unpublish', requireAuth, handleSuspendFormRoute);

// Author route: Submission Workflow Status Tracker update
const ALLOWED_WORKFLOW_STATUSES = new Set([
  'Submitted',
  'Under Review',
  'Approved',
  'Action Required',
]);

app.get('/api/forms/:formId/verify-owner', requireAuth, async (req, res) => {
  try {
    const formId = String(req.params.formId || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,40}$/.test(formId)) {
      return res.status(400).json({ error: 'Invalid form ID.' });
    }
    const snap = await adminDb.collection('forms').doc(formId).get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Form not found.' });
    }
    if (snap.data()?.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    return res.json({ ok: true, formId });
  } catch (err) {
    console.error('verify-owner error:', err);
    return res.status(500).json({ error: 'Unable to verify ownership.' });
  }
});

app.put('/api/forms/:formId/owner-notification', requireAuth, async (req, res) => {
  try {
    const formId = String(req.params.formId || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,40}$/.test(formId)) {
      return res.status(400).json({ error: 'Invalid form ID.' });
    }
    const formRef = adminDb.collection('forms').doc(formId);
    const snap = await formRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Form not found.' });
    }
    const formData = snap.data();
    if (formData?.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    const enabled = Boolean(req.body?.enabled);
    let ownerEmail = typeof req.user?.email === 'string' ? req.user.email.trim() : '';
    if (!ownerEmail) {
      const userRecord = await adminAuth.getUser(req.user.uid).catch(() => null);
      ownerEmail = typeof userRecord?.email === 'string' ? userRecord.email.trim() : '';
    }
    if (enabled && !isValidEmailAddress(ownerEmail)) {
      return res.status(400).json({
        error: 'Your sign-in account does not have a verified email address.',
      });
    }

    const existingSettings = safeJsonParse(formData.settingsJson, {});
    const mergedSettings = {
      ...existingSettings,
      notifyOwnerByEmail: enabled,
    };
    const serializedSettings = JSON.stringify(mergedSettings);
    if (serializedSettings.length > 20_000) {
      return res.status(413).json({ error: 'Form settings exceed maximum allowed size.' });
    }

    await formRef.update({
      settingsJson: serializedSettings,
      updatedAt: new Date().toISOString(),
    });

    return res.json(
      enabled
        ? { ok: true, formId, enabled: true, ownerEmail }
        : { ok: true, formId, enabled: false }
    );
  } catch (err) {
    console.error('owner-notification update error:', err);
    return res.status(500).json({ error: 'Failed to update owner email notification setting.' });
  }
});

async function dispatchOwnerNotificationFromServer({
  req,
  form,
  settings,
  submissionId,
  submittedAt,
  isEncrypted,
}) {
  if (!settings?.notifyOwnerByEmail) return;
  if (!process.env.RESEND_API_KEY) return;
  if (req.get('x-isiform-worker-email') === '1') return;

  try {
    const ownerRecord = await adminAuth.getUser(form.ownerId);
    const ownerEmail = typeof ownerRecord?.email === 'string' ? ownerRecord.email.trim() : '';
    if (!isValidEmailAddress(ownerEmail)) return;

    const origin = resolveRequestBaseUrl(req);
    const trackUrl =
      settings.enableStatusTracker !== false
        ? `${origin}/track/${encodeURIComponent(submissionId)}`
        : '';

    const message = buildOwnerNotificationEmail({
      formTitle: form.title || 'Untitled form',
      formId: form.id || '',
      submissionId,
      submittedAt,
      isEncrypted,
      workspaceUrl: origin,
      trackUrl,
    });

    const fromAddress = process.env.EMAIL_FROM || 'isiform <noreply@isiform.dev>';
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [ownerEmail],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
  } catch (err) {
    console.error('Owner email notification error:', err);
  }
}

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
      closedReason = settings.closeMessage || 'This form is currently suspended and not accepting responses.';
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
      description: extractFormDescription(blocks),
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
        autoEmailReceipt: settings.autoEmailReceipt !== false,
        notifyOwnerByEmail: Boolean(settings.notifyOwnerByEmail),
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

      dispatchOwnerNotificationFromServer({
        req,
        form,
        settings,
        submissionId,
        submittedAt,
        isEncrypted: true,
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

    dispatchOwnerNotificationFromServer({
      req,
      form,
      settings,
      submissionId,
      submittedAt,
      isEncrypted: false,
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

// =====================================================================
// AI Form Designer Plugin API (ChatGPT Actions, Gemini, MCP, Agents)
// =====================================================================
const AI_TOKENS_COLLECTION = '_ai_tokens';
const aiApiRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  keyFn: (req) => req.user?.uid || getClientIp(req),
});

function hashAiToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function resolveRequestBaseUrl(req) {
  const fwdProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim();
  const fwdHost = String(req.get('x-forwarded-host') || '').split(',')[0].trim();
  const proto = fwdProto === 'https' || fwdProto === 'http' ? fwdProto : req.protocol || 'https';
  const host = fwdHost || req.get('host') || 'isiform.dev';
  return `${proto}://${host}`;
}

function isSafeTokenMatch(storedHash, candidateHash) {
  try {
    const a = Buffer.from(String(storedHash || ''), 'hex');
    const b = Buffer.from(String(candidateHash || ''), 'hex');
    if (a.length !== 32 || b.length !== 32) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

async function requireAuthOrAiToken(req, res, next) {
  const apiKeyHeader = String(req.headers['x-isiform-api-key'] || '').trim();
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const candidate = apiKeyHeader || bearer;

  if (!candidate) {
    return res.status(401).json({
      error: 'Authentication required. Provide Authorization: Bearer isf_ai_... or X-Isiform-API-Key.',
    });
  }

  // Personal AI Access Token (prefixed with isf_ai_)
  if (candidate.startsWith('isf_ai_')) {
    try {
      const tokenHash = hashAiToken(candidate);
      const snap = await adminDb
        .collection(AI_TOKENS_COLLECTION)
        .where('tokenHash', '==', tokenHash)
        .limit(1)
        .get();

      if (snap.empty) {
        return res.status(401).json({ error: 'Invalid or revoked AI access token.' });
      }
      const docSnap = snap.docs[0];
      const tokenData = docSnap.data();
      if (tokenData.revokedAt || !isSafeTokenMatch(tokenData.tokenHash, tokenHash)) {
        return res.status(401).json({ error: 'AI access token has been revoked.' });
      }

      req.user = {
        uid: tokenData.ownerId,
        authMethod: 'ai_token',
        tokenId: docSnap.id,
        scopes: Array.isArray(tokenData.scopes) ? tokenData.scopes : ['forms:read', 'forms:write', 'submissions:read'],
      };

      // Best-effort lastUsedAt update without blocking the response
      docSnap.ref.update({ lastUsedAt: new Date().toISOString() }).catch(() => {});
      return next();
    } catch (err) {
      console.error('AI token auth error:', err);
      return res.status(500).json({ error: 'Failed to verify AI access token.' });
    }
  }

  // Fallback to standard Firebase ID Token
  try {
    const decoded = await adminAuth.verifyIdToken(candidate);
    req.user = {
      ...decoded,
      authMethod: 'firebase_id_token',
      scopes: ['forms:read', 'forms:write', 'submissions:read'],
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

// Scoped CORS for AI plugin discovery, ChatGPT Actions, Gemini & remote MCP clients
app.use('/api/ai', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Isiform-API-Key, Mcp-Session-Id'
  );
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

// Public discovery endpoints
app.get('/api/ai/manifest.json', aiApiRateLimit, (req, res) => {
  res.json(buildAiPluginManifest({ baseUrl: resolveRequestBaseUrl(req) }));
});

app.get('/api/ai/openapi.json', aiApiRateLimit, (req, res) => {
  res.json(buildOpenApiSpec({ baseUrl: resolveRequestBaseUrl(req) }));
});

app.get('/api/ai/catalog', aiApiRateLimit, (_req, res) => {
  res.json(getAiCatalog());
});

// Owner-only AI access token management (strictly requires Firebase ID token)
app.get('/api/ai/tokens', requireAuth, async (req, res) => {
  try {
    const snap = await adminDb
      .collection(AI_TOKENS_COLLECTION)
      .where('ownerId', '==', req.user.uid)
      .get();
    const tokens = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((t) => !t.revokedAt)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .map((t) => ({
        id: t.id,
        label: t.label,
        prefix: t.prefix,
        scopes: t.scopes || ['forms:read', 'forms:write', 'submissions:read'],
        createdAt: t.createdAt || '',
        lastUsedAt: t.lastUsedAt || '',
      }));
    return res.json({ tokens });
  } catch (err) {
    console.error('List AI tokens error:', err);
    return res.status(500).json({ error: 'Failed to load AI access tokens.' });
  }
});

app.post('/api/ai/tokens', requireAuth, aiApiRateLimit, async (req, res) => {
  try {
    const label = String(req.body?.label || 'AI Form Designer Token').trim().slice(0, 80);
    if (!label) {
      return res.status(400).json({ error: 'Token label is required.' });
    }
    const existingSnap = await adminDb
      .collection(AI_TOKENS_COLLECTION)
      .where('ownerId', '==', req.user.uid)
      .get();
    const activeCount = existingSnap.docs.filter((d) => !d.data().revokedAt).length;
    if (activeCount >= 10) {
      return res.status(400).json({ error: 'Maximum of 10 active AI tokens per account. Revoke an unused token first.' });
    }

    const secret = crypto.randomBytes(24).toString('base64url');
    const plaintextToken = `isf_ai_${secret}`;
    const tokenHash = hashAiToken(plaintextToken);
    const tokenId = `tok_${createShortId(10)}`;
    const now = new Date().toISOString();
    const record = {
      id: tokenId,
      ownerId: req.user.uid,
      label,
      prefix: `${plaintextToken.slice(0, 12)}...`,
      tokenHash,
      scopes: ['forms:read', 'forms:write', 'submissions:read'],
      createdAt: now,
      lastUsedAt: '',
      revokedAt: '',
    };

    await adminDb.collection(AI_TOKENS_COLLECTION).doc(tokenId).set(record);
    return res.status(201).json({
      id: tokenId,
      label,
      prefix: record.prefix,
      scopes: record.scopes,
      createdAt: now,
      token: plaintextToken,
    });
  } catch (err) {
    console.error('Create AI token error:', err);
    return res.status(500).json({ error: 'Failed to create AI access token.' });
  }
});

app.delete('/api/ai/tokens/:tokenId', requireAuth, async (req, res) => {
  try {
    const { tokenId } = req.params;
    const ref = adminDb.collection(AI_TOKENS_COLLECTION).doc(tokenId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Token not found.' });
    if (snap.data().ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Forbidden: you do not own this token.' });
    }
    await ref.update({ revokedAt: new Date().toISOString() });
    return res.json({ id: tokenId, revoked: true });
  } catch (err) {
    console.error('Revoke AI token error:', err);
    return res.status(500).json({ error: 'Failed to revoke AI access token.' });
  }
});

// Shared server-side form operations used by both REST v1 and MCP JSON-RPC
async function aiListForms(ownerId, origin) {
  const snap = await adminDb.collection('forms').where('ownerId', '==', ownerId).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .map((f) => summarizeFormForAi(f, { origin, includeBlocks: false }));
}

async function aiGetForm(ownerId, formId, origin, includeBlocks = false) {
  const snap = await adminDb.collection('forms').doc(String(formId || '')).get();
  if (!snap.exists) {
    const err = new Error('Form not found.');
    err.statusCode = 404;
    throw err;
  }
  const data = { id: snap.id, ...snap.data() };
  if (data.ownerId !== ownerId) {
    const err = new Error('Forbidden: you do not own this form.');
    err.statusCode = 403;
    throw err;
  }
  return summarizeFormForAi(data, { origin, includeBlocks });
}

async function aiCreateForm(ownerId, input, origin) {
  const compiled = validateAndNormalizeAiFormInput(input || {}, []);
  const serializedBlocks = JSON.stringify(compiled.blocks);
  const serializedQuestions = JSON.stringify(compiled.questions);
  if (serializedBlocks.length > 250_000 || serializedQuestions.length > 100_000) {
    const err = new Error('Form schema exceeds maximum allowed size.');
    err.statusCode = 413;
    throw err;
  }

  let formId = createShortId(6);
  for (let i = 0; i < 4; i++) {
    const existsSnap = await adminDb.collection('forms').doc(formId).get();
    if (!existsSnap.exists) break;
    formId = createShortId(7);
  }

  const shouldPublish = Boolean(input?.publish);
  const now = new Date().toISOString();
  const docData = {
    id: formId,
    ownerId,
    title: compiled.title,
    status: shouldPublish ? 'PUBLISHED' : 'DRAFT',
    hasDraftBlocks: !shouldPublish,
    isClosed: false,
    draftBlocksJson: serializedBlocks,
    publishedBlocksJson: shouldPublish ? serializedBlocks : '[]',
    questionsJson: serializedQuestions,
    settingsJson: JSON.stringify({ language: 'en', e2eeEnabled: false }),
    submissionCount: 0,
    createdAt: now,
    updatedAt: now,
    publishedAt: shouldPublish ? now : '',
  };

  await adminDb.collection('forms').doc(formId).set(docData);
  if (shouldPublish) {
    await STATS_DOC_REF.set(
      {
        totalPublishedEver: FieldValue.increment(1),
        totalPublishActions: FieldValue.increment(1),
        lastPublishedAt: now,
        updatedAt: now,
      },
      { merge: true }
    ).catch(() => {});
    publicStatsCache.expiresAt = 0;
  }

  return summarizeFormForAi(docData, { origin, includeBlocks: false });
}

async function aiUpdateForm(ownerId, formId, input, origin) {
  const formRef = adminDb.collection('forms').doc(String(formId || ''));
  const snap = await formRef.get();
  if (!snap.exists) {
    const err = new Error('Form not found.');
    err.statusCode = 404;
    throw err;
  }
  const existing = { id: snap.id, ...snap.data() };
  if (existing.ownerId !== ownerId) {
    const err = new Error('Forbidden: you do not own this form.');
    err.statusCode = 403;
    throw err;
  }

  const existingBlocks = safeJsonParse(existing.draftBlocksJson, []);
  const existingQuestions = safeJsonParse(existing.questionsJson, []);
  let nextBlocks = existingBlocks;
  let nextQuestions = existingQuestions;
  let nextTitle = existing.title || 'Untitled Form';
  let blocksChanged = false;

  if (Array.isArray(input?.blocks) && input.blocks.length > 0) {
    const compiled = validateAndNormalizeAiFormInput({ title: input.title, blocks: input.blocks }, existingQuestions);
    nextBlocks = compiled.blocks;
    nextQuestions = compiled.questions;
    nextTitle = compiled.title;
    blocksChanged = true;
  } else if (Array.isArray(input?.fields)) {
    const compiled = validateAndNormalizeAiFormInput(
      { title: input.title || nextTitle, description: input.description || '', fields: input.fields },
      existingQuestions
    );
    nextBlocks = compiled.blocks;
    nextQuestions = compiled.questions;
    nextTitle = compiled.title;
    blocksChanged = true;
  } else if (Array.isArray(input?.appendFields) && input.appendFields.length > 0) {
    const appended = [];
    for (const f of input.appendFields) {
      appended.push(...compileFieldSpecToBlocks(f));
    }
    const merged = [...existingBlocks, ...appended];
    const check = validateBlockStream(merged);
    if (!check.valid) {
      const err = new Error(check.error);
      err.statusCode = check.status || 400;
      throw err;
    }
    nextBlocks = normalizeBlockStream(merged);
    nextQuestions = reconcileQuestions(nextBlocks, existingQuestions);
    nextTitle = input.title ? String(input.title).trim().slice(0, 300) : extractFormTitle(nextBlocks);
    blocksChanged = true;
  } else if (typeof input?.title === 'string' && input.title.trim()) {
    nextTitle = input.title.trim().slice(0, 300);
    nextBlocks = existingBlocks.map((b, idx) =>
      idx === 0 && b.type === 'FORM_TITLE'
        ? { ...b, payload: { ...(b.payload || {}), text: nextTitle } }
        : b
    );
    blocksChanged = true;
  }

  const serializedBlocks = JSON.stringify(nextBlocks);
  const serializedQuestions = JSON.stringify(nextQuestions);
  if (serializedBlocks.length > 250_000 || serializedQuestions.length > 100_000) {
    const err = new Error('Form schema exceeds maximum allowed size.');
    err.statusCode = 413;
    throw err;
  }

  const now = new Date().toISOString();
  const patch = {
    title: nextTitle,
    updatedAt: now,
  };
  if (blocksChanged) {
    patch.draftBlocksJson = serializedBlocks;
    patch.questionsJson = serializedQuestions;
    patch.hasDraftBlocks = serializedBlocks !== (existing.publishedBlocksJson || '[]');
  }
  if (typeof input?.isClosed === 'boolean') {
    patch.isClosed = input.isClosed;
  }

  await formRef.update(patch);
  return summarizeFormForAi({ ...existing, ...patch }, { origin, includeBlocks: false });
}

async function aiPublishForm(ownerId, formId, origin) {
  const formRef = adminDb.collection('forms').doc(String(formId || ''));
  const snap = await formRef.get();
  if (!snap.exists) {
    const err = new Error('Form not found.');
    err.statusCode = 404;
    throw err;
  }
  const existing = { id: snap.id, ...snap.data() };
  if (existing.ownerId !== ownerId) {
    const err = new Error('Forbidden: you do not own this form.');
    err.statusCode = 403;
    throw err;
  }
  const draftBlocks = safeJsonParse(existing.draftBlocksJson, []);
  const check = validateBlockStream(draftBlocks);
  if (!check.valid) {
    const err = new Error(check.error);
    err.statusCode = check.status || 400;
    throw err;
  }
  const isFirstPublish = !existing.publishedAt && existing.status !== 'PUBLISHED';
  const normalized = normalizeBlockStream(draftBlocks);
  const existingQuestions = safeJsonParse(existing.questionsJson, []);
  const reconciled = reconcileQuestions(normalized, existingQuestions);
  const title = extractFormTitle(normalized);
  const serializedBlocks = JSON.stringify(normalized);
  const serializedQuestions = JSON.stringify(reconciled);
  const now = new Date().toISOString();

  const patch = {
    title,
    status: 'PUBLISHED',
    hasDraftBlocks: false,
    draftBlocksJson: serializedBlocks,
    publishedBlocksJson: serializedBlocks,
    questionsJson: serializedQuestions,
    publishedAt: existing.publishedAt || now,
    updatedAt: now,
  };
  await formRef.update(patch);

  await STATS_DOC_REF.set(
    {
      ...(isFirstPublish ? { totalPublishedEver: FieldValue.increment(1) } : {}),
      totalPublishActions: FieldValue.increment(1),
      lastPublishedAt: now,
      updatedAt: now,
    },
    { merge: true }
  ).catch(() => {});
  publicStatsCache.expiresAt = 0;

  return summarizeFormForAi({ ...existing, ...patch }, { origin, includeBlocks: false });
}

async function aiListSubmissions(ownerId, formId, limitCount = 25) {
  const formSnap = await adminDb.collection('forms').doc(String(formId || '')).get();
  if (!formSnap.exists) {
    const err = new Error('Form not found.');
    err.statusCode = 404;
    throw err;
  }
  if (formSnap.data().ownerId !== ownerId) {
    const err = new Error('Forbidden: you do not own this form.');
    err.statusCode = 403;
    throw err;
  }
  const capped = Math.min(100, Math.max(1, Number(limitCount) || 25));
  const snap = await adminDb
    .collection('submissions')
    .where('ownerId', '==', ownerId)
    .where('formId', '==', formId)
    .get();

  const rows = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')))
    .slice(0, capped)
    .map((sub) => {
      const parsed = safeJsonParse(sub.responsesJson, []);
      const isEncrypted = Boolean(
        parsed && !Array.isArray(parsed) && (parsed.version === 'E2EE_V1' || parsed.version === 'E2EE_V2')
      );
      return {
        id: sub.id,
        formId: sub.formId,
        workflowStatus: sub.workflowStatus || 'Submitted',
        submittedAt: sub.submittedAt || '',
        encrypted: isEncrypted,
        responses: isEncrypted ? null : Array.isArray(parsed) ? parsed : [],
        calculatedFields: isEncrypted ? null : safeJsonParse(sub.calculatedFieldsJson, {}),
      };
    });

  return { formId, count: rows.length, submissions: rows };
}

// REST v1 endpoints
app.get('/api/ai/v1/forms', requireAuthOrAiToken, aiApiRateLimit, async (req, res) => {
  try {
    const forms = await aiListForms(req.user.uid, resolveRequestBaseUrl(req));
    return res.json({ forms });
  } catch (err) {
    console.error('AI list forms error:', err);
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to list forms.' });
  }
});

app.post('/api/ai/v1/forms', requireAuthOrAiToken, aiApiRateLimit, async (req, res) => {
  try {
    const form = await aiCreateForm(req.user.uid, req.body, resolveRequestBaseUrl(req));
    return res.status(201).json(form);
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message || 'Invalid form specification.' });
  }
});

app.get('/api/ai/v1/forms/:formId', requireAuthOrAiToken, aiApiRateLimit, async (req, res) => {
  try {
    const includeBlocks = req.query.includeBlocks === 'true' || req.query.includeBlocks === '1';
    const form = await aiGetForm(req.user.uid, req.params.formId, resolveRequestBaseUrl(req), includeBlocks);
    return res.json(form);
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to fetch form.' });
  }
});

app.patch('/api/ai/v1/forms/:formId', requireAuthOrAiToken, aiApiRateLimit, async (req, res) => {
  try {
    const form = await aiUpdateForm(req.user.uid, req.params.formId, req.body, resolveRequestBaseUrl(req));
    return res.json(form);
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message || 'Failed to update form.' });
  }
});

app.post('/api/ai/v1/forms/:formId/validate', requireAuthOrAiToken, aiApiRateLimit, (req, res) => {
  try {
    const compiled = validateAndNormalizeAiFormInput(req.body || {}, []);
    return res.json({
      valid: true,
      title: compiled.title,
      blockCount: compiled.blocks.length,
      questions: compiled.questions,
    });
  } catch (err) {
    return res.status(400).json({ valid: false, error: err.message || 'Invalid form specification.' });
  }
});

app.post('/api/ai/v1/forms/:formId/publish', requireAuthOrAiToken, aiApiRateLimit, async (req, res) => {
  try {
    const form = await aiPublishForm(req.user.uid, req.params.formId, resolveRequestBaseUrl(req));
    return res.json(form);
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to publish form.' });
  }
});

app.get('/api/ai/v1/forms/:formId/submissions', requireAuthOrAiToken, aiApiRateLimit, async (req, res) => {
  try {
    const data = await aiListSubmissions(req.user.uid, req.params.formId, req.query.limit);
    return res.json(data);
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to list submissions.' });
  }
});

// Streamable HTTP Model Context Protocol (MCP) JSON-RPC 2.0 endpoint
app.post('/api/ai/mcp', requireAuthOrAiToken, aiApiRateLimit, async (req, res) => {
  const origin = resolveRequestBaseUrl(req);
  const rpc = req.body;
  if (!rpc || typeof rpc !== 'object' || rpc.jsonrpc !== '2.0' || !rpc.method) {
    return res.status(400).json({
      jsonrpc: '2.0',
      id: rpc?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
    });
  }

  const { id, method, params = {} } = rpc;
  const reply = (result) => res.json({ jsonrpc: '2.0', id, result });
  const replyError = (code, message) => res.json({ jsonrpc: '2.0', id, error: { code, message } });

  try {
    if (method === 'initialize') {
      return reply({
        protocolVersion: '2025-03-26',
        capabilities: {
          tools: { listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: {
          name: 'isiform-mcp',
          version: AI_PLUGIN_VERSION,
        },
      });
    }

    if (method === 'notifications/initialized') {
      return res.status(204).end();
    }

    if (method === 'ping') {
      return reply({});
    }

    if (method === 'tools/list') {
      return reply({ tools: [...MCP_TOOLS] });
    }

    if (method === 'prompts/list') {
      return reply({ prompts: [...MCP_PROMPTS] });
    }

    if (method === 'prompts/get') {
      if (params.name !== 'design_form') {
        return replyError(-32602, `Unknown prompt: ${params.name}`);
      }
      const goal = String(params.arguments?.goal || 'a clean, high-converting form');
      return reply({
        description: 'Helpful isiform form designer prompt',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `You are an expert form designer connected to isiform. Help me design, validate, and create ${goal}. First call isiform_get_catalog if you need field types, propose a concise structure, create it with isiform_create_form, and share the live link once published.`,
            },
          },
        ],
      });
    }

    if (method === 'tools/call') {
      const toolName = params.name;
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      let payload;

      switch (toolName) {
        case 'isiform_get_catalog':
          payload = getAiCatalog();
          break;
        case 'isiform_list_forms':
          payload = { forms: await aiListForms(req.user.uid, origin) };
          break;
        case 'isiform_get_form':
          payload = await aiGetForm(req.user.uid, args.formId, origin, Boolean(args.includeBlocks));
          break;
        case 'isiform_create_form':
          payload = await aiCreateForm(req.user.uid, args, origin);
          break;
        case 'isiform_update_form':
          payload = await aiUpdateForm(req.user.uid, args.formId, args, origin);
          break;
        case 'isiform_validate_form': {
          const compiled = validateAndNormalizeAiFormInput(args, []);
          payload = {
            valid: true,
            title: compiled.title,
            blockCount: compiled.blocks.length,
            questions: compiled.questions,
          };
          break;
        }
        case 'isiform_publish_form':
          payload = await aiPublishForm(req.user.uid, args.formId, origin);
          break;
        case 'isiform_list_submissions':
          payload = await aiListSubmissions(req.user.uid, args.formId, args.limit);
          break;
        default:
          return replyError(-32601, `Unknown tool: ${toolName}`);
      }

      return reply({
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        isError: false,
      });
    }

    return replyError(-32601, `Method not found: ${method}`);
  } catch (err) {
    if (method === 'tools/call') {
      return reply({
        content: [{ type: 'text', text: JSON.stringify({ error: err.message || 'Tool execution failed.' }) }],
        isError: true,
      });
    }
    return replyError(-32000, err.message || 'Internal server error.');
  }
});

const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  const indexHtmlPath = path.join(distDir, 'index.html');
  app.use(express.static(distDir));
  app.get('/r/:formId', publicFormRateLimit, async (req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    const { formId } = req.params;
    try {
      const baseHtml = fs.readFileSync(indexHtmlPath, 'utf8');
      if (/^[a-zA-Z0-9_-]{1,40}$/.test(formId)) {
        const snap = await adminDb.collection('forms').doc(formId).get();
        if (snap.exists) {
          const form = snap.data();
          if (form && form.status === 'PUBLISHED') {
            const blocks = safeJsonParse(form.publishedBlocksJson, []);
            const description = extractFormDescription(blocks);
            const origin = resolveRequestBaseUrl(req);
            const meta = buildFormShareMeta({
              formId: form.id || formId,
              title: form.title || extractFormTitle(blocks),
              description,
              origin,
            });
            return res.type('html').send(injectFormMetaIntoHtml(baseHtml, meta));
          }
        }
      }
      return res.type('html').send(baseHtml);
    } catch (err) {
      console.error('Public form share meta injection error:', err);
      return res.sendFile(indexHtmlPath);
    }
  });
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(indexHtmlPath);
  });
}

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(PORT, HOST, () => {
  console.log(`isiform server listening at http://localhost:${PORT}`);
});
