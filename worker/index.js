const DEFAULT_API_ORIGIN = 'https://isiform-808798380461.asia-south1.run.app';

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

async function proxyApiRequest(request, env) {
  const incomingUrl = new URL(request.url);
  const apiOrigin = (env?.API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/+$/, '');
  const targetUrl = `${apiOrigin}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers();
  for (const [key, value] of request.headers.entries()) {
    if (!HOP_BY_HOP_REQUEST_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  }

  // Forward the true visitor IP and original host so backend rate limiting & logging work accurately
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) {
    headers.set('CF-Connecting-IP', clientIp);
    const existingForwarded = request.headers.get('X-Forwarded-For');
    headers.set('X-Forwarded-For', existingForwarded ? `${existingForwarded}, ${clientIp}` : clientIp);
  }
  headers.set('X-Forwarded-Host', incomingUrl.host);
  headers.set('X-Forwarded-Proto', incomingUrl.protocol.replace(':', ''));

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(targetUrl, {
      method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });
  } catch {
    return new Response(
      JSON.stringify({ error: 'Upstream API is temporarily unavailable.' }),
      {
        status: 502,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const responseHeaders = new Headers();
  for (const [key, value] of upstreamResponse.headers.entries()) {
    if (!HOP_BY_HOP_RESPONSE_HEADERS.has(key.toLowerCase())) {
      responseHeaders.set(key, value);
    }
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB hard cap
const FORM_ID_RE = /^[a-zA-Z0-9_-]{3,40}$/;
const FILE_KEY_RE = /^uploads\/([a-zA-Z0-9_-]{3,40})\/([a-f0-9-]{36})\/([^/]+)$/i;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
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

  // Verify the form exists and is accepting public submissions before storing bytes
  const apiOrigin = (env?.API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/+$/, '');
  let formCheck;
  try {
    formCheck = await fetch(`${apiOrigin}/api/public/forms/${encodeURIComponent(formId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch {
    return jsonResponse({ error: 'Unable to verify form status right now.' }, 502);
  }
  if (!formCheck.ok) {
    return jsonResponse({ error: 'This form is not accepting file uploads.' }, formCheck.status === 404 ? 404 : 403);
  }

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

  const file = formData.get('file');
  if (!file || typeof file === 'string' || typeof file.stream !== 'function') {
    return jsonResponse({ error: 'Missing file field.' }, 400);
  }
  if (file.size <= 0) {
    return jsonResponse({ error: 'Cannot upload an empty file.' }, 400);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return jsonResponse({ error: 'File exceeds the 10 MB upload limit.' }, 413);
  }

  const safeName = sanitizeFileName(file.name);
  const contentType = file.type || 'application/octet-stream';
  const key = `uploads/${formId}/${crypto.randomUUID()}/${safeName}`;

  try {
    await env.ATTACHMENTS.put(key, file.stream(), {
      httpMetadata: {
        contentType,
      },
      customMetadata: {
        formId,
        originalName: safeName,
      },
    });
  } catch {
    return jsonResponse({ error: 'Failed to store uploaded file.' }, 500);
  }

  return jsonResponse(
    {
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
  const apiOrigin = (env?.API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/+$/, '');
  let verifyResp;
  try {
    verifyResp = await fetch(`${apiOrigin}/api/forms/${encodeURIComponent(formId)}/verify-owner`, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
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

  const originalName = sanitizeFileName(object.customMetadata?.originalName || match[3]);
  const asciiName = originalName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encodedName = encodeURIComponent(originalName);

  const headers = new Headers();
  headers.set('Content-Type', object.httpMetadata?.contentType || 'application/octet-stream');
  headers.set(
    'Content-Disposition',
    `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
  );
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'private, no-store');

  return new Response(object.body, {
    status: 200,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'www.isiform.dev') {
      url.hostname = 'isiform.dev';
      return Response.redirect(url.toString(), 301);
    }

    const uploadMatch = url.pathname.match(/^\/api\/public\/forms\/([^/]+)\/upload$/);
    if (uploadMatch && request.method.toUpperCase() === 'POST') {
      return handleFileUpload(request, env, decodeURIComponent(uploadMatch[1]));
    }

    if (url.pathname === '/api/files' && request.method.toUpperCase() === 'GET') {
      return handleFileDownload(request, env);
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return proxyApiRequest(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
