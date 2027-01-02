#!/usr/bin/env node
/**
 * isiform standalone stdio MCP server (zero dependencies, Node.js 20+)
 *
 * Bridges any local MCP host (Claude Desktop, Cursor, Windsurf, Antigravity,
 * Gemini CLI, Codex, etc.) to your isiform instance via /api/ai/mcp.
 *
 * Environment variables:
 *   ISIFORM_API_URL  Base URL of your isiform server (default: https://isiform.dev)
 *   ISIFORM_API_KEY  Personal AI Access Token (isf_ai_...) from Settings → AI Plugin & Agents
 */

import readline from 'node:readline';

const RAW_API_URL = String(process.env.ISIFORM_API_URL || 'https://isiform.dev').replace(/\/+$/, '');
const API_KEY = String(process.env.ISIFORM_API_KEY || '').trim();
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_LINE_BYTES = 1_048_576; // 1 MB

function validateApiBaseUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid ISIFORM_API_URL: "${raw}"`);
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error('ISIFORM_API_URL must use https:// (http:// is allowed only for localhost/loopback).');
  }
  return parsed.toString().replace(/\/+$/, '');
}

const API_URL = validateApiBaseUrl(RAW_API_URL);
const MCP_ENDPOINT = `${API_URL}/api/ai/mcp`;

function writeResponse(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

async function forwardRpc(message) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (API_KEY) {
    headers.Authorization = `Bearer ${API_KEY}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let resp;
  try {
    resp = await fetch(MCP_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  if (resp.status === 204) return null;

  const text = await resp.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Unexpected non-JSON response (HTTP ${resp.status}) from isiform MCP endpoint.`);
  }

  if (!resp.ok && !data?.error) {
    throw new Error(data?.message || `HTTP ${resp.status} from isiform MCP endpoint.`);
  }
  return data;
}

if (!API_KEY) {
  process.stderr.write(
    '[isiform-mcp] Warning: ISIFORM_API_KEY is not set. Authenticated tool calls will fail until you generate a token in isiform Settings → AI Plugin & Agents.\n'
  );
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', async (line) => {
  if (Buffer.byteLength(line, 'utf8') > MAX_LINE_BYTES) {
    writeResponse({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Request exceeds maximum allowed size.' },
    });
    return;
  }
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    writeResponse({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error: invalid JSON.' },
    });
    return;
  }

  // Notifications have no id and expect no response
  if (msg.id === undefined || msg.id === null) {
    try {
      await forwardRpc(msg);
    } catch (err) {
      process.stderr.write(`[isiform-mcp] Notification error: ${err.message}\n`);
    }
    return;
  }

  try {
    const result = await forwardRpc(msg);
    if (result) writeResponse(result);
  } catch (err) {
    writeResponse({
      jsonrpc: '2.0',
      id: msg.id,
      error: {
        code: -32000,
        message: err?.message || 'Failed to communicate with isiform MCP endpoint.',
      },
    });
  }
});
