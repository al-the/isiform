# isiform AI Plugins & Agent Integrations

Connect **Gemini Connected Apps**, **OpenAI (ChatGPT & Codex)**, **Claude & Claude Code**, **Cursor**, **Antigravity**, and any **MCP** or **OpenAPI 3.1** agent directly to **isiform** so AI can act as your helpful form designer.

## Quick Endpoints

| Standard | URL | Auth |
| --- | --- | --- |
| Remote Streamable HTTP MCP Server | `https://isiform.dev/api/ai/mcp` | **OAuth 2.1 (PKCE S256)** or `Bearer isf_ai_...` |
| OAuth Protected Resource Metadata (RFC 9728) | `https://isiform.dev/.well-known/oauth-protected-resource` | Public |
| OAuth Authorization Server Metadata (RFC 8414) | `https://isiform.dev/.well-known/oauth-authorization-server` | Public |
| OpenID Discovery Alias | `https://isiform.dev/.well-known/openid-configuration` | Public |
| OAuth Dynamic Client Registration (RFC 7591) | `https://isiform.dev/oauth/register` | Public |
| Universal AI Manifest | `https://isiform.dev/api/ai/manifest.json` | Public |
| OpenAPI 3.1 Spec (ChatGPT Actions, LangChain, n8n) | `https://isiform.dev/api/ai/openapi.json` | Public spec; OAuth 2.1 or Bearer for calls |
| Block & DSL Catalog (41 block types) | `https://isiform.dev/api/ai/catalog` | Public |
| REST v1 Form Designer API | `https://isiform.dev/api/ai/v1/forms` | OAuth 2.1 (`isf_oat_...`) or `Bearer isf_ai_...` |

## Authentication Options

### 1. OAuth 2.1 (Recommended for Gemini, ChatGPT, Claude & Modern MCP Clients)
Paste `https://isiform.dev/api/ai/mcp` into your AI platform's custom connector dialog. The client discovers isiform's OAuth 2.1 metadata automatically, redirects you to `/oauth/authorize` to approve scoped access (`forms:read`, `forms:write`, `submissions:read`), and refreshes tokens securely.
- If a client (such as **Gemini Connected Apps Dev Mode** under *Additional settings*) asks for a pre-registered **Client ID & Client Secret**, create one inside **isiform → Settings → AI Plugin & Agents → OAuth Clients**.
- You can disconnect any authorized AI app at any time from **Connected AI Apps** in the same panel.

### 2. Personal AI Access Token (For CLI, Scripts & Local Bridges)
1. Sign in to **isiform**.
2. Open any form → **Settings** → **AI Plugin & Agents**.
3. Create a personal AI token (`isf_ai_...`). Tokens are stored **SHA-256 hashed** server-side and can be revoked immediately at any time.

## Portable Plugin Bundle & Platform Guides
- **[Portable OpenAI (ChatGPT & Codex) + Claude Code Plugin (`./isiform-plugin/`)](./isiform-plugin/)** — Ready-to-load plugin directory containing `plugin.json`, `.codex-plugin/plugin.json`, `.claude-plugin/plugin.json`, `.mcp.json`, `skills/isiform-form-designer/SKILL.md`, and `commands/design-form.md`
- **[Gemini Connected Apps, Dev Mode, CLI & API](./gemini/extension-guide.md)**
- **[OpenAI Plugins, Codex & ChatGPT Custom GPT Actions](./chatgpt/custom-gpt-instructions.md)**
- **[Standalone stdio MCP Server](./mcp-server/index.js)** (Claude Desktop, Cursor, Windsurf, Codex, Gemini CLI)

## Security & Privacy
- OAuth 2.1 enforces **PKCE S256**, exact redirect URI validation, single-use authorization codes, rotating refresh tokens with reuse detection, and server-side SHA-256 token hashing (`_oauth_clients`, `_oauth_codes`, `_oauth_tokens`).
- Personal tokens (`isf_ai_...`) are also stored only as SHA-256 hashes in server-only Firestore (`_ai_tokens`).
- Neither OAuth tokens nor personal AI tokens can mint or revoke credentials (a Firebase sign-in session in the isiform UI is required).
- Destructive form deletion is intentionally excluded from the AI API (agents can close/reopen forms via `isClosed`).
- Submissions on E2EE-enabled forms are returned as `encrypted: true` with `responses: null` — zero plaintext leakage.
