# isiform

An open-source, minimalist document-first form builder. Write forms like a document—with branching logic, repeatable tables, live score calculations, submission receipts, and optional zero-knowledge end-to-end encryption.

**Live App:** [https://isiform.dev](https://isiform.dev)  
Built and maintained by **Malim AI Labs Social Enterprise**.

> **First time using isiform?** Read the **[Complete User Guide (`GUIDE.md`)](GUIDE.md)** for visual walkthroughs of the editor, all 41 blocks, conditional logic, answer piping, and E2EE Storage Mode.

---

## Features

- **Document-First Block Editor**
  - Clean porcelain writing canvas with inline editing, multi-column side-by-side layouts, and a `/` slash command palette for 41 block types.
  - Accessible block relocation via mouse drag-and-drop, touch drag handle, mobile one-tap up/down controls, and keyboard shortcuts (`Alt + ↑/↓` or `↑/↓/Home/End` on drag handles).
  - Ready-to-use templates including Visual Test Quiz (with embedded images and automatic scoring), Customer Satisfaction Survey, Event RSVP, Contact Us, Job Application, Bug Report, Order Request, and Workshop Registration.
- **Isomorphic Form Engine (`shared/engine.js`)**
  - Zero-DOM 1D block stream shared identically between the React client and Express server.
  - Multi-page flows (`PAGE_BREAK`), `@` answer piping, hidden URL parameters, calculated variables, 21 conditional operators, 6 logic actions, and asymmetric field validation.
- **Privacy & High-Trust Workflows**
  - **Optional End-to-End Encrypted Storage Mode (`src/utils/e2ee.js`)**: Browser-generated `ECDH P-256` + `HKDF/SHA-256` + `AES-256-GCM` keypairs. Respondent browsers encrypt answers locally before transmission, and only the author's downloaded secret key can decrypt responses.
  - **Prefilled & Locked URLs**: Populate fields via `?prefill_<questionId>=value&lock_<questionId>=1` with read-only locks.
  - **Receipts & Non-PII Status Tracking**: Every submission receives a Reference ID (`sub_...`), downloadable `.txt` receipt, and public status tracker (`/track/:submissionId`) supporting `Submitted`, `Under Review`, `Approved`, and `Action Required` states.
  - **Signed Webhooks**: HMAC-SHA256 signed webhook deliveries with test triggers and delivery logs.
- **AI Form Designer & Agent Integrations (`shared/ai-plugin.js`, `plugins/`)**
  - Connect **ChatGPT**, **Gemini**, **Claude**, **Cursor**, **Antigravity**, and any **MCP** or **OpenAPI 3.1** agent to design, validate, edit, publish, and inspect forms.
  - Supports **Remote Streamable HTTP MCP** (`/api/ai/mcp`), a **local stdio MCP bridge** (`plugins/mcp-server/index.js`), **OpenAPI 3.1 Actions** (`/api/ai/openapi.json`), **Gemini API function calling** (`plugins/gemini/gemini-tools.json`), and a **REST v1 API** (`/api/ai/v1/*`).
  - Uses revocable, SHA-256-hashed personal AI access tokens (`isf_ai_...`) with strict safety guarantees—no destructive form deletion via AI and zero plaintext leakage for E2EE forms.

---

## Tech Stack

- **Frontend**: React 19, Vite 6, Lucide Icons, Web Crypto API
- **Backend**: Node.js, Express 4, Firebase Admin SDK
- **Database & Auth**: Firebase Authentication & Cloud Firestore (`firestore.rules`)

---

## Quick Start

### Prerequisites

- Node.js 20+
- A Firebase project with **Authentication** (Google Sign-In) and **Cloud Firestore** enabled

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment & Firebase

1. Copy `.env.example` to `.env` and adjust values as needed:
   ```bash
   cp .env.example .env
   ```
2. Update `firebase-applet-config.json` with your Firebase web app configuration and Firestore database ID, and ensure Application Default Credentials (or `GOOGLE_APPLICATION_CREDENTIALS`) are available for `firebase-admin` on the server.
3. Deploy Firestore security rules:
   ```bash
   firebase deploy --only firestore:rules
   ```

### 3. Run in development

Start the API server and Vite frontend in separate terminals:

```bash
# Terminal 1 — Express API server (default port 8080)
npm start

# Terminal 2 — Vite dev server (proxies /api to localhost:8080)
npm run dev
```

### 4. Build for production

```bash
npm run build
npm start
```

### 5. Deploy frontend on Cloudflare Pages (with Firebase backend)

See **[docs/DEPLOY_CLOUDFLARE.md](docs/DEPLOY_CLOUDFLARE.md)** for hosting `dist/` on Cloudflare Pages (`isiform.dev`) with `functions/api/[[path]].js` proxying `/api/*` to the Cloud Run backend.

---

## AI Form Designer Integration

Connect **ChatGPT**, **Gemini**, **Claude**, **Cursor**, **Antigravity**, or any **MCP** / **OpenAPI 3.1** agent to your isiform workspace:

1. Open any form → **Settings → AI Plugin & Agents** and generate a personal **`isf_ai_...`** access token (stored SHA-256 hashed, revocable anytime).
2. Point your AI client to the endpoint for your platform:

| Standard / Platform | Endpoint | Auth |
| --- | --- | --- |
| Universal AI Manifest | `https://isiform.dev/api/ai/manifest.json` | Public |
| OpenAPI 3.1 Spec (ChatGPT Actions, LangChain, n8n) | `https://isiform.dev/api/ai/openapi.json` | Public spec; Bearer for calls |
| Block & DSL Catalog (41 block types) | `https://isiform.dev/api/ai/catalog` | Public |
| Remote Streamable HTTP MCP Server | `https://isiform.dev/api/ai/mcp` | `Authorization: Bearer isf_ai_...` |
| REST v1 Form Designer API | `https://isiform.dev/api/ai/v1/forms` | `Authorization: Bearer isf_ai_...` |

- **Step-by-step guide:** [Section 11 of `GUIDE.md`](GUIDE.md#11-ai-form-designer--agent-integrations)
- **Platform setup docs:** [`plugins/README.md`](plugins/README.md) · [ChatGPT Custom GPT](plugins/chatgpt/custom-gpt-instructions.md) · [Gemini CLI / Antigravity / API](plugins/gemini/extension-guide.md) · [stdio MCP bridge](plugins/mcp-server/index.js)

> **Privacy note:** AI tokens cannot mint/revoke other tokens, form deletion is excluded from the AI API (use `isClosed`), and submissions on E2EE forms return `encrypted: true` with `responses: null`.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server |
| `npm run build` | Build production frontend into `dist/` |
| `npm start` | Start Express API & static file server |
| `npm test` | Run unit tests for the form engine (`shared/engine.test.js`) and AI plugin (`shared/ai-plugin.test.js`) |
| `npm run lint:rules` | Lint `firestore.rules` with Firebase security rules ESLint plugin |

---

## Project Structure

```text
.
├── shared/
│   ├── engine.js           # Isomorphic 1D block stream, logic & validation engine
│   ├── engine.test.js      # Node.js unit tests for engine guarantees
│   ├── ai-plugin.js        # AI catalog, spec compiler, OpenAPI 3.1 & MCP tool definitions
│   ├── ai-plugin.test.js   # Unit tests for AI plugin compilation & validation
│   └── templates.js        # Built-in form & quiz template gallery
├── plugins/
│   ├── README.md           # Quick endpoints & multi-platform AI setup index
│   ├── chatgpt/            # Custom GPT Actions instructions
│   ├── gemini/             # Gemini CLI / Antigravity guide & function declarations
│   └── mcp-server/         # Standalone stdio MCP bridge
├── src/
│   ├── components/
│   │   ├── LandingPage.jsx
│   │   ├── BlockStreamEditor.jsx
│   │   ├── LogicBlockEditor.jsx
│   │   ├── RespondentRuntime.jsx
│   │   ├── AiPluginPanel.jsx
│   │   └── SubmissionsAndIntegrations.jsx
│   ├── utils/
│   │   └── e2ee.js         # Client-side ECDH P-256 + AES-256-GCM encryption
│   ├── App.jsx
│   ├── firebase.js
│   └── index.css
├── public/                 # Static assets served at /
├── server.js               # Express API, AI/MCP endpoints, webhooks & static host
├── firestore.rules         # Cloud Firestore security rules
└── firebase-blueprint.json # Firestore data model schema
```

---

## Contributing & Security

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

If you discover a security vulnerability—especially related to end-to-end encryption, authentication, or Firestore rules—please follow [SECURITY.md](SECURITY.md).

---

## License

Licensed under the [MIT License](LICENSE).  
© 2026 Malim AI Labs Social Enterprise. All rights reserved.
