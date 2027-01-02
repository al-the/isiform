import { resolvePublicOrigin } from '../../shared/oauth.js';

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

export async function onRequest(context) {
  const { request, env } = context;
  const incomingUrl = new URL(request.url);
  const apiOrigin = String(env?.API_ORIGIN || '').trim().replace(/\/+$/, '');
  if (!apiOrigin) {
    return new Response(JSON.stringify({ error: 'Backend API_ORIGIN secret is not configured.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  const publicOrigin = resolvePublicOrigin({
    currentOrigin: incomingUrl.origin,
  });
  const targetUrl = `${apiOrigin}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers();
  for (const [key, value] of request.headers.entries()) {
    const lowerKey = key.toLowerCase();
    if (!HOP_BY_HOP_REQUEST_HEADERS.has(lowerKey) && !lowerKey.startsWith('x-isiform-')) {
      headers.set(key, value);
    }
  }

  // Forward the true visitor IP and public origin so backend rate limiting & OAuth links never leak API_ORIGIN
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
    const lowerKey = key.toLowerCase();
    if (!HOP_BY_HOP_RESPONSE_HEADERS.has(lowerKey)) {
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
