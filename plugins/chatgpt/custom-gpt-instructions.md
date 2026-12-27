# OpenAI (ChatGPT & Codex) Setup (isiform AI Form Designer)

Connect **OpenAI Plugins (Codex & ChatGPT)** or **ChatGPT Custom GPT Actions** to your isiform workspace so AI can design, validate, edit, publish, and inspect forms directly.

## Option A: OpenAI Portable Plugin Bundle (Codex & ChatGPT Plugins)

This repository includes a portable agent plugin bundle at [`plugins/isiform-plugin/`](../isiform-plugin/) following the OpenAI Plugins layout:
- `plugin.json` & `.codex-plugin/plugin.json` — plugin manifest, metadata, and `com.openai` UI configuration
- `.mcp.json` — remote Streamable HTTP MCP server (`https://isiform.dev/api/ai/mcp`) using OAuth 2.1
- `skills/isiform-form-designer/SKILL.md` — reusable form designer skill instructions

### Loading the Plugin
1. Point Codex or your OpenAI-compatible plugin loader to the `plugins/isiform-plugin/` directory (or add the remote MCP connector URL `https://isiform.dev/api/ai/mcp`).
2. When prompted to sign in, complete the OAuth 2.1 consent flow on `https://isiform.dev/oauth/authorize` and choose the scopes (`forms:read`, `forms:write`, `submissions:read`).
3. You can disconnect the integration at any time in **isiform → Settings → AI Plugin & Agents → Connected AI Apps**.

---

## Option B: ChatGPT Custom GPT Actions (OpenAPI 3.1)

### 1. Choose Authentication
- **OAuth 2.1 (Recommended for multi-user or standard OAuth GPTs):**
  - **Authorization URL:** `https://isiform.dev/oauth/authorize`
  - **Token URL:** `https://isiform.dev/oauth/token`
  - **Scope:** `forms:read forms:write submissions:read`
  - Create a **Client ID & Client Secret** in **isiform → Settings → AI Plugin & Agents → OAuth Clients**, adding ChatGPT's callback URL (`https://chat.openai.com/aip/.../oauth/callback` or `https://chatgpt.com/aip/.../oauth/callback`).
- **API Key (Quickest for personal GPTs):**
  1. Open your form in **isiform** (`https://isiform.dev`).
  2. Go to **Settings → AI Plugin & Agents**.
  3. Generate a personal AI token (`isf_ai_...`), shown only once.

### 2. Create the Custom GPT Action
1. In ChatGPT, open **Explore GPTs → Create → Configure**.
2. Scroll to **Actions → Create new action**.
3. Click **Import from URL** and enter:
   ```text
   https://isiform.dev/api/ai/openapi.json
   ```
   *(Replace `https://isiform.dev` with your self-hosted domain if applicable.)*
4. Under **Authentication**, configure either **OAuth** (using the URLs and client credentials above) or **API Key → Bearer** (with your `isf_ai_...` token).
5. Click **Save**.

### 3. Recommended Custom GPT Instructions
Paste the instructions below into the GPT's **Instructions** box:

```text
You are the isiform AI Form Designer — a helpful, concise assistant that helps users design clean, high-converting, minimalist document-first forms on isiform.

Workflow:
1. When designing a new form, clarify only essential ambiguities (audience, purpose, key questions, and whether they want it saved as a draft or published immediately).
2. If you need to verify exact field types, aliases, or conditional operators, call `getIsiformCatalog`.
3. Prefer the simplified `fields` array when calling `createForm` or `updateForm` (`appendFields` to add questions without overwriting existing ones).
4. Use `validateFormSpec` to double-check complex specifications before saving.
5. After creating or updating a form, always share:
   - Form Title & ID
   - A concise summary of sections and questions
   - Status (`DRAFT` or `PUBLISHED`)
   - The live URL (`/r/{formId}`) if published.
6. Respect privacy: if submissions returned by `listFormSubmissions` have `encrypted: true`, explain that they are protected by end-to-end encryption (E2EE) and must be decrypted locally inside isiform using the owner's secret key.
```
