import {
  extractFormTitle,
  extractFormDescription,
  buildFormShareMeta,
  injectFormMetaIntoHtml,
} from '../shared/engine.js';
import {
  EMAIL_ADDRESS_RE,
  isValidEmailAddress,
  extractFirebaseTokenEmail,
  buildEmailBrandHeaderHtml,
  buildOwnerNotificationEmail,
} from '../shared/email.js';
import {
  buildProtectedResourceMetadata,
  buildAuthorizationServerMetadata,
  resolvePublicOrigin,
} from '../shared/oauth.js';

const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'content-length',
]);

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length',
]);

function getApiOrigin(env) {
  return String(env?.API_ORIGIN || '').trim().replace(/\/+$/, '');
}

function getPublicOrigin(incomingUrl) {
  return resolvePublicOrigin({
    currentOrigin: incomingUrl?.origin || '',
  });
}

function buildBackendHeaders(env, extra = {}, incomingUrl = null) {
  return {
    ...extra,
    'X-Isiform-Public-Origin': getPublicOrigin(incomingUrl),
    ...(env?.PROXY_SHARED_SECRET ? { 'X-Isiform-Proxy-Auth': String(env.PROXY_SHARED_SECRET) } : {}),
  };
}

async function proxyApiRequest(request, env, extraHeaders = null) {
  const incomingUrl = new URL(request.url);
  const apiOrigin = getApiOrigin(env);
  if (!apiOrigin) {
    return jsonResponse({ error: 'Backend API_ORIGIN secret is not configured.' }, 503);
  }
  const publicOrigin = getPublicOrigin(incomingUrl);
  const targetUrl = `${apiOrigin}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers();
  for (const [key, value] of request.headers.entries()) {
    const lowerKey = key.toLowerCase();
    // Strip hop-by-hop and all client-supplied x-isiform-* internal trust headers
    if (!HOP_BY_HOP_REQUEST_HEADERS.has(lowerKey) && !lowerKey.startsWith('x-isiform-')) {
      headers.set(key, value);
    }
  }
  if (extraHeaders && typeof extraHeaders === 'object') {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v !== undefined && v !== null) headers.set(k, String(v));
    }
  }

  // Forward visitor IP and public origin so backend rate limiting, OAuth, and links never expose API_ORIGIN
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) {
    headers.set('CF-Connecting-IP', clientIp);
    const existingForwarded = request.headers.get('X-Forwarded-For');
    headers.set('X-Forwarded-For', existingForwarded ? `${existingForwarded}, ${clientIp}` : clientIp);
  }
  const publicParsed = new URL(publicOrigin);
  headers.set('X-Forwarded-Host', publicParsed.host);
  headers.set('X-Forwarded-Proto', publicParsed.protocol.replace(':', ''));
  headers.set('X-Isiform-Public-Origin', publicOrigin);
  if (env?.PROXY_SHARED_SECRET) {
    headers.set('X-Isiform-Proxy-Auth', String(env.PROXY_SHARED_SECRET));
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const maxAttempts = method === 'GET' || method === 'HEAD' ? 2 : 1;
  let bodyBuffer;
  if (hasBody) {
    try {
      bodyBuffer = await request.arrayBuffer();
    } catch {
      return jsonResponse({ error: 'Unable to read request body.' }, 400);
    }
  }

  let upstreamResponse;
  let lastFetchError = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      upstreamResponse = await fetch(targetUrl, {
        method,
        headers,
        body: hasBody ? bodyBuffer : undefined,
        redirect: 'manual',
      });
      lastFetchError = null;
      break;
    } catch (err) {
      lastFetchError = err;
    }
  }

  if (lastFetchError || !upstreamResponse) {
    return jsonResponse({ error: 'Upstream API is temporarily unavailable.' }, 502);
  }

  const responseHeaders = new Headers();
  for (const [key, value] of upstreamResponse.headers.entries()) {
    const lowerKey = key.toLowerCase();
    if (!HOP_BY_HOP_RESPONSE_HEADERS.has(lowerKey)) {
      // Rewrite any upstream Location header pointing at the hidden backend origin back to the public origin
      if (lowerKey === 'location' && value.startsWith(apiOrigin)) {
        responseHeaders.set(key, `${publicOrigin}${value.slice(apiOrigin.length)}`);
      } else {
        responseHeaders.set(key, value);
      }
    }
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB hard cap
const MAX_ENCRYPTED_UPLOAD_BYTES = MAX_UPLOAD_BYTES + 1024; // Allow small AES-GCM tag/overhead for 10 MB plaintext files
const FORM_ID_RE = /^[a-zA-Z0-9_-]{3,40}$/;
const FILE_KEY_RE = /^uploads\/([a-zA-Z0-9_-]{3,40})\/([a-f0-9-]{36})\/([^/]+)$/i;
const SAFE_UPLOAD_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
]);
const uploadRateBuckets = new Map();

function checkUploadRateLimit(ip) {
  const now = Date.now();
  const windowMs = 60_000;
  const maxPerWindow = 15;
  const cutoff = now - windowMs;
  const key = ip || 'unknown';
  const recent = (uploadRateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (recent.length >= maxPerWindow) return false;
  recent.push(now);
  uploadRateBuckets.set(key, recent);
  if (uploadRateBuckets.size > 500) {
    for (const [k, list] of uploadRateBuckets.entries()) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) uploadRateBuckets.delete(k);
      else uploadRateBuckets.set(k, fresh);
    }
    if (uploadRateBuckets.size > 500) {
      const oldestKey = uploadRateBuckets.keys().next().value;
      if (oldestKey !== undefined) uploadRateBuckets.delete(oldestKey);
    }
  }
  return true;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    },
  });
}

function sanitizeFileName(rawName) {
  const base = String(rawName || 'attachment')
    .replace(/[/\\]+/g, '_')
    .replace(/[\u0000-\u001f\u007f"<>:|?*]+/g, '_')
    .trim();
  const safe = base.length > 0 ? base : 'attachment';
  return safe.length > 140 ? safe.slice(-140) : safe;
}

async function handleFileUpload(request, env, formId) {
  if (!env?.ATTACHMENTS) {
    return jsonResponse(
      { error: 'File storage is not configured yet (missing R2 binding ATTACHMENTS).' },
      503
    );
  }
  if (!FORM_ID_RE.test(formId)) {
    return jsonResponse({ error: 'Invalid form ID.' }, 400);
  }

  const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!checkUploadRateLimit(clientIp)) {
    return jsonResponse({ error: 'Too many upload requests. Please try again shortly.' }, 429);
  }

  // Verify the form exists, is open, contains a FILE_UPLOAD block, and check E2EE requirements
  const apiOrigin = getApiOrigin(env);
  if (!apiOrigin) {
    return jsonResponse({ error: 'Backend API_ORIGIN secret is not configured.' }, 503);
  }
  let formCheck;
  try {
    formCheck = await fetch(`${apiOrigin}/api/public/forms/${encodeURIComponent(formId)}`, {
      method: 'GET',
      headers: buildBackendHeaders(env, { Accept: 'application/json' }, new URL(request.url)),
    });
  } catch {
    return jsonResponse({ error: 'Unable to verify form status right now.' }, 502);
  }
  if (!formCheck.ok) {
    return jsonResponse({ error: 'This form is not accepting file uploads.' }, formCheck.status === 404 ? 404 : 403);
  }

  let publicFormData = null;
  try {
    publicFormData = await formCheck.json();
  } catch {
    return jsonResponse({ error: 'Unable to verify form configuration.' }, 502);
  }
  if (publicFormData?.isClosed === true) {
    return jsonResponse({ error: 'This form is closed and no longer accepting uploads.' }, 403);
  }
  const formBlocks = Array.isArray(publicFormData?.blocks) ? publicFormData.blocks : [];
  if (!formBlocks.some((b) => b?.type === 'FILE_UPLOAD')) {
    return jsonResponse({ error: 'This form does not accept file uploads.' }, 403);
  }
  const formRequiresE2ee = Boolean(publicFormData?.settings?.e2eeEnabled);

  const contentTypeHeader = request.headers.get('content-type') || '';
  if (!contentTypeHeader.toLowerCase().includes('multipart/form-data')) {
    return jsonResponse({ error: 'Expected multipart/form-data upload.' }, 400);
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: 'Invalid upload payload.' }, 400);
  }

  const clientMarkedEncrypted =
    formData.get('encrypted') === '1' || formData.get('encrypted') === 'true';
  if (formRequiresE2ee && !clientMarkedEncrypted) {
    return jsonResponse(
      { error: 'This form requires end-to-end encrypted file uploads.' },
      400
    );
  }
  const isEncryptedUpload = formRequiresE2ee || clientMarkedEncrypted;
  const maxBytes = isEncryptedUpload ? MAX_ENCRYPTED_UPLOAD_BYTES : MAX_UPLOAD_BYTES;

  const file = formData.get('file');
  if (!file || typeof file === 'string' || typeof file.stream !== 'function') {
    return jsonResponse({ error: 'Missing file field.' }, 400);
  }
  if (file.size <= 0) {
    return jsonResponse({ error: 'Cannot upload an empty file.' }, 400);
  }
  if (file.size > maxBytes) {
    return jsonResponse({ error: 'File exceeds the 10 MB upload limit.' }, 413);
  }

  const objectId = crypto.randomUUID();
  const safeName = isEncryptedUpload ? `${objectId}.enc` : sanitizeFileName(file.name);
  const rawMime = String(file.type || '').split(';')[0].trim().toLowerCase();
  const contentType = isEncryptedUpload
    ? 'application/octet-stream'
    : SAFE_UPLOAD_MIME_TYPES.has(rawMime)
      ? rawMime
      : 'application/octet-stream';
  const key = `uploads/${formId}/${objectId}/${safeName}`;

  const customMetadata = isEncryptedUpload
    ? {
        formId,
        encrypted: 'true',
      }
    : {
        formId,
        originalName: safeName,
      };

  try {
    await env.ATTACHMENTS.put(key, file.stream(), {
      httpMetadata: {
        contentType,
      },
      customMetadata,
    });
  } catch {
    return jsonResponse({ error: 'Failed to store uploaded file.' }, 500);
  }

  return jsonResponse(
    isEncryptedUpload
      ? {
          ok: true,
          key,
          encrypted: true,
          size: file.size,
          type: 'application/octet-stream',
        }
      : {
          ok: true,
          key,
          name: safeName,
          size: file.size,
          type: contentType,
        },
    201
  );
}

async function handleFileDownload(request, env) {
  if (!env?.ATTACHMENTS) {
    return jsonResponse(
      { error: 'File storage is not configured yet (missing R2 binding ATTACHMENTS).' },
      503
    );
  }

  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }

  const url = new URL(request.url);
  const key = url.searchParams.get('key') || '';
  const match = key.match(FILE_KEY_RE);
  if (!match) {
    return jsonResponse({ error: 'Invalid file key.' }, 400);
  }

  const formId = match[1];
  const apiOrigin = getApiOrigin(env);
  if (!apiOrigin) {
    return jsonResponse({ error: 'Backend API_ORIGIN secret is not configured.' }, 503);
  }
  let verifyResp;
  try {
    verifyResp = await fetch(`${apiOrigin}/api/forms/${encodeURIComponent(formId)}/verify-owner`, {
      method: 'GET',
      headers: buildBackendHeaders(
        env,
        {
          Authorization: authHeader,
          Accept: 'application/json',
        },
        new URL(request.url)
      ),
    });
  } catch {
    return jsonResponse({ error: 'Unable to verify file permissions.' }, 502);
  }

  if (!verifyResp.ok) {
    return jsonResponse(
      { error: verifyResp.status === 401 ? 'Unauthorized.' : 'Forbidden.' },
      verifyResp.status === 401 ? 401 : verifyResp.status === 404 ? 404 : 403
    );
  }

  const object = await env.ATTACHMENTS.get(key);
  if (!object) {
    return jsonResponse({ error: 'File not found.' }, 404);
  }

  const isEncryptedObject =
    object.customMetadata?.encrypted === 'true' || match[3].toLowerCase().endsWith('.enc');
  const downloadName = isEncryptedObject
    ? `${match[2]}.enc`
    : sanitizeFileName(object.customMetadata?.originalName || match[3]);
  const asciiName = downloadName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encodedName = encodeURIComponent(downloadName);

  const headers = new Headers();
  headers.set(
    'Content-Type',
    isEncryptedObject
      ? 'application/octet-stream'
      : object.httpMetadata?.contentType || 'application/octet-stream'
  );
  headers.set(
    'Content-Disposition',
    `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
  );
  if (isEncryptedObject) {
    headers.set('X-Isiform-Encrypted', '1');
  }
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'private, no-store');

  return new Response(object.body, {
    status: 200,
    headers,
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const emailRateBuckets = new Map();

function checkEmailRateLimit(ip) {
  const now = Date.now();
  const windowMs = 60_000;
  const maxPerWindow = 10;
  const cutoff = now - windowMs;
  const key = ip || 'unknown';
  const recent = (emailRateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (recent.length >= maxPerWindow) return false;
  recent.push(now);
  emailRateBuckets.set(key, recent);
  // Light cleanup to prevent unbounded growth
  if (emailRateBuckets.size > 500) {
    for (const [k, list] of emailRateBuckets.entries()) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) emailRateBuckets.delete(k);
      else emailRateBuckets.set(k, fresh);
    }
  }
  return true;
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function formatEmailAnswerValueHtml(val) {
  if (val === undefined || val === null || val === '') {
    return '<span style="color:#94a3b8;font-style:italic;">No answer</span>';
  }
  if (typeof val === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(val)) {
    return '<span style="display:inline-block;padding:4px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#ffffff;color:#334155;font-size:13px;font-style:italic;">Signed (image captured)</span>';
  }
  if (typeof val === 'object' && !Array.isArray(val) && val.__isiformEncryptedFile) {
    return '<span style="color:#0f172a;font-weight:500;">&#128274; Encrypted file attachment</span>';
  }
  if (typeof val === 'object' && !Array.isArray(val) && val.__isiformFile) {
    const name = escapeHtml(val.name || 'attachment');
    const kb = typeof val.size === 'number' && val.size > 0 ? ` (${Math.max(1, Math.round(val.size / 1024))} KB)` : '';
    return `<span style="color:#0f172a;font-weight:500;">&#128206; ${name}${escapeHtml(kb)}</span>`;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) {
      return '<span style="color:#94a3b8;font-style:italic;">No answer</span>';
    }
    if (typeof val[0] === 'object' && val[0] !== null) {
      const cols = Array.from(new Set(val.flatMap((row) => Object.keys(row || {}))));
      if (cols.length === 0) return escapeHtml(JSON.stringify(val));
      const head = cols
        .map(
          (c) =>
            `<th style="text-align:left;padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:11.5px;color:#64748b;font-weight:600;background:#f1f5f9;">${escapeHtml(c)}</th>`
        )
        .join('');
      const rows = val
        .map((row) => {
          const cells = cols
            .map(
              (c) =>
                `<td style="padding:6px 10px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${escapeHtml(
                  row?.[c] ?? ''
                )}</td>`
            )
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');
      return `<table role="presentation" style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden;background:#ffffff;"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
    }
    return val
      .map(
        (item) =>
          `<span style="display:inline-block;margin:2px 6px 2px 0;padding:3px 9px;border-radius:999px;background:#ffffff;border:1px solid #e2e8f0;color:#0f172a;font-size:13px;">${escapeHtml(
            item
          )}</span>`
      )
      .join('');
  }
  if (typeof val === 'object') {
    const entries = Object.entries(val);
    if (entries.length === 0) return '<span style="color:#94a3b8;font-style:italic;">No answer</span>';
    return entries
      .map(
        ([k, v]) =>
          `<div style="margin-bottom:4px;font-size:13px;"><strong style="color:#475569;">${escapeHtml(
            k
          )}:</strong> <span style="color:#0f172a;">${escapeHtml(v)}</span></div>`
      )
      .join('');
  }
  return escapeHtml(val).replace(/\r?\n/g, '<br />');
}

function formatPlainAnswerValue(val) {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'string' && val.startsWith('data:image/')) return '[Signed — image captured]';
  if (typeof val === 'object' && !Array.isArray(val) && val.__isiformEncryptedFile) {
    return '[Encrypted file attachment]';
  }
  if (typeof val === 'object' && !Array.isArray(val) && val.__isiformFile) {
    const kb = typeof val.size === 'number' && val.size > 0 ? ` (${Math.max(1, Math.round(val.size / 1024))} KB)` : '';
    return `${val.name || 'attachment'}${kb}`;
  }
  if (Array.isArray(val)) {
    return val.map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item))).join(', ');
  }
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function buildReceiptEmailHtml({
  formTitle,
  submissionId,
  submittedAtLabel,
  isEncrypted,
  items,
  trackUrl,
  originUrl = 'https://isiform.dev',
}) {
  const safeTitle = escapeHtml(formTitle || 'Form Response');
  const safeSubId = escapeHtml(submissionId || 'recorded');
  const safeDate = escapeHtml(submittedAtLabel || '');
  const safeTrackUrl = sanitizeHttpUrl(trackUrl);
  const brandHeaderHtml = buildEmailBrandHeaderHtml({
    badgeLabel: 'Copy of your response',
    originUrl,
  });

  const itemsHtml = items
    .map(
      (item) => `
      <div style="margin-bottom:18px;">
        <div style="font-size:13.5px;font-weight:600;color:#0f172a;margin-bottom:6px;line-height:1.4;">
          ${escapeHtml(item.label || 'Question')}
        </div>
        <div style="padding:11px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;color:#1e293b;line-height:1.5;word-break:break-word;">
          ${formatEmailAnswerValueHtml(item.value)}
        </div>
      </div>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:28px 14px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" style="width:100%;max-width:600px;margin:0 auto;border-collapse:collapse;">
      <tr>
        <td style="padding:0 4px 16px 4px;">
          ${brandHeaderHtml}
        </td>
      </tr>
      <tr>
        <td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:28px 26px;box-shadow:0 1px 3px rgba(15,23,42,0.04);">
          <h1 style="margin:0 0 8px 0;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;line-height:1.25;">
            ${safeTitle}
          </h1>
          <div style="font-size:12.5px;color:#64748b;margin-bottom:22px;padding-bottom:16px;border-bottom:1px solid #f1f5f9;">
            <span>Reference ID: <strong style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#0f172a;">${safeSubId}</strong></span>
            ${safeDate ? `<span style="margin:0 6px;color:#cbd5e1;">&middot;</span><span>${safeDate}</span>` : ''}
            ${isEncrypted ? `<span style="margin:0 6px;color:#cbd5e1;">&middot;</span><span style="color:#15803d;font-weight:500;">End-to-end encrypted</span>` : ''}
          </div>
          ${itemsHtml || '<p style="font-size:14px;color:#64748b;margin:0;">Your submission has been recorded.</p>'}
          ${
            safeTrackUrl
              ? `<div style="margin-top:24px;padding-top:18px;border-top:1px solid #f1f5f9;">
                   <a href="${escapeHtml(safeTrackUrl)}" style="display:inline-block;padding:9px 16px;border-radius:8px;background:#0f172a;color:#ffffff;font-size:13px;font-weight:500;text-decoration:none;">
                     Track status &rarr;
                   </a>
                 </div>`
              : ''
          }
        </td>
      </tr>
      <tr>
        <td style="padding:18px 4px 0 4px;text-align:center;font-size:12px;color:#94a3b8;">
          Sent automatically because you provided your email address &middot;
          <a href="https://isiform.dev" style="color:#64748b;text-decoration:none;">isiform.dev</a>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function handleReceiptEmail(request, env) {
  if (!env?.RESEND_API_KEY) {
    return jsonResponse({ ok: false, skipped: true, reason: 'Email delivery is not configured yet.' }, 200);
  }

  const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!checkEmailRateLimit(clientIp)) {
    return jsonResponse({ error: 'Too many email requests. Please try again shortly.' }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
  }

  const formId = String(body?.formId || '').trim();
  const to = String(body?.to || '').trim();
  const submissionId = String(body?.submissionId || '').trim();
  const receiptToken = String(body?.receiptToken || '').trim();
  if (!FORM_ID_RE.test(formId)) {
    return jsonResponse({ error: 'Invalid form ID.' }, 400);
  }
  if (!EMAIL_RE.test(to) || to.length > 254) {
    return jsonResponse({ error: 'Invalid recipient email address.' }, 400);
  }
  if (!submissionId || !/^[a-zA-Z0-9_-]{6,80}$/.test(submissionId) || !receiptToken) {
    return jsonResponse({ error: 'A valid submission receipt token is required.' }, 403);
  }

  // Verify the single-use HMAC receipt token and authoritative form metadata on the backend
  const apiOrigin = getApiOrigin(env);
  if (!apiOrigin) {
    return jsonResponse({ error: 'Backend API_ORIGIN secret is not configured.' }, 503);
  }
  const incomingUrl = new URL(request.url);
  let verifyResp;
  try {
    verifyResp = await fetch(
      `${apiOrigin}/api/public/forms/${encodeURIComponent(formId)}/verify-receipt-token`,
      {
        method: 'POST',
        headers: buildBackendHeaders(
          env,
          { 'Content-Type': 'application/json', Accept: 'application/json' },
          incomingUrl
        ),
        body: JSON.stringify({ submissionId, receiptToken }),
      }
    );
  } catch {
    return jsonResponse({ error: 'Unable to verify submission receipt.' }, 502);
  }
  if (!verifyResp.ok) {
    const errPayload = await verifyResp.json().catch(() => ({}));
    return jsonResponse(
      { error: errPayload?.error || 'Receipt token is invalid, expired, or already used.' },
      verifyResp.status === 404 ? 404 : 403
    );
  }

  const verified = await verifyResp.json().catch(() => null);
  if (!verified?.ok) {
    return jsonResponse({ error: 'Unable to authorize receipt email.' }, 403);
  }

  // Never trust client-supplied formTitle, isEncrypted, or arbitrary external trackUrl
  const originUrl = getPublicOrigin(incomingUrl);
  const formTitle =
    String(verified.formTitle || 'Form Response').replace(/[\r\n]+/g, ' ').trim().slice(0, 200) ||
    'Form Response';
  const submittedAt = String(verified.submittedAt || body?.submittedAt || new Date().toISOString()).slice(0, 60);
  const isEncrypted = Boolean(verified.isEncrypted);
  const trackUrl =
    verified.enableStatusTracker !== false
      ? `${originUrl}/track/${encodeURIComponent(submissionId)}`
      : '';
  const rawItems = Array.isArray(body?.items) ? body.items.slice(0, 120) : [];
  const items = rawItems.map((it) => ({
    label: String(it?.label || 'Question').slice(0, 300),
    value: isEncrypted
      ? it?.value && typeof it.value === 'object' && it.value.__isiformEncryptedFile
        ? { __isiformEncryptedFile: true }
        : it?.value !== null && it?.value !== undefined && it?.value !== ''
          ? '[End-to-end encrypted]'
          : null
      : it?.value,
  }));

  let submittedAtLabel = submittedAt;
  try {
    const dt = new Date(submittedAt);
    if (!Number.isNaN(dt.getTime())) {
      submittedAtLabel = dt.toUTCString().replace('GMT', 'UTC');
    }
  } catch {
    // Keep raw string
  }

  const html = buildReceiptEmailHtml({
    formTitle,
    submissionId,
    submittedAtLabel,
    isEncrypted,
    items,
    trackUrl,
    originUrl,
  });

  const textLines = [
    `${formTitle} — Copy of your response`,
    `Reference ID: ${submissionId}`,
    `Submitted: ${submittedAtLabel}`,
    '',
    ...items.map((it) => `${it.label}: ${formatPlainAnswerValue(it.value)}`),
    ...(trackUrl ? ['', `Track status: ${trackUrl}`] : []),
  ];

  const fromAddress = env?.EMAIL_FROM || 'isiform <noreply@isiform.dev>';

  let resendResp;
  try {
    resendResp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [to],
        subject: `Copy of your response: ${formTitle}`,
        html,
        text: textLines.join('\n'),
      }),
    });
  } catch {
    return jsonResponse({ error: 'Unable to reach email service.' }, 502);
  }

  if (!resendResp.ok) {
    return jsonResponse({ error: 'Email service rejected the message.' }, 502);
  }

  return jsonResponse({ ok: true, sentTo: to }, 200);
}

const ownerEmailRateBuckets = new Map();

function checkOwnerEmailRateLimit(formId) {
  const now = Date.now();
  const windowMs = 60_000;
  const maxPerWindow = 30;
  const cutoff = now - windowMs;
  const key = formId || 'unknown';
  const recent = (ownerEmailRateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (recent.length >= maxPerWindow) return false;
  recent.push(now);
  ownerEmailRateBuckets.set(key, recent);
  if (ownerEmailRateBuckets.size > 500) {
    for (const [k, list] of ownerEmailRateBuckets.entries()) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) ownerEmailRateBuckets.delete(k);
      else ownerEmailRateBuckets.set(k, fresh);
    }
  }
  return true;
}

function ownerNotificationConfigKey(formId) {
  return `_config/owner-notifications/${formId}.json`;
}

async function handleOwnerNotificationConfig(request, env, formId) {
  if (!FORM_ID_RE.test(formId)) {
    return jsonResponse({ error: 'Invalid form ID.' }, 400);
  }

  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return jsonResponse({ error: 'Empty ID token.' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
  }
  const enabled = Boolean(body?.enabled);

  const apiOrigin = getApiOrigin(env);
  if (!apiOrigin) {
    return jsonResponse({ error: 'Backend API_ORIGIN secret is not configured.' }, 503);
  }

  // Cryptographically verify Firebase ID token and form ownership via backend Firebase Admin
  let verifyResp;
  try {
    verifyResp = await fetch(`${apiOrigin}/api/forms/${encodeURIComponent(formId)}/verify-owner`, {
      method: 'GET',
      headers: buildBackendHeaders(
        env,
        {
          Authorization: authHeader,
          Accept: 'application/json',
        },
        new URL(request.url)
      ),
    });
  } catch {
    return jsonResponse({ error: 'Unable to verify form ownership.' }, 502);
  }

  if (!verifyResp.ok) {
    return jsonResponse(
      {
        error:
          verifyResp.status === 401
            ? 'Unauthorized.'
            : verifyResp.status === 404
            ? 'Form not found.'
            : 'Forbidden.',
      },
      verifyResp.status === 401 ? 401 : verifyResp.status === 404 ? 404 : 403
    );
  }

  // Extract owner email exclusively from the verified Firebase Auth ID token
  const ownerEmail = extractFirebaseTokenEmail(idToken);
  if (enabled && (!ownerEmail || !EMAIL_ADDRESS_RE.test(ownerEmail))) {
    return jsonResponse(
      { error: 'Your sign-in account does not have a verified email address.' },
      400
    );
  }

  const configKey = ownerNotificationConfigKey(formId);
  if (env?.ATTACHMENTS) {
    try {
      if (enabled) {
        const record = JSON.stringify({
          formId,
          enabled: true,
          ownerEmail,
          updatedAt: new Date().toISOString(),
        });
        await env.ATTACHMENTS.put(configKey, record, {
          httpMetadata: { contentType: 'application/json; charset=utf-8' },
          customMetadata: { formId, kind: 'owner_notification' },
        });
      } else {
        await env.ATTACHMENTS.delete(configKey);
      }
    } catch {
      return jsonResponse({ error: 'Failed to persist owner notification preference.' }, 500);
    }
  }

  // Best-effort sync with backend server.js (tolerates older backend revisions seamlessly)
  fetch(`${apiOrigin}/api/forms/${encodeURIComponent(formId)}/owner-notification`, {
    method: 'PUT',
    headers: buildBackendHeaders(
      env,
      {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      new URL(request.url)
    ),
    body: JSON.stringify({ enabled }),
  }).catch(() => {});

  return jsonResponse(
    enabled
      ? { ok: true, formId, enabled: true, ownerEmail }
      : { ok: true, formId, enabled: false },
    200
  );
}

async function dispatchOwnerNotificationInWorker({
  env,
  formId,
  resClone,
  publicOrigin,
}) {
  if (!env?.RESEND_API_KEY || !env?.ATTACHMENTS) return;

  const cfgObj = await env.ATTACHMENTS.get(ownerNotificationConfigKey(formId));
  if (!cfgObj) return;

  let cfg;
  try {
    cfg = await cfgObj.json();
  } catch {
    return;
  }
  if (!cfg?.enabled || !isValidEmailAddress(cfg?.ownerEmail)) return;
  if (!checkOwnerEmailRateLimit(formId)) return;

  const resBody = await resClone.json().catch(() => ({}));

  const apiOrigin = getApiOrigin(env);
  let formData = null;
  if (apiOrigin) {
    try {
      const formResp = await fetch(`${apiOrigin}/api/public/forms/${encodeURIComponent(formId)}`, {
        method: 'GET',
        headers: buildBackendHeaders(env, { Accept: 'application/json' }),
      });
      if (formResp.ok) {
        formData = await formResp.json().catch(() => null);
      }
    } catch {
      // Proceed with fallback metadata if form fetch fails
    }
  }

  if (formData?.settings?.notifyOwnerByEmail === false) return;

  const isEncrypted = Boolean(resBody?.isEncrypted || formData?.settings?.e2eeEnabled);
  const submissionId = String(resBody?.submissionId || 'recorded').slice(0, 80);
  const submittedAt = String(resBody?.submittedAt || new Date().toISOString()).slice(0, 60);
  const formTitle = String(formData?.title || 'Untitled form').slice(0, 200);

  const trackUrl =
    formData?.settings?.enableStatusTracker !== false && submissionId && submissionId !== 'recorded'
      ? `${publicOrigin}/track/${encodeURIComponent(submissionId)}`
      : '';

  const message = buildOwnerNotificationEmail({
    formTitle,
    formId,
    submissionId,
    submittedAt,
    isEncrypted,
    workspaceUrl: publicOrigin || 'https://isiform.dev',
    trackUrl,
  });

  const fromAddress = env?.EMAIL_FROM || 'isiform <noreply@isiform.dev>';
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [cfg.ownerEmail],
      subject: message.subject,
      html: message.html,
      text: message.text,
    }),
  });
}

async function handlePublicFormRespond(request, env, ctx, formId) {
  const workerHandlesEmail = Boolean(env?.RESEND_API_KEY && env?.ATTACHMENTS);
  const resp = await proxyApiRequest(
    request,
    env,
    workerHandlesEmail ? { 'X-Isiform-Worker-Email': '1' } : null
  );

  if (workerHandlesEmail && resp.status === 201 && FORM_ID_RE.test(formId)) {
    const resClone = resp.clone();
    const publicOrigin = getPublicOrigin(new URL(request.url));
    const notifyTask = dispatchOwnerNotificationInWorker({
      env,
      formId,
      resClone,
      publicOrigin,
    }).catch(() => {});
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(notifyTask);
    } else {
      await notifyTask;
    }
  }

  return resp;
}

const PUBLIC_FORM_CSP =
  "default-src 'self'; script-src 'self' https://apis.google.com https://accounts.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' https:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com wss://*.firebaseio.com; frame-src 'self' https:; frame-ancestors *; form-action 'self'; object-src 'none'; base-uri 'self'";

const OAUTH_AUTHORIZE_CSP =
  "default-src 'self'; script-src 'self' https://apis.google.com https://accounts.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' https:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com wss://*.firebaseio.com; frame-src 'self' https:; frame-ancestors 'none'; form-action 'self'; object-src 'none'; base-uri 'self'";

const ALLOWED_WELL_KNOWN_RESOURCE_SUFFIXES = new Set(['', 'api/ai/mcp', 'api/ai/v1']);

function safeDecodePathParam(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

async function handlePublicFormPage(request, env, formId) {
  const url = new URL(request.url);
  const indexRequest = new Request(new URL('/index.html', url.origin).toString(), {
    method: 'GET',
    headers: { Accept: 'text/html' },
  });
  const assetResp = await env.ASSETS.fetch(indexRequest);

  const headers = new Headers(assetResp.headers);
  headers.delete('X-Frame-Options');
  headers.set('X-Robots-Tag', 'noindex, follow');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('Content-Security-Policy', PUBLIC_FORM_CSP);
  headers.set('Cache-Control', 'no-cache, must-revalidate');
  headers.set('Content-Type', 'text/html; charset=utf-8');

  if (request.method.toUpperCase() === 'HEAD') {
    return new Response(null, { status: assetResp.ok ? 200 : assetResp.status, headers });
  }

  let html = await assetResp.text();
  const apiOrigin = getApiOrigin(env);
  if (apiOrigin && FORM_ID_RE.test(formId)) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      let formResp;
      try {
        formResp = await fetch(`${apiOrigin}/api/public/forms/${encodeURIComponent(formId)}`, {
          method: 'GET',
          headers: buildBackendHeaders(env, { Accept: 'application/json' }, url),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      if (formResp.ok) {
        const data = await formResp.json();
        const blocks = Array.isArray(data?.blocks) ? data.blocks : [];
        const title = data?.title || extractFormTitle(blocks);
        const description =
          typeof data?.description === 'string' && data.description.trim()
            ? data.description.trim()
            : extractFormDescription(blocks);
        const meta = buildFormShareMeta({
          formId: data?.id || formId,
          title,
          description,
          origin: getPublicOrigin(url),
        });
        html = injectFormMetaIntoHtml(html, meta);
      }
    } catch {
      // Fall back cleanly to base SPA HTML if API is unreachable or times out
    }
  }

  return new Response(html, {
    status: assetResp.ok ? 200 : assetResp.status,
    headers,
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname === 'www.isiform.dev') {
      url.hostname = 'isiform.dev';
      return Response.redirect(url.toString(), 301);
    }

    const method = request.method.toUpperCase();

    const uploadMatch = url.pathname.match(/^\/api\/public\/forms\/([^/]+)\/upload$/);
    if (uploadMatch && method === 'POST') {
      const decoded = safeDecodePathParam(uploadMatch[1]);
      if (!decoded) return jsonResponse({ error: 'Invalid form ID.' }, 400);
      return handleFileUpload(request, env, decoded);
    }

    const respondMatch = url.pathname.match(/^\/api\/public\/forms\/([^/]+)\/respond$/);
    if (respondMatch && method === 'POST') {
      const decoded = safeDecodePathParam(respondMatch[1]);
      if (!decoded) return jsonResponse({ error: 'Invalid form ID.' }, 400);
      return handlePublicFormRespond(request, env, ctx, decoded);
    }

    const ownerNotifyMatch = url.pathname.match(/^\/api\/forms\/([^/]+)\/owner-notification$/);
    if (ownerNotifyMatch && method === 'PUT') {
      const decoded = safeDecodePathParam(ownerNotifyMatch[1]);
      if (!decoded) return jsonResponse({ error: 'Invalid form ID.' }, 400);
      return handleOwnerNotificationConfig(request, env, decoded);
    }

    if (url.pathname === '/api/files' && method === 'GET') {
      return handleFileDownload(request, env);
    }

    if (url.pathname === '/api/public/receipt-email' && method === 'POST') {
      return handleReceiptEmail(request, env);
    }

    // OAuth 2.1 Discovery (RFC 9728 Protected Resource Metadata + RFC 8414 Authorization Server Metadata)
    if (
      url.pathname === '/.well-known/oauth-protected-resource' ||
      url.pathname.startsWith('/.well-known/oauth-protected-resource/')
    ) {
      const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version, Accept',
      };
      if (method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      const suffix = url.pathname
        .slice('/.well-known/oauth-protected-resource'.length)
        .replace(/^\/+|\/+$/g, '');
      if (!ALLOWED_WELL_KNOWN_RESOURCE_SUFFIXES.has(suffix)) {
        return jsonResponse({ error: 'Protected resource metadata not found.' }, 404);
      }
      const resourcePath = suffix ? `/${suffix}` : '/api/ai/mcp';
      const publicOrigin = getPublicOrigin(url);
      return new Response(
        JSON.stringify(
          buildProtectedResourceMetadata({
            baseUrl: publicOrigin,
            resourcePath,
          })
        ),
        {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            'X-Content-Type-Options': 'nosniff',
            'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
          },
        }
      );
    }

    if (
      url.pathname === '/.well-known/oauth-authorization-server' ||
      url.pathname.startsWith('/.well-known/oauth-authorization-server/') ||
      url.pathname === '/.well-known/openid-configuration'
    ) {
      const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version, Accept',
      };
      if (method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      const publicOrigin = getPublicOrigin(url);
      return new Response(
        JSON.stringify(
          buildAuthorizationServerMetadata({
            baseUrl: publicOrigin,
          })
        ),
        {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            'X-Content-Type-Options': 'nosniff',
            'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
          },
        }
      );
    }

    // OAuth 2.1 backend protocol routes (DCR, token exchange/refresh, revocation)
    if (
      url.pathname === '/oauth/register' ||
      url.pathname === '/oauth/token' ||
      url.pathname === '/oauth/revoke'
    ) {
      return proxyApiRequest(request, env);
    }

    // OAuth 2.1 interactive browser consent screen (React SPA)
    if (
      /^\/oauth\/authorize\/?$/i.test(url.pathname) &&
      (method === 'GET' || method === 'HEAD')
    ) {
      const indexRequest = new Request(new URL('/index.html', url.origin).toString(), {
        method: 'GET',
        headers: { Accept: 'text/html' },
      });
      const assetResp = await env.ASSETS.fetch(indexRequest);
      const headers = new Headers(assetResp.headers);
      headers.set('X-Robots-Tag', 'noindex, nofollow');
      headers.set('X-Frame-Options', 'DENY');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
      headers.set('Content-Security-Policy', OAUTH_AUTHORIZE_CSP);
      headers.set('Referrer-Policy', 'no-referrer');
      headers.set('Cache-Control', 'no-store');
      headers.set('Content-Type', 'text/html; charset=utf-8');
      if (method === 'HEAD') {
        return new Response(null, { status: assetResp.ok ? 200 : assetResp.status, headers });
      }
      return new Response(assetResp.body, {
        status: assetResp.ok ? 200 : assetResp.status,
        headers,
      });
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return proxyApiRequest(request, env);
    }

    const publicFormMatch = url.pathname.match(/^\/r\/([^/]+)\/?$/);
    if (publicFormMatch && (method === 'GET' || method === 'HEAD')) {
      const decoded = safeDecodePathParam(publicFormMatch[1]);
      if (!decoded) return jsonResponse({ error: 'Invalid form ID.' }, 400);
      return handlePublicFormPage(request, env, decoded);
    }

    return env.ASSETS.fetch(request);
  },
};
