<p align="center">
  <img src="./public/isiformdev.png" alt="isiform logo" height=300>
</p>

# isiform is easy

An open-source, minimalist document-first form builder. Write forms like a document—with branching logic, repeatable tables, live score calculations, submission receipts, and optional zero-knowledge end-to-end encryption.

**Live App:** [https://isiform.dev](https://isiform.dev)  
Built and maintained by **Malim AI Labs Social Enterprise**.

> **First time using isiform?** Read the **[Complete User Guide (`GUIDE.md`)](GUIDE.md)** for visual walkthroughs of the editor, all 41 blocks, conditional logic, answer piping, and E2EE Storage Mode.

---

## Features

- **Document-First Block Editor & Multi-Workspace Sidebar**
  - Clean porcelain writing canvas with inline editing, multi-column side-by-side layouts, and a `/` slash command palette for 41 block types.
  - **Desktop-only rich editing shortcuts**: Full editor Undo/Redo (`Ctrl/Cmd + Z`, `Ctrl/Cmd + Shift + Z` / `Ctrl + Y`), **Bold**, **Italic**, **Underline**, validated **Hyperlinks** (`Ctrl/Cmd + B/I/U/K` and a floating selection toolbar), and **Center / Left Alignment** for layout text blocks (`FORM_TITLE`, `HEADING_1`–`HEADING_3`, `TEXT`, `LABEL`, standalone `TITLE`), images, and videos.
  - **Notion-style Workspace Sidebar**: Organize forms across multiple workspaces (create, rename, delete), manage saved forms via a three-dot actions menu (**Publish**, **Suspend / Resume**, **Duplicate** saved drafts or published forms as independent copies, and **Delete**), and jump straight to **Browse templates** or **Reach your respondents**.
  - Accessible block relocation via mouse drag-and-drop, touch drag handle, mobile one-tap up/down controls, and keyboard shortcuts (`Alt + ↑/↓` or `↑/↓/Home/End` on drag handles).
  - Ready-to-use templates including Visual Test Quiz (with embedded images and automatic scoring), Customer Satisfaction Survey, Event RSVP, Contact Us, Job Application, Bug Report, Order Request, and Workshop Registration.
- **Live Petition Forms & Animated Prismatic Counter Bar**
  - Optional **Live petition counter** toggle in **Settings** (off by default so submission counts remain private on standard forms).
  - Track submissions toward a **Desired amount** (custom goal with quick presets `100`–`10,000` and percentage readout) or **Infinity (`♾️`)** for open-ended petitions, with a customizable counter label (e.g. `signatures`, `supporters`, `pledges`).
  - Displays an animated 5-stop prismatic bar floating transparently above the form sheet on desktop live forms, collapsing into a compact 2-row header on mobile, updating live via visibility-aware polling (`/api/public/forms/:formId/petition`) and immediately on submission—plus a `+1 sign` preview test control inside Studio Preview.
- **Isomorphic Form Engine (`shared/engine.js`, `shared/richText.js`)**
  - Zero-DOM 1D block stream shared identically between the React client and Express server, with structured rich inline runs (`richRuns`) kept cleanly separate from plain text (`payload.text`).
  - Multi-page flows (`PAGE_BREAK`), `@` answer piping, hidden URL parameters, calculated variables, 21 conditional operators, 6 logic actions, and asymmetric field validation.
- **Privacy & High-Trust Workflows**
  - **Optional End-to-End Encrypted Storage Mode (`src/utils/e2ee.js`)**: Browser-generated `ECDH P-256` + `HKDF/SHA-256` + `AES-256-GCM` keypairs. Respondent browsers encrypt answers locally before transmission, and only the author's downloaded secret key can decrypt responses.
  - **Instant Suspend & Resume**: Pause public access and new submissions on any live form directly from the sidebar without losing your link or form structure, and resume anytime.
  - **Prefilled & Locked URLs**: Populate fields via `?prefill_<questionId>=value&lock_<questionId>=1` with read-only locks.
  - **Receipts, Email Copies, File Uploads & Non-PII Status Tracking**: Supports respondent file attachments up to 10 MB, automatic email receipt copies when an email field is filled, Reference IDs (`sub_...`), downloadable `.txt` receipts, a live published-form privacy disclaimer, and a public status tracker (`/track/:submissionId`).
  - **Signed Webhooks**: HMAC-SHA256 signed webhook deliveries with test triggers and delivery logs.
- **AI Assistant & Standard MCP Server (`shared/ai-plugin.js`, `shared/oauth.js`, `plugins/`)**
  - Connect **Google Gemini** or any **standard Model Context Protocol (MCP)** client to draft, validate, edit, publish, and inspect forms.
  - Full **OAuth 2.1 + PKCE (`S256`)** server with RFC 9728 Protected Resource Metadata, RFC 8414 Authorization Server Metadata, RFC 7591 Dynamic Client Registration, rotating refresh tokens, and an interactive `/oauth/authorize` consent page.
  - Includes **Remote Streamable HTTP MCP** (`/api/ai/mcp`), a **local stdio MCP bridge** (`plugins/mcp-server/index.js`), **Gemini API function calling** (`plugins/gemini/gemini-tools.json`), and revocable personal access tokens (`isf_ai_...`).
  - Strict safety guarantees—scoped permissions (`forms:read`, `forms:write`, `submissions:read`), no destructive form deletion via AI, and zero plaintext leakage for E2EE forms.

### Live Petition Counter Overview

![isiform Live Petition Counter Bar](docs/images/live-petition-counter.svg)

---

## Tech Stack

- **Frontend**: React 19, Vite 6, Lucide Icons, Web Crypto API
- **Backend**: Node.js, Express 4, Firebase Admin SDK
- **Database & Auth**: Firebase Authentication & Cloud Firestore (`firestore.rules`)

## AI Assistant & MCP Integration

Connect **Google Gemini** or any standard **MCP** client to your isiform workspace:

1. **Google Gemini (Recommended):** Copy `https://isiform.dev/api/ai/mcp`, paste it into **Gemini → Connectors → + Custom**, and sign in on `/oauth/authorize` to approve access.
2. **Manage Connections & Standard MCP:** Open any form → **Settings → AI Assistant** to view or disconnect linked AI assistants, or expand **Standard MCP Server & Developer Options** for MCP JSON configs, personal **`isf_ai_...`** tokens, and optional manual OAuth credentials.

| Standard / Platform | Endpoint | Auth |
| --- | --- | --- |
| Remote Streamable HTTP MCP Server | `https://isiform.dev/api/ai/mcp` | **OAuth 2.1 (PKCE S256)** or `Bearer isf_ai_...` |
| OAuth Protected Resource Metadata (RFC 9728) | `https://isiform.dev/.well-known/oauth-protected-resource` | Public |
| OAuth Authorization Server Metadata (RFC 8414) | `https://isiform.dev/.well-known/oauth-authorization-server` | Public |
| OAuth Dynamic Client Registration (RFC 7591) | `https://isiform.dev/oauth/register` | Public |
| Universal AI Manifest | `https://isiform.dev/api/ai/manifest.json` | Public |
| OpenAPI 3.1 Spec | `https://isiform.dev/api/ai/openapi.json` | Public spec; OAuth 2.1 or Bearer for calls |
| Block & DSL Catalog (41 block types) | `https://isiform.dev/api/ai/catalog` | Public |
| REST v1 Form Designer API | `https://isiform.dev/api/ai/v1/forms` | OAuth 2.1 (`isf_oat_...`) or `Bearer isf_ai_...` |

- **Step-by-step guide:** [Section 11 of `GUIDE.md`](GUIDE.md#11-ai-form-designer--agent-integrations)
- **Setup docs & bridges:** [`plugins/README.md`](plugins/README.md) · [Google Gemini & CLI](plugins/gemini/extension-guide.md) · [stdio MCP bridge](plugins/mcp-server/index.js)

> **Privacy note:** AI tokens and OAuth grants cannot mint/revoke credentials, form deletion is excluded from the AI API (use `isClosed`), and submissions on E2EE forms return `encrypted: true` with `responses: null`.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server |
| `npm run build` | Validate `ROADMAP.md`, sync `public/roadmap.xml`, and build production frontend into `dist/` |
| `npm start` | Start Express API & static file server |
| `npm test` | Run unit tests for the form engine, rich inline text, AI plugin, OAuth 2.1/MCP discovery, email alerts, and roadmap ledger |
| `npm run sync:roadmap` | Regenerate `public/roadmap.xml` from `ROADMAP.md` |
| `npm run check:roadmap` | Validate `ROADMAP.md` schema and verify `public/roadmap.xml` parity |
| `npm run lint:rules` | Lint `firestore.rules` with Firebase security rules ESLint plugin |

---

## Project Structure

```text
.
├── ROADMAP.md              # Canonical open-source roadmap & chronological contribution timeline
├── shared/
│   ├── engine.js           # Isomorphic 1D block stream, logic, cloning & validation engine
│   ├── engine.test.js      # Node.js unit tests for engine & duplication guarantees
│   ├── richText.js         # Zero-DOM inline formatting runs & hyperlink sanitizer
│   ├── richText.test.js    # Unit tests for layout rich formatting & URL validation
│   ├── ai-plugin.js        # AI catalog, spec compiler, OpenAPI 3.1 & MCP tool definitions
│   ├── ai-plugin.test.js   # Unit tests for AI plugin compilation & validation
│   ├── oauth.js            # Isomorphic OAuth 2.1, PKCE S256 & MCP discovery metadata helpers
│   ├── oauth.test.js       # Unit tests for OAuth 2.1, PKCE & redirect safety
│   ├── email.js            # Email receipt & owner alert template helpers
│   ├── email.test.js       # Unit tests for email builders
│   ├── roadmap.js          # Isomorphic ROADMAP.md parser, schema validator & XML builder
│   ├── roadmap.test.js     # Unit tests for roadmap ledger & XML parity
│   └── templates.js        # Built-in form & quiz template gallery
├── scripts/
│   ├── sync-roadmap-xml.js # Syncs public/roadmap.xml from ROADMAP.md
│   ├── verify-roadmap-updated.js # Enforces ROADMAP.md updates in Git hooks & CI
│   └── git-hooks/          # Local pre-commit hook enforcing ROADMAP.md updates
├── plugins/
│   ├── README.md           # Quick endpoints & Gemini / standard MCP setup index
│   ├── gemini/             # Google Gemini Connected Apps, CLI & API guide
│   └── mcp-server/         # Standalone stdio MCP bridge
├── src/
│   ├── components/
│   │   ├── LandingPage.jsx
│   │   ├── RoadmapPage.jsx # Dedicated /roadmap public transparency & timeline page
│   │   ├── OAuthConsentPage.jsx # Interactive OAuth 2.1 consent screen (/oauth/authorize)
│   │   ├── WorkspaceSidebar.jsx # Multi-workspace switcher & form actions drawer
│   │   ├── BlockStreamEditor.jsx
│   │   ├── RichTextBlock.jsx # Desktop rich formatting & hyperlinking for layout blocks
│   │   ├── LogicBlockEditor.jsx
│   │   ├── PetitionCounterBar.jsx # Animated prismatic live petition counter bar
│   │   ├── RespondentRuntime.jsx
│   │   ├── AiPluginPanel.jsx
│   │   └── SubmissionsAndIntegrations.jsx
│   ├── utils/
│   │   └── e2ee.js         # Client-side ECDH P-256 + AES-256-GCM encryption
│   ├── App.jsx
│   ├── firebase.js
│   └── index.css
├── public/                 # Static assets & auto-synced roadmap.xml served at /
├── worker/index.js         # Cloudflare Edge Worker (SPA, OG previews, OAuth discovery & proxy)
├── server.js               # Express API, OAuth 2.1, AI/MCP endpoints, webhooks & static host
├── firestore.rules         # Cloud Firestore security rules
└── firebase-blueprint.json # Firestore data model schema
```

---

## Open-Source Roadmap, Contributing & Security

We build in the open with full contributor transparency:
- **Live Roadmap & Contribution Timeline:** [https://isiform.dev/roadmap](https://isiform.dev/roadmap)
- **Canonical Ledger (`ROADMAP.md`):** [ROADMAP.md](ROADMAP.md)
- **Machine-Readable XML Feed:** [https://isiform.dev/roadmap.xml](https://isiform.dev/roadmap.xml) (`public/roadmap.xml`)

> **Mandatory Contributor Rule:** Every commit or pull request to `main` that adds a feature or resolves an issue/bug/security item **must** prepend an entry to [`ROADMAP.md`](ROADMAP.md) with the contributor's GitHub handle (`@username`) and run `npm run sync:roadmap`. This is automatically enforced via our Git `pre-commit` hook and GitHub Actions CI.

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

If you discover a security vulnerability—especially related to end-to-end encryption, authentication, or Firestore rules—please follow [SECURITY.md](SECURITY.md).

By using **isiform**, you agree to our **[Terms of Use, Fair Usage Policy & Compliance Policy (`TERMS.md`)](TERMS.md)** (maintained in Malaysia by **Malim AI Labs Social Enterprise**).

---

## License

Licensed under the [MIT License](LICENSE).  
© 2026 Malim AI Labs Social Enterprise. All rights reserved.
