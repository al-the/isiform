# How to Use isiform — Complete First-Time User Guide

Welcome to **[isiform](https://isiform.dev)**, a minimalist document-first form builder. You write forms just like a clean document, then layer in branching logic, calculations, multi-column layouts, repeatable tables, receipts, and optional zero-knowledge end-to-end encryption whenever you need them.

No account is required to start drafting — you only sign in with Google when you are ready to save to your workspace or publish a live link.

---

## Table of Contents

1. [Quick Start in 60 Seconds](#1-quick-start-in-60-seconds)
2. [Understanding the Editor](#2-understanding-the-editor)
3. [Adding & Organizing Blocks](#3-adding--organizing-blocks)
4. [Complete Block Catalog Reference](#4-complete-block-catalog-reference)
5. [Using Conditional Logic (When / Then)](#5-using-conditional-logic-when--then)
6. [Answer Piping (`@` Mentions) & Variables](#6-answer-piping--mentions--variables)
7. [Multi-Page Forms & Custom Thank You Screens](#7-multi-page-forms--custom-thank-you-screens)
8. [Previewing, Saving, Publishing & Sharing](#8-previewing-saving-publishing--sharing) *(including [Live Petition Counter Bar](#live-petition-counter-bar-goal-or--infinity))*
9. [High-Trust Privacy: E2EE Storage Mode, Receipts & Tracking](#9-high-trust-privacy-e2ee-storage-mode-receipts--tracking)
10. [Signed Webhooks & Integrations](#10-signed-webhooks--integrations)
11. [AI Form Designer & Agent Integrations](#11-ai-form-designer--agent-integrations)
12. [Keyboard Shortcuts & Power Tips](#12-keyboard-shortcuts--power-tips)

---

## 1. Quick Start in 60 Seconds

```mermaid
flowchart LR
    A["1. Open isiform & click 'Draft now'"] --> B["2. Edit title & type '/' to add blocks"]
    B --> C["3. Click 'Add logic' for branching"]
    C --> D["4. Test live in 'Preview' tab"]
    D --> E["5. Sign in & click 'Publish'"]
    E --> F["6. Share /r/<id> link or embed"]
```

1. **Click `Draft now`** on the landing page. A clean blank form opens immediately—no sign-up wall.
2. **Start from a template (optional):** Click any fanned sample card on the landing page, or open **Templates** in the top bar / left workspace sidebar to start from *Blank*, *Event RSVP*, *Visual Test Quiz*, *Customer Satisfaction Survey*, *Job Application*, *Bug Report*, *Order Request*, or *Workshop Registration*.
3. **Edit inline:** Click any heading, paragraph, question prompt, placeholder, or option text to edit directly on the canvas. On desktop, highlight text inside any layout block to format it (**Bold**, **Italic**, **Underline**, or **Hyperlink**).
4. **Insert new blocks:** Type `/` on any blank text line (or at the bottom composer) to open the searchable block palette, or click **`+ Insert block`** at the top of the document.
5. **Preview live:** Switch to the **Preview** tab to interact with your form exactly as respondents will—including branching rules, calculations, validation, and simulated URL query parameters.
6. **Publish:** Click **Publish** in the top-right corner (signing in with Google if prompted) to generate your live respondent URL (`/r/<formId>`).

---

## 2. Understanding the Editor

![isiform Editor Anatomy](docs/images/editor-anatomy.svg)

| Area | What it does |
| --- | --- |
| **1 · Workspace Sidebar & Mode Tabs** | Open the left drawer (`☰`) to switch between multiple Notion-style **Workspaces** (add, rename, or delete), manage forms via each row's **`•••`** menu (**Publish**, **Suspend / Resume**, **Duplicate** saved drafts or published forms, or **Delete**), browse templates, or open **Reach your respondents**. Across the top bar, move between **Draft**, **Preview**, **Responses**, **Share**, **Settings**, and **Templates**. |
| **2 · Whisper Block Gutter** | Appears softly to the left of any hovered block: **`+`** inserts a new block below, **Trash** deletes the question group (`Alt + Click` deletes only a single block), and **`⋮⋮`** drags to reorder or opens the block Options menu. |
| **3 · `/` Slash & `@` Mention** | Type `/` anywhere to insert from 41 block types. Type `@` inside titles, headings, or text to dynamically insert a respondent's earlier answer, a calculated variable, or `@Today`. |
| **4 · Quick Actions Strip** | One-click access to **`+ Insert block`**, **`Add logic`** (inserts & opens a rule right before the Thank You screen), and **`Enable E2EE`**. |
| **5 · Side-by-Side Columns** | Open any block's **`⋮⋮`** menu and pick **Side-by-side (2 columns)** to pair it horizontally with the next block. Choose **Make full width** anytime to unpair. |
| **6 · Inline Logic Chips** | System blocks (`Conditional logic`, `Calculated fields`, `Hidden URL fields`, `Page break`) stay collapsed as neat 1-line summary chips while writing. Click any chip to expand its drawer. |

> **Desktop Formatting & Undo/Redo:** On desktop browsers, use `Ctrl/Cmd + Z` and `Ctrl/Cmd + Shift + Z` (or `Ctrl + Y`) to undo or redo edits across the form. Inside **layout text blocks** (*Form title*, *Heading 1–3*, *Text*, *Label*, and standalone *Title*), select text—or press `Ctrl/Cmd + B`, `I`, `U`, or `K`—to apply **Bold**, **Italic**, **Underline**, or a clickable **Hyperlink** via the floating selection bar.

> **Mobile & Touch Support:** Tap any block on a phone or tablet to reveal its touch action strip with drag handle, one-tap Move Up / Move Down buttons, Add, Options, and Delete.

---

## 3. Adding & Organizing Blocks

### Reordering Blocks
- **Mouse / Touch Drag:** Grab the **`⋮⋮`** handle on the left gutter (or touch bar on mobile) and drag up or down. Drop indicators show exact placement.
- **Keyboard Reorder:**
  - Press `Alt + ↑` / `Alt + ↓` (or `Ctrl/Cmd + Shift + ↑/↓`) while editing inside any block to shift it up or down.
  - Focus a **`⋮⋮`** drag handle and press `↑`, `↓`, `Home`, or `End`.
- **Context Menu:** Click **`⋮⋮`** → **Move up**, **Move down**, **Duplicate**, **Required**, **Hide by default**, or **Add logic**.

### Side-by-Side 2-Column Layout
1. Click the **`⋮⋮`** icon next to the first block you want on the left (e.g., *Full name*).
2. Choose **Side-by-side (2 columns)**. It automatically pairs 50/50 with the block immediately below it (e.g., *Email address*).
3. On smaller screens, paired columns gracefully stack into a single readable column.

---

## 4. Complete Block Catalog Reference

Type `/` to browse or search all **41 block types** across five categories:

### Questions & Inputs
| Block | Editor Controls | Respondent Experience |
| --- | --- | --- |
| **Short answer / Long answer** | Inline placeholder & wrapping prompt | Single-line input or multi-line textarea |
| **Email / Link / Phone / Number** | Placeholder + optional **Min / Max** bounds on Number | Built-in format validation (email, `http(s)://` URL, phone digits, numeric range) |
| **Multiple choice / Dropdown** | Add options (`Enter` for next, `×` or `Backspace` on empty to remove) | Letter-badged cards (`A`, `B`, `C`) or compact select menu |
| **Checkboxes / Multi-select** | Multi-option list editor | Checklist cards for Checkboxes; selectable pill tags for Multi-select |
| **Yes / No** | Click directly inside either pill to customize both labels | Crisp binary segmented toggle |
| **Repeatable table** | Add/remove columns, edit headers & placeholders, set **Min rows**, **Max rows**, and **Allow adding rows** | Respondents fill rows and click **+ Add another row** dynamically |
| **Matrix** | Click **+ Col**, **+ Row**, and `×` buttons to reshape grid | Structured radio grid (one selection per row) |
| **Linear scale** | Configure **From** (`0` or `1`), **To** (`3`–`10`), and low/high endpoint labels | Numbered scale pills (great for NPS & Likert ratings) |
| **Rating** | Choose **3 to 10 stars** | Interactive star picker |
| **Ranking** | Editable ranked items | Up/down reorder controls plus one-click **Confirm order** |
| **Date / Time** | Clean calendar / clock preview | Native date and time pickers |
| **File upload** | Set **Accepted formats** (e.g. `.pdf,.png,.jpg`) and **Max MB** (up to 10 MB) | Drag-and-drop upload zone with file size enforcement, remove button, and private owner downloads in Responses |
| **Signature** | Editable fallback placeholder | **Draw** (mouse/touch canvas pad with Clear) **or Type** cursive signature |
| **Payment** *(currently disabled)* | Unavailable in the `/` palette while payment integration is disabled | Legacy payment blocks display a disabled notice instead of a checkout button |
| **Respondent country** | Editable placeholder | Dropdown of 50+ countries/regions |

### Layout & Media Embeds
- **Typography (with desktop formatting):** `Form title`, `Heading 1`, `Heading 2`, `Heading 3`, `Text`, `Label`, `Divider`. On desktop, layout text blocks support **Bold**, **Italic**, **Underline**, and validated **Hyperlinks** (`https://`, `http://`, `mailto:`, or internal paths) without altering question titles or inputs.
- **Pagination:** `Page break` (customizable button label) and `Thank you page`.
- **Media:**
  - **Image:** Paste an image URL (or click **Upload** for images under 450 KB), plus optional Caption and Alt text.
  - **Video:** Paste any **YouTube** (`watch?v=`, `youtu.be/`, `shorts/`), **Vimeo**, **Loom**, or direct **`.mp4` / `.webm`** URL—isiform automatically converts it to a working player with live preview and optional caption.
  - **Audio:** Paste an `.mp3` / `.wav` / `.ogg` URL with live audio player preview and optional caption.
  - **Embed:** Paste any `https://` URL and adjust the iframe height (`160`–`900 px`).

### Advanced & System Blocks
- **Conditional logic (`CONDITIONAL_LOGIC`):** Branch visibility, required state, math calculations, page jumps, and submit locking.
- **Calculated fields (`CALCULATED_FIELDS`):** Define numeric or text variables (e.g., `score = 0`, `monthly_estimate = 29`) updated by logic rules and piped into text blocks.
- **Hidden fields (`HIDDEN_FIELDS`):** Capture URL query parameters automatically (e.g., `?utm_source=newsletter`) with optional fallback values.
- **Submission shield (`CAPTCHA`):** Adds an invisible honeypot field to reject automated bot submissions without annoying human respondents.

> **Tip — Bare Input Blocks:** Need a control without a question title above it? Pick any block from the **Input blocks** tab in the `/` palette.

---

## 5. Using Conditional Logic (When / Then)

![Conditional Logic Flow](docs/images/conditional-logic-flow.svg)

### Adding a Logic Rule (3 Ways)
1. **Top Quick Action:** Click **`Add logic`** in the top document strip. isiform inserts a new logic block right before your Thank You screen, opens its editor drawer, and scrolls smoothly to it.
2. **Per-Question Shortcut:** Click a question's **`⋮⋮`** icon → **`Add logic`** to insert a rule directly below that question, pre-wired to it.
3. **Slash Menu:** Type `/logic` anywhere in the document.

### Building Conditions (`When`)
- **Pick a source field:** Choose any question, hidden URL parameter, or calculated variable.
- **Smart operators & value pickers:** isiform automatically adapts the operator list (21 total operators across text, choice, multi-choice, number, and date/time) and shows the right input—dropdowns for single-choice/Yes-No/Country, clickable option chips for `is any of` / `is every of`, date/time pickers, or numeric inputs.
- **Compare against another field:** Click **`Value`** to toggle to **`@Field`** and compare two answers against each other.
- **Multiple & Nested Conditions:** Click **`+ Condition`** to combine rules with **all match (AND)** or **any match (OR)**, or click **`Group`** on any row to create nested sub-groups.

### Configuring Actions (`Then`)
A single rule can run **multiple actions** at once (`+ Action`):

1. **Show blocks:** Pick one or **multiple** target blocks (each appears as a removable chip).
   - **Auto-Hide Magic:** Any block targeted by **Show blocks** is **automatically hidden by default** until the rule matches—you do not have to manually toggle *Hide by default* on each target block!
2. **Hide blocks:** Hide one or multiple visible blocks when the condition matches.
3. **Require answer:** Dynamically make a follow-up question mandatory only when needed.
4. **Calculate variable:** Perform `=`, `+`, `-`, `*`, or `/` on a calculated variable using a literal value or another `@Field`. If you haven't created a variable yet, click **`+ Create variable`** right inside the logic drawer.
5. **Jump to page:** Skip respondents straight to a specific page (`Page 2`, `Page 3`, etc.) or jump immediately to the **Thank you page**.
6. **Disable submit:** Prevent form submission when ineligible answers are selected.

> **Important:** Logic rules evaluate **top-to-bottom**. For `Jump to page`, place the logic block on the page where you want the jump to trigger.

---

## 6. Answer Piping (`@` Mentions) & Variables

Personalize headings, follow-up questions, and Thank You screens with live answers:

1. While typing inside any **Heading**, **Text**, **Label**, or **Question title**, type `@`.
2. Pick any earlier question, hidden URL parameter, calculated variable, or **`@Today`**.
3. isiform inserts a readable token such as `{{@Full name|}}`.
4. **Add a fallback value** after the `|` pipe—for example:
   ```text
   Thanks, {{@Full name|friend}}! Your estimated total is ${{@monthly_estimate|29}}/mo.
   ```
   If the respondent hasn't answered *Full name* yet, it gracefully displays `friend`.

---

## 7. Multi-Page Forms & Custom Thank You Screens

1. Type `/page` to insert a **Page break** between steps.
2. Click the centered **`Page X · Next →`** divider pill to customize the button label (e.g., `Continue`, `Review order`) or toggle **Thank you screen**.
3. Type `/thank` to insert a ready-made **Thank you page** break with confirmation heading and message.
4. Live multi-page forms automatically show a slim progress bar at the top and a **Back** button that follows the respondent's exact branched page history.

---

## 8. Previewing, Saving, Publishing & Sharing

### Live Preview Tab
- Test your form end-to-end without affecting live responses.
- **Simulate URL parameters:** Type `?utm_source=twitter&prefill_ABC123=Ada` into the top preview bar to test hidden fields and prefilled links immediately.
- **Live variable monitor:** Calculated variables display live in the preview bar as you click options.
- **Escape hatch:** If validation blocks you while testing later pages, click **`Continue anyway`** to jump ahead during preview.

### Draft, Publish, Suspend & Duplicate
- **Save draft** stores your work in the cloud without changing what live respondents see.
- **Publish** promotes your current draft to the live `/r/<formId>` endpoint. Subsequent edits remain safely in Draft until you click **Publish** again. Published forms automatically include a subtle respondent privacy and password-safety disclaimer at the bottom of the live page.
- **Suspend / Resume:** Open the workspace sidebar and click **`•••` → Suspend** on any live form to pause public access and new submissions immediately without losing your URL or responses. Click **`•••` → Resume** (or **Publish**) whenever you are ready to reopen it.
- **Duplicate:** Open **`•••` → Duplicate** on any saved draft or published form to create a completely separate new `(Copy)` draft in the same workspace with independent block and question IDs.

### Share Tab (Embeds, Prefill & Field Locking)
- Copy your direct live URL (`/r/<formId>`) or responsive `<iframe>` embed snippet. Shared links automatically generate rich title and description preview cards on messaging and social apps.
- **Transparent Background Embed Toggle:** Toggle **Transparent background** in the **Embed iframe** section to seamlessly blend your embedded form into your website's own background instead of the standard porcelain card, while keeping the **Made with isiform** trademark visible.
- **Prefill & Lock Link Generator:** Pick any question, enter a prefilled value, and check **Lock field (read-only)** to generate a shareable URL like:
  ```text
  https://your-app-url/r/Ab12Cd?prefill_Xy90Zk=VIP-2026&lock_Xy90Zk=1
  ```
  Locked fields display a **Prefilled** badge and cannot be altered by the respondent.

### Live Petition Counter Bar (Goal or ♾️ Infinity)

Turn any form into a **live petition**, pledge drive, or open public sign-up with a real-time animated prismatic counter bar:

![isiform Live Petition Counter Bar](docs/images/live-petition-counter.svg)

1. **Enable in Settings:** Open the **Settings** tab, scroll to **Live petition counter**, and switch on **Enable live petition counter bar**. *(Off by default—submission counts remain private unless you explicitly enable this option.)*
2. **Choose a Target Mode:**
   - **Desired amount:** Set any positive target (or tap a quick preset such as `100`, `500`, `1,000`, `5,000`, or `10,000`). Respondents see the live signature count, target goal, percentage, and how many more signatures are needed—switching to **Goal reached** once hit. *(Tip: Reaching your petition goal celebrates the milestone without closing the form unless you also set a **Response limit** in Access & receipts.)*
   - **Infinity (`♾️`):** Ideal for open-ended petitions with no cap—displays a continuously flowing animated prismatic ribbon counting live toward `♾️`.
3. **Customize the Counter Label:** Rename the default `signatures` label to `supporters`, `pledges`, `votes`, or any short label (up to 32 characters).
4. **Test in Preview & Watch Live:**
   - In the **Preview** tab, the counter bar renders inside the preview sheet and adds a **`+1 sign`** button in the top preview bar so you can test the count-up and prismatic shimmer animation before publishing.
   - On **Live forms (`/r/<formId>`)**, the bar floats transparently (without a white card fill or box outline) right above the form card on desktop, simplifies into a compact 2-row counter and slim prismatic bar on mobile, refreshes live as others sign, and updates immediately on the **Thank-You** screen after submission.

---

## 9. High-Trust Privacy: E2EE Storage Mode, Receipts & Tracking

![E2EE Storage Mode and Submission Tracking Lifecycle](docs/images/e2ee-and-workflow.svg)

### What is E2EE?

**E2EE** stands for **End-to-End Encryption**.

Think of your form like a **locked classroom suggestion box**:

- **Normal form (E2EE off):** Students or parents hand you a written slip of paper. The website stores it safely behind a login, just like a school filing cabinet.
- **E2EE form (E2EE on):** The moment a student or parent clicks **Submit**, their phone or computer automatically **locks their answers inside a sealed envelope** before sending it. Only **your** downloaded **secret key file** can open that envelope—not the internet, not hackers, and not even the people who run isiform.

#### When should a teacher turn it on?
Turn E2EE on whenever you are collecting sensitive information, such as:
- Student wellbeing or **counseling check-ins**
- Anonymous **bullying or safety reports**
- **Parent consent / medical / allergy forms**
- Staff feedback or **peer evaluations**

For everyday forms (like an event RSVP, book order, or fun quiz), you can leave it off to keep things extra simple.

---

### How to Use E2EE (Step by Step)

#### Step 1: Turn on E2EE and save your "key"
1. While editing your form, click **`Enable E2EE`** in the toolbar (or open the **Settings** tab).
2. Click **`Enable E2EE & download secret key`**.
3. Your computer will automatically download a small text file named something like **`isiform-secret-key-abc123.txt`**.
   - **Think of this file as the physical key to your locked box.**
   - Save it somewhere safe that only you can access—for example, your personal **Google Drive / OneDrive** folder, a **password manager**, or a **backed-up USB drive**.
   - *Do not* share it in a group chat or put it inside the form itself.
4. Click **Publish**. Your form is now ready to share with students or parents! They don't need to install anything or do any extra steps—their answers are locked automatically when they hit **Submit**.

> **Important:** Because nobody else has a copy of your key (not even isiform!), **a lost key cannot be reset or recovered**. If you lose the `.txt` file, locked answers cannot be opened again. Save a backup copy right away!

#### Step 2: Open and read your responses
1. Open your form and click the **Responses** tab.
2. You'll see that the answers look locked until you unlock them.
3. Click **`Load .txt key`** and pick the `isiform-secret-key-...txt` file you saved in Step 1 *(or paste the `isiform_sk_...` text from inside that file)*.
4. All answers instantly unlock **right on your screen**—nothing is sent back to the server unlocked.
5. Once unlocked, you can:
   - Read every response clearly (drawn signatures even appear as neat little previews).
   - Update each submission's status (`Submitted` → `Under Review` → `Approved` / `Action Required`).
   - Click **Export CSV** to download a spreadsheet you can open in Excel or Google Sheets.

#### Quick FAQ for Teachers
- **Do my students or parents need a special app or password?**
  No. They open your normal form link, fill it in, and click **Submit**. Everything locks behind the scenes automatically.
- **Can I open responses from my home laptop and my school computer?**
  Yes! Just keep a copy of the same `.txt` key file (for example, in your personal cloud drive) and load it on whichever computer you're using.
- **Is it safe to share the `.txt` key with my co-teacher?**
  Yes, **if** they are someone you trust to read all the responses—send it directly and securely (never publicly). Anyone with that key can unlock that form's answers.
- **What happens if I refresh the page?**
  For your safety, isiform doesn't permanently store your key. You'll simply click **Load .txt key** again next time you want to read responses.
- **Does each form get its own key?**
  Yes! Each E2EE form creates its own `.txt` key file (notice the form ID in the filename), so keeping them in a folder named `isiform Keys` makes them easy to find later.

*(Under the hood, for IT staff: each key file uses modern `ECDH P-256` + `HKDF/SHA-256` + `AES-256-GCM` encryption directly in the browser, so plaintext answers and private keys never touch the server.)*

---

### Viewing & Managing Normal Responses
- Open the **Responses** tab to view all submissions in clean columns (even if you rename a question later, your existing answers and CSV export stay properly lined up).
- **Workflow Status Tracking:** Update any submission's status dropdown (`Submitted` → `Under Review` → `Approved` / `Action Required`).
- **Export CSV:** Download all visible (or locally unlocked) submissions in one click. Drawn signatures render as clean inline thumbnails in the Responses table.

### Respondent Receipts & `/track/:submissionId`
- Unless disabled in **Settings**, every submitted response displays a **Submission receipt** with a unique Reference ID (`sub_...`), timestamp, **Download receipt** (`.txt`) button, and a **Track status** link (`/track/<submissionId>`).
- The public tracker shows only non-PII status metadata—never the respondent's private answers.

---

## 10. Signed Webhooks & Integrations

1. Open the **Settings** tab and scroll to **Signed Webhooks**.
2. Enter your HTTPS endpoint URL and an optional signing label, then click **Add webhook**.
3. Click **Send test** to dispatch a sample `FORM_RESPONSE` event and verify delivery status and HTTP response code.
4. Every webhook delivery includes an `X-Isiform-Signature: t=<unix_ts>,v1=<hmac_sha256_hex>` header so your server can verify authenticity.

---

## 11. AI Form Designer & Agent Integrations

Connect **Google Gemini** or any **standard Model Context Protocol (MCP)** client directly to isiform so AI can help draft, inspect, validate, update, and publish forms on your behalf.

*(Tip: Replace `https://isiform.dev` below with your own domain if you are self-hosting isiform.)*

### Option 1: Connect Google Gemini (Recommended)

isiform supports standard **OAuth 2.1 + PKCE (`S256`)** with automatic MCP discovery (`/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`).

1. In isiform, open **Settings → AI Assistant** and click **Copy link** (`https://isiform.dev/api/ai/mcp`).
2. In **Google Gemini**, open **Connectors → `+ Custom`**, paste the link, and click **Next**.
3. Sign in to isiform when prompted, choose which permissions to allow (`View forms`, `Edit & publish`, `View responses`), and click **Allow access**.
4. Return to **Settings → AI Assistant**—**Google Gemini** will appear under **Connected AI**, where you can disconnect it anytime in one click.

---

### Option 2: Standard MCP Server & Developer Options

Expand **Standard MCP Server & Developer Options** inside **Settings → AI Assistant** to:
- Copy the standard **Streamable HTTP MCP** JSON config (`https://isiform.dev/api/ai/mcp`) or the optional local **stdio MCP bridge** (`plugins/mcp-server/index.js`).
- Generate revocable **Personal Access Tokens** (`isf_ai_...`) for CLI tools or scripts (such as `Gemini CLI` or Antigravity). Tokens are shown once and stored **SHA-256 hashed** server-side.
- Create optional **Manual OAuth Credentials** (Client ID & Secret) if a standard MCP host asks for them under *Additional settings*.

#### Standard MCP Config (OAuth 2.1 HTTP)

```json
{
  "mcpServers": {
    "isiform": {
      "type": "http",
      "url": "https://isiform.dev/api/ai/mcp"
    }
  }
}
```

#### HTTP MCP Config with Personal Access Token (Gemini CLI / Antigravity)

```json
{
  "mcpServers": {
    "isiform": {
      "httpUrl": "https://isiform.dev/api/ai/mcp",
      "headers": {
        "Authorization": "Bearer isf_ai_YOUR_TOKEN"
      }
    }
  }
}
```

#### Local stdio MCP Bridge (Optional)

```json
{
  "mcpServers": {
    "isiform": {
      "command": "node",
      "args": ["/path/to/isiform/plugins/mcp-server/index.js"],
      "env": {
        "ISIFORM_API_URL": "https://isiform.dev",
        "ISIFORM_API_KEY": "isf_ai_YOUR_TOKEN"
      }
    }
  }
}
```

#### Gemini API Function Calling & Custom Agents (REST v1)

For custom apps, LangChain, n8n, or `@google/genai` function calling, use the declarations in [`plugins/gemini/gemini-tools.json`](plugins/gemini/gemini-tools.json) (walkthrough in [`plugins/gemini/extension-guide.md`](plugins/gemini/extension-guide.md)) or call the endpoints directly:

| Endpoint | Purpose | Auth |
| --- | --- | --- |
| `GET /.well-known/oauth-protected-resource` | RFC 9728 MCP OAuth discovery | Public |
| `GET /.well-known/oauth-authorization-server` | RFC 8414 OAuth server metadata | Public |
| `POST /oauth/register` | RFC 7591 Dynamic Client Registration | Public |
| `GET /api/ai/manifest.json` | Universal AI plugin manifest | Public |
| `GET /api/ai/openapi.json` | OpenAPI 3.1 specification | Public spec; OAuth 2.1 or Bearer for calls |
| `GET /api/ai/catalog` | Full block & DSL catalog (41 block types) | Public |
| `POST /api/ai/mcp` | Remote Streamable HTTP MCP server | OAuth 2.1 (`isf_oat_...`) or `Bearer isf_ai_...` |
| `GET /api/ai/v1/forms` | List your forms | OAuth 2.1 or `Bearer isf_ai_...` |
| `POST /api/ai/v1/forms` | Create a new form | OAuth 2.1 or `Bearer isf_ai_...` |
| `GET /api/ai/v1/forms/:formId` | Fetch a form definition | OAuth 2.1 or `Bearer isf_ai_...` |
| `PATCH /api/ai/v1/forms/:formId` | Update or append fields on a form | OAuth 2.1 or `Bearer isf_ai_...` |
| `POST /api/ai/v1/forms/:formId/validate` | Validate a form specification | OAuth 2.1 or `Bearer isf_ai_...` |
| `POST /api/ai/v1/forms/:formId/publish` | Publish a draft form live | OAuth 2.1 or `Bearer isf_ai_...` |
| `GET /api/ai/v1/forms/:formId/submissions` | List form submissions (E2EE-safe) | OAuth 2.1 or `Bearer isf_ai_...` |

### Available AI Tools

| MCP Tool | OpenAPI Operation | Required Scope | What it does |
| --- | --- | --- | --- |
| `isiform_get_catalog` | `getIsiformCatalog` | Public | Returns available block types, aliases, and conditional operators |
| `isiform_list_forms` | `listForms` | `forms:read` | Lists forms in your workspace |
| `isiform_get_form` | `getForm` | `forms:read` | Reads a form's structure, status, and settings |
| `isiform_create_form` | `createForm` | `forms:write` | Creates a new form from a simplified `fields` spec or raw blocks |
| `isiform_update_form` | `updateForm` | `forms:write` | Updates title/blocks, appends new fields (`appendFields`), or toggles `isClosed` |
| `isiform_validate_form` | `validateFormSpec` | `forms:read` | Validates complex form specs before saving |
| `isiform_publish_form` | `publishForm` | `forms:write` | Promotes a draft to the live `/r/<formId>` link |
| `isiform_list_submissions` | `listFormSubmissions` | `submissions:read` | Lists submissions for a form (returns encrypted metadata only on E2EE forms) |

### Starter Prompts You Can Copy

- **Create a new form:**
  > Use isiform to help me design a minimalist, high-converting form. First call `isiform_get_catalog` to check available field types, propose a clear structure, then create it as a draft.
- **Review an existing form:**
  > Use isiform to inspect my form `"Event RSVP"` (`formId: <id>`), suggest improvements for clarity and completion rate, and ask before updating or publishing it.

### Privacy & Security Guarantees

- **Standard OAuth 2.1 with PKCE:** Connected AI assistants use single-use PKCE (`S256`) authorization codes, scoped permissions, rotating refresh tokens with reuse detection, and instant revocation from your Settings panel.
- **Hashed & revocable tokens:** OAuth tokens and personal tokens (`isf_ai_...`) are stored only as SHA-256 hashes in server-only Firestore collections and can be revoked anytime.
- **No credential escalation:** AI tokens and OAuth grants **cannot** list, mint, or revoke other tokens or OAuth clients (a Firebase sign-in session in the isiform UI is required).
- **No destructive deletion:** Deleting forms is intentionally excluded from the AI API—agents can only close or reopen forms via `isClosed`.
- **Zero-knowledge E2EE preserved:** When an agent lists submissions on an E2EE-enabled form, answers are returned as `encrypted: true` with `responses: null`. You still decrypt them locally in your browser using your `.txt` secret key.

See **[`plugins/README.md`](plugins/README.md)** for quick reference docs across all supported platforms.

---

## 12. Keyboard Shortcuts & Power Tips

| Shortcut / Action | Result |
| --- | --- |
| `Ctrl/Cmd + Z` *(desktop)* | Undoes recent edits across the form canvas |
| `Ctrl/Cmd + Shift + Z` or `Ctrl + Y` *(desktop)* | Redoes undone edits |
| `Ctrl/Cmd + B` / `I` / `U` *(desktop, layout blocks)* | Toggles **Bold**, *Italic*, or Underline on selected text |
| `Ctrl/Cmd + K` *(desktop, layout blocks)* | Opens the hyperlink popover to add, edit, or remove a link on selected text |
| `/` on an empty text line | Opens the searchable 41-block Slash Command Palette |
| `@` while typing text/titles | Opens the Answer Piping (`@mention`) picker |
| `Enter` inside a choice option | Inserts a new sibling option right below |
| `Backspace` on an empty option | Removes that option |
| `Alt + ↑` / `Alt + ↓` inside any block | Moves the block up or down |
| `↑` / `↓` / `Home` / `End` on a `⋮⋮` handle | Reorders the block with accessible screen-reader announcements |
| `Alt + Click` on the gutter Trash icon | Deletes only that single block instead of the entire question group |
| `Esc` | Closes open palettes, link popovers, menus, or the workspace drawer |
