# isiform AI Assistant & MCP Integrations

Connect **Google Gemini** or any **standard Model Context Protocol (MCP)** client directly to **isiform** so AI can help draft, validate, update, publish, and review your forms.

## Quick Endpoints

| Standard | URL | Auth |
| --- | --- | --- |
| Remote Streamable HTTP MCP Server | `https://isiform.dev/api/ai/mcp` | **OAuth 2.1 (PKCE S256)** or `Bearer isf_ai_...` |
| OAuth Protected Resource Metadata (RFC 9728) | `https://isiform.dev/.well-known/oauth-protected-resource` | Public |
| OAuth Authorization Server Metadata (RFC 8414) | `https://isiform.dev/.well-known/oauth-authorization-server` | Public |
| OpenID Discovery Alias | `https://isiform.dev/.well-known/openid-configuration` | Public |
| OAuth Dynamic Client Registration (RFC 7591) | `https://isiform.dev/oauth/register` | Public |
| Universal AI Manifest | `https://isiform.dev/api/ai/manifest.json` | Public |
| OpenAPI 3.1 Spec | `https://isiform.dev/api/ai/openapi.json` | Public spec; OAuth 2.1 or Bearer for calls |
| Block & DSL Catalog (41 block types) | `https://isiform.dev/api/ai/catalog` | Public |
| REST v1 Form Designer API | `https://isiform.dev/api/ai/v1/forms` | OAuth 2.1 (`isf_oat_...`) or `Bearer isf_ai_...` |

## Authentication Options

### 1. OAuth 2.1 (Recommended for Google Gemini & Standard MCP Clients)
Paste `https://isiform.dev/api/ai/mcp` into **Google Gemini → Connectors → + Custom** (or any OAuth-enabled MCP client). The client discovers isiform's OAuth 2.1 metadata automatically, redirects you to `/oauth/authorize` to approve permissions (`forms:read`, `forms:write`, `submissions:read`), and refreshes tokens securely.
- View or disconnect connected AI assistants anytime under **isiform → Settings → AI Assistant → Connected AI**.
- If a client asks for manual OAuth credentials under *Additional settings*, create a Client ID & Secret inside **Settings → AI Assistant → Standard MCP Server & Developer Options**.

### 2. Personal Access Token (For CLI, Scripts & Local MCP Bridges)
1. Sign in to **isiform** and open any form.
2. Go to **Settings → AI Assistant → Standard MCP Server & Developer Options**.
3. Create a personal access token (`isf_ai_...`). Tokens are stored **SHA-256 hashed** server-side and can be revoked anytime.

## Included Guides & Bridges
- **[Google Gemini Setup, CLI & API Guide](./gemini/extension-guide.md)**
- **[Standalone stdio MCP Server](./mcp-server/index.js)** (for standard MCP clients using stdio)

## Security & Privacy
- OAuth 2.1 enforces **PKCE S256** for public clients, exact redirect URI validation, single-use authorization codes, rotating refresh tokens with reuse detection, and server-side SHA-256 token hashing (`_oauth_clients`, `_oauth_codes`, `_oauth_tokens`).
- Personal tokens (`isf_ai_...`) are also stored only as SHA-256 hashes in server-only Firestore (`_ai_tokens`).
- Neither OAuth tokens nor personal AI tokens can mint or revoke credentials (a Firebase sign-in session in the isiform UI is required).
- Destructive form deletion is intentionally excluded from the AI API (agents can close/reopen forms via `isClosed`).
- Submissions on E2EE-enabled forms are returned as `encrypted: true` with `responses: null` — zero plaintext leakage.
