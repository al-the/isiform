# isiform AI Plugins & Agent Integrations

Connect **ChatGPT**, **Gemini**, **Claude**, **Cursor**, **Antigravity**, and any **MCP** or **OpenAPI** agent directly to **isiform** so AI can act as your helpful form designer.

## Quick Endpoints

| Standard | URL | Auth |
| --- | --- | --- |
| Universal AI Manifest | `https://isiform.dev/api/ai/manifest.json` | Public |
| OpenAPI 3.1 Spec (ChatGPT Actions, Gemini, LangChain, n8n) | `https://isiform.dev/api/ai/openapi.json` | Public spec; Bearer token for calls |
| Block & DSL Catalog (41 block types) | `https://isiform.dev/api/ai/catalog` | Public |
| Remote Streamable HTTP MCP Server | `https://isiform.dev/api/ai/mcp` | `Authorization: Bearer isf_ai_...` |
| REST v1 Form Designer API | `https://isiform.dev/api/ai/v1/forms` | `Authorization: Bearer isf_ai_...` |

## Generate an Access Token
1. Sign in to **isiform**.
2. Open any form → **Settings & Webhooks** → **AI Plugin & Agents**.
3. Create a personal AI token (`isf_ai_...`). Tokens are stored **SHA-256 hashed** server-side and can be revoked immediately at any time.

## Platform Guides
- **[ChatGPT Custom GPT Actions](./chatgpt/custom-gpt-instructions.md)**
- **[Gemini CLI, Antigravity & Gemini API Function Calling](./gemini/extension-guide.md)**
- **[Standalone stdio MCP Server](./mcp-server/index.js)** (Claude Desktop, Cursor, Windsurf, Codex, Gemini CLI)

## Security & Privacy
- AI tokens are prefixed `isf_ai_` and stored only as SHA-256 hashes in server-only Firestore (`_ai_tokens`).
- AI tokens **cannot** mint or revoke other tokens (Firebase ID token required for token management).
- Destructive form deletion is intentionally excluded from the AI API (agents can close/reopen via `isClosed`).
- Submissions on E2EE-enabled forms are returned as `encrypted: true` with `responses: null` — zero plaintext leakage.
