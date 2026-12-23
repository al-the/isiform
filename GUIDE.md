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
8. [Previewing, Saving, Publishing & Sharing](#8-previewing-saving-publishing--sharing)
9. [High-Trust Privacy: E2EE Storage Mode, Receipts & Tracking](#9-high-trust-privacy-e2ee-storage-mode-receipts--tracking)
10. [Signed Webhooks & Integrations](#10-signed-webhooks--integrations)
11. [Keyboard Shortcuts & Power Tips](#11-keyboard-shortcuts--power-tips)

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

1. **Click `Draft now`** on the landing page. An editable starter form opens immediately—no sign-up wall.
2. **Start from a template (optional):** Click **Templates** in the top bar (or open the left workspace drawer) to start from *Blank*, *Event RSVP*, *Visual Test Quiz*, *Customer Satisfaction Survey*, *Job Application*, *Bug Report*, *Order Request*, or *Workshop Registration*.
3. **Edit inline:** Click any heading, paragraph, question prompt, placeholder, or option text to edit directly on the canvas.
4. **Insert new blocks:** Type `/` on any blank text line (or at the bottom composer) to open the searchable block palette, or click **`+ Insert block`** at the top of the document.
5. **Preview live:** Switch to the **Preview** tab to interact with your form exactly as respondents will—including branching rules, calculations, validation, and simulated URL query parameters.
6. **Publish:** Click **Publish** in the top-right corner (signing in with Google if prompted) to generate your live respondent URL (`/r/<formId>`).

---

## 2. Understanding the Editor

![isiform Editor Anatomy](docs/images/editor-anatomy.svg)

| Area | What it does |
| --- | --- |
| **1 · Workspace & Mode Tabs** | Open the left drawer (`☰`) to switch between your saved forms, or move across **Build**, **Preview**, **Responses**, **Share**, **Settings**, and **Templates**. |
| **2 · Whisper Block Gutter** | Appears softly to the left of any hovered block: **`+`** inserts a new block below, **Trash** deletes the question group (`Alt + Click` deletes only a single block), and **`⋮⋮`** drags to reorder or opens the block Options menu. |
| **3 · `/` Slash & `@` Mention** | Type `/` anywhere to insert from 41 block types. Type `@` inside titles, headings, or text to dynamically insert a respondent's earlier answer, a calculated variable, or `@Today`. |
| **4 · Quick Actions Strip** | One-click access to **`+ Insert block`**, **`Add logic`** (inserts & opens a rule right before the Thank You screen), and **`Enable E2EE`**. |
| **5 · Side-by-Side Columns** | Open any block's **`⋮⋮`** menu and pick **Side-by-side (2 columns)** to pair it horizontally with the next block. Choose **Make full width** anytime to unpair. |
| **6 · Inline Logic Chips** | System blocks (`Conditional logic`, `Calculated fields`, `Hidden URL fields`, `Page break`) stay collapsed as neat 1-line summary chips while writing. Click any chip to expand its drawer. |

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
| **File upload** | Set **Accepted formats** (e.g. `.pdf,.png,.jpg`) and **Max MB** | Drag-and-drop upload zone with file size enforcement and remove button |
| **Signature** | Editable fallback placeholder | **Draw** (mouse/touch canvas pad with Clear) **or Type** cursive signature |
| **Payment** | Currency (`USD`, `EUR`, `GBP`, `MYR`, `SGD`), fixed base amount or bound `@calculated` variable, and checkout description | Live calculated checkout confirmation button *(demo authorization step; connect external payment gateway separately for live billing)* |
| **Respondent country** | Editable placeholder | Dropdown of 50+ countries/regions |

### Layout & Media Embeds
- **Typography:** `Form title`, `Heading 1`, `Heading 2`, `Heading 3`, `Text`, `Label`, `Divider`.
- **Pagination:** `Page break` (customizable button label) and `Thank you page`.
- **Media:**
  - **Image:** Paste an image URL (or click **Upload** for images under 450 KB), plus optional Caption and Alt text.
  - **Video:** Paste any **YouTube** (`watch?v=`, `youtu.be/`, `shorts/`), **Vimeo**, **Loom**, or direct **`.mp4` / `.webm`** URL—isiform automatically converts it to a working player with live preview and optional caption.
  - **Audio:** Paste an `.mp3` / `.wav` / `.ogg` URL with live audio player preview and optional caption.
  - **Embed:** Paste any `https://` URL and adjust the iframe height (`160`–`900 px`).

### Advanced & System Blocks
- **Conditional logic (`CONDITIONAL_LOGIC`):** Branch visibility, required state, math calculations, page jumps, and submit locking.
- **Calculated fields (`CALCULATED_FIELDS`):** Define numeric or text variables (e.g., `score = 0`, `monthly_estimate = 29`) updated by logic rules and piped into text or Payment blocks.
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

### Draft vs. Published Isolation
- **Save draft** stores your work in the cloud without changing what live respondents see.
- **Publish** promotes your current draft to the live `/r/<formId>` endpoint. Subsequent edits remain safely in Draft until you click **Publish** again.

### Share Tab (Prefill & Field Locking)
- Copy your direct live URL (`/r/<formId>`) or responsive `<iframe>` embed snippet.
- **Prefill & Lock Link Generator:** Pick any question, enter a prefilled value, and check **Lock field (read-only)** to generate a shareable URL like:
  ```text
  https://your-app-url/r/Ab12Cd?prefill_Xy90Zk=VIP-2026&lock_Xy90Zk=1
  ```
  Locked fields display a **Prefilled** badge and cannot be altered by the respondent.

---

## 9. High-Trust Privacy: E2EE Storage Mode, Receipts & Tracking

![E2EE Storage Mode and Submission Tracking Lifecycle](docs/images/e2ee-and-workflow.svg)

### Enabling End-to-End Encrypted Storage Mode (E2EE)
1. Go to **Settings** (or click **`Enable E2EE`** in the Build strip).
2. Click **Enable E2EE & download secret key**. Your browser generates an `ECDH P-256` keypair locally and downloads `isiform-secret-key-<formId>.txt`.
3. **Store that `.txt` file safely.** Only the public key is saved to the form—the server never sees your secret key or plaintext responses.
4. Click **Publish** so respondents receive the public key.

### Viewing, Decrypting & Managing Responses
- Open the **Responses** tab to view all submissions keyed by stable `questionId` columns (renaming a question never breaks your table or CSV export).
- For E2EE forms, paste your `isiform_sk_...` key or click **Load .txt key** to decrypt responses locally in your browser.
- **Workflow Status Tracking:** Update any submission's status dropdown (`Submitted` → `Under Review` → `Approved` / `Action Required`).
- **Export CSV:** Download all visible (or locally decrypted) submissions in one click. Drawn signatures render as clean inline thumbnails in the Responses table.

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

## 11. Keyboard Shortcuts & Power Tips

| Shortcut / Action | Result |
| --- | --- |
| `/` on an empty text line | Opens the searchable 41-block Slash Command Palette |
| `@` while typing text/titles | Opens the Answer Piping (`@mention`) picker |
| `Enter` inside a choice option | Inserts a new sibling option right below |
| `Backspace` on an empty option | Removes that option |
| `Alt + ↑` / `Alt + ↓` inside any block | Moves the block up or down |
| `↑` / `↓` / `Home` / `End` on a `⋮⋮` handle | Reorders the block with accessible screen-reader announcements |
| `Alt + Click` on the gutter Trash icon | Deletes only that single block instead of the entire question group |
| `Esc` | Closes open palettes, menus, or the workspace drawer |
