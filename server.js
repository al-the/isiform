import express from 'express';
import crypto from 'node:crypto';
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
app.use(express.json({ limit: '1mb' }));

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
        const keyMaterial = `${wh.signingLabel || 'isiform'}:${wh.id}:${ownerId}`;
        const signature = crypto
          .createHmac('sha256', keyMaterial)
          .update(`${timestamp}.${bodyStr}`)
          .digest('hex');

        let statusCode = 0;
        let deliveryStatus = 'failed';
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          const resp = await fetch(wh.url, {
            method: 'POST',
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
          deliveryStatus = resp.ok ? 'delivered' : 'failed';
        } catch {
          statusCode = 0;
          deliveryStatus = 'failed';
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
  const [metaSnap, formsSnap] = await Promise.all([
    STATS_DOC_REF.get(),
    adminDb
      .collection('forms')
      .select('status', 'isClosed', 'publishedAt', 'submissionCount', 'settingsJson')
      .get(),
  ]);

  const stored = metaSnap.exists ? metaSnap.data() : {};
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
    updatedAt: nowIso,
  };

  // Persist background stats snapshot for future analytics/dashboard use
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
app.get('/api/public/stats', async (_req, res) => {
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

// Author route: Submission Workflow Status Tracker update (Submitted -> Under Review -> Approved / Action Required)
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
app.get('/api/public/track/:submissionId', async (req, res) => {
  try {
    const { submissionId } = req.params;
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
      parsedResponses && !Array.isArray(parsedResponses) && parsedResponses.version === 'E2EE_V1'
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

// Author route: test webhook
app.post('/api/webhooks/:webhookId/test', requireAuth, async (req, res) => {
  try {
    const { webhookId } = req.params;
    const whRef = adminDb.collection('webhooks').doc(webhookId);
    const snap = await whRef.get();
    if (!snap.exists) return res.status(404).json({ error: 'Webhook not found.' });
    const wh = snap.data();
    if (wh.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Forbidden: you do not own this webhook.' });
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
    const keyMaterial = `${wh.signingLabel || 'isiform'}:${wh.id}:${wh.ownerId}`;
    const signature = crypto
      .createHmac('sha256', keyMaterial)
      .update(`${timestamp}.${bodyStr}`)
      .digest('hex');

    let statusCode = 0;
    let deliveryStatus = 'failed';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(wh.url, {
        method: 'POST',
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
      deliveryStatus = resp.ok ? 'delivered' : 'failed';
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
app.get('/api/public/forms/:formId', async (req, res) => {
  try {
    const { formId } = req.params;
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
        redirectOnCompletion: settings.redirectOnCompletion || '',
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

// Public Respondent route: supports both standard server-validated submissions and E2EE zero-knowledge ciphertext submissions
app.post('/api/public/forms/:formId/respond', async (req, res) => {
  try {
    const { formId } = req.params;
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

    const submissionId = `sub_${createShortId(12)}`;
    const respondentId =
      typeof req.body?.respondentId === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(req.body.respondentId)
        ? req.body.respondentId
        : `resp_${createShortId(10)}`;
    const submittedAt = new Date().toISOString();

    // Branch A: End-to-End Encrypted Storage Mode (zero-knowledge ciphertext envelope)
    if (settings.e2eeEnabled && settings.e2eePublicKey) {
      const env = req.body?.encryptedEnvelope;
      if (
        !env ||
        env.version !== 'E2EE_V1' ||
        typeof env.ephemeralPublicKey !== 'string' ||
        typeof env.iv !== 'string' ||
        typeof env.ciphertext !== 'string'
      ) {
        return res.status(400).json({
          error: 'This form requires an End-to-End Encrypted (E2EE_V1) submission payload.',
        });
      }

      const submissionDoc = {
        id: submissionId,
        formId,
        ownerId: form.ownerId,
        respondentId,
        uniqueKeyHash: '',
        isCompleted: true,
        responsesJson: JSON.stringify(env),
        calculatedFieldsJson: JSON.stringify({ encrypted: true }),
        hiddenFieldsJson: JSON.stringify({
          _workflowStatus: 'Submitted',
          _workflowNote: '',
          _workflowUpdatedAt: submittedAt,
          _storageMode: 'E2EE_V1',
        }),
        submittedAt,
      };

      await adminDb.collection('submissions').doc(submissionId).set(submissionDoc);
      await formRef.update({ submissionCount: FieldValue.increment(1) });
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
          version: 'E2EE_V1',
          encryptedSubmission: env,
        },
      });

      return res.status(201).json({
        submissionId,
        submittedAt,
        isEncrypted: true,
        redirectUrl: settings.redirectOnCompletion || '',
      });
    }

    // Branch B: Standard Storage Mode (Server-side @isiform/engine validation & CALCULATE recomputation)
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
      responsesJson: JSON.stringify(verified.responses),
      calculatedFieldsJson: JSON.stringify(verified.calculatedFields),
      hiddenFieldsJson: JSON.stringify({
        ...verified.hiddenFields,
        _workflowStatus: 'Submitted',
        _workflowNote: '',
        _workflowUpdatedAt: submittedAt,
      }),
      submittedAt,
    };

    await adminDb.collection('submissions').doc(submissionId).set(submissionDoc);
    await formRef.update({ submissionCount: FieldValue.increment(1) });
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
      redirectUrl: settings.redirectOnCompletion || '',
    });
  } catch (err) {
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
